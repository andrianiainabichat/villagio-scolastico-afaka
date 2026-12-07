// Assistant à règles (aucune IA externe) : comprend les reformulations, les fautes légères,
// les périodes et les noms de secteurs/produits ; répond à partir des données réelles (toujours
// limitées aux autorisations de l'utilisateur) et explique l'application. Il ne modifie jamais rien.
import { query } from '../db/pool.js';
import { addDays, normalizeText, todayISO } from '../utils/text.js';
import {
  EXAMPLES, FOLLOW_UP, detectConcepts, extractLimit, matchEntities, parsePeriod, scoreIntents,
} from '../utils/nlu.js';
import { matchTopic } from '../utils/appHelp.js';
import { comparePeriods, overview } from './analyticsService.js';

export const SUGGESTIONS = [
  'Fais-moi un résumé de la situation',
  'Quels produits sont en rupture ?',
  'Quels produits dois-je réapprovisionner ?',
  'Quels sont les produits les plus consommés ce mois-ci ?',
  'Quelles sont les dernières entrées ?',
  'Comment enregistrer une sortie de stock ?',
];

const col = (key, label) => ({ key, label });
const COLS = {
  produit: col('produit', 'Produit'), secteur: col('secteur', 'Secteur'), quantite: col('quantite', 'Quantité'), unite: col('unite', 'Unité'),
  seuil: col('seuil', 'Seuil'), statut: col('statut', 'État'), date: col('date', 'Date'), utilisateur: col('utilisateur', 'Par'),
  fournisseur: col('fournisseur', 'Fournisseur'), detail: col('detail', 'Détail'), total: col('total', 'Total sorti'),
  jours: col('jours', 'Jours restants'), commander: col('commander', 'À commander'), conso: col('conso', 'Conso./jour'),
  variation: col('variation', 'Variation'), periode_a: col('periode_a', 'Période A'), periode_b: col('periode_b', 'Période B'),
  de: col('de', 'De'), vers: col('vers', 'Vers'), categorie: col('categorie', 'Catégorie'), produits: col('produits', 'Produits'),
  ruptures: col('ruptures', 'Ruptures'), faibles: col('faibles', 'Stocks faibles'), contact: col('contact', 'Contact'), motif: col('motif', 'Motif'),
  nombre: col('nombre', 'Nombre'), type: col('type', 'Type'),
};
const cols = (...keys) => keys.map((k) => COLS[k]);
const statut = (q, thr) => (q <= 0 ? 'Rupture' : thr > 0 && q <= thr ? 'Stock faible' : 'Normal');
const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
const nf = (n) => (n === null || n === undefined ? '—' : Number(n).toLocaleString('fr-FR', { maximumFractionDigits: 2 }));
const R = (answer, extra = {}) => ({ answer, ...extra });

async function loadEntities(sectorScope) {
  const [sectors, products, categories, suppliers] = await Promise.all([
    query('SELECT id, name FROM sectors WHERE is_active'),
    query(`SELECT DISTINCT p.id, p.name, p.unit FROM products p JOIN stocks s ON s.product_id = p.id
            WHERE p.is_active AND ($1::int IS NULL OR s.sector_id = $1)`, [sectorScope]),
    query('SELECT id, name FROM categories'),
    query('SELECT id, name FROM suppliers WHERE is_active'),
  ]);
  return { sectors: sectors.rows, products: products.rows, categories: categories.rows, suppliers: suppliers.rows };
}

