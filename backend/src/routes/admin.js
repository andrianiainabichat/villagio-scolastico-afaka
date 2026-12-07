import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { query } from '../db/pool.js';
import { authenticate, requirePermission, scopeSector } from '../middleware/auth.js';
import { HttpError, asyncHandler } from '../utils/errors.js';
import { v } from '../utils/validate.js';
import { normalizeText } from '../utils/text.js';
import { audit } from '../services/auditService.js';
import { SETTING_DEFS, getSettings } from '../services/settingsService.js';
import { withTransaction } from '../db/pool.js';
import crypto from 'node:crypto';

const router = Router();

/* ---------- Utilisateurs ---------- */
const USER_SELECT = `SELECT u.id, u.full_name, u.username, u.email, u.status, u.sector_id, s.name AS sector_name,
  r.code AS role, r.label AS role_label, u.last_login_at, u.created_at, u.registration_note, u.reset_requested_at, u.must_change_password, u.photo_updated_at
  FROM users u JOIN roles r ON r.id = u.role_id LEFT JOIN sectors s ON s.id = u.sector_id`;

async function userPayload(body, partial = false) {
  const roleCode = v.oneOf(body.role, 'Rôle', ['admin', 'gestionnaire', 'responsable', 'consultant']);
  const status = v.oneOf(body.status ?? 'active', 'Statut', ['pending', 'active', 'disabled']);
  const sectorId = v.int(body.sector_id, 'Secteur', { required: roleCode === 'responsable' });
  if (sectorId) {
    const s = await query('SELECT id FROM sectors WHERE id = $1', [sectorId]);
    if (!s.rows[0]) throw new HttpError(400, 'Secteur invalide.');
  }
  const role = await query('SELECT id FROM roles WHERE code = $1', [roleCode]);
  return {
    full_name: v.string(body.full_name, 'Nom complet', { min: 3, max: 120 }),
    email: v.email(body.email),
    role_id: role.rows[0].id, status, sector_id: roleCode === 'responsable' ? sectorId : sectorId || null,
    username: partial && (body.username === undefined || body.username === null) ? null : v.username(body.username),
    ...(partial ? {} : { password: v.password(body.password) }),
  };
}

router.get('/users/pending-count', requirePermission('users.manage'), asyncHandler(async (_req, res) => {
  const { rows } = await query(`SELECT COUNT(*) FILTER (WHERE status = 'pending') AS pending,
                                       COUNT(*) FILTER (WHERE status = 'active' AND reset_requested_at IS NOT NULL) AS resets FROM users`);
  res.json(rows[0]);
}));

router.get('/users', requirePermission('users.manage'), asyncHandler(async (_req, res) => {
  const { rows } = await query(`${USER_SELECT} WHERE u.status <> 'deleted' ORDER BY (u.status = 'pending') DESC, u.full_name`);
  res.json({ users: rows });
}));

