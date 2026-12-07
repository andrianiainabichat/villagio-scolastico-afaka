// Tests d'intégration : nécessitent une base PostgreSQL VIDE dédiée aux tests.
//   TEST_DATABASE_URL=postgresql://... npm test
// Sans TEST_DATABASE_URL, ces tests sont ignorés (les tests unitaires tournent toujours).
import test from 'node:test';
import assert from 'node:assert/strict';

const URL_DB = process.env.TEST_DATABASE_URL;
const skip = !URL_DB && 'TEST_DATABASE_URL non défini';

let base; let server; let pool;
const tokens = {};
const ids = {};

async function api(method, path, { token, body, form } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) payload = form;
  else if (body) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(`${base}/api${path}`, { method, headers, body: payload });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, body: json };
}

test.before(async () => {
  if (skip) return;
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = URL_DB;
  process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-123456';
  process.env.ADMIN_EMAIL = 'admin@test.org';
  process.env.ADMIN_PASSWORD = 'AdminTest123';
  ({ pool } = await import('../src/db/pool.js'));
  const { migrate } = await import('../src/db/migrate.js');
  const { seed } = await import('../src/db/seed.js');
  await migrate();
  await seed();
  const { app } = await import('../src/app.js');
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  if (skip) return;
  server.close();
  await pool.end();
});

test('connexion refusée avec un mauvais mot de passe, acceptée avec le bon', { skip }, async () => {
  assert.equal((await api('POST', '/auth/login', { body: { identifier: 'admin', password: 'mauvais1234' } })).status, 401);
  const ok = await api('POST', '/auth/login', { body: { identifier: 'admin@test.org', password: 'AdminTest123' } });
  assert.equal(ok.status, 200);
  tokens.admin = ok.body.token;
  assert.equal((await api('GET', '/auth/me', { token: tokens.admin })).body.user.role, 'admin');
  assert.equal((await api('GET', '/auth/me')).status, 401);
  assert.equal((await api('POST', '/auth/logout', { token: tokens.admin })).status, 200);
});

test('inscription = compte en attente ; validation par admin ; rôles et secteurs', { skip }, async () => {
  const sectors = (await api('GET', '/sectors', { token: tokens.admin })).body.sectors;
  ids.infirmerie = sectors.find((s) => s.code === 'infirmerie').id;
  ids.cantine = sectors.find((s) => s.code === 'cantine').id;
  const reg = await api('POST', '/auth/register', { body: { full_name: 'Resp Infirmerie', username: 'resp.inf', email: 'resp@test.org', password: 'Resp12345', registration_note: 'Responsable de l’infirmerie' } });
  assert.equal(reg.status, 201);
  assert.equal((await api('POST', '/auth/login', { body: { identifier: 'resp.inf', password: 'Resp12345' } })).status, 403);
  const users = (await api('GET', '/users', { token: tokens.admin })).body.users;
  const u = users.find((x) => x.username === 'resp.inf');
  const upd = await api('PATCH', `/users/${u.id}`, { token: tokens.admin, body: { full_name: u.full_name, email: u.email, role: 'responsable', sector_id: ids.infirmerie, status: 'active' } });
  assert.equal(upd.status, 200);
  tokens.resp = (await api('POST', '/auth/login', { body: { identifier: 'resp.inf', password: 'Resp12345' } })).body.token;
  assert.ok(tokens.resp);
  // un responsable ne gère pas les utilisateurs, les secteurs ni les paramètres
  assert.equal((await api('GET', '/users', { token: tokens.resp })).status, 403);
  assert.equal((await api('POST', '/sectors', { token: tokens.resp, body: { name: 'Interdit' } })).status, 403);
  assert.equal((await api('PUT', '/settings', { token: tokens.resp, body: {} })).status, 403);
  // onglet de connexion
  assert.equal((await api('POST', '/auth/login', { body: { identifier: 'resp.inf', password: 'Resp12345', portal: 'admin' } })).status, 403);
  assert.equal((await api('POST', '/auth/login', { body: { identifier: 'admin@test.org', password: 'AdminTest123', portal: 'user' } })).status, 403);
  assert.equal((await api('POST', '/auth/login', { body: { identifier: 'admin@test.org', password: 'AdminTest123', portal: 'admin' } })).status, 200);
});

test('création de produit et détection de doublon', { skip }, async () => {
  const r = await api('POST', '/products', { token: tokens.admin, body: { name: 'Paracétamol 500 mg', unit: 'boîte', min_threshold: 10, sector_ids: [ids.infirmerie] } });
  assert.equal(r.status, 201);
  ids.para = r.body.id;
  const dup = await api('POST', '/products', { token: tokens.admin, body: { name: '  paracetamol   500 MG ', unit: 'boîte' } });
  assert.equal(dup.status, 409);
});

