import { query } from '../db/pool.js';

export const KIND_LABELS = { entry: 'Entrée', exit: 'Sortie', transfer: 'Transfert', adjustment: 'Ajustement', import: 'Importation' };

const BASE = `
WITH h AS (
  SELECT m.movement_type AS kind, m.id, m.movement_date AS event_date, m.created_at,
         m.product_id, p.name AS product_name, p.unit, m.sector_id, NULL::int AS sector_to_id,
         sec.name AS sector_label, m.quantity, m.delta, m.user_id, u.full_name AS user_name,
         sup.name AS supplier_name, m.reason, m.comment, m.archive_year, u.photo_updated_at AS user_photo
    FROM stock_movements m
    JOIN products p ON p.id = m.product_id
    JOIN sectors sec ON sec.id = m.sector_id
    JOIN users u ON u.id = m.user_id
    LEFT JOIN suppliers sup ON sup.id = m.supplier_id
   WHERE m.movement_type IN ('entry','exit','adjustment')
  UNION ALL
  SELECT 'transfer', t.id, t.transfer_date, t.created_at,
         t.product_id, p.name, p.unit, t.from_sector_id, t.to_sector_id,
         sf.name || ' → ' || st.name, t.quantity, t.quantity, t.user_id, u.full_name,
         NULL, 'Transfert entre secteurs', t.comment, t.archive_year, u.photo_updated_at
    FROM stock_transfers t
    JOIN products p ON p.id = t.product_id
    JOIN sectors sf ON sf.id = t.from_sector_id
    JOIN sectors st ON st.id = t.to_sector_id
    JOIN users u ON u.id = t.user_id
  UNION ALL
  SELECT 'import', i.id, i.created_at::date, i.created_at,
         NULL, NULL, NULL, i.sector_id, NULL::int,
         COALESCE(sec.name, '—'), NULL::numeric, NULL::numeric, i.user_id, u.full_name,
         NULL, 'Fichier : ' || i.filename,
         CASE WHEN i.report IS NULL THEN NULL
              ELSE (i.report->>'created') || ' produit(s) créé(s), ' || (i.report->>'movements') || ' mouvement(s), ' || (i.report->>'errors') || ' erreur(s)' END, i.archive_year, u.photo_updated_at
    FROM import_history i
    JOIN users u ON u.id = i.user_id
    LEFT JOIN sectors sec ON sec.id = i.sector_id
   WHERE i.status = 'completed'
)`;

function where(f, params) {
  const c = [];
  const add = (sql, val) => { params.push(val); c.push(sql.replace('?', `$${params.length}`)); };
  if (f.archive === 'all') { /* actifs + archives */ }
  else if (/^\d{4}$/.test(String(f.archive))) add('archive_year = ?', Number(f.archive));
  else c.push('archive_year IS NULL');
  if (f.kind && f.kind !== 'all') add('kind = ?', f.kind);
  if (f.from) add('event_date >= ?::date', f.from);
  if (f.to) add('event_date <= ?::date', f.to);
  if (f.productId) add('product_id = ?', f.productId);
  if (f.userId) add('user_id = ?', f.userId);
  if (f.sectorId) { params.push(f.sectorId); c.push(`(sector_id = $${params.length} OR sector_to_id = $${params.length})`); }
  return c.length ? `WHERE ${c.join(' AND ')}` : '';
}

export async function fetchHistory(filters, { limit = 25, offset = 0 } = {}) {
  const params = [];
  const w = where(filters, params);
  const total = await query(`${BASE} SELECT COUNT(*) AS n FROM h ${w}`, params);
  params.push(limit, offset);
  const { rows } = await query(
    `${BASE} SELECT * FROM h ${w} ORDER BY event_date DESC, created_at DESC, id DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );
  return { total: total.rows[0].n, rows: rows.map((r) => ({ ...r, kind_label: KIND_LABELS[r.kind] || r.kind })) };
}

export function parseHistoryFilters(q, sectorId) {
  const kinds = ['all', 'entry', 'exit', 'transfer', 'adjustment', 'import'];
  return {
    kind: kinds.includes(q.kind) ? q.kind : 'all',
    archive: q.archive === 'all' || /^\d{4}$/.test(q.archive || '') ? q.archive : 'active',
    from: /^\d{4}-\d{2}-\d{2}$/.test(q.from || '') ? q.from : null,
    to: /^\d{4}-\d{2}-\d{2}$/.test(q.to || '') ? q.to : null,
    productId: Number(q.product_id) > 0 ? Number(q.product_id) : null,
    userId: Number(q.user_id) > 0 ? Number(q.user_id) : null,
    sectorId,
  };
}
