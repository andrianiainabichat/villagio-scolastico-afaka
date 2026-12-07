import { Router } from 'express';
import { query, withTransaction } from '../db/pool.js';
import { authenticate, requirePermission, scopeSector, assertSectorAccess } from '../middleware/auth.js';
import { HttpError, asyncHandler } from '../utils/errors.js';
import { v } from '../utils/validate.js';
import { normalizeText } from '../utils/text.js';
import { audit } from '../services/auditService.js';
import { recordAdjustment, recordEntry, recordExit, recordTransfer } from '../services/stockService.js';
import { refreshAllAlerts } from '../services/alertService.js';

const router = Router();

router.get('/stock', requirePermission('stock.read'), asyncHandler(async (req, res) => {
  const sectorId = scopeSector(req.user, req.query.sector_id);
  const params = [sectorId];
  let extra = '';
  const search = String(req.query.search || '').trim();
  if (search) { params.push(`%${normalizeText(search)}%`); extra += ` AND p.normalized_name LIKE $${params.length}`; }
  const { rows } = await query(
    `SELECT s.product_id, p.name AS product_name, p.unit, p.min_threshold, c.name AS category_name,
            s.sector_id, sec.name AS sector_name, s.quantity, s.updated_at,
            CASE WHEN s.quantity <= 0 THEN 'out' WHEN p.min_threshold > 0 AND s.quantity <= p.min_threshold THEN 'low' ELSE 'ok' END AS status
       FROM stocks s JOIN products p ON p.id = s.product_id JOIN sectors sec ON sec.id = s.sector_id LEFT JOIN categories c ON c.id = p.category_id
      WHERE p.is_active AND ($1::int IS NULL OR s.sector_id = $1) ${extra}
      ORDER BY sec.name, p.name LIMIT 2000`, params);
  res.json({ stock: rows });
}));

router.post('/stock/entries', requirePermission('movement.entry'), asyncHandler(async (req, res) => {
  const sectorId = scopeSector(req.user, req.body.sector_id) ?? v.int(req.body.sector_id, 'Secteur destinataire');
  if (req.user.role === 'responsable' && req.body.sector_id && Number(req.body.sector_id) !== sectorId) assertSectorAccess(req.user, req.body.sector_id);
  const p = {
    productId: v.int(req.body.product_id, 'Produit'), sectorId,
    quantity: v.number(req.body.quantity, 'Quantité', { positive: true }),
    date: v.date(req.body.date, 'Date'), supplierId: v.int(req.body.supplier_id, 'Fournisseur', { required: false }),
    comment: v.text(req.body.comment, 'Commentaire', { max: 500 }), userId: req.user.id,
  };
  const m = await withTransaction((c) => recordEntry(c, p));
  await audit(req, 'stock.entry', 'movement', m.id, { product_id: p.productId, sector_id: sectorId, quantity: p.quantity });
  res.status(201).json({ movement: m });
}));

router.post('/stock/exits', requirePermission('movement.exit'), asyncHandler(async (req, res) => {
  const sectorId = scopeSector(req.user, req.body.sector_id) ?? v.int(req.body.sector_id, 'Secteur concerné');
  if (req.user.role === 'responsable' && req.body.sector_id && Number(req.body.sector_id) !== sectorId) assertSectorAccess(req.user, req.body.sector_id);
  const p = {
    productId: v.int(req.body.product_id, 'Produit'), sectorId,
    quantity: v.number(req.body.quantity, 'Quantité', { positive: true }),
    date: v.date(req.body.date, 'Date'), reason: v.string(req.body.reason, 'Motif', { max: 200 }),
    comment: v.text(req.body.comment, 'Commentaire', { max: 500 }), userId: req.user.id,
  };
  const m = await withTransaction((c) => recordExit(c, p));
  await audit(req, 'stock.exit', 'movement', m.id, { product_id: p.productId, sector_id: sectorId, quantity: p.quantity });
  res.status(201).json({ movement: m });
}));

router.post('/stock/transfers', requirePermission('transfer.create'), asyncHandler(async (req, res) => {
  const p = {
    productId: v.int(req.body.product_id, 'Produit'),
    fromSectorId: v.int(req.body.from_sector_id, 'Secteur source'), toSectorId: v.int(req.body.to_sector_id, 'Secteur destinataire'),
    quantity: v.number(req.body.quantity, 'Quantité', { positive: true }),
    date: v.date(req.body.date, 'Date'), comment: v.text(req.body.comment, 'Commentaire', { max: 500 }), userId: req.user.id,
  };
  assertSectorAccess(req.user, p.fromSectorId);
  const t = await withTransaction((c) => recordTransfer(c, p));
  await audit(req, 'stock.transfer', 'transfer', t.id, { product_id: p.productId, from: p.fromSectorId, to: p.toSectorId, quantity: p.quantity });
  res.status(201).json({ transfer: t });
}));

router.post('/stock/adjustments', requirePermission('adjustment.create'), asyncHandler(async (req, res) => {
  const p = {
    productId: v.int(req.body.product_id, 'Produit'), sectorId: scopeSector(req.user, req.body.sector_id) ?? v.int(req.body.sector_id, 'Secteur'),
    newQuantity: v.number(req.body.new_quantity, 'Quantité constatée', { min: 0 }),
    reason: v.string(req.body.reason, 'Justification', { min: 5, max: 300 }), date: v.date(req.body.date, 'Date'), userId: req.user.id,
  };
  const m = await withTransaction((c) => recordAdjustment(c, p));
  await audit(req, 'stock.adjustment', 'movement', m.id, { product_id: p.productId, sector_id: p.sectorId, delta: m.delta, reason: p.reason });
  res.status(201).json({ movement: m });
}));

/* ---------- Alertes ---------- */
router.get('/alerts', requirePermission('stock.read'), asyncHandler(async (req, res) => {
  const sectorId = scopeSector(req.user, req.query.sector_id);
  const { rows } = await query(
    `SELECT a.id, a.alert_type, a.message, a.quantity_at_alert, a.created_at, a.product_id, p.name AS product_name, p.unit, a.sector_id, sec.name AS sector_name
       FROM alerts a JOIN products p ON p.id = a.product_id JOIN sectors sec ON sec.id = a.sector_id
      WHERE a.status = 'open' AND ($1::int IS NULL OR a.sector_id = $1)
      ORDER BY CASE a.alert_type WHEN 'out_of_stock' THEN 1 WHEN 'low_stock' THEN 2 ELSE 3 END, p.name`, [sectorId]);
  res.json({ alerts: rows });
}));

router.get('/alerts/count', requirePermission('stock.read'), asyncHandler(async (req, res) => {
  const sectorId = scopeSector(req.user, req.query.sector_id);
  const { rows } = await query(
    `SELECT COUNT(DISTINCT (a.product_id, a.sector_id)) AS total,
            COUNT(*) FILTER (WHERE a.alert_type = 'out_of_stock') AS out_of_stock,
            COUNT(*) FILTER (WHERE a.alert_type = 'low_stock') AS low_stock,
            COUNT(*) FILTER (WHERE a.alert_type = 'reorder') AS reorder
       FROM alerts a JOIN products p ON p.id = a.product_id
      WHERE a.status = 'open' AND p.is_active AND ($1::int IS NULL OR a.sector_id = $1)`, [sectorId]);
  res.json(rows[0]);
}));

router.post('/alerts/refresh', requirePermission('settings.manage', 'products.write'), asyncHandler(async (req, res) => {
  const n = await refreshAllAlerts();
  await audit(req, 'alerts.refresh', 'alerts', null, { checked: n });
  res.json({ checked: n });
}));

export default router;