test('entrées, sorties, refus de sortie excédentaire et alertes', { skip }, async () => {
  const e = await api('POST', '/stock/entries', { token: tokens.admin, body: { product_id: ids.para, sector_id: ids.infirmerie, quantity: 50 } });
  assert.equal(e.status, 201);
  const tooMuch = await api('POST', '/stock/exits', { token: tokens.resp, body: { product_id: ids.para, quantity: 51, reason: 'Test' } });
  assert.equal(tooMuch.status, 409);
  assert.equal((await api('POST', '/stock/exits', { token: tokens.resp, body: { product_id: ids.para, quantity: 45, reason: 'Soins' } })).status, 201);
  const alerts = (await api('GET', '/alerts', { token: tokens.resp })).body.alerts;
  assert.ok(alerts.some((a) => a.alert_type === 'low_stock' && a.product_id === ids.para));
  assert.equal((await api('POST', '/stock/exits', { token: tokens.resp, body: { product_id: ids.para, quantity: 5, reason: 'Fin' } })).status, 201);
  const out = (await api('GET', '/alerts', { token: tokens.resp })).body.alerts;
  assert.ok(out.some((a) => a.alert_type === 'out_of_stock'));
  // le responsable ne peut pas agir sur un autre secteur
  assert.equal((await api('POST', '/stock/entries', { token: tokens.resp, body: { product_id: ids.para, sector_id: ids.cantine, quantity: 1 } })).status, 403);
});

test('transferts entre secteurs et ajustement avec justification', { skip }, async () => {
  await api('POST', '/stock/entries', { token: tokens.admin, body: { product_id: ids.para, sector_id: ids.infirmerie, quantity: 30 } });
  const t = await api('POST', '/stock/transfers', { token: tokens.admin, body: { product_id: ids.para, from_sector_id: ids.infirmerie, to_sector_id: ids.cantine, quantity: 10 } });
  assert.equal(t.status, 201);
  const stock = (await api('GET', '/stock', { token: tokens.admin })).body.stock;
  assert.equal(stock.find((s) => s.sector_id === ids.infirmerie && s.product_id === ids.para).quantity, 20);
  assert.equal(stock.find((s) => s.sector_id === ids.cantine && s.product_id === ids.para).quantity, 10);
  assert.equal((await api('POST', '/stock/transfers', { token: tokens.admin, body: { product_id: ids.para, from_sector_id: ids.infirmerie, to_sector_id: ids.cantine, quantity: 999 } })).status, 409);
  assert.equal((await api('POST', '/stock/adjustments', { token: tokens.admin, body: { product_id: ids.para, sector_id: ids.infirmerie, new_quantity: 18 } })).status, 400);
  assert.equal((await api('POST', '/stock/adjustments', { token: tokens.admin, body: { product_id: ids.para, sector_id: ids.infirmerie, new_quantity: 18, reason: 'Inventaire physique' } })).status, 201);
});

test('historique filtré et isolement du secteur du responsable', { skip }, async () => {
  const all = (await api('GET', '/history', { token: tokens.admin })).body;
  assert.ok(all.total >= 6);
  const transfers = (await api('GET', '/history?kind=transfer', { token: tokens.admin })).body;
  assert.equal(transfers.rows.length, 1);
  const respView = (await api('GET', '/history?sector_id=' + ids.cantine, { token: tokens.resp })).body;
  assert.ok(respView.rows.every((r) => r.sector_id === ids.infirmerie || r.sector_to_id === ids.infirmerie));
});

test('importation CSV : analyse, doublons, lignes invalides, enregistrement', { skip }, async () => {
  const csv = 'Désignation;Qté;Unité;Catégorie\nRiz;50;kg;Denrées alimentaires\nriz ;10;kg;\nHuile;abc;L;\nSavon;12;pièce;Produits d’entretien\n;5;kg;\n';
  const form = new FormData();
  form.append('file', new Blob([csv], { type: 'text/csv' }), 'stock.csv');
  const parsed = await api('POST', '/imports/parse', { token: tokens.admin, form });
  assert.equal(parsed.status, 201);
  assert.equal(parsed.body.mapping.name, 0);
  assert.equal(parsed.body.mapping.quantity, 1);
  const opts = { sector_id: ids.cantine, nature: 'entry', mapping: parsed.body.mapping };
  const an = await api('POST', `/imports/${parsed.body.import_id}/analyze`, { token: tokens.admin, body: opts });
  assert.equal(an.body.summary.new, 2);
  assert.equal(an.body.summary.duplicates, 1);
  assert.equal(an.body.summary.invalid, 2);
  const done = await api('POST', `/imports/${parsed.body.import_id}/commit`, { token: tokens.admin, body: opts });
  assert.equal(done.status, 200);
  assert.equal(done.body.report.created, 2);
  assert.equal(done.body.report.movements, 2);
  assert.equal(done.body.report.errors, 2);
  const list = await api('GET', '/products?search=riz', { token: tokens.admin });
  assert.equal(list.body.products.length, 1); // pas de doublon créé
  const bad = new FormData();
  bad.append('file', new Blob(['MZ\u0000\u0000'], { type: 'text/csv' }), 'virus.csv');
  assert.equal((await api('POST', '/imports/parse', { token: tokens.admin, form: bad })).status, 400);
});

