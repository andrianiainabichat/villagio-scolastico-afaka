// Compréhension du langage « maison » (aucune IA externe) : tolérant aux fautes, aux accents,
// aux reformulations, aux périodes ("ce mois", "30 derniers jours", "en novembre"...).
import { addDays, normalizeText } from './text.js';

export const tokenize = (s) => normalizeText(s).split(' ').filter(Boolean);

export function lev(a, b, max = 3) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    for (let j = 0; j <= b.length; j++) prev[j] = cur[j];
  }
  return prev[b.length];
}

/** Le mot du lexique `word` est-il présent dans les jetons ? (exact, radical, ou faute de frappe légère) */
export function tokenMatches(token, word) {
  if (token === word) return true;
  if (word.length < 5) return false;
  if (token.startsWith(word)) return true;
  if (token.length >= word.length - 1) {
    const head = token.slice(0, word.length);
    if (lev(head, word, 2) <= (word.length >= 8 ? 2 : 1)) return true;
  }
  return false;
}

export function hasWord(tokens, q, word) {
  if (word.includes(' ')) return ` ${q} `.includes(` ${word} `);
  return tokens.some((t) => tokenMatches(t, word));
}

const LEX = {
  greet: ['bonjour', 'bonsoir', 'salut', 'coucou', 'hello', 'hey', 'slt', 'bjr'],
  thanks: ['merci', 'thanks', 'genial', 'parfait', 'super', 'top merci'],
  bye: ['aurevoir', 'au revoir', 'bye', 'adieu', 'a bientot', 'a plus'],
  out: ['rupture', 'epuis', 'plus de stock', 'plus en stock', 'vide', 'vides', 'termine', 'termines', 'finis', 'fini', 'zero', 'manque', 'manquant', 'manquants', 'manquent', 'indisponible', 'introuvable'],
  low: ['faible', 'faibles', 'bas', 'basse', 'presque', 'seuil', 'critique', 'critiques', 'limite', 'peu de', 'sous le seuil', 'insuffisant', 'insuffisants', 'juste'],
  reorder: ['reapprovisionn', 'reapprov', 'reappro', 'commander', 'racheter', 'acheter', 'recommander', 'rachat', 'a commander', 'a racheter', 'faut il commander', 'a prevoir', 'besoin de commander', 'dois je prendre'],
  consume: ['consomm', 'utilis', 'sortent', 'sort', 'partent', 'ecoule', 'ecoules', 'vendu', 'vendus', 'rotation', 'demande', 'demandes'],
  entry: ['entree', 'entrees', 'reception', 'receptionne', 'recu', 'recus', 'arrivage', 'arrivages', 'livraison', 'livraisons', 'achat', 'achats', 'ajoute', 'ajoutes', 'alimente', 'approvisionnement', 'approvisionnements'],
  exit: ['sortie', 'sorties', 'distribu', 'retrait', 'retire', 'retires', 'donne', 'perte', 'pertes', 'sorti', 'sortis'],
  transfer: ['transfert', 'transferts', 'transfer', 'transfere', 'deplac', 'envoye', 'envoyes', 'entre secteurs', 'entre les secteurs'],
  adjust: ['ajustement', 'ajustements', 'ajust', 'correction', 'corrections', 'corrige', 'corriges', 'inventaire', 'regularisation'],
  last: ['dernier', 'derniers', 'derniere', 'dernieres', 'recent', 'recents', 'recente', 'recentes', 'recemment', 'dernierement', 'historique', 'derniers mouvements'],
  top: ['plus', 'top', 'meilleur', 'meilleurs', 'principal', 'principaux', 'premier', 'premiers', 'gros', 'majeur'],
  least: ['moins', 'peu', 'rarement', 'dormant', 'dormants', 'immobile', 'immobiles', 'jamais'],
  count: ['combien', 'nombre', 'total', 'totale', 'totaux', 'quantite', 'quantites', 'somme', 'compte'],
  product: ['produit', 'produits', 'article', 'articles', 'denree', 'denrees', 'medicament', 'medicaments', 'marchandise', 'marchandises'],
  stock: ['stock', 'stocks', 'reste', 'restant', 'restants', 'disponible', 'disponibles', 'possede', 'avons', 'en stock', 'inventaire'],
  forecast: ['quand', 'prevision', 'previsions', 'prevoir', 'prevu', 'autonomie', 'durer', 'dure', 'tiendra', 'tenir', 'jours restants', 'combien de temps', 'epuisera', 'finira', 'manquera', 'estimation', 'estime', 'projection', 'avenir', 'besoins'],
  trend: ['tendance', 'tendances', 'evolution', 'hausse', 'augment', 'monte', 'montent', 'baisse', 'diminu', 'varie', 'variation', 'progress'],
  up: ['hausse', 'augment', 'monte', 'montent', 'croissant', 'grimpe', 'explose', 'accelere'],
  down: ['baisse', 'diminu', 'chute', 'descend', 'recule', 'ralenti'],
  anomaly: ['anomalie', 'anomalies', 'bizarre', 'bizarres', 'inhabituel', 'inhabituelle', 'inhabituels', 'anormal', 'anormale', 'anormaux', 'suspect', 'suspects', 'pic', 'irregulier', 'etrange', 'inattendu'],
  summary: ['resume', 'bilan', 'situation', 'synthese', 'point', 'vue d ensemble', 'etat general', 'general', 'global', 'ou en est', 'ou en sommes', 'apercu', 'panorama', 'statut', 'etat des stocks', 'etat'],
  almost: ['presque', 'bientot', 'sur le point', 'risque', 'va manquer', 'vont manquer', 'prochainement', 'imminent'],
  split: ['repartition', 'reparti', 'repartis', 'par secteur', 'chaque secteur', 'tous les secteurs'],
  sector: ['secteur', 'secteurs', 'service', 'services', 'departement', 'departements'],
  category: ['categorie', 'categories', 'famille', 'familles', 'type de produit', 'rayon', 'rayons'],
  supplier: ['fournisseur', 'fournisseurs', 'fournit', 'fournis', 'livre par', 'vendeur', 'provenance', 'approvisionne par'],
  alert: ['alerte', 'alertes', 'notification', 'notifications', 'avertissement', 'avertissements'],
  compare: ['compare', 'comparer', 'comparaison', 'versus', 'par rapport', 'difference', 'differences'],
  how: ['comment', 'ou trouver', 'ou est', 'ou se trouve', 'puis je', 'peut on', 'est ce possible', 'possible de', 'je veux', 'je voudrais', 'aide moi', 'aidez moi', 'explique', 'expliquer', 'explication', 'c est quoi', 'qu est ce', 'que veut dire', 'signifie', 'definition', 'a quoi sert', 'sert a', 'mode d emploi', 'etapes', 'procedure', 'tutoriel', 'guide', 'pourquoi', 'faut il', 'dois je', 'comment faire', 'peux je'],
  can: ['que sais tu', 'que peux tu', 'que fais tu', 'tu sais faire', 'tu peux faire', 'capacite', 'capacites', 'fonctionnalite', 'a quoi tu sers', 'qui es tu', 'aide', 'help', 'options', 'quoi demander', 'que puis je te demander', 'tu peux m aider'],
};

