import { query } from '../db/pool.js';
import { cleanText, normalizeText, parseDate, parseNumber, todayISO } from '../utils/text.js';
import { parseMovementType } from '../utils/columns.js';
import { applyMovement } from './stockService.js';
import { HttpError, describeDbError } from '../utils/errors.js';
import { refreshAlerts } from './alertService.js';

/** Analyse (lecture seule) : classe chaque ligne. Réutilisée à l'enregistrement : le serveur ne fait jamais confiance au client. */
export async function analyzeRows({ payload, mapping, sectorId, nature }, client = { query }) {
  const prods = (await client.query('SELECT id, name, normalized_name, reference, category_id, unit, min_threshold, is_active FROM products')).rows;
  const byKey = new Map(prods.map((p) => [p.normalized_name, p]));
  const byRef = new Map(prods.filter((p) => p.reference).map((p) => [p.reference.toLowerCase(), p]));
  const suppliers = new Map((await client.query('SELECT id, normalized_name FROM suppliers WHERE is_active')).rows.map((s) => [s.normalized_name, s.id]));
  const stockMap = new Map((await client.query('SELECT product_id, quantity FROM stocks WHERE sector_id = $1', [sectorId])).rows.map((s) => [s.product_id, s.quantity]));
  const today = todayISO();
  const seen = new Set();
  const out = [];

  for (const row of payload.rows) {
    const cell = (f) => (mapping[f] === null || mapping[f] === undefined ? '' : row.cells[mapping[f]] ?? '');
    const errors = [];
    const warnings = [];
    const name = cleanText(cell('name'), 160);
    const key = normalizeText(name);
    if (!name) errors.push('Nom du produit manquant');

    const qtyRaw = cell('quantity');
    const qtyEmpty = String(qtyRaw).trim() === '';
    const rawQty = qtyEmpty ? null : parseNumber(qtyRaw);
    const qty = rawQty === null ? null : Math.round(rawQty * 1000) / 1000; // la base stocke 3 décimales

    let movement = null;
    const typeRaw = cell('type');
    if (mapping.type !== null && mapping.type !== undefined && String(typeRaw).trim() !== '') {
      movement = parseMovementType(typeRaw);
      if (!movement) errors.push(`Type de mouvement ambigu : « ${cleanText(typeRaw, 40)} » (attendu : entrée ou sortie)`);
    } else if (nature === 'entry' || nature === 'exit') {
      movement = nature;
    }
    if (movement) {
      if (qtyEmpty) errors.push('Quantité manquante');
      else if (qty === null) errors.push(`Quantité invalide : « ${cleanText(qtyRaw, 30)} »`);
      else if (qty <= 0) errors.push(rawQty > 0 ? 'Quantité trop petite (minimum 0,001)' : 'La quantité doit être supérieure à 0');
      else if (qty > 99999999999) errors.push('Quantité trop grande');
    } else if (!qtyEmpty) {
      warnings.push('Quantité non enregistrée : aucun mouvement confirmé pour cette ligne');
    }

    let date = today;
    const dateRaw = cell('date');
    if (String(dateRaw).trim() !== '') {
      const d = parseDate(dateRaw);
      if (!d) errors.push(`Date invalide : « ${cleanText(dateRaw, 30)} »`);
      else if (d > today) errors.push('Date dans le futur');
      else date = d;
    }

    let threshold = null;
    const thrRaw = cell('threshold');
    if (String(thrRaw).trim() !== '') {
      threshold = parseNumber(thrRaw);
      if (threshold !== null) threshold = Math.round(threshold * 1000) / 1000;
      if (threshold === null || threshold < 0 || threshold > 99999999999) { warnings.push('Seuil invalide ignoré'); threshold = null; }
    }

    let supplierId = null;
    const supRaw = cleanText(cell('supplier'), 140);
    if (supRaw) {
      supplierId = suppliers.get(normalizeText(supRaw)) ?? null;
      if (!supplierId) warnings.push(`Fournisseur inconnu « ${supRaw} » : ignoré`);
    }

    const reference = cleanText(cell('reference'), 60) || null;
    const existing = key ? byKey.get(key) : null;
    if (reference) {
      const other = byRef.get(reference.toLowerCase());
      if (other && (!existing || other.id !== existing.id)) errors.push(`Référence « ${reference} » déjà utilisée par « ${other.name} »`);
    }
    if (existing && !existing.is_active) errors.push('Produit désactivé');
    if (existing && movement === 'exit' && qty > 0) {
      const available = stockMap.get(existing.id) ?? 0;
      if (qty > available) errors.push(`Stock insuffisant (disponible : ${available})`);
    }
    if (!existing && movement === 'exit' && name) errors.push('Sortie impossible : produit nouveau, sans stock');

    let status;
    if (key && seen.has(key)) status = 'duplicate';
    else if (errors.length) status = 'invalid';
    else status = existing ? 'existing' : 'new';
    if (key) seen.add(key);

    out.push({
      line: row.line, status, name, quantity: qty, unit: cleanText(cell('unit'), 30) || null,
      category: cleanText(cell('category'), 100) || null, date, supplier_id: supplierId, supplier: supRaw || null,
      reference, threshold, movement, comment: cleanText(cell('comment'), 500) || null,
      product_id: existing?.id ?? null,
      errors: status === 'duplicate' ? ['Doublon dans le fichier (ligne ignorée)'] : errors, warnings,
    });
  }
  const count = (s) => out.filter((r) => r.status === s).length;
  return {
    rows: out,
    summary: {
      analyzed: out.length, existing: count('existing'), new: count('new'), duplicates: count('duplicate'), invalid: count('invalid'),
      with_movement: out.filter((r) => ['new', 'existing'].includes(r.status) && r.movement).length,
    },
  };
}

