import { Router } from 'express';
import { query } from '../db/pool.js';
import { authenticate, requirePermission, scopeSector } from '../middleware/auth.js';
import { HttpError, asyncHandler } from '../utils/errors.js';
import { v, pagination } from '../utils/validate.js';
import { addDays, daysBetween, todayISO } from '../utils/text.js';
import { overview, comparePeriods } from '../services/analyticsService.js';
import { ask, SUGGESTIONS } from '../services/assistantService.js';
import { fetchHistory, parseHistoryFilters, KIND_LABELS } from '../services/historyService.js';
import { toPdf, toXlsx } from '../services/exportService.js';
import { audit } from '../services/auditService.js';

const router = Router();

/* ---------- Tableau de bord ---------- */
router.get('/dashboard', requirePermission('stock.read'), asyncHandler(async (req, res) => {
  const sectorId = scopeSector(req.user, req.query.sector_id);
  const to = v.date(req.query.to, 'Date de fin');
  const from = req.query.from ? v.date(req.query.from, 'Date de début') : addDays(to, -29);
  if (from > to) throw new HttpError(400, 'La date de début doit précéder la date de fin.');

  const kpi = await query(
    `SELECT COUNT(DISTINCT p.id) AS total_products,
            COUNT(DISTINCT p.id) FILTER (WHERE s.quantity > 0 AND p.min_threshold > 0 AND s.quantity <= p.min_threshold) AS low_products,
            COUNT(DISTINCT p.id) FILTER (WHERE s.quantity <= 0) AS out_products,
            COALESCE(SUM(s.quantity), 0) AS total_quantity
       FROM stocks s JOIN products p ON p.id = s.product_id
      WHERE p.is_active AND ($1::int IS NULL OR s.sector_id = $1)`, [sectorId]);
  const last = (type) => query(
    `SELECT m.id, m.movement_date, p.name AS product_name, p.unit, m.quantity, sec.name AS sector_name, u.full_name AS user_name, u.id AS user_id, u.photo_updated_at AS user_photo
       FROM stock_movements m JOIN products p ON p.id = m.product_id JOIN sectors sec ON sec.id = m.sector_id JOIN users u ON u.id = m.user_id
      WHERE m.movement_type = $2 AND ($1::int IS NULL OR m.sector_id = $1)
      ORDER BY m.movement_date DESC, m.id DESC LIMIT 8`, [sectorId, type]);
  const [entries, exits] = await Promise.all([last('entry'), last('exit')]);
  const bySector = await query(
    `SELECT sec.id, sec.name, COUNT(s.id) FILTER (WHERE p.is_active) AS products, COALESCE(SUM(s.quantity) FILTER (WHERE p.is_active), 0) AS quantity
       FROM sectors sec LEFT JOIN stocks s ON s.sector_id = sec.id LEFT JOIN products p ON p.id = s.product_id
      WHERE sec.is_active AND ($1::int IS NULL OR sec.id = $1) GROUP BY sec.id ORDER BY sec.name`, [sectorId]);
  const top = await query(
    `SELECT p.name, p.unit, SUM(m.quantity) AS total
       FROM stock_movements m JOIN products p ON p.id = m.product_id
      WHERE m.movement_type = 'exit' AND m.movement_date BETWEEN $2::date AND $3::date AND ($1::int IS NULL OR m.sector_id = $1)
      GROUP BY p.id ORDER BY total DESC LIMIT 6`, [sectorId, from, to]);
  const evo = await query(
    `SELECT m.movement_date AS date,
            COALESCE(SUM(m.quantity) FILTER (WHERE m.movement_type = 'entry'), 0) AS entries,
            COALESCE(SUM(m.quantity) FILTER (WHERE m.movement_type = 'exit'), 0) AS exits
       FROM stock_movements m
      WHERE m.movement_type IN ('entry','exit') AND m.movement_date BETWEEN $2::date AND $3::date AND ($1::int IS NULL OR m.sector_id = $1)
      GROUP BY m.movement_date ORDER BY m.movement_date`, [sectorId, from, to]);
  const len = daysBetween(from, to) + 1;
  const prevTo = addDays(from, -1);
  const prevFrom = addDays(prevTo, -(len - 1));
  const previous = await query(
    `SELECT COALESCE(SUM(m.quantity) FILTER (WHERE m.movement_type = 'entry'), 0) AS entries,
            COALESCE(SUM(m.quantity) FILTER (WHERE m.movement_type = 'exit'), 0) AS exits
       FROM stock_movements m
      WHERE m.movement_type IN ('entry','exit') AND m.movement_date BETWEEN $2::date AND $3::date AND ($1::int IS NULL OR m.sector_id = $1)`, [sectorId, prevFrom, prevTo]);
  const alerts = await query(
    `SELECT a.id, a.alert_type, a.message, sec.name AS sector_name FROM alerts a JOIN sectors sec ON sec.id = a.sector_id
      WHERE a.status = 'open' AND ($1::int IS NULL OR a.sector_id = $1)
      ORDER BY CASE a.alert_type WHEN 'out_of_stock' THEN 1 WHEN 'low_stock' THEN 2 ELSE 3 END, a.created_at DESC LIMIT 8`, [sectorId]);
  const alertsCount = await query(
    `SELECT COUNT(DISTINCT (a.product_id, a.sector_id)) AS n FROM alerts a JOIN products p ON p.id = a.product_id
      WHERE a.status = 'open' AND p.is_active AND ($1::int IS NULL OR a.sector_id = $1)`, [sectorId]);
  res.json({ range: { from, to }, alerts_count: alertsCount.rows[0].n, kpis: kpi.rows[0], last_entries: entries.rows, last_exits: exits.rows, by_sector: bySector.rows, top_consumed: top.rows, evolution: evo.rows, previous: previous.rows[0], alerts: alerts.rows });
}));

