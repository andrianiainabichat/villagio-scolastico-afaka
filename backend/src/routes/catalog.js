import { Router } from 'express';
import { query, withTransaction } from '../db/pool.js';
import { assertSectorAccess, requirePermission, scopeSector } from '../middleware/auth.js';
import { HttpError, asyncHandler } from '../utils/errors.js';
import { v, pagination } from '../utils/validate.js';
import { normalizeText } from '../utils/text.js';
import { audit } from '../services/auditService.js';
import { refreshProductAlerts } from '../services/alertService.js';

const router = Router();

/* ---------- Catégories ---------- */
router.get('/categories', requirePermission('products.read'), asyncHandler(async (_req, res) => {
  const { rows } = await query('SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id) AS products_count FROM categories c ORDER BY c.name');
  res.json({ categories: rows });
}));
router.post('/categories', requirePermission('categories.write'), asyncHandler(async (req, res) => {
  const name = v.string(req.body.name, 'Nom de la catégorie', { max: 100 });
  try {
    const { rows } = await query('INSERT INTO categories (name, normalized_name, description) VALUES ($1,$2,$3) RETURNING id', [name, normalizeText(name), v.text(req.body.description, 'Description', { max: 500 })]);
    await audit(req, 'category.create', 'category', rows[0].id, { name });
    res.status(201).json({ id: rows[0].id });
  } catch (e) {
    if (e.code === '23505') throw new HttpError(409, 'Cette catégorie existe déjà.');
    throw e;
  }
}));
router.patch('/categories/:id', requirePermission('categories.write'), asyncHandler(async (req, res) => {
  const id = v.int(req.params.id, 'Catégorie');
  const name = v.string(req.body.name, 'Nom de la catégorie', { max: 100 });
  try {
    const r = await query('UPDATE categories SET name=$2, normalized_name=$3, description=$4 WHERE id=$1 RETURNING id', [id, name, normalizeText(name), v.text(req.body.description, 'Description', { max: 500 })]);
    if (!r.rows[0]) throw new HttpError(404, 'Catégorie introuvable.');
  } catch (e) {
    if (e.code === '23505') throw new HttpError(409, 'Cette catégorie existe déjà.');
    throw e;
  }
  await audit(req, 'category.update', 'category', id, { name });
  res.json({ ok: true });
}));
router.delete('/categories/:id', requirePermission('categories.write'), asyncHandler(async (req, res) => {
  const id = v.int(req.params.id, 'Catégorie');
  const used = await query('SELECT 1 FROM products WHERE category_id = $1 LIMIT 1', [id]);
  if (used.rows[0]) throw new HttpError(409, 'Cette catégorie est utilisée par des produits : impossible de la supprimer.');
  await query('DELETE FROM categories WHERE id = $1', [id]);
  await audit(req, 'category.delete', 'category', id);
  res.json({ ok: true });
}));