/* ---------- Exécution des intentions ---------- */
const RUNNERS = {
  async greet({ user }) {
    return R(`Bonjour ${user.full_name.split(' ')[0]} ! Je peux vous renseigner sur vos stocks (ruptures, alertes, consommation, prévisions, historique) et sur l'utilisation de l'application. Que souhaitez-vous savoir ?`, { followups: SUGGESTIONS.slice(0, 4) });
  },
  async thanks() { return R('Avec plaisir ! N’hésitez pas si vous avez une autre question sur vos stocks ou sur l’application.', { followups: SUGGESTIONS.slice(0, 3) }); },
  async bye() { return R('À bientôt ! Pensez à consulter les alertes de temps en temps.'); },
  async capabilities() {
    return R("Voici ce que je sais faire :\n\n**Sur vos stocks** (données réelles, jamais inventées)\n• ruptures, stocks faibles, produits à réapprovisionner, alertes ;\n• produits les plus / moins consommés, tendances, anomalies, comparaison de périodes ;\n• stock d'un produit, d'un secteur ou d'une catégorie, prévisions d'épuisement ;\n• dernières entrées, sorties, transferts, ajustements, fournisseurs ;\n• résumé global de la situation.\n\n**Sur l'application** : comment ajouter un produit, enregistrer une entrée/sortie, importer un fichier, clôturer l'année, gérer les utilisateurs, exporter, comprendre les alertes et les prévisions…\n\nVous pouvez préciser un **secteur** (« à la cantine »), une **période** (« ce mois-ci », « 30 derniers jours », « en novembre ») ou un nombre (« top 5 »). Je ne modifie jamais vos stocks.", { followups: SUGGESTIONS });
  },

  async out_of_stock(c) {
    const rows = await stockRows(c, 's.quantity <= 0');
    const tracked = await trackedCount(c);
    if (!rows.length) return R(`Aucun produit n'est en rupture${c.note}${tracked ? ` sur ${plural(tracked, 'produit suivi', 'produits suivis')}` : ''}.`, { followups: ['Quels produits ont un stock faible ?', 'Fais-moi un résumé de la situation'], link: '/alerts' });
    let a = `${plural(rows.length, 'produit est', 'produits sont')} en rupture${c.note}${tracked ? ` sur ${tracked} suivis` : ''}.`;
    if (tracked > 0 && rows.length >= tracked) a += " Tous les produits sont à 0 : aucune quantité n'a encore été enregistrée. Ajoutez des **entrées** (Mouvements de stock → Entrée) ou importez un fichier en choisissant la nature « Entrées ».";
    return R(a, { table: { columns: cols('produit', 'secteur', 'quantite', 'unite'), rows: rows.slice(0, c.limit || 30) }, link: '/alerts', followups: ['Quels produits dois-je réapprovisionner ?', 'Comment enregistrer une entrée de stock ?'] });
  },
  async low_stock(c) {
    const rows = await stockRows(c, 's.quantity > 0 AND p.min_threshold > 0 AND s.quantity <= p.min_threshold');
    if (!rows.length) return R(`Aucun produit n'est sous son seuil d'alerte${c.note}.`, { followups: ['Quels produits sont en rupture ?', 'Fais-moi un résumé de la situation'] });
    return R(`${plural(rows.length, 'produit a', 'produits ont')} un stock faible${c.note} (quantité inférieure ou égale au seuil d'alerte) :`, { table: { columns: cols('produit', 'secteur', 'quantite', 'unite', 'seuil'), rows: rows.slice(0, c.limit || 30) }, link: '/alerts', followups: ['Quels produits dois-je réapprovisionner ?', 'Quand le stock sera-t-il épuisé ?'] });
  },
  async reorder(c) {
    const { rows } = await query(
      `SELECT a.product_id, p.name AS produit, sec.name AS secteur, s.quantity AS quantite, p.unit AS unite, a.alert_type, a.message AS detail
         FROM alerts a JOIN products p ON p.id = a.product_id JOIN sectors sec ON sec.id = a.sector_id
         JOIN stocks s ON s.product_id = a.product_id AND s.sector_id = a.sector_id
        WHERE a.status = 'open' AND a.alert_type = 'reorder' AND p.is_active AND ($1::int IS NULL OR a.sector_id = $1)
          AND ($2::int IS NULL OR p.category_id = $2) ORDER BY s.quantity, p.name LIMIT 50`, [c.sectorId, c.category?.id ?? null]);
    if (!rows.length) return R(`Aucun réapprovisionnement n'est nécessaire pour le moment${c.note}.`, { followups: ['Quels produits sont en rupture ?', 'Quelles consommations augmentent ?'] });
    const ov = await overview({ sectorId: c.sectorId });
    const byId = new Map(ov.items.map((i) => [i.product_id, i]));
    const out = rows.map((r) => { const it = byId.get(r.product_id); return { ...r, jours: it?.enough_data ? it.days_left : null, commander: it?.enough_data && it.to_order ? `${nf(it.to_order)} ${r.unite}` : null }; });
    return R(`${plural(rows.length, 'produit nécessite', 'produits nécessitent')} un réapprovisionnement${c.note}. La quantité conseillée n'apparaît que lorsque l'historique de sorties permet une prévision fiable.`, { table: { columns: cols('produit', 'secteur', 'quantite', 'unite', 'jours', 'commander'), rows: out.slice(0, c.limit || 30) }, link: '/analytics', followups: ['Quels produits sont en rupture ?', 'Quels sont les produits les plus consommés ?'] });
  },
  async top_consumed(c) { return consumed(c, 'DESC'); },
  async least_consumed(c) { return consumed(c, 'ASC'); },

  async last_entries(c) { return lastMovements(c, 'entry', 'entrées'); },
  async last_exits(c) { return lastMovements(c, 'exit', 'sorties'); },
  async last_adjust(c) { return lastMovements(c, 'adjustment', 'ajustements'); },
  async last_transfers(c) {
    const lim = c.limit || 10;
    const { rows } = await query(
      `SELECT t.transfer_date AS date, p.name AS produit, t.quantity AS quantite, p.unit AS unite, sf.name AS de, st.name AS vers, u.full_name AS utilisateur
         FROM stock_transfers t JOIN products p ON p.id = t.product_id JOIN sectors sf ON sf.id = t.from_sector_id JOIN sectors st ON st.id = t.to_sector_id JOIN users u ON u.id = t.user_id
        WHERE ($1::int IS NULL OR t.from_sector_id = $1 OR t.to_sector_id = $1) AND ($2::date IS NULL OR t.transfer_date >= $2) AND ($3::date IS NULL OR t.transfer_date <= $3)
          AND ($4::int[] IS NULL OR t.product_id = ANY($4))
        ORDER BY t.transfer_date DESC, t.id DESC LIMIT $5`, [c.sectorId, c.period?.from ?? null, c.period?.to ?? null, c.productIds, lim]);
    if (!rows.length) return R(`Aucun transfert enregistré${c.periodNote}${c.note}.`, { link: '/history' });
    return R(`${plural(rows.length, 'dernier transfert', 'derniers transferts')}${c.periodNote}${c.note} :`, { table: { columns: cols('date', 'produit', 'quantite', 'unite', 'de', 'vers', 'utilisateur'), rows }, link: '/history' });
  },

  async product_stock(c) {
    const { rows } = await query(
      `SELECT p.id, p.name AS produit, sec.name AS secteur, s.quantity AS quantite, p.unit AS unite, p.min_threshold AS seuil
         FROM stocks s JOIN products p ON p.id = s.product_id JOIN sectors sec ON sec.id = s.sector_id
        WHERE p.id = ANY($2) AND ($1::int IS NULL OR s.sector_id = $1) ORDER BY p.name, sec.name`, [c.sectorId, c.productIds]);
    if (!rows.length) return R("Je ne trouve pas ce produit dans votre périmètre.");
    const withState = rows.map((r) => ({ ...r, statut: statut(r.quantite, r.seuil) }));
    const names = [...new Set(rows.map((r) => r.produit))];
    let a;
    if (names.length === 1) {
      const total = rows.reduce((s, r) => s + r.quantite, 0);
      a = `**${names[0]}** : ${nf(total)} ${rows[0].unite} en stock${c.note || (rows.length > 1 ? ' au total' : '')}.`;
      const out = withState.filter((r) => r.statut === 'Rupture').map((r) => r.secteur);
      const low = withState.filter((r) => r.statut === 'Stock faible').map((r) => r.secteur);
      if (out.length) a += ` Rupture en ${out.join(', ')}.`;
      if (low.length) a += ` Stock faible en ${low.join(', ')}.`;
      if (rows[0].seuil > 0) a += ` Seuil d'alerte : ${nf(rows[0].seuil)} ${rows[0].unite}.`;
    } else a = `Plusieurs produits correspondent à votre question (${names.join(', ')}) :`;
    return R(a, { table: { columns: cols('produit', 'secteur', 'quantite', 'unite', 'seuil', 'statut'), rows: withState }, link: '/products', followups: [`Quand ${names[0]} sera-t-il épuisé ?`, `Historique de ${names[0]}`] });
  },
  async product_forecast(c) {
    const pid = c.productIds[0];
    const ov = await overview({ sectorId: c.sectorId, productId: pid });
    const it = ov.items[0];
    if (!it) return R("Je ne trouve pas ce produit dans votre périmètre.");
    let a = `**${it.name}** : ${nf(it.quantity)} ${it.unit} en stock${c.note}.`;
    if (!it.enough_data) return R(`${a} Je ne peux pas faire de prévision fiable : ${it.warning}`, { link: '/analytics', followups: [`Historique de ${it.name}`] });
    if (it.daily_avg <= 0) return R(`${a} Aucune consommation récente : je n'estime donc aucune date d'épuisement.`, { link: '/analytics' });
    a += `\n• Consommation : ${nf(it.daily_avg)} ${it.unit}/jour (≈ ${nf(it.monthly_estimate)} ${it.unit}/mois).`;
    if (it.trend_pct !== null) a += `\n• Tendance : ${it.trend === 'up' ? 'en hausse' : it.trend === 'down' ? 'en baisse' : 'stable'} (${it.trend_pct > 0 ? '+' : ''}${it.trend_pct} % par rapport à la période précédente).`;
    a += `\n• Autonomie : environ ${nf(it.days_left)} jour(s) — épuisement estimé vers le ${it.run_out_date}.`;
    a += `\n• À réapprovisionner avant le ${it.reorder_date}${it.to_order ? ` ; pour couvrir ${ov.settings.forecast_horizon_days} jours, prévoir environ ${nf(it.to_order)} ${it.unit}` : ''}.`;
    return R(a, { link: '/analytics', followups: [`Historique de ${it.name}`, 'Y a-t-il des anomalies ?'] });
  },
  async product_history(c) {
    const { rows } = await query(
      `SELECT m.movement_date AS date, CASE m.movement_type WHEN 'entry' THEN 'Entrée' WHEN 'exit' THEN 'Sortie' WHEN 'adjustment' THEN 'Ajustement' WHEN 'transfer_in' THEN 'Transfert reçu' ELSE 'Transfert émis' END AS type,
              sec.name AS secteur, m.delta AS quantite, p.unit AS unite, u.full_name AS utilisateur
         FROM stock_movements m JOIN products p ON p.id = m.product_id JOIN sectors sec ON sec.id = m.sector_id JOIN users u ON u.id = m.user_id
        WHERE m.product_id = ANY($2) AND ($1::int IS NULL OR m.sector_id = $1) AND ($3::date IS NULL OR m.movement_date >= $3) AND ($4::date IS NULL OR m.movement_date <= $4)
        ORDER BY m.movement_date DESC, m.id DESC LIMIT $5`, [c.sectorId, c.productIds, c.period?.from ?? null, c.period?.to ?? null, c.limit || 12]);
    if (!rows.length) return R(`Aucun mouvement enregistré pour ce produit${c.periodNote}${c.note}.`, { link: '/history' });
    return R(`${plural(rows.length, 'dernier mouvement', 'derniers mouvements')} de **${c.productNames[0]}**${c.periodNote}${c.note} :`, { table: { columns: cols('date', 'type', 'secteur', 'quantite', 'unite', 'utilisateur'), rows }, link: '/history' });
  },
  async supplier_of_product(c) {
    const { rows } = await query(
      `SELECT sup.name AS fournisseur, MAX(m.movement_date) AS date, SUM(m.quantity) AS quantite, MIN(p.unit) AS unite, COUNT(*) AS nombre
         FROM stock_movements m JOIN suppliers sup ON sup.id = m.supplier_id JOIN products p ON p.id = m.product_id
        WHERE m.movement_type = 'entry' AND m.product_id = ANY($2) AND ($1::int IS NULL OR m.sector_id = $1)
        GROUP BY sup.id ORDER BY MAX(m.movement_date) DESC LIMIT 10`, [c.sectorId, c.productIds]);
    if (!rows.length) return R(`Aucune entrée de **${c.productNames[0]}** n'est associée à un fournisseur.`, { link: '/stock' });
    return R(`Fournisseurs ayant livré **${c.productNames[0]}** :`, { table: { columns: cols('fournisseur', 'date', 'quantite', 'unite', 'nombre'), rows }, link: '/referentials' });
  },

  async count_products(c) {
    const { rows } = await query(
      `SELECT COUNT(DISTINCT p.id) AS total,
              COUNT(DISTINCT p.id) FILTER (WHERE s.quantity <= 0) AS ruptures,
              COUNT(DISTINCT p.id) FILTER (WHERE s.quantity > 0 AND p.min_threshold > 0 AND s.quantity <= p.min_threshold) AS faibles
         FROM stocks s JOIN products p ON p.id = s.product_id
        WHERE p.is_active AND ($1::int IS NULL OR s.sector_id = $1) AND ($2::int IS NULL OR p.category_id = $2)`, [c.sectorId, c.category?.id ?? null]);
    const r = rows[0];
    return R(`${plural(r.total, 'produit actif est suivi', 'produits actifs sont suivis')}${c.note}${c.category ? ` dans la catégorie ${c.category.name}` : ''} : ${r.ruptures} en rupture, ${r.faibles} en stock faible, ${Math.max(0, r.total - r.ruptures - r.faibles)} normaux.`, { link: '/products', followups: ['Quelle est la répartition du stock par secteur ?', 'Quels produits sont en rupture ?'] });
  },
  async total_quantity(c) {
    const { rows } = await query(
      `SELECT p.unit AS unite, SUM(s.quantity) AS quantite, COUNT(DISTINCT p.id) AS produits
         FROM stocks s JOIN products p ON p.id = s.product_id WHERE p.is_active AND ($1::int IS NULL OR s.sector_id = $1) AND ($2::int IS NULL OR p.category_id = $2)
        GROUP BY p.unit HAVING SUM(s.quantity) > 0 ORDER BY SUM(s.quantity) DESC`, [c.sectorId, c.category?.id ?? null]);
    if (!rows.length) return R(`La quantité totale en stock est **0**${c.note} : aucune entrée n'a encore été enregistrée. Ajoutez des entrées pour renseigner vos quantités.`, { link: '/stock', followups: ['Comment enregistrer une entrée de stock ?'] });
    return R(`Quantité en stock${c.note}, par unité (on n'additionne pas des kg et des litres) :`, { table: { columns: cols('unite', 'quantite', 'produits'), rows }, link: '/products' });
  },
  async by_sector(c) { return sectorTable(c, false); },
  async sector_summary(c) { return sectorTable({ ...c, sectorId: c.sector.id }, true); },
  async sectors_list(c) {
    const { rows } = await query('SELECT name AS produit, description AS detail FROM sectors WHERE is_active AND ($1::int IS NULL OR id = $1) ORDER BY name', [c.scopeSector]);
    return R(`${plural(rows.length, 'secteur actif', 'secteurs actifs')} : ${rows.map((r) => r.produit).join(', ')}.`, { followups: ['Quelle est la répartition du stock par secteur ?'] });
  },
  async categories_list(c) {
    const { rows } = await query(
      `SELECT cat.name AS categorie, COUNT(DISTINCT p.id) AS produits,
              COUNT(DISTINCT p.id) FILTER (WHERE s.quantity <= 0) AS ruptures,
              COUNT(DISTINCT p.id) FILTER (WHERE s.quantity > 0 AND p.min_threshold > 0 AND s.quantity <= p.min_threshold) AS faibles
         FROM categories cat LEFT JOIN products p ON p.category_id = cat.id AND p.is_active
         LEFT JOIN stocks s ON s.product_id = p.id AND ($1::int IS NULL OR s.sector_id = $1)
        WHERE ($1::int IS NULL OR s.id IS NOT NULL OR p.id IS NULL) GROUP BY cat.id ORDER BY cat.name`, [c.sectorId]);
    return R(`${plural(rows.length, 'catégorie', 'catégories')}${c.note} :`, { table: { columns: cols('categorie', 'produits', 'ruptures', 'faibles'), rows }, link: '/referentials' });
  },
  async category_stock(c) {
    const rows = await stockRows(c, 'TRUE');
    if (!rows.length) return R(`Aucun produit suivi dans la catégorie ${c.category.name}${c.note}.`);
    return R(`Stock de la catégorie **${c.category.name}**${c.note} :`, { table: { columns: cols('produit', 'secteur', 'quantite', 'unite', 'statut'), rows: rows.slice(0, c.limit || 40) }, link: '/products' });
  },
  async suppliers_list() {
    const { rows } = await query(
      `SELECT s.name AS fournisseur, COALESCE(s.contact_name, s.phone, s.email) AS contact, COUNT(m.id) AS nombre, MAX(m.movement_date) AS date
         FROM suppliers s LEFT JOIN stock_movements m ON m.supplier_id = s.id AND m.movement_type = 'entry' WHERE s.is_active GROUP BY s.id ORDER BY s.name LIMIT 50`);
    if (!rows.length) return R("Aucun fournisseur n'est enregistré. Ajoutez-en dans *Fournisseurs & catégories*.", { link: '/referentials' });
    return R(`${plural(rows.length, 'fournisseur actif', 'fournisseurs actifs')} :`, { table: { columns: cols('fournisseur', 'contact', 'nombre', 'date'), rows }, link: '/referentials' });
  },
  async supplier_detail(c) {
    const { rows } = await query(
      `SELECT m.movement_date AS date, p.name AS produit, m.quantity AS quantite, p.unit AS unite, sec.name AS secteur
         FROM stock_movements m JOIN products p ON p.id = m.product_id JOIN sectors sec ON sec.id = m.sector_id
        WHERE m.supplier_id = $2 AND m.movement_type = 'entry' AND ($1::int IS NULL OR m.sector_id = $1) ORDER BY m.movement_date DESC, m.id DESC LIMIT $3`, [c.sectorId, c.supplier.id, c.limit || 10]);
    const info = (await query('SELECT contact_name, phone, email FROM suppliers WHERE id = $1', [c.supplier.id])).rows[0];
    const contact = [info.contact_name, info.phone, info.email].filter(Boolean).join(' · ');
    if (!rows.length) return R(`**${c.supplier.name}**${contact ? ` (${contact})` : ''} : aucune entrée de stock associée pour l'instant.`, { link: '/referentials' });
    return R(`**${c.supplier.name}**${contact ? ` (${contact})` : ''} — dernières livraisons :`, { table: { columns: cols('date', 'produit', 'quantite', 'unite', 'secteur'), rows }, link: '/referentials' });
  },

  async summary(c) {
    const k = (await query(
      `SELECT COUNT(DISTINCT p.id) AS total, COUNT(DISTINCT p.id) FILTER (WHERE s.quantity <= 0) AS ruptures,
              COUNT(DISTINCT p.id) FILTER (WHERE s.quantity > 0 AND p.min_threshold > 0 AND s.quantity <= p.min_threshold) AS faibles
         FROM stocks s JOIN products p ON p.id = s.product_id WHERE p.is_active AND ($1::int IS NULL OR s.sector_id = $1)`, [c.sectorId])).rows[0];
    const reorder = (await query(`SELECT COUNT(DISTINCT (a.product_id, a.sector_id)) AS n FROM alerts a JOIN products p ON p.id = a.product_id WHERE a.status = 'open' AND a.alert_type = 'reorder' AND p.is_active AND ($1::int IS NULL OR a.sector_id = $1)`, [c.sectorId])).rows[0].n;
    const last = (await query(`SELECT MAX(movement_date) AS d FROM stock_movements WHERE movement_type IN ('entry','exit') AND ($1::int IS NULL OR sector_id = $1)`, [c.sectorId])).rows[0].d;
    const top = (await query(
      `SELECT p.name, SUM(m.quantity) AS t, MIN(p.unit) AS unit FROM stock_movements m JOIN products p ON p.id = m.product_id
        WHERE m.movement_type = 'exit' AND m.movement_date >= CURRENT_DATE - 29 AND ($1::int IS NULL OR m.sector_id = $1) GROUP BY p.id ORDER BY t DESC LIMIT 3`, [c.sectorId])).rows;
    let a = `**Situation${c.note || ' globale'}**\n• ${k.total} produit(s) suivi(s) : ${k.ruptures} en rupture, ${k.faibles} en stock faible.\n• ${reorder} produit(s) à réapprovisionner.`;
    if (k.total > 0 && k.ruptures >= k.total) a += "\n• ⚠ Tous les produits sont à 0 : aucune quantité n'est encore enregistrée (voir *Mouvements de stock → Entrée* ou *Importation* avec la nature « Entrées »).";
    a += last ? `\n• Dernier mouvement enregistré le ${last}.` : '\n• Aucun mouvement enregistré pour le moment.';
    if (top.length) a += `\n• Plus consommés (30 j) : ${top.map((t) => `${t.name} (${nf(t.t)} ${t.unit})`).join(', ')}.`;
    return R(a, { link: '/', followups: ['Quels produits sont en rupture ?', 'Quels produits dois-je réapprovisionner ?', 'Y a-t-il des anomalies ?'] });
  },
  async alerts_list(c) {
    const { rows } = await query(
      `SELECT p.name AS produit, sec.name AS secteur, a.quantity_at_alert AS quantite, p.unit AS unite,
              CASE a.alert_type WHEN 'out_of_stock' THEN 'Rupture' WHEN 'low_stock' THEN 'Stock faible' ELSE 'À réapprovisionner' END AS type
         FROM alerts a JOIN products p ON p.id = a.product_id JOIN sectors sec ON sec.id = a.sector_id
        WHERE a.status = 'open' AND p.is_active AND ($1::int IS NULL OR a.sector_id = $1)
        ORDER BY CASE a.alert_type WHEN 'out_of_stock' THEN 1 WHEN 'low_stock' THEN 2 ELSE 3 END, p.name LIMIT 60`, [c.sectorId]);
    if (!rows.length) return R(`Aucune alerte en cours${c.note}.`, { link: '/alerts' });
    const n = (t) => rows.filter((r) => r.type === t).length;
    return R(`${plural(rows.length, 'alerte', 'alertes')} en cours${c.note} : ${n('Rupture')} rupture(s), ${n('Stock faible')} stock(s) faible(s), ${n('À réapprovisionner')} à réapprovisionner.`, { table: { columns: cols('type', 'produit', 'secteur', 'quantite', 'unite'), rows: rows.slice(0, c.limit || 25) }, link: '/alerts' });
  },
  async trend_up(c) { return trends(c, 'up'); },
  async trend_down(c) { return trends(c, 'down'); },
  async anomalies(c) {
    const ov = await overview({ sectorId: c.sectorId });
    if (!ov.anomalies.length) return R(`Aucune sortie anormale détectée${c.note}. (La détection demande au moins 5 sorties par produit ; les produits sans historique suffisant sont ignorés.)`, { link: '/analytics' });
    const rows = ov.anomalies.slice(0, c.limit || 15).map((a) => ({ produit: a.name, date: a.date, quantite: a.quantity, unite: a.unit, detail: `Habituellement ≈ ${nf(a.usual)}` }));
    return R(`${plural(ov.anomalies.length, 'sortie inhabituelle détectée', 'sorties inhabituelles détectées')}${c.note} :`, { table: { columns: cols('date', 'produit', 'quantite', 'unite', 'detail'), rows }, link: '/analytics' });
  },
  async compare_periods(c) {
    const today = todayISO();
    const cur = c.period || { from: addDays(today, -29), to: today, label: 'les 30 derniers jours' };
    const len = Math.round((Date.parse(`${cur.to}T00:00:00Z`) - Date.parse(`${cur.from}T00:00:00Z`)) / 86400000) + 1;
    const prevTo = addDays(cur.from, -1);
    const prevFrom = addDays(prevTo, -(len - 1));
    const rows = await comparePeriods({ sectorId: c.sectorId, aFrom: prevFrom, aTo: prevTo, bFrom: cur.from, bTo: cur.to });
    if (!rows.length) return R(`Aucune sortie sur ces deux périodes${c.note}.`, { link: '/analytics' });
    const sorted = rows.sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta)).slice(0, c.limit || 10)
      .map((r) => ({ produit: r.name, periode_a: `${nf(r.period_a)} ${r.unit}`, periode_b: `${nf(r.period_b)} ${r.unit}`, variation: r.pct === null ? 'nouveau' : `${r.pct > 0 ? '+' : ''}${r.pct} %` }));
    return R(`Consommation de **${cur.label || 'la période'}** (B : ${cur.from} → ${cur.to}) comparée à la période précédente de même durée (A : ${prevFrom} → ${prevTo}) :`, { table: { columns: cols('produit', 'periode_a', 'periode_b', 'variation'), rows: sorted }, link: '/analytics' });
  },
};

