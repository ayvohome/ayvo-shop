'use strict';
/* Sicherheits-Tests (Version 8.10): Jeder Test spielt einen echten Angriff nach, der bis 8.9 geklappt hat
   oder klappen könnte. Wird einer rot, ist eine Lücke wieder offen. */
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const net = require('net');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { createDb } = require('../src/db');
const { createApp } = require('../src/app');
const auth = require('../src/auth');
const Pricing = require('../src/pricing');

function setup(opts = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ayvo-sec-'));
  const db = createDb(dir);
  auth.ensureInitialUser(db, 'AYVO123', () => {});
  db.data.users[0].mustChangePassword = false;
  const app = createApp({ db, log: () => {}, ...opts });
  db.data.settings.shop.ordersOpen = true;
  const server = http.createServer(app.handle).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  async function call(method, url, body, headers = {}) {
    const r = await fetch(base + url, { method, headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: body !== undefined ? JSON.stringify(body) : undefined });
    return { status: r.status, headers: r.headers, data: await r.json().catch(() => null) };
  }
  const team = (user = db.data.users[0]) => { const s = auth.createSession(db, user.id); return { Cookie: 'ayvo_team=' + s.token, 'X-AYVO-CSRF': s.csrf }; };
  return { db, dir, port: server.address().port, call, team, close: () => { server.closeAllConnections(); server.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}
const order = (t, extra = {}) => {
  const p = t.db.data.products.find(x => x.slug === 'ayvo-display');
  return { idempotencyKey: 'sec-' + Math.random(), acceptTerms: true, shippingMethod: t.db.data.settings.shippingMethods[0].id, customer: { firstName: 'Mia', lastName: 'T', email: 'mia@example.com' },
    billing: { street: 'Weg 1', zip: '12345', city: 'Ort' }, items: [{ productId: p.id, selection: Pricing.defaultSelection(p), qty: 1 }], ...extra };
};
const bank = t => { t.db.data.payment.vorkasse = { enabled: true, accountHolder: 'AYVO Test', iban: 'DE89370400440532013000', bic: '', bankName: 'Testbank', days: 7 }; };

test('/api/settings ist weg, die Shop-Daten verraten nichts Internes', async () => {
  const t = setup();
  try {
    const S = t.db.data.settings; bank(t);
    S.emailjs = { serviceId: 'service_geheim', templateId: 'template_geheim', publicKey: 'pk_geheim' };
    S.community = { discordUrl: 'https://discord.gg/abc', discordServerId: '123456789012345678', reviews: [] };
    S.contact = { email: 'kontakt@example.com', phone: '0123', address: 'Geheimweg 5' };
    assert.strictEqual((await t.call('GET', '/api/settings')).status, 404);
    assert.strictEqual((await t.call('GET', '/api/settings', undefined, t.team())).status, 404);
    const start = await t.call('GET', '/api/shop/start'); assert.strictEqual(start.status, 200);
    const raw = JSON.stringify(start.data);
    for (const x of ['service_geheim', 'template_geheim', 'pk_geheim', '123456789012345678', 'kontakt@example.com', 'Geheimweg', 'DE89', 'AYVO Test', 'api.ayvo-home.eu', S.shop.mailTexts.versand, S.shop.mailTexts.bestellung]) assert.ok(!raw.includes(x), 'steht öffentlich drin: ' + x);
    // Neue Felder fallen hier auf: erst überlegen, ob es wirklich jeder sehen darf
    assert.deepStrictEqual(Object.keys(start.data).sort(), ['announce', 'bundles', 'closedText', 'community', 'compat', 'cookieBanner', 'delivery', 'demoNotice', 'events', 'home', 'launch', 'maintenance', 'ordersOpen', 'paymentMethods', 'preorderBonus', 'previewBanner', 'privacyFaq', 'reviewStats', 'seo', 'shippingMethods', 'vatRate']);
    // Direkt im Browser öffnen geht nicht
    const open = dest => new Promise(ok => http.get({ host: '127.0.0.1', port: t.port, path: '/api/shop/start', headers: { 'Sec-Fetch-Dest': dest } }, r => { r.resume(); ok(r.statusCode); }));
    assert.strictEqual(await open('document'), 404); assert.strictEqual(await open('empty'), 200);
    // Bankdaten gibt es weiter für die eigene Bestellung
    const o = await t.call('POST', '/api/orders', order(t, { paymentMethod: 'vorkasse' }));
    assert.match((await t.call('GET', `/api/orders/${o.data.number}?t=${o.data.viewToken}`)).data.bank.iban, /^DE89/);
  } finally { t.close(); }
});

test('Kunde kann sich nicht selbst auf „bezahlt“ setzen', async () => {
  const t = setup();
  try {
    bank(t);
    const o = await t.call('POST', '/api/orders', order(t, { paymentMethod: 'vorkasse' }));
    const r = await t.call('POST', `/api/orders/${o.data.number}/mollie`, { t: o.data.viewToken, id: 'tr_fake', status: 'paid' });
    assert.strictEqual(r.status, 403); assert.strictEqual(t.db.data.orders[0].paymentStatus, 'offen');
  } finally { t.close(); }
});

test('Mollie: zu kleiner Betrag zählt nicht als bezahlt', async () => {
  let value = '1.00', num;
  const t = setup({ mollie: { create: async o => { num = o.metadata.order; return { id: 'tr_a', status: 'open', checkoutUrl: 'https://www.mollie.com/x' }; }, get: async id => ({ id, status: 'paid', amount: { currency: 'EUR', value }, metadata: { order: num } }) } });
  try {
    t.db.data.payment.mollie = { enabled: true, mode: 'api', link: '', methods: '' };
    const o = await t.call('POST', '/api/orders', order(t, { paymentMethod: 'mollie' }));
    const see = async () => (await t.call('GET', `/api/orders/${o.data.number}?t=${o.data.viewToken}`)).data.paymentStatus;
    assert.strictEqual(await see(), 'offen');
    value = t.db.data.orders[0].total.toFixed(2);
    assert.strictEqual(await see(), 'bezahlt');
  } finally { t.close(); }
});

test('Mollie-Schlüssel, der erst später im Team-Panel eingetragen wird, gilt sofort', async () => {
  const t = setup(); const real = global.fetch;
  try {
    t.db.data.payment.mollie = { enabled: true, mode: 'api', link: '', methods: '' };
    t.db.data.paymentSecrets = { mollie: { apiKey: 'test_' + 'a'.repeat(24) } };
    global.fetch = async (u, o) => String(u).startsWith('https://api.mollie.com/') ? new Response(JSON.stringify({ id: 'tr_b', status: 'open', _links: { checkout: { href: 'https://www.mollie.com/ok' } } }), { status: 201 }) : real(u, o);
    assert.strictEqual((await t.call('POST', '/api/orders', order(t, { paymentMethod: 'mollie' }))).data.checkoutUrl, 'https://www.mollie.com/ok');
  } finally { global.fetch = real; t.close(); }
});

test('Kaputte Anfragen beenden den Server nicht (echter Prozess)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ayvo-crash-')); const port = 20000 + Math.floor(Math.random() * 20000);
  const child = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT: String(port), DATA_DIR: dir, BASE_URL: 'https://shop.example.com' }, stdio: 'ignore' });
  let dead = false; child.on('exit', () => { dead = true; });
  const raw = line => new Promise(ok => { const c = net.connect(port, '127.0.0.1', () => c.write(`${line}\r\nHost: x\r\nCookie: ayvo_team=%E0%A4%A\r\nConnection: close\r\n\r\n`)); let s = ''; c.on('data', d => { s += d; }); c.on('close', () => ok(s)); c.on('error', () => ok(s)); });
  try {
    for (let i = 0; i < 100; i++) { try { await fetch(`http://127.0.0.1:${port}/api/health`); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
    assert.match(await raw('GET // HTTP/1.1'), /^HTTP\/1\.1 400/);
    assert.match(await raw('GET /api/account HTTP/1.1'), /^HTTP\/1\.1 200/);   // kaputtes Cookie
    await raw('GET /%00/..%2f..%2fetc/passwd HTTP/1.1');
    const h = await fetch(`http://127.0.0.1:${port}/`); assert.strictEqual(dead, false); assert.strictEqual(h.status, 200);
    assert.ok(h.headers.get('strict-transport-security')); assert.strictEqual(h.headers.get('cross-origin-opener-policy'), 'same-origin');
  } finally { child.kill(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('Login-Bremse gilt pro Besucher: ein Angreifer sperrt das Team nicht aus, Fälschen hilft nicht', async () => {
  const t = setup();
  try {
    const login = (password, xff) => t.call('POST', '/api/team/login', { password }, { 'X-Forwarded-For': xff });
    await Promise.all(Array.from({ length: 12 }, (_, i) => login('falsch', `9.9.9.${i}, 203.0.113.7`)));   // vorne gefälscht, hinten echt
    assert.strictEqual((await login('AYVO123', '203.0.113.7')).status, 429);
    assert.strictEqual((await login('AYVO123', '198.51.100.4')).status, 200);
  } finally { t.close(); }
  const req = (remote, xff) => ({ socket: { remoteAddress: remote }, headers: xff ? { 'x-forwarded-for': xff } : {} });
  assert.strictEqual(auth.clientIp(req('::ffff:172.18.0.1', '1.2.3.4, 10.0.0.2')), '1.2.3.4');
  assert.strictEqual(auth.clientIp(req('203.0.113.9', '1.2.3.4')), '203.0.113.9');   // ohne Proxy wird der Kopf ignoriert
  assert.strictEqual(auth.clientIp(req('10.0.0.1', '2001:db8:1:2::5')), auth.clientIp(req('10.0.0.1', '2001:db8:1:2:9:9:9:9')));
});

test('Fremde Websites können nichts auslösen, Gesamt-Bremse greift', async () => {
  const t = setup();
  try {
    const xf = { 'X-Forwarded-For': '203.0.113.50' };
    // fetch darf Sec-Fetch-Site nicht setzen -> direkt über http
    const post = site => new Promise(ok => { const r = http.request({ host: '127.0.0.1', port: t.port, path: '/api/account/logout', method: 'POST', headers: { 'Content-Type': 'application/json', 'Sec-Fetch-Site': site } }, x => { x.resume(); ok(x.statusCode); }); r.end('{}'); });
    assert.strictEqual(await post('cross-site'), 403); assert.strictEqual(await post('same-site'), 403); assert.strictEqual(await post('same-origin'), 200);
    let last; for (let i = 0; i < 602; i++) last = await t.call('GET', '/api/health', undefined, xf);
    assert.strictEqual(last.status, 429);
    assert.strictEqual((await t.call('GET', '/api/health', undefined, { 'X-Forwarded-For': '203.0.113.51' })).status, 200);
  } finally { t.close(); }
});

test('Sicherung enthält keine Logins und Schlüssel und kann keinen Zugang einschleusen', async () => {
  const t = setup();
  try {
    const h = t.team();
    t.db.data.startHashApplied = 'scrypt$x';
    t.db.data.mailSecrets = { emailjsPrivateKey: 'privat-123' };
    const bk = (await t.call('GET', '/api/team/backup', undefined, h)).data;
    assert.ok(!JSON.stringify(bk).includes('privat-123')); assert.ok(!bk.users); assert.ok(!JSON.stringify(bk).includes('scrypt$'));
    const bad = { ...bk, users: [{ id: 'boese', username: 'boese', role: 'owner', passwordHash: 'x' }], media: [{ id: 'm', file: '../../db.json' }] };
    assert.strictEqual((await t.call('POST', '/api/team/restore', { data: bad }, h)).status, 200);
    assert.deepStrictEqual(t.db.data.users.map(u => u.username), ['team']); assert.strictEqual(t.db.data.mailSecrets.emailjsPrivateKey, 'privat-123'); assert.strictEqual(t.db.data.media.length, 0);
    const ex = (await t.call('GET', '/api/team/export', undefined, h)).data; assert.deepStrictEqual(ex.users, []); assert.deepStrictEqual(ex.giftcards, []);
  } finally { t.close(); }
});

test('Einstellungen speichern löscht Shop-Status und Firmendaten nicht mehr', async () => {
  const t = setup();
  try {
    const h = t.team(); t.db.data.settings.shop.company.firma = 'Test GmbH';
    const cur = (await t.call('GET', '/api/team/settings', undefined, h)).data;
    assert.strictEqual((await t.call('PUT', '/api/team/settings', cur, h)).status, 200);
    assert.strictEqual(t.db.data.settings.shop.company.firma, 'Test GmbH');
    assert.strictEqual((await t.call('GET', '/api/shop/start')).data.ordersOpen, true);
    const evil = { ...cur, community: { ...(cur.community || {}), statsUrl: 'https://127.0.0.1/x' } };
    assert.strictEqual((await t.call('PUT', '/api/team/settings', evil, h)).status, 400);   // kein Zugriff ins interne Netz
  } finally { t.close(); }
});

test('Doppelte Bestell-Schlüssel geben fremde Bestellungen nicht heraus, kaputte Daten geben 400', async () => {
  const t = setup();
  try {
    await t.call('POST', '/api/orders', order(t, { idempotencyKey: 'gleich' }));
    const r = await t.call('POST', '/api/orders', order(t, { idempotencyKey: 'gleich', customer: { firstName: 'X', lastName: 'Y', email: 'dieb@example.com' } }));
    assert.strictEqual(r.status, 409); assert.ok(!r.data.viewToken);
    assert.strictEqual((await t.call('POST', '/api/cart/quote', { items: [null] })).status, 400);
    assert.strictEqual((await t.call('POST', '/api/cart/quote', null)).status, 400);
    // Mail-Adressen, die mehrere Empfänger einschleusen
    assert.strictEqual((await t.call('POST', '/api/contact', { name: 'A', email: 'a,b@example.com', message: 'x' })).status, 400);
    await t.call('POST', '/api/hit', { path: '/gibts/nicht' }); assert.deepStrictEqual(t.db.data.stats.days, {});
  } finally { t.close(); }
});

/* ---------- 8.11: Punkte aus dem Re-Scan ---------- */
test('Kontakt: Limit für jeden Versuch, Honeypot wird auf dem Server geprüft', async () => {
  const t = setup();
  try {
    const send = (x, ip) => t.call('POST', '/api/contact', { name: 'A', email: 'a@example.com', message: 'x', ...x }, { 'X-Forwarded-For': ip });
    const hp = await send({ website: 'http://spam' }, '203.0.113.1'); assert.strictEqual(hp.status, 400); assert.strictEqual(t.db.data.messages.length, 0);
    const r = []; for (let i = 0; i < 8; i++) r.push((await send({}, '203.0.113.2')).status);
    assert.deepStrictEqual(r, [200, 200, 200, 200, 200, 429, 429, 429]);
    const bots = []; for (let i = 0; i < 8; i++) bots.push((await send({ website: 'x' }, '203.0.113.3')).status);
    assert.deepStrictEqual(bots.slice(6), [429, 429]);
    assert.strictEqual((await send({}, '203.0.113.4')).status, 200);   // andere Besucher sind nicht betroffen
  } finally { t.close(); }
});

test('Kundenkonto: 6. schneller Fehlversuch gibt 429, andere Besucher und das Team kommen weiter rein', async () => {
  const t = setup();
  try {
    await t.call('POST', '/api/account/register', { email: 'k@example.com', name: 'K', password: 'langes-passwort' }, { 'X-Forwarded-For': '198.51.100.9' });
    const login = (password, ip) => t.call('POST', '/api/account/login', { email: 'k@example.com', password }, { 'X-Forwarded-For': ip });
    const r = (await Promise.all(Array.from({ length: 6 }, () => login('falsch', '203.0.113.7')))).map(x => x.status);
    assert.strictEqual(r.filter(x => x === 401).length, 5); assert.strictEqual(r.filter(x => x === 429).length, 1);
    assert.strictEqual((await login('langes-passwort', '198.51.100.9')).status, 200);
    assert.strictEqual((await t.call('POST', '/api/team/login', { password: 'AYVO123' }, { 'X-Forwarded-For': '203.0.113.7' })).status, 200);
  } finally { t.close(); }
});

test('Garantie: nur eingetragene Seriennummern, jede nur einmal', async () => {
  const t = setup();
  try {
    const reg = serial => t.call('POST', '/api/warranty', { serial, name: 'A', email: 'a@example.com' });
    assert.strictEqual((await reg('FAKE-1234-ABCD')).status, 400);   // Liste leer = geschlossen
    const h = t.team();
    assert.strictEqual((await t.call('PUT', '/api/team/warranty/serials', { serials: ['ay-0001-abcd', 'AY-0001-ABCD', 'AY-0002-ABCD'] }, h)).data.serials.length, 2);
    assert.strictEqual((await t.call('GET', '/api/team/warranty/serials')).status, 401);
    const fake = await reg('FAKE-1234-ABCD'); assert.strictEqual(fake.status, 400);
    assert.strictEqual((await reg('ay-0001-abcd')).status, 201);
    const again = await reg('AY-0001-ABCD'); assert.strictEqual(again.status, 400); assert.strictEqual(again.data.error, fake.data.error);
  } finally { t.close(); }
});

test('COEP + CORP sind gesetzt, eingebettete Produktvideos bleiben möglich', async () => {
  const t = setup();
  try {
    const get = async p => (await fetch(`http://127.0.0.1:${t.port}${p}`)).headers;
    let h = await get('/'); assert.strictEqual(h.get('cross-origin-embedder-policy'), 'credentialless'); assert.strictEqual(h.get('cross-origin-resource-policy'), 'same-origin');
    assert.strictEqual((await get('/api/shop/start')).get('cross-origin-resource-policy'), 'same-origin');
    assert.strictEqual((await get('/assets/logo.svg')).get('cross-origin-resource-policy'), 'same-site');
    t.db.data.products.find(p => p.status === 'published').video = 'https://youtu.be/abcdefg';
    assert.strictEqual((await get('/')).get('cross-origin-embedder-policy'), null);
  } finally { t.close(); }
});
