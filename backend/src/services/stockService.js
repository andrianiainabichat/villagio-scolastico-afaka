import { HttpError } from '../utils/errors.js';
import { refreshAlerts } from './alertService.js';

/**
 * Applique UN mouvement de stock de façon atomique (à appeler dans une transaction).
 * delta > 0 : ajoute ; delta < 0 : retire. Refuse tout stock négatif.
 */
export async function applyMovement(client, m) {
  const { type, productId, sectorId, userId } = m;
  const delta = Math.round(Number(m.delta) * 1000) / 1000; // la base stocke 3 décimales
  if (!delta) throw new HttpError(400, 'La quantité doit être d’au moins 0,001.');

  const prod = await client.query('SELECT name, is_active FROM products WHERE id = $1', [productId]);
  if (!prod.rows[0]) throw new HttpError(404, 'Produit introuvable.');
  if (!prod.rows[0].is_active) throw new HttpError(409, `Le produit « ${prod.rows[0].name} » est désactivé.`);
  const sec = await client.query('SELECT is_active FROM sectors WHERE id = $1', [sectorId]);
  if (!sec.rows[0]) throw new HttpError(404, 'Secteur introuvable.');
  if (!sec.rows[0].is_active) throw new HttpError(409, 'Ce secteur est désactivé.');

  await client.query('INSERT INTO stocks (product_id, sector_id, quantity) VALUES ($1,$2,0) ON CONFLICT (product_id, sector_id) DO NOTHING', [productId, sectorId]);
  const { rows } = await client.query('SELECT quantity FROM stocks WHERE product_id = $1 AND sector_id = $2 FOR UPDATE', [productId, sectorId]);
  const before = rows[0].quantity;
  const after = Math.round((before + delta) * 1000) / 1000;
  if (after < 0) {
    throw new HttpError(409, `Stock insuffisant pour « ${prod.rows[0].name} » : ${before} disponible(s), ${Math.abs(delta)} demandé(s).`);
  }
  await client.query('UPDATE stocks SET quantity = $3, updated_at = now() WHERE product_id = $1 AND sector_id = $2', [productId, sectorId, after]);
  const ins = await client.query(
    `INSERT INTO stock_movements (movement_type, product_id, sector_id, quantity, delta, quantity_after, supplier_id, user_id, reason, comment, movement_date, transfer_id, import_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,COALESCE($11::date, CURRENT_DATE),$12,$13) RETURNING *`,
    [type, productId, sectorId, Math.abs(delta), delta, after, m.supplierId ?? null, userId, m.reason ?? null, m.comment ?? null, m.date ?? null, m.transferId ?? null, m.importId ?? null],
  );
  await refreshAlerts(client, productId, sectorId);
  return ins.rows[0];
}

export const recordEntry = (client, p) => applyMovement(client, { ...p, type: 'entry', delta: Math.abs(p.quantity) });
export const recordExit = (client, p) => applyMovement(client, { ...p, type: 'exit', delta: -Math.abs(p.quantity) });

export async function recordAdjustment(client, { productId, sectorId, newQuantity, reason, userId, date }) {
  await client.query('INSERT INTO stocks (product_id, sector_id, quantity) VALUES ($1,$2,0) ON CONFLICT (product_id, sector_id) DO NOTHING', [productId, sectorId]);
  const { rows } = await client.query('SELECT quantity FROM stocks WHERE product_id = $1 AND sector_id = $2 FOR UPDATE', [productId, sectorId]);
  const delta = Math.round((newQuantity - rows[0].quantity) * 1000) / 1000;
  if (delta === 0) throw new HttpError(400, 'La quantité saisie est identique au stock actuel : aucun ajustement nécessaire.');
  return applyMovement(client, { type: 'adjustment', productId, sectorId, delta, reason, userId, date, comment: `Stock avant : ${rows[0].quantity}` });
}

export async function recordTransfer(client, { productId, fromSectorId, toSectorId, quantity, userId, comment, date }) {
  if (fromSectorId === toSectorId) throw new HttpError(400, 'Les secteurs source et destination doivent être différents.');
  // Verrouillage dans un ordre fixe pour éviter les blocages entre transferts simultanés
  for (const sid of [fromSectorId, toSectorId].sort((a, b) => a - b)) {
    await client.query('INSERT INTO stocks (product_id, sector_id, quantity) VALUES ($1,$2,0) ON CONFLICT (product_id, sector_id) DO NOTHING', [productId, sid]);
    await client.query('SELECT 1 FROM stocks WHERE product_id = $1 AND sector_id = $2 FOR UPDATE', [productId, sid]);
  }
  const tr = await client.query(
    `INSERT INTO stock_transfers (product_id, from_sector_id, to_sector_id, quantity, transfer_date, user_id, comment)
     VALUES ($1,$2,$3,$4,COALESCE($5::date, CURRENT_DATE),$6,$7) RETURNING *`,
    [productId, fromSectorId, toSectorId, quantity, date ?? null, userId, comment ?? null],
  );
  const transfer = tr.rows[0];
  const base = { productId, userId, date, comment, transferId: transfer.id };
  await applyMovement(client, { ...base, type: 'transfer_out', sectorId: fromSectorId, delta: -quantity, reason: 'Transfert sortant' });
  await applyMovement(client, { ...base, type: 'transfer_in', sectorId: toSectorId, delta: quantity, reason: 'Transfert entrant' });
  return transfer;
}
