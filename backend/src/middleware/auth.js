import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { query } from '../db/pool.js';
import { HttpError, asyncHandler } from '../utils/errors.js';

const PASSWORD_ROUTES = ['/api/auth/login', '/api/auth/me', '/api/auth/logout', '/api/auth/change-password'];

export const signToken = (userId, remember = false) =>
  jwt.sign({ sub: userId }, env.jwtSecret, { expiresIn: remember ? '30d' : env.jwtExpiresIn });

/** Vérifie le JWT puis recharge l'utilisateur, son rôle et ses permissions depuis la base. */
export const authenticate = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw new HttpError(401, 'Authentification requise.');
  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret);
  } catch {
    throw new HttpError(401, 'Session expirée ou invalide. Veuillez vous reconnecter.');
  }
  const { rows } = await query(
    `SELECT u.id, u.full_name, u.username, u.email, u.status, u.sector_id, u.must_change_password, u.photo_updated_at, r.code AS role, r.label AS role_label,
            s.name AS sector_name,
            COALESCE(array_agg(p.code) FILTER (WHERE p.code IS NOT NULL), '{}') AS permissions
       FROM users u
       JOIN roles r ON r.id = u.role_id
       LEFT JOIN sectors s ON s.id = u.sector_id
       LEFT JOIN role_permissions rp ON rp.role_id = r.id
       LEFT JOIN permissions p ON p.id = rp.permission_id
      WHERE u.id = $1
      GROUP BY u.id, r.code, r.label, s.name`,
    [payload.sub],
  );
  const user = rows[0];
  if (!user || user.status !== 'active') throw new HttpError(401, "Ce compte n'est plus actif.");
  if (user.must_change_password && !PASSWORD_ROUTES.includes(req.originalUrl.split('?')[0])) {
    throw new HttpError(403, 'Vous devez d’abord changer votre mot de passe temporaire.', { code: 'PASSWORD_CHANGE_REQUIRED' });
  }
  req.user = user;
  next();
});

export const requirePermission = (...codes) => (req, _res, next) => {
  const ok = codes.some((c) => req.user.permissions.includes(c));
  if (!ok) return next(new HttpError(403, "Vous n'avez pas l'autorisation d'effectuer cette action."));
  next();
};

/**
 * Secteur imposé par le rôle : un responsable ne voit QUE son secteur.
 * Renvoie un id de secteur, ou null (= tous les secteurs) pour admin/gestionnaire.
 */
export function scopeSector(user, requested) {
  if (user.role === 'responsable') {
    if (!user.sector_id) throw new HttpError(403, "Aucun secteur n'est affecté à votre compte.");
    return user.sector_id;
  }
  if (requested === undefined || requested === null || requested === '') return null;
  const n = Number(requested);
  if (!Number.isInteger(n) || n < 1) throw new HttpError(400, 'Secteur invalide.');
  return n;
}

export function assertSectorAccess(user, sectorId) {
  if (user.role === 'responsable' && Number(sectorId) !== user.sector_id) {
    throw new HttpError(403, "Ce secteur n'est pas accessible avec votre compte.");
  }
}