/* ---------- Fournisseurs ---------- */
const supplierBody = (b) => ({
  name: v.string(b.name, 'Nom du fournisseur', { max: 140 }),
  contact_name: v.string(b.contact_name, 'Contact', { required: false, max: 120 }),
  phone: v.string(b.phone, 'Téléphone', { required: false, max: 40 }),
  email: b.email ? v.email(b.email) : null,
  address: v.text(b.address, 'Adresse', { max: 500 }),
  notes: v.text(b.notes, 'Notes', { max: 1000 }),
});
router.get('/suppliers', requirePermission('suppliers.read'), asyncHandler(async (req, res) => {
  const search = `%${normalizeText(req.query.search || '')}%`;
  const { rows } = await query(
    `SELECT s.*, (SELECT COUNT(*) FROM stock_movements m WHERE m.supplier_id = s.id) AS movements_count
       FROM suppliers s WHERE s.normalized_name LIKE $1 ORDER BY s.is_active DESC, s.name`, [search]);
  res.json({ suppliers: rows });
}));
router.get('/suppliers/:id', requirePermission('suppliers.read'), asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT * FROM suppliers WHERE id = $1', [v.int(req.params.id, 'Fournisseur')]);
  if (!rows[0]) throw new HttpError(404, 'Fournisseur introuvable.');
  res.json({ supplier: rows[0] });
}));
router.post('/suppliers', requirePermission('suppliers.write'), asyncHandler(async (req, res) => {
  const b = supplierBody(req.body);
  try {
    const { rows } = await query(
      'INSERT INTO suppliers (name, normalized_name, contact_name, phone, email, address, notes) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id',
      [b.name, normalizeText(b.name), b.contact_name, b.phone, b.email, b.address, b.notes]);
    await audit(req, 'supplier.create', 'supplier', rows[0].id, { name: b.name });
    res.status(201).json({ id: rows[0].id });
  } catch (e) {
    if (e.code === '23505') throw new HttpError(409, 'Ce fournisseur existe déjà.');
    throw e;
  }
}));
router.patch('/suppliers/:id', requirePermission('suppliers.write'), asyncHandler(async (req, res) => {
  const id = v.int(req.params.id, 'Fournisseur');
  const b = supplierBody(req.body);
  try {
    const r = await query(
      'UPDATE suppliers SET name=$2, normalized_name=$3, contact_name=$4, phone=$5, email=$6, address=$7, notes=$8, is_active=$9 WHERE id=$1 RETURNING id',
      [id, b.name, normalizeText(b.name), b.contact_name, b.phone, b.email, b.address, b.notes, v.bool(req.body.is_active, true)]);
    if (!r.rows[0]) throw new HttpError(404, 'Fournisseur introuvable.');
  } catch (e) {
    if (e.code === '23505') throw new HttpError(409, 'Un fournisseur portant ce nom existe déjà.');
    throw e;
  }
  await audit(req, 'supplier.update', 'supplier', id, { name: b.name });
  res.json({ ok: true });
}));

router.delete('/suppliers/:id', requirePermission('suppliers.write'), asyncHandler(async (req, res) => {
  const id = v.int(req.params.id, 'Fournisseur');
  const found = await query('SELECT name, (SELECT COUNT(*) FROM stock_movements m WHERE m.supplier_id = suppliers.id) AS n FROM suppliers WHERE id = $1', [id]);
  if (!found.rows[0]) throw new HttpError(404, 'Fournisseur introuvable.');
  // Les mouvements passés sont conservés ; ils perdent seulement le lien vers ce fournisseur.
  await query('DELETE FROM suppliers WHERE id = $1', [id]);
  await audit(req, 'supplier.delete', 'supplier', id, { name: found.rows[0].name, unlinked_movements: found.rows[0].n });
  res.json({ ok: true, unlinked: found.rows[0].n });
}));

/* ---------- Produits ---------- */
const STATUS = (qty, thr) => (qty <= 0 ? 'out' : thr > 0 && qty <= thr ? 'low' : 'ok');

async function productBody(b) {
  const name = v.string(b.name, 'Nom du produit', { max: 160 });
  const categoryId = v.int(b.category_id, 'Catégorie', { required: false });
  if (categoryId) {
    const c = await query('SELECT 1 FROM categories WHERE id = $1', [categoryId]);
    if (!c.rows[0]) throw new HttpError(400, 'Catégorie invalide.');
  }
  return {
    name, normalized: normalizeText(name), reference: v.string(b.reference, 'Référence', { required: false, max: 60 }),
    categoryId, unit: v.string(b.unit || 'unité', 'Unité', { max: 30 }),
    threshold: v.number(b.min_threshold ?? 0, 'Seuil minimal', { min: 0 }), description: v.text(b.description, 'Description', { max: 1000 }),
  };
}

async function assertNoDuplicate(p, exceptId = null) {
  const byName = await query('SELECT id, name FROM products WHERE normalized_name = $1 AND ($2::int IS NULL OR id <> $2)', [p.normalized, exceptId]);
  if (byName.rows[0]) throw new HttpError(409, `Un produit similaire existe déjà : « ${byName.rows[0].name} ».`, { existing_id: byName.rows[0].id });
  if (p.reference) {
    const byRef = await query('SELECT id, name FROM products WHERE lower(reference) = lower($1) AND ($2::int IS NULL OR id <> $2)', [p.reference, exceptId]);
    if (byRef.rows[0]) throw new HttpError(409, `Cette référence est déjà utilisée par « ${byRef.rows[0].name} ».`);
  }
}