/* ---------- Analyses & prévisions ---------- */
router.get('/analytics/overview', requirePermission('analytics.read'), asyncHandler(async (req, res) => {
  res.json(await overview({ sectorId: scopeSector(req.user, req.query.sector_id) }));
}));

router.get('/analytics/compare', requirePermission('analytics.read'), asyncHandler(async (req, res) => {
  const sectorId = scopeSector(req.user, req.query.sector_id);
  const today = todayISO();
  const bTo = v.date(req.query.b_to, 'Fin période B');
  const bFrom = req.query.b_from ? v.date(req.query.b_from, 'Début période B') : addDays(bTo, -29);
  const aTo = req.query.a_to ? v.date(req.query.a_to, 'Fin période A') : addDays(bFrom, -1);
  const aFrom = req.query.a_from ? v.date(req.query.a_from, 'Début période A') : addDays(aTo, -29);
  if (aFrom > aTo || bFrom > bTo) throw new HttpError(400, 'Une période a une date de début postérieure à sa date de fin.');
  res.json({ today, periods: { a: { from: aFrom, to: aTo }, b: { from: bFrom, to: bTo } }, rows: await comparePeriods({ sectorId, aFrom, aTo, bFrom, bTo }) });
}));

/* ---------- Assistant ---------- */
router.get('/assistant/suggestions', requirePermission('assistant.use'), (_req, res) => res.json({ suggestions: SUGGESTIONS }));
router.post('/assistant/ask', requirePermission('assistant.use'), asyncHandler(async (req, res) => {
  const question = v.string(req.body.question, 'Question', { max: 300 });
  const sectorId = scopeSector(req.user, req.body.sector_id);
  res.json(await ask(question, req.user, sectorId, req.body.context));
}));

/* ---------- Historique & rapports ---------- */
router.get('/history', requirePermission('history.read'), asyncHandler(async (req, res) => {
  const sectorId = scopeSector(req.user, req.query.sector_id);
  const { page, pageSize, offset } = pagination(req.query);
  const out = await fetchHistory(parseHistoryFilters(req.query, sectorId), { limit: pageSize, offset });
  res.json({ ...out, page, pageSize });
}));