async function categoryId(client, name) {
  if (!name) return null;
  const { rows } = await client.query(
    `INSERT INTO categories (name, normalized_name) VALUES ($1,$2)
     ON CONFLICT (normalized_name) DO UPDATE SET name = categories.name RETURNING id`,
    [name, normalizeText(name)],
  );
  return rows[0].id;
}

/** Enregistrement (dans la transaction du client). */
export async function commitImport(client, { importId, filename, userId, sectorId, nature, mapping, payload, excludedLines = [] }) {
  const analysis = await analyzeRows({ payload, mapping, sectorId, nature }, client);
  const excluded = new Set(excludedLines);
  let created = 0; let updated = 0; let movements = 0; let processed = 0;

  let current = null;
  try {
  for (const r of analysis.rows) {
    if (!['new', 'existing'].includes(r.status) || excluded.has(r.line)) continue;
    current = r;
    processed += 1;
    const catId = await categoryId(client, r.category);
    let productId = r.product_id;
    if (r.status === 'new') {
      const ins = await client.query(
        `INSERT INTO products (name, normalized_name, reference, category_id, unit, min_threshold, created_by)
         VALUES ($1,$2,$3,$4,COALESCE($5::text,'unité'),COALESCE($6::numeric,0),$7) RETURNING id`,
        [r.name, normalizeText(r.name), r.reference, catId, r.unit, r.threshold, userId],
      );
      productId = ins.rows[0].id;
      created += 1;
    } else {
      const upd = await client.query(
        `UPDATE products SET
           category_id = COALESCE(category_id, $2),
           reference = COALESCE(NULLIF(reference, ''), $3),
           min_threshold = COALESCE($4, min_threshold),
           updated_at = now()
         WHERE id = $1 AND (
           (category_id IS NULL AND $2::int IS NOT NULL) OR
           ((reference IS NULL OR reference = '') AND $3::text IS NOT NULL) OR
           ($4::numeric IS NOT NULL AND min_threshold <> $4::numeric))
         RETURNING id`,
        [productId, catId, r.reference, r.threshold],
      );
      if (upd.rows.length) updated += 1;
    }
    await client.query('INSERT INTO stocks (product_id, sector_id, quantity) VALUES ($1,$2,0) ON CONFLICT (product_id, sector_id) DO NOTHING', [productId, sectorId]);
    if (r.movement && r.quantity > 0) {
      await applyMovement(client, {
        type: r.movement, productId, sectorId, delta: r.movement === 'entry' ? r.quantity : -r.quantity,
        userId, supplierId: r.supplier_id, date: r.date, importId, comment: `Import « ${filename} », ligne ${r.line}${r.comment ? ` — ${r.comment}` : ''}`,
        reason: r.movement === 'exit' ? 'Import de fichier' : null,
      });
      movements += 1;
    } else {
      await refreshAlerts(client, productId, sectorId);
    }
  }
  } catch (e) {
    // Indique la ligne du document à l'origine du refus
    const where = current ? `Ligne ${current.line}${current.name ? ` (${current.name})` : ''} : ` : '';
    if (e instanceof HttpError) throw new HttpError(e.status, `${where}${e.message}`, e.details);
    const db = describeDbError(e);
    if (db) throw new HttpError(409, `${where}${db}.`);
    throw e;
  }
  const s = analysis.summary;
  return {
    analyzed: s.analyzed, existing: s.existing, new: s.new, created, updated, movements,
    ignored: s.analyzed - processed, duplicates: s.duplicates, errors: s.invalid,
    error_lines: analysis.rows.filter((r) => r.status === 'invalid').slice(0, 100).map((r) => ({ line: r.line, name: r.name, errors: r.errors })),
  };
}