/* ---------- Aides communes ---------- */
async function stockRows(c, cond) {
  const { rows } = await query(
    `SELECT p.name AS produit, sec.name AS secteur, s.quantity AS quantite, p.unit AS unite, p.min_threshold AS seuil
       FROM stocks s JOIN products p ON p.id = s.product_id JOIN sectors sec ON sec.id = s.sector_id
      WHERE p.is_active AND ($1::int IS NULL OR s.sector_id = $1) AND ($2::int IS NULL OR p.category_id = $2)
        AND ($3::int[] IS NULL OR p.id = ANY($3)) AND ${cond} ORDER BY s.quantity, p.name LIMIT 100`, [c.sectorId, c.category?.id ?? null, c.productIds]);
  return rows.map((r) => ({ ...r, statut: statut(r.quantite, r.seuil) }));
}
async function trackedCount(c) {
  const { rows } = await query('SELECT COUNT(*) AS n FROM stocks s JOIN products p ON p.id = s.product_id WHERE p.is_active AND ($1::int IS NULL OR s.sector_id = $1) AND ($2::int IS NULL OR p.category_id = $2)', [c.sectorId, c.category?.id ?? null]);
  return rows[0].n;
}
async function consumed(c, dir) {
  const today = todayISO();
  const period = c.period || { from: addDays(today, -29), to: today, label: 'les 30 derniers jours' };
  const lim = c.limit || 10;
  const { rows } = await query(
    `SELECT p.name AS produit, COALESCE(SUM(m.quantity), 0) AS total, p.unit AS unite
       FROM products p
       JOIN (SELECT product_id, SUM(quantity) AS quantity FROM stocks WHERE ($1::int IS NULL OR sector_id = $1) GROUP BY product_id) s ON s.product_id = p.id
       LEFT JOIN stock_movements m ON m.product_id = p.id AND m.movement_type = 'exit' AND m.movement_date BETWEEN $2::date AND $3::date AND ($1::int IS NULL OR m.sector_id = $1)
      WHERE p.is_active AND ($4::int IS NULL OR p.category_id = $4) ${dir === 'ASC' ? 'AND s.quantity > 0' : ''}
      GROUP BY p.id, s.quantity HAVING ${dir === 'DESC' ? 'COALESCE(SUM(m.quantity), 0) > 0' : 'TRUE'}
      ORDER BY total ${dir}, p.name LIMIT $5`, [c.sectorId, period.from, period.to, c.category?.id ?? null, lim]);
  const label = period.label || `${period.from} → ${period.to}`;
  if (!rows.length) return R(`Aucune sortie enregistrée sur ${label}${c.note}. La consommation se calcule à partir des **sorties** de stock.`, { link: '/stock', followups: ['Comment enregistrer une sortie de stock ?'] });
  const sum = rows.reduce((s, r) => s + r.total, 0);
  const a = dir === 'DESC'
    ? `Produits les plus consommés sur ${label}${c.note} (${nf(sum)} au total pour ce classement) :`
    : `Produits en stock les moins consommés sur ${label}${c.note} (0 = aucune sortie) :`;
  return R(a, { table: { columns: cols('produit', 'total', 'unite'), rows }, link: '/analytics', followups: ['Quelles consommations augmentent ?', 'Compare la consommation de ce mois avec le mois dernier'] });
}
async function lastMovements(c, type, label) {
  const lim = c.limit || 10;
  const { rows } = await query(
    `SELECT m.movement_date AS date, p.name AS produit, ${type === 'adjustment' ? 'm.delta' : 'm.quantity'} AS quantite, p.unit AS unite, sec.name AS secteur, u.full_name AS utilisateur,
            ${type === 'entry' ? 'sup.name' : 'm.reason'} AS ${type === 'entry' ? 'fournisseur' : 'motif'}
       FROM stock_movements m JOIN products p ON p.id = m.product_id JOIN sectors sec ON sec.id = m.sector_id JOIN users u ON u.id = m.user_id LEFT JOIN suppliers sup ON sup.id = m.supplier_id
      WHERE m.movement_type = $2 AND ($1::int IS NULL OR m.sector_id = $1) AND ($3::date IS NULL OR m.movement_date >= $3) AND ($4::date IS NULL OR m.movement_date <= $4)
        AND ($5::int[] IS NULL OR m.product_id = ANY($5)) AND ($6::int IS NULL OR p.category_id = $6)
      ORDER BY m.movement_date DESC, m.id DESC LIMIT $7`, [c.sectorId, type, c.period?.from ?? null, c.period?.to ?? null, c.productIds, c.category?.id ?? null, lim]);
  if (!rows.length) return R(`Aucune ${label.slice(0, -1)} enregistrée${c.periodNote}${c.note}${c.productNames.length ? ` pour ${c.productNames[0]}` : ''}.`, { link: '/stock' });
  const extra = type === 'adjustment' ? 'motif' : type === 'entry' ? 'fournisseur' : 'motif';
  return R(`${rows.length} ${rows.length > 1 ? `dernières ${label}` : `dernière ${label.slice(0, -1)}`}${c.periodNote}${c.note}${c.productNames.length ? ` de ${c.productNames[0]}` : ''} :`, { table: { columns: cols('date', 'produit', 'quantite', 'unite', 'secteur', 'utilisateur', extra), rows }, link: '/history' });
}
async function sectorTable(c, single) {
  const { rows } = await query(
    `SELECT sec.name AS secteur, COUNT(DISTINCT p.id) AS produits, COALESCE(SUM(s.quantity), 0) AS quantite,
            COUNT(DISTINCT p.id) FILTER (WHERE s.quantity <= 0) AS ruptures,
            COUNT(DISTINCT p.id) FILTER (WHERE s.quantity > 0 AND p.min_threshold > 0 AND s.quantity <= p.min_threshold) AS faibles
       FROM sectors sec LEFT JOIN stocks s ON s.sector_id = sec.id LEFT JOIN products p ON p.id = s.product_id AND p.is_active
      WHERE sec.is_active AND ($1::int IS NULL OR sec.id = $1) GROUP BY sec.id ORDER BY sec.name`, [c.sectorId]);
  const lead = single && rows[0]
    ? `**${rows[0].secteur}** : ${plural(rows[0].produits, 'produit', 'produits')}, ${rows[0].ruptures} en rupture, ${rows[0].faibles} en stock faible.`
    : 'Répartition du stock par secteur (la quantité additionne des unités différentes : ordre de grandeur) :';
  return R(lead, { table: { columns: cols('secteur', 'produits', 'quantite', 'ruptures', 'faibles'), rows }, link: '/', followups: single ? ['Quels produits sont en rupture ?', 'Quels produits dois-je réapprovisionner ?'] : [] });
}
async function trends(c, dir) {
  const ov = await overview({ sectorId: c.sectorId });
  const rows = ov.items.filter((i) => i.enough_data && i.trend === dir).sort((a, b) => Math.abs(b.trend_pct ?? 0) - Math.abs(a.trend_pct ?? 0)).slice(0, c.limit || 10)
    .map((i) => ({ produit: i.name, conso: `${nf(i.daily_avg)} ${i.unit}/j`, variation: `${i.trend_pct > 0 ? '+' : ''}${i.trend_pct ?? '—'} %`, jours: i.days_left }));
  if (!rows.length) return R(`Aucune consommation ${dir === 'up' ? 'en hausse' : 'en baisse'} nette détectée${c.note}. ${ov.warnings[0] || ''}`.trim(), { link: '/analytics' });
  return R(`Consommations ${dir === 'up' ? 'en hausse' : 'en baisse'}${c.note} (comparées à la période précédente) :`, { table: { columns: cols('produit', 'conso', 'variation', 'jours'), rows }, link: '/analytics' });
}