test('analyses et assistant renvoient des avertissements plutôt que des inventions', { skip }, async () => {
  const o = await api('GET', '/analytics/overview', { token: tokens.admin });
  assert.equal(o.status, 200);
  assert.ok(o.body.items.every((i) => i.enough_data === false ? i.run_out_date === null : true));
  const a = await api('POST', '/assistant/ask', { token: tokens.admin, body: { question: 'Quels produits sont en rupture ?' } });
  assert.equal(a.status, 200);
  assert.ok(a.body.answer);
});

test('export Excel et PDF', { skip }, async () => {
  const x = await fetch(`${base}/api/reports/export?format=xlsx`, { headers: { Authorization: `Bearer ${tokens.admin}` } });
  assert.equal(x.status, 200);
  const p = await fetch(`${base}/api/reports/export?format=pdf&report=stock`, { headers: { Authorization: `Bearer ${tokens.admin}` } });
  assert.equal(p.status, 200);
  assert.equal(Buffer.from(await p.arrayBuffer()).subarray(0, 4).toString(), '%PDF');
});

test('archives : refus de clôturer l’année en cours ; suppression d’une ligne d’historique réservée à l’admin', { skip }, async () => {
  const y = new Date().getFullYear();
  assert.equal((await api('POST', '/archives/close', { token: tokens.admin, body: { year: y } })).status, 400);
  assert.equal((await api('POST', '/archives/close', { token: tokens.resp, body: { year: y - 1 } })).status, 403);
  const exits = (await api('GET', '/history?kind=exit', { token: tokens.admin })).body.rows;
  assert.ok(exits.length > 0);
  assert.equal((await api('DELETE', `/history/exit/${exits[0].id}`, { token: tokens.resp })).status, 403);
  assert.equal((await api('DELETE', `/history/exit/${exits[0].id}`, { token: tokens.admin })).status, 200);
  assert.equal((await api('DELETE', `/history/exit/${exits[0].id}`, { token: tokens.admin })).status, 404);
  const count = await api('GET', '/alerts/count', { token: tokens.admin });
  assert.equal(count.status, 200);
  assert.ok(Number(count.body.total) >= 0);
});

test('assistant : reformulations, aide sur l’application, suite de conversation', { skip }, async () => {
  const ask = (question, context) => api('POST', '/assistant/ask', { token: tokens.admin, body: { question, context } });
  const a = await ask('ce qui est épuisé');
  assert.equal(a.status, 200);
  assert.ok(a.body.answer.toLowerCase().includes('rupture'));
  const help = await ask('comment importer un fichier excel ?');
  assert.ok(help.body.answer.includes('Importer'));
  const first = await ask('quels produits sont en rupture ?');
  const follow = await ask('et à la cantine ?', first.body.context);
  assert.equal(follow.body.context.intent, 'out_of_stock');
  const resp = await api('POST', '/assistant/ask', { token: tokens.resp, body: { question: 'résumé de la situation de la cantine' } });
  assert.equal(resp.status, 200);
  assert.ok(resp.body.answer.includes("Vous n'avez accès qu'à votre secteur"));
});

