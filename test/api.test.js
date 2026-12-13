'use strict';
/* Tests für die wichtigste Geschäftslogik: Preise, Konfiguration,
   Rechte (Team-Panel) und Bestellablauf.  Start: npm test */
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createDb } = require('../src/db');
const { createApp } = require('../src/app');
const auth = require('../src/auth');
const Pricing = require('../src/pricing');

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ayvo-'));
  const db = createDb(dir);
  auth.ensureInitialUser(db, 'AYVO123', () => {});
  const app = createApp({ db, log: () => {} });
  const server = http.createServer(app.handle).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = ''; let csrf = '';
  async function call(method, url, body, { raw, type } = {}) {
    const r = await fetch(base + url, {
      method, headers: { ...(body !== undefined && !raw ? { 'Content-Type': 'application/json' } : {}), ...(type ? { 'Content-Type': type } : {}), ...(cookie ? { Cookie: cookie } : {}), ...(csrf ? { 'X-AYVO-CSRF': csrf } : {}) },
      body: raw ? body : body !== undefined ? JSON.stringify(body) : undefined,
    });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const data = await r.json().catch(() => null);
    return { status: r.status, data };
  }
  return { db, server, call, setCsrf: c => { csrf = c; }, clearAuth: () => { cookie = ''; csrf = ''; }, close: () => { server.closeAllConnections(); server.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

/* ---------------- Preisberechnung ---------------- */
test('Preis = Basispreis + Aufpreise, Abhängigkeiten werden geprüft', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ayvo-'));
  const db = createDb(dir);
  const p = db.data.products.find(x => x.slug === 'ayvo-display');
  const [finish, mount, extras] = p.groups;
  const sel = Pricing.defaultSelection(p);
  let q = Pricing.quote(p, sel);
  assert.ok(q.ok); assert.strictEqual(q.unit, 399);

  const stand = mount.options.find(o => o.label === 'Standfuß');
  const cover = extras.options.find(o => o.label === 'Kabelabdeckung');
  q = Pricing.quote(p, { ...sel, [mount.id]: stand.id });
  assert.strictEqual(q.unit, 448);

  // Kabelabdeckung braucht Wandmontage
  q = Pricing.quote(p, { ...sel, [mount.id]: stand.id, [extras.id]: [cover.id] });
  assert.ok(!q.ok);
  const fixed = Pricing.fixDependencies(p, { ...sel, [mount.id]: stand.id, [extras.id]: [cover.id] });
  assert.deepStrictEqual(fixed[extras.id], []);

  q = Pricing.quote(p, { ...sel, [extras.id]: [cover.id] });
  assert.ok(q.ok); assert.strictEqual(q.unit, 418);

  // Pflichtgruppe fehlt
  q = Pricing.quote(p, { ...sel, [finish.id]: null });
  assert.ok(!q.ok);
  // Fremde Option
  q = Pricing.quote(p, { ...sel, [finish.id]: 'gibt-es-nicht' });
  assert.ok(!q.ok);
  // Nicht verfügbare Option
  finish.options[1].available = false;
  q = Pricing.quote(p, { ...sel, [finish.id]: finish.options[1].id });
  assert.ok(!q.ok);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('Gleiche Konfiguration = gleicher Warenkorb-Schlüssel, andere = anderer', () => {
  assert.strictEqual(Pricing.lineKey('p', { a: ['x', 'y'], b: 'z' }), Pricing.lineKey('p', { b: 'z', a: ['y', 'x'] }));
  assert.notStrictEqual(Pricing.lineKey('p', { b: 'z' }), Pricing.lineKey('p', { b: 'w' }));
});

test('Versandkosten mit Freigrenze', () => {
  assert.strictEqual(Pricing.shippingCost({ price: 4.9, freeFrom: 99 }, 50), 4.9);
  assert.strictEqual(Pricing.shippingCost({ price: 4.9, freeFrom: 99 }, 99), 0);
});

/* ---------------- Passwörter ---------------- */
test('Passwort-Hash: richtig/falsch, kein Klartext', () => {
  const h = auth.hashPassword('AYVO123');
  assert.ok(!h.includes('AYVO123'));
  assert.ok(auth.verifyPassword('AYVO123', h));
  assert.ok(!auth.verifyPassword('ayvo123', h));
  assert.ok(auth.passwordProblems('kurz').length);
  assert.deepStrictEqual(auth.passwordProblems('Sicheres-Passwort-2026'), []);
});

/* ---------------- Team-Rechte ---------------- */
test('Team-API ist ohne Login und ohne CSRF gesperrt', async () => {
  const t = setup();
  try {
    assert.strictEqual((await t.call('GET', '/api/team/products')).status, 401);
    assert.strictEqual((await t.call('POST', '/api/team/products', { name: 'Hack' })).status, 401);
    const bad = await t.call('POST', '/api/team/login', { password: 'falsch' });
    assert.strictEqual(bad.status, 401);
    const ok = await t.call('POST', '/api/team/login', { password: 'AYVO123' });
    assert.strictEqual(ok.status, 200); assert.ok(ok.data.mustChangePassword);
    // Ohne CSRF-Header: abgelehnt
    assert.strictEqual((await t.call('POST', '/api/team/products', { name: 'X' })).status, 403);
    t.setCsrf(ok.data.csrf);
    // Muss erst Passwort ändern
    assert.strictEqual((await t.call('GET', '/api/team/products')).status, 403);
  } finally { t.close(); }
});

test('Passwort ändern: altes Passwort geht danach nicht mehr', async () => {
  const t = setup();
  try {
    const ok = await t.call('POST', '/api/team/login', { password: 'AYVO123' }); t.setCsrf(ok.data.csrf);
    assert.strictEqual((await t.call('POST', '/api/team/password', { current: 'falsch', next: 'Neues-Passwort-2026', confirm: 'Neues-Passwort-2026' })).status, 400);
    assert.strictEqual((await t.call('POST', '/api/team/password', { current: 'AYVO123', next: 'schwach', confirm: 'schwach' })).status, 400);
    assert.strictEqual((await t.call('POST', '/api/team/password', { current: 'AYVO123', next: 'Neues-Passwort-2026', confirm: 'Neues-Passwort-2026' })).status, 200);
    assert.strictEqual((await t.call('GET', '/api/team/products')).status, 200);
    t.clearAuth();
    assert.strictEqual((await t.call('POST', '/api/team/login', { password: 'AYVO123' })).status, 401);
    assert.strictEqual((await t.call('POST', '/api/team/login', { password: 'Neues-Passwort-2026' })).status, 200);
  } finally { t.close(); }
});

test('Login-Bremse nach 5 Fehlversuchen', async () => {
  const t = setup();
  try {
    for (let i = 0; i < 5; i++) await t.call('POST', '/api/team/login', { password: 'falsch' + i });
    assert.strictEqual((await t.call('POST', '/api/team/login', { password: 'AYVO123' })).status, 429);
  } finally { t.close(); }
});

/* ---------------- Produkte verwalten + Shop ---------------- */
async function loggedIn(t) {
  const ok = await t.call('POST', '/api/team/login', { password: 'AYVO123' }); t.setCsrf(ok.data.csrf);
  await t.call('POST', '/api/team/password', { current: 'AYVO123', next: 'Neues-Passwort-2026', confirm: 'Neues-Passwort-2026' });
}

test('Produkt anlegen, veröffentlichen, archivieren – Shop zeigt nur Veröffentlichtes', async () => {
  const t = setup();
  try {
    await loggedIn(t);
    const cat = t.db.data.categories[0].id;
    const created = await t.call('POST', '/api/team/products', { name: 'AYVO Testprodukt', price: 10, categoryId: cat, groups: [] });
    assert.strictEqual(created.status, 201);
    let shop = await t.call('GET', '/api/products');
    assert.ok(!shop.data.some(p => p.name === 'AYVO Testprodukt'), 'Entwurf darf nicht im Shop sein');
    const upd = await t.call('PUT', `/api/team/products/${created.data.id}`, { ...created.data, status: 'published' });
    assert.strictEqual(upd.status, 200);
    shop = await t.call('GET', '/api/products');
    assert.ok(shop.data.some(p => p.name === 'AYVO Testprodukt'));
    await t.call('PUT', `/api/team/products/${created.data.id}`, { ...upd.data, status: 'archived' });
    shop = await t.call('GET', '/api/products');
    assert.ok(!shop.data.some(p => p.name === 'AYVO Testprodukt'));
    // Kategorie mit Produkten nicht einfach löschbar
    assert.strictEqual((await t.call('DELETE', `/api/team/categories/${cat}`)).status, 409);
  } finally { t.close(); }
});

test('Bild-Upload prüft den echten Dateiinhalt', async () => {
  const t = setup();
  try {
    await loggedIn(t);
    const fake = await t.call('POST', '/api/team/media?name=x.png', Buffer.from('kein bild'), { raw: true, type: 'image/png' });
    assert.strictEqual(fake.status, 415);
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64');
    const ok = await t.call('POST', '/api/team/media?name=pixel.png&alt=Test', png, { raw: true, type: 'image/png' });
    assert.strictEqual(ok.status, 201);
    assert.ok(ok.data.url.startsWith('/uploads/'));
  } finally { t.close(); }
});

/* ---------------- Bestellung ---------------- */
test('Bestellung: Server rechnet Preis selbst, doppeltes Absenden erzeugt keine zweite Bestellung', async () => {
  const t = setup();
  try {
    const p = t.db.data.products.find(x => x.slug === 'ayvo-display');
    const sel = Pricing.defaultSelection(p);
    const order = {
      idempotencyKey: 'test-123', acceptTerms: true, shippingMethod: 'standard',
      customer: { firstName: 'Max', lastName: 'Muster', email: 'max@example.com' },
      billing: { street: 'Musterweg 1', zip: '12345', city: 'Musterstadt' },
      items: [{ productId: p.id, selection: sel, qty: 2, price: 1 }],   // Browser behauptet 1 € – wird ignoriert
    };
    // falscher erwarteter Gesamtpreis -> Abbruch
    assert.strictEqual((await t.call('POST', '/api/orders', { ...order, expectedTotal: 1 })).status, 409);
    const r1 = await t.call('POST', '/api/orders', { ...order, expectedTotal: 798 });
    assert.strictEqual(r1.status, 201);
    const saved = t.db.data.orders[0];
    assert.strictEqual(saved.total, 798); // 2 × 399, versandkostenfrei ab 99 €
    assert.strictEqual(saved.paymentStatus, 'keine_zahlung');
    const r2 = await t.call('POST', '/api/orders', { ...order, expectedTotal: 798 });
    assert.strictEqual(r2.data.number, r1.data.number);
    assert.strictEqual(t.db.data.orders.length, 1);
    // Pflichtfelder
    assert.strictEqual((await t.call('POST', '/api/orders', { ...order, idempotencyKey: 'x2', customer: { ...order.customer, email: 'kaputt' } })).status, 400);
    // Bestätigungsseite nur mit Token
    assert.strictEqual((await t.call('GET', `/api/orders/${r1.data.number}`)).status, 404);
    assert.strictEqual((await t.call('GET', `/api/orders/${r1.data.number}?t=${r1.data.viewToken}`)).status, 200);
  } finally { t.close(); }
});

test('Lagerbestand wird geprüft und abgezogen', async () => {
  const t = setup();
  try {
    const p = t.db.data.products.find(x => x.slug === 'ayvo-standfuss');
    p.stock = 1;
    const base = { acceptTerms: true, shippingMethod: 'standard', customer: { firstName: 'A', lastName: 'B', email: 'a@example.com' }, billing: { street: 'S 1', zip: '1', city: 'C' } };
    const items = [{ productId: p.id, selection: Pricing.defaultSelection(p), qty: 2 }];
    assert.strictEqual((await t.call('POST', '/api/orders', { ...base, idempotencyKey: 'a', items })).status, 409);
    items[0].qty = 1;
    assert.strictEqual((await t.call('POST', '/api/orders', { ...base, idempotencyKey: 'b', items })).status, 201);
    assert.strictEqual(p.stock, 0);
  } finally { t.close(); }
});

test('Startseiten-Bild: austauschen, Alternativtext Pflicht, Löschen setzt auf 3D zurück', async () => {
  const t = setup();
  try {
    await loggedIn(t);
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64');
    const up = await t.call('POST', '/api/team/media?name=hero.png', png, { raw: true, type: 'image/png' });
    const home = (await t.call('GET', '/api/team/home')).data;
    assert.strictEqual(home.hero.image, null);
    const noAlt = await t.call('PUT', '/api/team/home', { ...home, hero: { ...home.hero, mediaId: up.data.id, alt: '' } });
    assert.strictEqual(noAlt.status, 400);
    const bad = await t.call('PUT', '/api/team/home', { ...home, hero: { ...home.hero, mediaId: 'gibt-es-nicht', alt: 'x' } });
    assert.strictEqual(bad.status, 400);
    const ok = await t.call('PUT', '/api/team/home', { ...home, hero: { ...home.hero, mediaId: up.data.id, alt: 'Display im Flur', title1: 'Neu.' } });
    assert.strictEqual(ok.status, 200);
    const pub = (await t.call('GET', '/api/settings')).data.home;
    assert.strictEqual(pub.hero.image, up.data.url);
    assert.strictEqual(pub.hero.title1, 'Neu.');
    const del = await t.call('DELETE', `/api/team/media/${up.data.id}`);
    assert.strictEqual(del.status, 409);   // wird auf der Startseite benutzt
    await t.call('DELETE', `/api/team/media/${up.data.id}?force=1`);
    assert.strictEqual((await t.call('GET', '/api/settings')).data.home.hero.image, null);
  } finally { t.close(); }
});

test('Zahlung: IBAN geprüft, Geheimschlüssel nie im Klartext, Vorkasse-Bestellung bleibt "offen"', async () => {
  const t = setup();
  try {
    await loggedIn(t);
    const view = (await t.call('GET', '/api/team/payment')).data;
    const cfg = view.config;
    const bad = await t.call('PUT', '/api/team/payment', { ...cfg, vorkasse: { ...cfg.vorkasse, enabled: true, accountHolder: 'AYVO Test', iban: 'DE00 1234' } });
    assert.strictEqual(bad.status, 400);
    const secret = 'sk_test_GEHEIM1234567890';
    const ok = await t.call('PUT', '/api/team/payment', { ...cfg,
      vorkasse: { ...cfg.vorkasse, enabled: true, accountHolder: 'AYVO Test', iban: 'DE89 3704 0044 0532 0130 00' },
      stripe: { enabled: true, mode: 'test', publishableKey: 'pk_test_abc' }, secrets: { stripe: { secretKey: secret } } });
    assert.strictEqual(ok.status, 200);
    assert.ok(!JSON.stringify(ok.data).includes(secret), 'Secret darf nicht zurückkommen');
    assert.strictEqual(ok.data.secrets.stripe.secretKey.set, true);
    assert.ok(t.db.data.paymentSecrets.stripe.secretKey === secret);
    // leer lassen = Secret bleibt
    await t.call('PUT', '/api/team/payment', { ...ok.data.config });
    assert.ok(t.db.data.paymentSecrets.stripe.secretKey === secret);
    const pub = (await t.call('GET', '/api/settings')).data;
    assert.ok(!JSON.stringify(pub).includes(secret));
    assert.deepStrictEqual(pub.paymentMethods.map(m => m.id), ['anfrage', 'vorkasse']);   // Stripe ist nicht angebunden -> nicht angeboten
    const stripeOrder = await t.call('POST', '/api/orders', { idempotencyKey: 'pay-1', acceptTerms: true, shippingMethod: 'standard', paymentMethod: 'stripe',
      customer: { firstName: 'A', lastName: 'B', email: 'a@example.com' }, billing: { street: 'X 1', zip: '12345', city: 'Y' },
      items: [{ productId: t.db.data.products[0].id, selection: {}, qty: 1 }] });
    assert.strictEqual(stripeOrder.status, 400);
    const p = t.db.data.products.find(x => x.slug === 'ayvo-display');
    const o = await t.call('POST', '/api/orders', { idempotencyKey: 'pay-2', acceptTerms: true, shippingMethod: 'standard', paymentMethod: 'vorkasse',
      customer: { firstName: 'A', lastName: 'B', email: 'a@example.com' }, billing: { street: 'X 1', zip: '12345', city: 'Y' },
      items: [{ productId: p.id, selection: Pricing.defaultSelection(p), qty: 1 }] });
    assert.strictEqual(o.status, 201);
    const conf = (await t.call('GET', `/api/orders/${o.data.number}?t=${o.data.viewToken}`)).data;
    assert.strictEqual(conf.paymentStatus, 'offen');
    assert.strictEqual(conf.bank.iban, 'DE89 3704 0044 0532 0130 00');
  } finally { t.close(); }
});