export function detectConcepts(question) {
  const tokens = tokenize(question);
  const q = tokens.join(' ');
  const found = new Set();
  for (const [concept, words] of Object.entries(LEX)) {
    if (words.some((w) => hasWord(tokens, q, w))) found.add(concept);
  }
  // "entre" (préposition) ne signifie pas "entrée" ; on reconnaît seulement « entré(e)s » après un verbe de dernier/récent
  if (!found.has('entry') && !found.has('transfer') && !found.has('sector') && found.has('last') && tokens.includes('entre')) found.add('entry');
  return { tokens, q, concepts: found };
}

/* ---------- Entités : secteur, produit, catégorie, fournisseur ---------- */
const STOP = new Set(['le', 'la', 'les', 'l', 'de', 'des', 'du', 'd', 'un', 'une', 'et', 'en', 'a', 'au', 'aux', 'est', 'sont', 'que', 'qui', 'quel', 'quels', 'quelle', 'quelles', 'ce', 'ces', 'cet', 'cette', 'mon', 'ma', 'mes', 'pour', 'dans', 'sur', 'par', 'avec', 'sans', 'il', 'elle', 'on', 'y', 'je', 'tu', 'vous', 'nous', 'se', 'si', 'ou', 'mais', 'donc', 'pas', 'ne', 'n', 's', 't', 'j', 'm', 'c', 'qu', 'moi', 'me', 'te']);

export const isStop = (t) => STOP.has(t);
const significant = (name) => tokenize(name).filter((t) => !STOP.has(t) && t.length >= 3 && !/^\d+$/.test(t));

function tokenHit(qTokens, t) {
  return qTokens.some((qt) => qt === t || (t.length >= 4 && (qt.startsWith(t) || t.startsWith(qt)) && Math.abs(qt.length - t.length) <= 2 && Math.min(qt.length, t.length) >= 4)
    || (t.length >= 5 && qt.length >= 5 && lev(qt, t, 1) <= 1));
}

