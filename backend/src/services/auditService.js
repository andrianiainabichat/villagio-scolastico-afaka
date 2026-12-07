import { query } from '../db/pool.js';

/** Journalise une opération sensible. N'échoue jamais (ne bloque pas l'opération principale). */
export async function audit(req, action, entity = null, entityId = null, details = null, userId = null) {
  try {
    await query('INSERT INTO audit_log(user_id, action, entity, entity_id, details, ip) VALUES ($1,$2,$3,$4,$5,$6)', [
      userId ?? req?.user?.id ?? null,
      action,
      entity,
      entityId === null ? null : String(entityId),
      details ? JSON.stringify(details) : null,
      req?.ip || null,
    ]);
  } catch (e) {
    console.error('Journal d’audit indisponible :', e.message);
  }
}