router.get('/history/users', requirePermission('history.read'), asyncHandler(async (req, res) => {
  const sectorId = scopeSector(req.user, null);
  const { rows } = await query(
    `SELECT DISTINCT u.id, u.full_name FROM users u WHERE ($1::int IS NULL OR u.sector_id = $1 OR u.id = $2) ORDER BY u.full_name`, [sectorId, req.user.id]);
  res.json({ users: rows });
}));

router.get('/reports/export', requirePermission('reports.export'), asyncHandler(async (req, res) => {
  const format = v.oneOf(req.query.format, 'Format', ['xlsx', 'pdf']);
  const report = v.oneOf(req.query.report || 'history', 'Rapport', ['history', 'stock', 'archive_stock']);
  const sectorId = scopeSector(req.user, req.query.sector_id);
  let def;
  if (report === 'archive_stock') {
    const year = v.int(req.query.year, 'Année');
    const { rows } = await query(
      `SELECT sector_name AS secteur, product_name AS produit, category_name AS categorie, quantity AS quantite, unit AS unite
         FROM stock_snapshots WHERE year = $1 ORDER BY sector_name, product_name`, [year]);
    def = {
      title: `Stock de clôture ${year}`, subtitle: `Stock au 31/12/${year} (= stock d'ouverture ${year + 1})`,
      columns: [['Secteur', 'secteur', 100], ['Produit', 'produit', 200], ['Catégorie', 'categorie', 120], ['Quantité', 'quantite', 70], ['Unité', 'unite', 60]].map(([header, key, width]) => ({ header, key, width })),
      rows,
    };
  } else if (report === 'stock') {
    const { rows } = await query(
      `SELECT sec.name AS secteur, p.name AS produit, c.name AS categorie, s.quantity AS quantite, p.unit AS unite, p.min_threshold AS seuil,
              CASE WHEN s.quantity <= 0 THEN 'Rupture' WHEN p.min_threshold > 0 AND s.quantity <= p.min_threshold THEN 'Stock faible' ELSE 'Normal' END AS etat
         FROM stocks s JOIN products p ON p.id = s.product_id JOIN sectors sec ON sec.id = s.sector_id LEFT JOIN categories c ON c.id = p.category_id
        WHERE p.is_active AND ($1::int IS NULL OR s.sector_id = $1) ORDER BY sec.name, p.name`, [sectorId]);
    def = {
      title: 'État des stocks', subtitle: sectorId ? 'Secteur filtré' : 'Tous les secteurs',
      columns: [['Secteur', 'secteur', 90], ['Produit', 'produit', 180], ['Catégorie', 'categorie', 110], ['Quantité', 'quantite', 60], ['Unité', 'unite', 50], ['Seuil', 'seuil', 50], ['État', 'etat', 80]].map(([header, key, width]) => ({ header, key, width })),
      rows,
    };
  } else {
    const { rows } = await fetchHistory(parseHistoryFilters(req.query, sectorId), { limit: 10000, offset: 0 });
    def = {
      title: 'Historique des opérations',
      subtitle: `Type : ${KIND_LABELS[req.query.kind] || 'tous'}${req.query.from ? `  ·  du ${req.query.from}` : ''}${req.query.to ? ` au ${req.query.to}` : ''}`,
      columns: [['Date', 'date', 60], ['Type', 'type', 60], ['Produit', 'produit', 150], ['Secteur', 'secteur', 110], ['Quantité', 'quantite', 55], ['Unité', 'unite', 40], ['Utilisateur', 'utilisateur', 100], ['Motif / détail', 'detail', 180]].map(([header, key, width]) => ({ header, key, width })),
      rows: rows.map((r) => ({ date: r.event_date, type: r.kind_label, produit: r.product_name || '—', secteur: r.sector_label, quantite: r.kind === 'adjustment' ? r.delta : r.quantity, unite: r.unit || '', utilisateur: r.user_name, detail: [r.reason, r.comment].filter(Boolean).join(' — ') })),
    };
  }
  const buf = format === 'xlsx' ? await toXlsx(def) : await toPdf(def);
  await audit(req, 'report.export', 'report', null, { report, format });
  res.setHeader('Content-Type', format === 'xlsx' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="afaka-${report}-${todayISO()}.${format}"`);
  res.send(buf);
}));

export default router;