router.post('/users', requirePermission('users.manage'), asyncHandler(async (req, res) => {
  const p = await userPayload(req.body);
  try {
    const { rows } = await query(
      `INSERT INTO users (full_name, username, email, password_hash, role_id, sector_id, status) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [p.full_name, p.username, p.email, await bcrypt.hash(p.password, 12), p.role_id, p.sector_id, p.status],
    );
    await audit(req, 'user.create', 'user', rows[0].id, { username: p.username });
    res.status(201).json({ id: rows[0].id });
  } catch (e) {
    if (e.code === '23505') throw new HttpError(409, "Ce nom d'utilisateur ou cet email est déjà utilisé.");
    throw e;
  }
}));

router.patch('/users/:id', requirePermission('users.manage'), asyncHandler(async (req, res) => {
  const id = v.int(req.params.id, 'Utilisateur');
  const p = await userPayload(req.body, true);
  if (id === req.user.id && (p.status !== 'active' || p.role_id !== (await query("SELECT id FROM roles WHERE code = 'admin'")).rows[0].id)) {
    throw new HttpError(400, 'Vous ne pouvez pas désactiver ou rétrograder votre propre compte.');
  }
  try {
    const r = await query(
      `UPDATE users SET full_name=$2, email=$3, role_id=$4, sector_id=$5, status=$6, username=COALESCE($7, username), updated_at=now() WHERE id=$1 RETURNING id`,
      [id, p.full_name, p.email, p.role_id, p.sector_id, p.status, p.username],
    );
    if (!r.rows[0]) throw new HttpError(404, 'Utilisateur introuvable.');
  } catch (e) {
    if (e.code === '23505') throw new HttpError(409, "Cet email ou ce nom d'utilisateur est déjà utilisé.");
    throw e;
  }
  await audit(req, 'user.update', 'user', id, { status: p.status, role_id: p.role_id });
  res.json({ ok: true });
}));

// Photo de profil d'un utilisateur (un consultant ne voit que la sienne)
router.get('/users/:id/photo', asyncHandler(async (req, res) => {
  const id = v.int(req.params.id, 'Utilisateur');
  if (req.user.role === 'consultant' && id !== req.user.id) throw new HttpError(404, 'Aucune photo.');
  const { rows } = await query('SELECT mime, data FROM user_photos WHERE user_id = $1', [id]);
  if (!rows[0]) throw new HttpError(404, 'Aucune photo.');
  res.set({ 'Content-Type': rows[0].mime, 'Cache-Control': 'private, max-age=86400' });
  res.send(rows[0].data);
}));

// « Qui a fait quoi » : compteurs d'opérations et dernières actions d'un utilisateur
router.get('/users/:id/activity', requirePermission('users.manage'), asyncHandler(async (req, res) => {
  const id = v.int(req.params.id, 'Utilisateur');
  const u = (await query(`${USER_SELECT} WHERE u.id = $1`, [id])).rows[0];
  if (!u) throw new HttpError(404, 'Utilisateur introuvable.');
  const counts = (await query(
    `SELECT (SELECT COUNT(*) FROM stock_movements WHERE user_id = $1 AND movement_type = 'entry') AS entries,
            (SELECT COUNT(*) FROM stock_movements WHERE user_id = $1 AND movement_type = 'exit') AS exits,
            (SELECT COUNT(*) FROM stock_movements WHERE user_id = $1 AND movement_type = 'adjustment') AS adjustments,
            (SELECT COUNT(*) FROM stock_transfers WHERE user_id = $1) AS transfers,
            (SELECT COUNT(*) FROM import_history WHERE user_id = $1 AND status = 'completed') AS imports,
            (SELECT COUNT(*) FROM audit_log WHERE user_id = $1 AND action = 'login.success') AS logins`, [id])).rows[0];
  const entries = (await query(
    `SELECT id, action, entity, entity_id, details, ip, created_at FROM audit_log WHERE user_id = $1 ORDER BY id DESC LIMIT 60`, [id])).rows;
  res.json({ user: u, counts, entries });
}));

// Suppression d'un compte : définitive s'il n'a laissé aucune opération, sinon anonymisée pour conserver l'historique
router.delete('/users/:id', requirePermission('users.manage'), asyncHandler(async (req, res) => {
  const id = v.int(req.params.id, 'Utilisateur');
  if (id === req.user.id) throw new HttpError(400, 'Vous ne pouvez pas supprimer votre propre compte.');
  const mode = await withTransaction(async (c) => {
    const u = (await c.query('SELECT u.id, u.status, r.code AS role FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = $1 FOR UPDATE', [id])).rows[0];
    if (!u || u.status === 'deleted') throw new HttpError(404, 'Utilisateur introuvable.');
    if (u.role === 'admin' && u.status === 'active') {
      const others = (await c.query("SELECT COUNT(*) AS n FROM users x JOIN roles r ON r.id = x.role_id WHERE r.code = 'admin' AND x.status = 'active' AND x.id <> $1", [id])).rows[0].n;
      if (!others) throw new HttpError(409, "Impossible de supprimer le dernier administrateur actif.");
    }
    const used = (await c.query(
      `SELECT (EXISTS (SELECT 1 FROM stock_movements WHERE user_id = $1) OR EXISTS (SELECT 1 FROM stock_transfers WHERE user_id = $1)
               OR EXISTS (SELECT 1 FROM import_history WHERE user_id = $1)) AS used`, [id])).rows[0].used;
    if (!used) { await c.query('DELETE FROM users WHERE id = $1', [id]); return 'deleted'; }
    await c.query(
      `UPDATE users SET status = 'deleted', username = 'supprime-' || id, email = 'supprime-' || id || '@supprime.invalid',
              password_hash = $2, reset_requested_at = NULL, must_change_password = false, registration_note = NULL,
              photo_updated_at = NULL, updated_at = now() WHERE id = $1`,
      [id, await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10)]);
    await c.query('DELETE FROM user_photos WHERE user_id = $1', [id]);
    return 'archived';
  });
  await audit(req, 'user.delete', 'user', id, { mode });
  res.json({ ok: true, mode });
}));

function temporaryPassword() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  let p = '';
  for (let i = 0; i < 8; i++) p += letters[crypto.randomInt(letters.length)];
  return p + crypto.randomInt(10) + crypto.randomInt(10);
}

// Mot de passe temporaire (saisi ou généré) : l'utilisateur devra le changer dès sa connexion.
router.post('/users/:id/reset-password', requirePermission('users.manage'), asyncHandler(async (req, res) => {
  const id = v.int(req.params.id, 'Utilisateur');
  const generated = !req.body.password;
  const password = generated ? temporaryPassword() : v.password(req.body.password);
  const r = await query(
    'UPDATE users SET password_hash = $2, must_change_password = true, reset_requested_at = NULL, updated_at = now() WHERE id = $1 RETURNING id',
    [id, await bcrypt.hash(password, 12)]);
  if (!r.rows[0]) throw new HttpError(404, 'Utilisateur introuvable.');
  await audit(req, 'user.password_reset', 'user', id);
  res.json({ ok: true, temporary_password: generated ? password : undefined });
}));

/* ---------- Secteurs ---------- */
router.get('/sectors', asyncHandler(async (req, res) => {
  const only = scopeSector(req.user, null);
  const { rows } = await query(
    `SELECT s.*, (SELECT COUNT(*) FROM stocks st WHERE st.sector_id = s.id) AS products_count,
            (SELECT COUNT(*) FROM users u WHERE u.sector_id = s.id AND u.status = 'active') AS users_count
       FROM sectors s WHERE ($1::int IS NULL OR s.id = $1) ORDER BY s.name`,
    [only],
  );
  res.json({ sectors: rows });
}));

router.post('/sectors', requirePermission('sectors.manage'), asyncHandler(async (req, res) => {
  const name = v.string(req.body.name, 'Nom du secteur', { max: 100 });
  const code = normalizeText(name).replace(/\s+/g, '-').slice(0, 30);
  try {
    const { rows } = await query('INSERT INTO sectors (code, name, description) VALUES ($1,$2,$3) RETURNING id', [code, name, v.text(req.body.description, 'Description', { max: 500 })]);
    await audit(req, 'sector.create', 'sector', rows[0].id, { name });
    res.status(201).json({ id: rows[0].id });
  } catch (e) {
    if (e.code === '23505') throw new HttpError(409, 'Un secteur portant ce nom existe déjà.');
    throw e;
  }
}));

router.patch('/sectors/:id', requirePermission('sectors.manage'), asyncHandler(async (req, res) => {
  const id = v.int(req.params.id, 'Secteur');
  const name = v.string(req.body.name, 'Nom du secteur', { max: 100 });
  try {
    const r = await query('UPDATE sectors SET name=$2, description=$3, is_active=$4 WHERE id=$1 RETURNING id', [id, name, v.text(req.body.description, 'Description', { max: 500 }), v.bool(req.body.is_active, true)]);
    if (!r.rows[0]) throw new HttpError(404, 'Secteur introuvable.');
  } catch (e) {
    if (e.code === '23505') throw new HttpError(409, 'Un secteur portant ce nom existe déjà.');
    throw e;
  }
  await audit(req, 'sector.update', 'sector', id, { name });
  res.json({ ok: true });
}));

/* ---------- Paramètres & journal ---------- */
router.get('/settings', requirePermission('settings.manage', 'analytics.read'), asyncHandler(async (_req, res) => {
  res.json({ values: await getSettings(), definitions: SETTING_DEFS });
}));

router.put('/settings', requirePermission('settings.manage'), asyncHandler(async (req, res) => {
  for (const [key, def] of Object.entries(SETTING_DEFS)) {
    if (req.body[key] === undefined) continue;
    const n = v.number(req.body[key], def.label, { min: def.min, max: def.max });
    await query('INSERT INTO settings (key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()', [key, String(n)]);
  }
  await audit(req, 'settings.update', 'settings', null, req.body);
  res.json({ values: await getSettings() });
}));

router.get('/audit', requirePermission('audit.read'), asyncHandler(async (_req, res) => {
  const { rows } = await query(
    `SELECT a.id, a.action, a.entity, a.entity_id, a.details, a.ip, a.created_at, a.user_id, u.photo_updated_at AS user_photo, u.full_name AS user_name
       FROM audit_log a LEFT JOIN users u ON u.id = a.user_id ORDER BY a.id DESC LIMIT 200`,
  );
  res.json({ entries: rows });
}));

export default router;