/** items: [{ id, name }] → meilleurs candidats (ex æquo conservés), score = part des mots significatifs retrouvés */
export function matchEntities(qTokens, items, { minFraction = 0.6, max = 8 } = {}) {
  const scored = [];
  for (const it of items) {
    const sig = significant(it.name);
    if (!sig.length) continue;
    const hit = sig.filter((t) => tokenHit(qTokens, t)).length;
    const frac = hit / sig.length;
    if (hit > 0 && frac >= minFraction) scored.push({ ...it, frac, hit, len: sig.length });
  }
  if (!scored.length) return [];
  const best = Math.max(...scored.map((s) => s.frac * 10 + s.hit));
  return scored.filter((s) => s.frac * 10 + s.hit >= best - 0.001).slice(0, max);
}

/* ---------- Périodes ---------- */
const MONTHS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
const MONTH_FR = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const iso = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

export function parsePeriod(question, today) {
  const q = ` ${normalizeText(question)} `;
  const [Y, M] = today.split('-').map(Number);
  const dow = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7; // lundi = 0
  const mk = (from, to, label, matched) => ({ from, to, label, matched });
  let m;
  if (q.includes(' aujourd hui ')) return mk(today, today, "aujourd'hui", 'aujourd hui');
  if (q.includes(' hier ')) return mk(addDays(today, -1), addDays(today, -1), 'hier', 'hier');
  if (/ (cette|la) semaine /.test(q) && !q.includes('derniere')) return mk(addDays(today, -dow), today, 'cette semaine', 'cette semaine');
  if (q.includes(' semaine derniere ') || q.includes(' semaine precedente ')) return mk(addDays(today, -dow - 7), addDays(today, -dow - 1), 'la semaine dernière', 'semaine derniere');
  if (q.includes(' mois dernier ') || q.includes(' mois precedent ')) {
    const pm = M === 1 ? 12 : M - 1; const py = M === 1 ? Y - 1 : Y;
    return mk(iso(py, pm, 1), iso(py, pm, lastDay(py, pm)), 'le mois dernier', 'mois dernier');
  }
  if (/ (ce|le) mois( ci)? /.test(q)) return mk(iso(Y, M, 1), today, 'ce mois-ci', 'ce mois');
  if (q.includes(' annee derniere ') || q.includes(' annee precedente ')) return mk(iso(Y - 1, 1, 1), iso(Y - 1, 12, 31), `l'année ${Y - 1}`, 'annee derniere');
  if (/ (cette|l) annee /.test(q)) return mk(iso(Y, 1, 1), today, `l'année ${Y}`, 'cette annee');
  if ((m = q.match(/ (?:les |ces |depuis )?(\d{1,3}) (?:derniers? |dernieres? )?(jour|jours|semaine|semaines|mois)(?: derniers?| dernieres?)? /))) {
    const n = Math.min(Number(m[1]), 730);
    const unit = m[2];
    const days = unit.startsWith('jour') ? n : unit.startsWith('semaine') ? n * 7 : n * 30;
    return mk(addDays(today, -(days - 1)), today, `les ${n} derniers ${unit.startsWith('jour') ? 'jours' : unit.startsWith('semaine') ? 'semaines' : 'mois'}`, m[0].trim());
  }
  const mi = MONTHS.findIndex((mo) => q.includes(` ${mo} `));
  if (mi >= 0) {
    const ym = q.match(new RegExp(` ${MONTHS[mi]} (20\\d{2}) `));
    let y = ym ? Number(ym[1]) : Y;
    if (!ym && mi + 1 > M) y = Y - 1;
    return mk(iso(y, mi + 1, 1), iso(y, mi + 1, lastDay(y, mi + 1)), `${MONTH_FR[mi]} ${y}`, ym ? `${MONTHS[mi]} ${ym[1]}` : MONTHS[mi]);
  }
  if ((m = q.match(/ (20\d{2}) /))) { const y = Number(m[1]); return mk(iso(y, 1, 1), y === Y ? today : iso(y, 12, 31), `l'année ${y}`, m[1]); }
  return null;
}

export function extractLimit(question, periodMatched = '') {
  let q = normalizeText(question);
  if (periodMatched) q = q.replace(normalizeText(periodMatched), ' ');
  const m = q.match(/(?:\btop|\bles|\bmes|\bdonne moi|\baffiche|\bliste) (\d{1,2})\b/) || q.match(/\b(\d{1,2}) (?:premiers?|derniers?|dernieres?|plus|meilleurs?|produits?|lignes?|resultats?|mouvements?|entrees?|sorties?)\b/);
  return m ? Math.min(50, Math.max(1, Number(m[1]))) : null;
}