/* ---------- Point d'entrée ---------- */
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const posInt = (n) => (Number.isInteger(n) && n > 0 ? n : null);
/** Le contexte vient du navigateur : on ne garde que des valeurs de type attendu. */
function cleanContext(ctx) {
  if (!ctx || typeof ctx !== 'object') return {};
  const out = {};
  if (typeof ctx.intent === 'string' && RUNNERS[ctx.intent]) out.intent = ctx.intent;
  out.sector_id = posInt(ctx.sector_id);
  out.category_id = posInt(ctx.category_id);
  if (Array.isArray(ctx.product_ids)) { const ids = ctx.product_ids.map(posInt).filter(Boolean).slice(0, 8); out.product_ids = ids.length ? ids : null; }
  const l = posInt(ctx.limit); out.limit = l && l <= 50 ? l : null;
  const p = ctx.period;
  if (p && DATE_RE.test(p.from || '') && DATE_RE.test(p.to || '') && p.from <= p.to) out.period = { from: p.from, to: p.to, label: typeof p.label === 'string' ? p.label.slice(0, 60) : null };
  return out;
}

const NEEDS_PRODUCT = new Set(['product_stock', 'product_forecast', 'product_history', 'supplier_of_product']);

export async function ask(question, user, scopedSectorId, context = {}) {
  const raw = String(question || '').trim();
  if (!raw) return R('Posez-moi une question sur vos stocks ou sur l’application.', { followups: SUGGESTIONS });
  const today = todayISO();
  const { tokens, q, concepts } = detectConcepts(raw);
  const ents = await loadEntities(scopedSectorId);
  const ctxPrev = cleanContext(context);

  // Entités citées dans la question
  const sectorHit = user.role === 'responsable' ? [] : matchEntities(tokens, ents.sectors, { minFraction: 1 });
  const namedOtherSector = user.role === 'responsable' ? matchEntities(tokens, (await query('SELECT id, name FROM sectors WHERE is_active')).rows, { minFraction: 1 }).filter((s) => s.id !== user.sector_id) : [];
  const productHit = matchEntities(tokens, ents.products, { minFraction: 0.6 });
  const categoryHit = productHit.length ? [] : matchEntities(tokens, ents.categories, { minFraction: 0.6 });
  const supplierHit = productHit.length ? [] : matchEntities(tokens, ents.suppliers, { minFraction: 0.6 });
  const period = parsePeriod(raw, today);
  const limit = extractLimit(raw, period?.matched);

  const ent = {
    product: productHit.length > 0, sector: sectorHit.length > 0, category: categoryHit.length > 0, supplier: supplierHit.length > 0,
    limit, shortMessage: tokens.length <= 3,
  };
  const scores = scoreIntents(concepts, ent);
  let [intent, score] = Object.entries(scores).sort((a, b) => b[1] - a[1])[0];
  const topic = matchTopic(raw);
  const asksHow = concepts.has('how');

  // Aide sur l'application : prioritaire pour les « comment / pourquoi / c'est quoi » et si elle est nettement meilleure
  if (topic && topic.score >= 3 && (asksHow || topic.score >= score + 1.5 || score < 3)) return answerTopic(topic.topic, user);

  // Suite de conversation (« et à la cantine ? », « et le mois dernier ? »)
  const hasNewEntity = ent.product || ent.sector || ent.category || ent.supplier || period || limit;
  const isFollow = FOLLOW_UP.test(q) || (score < 3 && hasNewEntity);
  if (score < 3 && isFollow && ctxPrev.intent && RUNNERS[ctxPrev.intent]) { intent = ctxPrev.intent; score = 3; }

  if (score < 3) {
    if (topic && topic.score >= 2) return answerTopic(topic.topic, user);
    const close = Object.entries(scores).filter(([k, v]) => v > 0 && EXAMPLES[k]).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => EXAMPLES[k]);
    return R("Je n'ai pas bien compris. Je réponds surtout aux questions sur vos **stocks** (ruptures, alertes, consommation, prévisions, historique) et sur l'**utilisation de l'application**. Essayez par exemple une de ces questions :", { followups: close.length ? close : SUGGESTIONS, context: ctxPrev });
  }

  // Contexte final (nouvelles entités, sinon celles de la question précédente en cas de suite)
  const inherit = isFollow || (!hasNewEntity && FOLLOW_UP.test(q));
  const prev = inherit ? ctxPrev : {};
  let sectorId = scopedSectorId;
  let sector = null;
  if (sectorHit.length) { sectorId = sectorHit[0].id; sector = sectorHit[0]; }
  else if (!scopedSectorId && prev.sector_id) { sectorId = prev.sector_id; sector = ents.sectors.find((s) => s.id === prev.sector_id) || null; }
  const productIds = productHit.length ? productHit.map((p) => p.id) : (inherit && prev.product_ids?.length ? prev.product_ids : null);
  const productNames = productHit.length ? productHit.map((p) => p.name) : productIds ? ents.products.filter((p) => productIds.includes(p.id)).map((p) => p.name) : [];
  const category = categoryHit[0] || (inherit && prev.category_id ? ents.categories.find((x) => x.id === prev.category_id) : null) || null;
  const supplier = supplierHit[0] || null;
  const per = period || (inherit && prev.period ? prev.period : null);
  const lim = limit || (inherit ? prev.limit : null) || null;

  if (NEEDS_PRODUCT.has(intent) && !productIds) {
    return R('De quel produit parlez-vous ? Indiquez son nom (ex. « stock de riz »).', { followups: ['Quels produits sont en rupture ?'], context: { ...ctxPrev, intent } });
  }
  if (intent === 'supplier_detail' && !supplier) intent = 'suppliers_list';
  if (intent === 'category_stock' && !category) intent = 'categories_list';
  if (intent === 'sector_summary' && !sector) intent = 'by_sector';

  const c = {
    user, sectorId: sectorId ?? null, scopeSector: scopedSectorId ?? null, sector, productIds, productNames, category, supplier, period: per, limit: lim,
    note: sector ? ` (${sector.name})` : user.role === 'responsable' && user.sector_name ? ` (secteur ${user.sector_name})` : '',
    periodNote: per?.label ? ` sur ${per.label}` : '',
  };
  const res = await RUNNERS[intent](c);
  const warn = namedOtherSector.length ? `Vous n'avez accès qu'à votre secteur (${user.sector_name}) : je ne peux pas vous renseigner sur ${namedOtherSector[0].name}.\n\n` : '';
  return {
    ...res,
    answer: warn + res.answer,
    context: { intent, sector_id: sector?.id ?? null, product_ids: productIds, category_id: category?.id ?? null, period: per, limit: lim },
  };
}

const PERM_ROLE = { 'users.manage': 'Administrateur', 'sectors.manage': 'Administrateur', 'settings.manage': 'Administrateur', 'archive.manage': 'Administrateur', 'history.delete': 'Administrateur', 'archive.read': 'Administrateur ou Gestionnaire de stock' };

function answerTopic(topic, user) {
  const allowed = !topic.perm || user.permissions.includes(topic.perm);
  if (!allowed) {
    return R(`**${topic.title}** — cette fonction n'est pas disponible avec votre rôle (${user.role_label}). Elle est réservée aux rôles : ${PERM_ROLE[topic.perm] || 'Administrateur ou Gestionnaire de stock'}. Demandez à la personne concernée de s'en charger.`, { followups: SUGGESTIONS.slice(0, 3) });
  }
  return R(`**${topic.title}**\n\n${topic.answer}`, { link: topic.link, followups: ['Que peux-tu faire ?', ...SUGGESTIONS.slice(0, 2)] });
}

export const EXAMPLE_QUESTIONS = SUGGESTIONS;
