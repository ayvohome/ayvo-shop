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

function setup(opts = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ayvo-'));
  const db = createDb(dir);
  auth.ensureInitialUser(db, 'AYVO123', () => {});
  const app = createApp({ db, log: () => {}, ...opts });
  if (!opts.closed) db.data.settings.shop.ordersOpen = true;   // Version 6: Bestell-Schalter (Standard: aus)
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
    const pub = (await t.call('GET', '/api/shop/start')).data.home;
    assert.strictEqual(pub.hero.image, up.data.url);
    assert.strictEqual(pub.hero.title1, 'Neu.');
    const del = await t.call('DELETE', `/api/team/media/${up.data.id}`);
    assert.strictEqual(del.status, 409);   // wird auf der Startseite benutzt
    await t.call('DELETE', `/api/team/media/${up.data.id}?force=1`);
    assert.strictEqual((await t.call('GET', '/api/shop/start')).data.home.hero.image, null);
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
    const secret = 'sk_test_GEHEIM1234567890'; // check: Testwert (darf nie ausgeliefert werden)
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
    const pub = (await t.call('GET', '/api/shop/start')).data;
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

/* ---------------- Lieferzeitraum + Bestellbestätigung ---------------- */
test('Lieferzeitraum zählt nur Werktage und startet frühestens am Verkaufsstart', () => {
  const w = Pricing.deliveryWindow({ minDays: 3, maxDays: 5 }, null, new Date(2026, 11, 18)); // Freitag
  assert.deepStrictEqual([w.from, w.to], ['2026-12-23', '2026-12-25']);
  const l = Pricing.deliveryWindow({ minDays: 1, maxDays: 2 }, '2027-03-01', new Date(2026, 11, 18));
  assert.deepStrictEqual([l.from, l.to], ['2027-03-02', '2027-03-03']);
  const bad = Pricing.deliveryWindow({ minDays: 9, maxDays: 2 }, 'kaputt', new Date(2026, 11, 14));
  assert.strictEqual(bad.from, bad.to); // max wird nie kleiner als min
});

test('Bestellbestätigung: E-Mail mit Lieferzeitraum, Fehler stoppt die Bestellung nicht', async () => {
  const sent = [];
  let failNext = false;
  const mailer = async (order, opts) => { if (failNext) throw new Error('down'); sent.push(require('../src/mail').buildConfirmation(order, opts)); };
  const t = setup({ mailer });
  try {
    const p = t.db.data.products.find(x => x.slug === 'ayvo-display');
    const order = {
      idempotencyKey: 'mail-1', acceptTerms: true, shippingMethod: 'standard',
      customer: { firstName: 'Mia<script>', lastName: 'Muster', email: 'mia@example.com' },
      billing: { street: 'Musterweg 1', zip: '12345', city: 'Musterstadt' },
      items: [{ productId: p.id, selection: Pricing.defaultSelection(p), qty: 1 }],
    };
    const r = await t.call('POST', '/api/orders', order);
    assert.strictEqual(r.status, 201);
    assert.strictEqual(r.data.mail, 'gesendet');
    const saved = t.db.data.orders[0];
    assert.match(saved.delivery.from, /^\d{4}-\d{2}-\d{2}$/);
    assert.strictEqual(sent.length, 1);
    assert.ok(sent[0].html.includes('Voraussichtliche Lieferung'));
    assert.ok(!sent[0].html.includes('<script>'), 'Kundendaten werden in der E-Mail maskiert');
    const view = await t.call('GET', `/api/orders/${r.data.number}?t=${r.data.viewToken}`);
    assert.strictEqual(view.data.mail, 'gesendet');
    assert.strictEqual(view.data.email, 'm•••@example.com');
    failNext = true;
    const r2 = await t.call('POST', '/api/orders', { ...order, idempotencyKey: 'mail-2' });
    assert.strictEqual(r2.status, 201);
    assert.strictEqual(r2.data.mail, 'fehler');
  } finally { t.close(); }
});

test('Netlify-Funktion nimmt nur saubere Bestelldaten an', () => {
  const { cleanOrder } = require('../scripts/netlify/functions/bestellbestaetigung');
  assert.throws(() => cleanOrder({ number: 'X', customer: { email: 'a@b.de' }, items: [{ name: 'x' }] }));
  assert.throws(() => cleanOrder({ number: 'AY-2026-00001', customer: { email: 'kaputt' }, items: [{ name: 'x' }] }));
  const o = cleanOrder({ number: 'AY-2026-00001', type: 'anfrage', customer: { firstName: 'A', email: 'a@b.de' }, items: [{ qty: 500, name: 'Display', total: 'x', options: [{ label: 'Weiß' }] }], delivery: { from: '2026-12-20', to: 'boom' }, html: '<b>' });
  assert.strictEqual(o.items[0].qty, 99);
  assert.strictEqual(o.items[0].total, 0);
  assert.strictEqual(o.delivery, null);
  assert.strictEqual(o.html, undefined);
});

test('EmailJS: IDs werden geprüft, Browser meldet den Versand nur mit Token', async () => {
  const t = setup();
  try {
    t.db.data.settings.emailjs = { serviceId: 'service_a', templateId: 'template_b', publicKey: 'pk-c' };
    assert.ok(!JSON.stringify((await t.call('GET', '/api/shop/start')).data).includes('service_a'), 'EmailJS-Daten sind nicht öffentlich');
    const p = t.db.data.products.find(x => x.slug === 'ayvo-display');
    const r = await t.call('POST', '/api/orders', { idempotencyKey: 'ej-1', acceptTerms: true, shippingMethod: 'standard', customer: { firstName: 'A', lastName: 'B', email: 'a@b.de' }, billing: { street: 'S 1', zip: '12345', city: 'X' }, items: [{ productId: p.id, selection: Pricing.defaultSelection(p), qty: 1 }] });
    const view = async () => (await t.call('GET', `/api/orders/${r.data.number}?t=${r.data.viewToken}`)).data.confirm;
    assert.deepStrictEqual((await view()).emailjs, { serviceId: 'service_a', templateId: 'template_b', publicKey: 'pk-c' });   // nur zur eigenen Bestellung
    assert.strictEqual((await t.call('POST', `/api/orders/${r.data.number}/mail`, { t: 'falsch', state: 'gesendet' })).status, 404);
    assert.strictEqual((await t.call('POST', `/api/orders/${r.data.number}/mail`, { t: r.data.viewToken, state: 'gesendet' })).status, 200);
    assert.strictEqual(t.db.data.orders[0].mail, 'gesendet');
    await t.call('POST', `/api/orders/${r.data.number}/mail`, { t: r.data.viewToken, state: 'fehler' });
    assert.strictEqual(t.db.data.orders[0].mail, 'gesendet'); // nur einmal setzbar
    assert.strictEqual(await view(), null);   // schon verschickt -> keine Daten mehr
  } finally { t.close(); }
});

/* =====================================================================
   Version 6
   ===================================================================== */
const baseOrder = (t, extra = {}) => {
  const p = t.db.data.products.find(x => x.slug === 'ayvo-display');
  return { idempotencyKey: 'v6-' + Math.random(), acceptTerms: true, shippingMethod: 'standard',
    customer: { firstName: 'Mia', lastName: 'Test', email: 'mia@example.com' }, billing: { street: 'Weg 1', zip: '12345', city: 'Ort' },
    items: [{ productId: p.id, selection: Pricing.defaultSelection(p), qty: 1 }], ...extra };
};

test('V6: Bestell-Schalter – solange aus, kann niemand bestellen', async () => {
  const t = setup({ closed: true });
  try {
    const r = await t.call('POST', '/api/orders', baseOrder(t));
    assert.strictEqual(r.status, 403);
    assert.strictEqual((await t.call('GET', '/api/shop/start')).data.ordersOpen, false);
    await loggedIn(t);
    const shop = (await t.call('GET', '/api/team/shop')).data;
    assert.strictEqual((await t.call('PUT', '/api/team/shop', { ...shop, ordersOpen: true })).status, 200);
    t.clearAuth();
    assert.strictEqual((await t.call('POST', '/api/orders', baseOrder(t))).status, 201);
    // nur Versand – keine Abholung
    assert.ok(!(await t.call('GET', '/api/shop/start')).data.shippingMethods.some(m => /abhol/i.test(m.label)));
  } finally { t.close(); }
});

test('V6: Rabattcodes – Prozent/Betrag, Ablauf, Mindestwert, Nutzung gesamt und pro Kunde, aktiv', async () => {
  const t = setup();
  try {
    await loggedIn(t);
    const mk = b => t.call('POST', '/api/team/discounts', { active: true, ...b });
    assert.strictEqual((await mk({ code: 'x', type: 'percent', value: 10 })).status, 400);       // zu kurz
    assert.strictEqual((await mk({ code: 'ZEHN', type: 'percent', value: 10, maxUses: 2, maxPerCustomer: 1 })).status, 201);
    assert.strictEqual((await mk({ code: 'ZEHN', type: 'amount', value: 5 })).status, 400);      // doppelt
    await mk({ code: 'ALT', type: 'amount', value: 20, expiresAt: '2020-01-01' });
    await mk({ code: 'GROSS', type: 'amount', value: 50, minOrder: 1000 });
    await mk({ code: 'AUS', type: 'amount', value: 50, active: false });
    t.clearAuth();
    const chk = code => t.call('POST', '/api/offers/check', { items: baseOrder(t).items, code, shippingMethod: 'standard', email: 'mia@example.com' });
    assert.strictEqual((await chk('zehn')).data.total, 359.1);           // 399 − 10 %, ab 99 € versandfrei
    assert.match((await chk('ALT')).data.codeError, /abgelaufen/);
    assert.match((await chk('GROSS')).data.codeError, /ab einem Bestellwert/);
    assert.match((await chk('AUS')).data.codeError, /nicht aktiv/);
    assert.match((await chk('GIBTSNICHT')).data.codeError, /gibt es nicht/);
    // Server rechnet beim Bestellen selbst nach
    const r1 = await t.call('POST', '/api/orders', baseOrder(t, { discountCode: 'ZEHN', expectedTotal: 359.1 }));
    assert.strictEqual(r1.status, 201);
    assert.strictEqual(t.db.data.orders[0].discount.code, 'ZEHN');
    // derselbe Kunde nochmal -> pro Kunde 1
    assert.strictEqual((await t.call('POST', '/api/orders', baseOrder(t, { discountCode: 'ZEHN' }))).status, 400);
    // anderer Kunde -> ok (2. Nutzung), dritter -> gesamt aufgebraucht
    assert.strictEqual((await t.call('POST', '/api/orders', baseOrder(t, { discountCode: 'ZEHN', customer: { firstName: 'A', lastName: 'B', email: 'b@example.com' } }))).status, 201);
    assert.strictEqual((await t.call('POST', '/api/orders', baseOrder(t, { discountCode: 'ZEHN', customer: { firstName: 'A', lastName: 'C', email: 'c@example.com' } }))).status, 400);
  } finally { t.close(); }
});

test('V6: Gutscheinkarte kaufen, nach Zahlung aktiv, an der Kasse einlösen', async () => {
  const t = setup();
  try {
    const gp = t.db.data.products.find(x => x.giftCard);
    const sel = Pricing.defaultSelection(gp);   // 50 €
    const buy = await t.call('POST', '/api/orders', baseOrder(t, { items: [{ productId: gp.id, selection: sel, qty: 1 }] }));
    assert.strictEqual(buy.status, 201);
    const card = t.db.data.giftcards[0];
    assert.strictEqual(card.value, 50); assert.strictEqual(card.active, false);
    // Noch nicht bezahlt -> Code wird nicht angezeigt
    let view = (await t.call('GET', `/api/orders/${buy.data.number}?t=${buy.data.viewToken}`)).data;
    assert.strictEqual(view.giftcards[0].code, null);
    await loggedIn(t);
    await t.call('PUT', `/api/team/orders/${t.db.data.orders[0].id}`, { paymentStatus: 'bezahlt' });
    assert.strictEqual(t.db.data.giftcards[0].active, true);
    view = (await t.call('GET', `/api/orders/${buy.data.number}?t=${buy.data.viewToken}`)).data;
    assert.strictEqual(view.giftcards[0].code, card.code);
    t.clearAuth();
    const r = await t.call('POST', '/api/orders', baseOrder(t, { giftCode: card.code, expectedTotal: 349 }));
    assert.strictEqual(r.status, 201);
    assert.strictEqual(t.db.data.giftcards[0].balance, 0);
    assert.strictEqual((await t.call('POST', '/api/orders', baseOrder(t, { giftCode: card.code }))).status, 400); // leer
  } finally { t.close(); }
});

test('V6: Sets geben Rabatt, Vorbestell-Bonus nur für die ersten N', async () => {
  const t = setup();
  try {
    await loggedIn(t);
    const d = t.db.data.products.find(x => x.slug === 'ayvo-display'), w = t.db.data.products.find(x => x.slug === 'ayvo-wandhalterung');
    assert.strictEqual((await t.call('POST', '/api/team/bundles', { name: 'Wand-Set', productIds: [d.id, w.id], percent: 10, active: true })).status, 201);
    const shop = (await t.call('GET', '/api/team/shop')).data;
    await t.call('PUT', '/api/team/shop', { ...shop, ordersOpen: true, preorderBonus: { enabled: true, percent: 5, limit: 1, label: 'Bonus' } });
    t.clearAuth();
    const items = [{ productId: d.id, selection: Pricing.defaultSelection(d), qty: 1 }, { productId: w.id, selection: Pricing.defaultSelection(w), qty: 1 }];
    const q = (await t.call('POST', '/api/offers/check', { items, shippingMethod: 'standard' })).data;
    assert.strictEqual(q.reductions[0].kind, 'set'); assert.strictEqual(q.reductions[0].amount, 43.8);   // 10 % von 438
    assert.strictEqual(q.reductions[1].kind, 'vorbestellung');
    assert.strictEqual((await t.call('POST', '/api/orders', baseOrder(t, { items }))).status, 201);
    const q2 = (await t.call('POST', '/api/offers/check', { items, shippingMethod: 'standard' })).data;
    assert.ok(!q2.reductions.some(r => r.kind === 'vorbestellung'), 'Bonus aufgebraucht');
  } finally { t.close(); }
});

test('V6: Mollie – Zahlung mit Server-Summe, Status nur von Mollie, Key nie im Browser', async () => {
  const calls = [];
  const fakeMollie = {
    create: async o => { calls.push(o); return { id: 'tr_test123', status: 'open', mode: 'test', checkoutUrl: 'https://www.mollie.com/checkout/test' }; },
    get: async id => ({ id, status: 'paid', mode: 'test', metadata: { order: calls[0].metadata.order } }),
  };
  const t = setup({ mollie: fakeMollie });
  try {
    await loggedIn(t);
    const cfg = (await t.call('GET', '/api/team/payment')).data.config;
    assert.strictEqual((await t.call('PUT', '/api/team/payment', { ...cfg, mollie: { enabled: true, mode: 'api' }, secrets: { mollie: { apiKey: 'falsch' } } })).status, 400);
    assert.strictEqual((await t.call('PUT', '/api/team/payment', { ...cfg, mollie: { enabled: true, mode: 'api' } })).status, 200);
    t.clearAuth();
    assert.ok((await t.call('GET', '/api/shop/start')).data.paymentMethods.some(m => m.id === 'mollie'));
    const r = await t.call('POST', '/api/orders', baseOrder(t, { paymentMethod: 'mollie', items: [{ ...baseOrder(t).items[0], price: 1 }] }));
    assert.strictEqual(r.status, 201);
    assert.strictEqual(r.data.checkoutUrl, 'https://www.mollie.com/checkout/test');
    assert.strictEqual(calls[0].amount, 399);       // Summe vom Server, nicht vom Browser
    assert.strictEqual(t.db.data.orders[0].paymentStatus, 'offen');
    // Rückkehr: Shop fragt Mollie selbst -> bezahlt
    const v = (await t.call('GET', `/api/orders/${r.data.number}?t=${r.data.viewToken}`)).data;
    assert.strictEqual(v.paymentStatus, 'bezahlt');
    // Browser darf den Status im Server-Shop NICHT selbst setzen
    assert.strictEqual((await t.call('POST', `/api/orders/${r.data.number}/mollie`, { t: r.data.viewToken, status: 'paid' })).status, 403);
  } finally { t.close(); }
});

test('V6: Kundenkonto, Status-Seite, Bewertung nur nach Versand, Retoure, Garantie, Rollen', async () => {
  const t = setup();
  try {
    assert.strictEqual((await t.call('POST', '/api/account/register', { email: 'k@example.com', name: 'Kim', password: 'kurz' })).status, 400);
    assert.strictEqual((await t.call('POST', '/api/account/register', { email: 'k@example.com', name: 'Kim', password: 'langes-passwort' })).status, 201);
    const r = await t.call('POST', '/api/orders', baseOrder(t, { customer: { firstName: 'Kim', lastName: 'K', email: 'k@example.com' } }));
    let acc = (await t.call('GET', '/api/account')).data;
    assert.strictEqual(acc.orders.length, 1);
    assert.strictEqual((await t.call('PUT', '/api/account/addresses', { addresses: [{ label: 'Zuhause', street: 'A 1', zip: '1', city: 'B' }, { label: 'Büro', street: 'C 2', zip: '2', city: 'D' }] })).data.addresses.length, 2);
    // Bestellung finden mit Nummer + E-Mail
    assert.strictEqual((await t.call('POST', '/api/orders/lookup', { number: r.data.number, email: 'falsch@example.com' })).status, 404);
    assert.strictEqual((await t.call('POST', '/api/orders/lookup', { number: r.data.number, email: 'K@example.com' })).data.t, r.data.viewToken);
    const pid = t.db.data.orders[0].items[0].productId;
    const rev = { number: r.data.number, t: r.data.viewToken, productId: pid, rating: 5, text: 'Super' };
    assert.strictEqual((await t.call('POST', '/api/reviews', rev)).status, 400);   // noch nicht versendet
    t.db.data.orders[0].status = 'versendet';
    assert.strictEqual((await t.call('POST', '/api/reviews', rev)).status, 201);
    assert.strictEqual((await t.call('GET', '/api/reviews?product=' + pid)).data.length, 0);   // erst nach Freigabe
    assert.strictEqual((await t.call('POST', `/api/orders/${r.data.number}/return`, { t: r.data.viewToken, items: [{ index: 0, qty: 1 }], reason: 'Gefällt nicht' })).status, 201);
    t.db.data.serials = ['AY-1234'];
    assert.strictEqual((await t.call('POST', '/api/warranty', { serial: 'AY-1234', name: 'Kim', email: 'k@example.com' })).status, 201);
    assert.strictEqual((await t.call('POST', '/api/warranty', { serial: 'AY-1234', name: 'Kim', email: 'k@example.com' })).status, 400);
    await t.call('POST', '/api/account/logout', {});
    await loggedIn(t);
    const rv = t.db.data.reviews[0];
    await t.call('PUT', '/api/team/reviews/' + rv.id, { status: 'ok' });
    assert.strictEqual((await t.call('GET', '/api/reviews?product=' + pid)).data.length, 1);
    // Rollen: Kundenservice darf keine Produkte ändern
    assert.strictEqual((await t.call('POST', '/api/team/users', { username: 'service', role: 'support', password: 'Service-Passwort-1' })).status, 201);
    t.clearAuth();
    const s = await t.call('POST', '/api/team/login', { username: 'service', password: 'Service-Passwort-1' }); t.setCsrf(s.data.csrf);
    await t.call('POST', '/api/team/password', { current: 'Service-Passwort-1', next: 'Service-Passwort-2', confirm: 'Service-Passwort-2' });
    assert.strictEqual((await t.call('GET', '/api/team/orders')).status, 200);
    assert.strictEqual((await t.call('POST', '/api/team/products', { name: 'X', price: 1 })).status, 403);
    assert.strictEqual((await t.call('PUT', '/api/team/shop', { ordersOpen: false })).status, 403);
  } finally { t.close(); }
});

test('V6: Statistik ohne Cookies, Shopping-Feed, Sitemap', async () => {
  const t = setup();
  try {
    await t.call('POST', '/api/hit', { path: '/produkt/ayvo-display' });
    assert.strictEqual(Object.values(t.db.data.stats.days)[0].views, 1);
    const base = `http://127.0.0.1:${t.server.address().port}`;
    const feed = await (await fetch(base + '/feed.xml')).text();
    assert.match(feed, /<g:price>399.00 EUR<\/g:price>/);
    assert.ok(!feed.includes('Gutscheinkarte'));
    assert.match(await (await fetch(base + '/sitemap.xml')).text(), /produkt\/ayvo-display/);
  } finally { t.close(); }
});

/* ---------------- Version 6.1 ---------------- */
async function teamIn(t) {
  const ok = await t.call('POST', '/api/team/login', { password: 'AYVO123' }); t.setCsrf(ok.data.csrf);
  await t.call('POST', '/api/team/password', { current: 'AYVO123', next: 'Neues-Passwort-2026', confirm: 'Neues-Passwort-2026' });
}
test('V6.1: Events, Wartungsmodus, Firmendaten in Rechtstexten', async () => {
  const t = setup();
  try {
    await teamIn(t);
    const start = new Date(Date.now() + 86400e3).toISOString(), end = new Date(Date.now() + 8 * 86400e3).toISOString();
    assert.strictEqual((await t.call('POST', '/api/team/events', { kind: 'blackweek', title: 'Black Week', startsAt: end, endsAt: start })).status, 400);
    const ev = await t.call('POST', '/api/team/events', { kind: 'blackweek', title: 'Black Week', text: '−20 % auf alles', startsAt: start, endsAt: end, code: 'black20', link: '/store' });
    assert.strictEqual(ev.status, 201);
    let s = (await t.call('GET', '/api/shop/start')).data;
    assert.strictEqual(s.events.length, 1); assert.strictEqual(s.events[0].running, false); assert.strictEqual(s.events[0].code, 'BLACK20');
    // Abgelaufene Events verschwinden
    t.db.data.events[0].endsAt = new Date(Date.now() - 1000).toISOString();
    assert.strictEqual((await t.call('GET', '/api/shop/start')).data.events.length, 0);
    // Firmendaten + Wartungsmodus
    await t.call('POST', '/api/team/legal-template', { key: 'impressum', force: true });
    const shop = (await t.call('GET', '/api/team/shop')).data;
    const put = await t.call('PUT', '/api/team/shop', { ...shop, ordersOpen: true, maintenance: { enabled: true, text: 'Bald zurück', until: '20:00', label: 'Update' }, company: { firma: 'Muster GmbH', strasse: 'Weg 1', ort: '12345 Stadt', email: 'info@example.com' } });
    assert.strictEqual(put.status, 200);
    s = (await t.call('GET', '/api/shop/start')).data;
    assert.ok(s.maintenance.enabled); assert.strictEqual(s.maintenance.until, '20:00'); assert.strictEqual(s.maintenance.label, 'Update');
    assert.strictEqual(s.teamView, true);   // 8.8: Team sieht den Shop trotz Wartung
    const anon = await (await fetch(`http://127.0.0.1:${t.server.address().port}/api/shop/start`)).json(); assert.ok(anon.maintenance && !anon.teamView);
    assert.strictEqual((await t.call('PUT', '/api/team/shop', { ...shop, maintenance: { enabled: true, until: '25:99' } })).status, 400);
    const imp = (await t.call('GET', '/api/shop/impressum')).data.text;
    assert.match(imp, /Muster GmbH/); assert.doesNotMatch(imp, /Handelsregister/); assert.match(imp, /Bitte eintragen: Telefonnummer/);
    const p = t.db.data.products.find(x => x.slug === 'ayvo-wandhalterung');
    const o = await t.call('POST', '/api/orders', { items: [{ productId: p.id, qty: 1, selection: Pricing.defaultSelection(p) }], customer: { firstName: 'A', lastName: 'B', email: 'a@example.com' }, billing: { street: 'S 1', zip: '12345', city: 'X', country: 'DE' }, shippingMethod: t.db.data.settings.shippingMethods[0].id, paymentMethod: 'anfrage', acceptTerms: true });
    assert.strictEqual(o.status, 503);
  } finally { t.close(); }
});
test('V6.1: Sicherung, Daten zurücksetzen, Sicherung einspielen', async () => {
  const t = setup();
  try {
    await teamIn(t);
    t.db.data.orders.push({ id: 'o1', number: 'AY-2026-00001', total: 99, items: [], history: [] }); t.db.data.counters.order = 1;
    t.db.data.messages.push({ id: 'm1' });
    const bk = await t.call('GET', '/api/team/backup');
    assert.strictEqual(bk.status, 200); assert.strictEqual(bk.data.orders.length, 1); assert.ok(!bk.data.paymentSecrets); assert.ok(!bk.data.sessions);
    assert.strictEqual((await t.call('POST', '/api/team/reset', { what: ['orders'], confirm: 'nein' })).status, 400);
    const r = await t.call('POST', '/api/team/reset', { what: ['orders', 'messages'], confirm: 'löschen', resetNumbers: true });
    assert.strictEqual(r.status, 200); assert.strictEqual(r.data.deleted.orders, 1);
    assert.strictEqual(t.db.data.orders.length, 0); assert.strictEqual(t.db.data.messages.length, 0); assert.strictEqual(t.db.data.counters.order, 0);
    assert.strictEqual((await t.call('POST', '/api/team/restore', { data: { foo: 1 } })).status, 400);
    assert.strictEqual((await t.call('POST', '/api/team/restore', { data: bk.data })).status, 200);
    assert.strictEqual(t.db.data.orders.length, 1);
    assert.strictEqual((await t.call('GET', '/api/team/products')).status, 200); // noch eingeloggt
  } finally { t.close(); }
});