/* ---------- Scores des intentions ---------- */
export function scoreIntents(f, ent) {
  const has = (k) => f.has(k);
  const p = ent.product ? 1 : 0;
  const S = {};
  S.greet = has('greet') && ent.shortMessage ? 6 : 0;
  S.thanks = has('thanks') && ent.shortMessage ? 6 : 0;
  S.bye = has('bye') ? 6 : 0;
  S.capabilities = has('can') && !p ? 5 : 0;
  S.out_of_stock = has('out') ? 4 + (has('product') || has('stock') ? 1 : 0) - 2 * p - (has('forecast') ? 2 : 0) - (has('almost') ? 3 : 0) : 0;
  S.low_stock = has('low') || (has('almost') && has('stock')) ? 4 + (has('product') || has('stock') ? 1 : 0) - 2 * p - (has('sector') && !has('stock') ? 1 : 0) + (has('almost') ? 2 : 0) : 0;
  S.reorder = has('reorder') ? 4 + (has('product') || has('stock') ? 1 : 0) - 2 * p : 0;
  S.top_consumed = has('consume') ? 3 + (has('top') ? 2 : 0) + (ent.limit ? 1 : 0) - (has('least') ? 5 : 0) - (has('forecast') ? 2 : 0) - 3 * p - (has('up') || has('down') ? 3 : 0) : 0;
  S.least_consumed = has('consume') && has('least') ? 6 : has('least') && has('stock') && !p ? 3 : 0;
  S.last_entries = has('entry') ? 3 + (has('last') ? 2 : 0) - (has('forecast') ? 2 : 0) : 0;
  S.last_exits = has('exit') ? 3 + (has('last') ? 2 : 0) - (has('forecast') ? 2 : 0) : 0;
  S.last_transfers = has('transfer') ? 4 + (has('last') ? 1 : 0) : 0;
  S.last_adjust = has('adjust') ? 4 + (has('last') ? 1 : 0) : 0;
  S.product_stock = p ? 3 + (has('stock') || has('count') || has('out') || has('low') ? 1 : 0) - (has('last') || has('forecast') || has('consume') || has('trend') || has('supplier') || has('entry') || has('exit') ? 2 : 0) : 0;
  S.product_forecast = p && (has('forecast') || has('consume') || has('trend') || has('reorder')) ? 6 : 0;
  S.product_history = p && has('last') ? 4 : 0;
  S.count_products = has('count') && has('product') && !p ? 4 : 0;
  S.total_quantity = has('count') && has('stock') && !has('product') && !p ? 4 : 0;
  S.by_sector = (has('split') || (has('sector') && (has('stock') || has('count') || has('top')))) && !ent.sector ? 5 : 0;
  S.sector_summary = ent.sector ? 3 + (has('summary') || has('stock') || has('count') ? 1 : 0) : 0;
  S.summary = has('summary') ? 4 + (has('stock') ? 1 : 0) : 0;
  S.trend_up = has('up') && (has('consume') || has('trend')) ? 6 : 0;
  S.trend_down = has('down') && (has('consume') || has('trend') || has('stock')) ? 5 : 0;
  S.anomalies = has('anomaly') ? 5 : 0;
  S.alerts_list = has('alert') ? 4 : 0;
  S.compare_periods = has('compare') ? 5 : 0;
  S.suppliers_list = has('supplier') && !p && !ent.supplier ? 4 : 0;
  S.supplier_detail = ent.supplier ? 5 : 0;
  S.supplier_of_product = p && has('supplier') ? 6 : 0;
  S.categories_list = has('category') && !ent.category ? 4 : 0;
  S.category_stock = ent.category && !p ? 4 + (has('stock') || has('count') ? 1 : 0) : 0;
  S.sectors_list = has('sector') && !ent.sector ? 3 : 0;
  return S;
}

export const FOLLOW_UP = /^(et|aussi|pareil|meme chose|mais|alors|ok et|puis|sinon|et si|plus|moins|detaille|details|davantage|encore)\b/;

export const EXAMPLES = {
  out_of_stock: 'Quels produits sont en rupture ?',
  low_stock: 'Quels produits ont un stock faible ?',
  reorder: 'Quels produits nécessitent un réapprovisionnement ?',
  top_consumed: 'Quels sont les produits les plus consommés ce mois-ci ?',
  least_consumed: 'Quels produits sont les moins consommés ?',
  last_entries: 'Quelles sont les dernières entrées ?',
  last_exits: 'Quelles sont les dernières sorties ?',
  last_transfers: 'Quels sont les derniers transferts ?',
  last_adjust: 'Quels sont les derniers ajustements ?',
  summary: 'Fais-moi un résumé de la situation',
  trend_up: 'Quelles consommations augmentent ?',
  anomalies: 'Y a-t-il des anomalies ?',
  alerts_list: 'Quelles sont les alertes en cours ?',
  by_sector: 'Quelle est la répartition du stock par secteur ?',
  count_products: 'Combien de produits ai-je ?',
  total_quantity: 'Quelle est la quantité totale en stock ?',
  compare_periods: 'Compare la consommation de ce mois avec le mois dernier',
  suppliers_list: 'Quels sont mes fournisseurs ?',
  categories_list: 'Quelles sont les catégories de produits ?',
};
