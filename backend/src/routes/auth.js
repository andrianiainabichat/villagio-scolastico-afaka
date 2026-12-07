import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { query } from '../db/pool.js';
import { authenticate, signToken } from '../middleware/auth.js';
import { HttpError, asyncHandler } from '../utils/errors.js';
import { v } from '../utils/validate.js';
import { audit } from '../services/auditService.js';
import { getSettings } from '../services/settingsService.js';
import multer from 'multer';
import { withTransaction } from '../db/pool.js';

const router = Router();
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false, message: { error: 'Trop de tentatives. Réessayez dans quelques minutes.' } });
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', 10);

const publicUser = (u) => ({
  id: u.id, full_name: u.full_name, username: u.username, email: u.email, role: u.role, role_label: u.role_label,
  sector_id: u.sector_id, sector_name: u.sector_name, permissions: u.permissions, must_change_password: !!u.must_change_password, photo_updated_at: u.photo_updated_at,
});

router.post('/login', limiter, asyncHandler(async (req, res) => {
  const identifier = v.string(req.body.identifier, 'Identifiant', { max: 160 }).toLowerCase();
  const password = String(req.body.password || '');
  const { rows } = await query(
    `SELECT u.id, u.password_hash, u.status, r.code AS role FROM users u JOIN roles r ON r.id = u.role_id WHERE lower(u.email) = $1 OR lower(u.username) = $1`,
    [identifier],
  );
  const u = rows[0];
  const ok = await bcrypt.compare(password, u ? u.password_hash : DUMMY_HASH);
  if (!u || !ok) {
    await audit(req, 'login.failed', 'user', null, { identifier });
    throw new HttpError(401, 'Identifiant ou mot de passe incorrect.');
  }
  // Onglet de connexion : « Administrateur » ou « Utilisateur » (gestionnaire, responsable, consultant)
  const portal = req.body.portal;
  if (portal === 'admin' && u.role !== 'admin') throw new HttpError(403, "Ce compte n'est pas un compte administrateur. Utilisez l'onglet « Utilisateur ».");
  if (portal === 'user' && u.role === 'admin') throw new HttpError(403, "Les administrateurs se connectent par l'onglet « Administrateur ».");
  if (u.status === 'pending') throw new HttpError(403, "Votre compte est en attente de validation par un administrateur.");
  if (u.status === 'disabled') throw new HttpError(403, 'Ce compte a été désactivé. Contactez un administrateur.');
  await query('UPDATE users SET last_login_at = now() WHERE id = $1', [u.id]);
  await audit(req, 'login.success', 'user', u.id, null, u.id);
  const token = signToken(u.id, v.bool(req.body.remember));
  req.headers.authorization = `Bearer ${token}`;
  await new Promise((resolve, reject) => authenticate(req, res, (e) => (e ? reject(e) : resolve())));
  res.json({ token, user: publicUser(req.user) });
}));

// Configuration publique minimale : les demandes d'inscription sont-elles ouvertes ?
router.get('/config', asyncHandler(async (_req, res) => {
  res.json({ registration_open: (await getSettings()).registration_open === 1 });
}));

// Demande d'accès (consultant, lecture seule) : le compte reste « en attente » jusqu'à validation par l'administrateur.
router.post('/register', limiter, asyncHandler(async (req, res) => {
  if ((await getSettings()).registration_open !== 1) throw new HttpError(403, "Les demandes d'inscription sont fermées. Contactez l'administrateur.");
  const full_name = v.string(req.body.full_name, 'Nom complet', { min: 3, max: 120 });
  const username = v.username(req.body.username);
  const email = v.email(req.body.email);
  const password = v.password(req.body.password);
  const note = v.string(req.body.registration_note, "Motif de la demande", { min: 5, max: 300 });
  const role = await query("SELECT id FROM roles WHERE code = 'consultant'");
  const hash = await bcrypt.hash(password, 12);
  try {
    const { rows } = await query(
      `INSERT INTO users (full_name, username, email, password_hash, role_id, status, registration_note)
       VALUES ($1,$2,$3,$4,$5,'pending',$6) RETURNING id`,
      [full_name, username, email, hash, role.rows[0].id, note],
    );
    await audit(req, 'user.register', 'user', rows[0].id, { username }, rows[0].id);
  } catch (e) {
    if (e.code === '23505') throw new HttpError(409, "Ce nom d'utilisateur ou cet email est déjà utilisé.");
    throw e;
  }
  res.status(201).json({ message: "Demande envoyée. Votre compte sera activé (en lecture seule) après validation par l'administrateur." });
}));

