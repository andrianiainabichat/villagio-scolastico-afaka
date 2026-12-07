// Reconnaissance automatique des colonnes (import) — règles et synonymes, sans IA.
import { normalizeText, parseNumber } from './text.js';

export const FIELDS = ['name', 'quantity', 'unit', 'category', 'date', 'supplier', 'reference', 'threshold', 'type', 'comment'];

export const FIELD_LABELS = {
  name: 'Nom du produit',
  quantity: 'Quantité',
  unit: 'Unité',
  category: 'Catégorie',
  date: 'Date',
  supplier: 'Fournisseur',
  reference: 'Référence',
  threshold: 'Seuil minimal',
  type: 'Type de mouvement',
  comment: 'Commentaire',
};

const SYNONYMS = {
  name: ['designation', 'article', 'nom produit', 'nom du produit', 'produit', 'libelle', 'nom', 'nom article', 'medicament', 'denree', 'product', 'item', 'intitule'],
  quantity: ['quantite', 'qte', 'qty', 'quantity', 'stock', 'nombre', 'nb', 'quantite stock', 'quantite recue'],
  unit: ['unite', 'unit', 'conditionnement', 'uom', 'unite de mesure'],
  category: ['categorie', 'famille', 'category', 'groupe', 'type produit', 'rayon'],
  date: ['date', 'date mouvement', 'date entree', 'date sortie', 'jour', 'date reception'],
  supplier: ['fournisseur', 'supplier', 'vendeur', 'provenance'],
  reference: ['reference', 'ref', 'code', 'code article', 'sku', 'n article'],
  threshold: ['seuil', 'seuil minimal', 'seuil alerte', 'seuil d alerte', 'stock minimum', 'stock min', 'minimum'],
  type: ['type mouvement', 'mouvement', 'nature', 'operation', 'sens', 'type operation'],
  comment: ['commentaire', 'observation', 'observations', 'remarque', 'note', 'notes'],
};

function scoreHeader(header, synonyms) {
  const h = normalizeText(header);
  if (!h) return 0;
  let best = 0;
  for (const syn of synonyms) {
    if (h === syn) return 1;
    if (` ${h} `.includes(` ${syn} `)) best = Math.max(best, 0.7);
    else if (syn.length > 3 && h.startsWith(syn)) best = Math.max(best, 0.5);
  }
  return best;
}

/** headers: tableau de chaînes -> { mapping: {champ: index|null}, confidence: {champ: score} } */
export function detectColumns(headers) {
  const candidates = [];
  headers.forEach((h, idx) => {
    for (const field of FIELDS) {
      const score = scoreHeader(h, SYNONYMS[field]);
      if (score > 0) candidates.push({ field, idx, score });
    }
  });
  candidates.sort((a, b) => b.score - a.score);
  const mapping = Object.fromEntries(FIELDS.map((f) => [f, null]));
  const confidence = {};
  const usedCols = new Set();
  for (const c of candidates) {
    if (mapping[c.field] !== null || usedCols.has(c.idx)) continue;
    mapping[c.field] = c.idx;
    confidence[c.field] = c.score;
    usedCols.add(c.idx);
  }
  return { mapping, confidence };
}

/** La première ligne ressemble-t-elle à un en-tête ? (>= 1 colonne reconnue, et peu de nombres) */
export function looksLikeHeader(row) {
  const cells = row.filter((c) => c !== null && c !== undefined && String(c).trim() !== '');
  if (!cells.length) return false;
  const numeric = cells.filter((c) => parseNumber(c) !== null).length;
  if (numeric > cells.length / 2) return false;
  const { mapping } = detectColumns(row.map((c) => String(c ?? '')));
  return mapping.name !== null || Object.values(mapping).filter((x) => x !== null).length >= 2;
}

/** Sans en-tête : devine nom = 1re colonne texte, quantité = 1re colonne numérique. */
export function guessMappingWithoutHeader(rows) {
  const mapping = Object.fromEntries(FIELDS.map((f) => [f, null]));
  const width = Math.max(0, ...rows.map((r) => r.length));
  const sample = rows.slice(0, 20);
  for (let c = 0; c < width; c++) {
    const vals = sample.map((r) => r[c]).filter((v) => v !== null && v !== undefined && String(v).trim() !== '');
    if (!vals.length) continue;
    const numeric = vals.filter((v) => parseNumber(v) !== null).length / vals.length;
    if (numeric < 0.3 && mapping.name === null) mapping.name = c;
    else if (numeric >= 0.8 && mapping.quantity === null) mapping.quantity = c;
    else if (numeric < 0.3 && mapping.unit === null && mapping.name !== null) mapping.unit = c;
  }
  return mapping;
}

const ENTRY_WORDS = ['entree', 'entrees', 'in', 'reception', 'achat', 'approvisionnement', 'reapprovisionnement', 'ajout', 'don', 'stock initial'];
const EXIT_WORDS = ['sortie', 'sorties', 'out', 'consommation', 'distribution', 'retrait', 'utilisation'];

/** 'entry' | 'exit' | null (ambigu → jamais deviné) */
export function parseMovementType(value) {
  const v = normalizeText(value);
  if (!v) return null;
  if (ENTRY_WORDS.includes(v)) return 'entry';
  if (EXIT_WORDS.includes(v)) return 'exit';
  return null;
}
