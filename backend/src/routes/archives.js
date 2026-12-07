import { Router } from 'express';
import { query, withTransaction } from '../db/pool.js';
import { requirePermission } from '../middleware/auth.js';
import { HttpError, asyncHandler } from '../utils/errors.js';
import { v } from '../utils/validate.js';
import { todayISO } from '../utils/text.js';
import { audit } from '../services/auditService.js';
import { refreshAlerts } from '../services/alertService.js';

const router = Router();
const currentYear = () => Number(todayISO().slice(0, 4));

/* ---------- Archives annuelles ---------- */
router.get('/archives', requirePermission('archive.read'), asyncHandler(async (_req, res) => {
  const closings = await query(
    `SELECT c.year, c.closed_at, c.note, c.totals, u.full_name AS closed_by_name
       FROM year_closings c LEFT JOIN users u ON u.id = c.closed_by ORDER BY c.year DESC`);
  const pending = await query(
    `SELECT DISTINCT EXTRACT(YEAR FROM d)::int AS year FROM (
        SELECT movement_date AS d FROM stock_movements WHERE archive_year IS NULL
        UNION ALL SELECT transfer_date FROM stock_transfers WHERE archive_year IS NULL) t
      WHERE EXTRACT(YEAR FROM d) < $1 ORDER BY 1`, [currentYear()]);
  res.json({ current_year: currentYear(), closings: closings.rows, pending_years: pending.rows.map((r) => r.year) });
}));

router.get('/archives/:year', requirePermission('archive.read'), asyncHandler(async (req, res) => {
  const year = v.int(req.params.year, 'Année');
  const closing = await query('SELECT c.*, u.full_name AS closed_by_name FROM year_closings c LEFT JOIN users u ON u.id = c.closed_by WHERE c.year = $1', [year]);
  if (!closing.rows[0]) throw new HttpError(404, "Cette année n'est pas archivée.");
  const snapshot = await query(
    `SELECT product_id, product_name, unit, category_name, sector_name, quantity FROM stock_snapshots WHERE year = $1 ORDER BY sector_name, product_name LIMIT 5000`, [year]);
  const monthly = await query(
    `SELECT to_char(movement_date, 'YYYY-MM') AS month,
            COALESCE(SUM(quantity) FILTER (WHERE movement_type = 'entry'), 0) AS entries,
            COALESCE(SUM(quantity) FILTER (WHERE movement_type = 'exit'), 0) AS exits
       FROM stock_movements WHERE archive_year = $1 GROUP BY 1 ORDER BY 1`, [year]);
  res.json({ closing: closing.rows[0], snapshot: snapshot.rows, monthly: monthly.rows });
}));

/** Clôture : photographie le stock au 31/12, puis archive toutes les opérations jusqu'à cette date. */
router.post('/archives/close', requirePermission('archive.manage'), asyncHandler(async (req, res) => {
  const year = v.int(req.body.year, 'Année', { min: 2000 });
  if (year >= currentYear()) throw new HttpError(400, 'Seule une année terminée peut être clôturée.');
  const note = v.text(req.body.note, 'Note', { max: 500 });
  const end = `${year}-12-31`;
  const totals = await withTransaction(async (c) => {
    await c.query('LOCK TABLE stock_movements, stock_transfers IN SHARE ROW EXCLUSIVE MODE');
    const later = await c.query('SELECT 1 FROM year_closings WHERE year >= $1', [year]);
    if (later.rows[0]) throw new HttpError(409, 'Cette année (ou une année plus récente) est déjà archivée. Clôturez les années dans l’ordre.');
    const m = (await c.query(
      `SELECT COUNT(*) FILTER (WHERE movement_type = 'entry') AS entries,
              COALESCE(SUM(quantity) FILTER (WHERE movement_type = 'entry'), 0) AS entries_qty,
              COUNT(*) FILTER (WHERE movement_type = 'exit') AS exits,
              COALESCE(SUM(quantity) FILTER (WHERE movement_type = 'exit'), 0) AS exits_qty,
              COUNT(*) FILTER (WHERE movement_type = 'adjustment') AS adjustments
         FROM stock_movements WHERE archive_year IS NULL AND movement_date <= $1::date`, [end])).rows[0];
    const tr = (await c.query('SELECT COUNT(*) AS n FROM stock_transfers WHERE archive_year IS NULL AND transfer_date <= $1::date', [end])).rows[0].n;
    const im = (await c.query("SELECT COUNT(*) AS n FROM import_history WHERE archive_year IS NULL AND status <> 'draft' AND created_at::date <= $1::date", [end])).rows[0].n;
    await c.query('INSERT INTO year_closings (year, closed_by, note, totals) VALUES ($1,$2,$3,$4)', [year, req.user.id, note, '{}']);
    // Stock au 31/12 = stock actuel - variations enregistrées après cette date
    await c.query(
      `INSERT INTO stock_snapshots (year, product_id, product_name, unit, category_name, sector_id, sector_name, quantity)
       SELECT $1, p.id, p.name, p.unit, cat.name, sec.id, sec.name,
              GREATEST(0, s.quantity - COALESCE((SELECT SUM(mv.delta) FROM stock_movements mv
                WHERE mv.product_id = s.product_id AND mv.sector_id = s.sector_id AND mv.movement_date > $2::date), 0))
         FROM stocks s JOIN products p ON p.id = s.product_id JOIN sectors sec ON sec.id = s.sector_id LEFT JOIN categories cat ON cat.id = p.category_id`,
      [year, end]);
    await c.query('UPDATE stock_movements SET archive_year = $1 WHERE archive_year IS NULL AND movement_date <= $2::date', [year, end]);
    await c.query('UPDATE stock_transfers SET archive_year = $1 WHERE archive_year IS NULL AND transfer_date <= $2::date', [year, end]);
    await c.query("UPDATE import_history SET archive_year = $1 WHERE archive_year IS NULL AND status <> 'draft' AND created_at::date <= $2::date", [year, end]);
    const snap = (await c.query('SELECT COUNT(*) AS lines, COALESCE(SUM(quantity),0) AS qty FROM stock_snapshots WHERE year = $1', [year])).rows[0];
    const t = { entries: m.entries, entries_qty: m.entries_qty, exits: m.exits, exits_qty: m.exits_qty, adjustments: m.adjustments, transfers: tr, imports: im, snapshot_lines: snap.lines, closing_quantity: snap.qty };
    await c.query('UPDATE year_closings SET totals = $2 WHERE year = $1', [year, JSON.stringify(t)]);
    return t;
  });
  await audit(req, 'archive.close', 'archive', year, totals);
  res.status(201).json({ year, totals });
}));