// Mot de passe oublié : l'administrateur est prévenu (aucun email). Réponse identique que le compte existe ou non.
router.post('/forgot-password', limiter, asyncHandler(async (req, res) => {
  const identifier = v.string(req.body.identifier, 'Identifiant', { max: 160 }).toLowerCase();
  const { rows } = await query(
    `UPDATE users SET reset_requested_at = now()
      WHERE status = 'active' AND role_id <> (SELECT id FROM roles WHERE code = 'admin') AND (lower(email) = $1 OR lower(username) = $1) RETURNING id`, [identifier]);
  if (rows[0]) await audit(req, 'user.forgot_password', 'user', rows[0].id, null, rows[0].id);
  res.json({ message: "Si ce compte existe et est actif, l'administrateur a été prévenu. Il vous communiquera un mot de passe temporaire." });
}));

router.get('/me', authenticate, (req, res) => res.json({ user: publicUser(req.user) }));

router.post('/logout', authenticate, asyncHandler(async (req, res) => {
  await audit(req, 'logout', 'user', req.user.id);
  res.json({ ok: true });
}));

router.post('/change-password', authenticate, asyncHandler(async (req, res) => {
  const next = v.password(req.body.new_password);
  const { rows } = await query('SELECT password_hash FROM users WHERE id = $1', [req.user.id]);
  if (!(await bcrypt.compare(String(req.body.current_password || ''), rows[0].password_hash))) {
    throw new HttpError(400, 'Le mot de passe actuel est incorrect.');
  }
  if (String(req.body.current_password) === next) throw new HttpError(400, "Le nouveau mot de passe doit être différent de l'actuel.");
  await query('UPDATE users SET password_hash = $2, must_change_password = false, reset_requested_at = NULL, updated_at = now() WHERE id = $1', [req.user.id, await bcrypt.hash(next, 12)]);
  await audit(req, 'user.password_change', 'user', req.user.id);
  res.json({ ok: true });
}));

// Mon compte : nom et email modifiables par l'utilisateur lui-même
router.patch('/profile', authenticate, asyncHandler(async (req, res) => {
  const full_name = v.string(req.body.full_name, 'Nom complet', { min: 3, max: 120 });
  const email = v.email(req.body.email);
  try {
    await query('UPDATE users SET full_name = $2, email = $3, updated_at = now() WHERE id = $1', [req.user.id, full_name, email]);
  } catch (e) {
    if (e.code === '23505') throw new HttpError(409, 'Cet email est déjà utilisé.');
    throw e;
  }
  await audit(req, 'user.profile_update', 'user', req.user.id);
  res.json({ ok: true });
}));

/* ---------- Photo de profil (stockée en base, redimensionnée par le navigateur) ---------- */
const photoUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 400 * 1024, files: 1 } });
function sniffImage(b) {
  if (b.length > 12 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 12 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.length > 12 && b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  return null;
}

router.put('/photo', authenticate, photoUpload.single('photo'), asyncHandler(async (req, res) => {
  if (!req.file) throw new HttpError(400, 'Aucune photo reçue.');
  const mime = sniffImage(req.file.buffer);
  if (!mime) throw new HttpError(400, 'Format non accepté : utilisez une image JPEG, PNG ou WebP.');
  const stamp = await withTransaction(async (c) => {
    await c.query(
      `INSERT INTO user_photos (user_id, mime, data) VALUES ($1,$2,$3)
       ON CONFLICT (user_id) DO UPDATE SET mime = EXCLUDED.mime, data = EXCLUDED.data, updated_at = now()`, [req.user.id, mime, req.file.buffer]);
    return (await c.query('UPDATE users SET photo_updated_at = now() WHERE id = $1 RETURNING photo_updated_at', [req.user.id])).rows[0].photo_updated_at;
  });
  await audit(req, 'user.photo_update', 'user', req.user.id);
  res.json({ photo_updated_at: stamp });
}));

router.delete('/photo', authenticate, asyncHandler(async (req, res) => {
  await withTransaction(async (c) => {
    await c.query('DELETE FROM user_photos WHERE user_id = $1', [req.user.id]);
    await c.query('UPDATE users SET photo_updated_at = NULL WHERE id = $1', [req.user.id]);
  });
  await audit(req, 'user.photo_delete', 'user', req.user.id);
  res.json({ ok: true });
}));

export default router;
