import { Router } from 'express';
import multer from 'multer';
import { query, withTransaction } from '../db/pool.js';
import { env } from '../config/env.js';
import { authenticate, requirePermission, scopeSector } from '../middleware/auth.js';
import { HttpError, asyncHandler } from '../utils/errors.js';
import { v } from '../utils/validate.js';
import { cleanText } from '../utils/text.js';
import { FIELDS, FIELD_LABELS } from '../utils/columns.js';
import { parseDocument, sha256 } from '../services/fileParser.js';
import { analyzeRows, commitImport } from '../services/importService.js';
import { audit } from '../services/auditService.js';
import path from 'node:path';

const router = Router();
router.use('/imports', requirePermission('import.run'));
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: env.maxUploadMb * 1024 * 1024, files: 1 } });

function readMapping(raw, width) {
  const mapping = {};
  for (const f of FIELDS) {
    const val = raw?.[f];
    if (val === null || val === undefined || val === '') { mapping[f] = null; continue; }
    const n = Number(val);
    if (!Number.isInteger(n) || n < 0 || n >= width) throw new HttpError(400, `Colonne invalide pour « ${FIELD_LABELS[f]} ».`);
    mapping[f] = n;
  }
  if (mapping.name === null) throw new HttpError(400, 'Indiquez la colonne qui contient le nom du produit.');
  const used = Object.values(mapping).filter((x) => x !== null);
  if (new Set(used).size !== used.length) throw new HttpError(400, 'Une même colonne ne peut pas servir à deux champs.');
  return mapping;
}

async function loadDraft(req) {
  const id = v.int(req.params.id, 'Importation');
  const { rows } = await query('SELECT * FROM import_history WHERE id = $1', [id]);
  const imp = rows[0];
  if (!imp || (imp.user_id !== req.user.id && req.user.role !== 'admin')) throw new HttpError(404, 'Importation introuvable.');
  return imp;
}

function readOptions(req, imp) {
  const sectorId = scopeSector(req.user, req.body.sector_id) ?? v.int(req.body.sector_id, 'Secteur');
  const nature = v.oneOf(req.body.nature ?? 'none', 'Nature des mouvements', ['none', 'entry', 'exit']);
  const mapping = readMapping(req.body.mapping, imp.payload.headers.length);
  return { sectorId, nature, mapping };
}

router.post('/imports/parse', upload.single('file'), asyncHandler(async (req, res) => {
  if (!req.file) throw new HttpError(400, 'Aucun fichier reçu.');
  const filename = cleanText(path.basename(req.file.originalname || 'document'), 200) || 'document';
  const parsed = await parseDocument(filename, req.file.buffer);
  const payload = { headers: parsed.headers, rows: parsed.rows, hasHeader: parsed.hasHeader, requiresReview: parsed.requiresReview };
  const { rows } = await query(
    `INSERT INTO import_history (filename, file_type, file_hash, user_id, status, payload, sector_id) VALUES ($1,$2,$3,$4,'draft',$5,$6) RETURNING id`,
    [filename, parsed.type, sha256(req.file.buffer), req.user.id, JSON.stringify(payload), req.user.sector_id || null]);
  await audit(req, 'import.upload', 'import', rows[0].id, { filename, type: parsed.type, rows: parsed.rows.length });
  res.status(201).json({
    import_id: rows[0].id, filename, file_type: parsed.type, headers: parsed.headers, total_rows: parsed.rows.length,
    sample: parsed.rows.slice(0, 8).map((r) => r.cells), mapping: parsed.mapping, confidence: parsed.confidence,
    warnings: parsed.warnings, requires_review: parsed.requiresReview, fields: FIELD_LABELS,
  });
}));

router.get('/imports', asyncHandler(async (req, res) => {
  const sectorId = scopeSector(req.user, req.query.sector_id);
  const { rows } = await query(
    `SELECT i.id, i.filename, i.file_type, i.status, i.movement_nature, i.report, i.created_at, i.completed_at, sec.name AS sector_name, u.full_name AS user_name
       FROM import_history i JOIN users u ON u.id = i.user_id LEFT JOIN sectors sec ON sec.id = i.sector_id
      WHERE i.status <> 'draft' AND i.archive_year IS NULL AND ($1::int IS NULL OR i.sector_id = $1) ORDER BY i.id DESC LIMIT 100`, [sectorId]);
  res.json({ imports: rows });
}));

router.post('/imports/:id/analyze', asyncHandler(async (req, res) => {
  const imp = await loadDraft(req);
  if (imp.status !== 'draft') throw new HttpError(409, 'Cette importation est déjà terminée.');
  const opts = readOptions(req, imp);
  const result = await analyzeRows({ payload: imp.payload, ...opts });
  const previous = await query(`SELECT id, completed_at FROM import_history WHERE file_hash = $1 AND status = 'completed' AND id <> $2 ORDER BY id DESC LIMIT 1`, [imp.file_hash, imp.id]);
  res.json({ ...result, already_imported: previous.rows[0] || null, requires_review: imp.payload.requiresReview });
}));

router.post('/imports/:id/commit', asyncHandler(async (req, res) => {
  const imp = await loadDraft(req);
  if (imp.status !== 'draft') throw new HttpError(409, 'Cette importation est déjà terminée.');
  const { sectorId, nature, mapping } = readOptions(req, imp);
  if (imp.payload.requiresReview && req.body.reviewed !== true) throw new HttpError(400, "Document PDF : confirmez que vous avez vérifié les lignes extraites.");
  const excluded = Array.isArray(req.body.excluded_lines) ? req.body.excluded_lines.map(Number).filter(Number.isInteger) : [];
  const previous = await query(`SELECT id FROM import_history WHERE file_hash = $1 AND status = 'completed' AND id <> $2 LIMIT 1`, [imp.file_hash, imp.id]);
  if (previous.rows[0] && nature !== 'none' && req.body.confirm_duplicate_file !== true) {
    throw new HttpError(409, "Ce fichier a déjà été importé. Confirmez pour enregistrer à nouveau ses mouvements.", { code: 'FILE_ALREADY_IMPORTED' });
  }
  try {
    const report = await withTransaction(async (client) => {
      const lock = await client.query('SELECT status FROM import_history WHERE id = $1 FOR UPDATE', [imp.id]);
      if (lock.rows[0].status !== 'draft') throw new HttpError(409, 'Cette importation est déjà terminée.');
      const rep = await commitImport(client, { importId: imp.id, filename: imp.filename, userId: req.user.id, sectorId, nature, mapping, payload: imp.payload, excludedLines: excluded });
      await client.query(
        `UPDATE import_history SET status='completed', report=$2, mapping=$3, movement_nature=$4, sector_id=$5, payload=NULL, completed_at=now() WHERE id=$1`,
        [imp.id, JSON.stringify(rep), JSON.stringify(mapping), nature, sectorId]);
      return rep;
    });
    await audit(req, 'import.commit', 'import', imp.id, { created: report.created, movements: report.movements, errors: report.errors });
    res.json({ report });
  } catch (e) {
    if (!(e instanceof HttpError)) await query(`UPDATE import_history SET status='failed' WHERE id=$1 AND status='draft'`, [imp.id]);
    throw e;
  }
}));

router.delete('/imports/:id', asyncHandler(async (req, res) => {
  const imp = await loadDraft(req);
  if (imp.status === 'draft') await query(`UPDATE import_history SET status='cancelled', payload=NULL WHERE id=$1`, [imp.id]);
  res.json({ ok: true });
}));

export default router;