router.get('/products', requirePermission('products.read'), asyncHandler(async (req, res) => {
  const sectorId = scopeSector(req.user, req.query.sector_id);
  const { page, pageSize, offset } = pagination(req.query, { defaultSize: 20, maxSize: 500 });
  const params = [sectorId];
  const where = ['($1::int IS NULL OR s.id IS NOT NULL)'];
  const search = String(req.query.search || '').trim();
  if (search) { params.push(`%${normalizeText(search)}%`, `%${search}%`); where.push(`(p.normalized_name LIKE $${params.length - 1} OR p.reference ILIKE $${params.length})`); }
  if (Number(req.query.category_id) > 0) { params.push(Number(req.query.category_id)); where.push(`p.category_id = $${params.length}`); }
  if (req.query.active === 'true') where.push('p.is_active');
  if (req.query.active === 'false') where.push('NOT p.is_active');
  const status = req.query.status;
  const having = status === 'out' ? 'HAVING COALESCE(SUM(s.quantity),0) <= 0'
    : status === 'low' ? 'HAVING COALESCE(SUM(s.quantity),0) > 0 AND p.min_threshold > 0 AND COALESCE(SUM(s.quantity),0) <= p.min_threshold' : '';
  const base = `
    FROM products p
    LEFT JOIN categories c ON c.id = p.category_id
    LEFT JOIN stocks s ON s.product_id = p.id AND ($1::int IS NULL OR s.sector_id = $1)
    LEFT JOIN sectors sec ON sec.id = s.sector_id
    WHERE ${where.join(' AND ')}
    GROUP BY p.id, c.name ${having}`;
  const total = await query(`SELECT COUNT(*) AS n FROM (SELECT p.id ${base}) t`, params);
  params.push(pageSize, offset);
  const { rows } = await query(
    `SELECT p.*, c.name AS category_name, COALESCE(SUM(s.quantity),0) AS total_quantity,
            COALESCE(json_agg(json_build_object('sector_id', s.sector_id, 'sector_name', sec.name, 'quantity', s.quantity) ORDER BY sec.name) FILTER (WHERE s.id IS NOT NULL), '[]') AS stocks
       ${base} ORDER BY p.is_active DESC, p.name LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );
  res.json({ total: total.rows[0].n, page, pageSize, products: rows.map((r) => ({ ...r, status: STATUS(r.total_quantity, r.min_threshold) })) });
}));

/** Un responsable ne touche qu'aux produits présents dans SON secteur. */
async function assertOwnProduct(req, id, { exclusive = false } = {}) {
  if (req.user.role !== 'responsable') return;
  const own = await query('SELECT 1 FROM stocks WHERE product_id = $1 AND sector_id = $2', [id, req.user.sector_id]);
  if (!own.rows[0]) throw new HttpError(403, "Ce produit n'existe pas dans votre secteur.");
  if (exclusive) {
    const other = await query('SELECT 1 FROM stocks WHERE product_id = $1 AND sector_id <> $2', [id, req.user.sector_id]);
    if (other.rows[0]) throw new HttpError(403, "Ce produit est aussi utilisé par d'autres secteurs : demandez à un gestionnaire ou à l'administrateur.");
  }
}

router.post('/products', requirePermission('products.write'), asyncHandler(async (req, res) => {
  const p = await productBody(req.body);
  const resp = req.user.role === 'responsable';
  if (resp) {
    // Produit déjà connu de l'application : on le rattache simplement au secteur du responsable
    const known = await query('SELECT id FROM products WHERE normalized_name = $1 AND is_active', [p.normalized]);
    if (known.rows[0]) {
      await query('INSERT INTO stocks (product_id, sector_id, quantity) VALUES ($1,$2,0) ON CONFLICT DO NOTHING', [known.rows[0].id, req.user.sector_id]);
      await audit(req, 'product.attach_sector', 'product', known.rows[0].id, { sector_id: req.user.sector_id });
      return res.status(200).json({ id: known.rows[0].id, attached: true });
    }
  }
  await assertNoDuplicate(p);
  const sectorIds = resp ? [req.user.sector_id] : Array.isArray(req.body.sector_ids) ? [...new Set(req.body.sector_ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))] : [];
  const id = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `INSERT INTO products (name, normalized_name, reference, category_id, unit, min_threshold, description, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
      [p.name, p.normalized, p.reference, p.categoryId, p.unit, p.threshold, p.description, req.user.id]);
    for (const sid of sectorIds) {
      const ok = await client.query('SELECT 1 FROM sectors WHERE id = $1', [sid]);
      if (!ok.rows[0]) throw new HttpError(400, 'Secteur invalide.');
      await client.query('INSERT INTO stocks (product_id, sector_id, quantity) VALUES ($1,$2,0) ON CONFLICT DO NOTHING', [rows[0].id, sid]);
    }
    await refreshProductAlerts(client, rows[0].id);
    return rows[0].id;
  });
  await audit(req, 'product.create', 'product', id, { name: p.name });
  res.status(201).json({ id });
}));

