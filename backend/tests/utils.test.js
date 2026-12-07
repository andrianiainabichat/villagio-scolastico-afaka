import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeText, parseNumber, parseDate, safeCell, addDays } from '../src/utils/text.js';
import { detectColumns, looksLikeHeader, parseMovementType, guessMappingWithoutHeader } from '../src/utils/columns.js';
import { computeConsumption, computeForecast, computeTrend, detectAnomalies } from '../src/utils/forecast.js';

test('normalizeText supprime accents, casse et ponctuation', () => {
  assert.equal(normalizeText('  Paracétamol  500mg! '), 'paracetamol 500mg');
  assert.equal(normalizeText('RIZ   Parfumé'), 'riz parfume');
});

test('parseNumber gère virgule, milliers et valeurs invalides', () => {
  assert.equal(parseNumber('12,5'), 12.5);
  assert.equal(parseNumber('1 200'), 1200);
  assert.equal(parseNumber('1.200,50'), 1200.5);
  assert.equal(parseNumber('abc'), null);
  assert.equal(parseNumber(''), null);
  assert.equal(parseNumber(7), 7);
});

test('parseDate accepte plusieurs formats et refuse les dates impossibles', () => {
  assert.equal(parseDate('2026-03-05'), '2026-03-05');
  assert.equal(parseDate('05/03/2026'), '2026-03-05');
  assert.equal(parseDate('31/02/2026'), null);
  assert.equal(parseDate('n importe quoi'), null);
});

test('safeCell neutralise les formules', () => {
  assert.equal(safeCell('=1+1'), "'=1+1");
  assert.equal(safeCell('Riz'), 'Riz');
});

test('detectColumns reconnaît les synonymes français', () => {
  const { mapping } = detectColumns(['Désignation', 'Qté', 'Unité', 'Famille', 'Fournisseur', 'Date']);
  assert.equal(mapping.name, 0);
  assert.equal(mapping.quantity, 1);
  assert.equal(mapping.unit, 2);
  assert.equal(mapping.category, 3);
  assert.equal(mapping.supplier, 4);
  assert.equal(mapping.date, 5);
});

test('detectColumns : "Article" et "Nom produit" => nom', () => {
  assert.equal(detectColumns(['Article', 'Quantité']).mapping.name, 0);
  assert.equal(detectColumns(['Nom produit', 'Quantité']).mapping.name, 0);
});

test('looksLikeHeader distingue en-tête et données', () => {
  assert.equal(looksLikeHeader(['Désignation', 'Quantité']), true);
  assert.equal(looksLikeHeader(['Riz', '25']), false);
});

test('parseMovementType ne devine jamais un type ambigu', () => {
  assert.equal(parseMovementType('Entrée'), 'entry');
  assert.equal(parseMovementType('sortie'), 'exit');
  assert.equal(parseMovementType('divers'), null);
});

test('guessMappingWithoutHeader trouve nom et quantité', () => {
  const m = guessMappingWithoutHeader([['Riz', '25'], ['Huile', '10']]);
  assert.equal(m.name, 0);
  assert.equal(m.quantity, 1);
});

test('consommation : données insuffisantes => avertissement', () => {
  const today = '2026-12-04';
  const c = computeConsumption([{ date: '2026-12-01', qty: 2 }], today);
  assert.equal(c.enoughData, false);
  assert.ok(c.warning);
});

test('consommation et prévision sur historique suffisant', () => {
  const today = '2026-12-04';
  const exits = [];
  for (let i = 0; i < 30; i++) exits.push({ date: addDays(today, -i), qty: 2 });
  const c = computeConsumption(exits, today, { windowDays: 30 });
  assert.equal(c.enoughData, true);
  assert.ok(Math.abs(c.dailyAvg - 2) < 1e-9);
  const f = computeForecast({ quantity: 40, dailyAvg: c.dailyAvg, leadTimeDays: 7, horizonDays: 30, today });
  assert.equal(f.daysLeft, 20);
  assert.equal(f.runOutDate, '2026-12-24');
  assert.equal(f.reorderDate, '2026-12-17');
  assert.equal(f.toOrder, 20);
});

test('prévision sans consommation : aucune date inventée', () => {
  const f = computeForecast({ quantity: 10, dailyAvg: 0, today: '2026-12-04' });
  assert.equal(f.runOutDate, null);
  assert.equal(f.reorderDate, null);
});

test('tendance et anomalies', () => {
  assert.equal(computeTrend(150, 100).trend, 'up');
  assert.equal(computeTrend(50, 100).trend, 'down');
  assert.equal(computeTrend(105, 100).trend, 'stable');
  const anomalies = detectAnomalies([2, 2, 3, 2, 2, 3, 2, 2, 2, 3, 2, 2, 60], 3);
  assert.equal(anomalies.length, 1);
  assert.equal(anomalies[0].value, 60);
  assert.deepEqual(detectAnomalies([1, 2, 3]), []);
});