/** Annule la clôture de l'année la plus récente (les opérations redeviennent « actives »). */
router.delete('/archives/:year', requirePermission('archive.manage'), asyncHandler(async (req, res) => {
  const year = v.int(req.params.year, 'Année');
  await withTransaction(async (c) => {
    const latest = await c.query('SELECT MAX(year) AS y FROM year_closings');
    if (latest.rows[0].y !== year) throw new HttpError(409, 'Seule la clôture la plus récente peut être annulée.');
    await c.query('UPDATE stock_movements SET archive_year = NULL WHERE archive_year = $1', [year]);
    await c.query('UPDATE stock_transfers SET archive_year = NULL WHERE archive_year = $1', [year]);
    await c.query('UPDATE import_history SET archive_year = NULL WHERE archive_year = $1', [year]);
    await c.query('DELETE FROM year_closings WHERE year = $1', [year]);
  });
  await audit(req, 'archive.reopen', 'archive', year);
  res.json({ ok: true });
}));

/* ---------- Suppression d'une ligne d'historique (administrateur) ---------- */
// Supprime la LIGNE d'historique uniquement : le stock actuel n'est pas recalculé.
router.delete('/history/:kind/:id', requirePermission('history.delete'), asyncHandler(async (req, res) => {
  const kind = v.oneOf(req.params.kind, 'Type', ['entry', 'exit', 'adjustment', 'transfer', 'import']);
  const id = v.int(req.params.id, 'Identifiant');
  const removed = await withTransaction(async (c) => {
    let row;
    if (kind === 'transfer') {
      await c.query('DELETE FROM stock_movements WHERE transfer_id = $1', [id]);
      row = (await c.query('DELETE FROM stock_transfers WHERE id = $1 RETURNING *', [id])).rows[0];
      if (row) { await refreshAlerts(c, row.product_id, row.from_sector_id); await refreshAlerts(c, row.product_id, row.to_sector_id); }
    } else if (kind === 'import') {
      await c.query('UPDATE stock_movements SET import_id = NULL WHERE import_id = $1', [id]);
      row = (await c.query("DELETE FROM import_history WHERE id = $1 AND status <> 'draft' RETURNING id, filename, status, report", [id])).rows[0];
    } else {
      row = (await c.query('DELETE FROM stock_movements WHERE id = $1 AND movement_type = $2 RETURNING *', [id, kind])).rows[0];
      if (row) await refreshAlerts(c, row.product_id, row.sector_id);
    }
    if (!row) throw new HttpError(404, 'Ligne introuvable (déjà supprimée ?).');
    return row;
  });
  await audit(req, 'history.delete', kind, id, removed);
  res.json({ ok: true });
}));

export default router;
