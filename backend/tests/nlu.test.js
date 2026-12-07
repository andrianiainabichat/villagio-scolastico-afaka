import test from 'node:test';
import assert from 'node:assert/strict';
import { detectConcepts, scoreIntents, parsePeriod, extractLimit, matchEntities, tokenize } from '../src/utils/nlu.js';
import { matchTopic } from '../src/utils/appHelp.js';

const best = (question, ent = {}) => {
  const { concepts } = detectConcepts(question);
  const s = scoreIntents(concepts, { shortMessage: tokenize(question).length <= 3, ...ent });
  return Object.entries(s).sort((a, b) => b[1] - a[1])[0];
};

test('reformulations de la rupture', () => {
  for (const q of ['Quels produits sont en rupture ?', 'ce qui est épuisé', 'qu est ce qui manque', 'produits finis', 'les produits qui sont a zero', 'rupture de stok ?', 'quels articles sont termines']) {
    assert.equal(best(q)[0], 'out_of_stock', q);
  }
});

test('reformulations stock faible / réapprovisionnement', () => {
  assert.equal(best('stock presque fini ?')[0], 'low_stock');
  assert.equal(best('quels produits sont sous le seuil')[0], 'low_stock');
  assert.equal(best('que dois-je commander ?')[0], 'reorder');
  assert.equal(best('quels produits nécessitent un réapprovisionnement')[0], 'reorder');
  assert.equal(best('reaprovisionement urgent')[0], 'reorder');
});

test('consommation, entrées, sorties', () => {
  assert.equal(best('les produits les plus consommés')[0], 'top_consumed');
  assert.equal(best('qu est ce qui sort le plus')[0], 'top_consumed');
  assert.equal(best('les moins consommés')[0], 'least_consumed');
  assert.equal(best('dernières entrées')[0], 'last_entries');
  assert.equal(best('qu est ce qui est entré récemment')[0], 'last_entries');
  assert.equal(best('dernieres sorties')[0], 'last_exits');
  assert.equal(best('derniers transferts')[0], 'last_transfers');
});

test('avec produit nommé', () => {
  assert.equal(best('combien de riz il me reste', { product: 1 })[0], 'product_stock');
  assert.equal(best('quand le riz sera epuisé', { product: 1 })[0], 'product_forecast');
  assert.equal(best('consommation du riz', { product: 1 })[0], 'product_forecast');
  assert.equal(best('historique du riz', { product: 1 })[0], 'product_history');
});

test('résumé, tendances, anomalies, alertes, comparaison', () => {
  assert.equal(best('fais moi un résumé de la situation')[0], 'summary');
  assert.equal(best('quelles consommations augmentent')[0], 'trend_up');
  assert.equal(best('y a t il des anomalies')[0], 'anomalies');
  assert.equal(best('mes alertes')[0], 'alerts_list');
  assert.equal(best('compare ce mois avec le mois dernier')[0], 'compare_periods');
});

test('salutations seulement sur message court', () => {
  assert.equal(best('bonjour')[0], 'greet');
  assert.equal(best('merci')[0], 'thanks');
});

test('périodes', () => {
  assert.deepEqual(parsePeriod('ce mois', '2026-12-05').from, '2026-12-01');
  const p = parsePeriod('sorties du mois dernier', '2026-12-05');
  assert.equal(p.from, '2026-11-01'); assert.equal(p.to, '2026-11-30');
  const j = parsePeriod('consommation des 30 derniers jours', '2026-12-05');
  assert.equal(j.from, '2026-11-06');
  assert.equal(parsePeriod('en novembre', '2026-12-05').to, '2026-11-30');
  assert.equal(parsePeriod('en janvier 2025', '2026-12-05').from, '2025-01-01');
  assert.equal(parsePeriod('cette annee', '2026-12-05').from, '2026-01-01');
  assert.equal(parsePeriod('stock faible', '2026-12-05'), null);
});

test('limite', () => {
  assert.equal(extractLimit('top 5 des produits'), 5);
  assert.equal(extractLimit('les 3 plus consommes'), 3);
  assert.equal(extractLimit('consommation des 30 derniers jours', '30 derniers jours'), null);
});

test('entités : produit avec fautes, pluriels et mots partiels', () => {
  const items = [{ id: 1, name: 'Riz' }, { id: 2, name: 'Paracétamol 500 mg' }, { id: 3, name: 'Huile végétale' }, { id: 4, name: 'Eau minérale 1,5 L' }];
  assert.equal(matchEntities(tokenize('stock de paracetamol'), items)[0].id, 2);
  assert.equal(matchEntities(tokenize('combien de riz'), items)[0].id, 1);
  assert.equal(matchEntities(tokenize('huile vegetal'), items)[0].id, 3);
  assert.equal(matchEntities(tokenize('paracetamole'), items)[0].id, 2);
  assert.equal(matchEntities(tokenize('stock de la cantine'), items).length, 0);
});

test('aide sur l’application', () => {
  assert.equal(matchTopic('comment ajouter un produit ?').topic.id, 'add_product');
  assert.equal(matchTopic('comment importer un fichier excel').topic.id, 'import');
  assert.equal(matchTopic('comment faire un transfert entre secteurs').topic.id, 'transfer');
  assert.equal(matchTopic('pourquoi tout est en rupture').topic.id, 'stock_zero');
  assert.equal(matchTopic('comment cloturer l annee').topic.id, 'archive');
  assert.equal(matchTopic('comment valider un compte').topic.id, 'users');
  assert.equal(matchTopic('comment corriger le stock').topic.id, 'adjustment');
});