router.get('/products/:id', requirePermission('products.read'), asyncHandler(async (req, res) => {
  const id = v.int(req.params.id, 'Produit');
  const sectorId = scopeSector(req.user, null);
  const prod = await query('SELECT p.*, c.name AS category_name FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE p.id = $1', [id]);
  if (!prod.rows[0]) throw new HttpError(404, 'Produit introuvable.');
  const stocks = await query(
    `SELECT s.sector_id, sec.name AS sector_name, s.quantity FROM stocks s JOIN sectors sec ON sec.id = s.sector_id
      WHERE s.product_id = $1 AND ($2::int IS NULL OR s.sector_id = $2) ORDER BY sec.name`, [id, sectorId]);
  if (sectorId && !stocks.rows.length) throw new HttpError(403, "Ce produit n'existe pas dans votre secteur.");
  const history = await query(
    `SELECT m.id, m.movement_type, m.movement_date, m.quantity, m.delta, m.quantity_after, m.reason, m.comment,
            sec.name AS sector_name, u.full_name AS user_name, u.id AS user_id, u.photo_updated_at AS user_photo, sup.name AS supplier_name
       FROM stock_movements m JOIN sectors sec ON sec.id = m.sector_id JOIN users u ON u.id = m.user_id LEFT JOIN suppliers sup ON sup.id = m.supplier_id
      WHERE m.product_id = $1 AND ($2::int IS NULL OR m.sector_id = $2) ORDER BY m.movement_date DESC, m.id DESC LIMIT 100`, [id, sectorId]);
  res.json({ product: prod.rows[0], stocks: stocks.rows, history: history.rows });
}));

router.patch('/products/:id', requirePermission('products.write'), asyncHandler(async (req, res) => {
  const id = v.int(req.params.id, 'Produit');
  await assertOwnProduct(req, id);
  const p = await productBody(req.body);
  await assertNoDuplicate(p, id);
  await withTransaction(async (client) => {
    const r = await client.query(
      `UPDATE products SET name=$2, normalized_name=$3, reference=$4, category_id=$5, unit=$6, min_threshold=$7, description=$8, updated_at=now()
        WHERE id=$1 RETURNING id`, [id, p.name, p.normalized, p.reference, p.categoryId, p.unit, p.threshold, p.description]);
    if (!r.rows[0]) throw new HttpError(404, 'Produit introuvable.');
    await refreshProductAlerts(client, id);
  });
  await audit(req, 'product.update', 'product', id, { name: p.name });
  res.json({ ok: true });
}));

router.patch('/products/:id/active', requirePermission('products.write'), asyncHandler(async (req, res) => {
  const id = v.int(req.params.id, 'Produit');
  const active = v.bool(req.body.is_active);
  await assertOwnProduct(req, id, { exclusive: !active });
  await withTransaction(async (client) => {
    const r = await client.query('UPDATE products SET is_active=$2, updated_at=now() WHERE id=$1 RETURNING id', [id, active]);
    if (!r.rows[0]) throw new HttpError(404, 'Produit introuvable.');
    await refreshProductAlerts(client, id);
  });
  await audit(req, active ? 'product.activate' : 'product.deactivate', 'product', id);
  res.json({ ok: true });
}));

router.post('/products/:id/sectors', requirePermission('products.write'), asyncHandler(async (req, res) => {
  const id = v.int(req.params.id, 'Produit');
  const sid = v.int(req.body.sector_id, 'Secteur');
  assertSectorAccess(req.user, sid);
  await query('INSERT INTO stocks (product_id, sector_id, quantity) VALUES ($1,$2,0) ON CONFLICT DO NOTHING', [id, sid]);
  await audit(req, 'product.add_sector', 'product', id, { sector_id: sid });
  res.json({ ok: true });
}));

export default router;
