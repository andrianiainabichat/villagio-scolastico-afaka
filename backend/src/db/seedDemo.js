// Données de démonstration (produits + 90 jours de mouvements) pour tester tableau de bord et prévisions.
// À NE PAS lancer en production réelle (nécessite FORCE_DEMO=true si NODE_ENV=production).
import { pool, withTransaction } from './pool.js';
import { normalizeText, addDays, todayISO } from '../utils/text.js';
import { applyMovement } from '../services/stockService.js';

if (process.env.NODE_ENV === 'production' && process.env.FORCE_DEMO !== 'true') {
  console.error('Refusé : données de démo interdites en production (FORCE_DEMO=true pour forcer).');
  process.exit(1);
}

let seedState = 42;
const rand = () => { seedState = (seedState * 1664525 + 1013904223) % 4294967296; return seedState / 4294967296; };

const DEMO = {
  infirmerie: [['Paracétamol 500 mg', 'Médicaments', 'boîte', 20, 400, 3], ['Compresses stériles', 'Matériel médical', 'paquet', 30, 300, 4], ['Sérum physiologique', 'Médicaments', 'flacon', 25, 200, 2]],
  cantine: [['Riz', 'Denrées alimentaires', 'kg', 100, 1500, 20], ['Huile végétale', 'Denrées alimentaires', 'L', 30, 300, 4], ['Sucre', 'Denrées alimentaires', 'kg', 40, 400, 5], ['Eau minérale 1,5 L', 'Boissons', 'bouteille', 100, 1200, 25]],
  grossiste: [['Riz', 'Denrées alimentaires', 'kg', 300, 5000, 0], ['Savon', 'Produits d’entretien', 'pièce', 50, 600, 6]],
};

const admin = (await pool.query("SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id WHERE r.code = 'admin' LIMIT 1")).rows[0];
if (!admin) { console.error("Lancez d'abord « npm run seed »."); process.exit(1); }
const today = todayISO();

await withTransaction(async (c) => {
  for (const [sectorCode, items] of Object.entries(DEMO)) {
    const sector = (await c.query('SELECT id FROM sectors WHERE code = $1', [sectorCode])).rows[0];
    for (const [name, cat, unit, threshold, initial, perDay] of items) {
      const catId = (await c.query('SELECT id FROM categories WHERE normalized_name = $1', [normalizeText(cat)])).rows[0]?.id ?? null;
      const prod = (await c.query(
        `INSERT INTO products (name, normalized_name, category_id, unit, min_threshold, created_by) VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (normalized_name) DO UPDATE SET name = products.name RETURNING id`, [name, normalizeText(name), catId, unit, threshold, admin.id])).rows[0];
      await applyMovement(c, { type: 'entry', productId: prod.id, sectorId: sector.id, delta: initial, userId: admin.id, date: addDays(today, -90), comment: 'Stock initial (démo)' });
      for (let d = 89; d >= 1; d--) {
        if (perDay > 0 && rand() < 0.8) {
          const qty = Math.max(1, Math.round(perDay * (0.6 + rand() * 0.8) * (d < 30 ? 1.25 : 1)));
          await applyMovement(c, { type: 'exit', productId: prod.id, sectorId: sector.id, delta: -qty, userId: admin.id, date: addDays(today, -d), reason: 'Consommation (démo)' });
        }
      }
    }
  }
});
console.log('✔ Données de démonstration créées.');
await pool.end();