test('accès contrôlé : consultant en lecture seule, mot de passe oublié et mot de passe temporaire', { skip }, async () => {
  assert.equal((await api('GET', '/auth/config')).body.registration_open, true);
  assert.equal((await api('POST', '/auth/register', { body: { full_name: 'Consultant Test', username: 'consult', email: 'c@test.org', password: 'Consult123' } })).status, 400); // motif obligatoire
  const reg = await api('POST', '/auth/register', { body: { full_name: 'Consultant Test', username: 'consult', email: 'c@test.org', password: 'Consult123', registration_note: 'Visite pour évaluation' } });
  assert.equal(reg.status, 201);
  assert.equal((await api('POST', '/auth/login', { body: { identifier: 'consult', password: 'Consult123' } })).status, 403); // en attente
  const list = (await api('GET', '/users', { token: tokens.admin })).body.users;
  const u = list.find((x) => x.username === 'consult');
  assert.equal(u.role, 'consultant');
  assert.equal((await api('GET', '/users/pending-count', { token: tokens.admin })).body.pending >= 1, true);
  await api('PATCH', `/users/${u.id}`, { token: tokens.admin, body: { full_name: u.full_name, email: u.email, role: 'consultant', status: 'active' } });
  const t = (await api('POST', '/auth/login', { body: { identifier: 'consult', password: 'Consult123' } })).body.token;
  assert.equal((await api('GET', '/products', { token: t })).status, 200);
  assert.equal((await api('POST', '/products', { token: t, body: { name: 'Interdit' } })).status, 403);
  assert.equal((await api('POST', '/stock/entries', { token: t, body: { product_id: ids.para, sector_id: ids.cantine, quantity: 1 } })).status, 403);
  assert.equal((await api('GET', '/users', { token: t })).status, 403);

  // mot de passe oublié : réponse neutre, l'admin voit la demande et génère un mot de passe temporaire
  const f1 = await api('POST', '/auth/forgot-password', { body: { identifier: 'consult' } });
  const f2 = await api('POST', '/auth/forgot-password', { body: { identifier: 'inconnu' } });
  assert.equal(f1.body.message, f2.body.message);
  const pending = (await api('GET', '/users', { token: tokens.admin })).body.users.find((x) => x.username === 'consult');
  assert.ok(pending.reset_requested_at);
  const reset = await api('POST', `/users/${u.id}/reset-password`, { token: tokens.admin, body: {} });
  assert.ok(reset.body.temporary_password);
  const login = await api('POST', '/auth/login', { body: { identifier: 'consult', password: reset.body.temporary_password } });
  assert.equal(login.body.user.must_change_password, true);
  assert.equal((await api('GET', '/products', { token: login.body.token })).status, 403); // bloqué tant que non changé
  assert.equal((await api('POST', '/auth/change-password', { token: login.body.token, body: { current_password: reset.body.temporary_password, new_password: 'Nouveau12345' } })).status, 200);
  assert.equal((await api('GET', '/products', { token: login.body.token })).status, 200);
});

test('photo de profil, activité et suppression de compte', { skip }, async () => {
  // PNG 1x1 valide
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const form = new FormData();
  form.append('photo', new Blob([png], { type: 'image/png' }), 'p.png');
  assert.equal((await api('PUT', '/auth/photo', { token: tokens.resp, form })).status, 200);
  const me = (await api('GET', '/auth/me', { token: tokens.resp })).body.user;
  assert.ok(me.photo_updated_at);
  const got = await fetch(`${base}/api/users/${me.id}/photo`, { headers: { Authorization: `Bearer ${tokens.resp}` } });
  assert.equal(got.status, 200);
  assert.equal(got.headers.get('content-type'), 'image/png');
  const bad = new FormData();
  bad.append('photo', new Blob(['<svg onload=alert(1)>'], { type: 'image/svg+xml' }), 'x.svg');
  assert.equal((await api('PUT', '/auth/photo', { token: tokens.resp, form: bad })).status, 400);

  // activité d'un utilisateur (admin seulement)
  assert.equal((await api('GET', `/users/${me.id}/activity`, { token: tokens.resp })).status, 403);
  const act = await api('GET', `/users/${me.id}/activity`, { token: tokens.admin });
  assert.equal(act.status, 200);
  assert.ok(Number(act.body.counts.exits) >= 1);

  // suppression : impossible pour soi-même, anonymisée si le compte a des opérations
  const adminId = (await api('GET', '/auth/me', { token: tokens.admin })).body.user.id;
  assert.equal((await api('DELETE', `/users/${adminId}`, { token: tokens.admin })).status, 400);
  assert.equal((await api('DELETE', `/users/${me.id}`, { token: tokens.resp })).status, 403);
  const del = await api('DELETE', `/users/${me.id}`, { token: tokens.admin });
  assert.equal(del.body.mode, 'archived');
  assert.equal((await api('POST', '/auth/login', { body: { identifier: 'resp.inf', password: 'Resp12345' } })).status, 401);
  assert.equal((await api('GET', '/auth/me', { token: tokens.resp })).status, 401);
  const users = (await api('GET', '/users', { token: tokens.admin })).body.users;
  assert.ok(!users.some((u) => u.id === me.id));
  assert.ok((await api('GET', '/history', { token: tokens.admin })).body.rows.some((r) => r.user_id === me.id)); // historique conservé
});
