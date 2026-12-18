'use strict';
/* Tests für die automatischen Status-E-Mails (Version 8.5).
   EmailJS wird hier nicht wirklich angerufen: fetch wird nur für api.emailjs.com abgefangen. */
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
const Extras = require('../src/extras');
const Notify = require('../src/notify');

const realFetch = global.fetch;
let sent = []; let emailjsAnswer = { status: 200, body: 'OK' };
global.fetch = async (url, o) => {
  if (String(url).startsWith('https://api.emailjs.com/')) {
    sent.push(JSON.parse(o.body));
    return new Response(emailjsAnswer.body, { status: emailjsAnswer.status });
  }
  return realFetch(url, o);
};
const wait = () => new Promise(r => setTimeout(r, 60));

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ayvo-mail-'));
  const db = createDb(dir);
  auth.ensureInitialUser(db, 'AYVO123', () => {});
  const app = createApp({ db, log: () => {}, baseUrl: 'https://shop.example.com' });
  db.data.settings.shop.ordersOpen = true;
  db.data.settings.emailjs = { serviceId: 'service_x', templateId: 'template_best', publicKey: 'pub_x' };
  const server = http.createServer(app.handle).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = ''; let csrf = '';
  async function call(method, url, body) {
    const r = await realFetch(base + url, { method, headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...(csrf ? { 'X-AYVO-CSRF': csrf } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    return { status: r.status, data: await r.json().catch(() => null) };
  }
  async function login() {
    const ok = await call('POST', '/api/team/login', { password: 'AYVO123' }); csrf = ok.data.csrf;
    await call('POST', '/api/team/password', { current: 'AYVO123', next: 'Neues-Passwort-2026', confirm: 'Neues-Passwort-2026' });
  }
  return { db, call, login, close: () => { server.closeAllConnections(); server.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}
function orderBody(db) {
  const p = db.data.products.find(x => x.slug === 'ayvo-display');
  return { idempotencyKey: 'mail-' + Math.random(), acceptTerms: true, shippingMethod: 'standard', expectedTotal: 399,
    customer: { firstName: 'Mia', lastName: 'Muster', email: 'mia@example.com' }, billing: { street: 'Weg 1', zip: '12345', city: 'Stadt' },
    items: [{ productId: p.id, selection: Pricing.defaultSelection(p), qty: 1 }] };
}
const subj = () => sent.map(m => m.template_params.subject);

test('Ohne Einrichtung wird nichts verschickt und nichts geht kaputt', async () => {
  const t = setup(); sent = [];
  try {
    const r = await t.call('POST', '/api/orders', orderBody(t.db));
    assert.strictEqual(r.status, 201); await wait();
    assert.strictEqual(sent.length, 0);
  } finally { t.close(); }
});

test('Status-Mails: Team, versendet mit Sendungsnummer, bezahlt, Retoure, Kontakt – jede nur einmal', async () => {
  const t = setup(); sent = [];
  try {
    await t.login();
    const st = await t.call('PUT', '/api/team/automails', { statusTemplateId: 'template_status', teamEmail: 'team@example.com', privateKey: 'priv_KEY-123', on: Object.fromEntries(Object.keys(Notify.KINDS).map(k => [k, true])) });
    assert.strictEqual(st.status, 200); assert.ok(st.data.active); assert.strictEqual(st.data.via, 'emailjs');
    assert.ok(!JSON.stringify(st.data).includes('priv_KEY-123'), 'Private Key darf nicht zurückkommen');
    assert.ok(!JSON.stringify(Extras.exportData(t.db.data)).includes('priv_KEY-123'), 'Private Key darf nicht veröffentlicht werden');

    const r = await t.call('POST', '/api/orders', orderBody(t.db)); await wait();
    const nr = r.data.number; const o = t.db.data.orders[0];
    assert.strictEqual(sent.length, 1); assert.match(subj()[0], new RegExp(`^Neue Anfrage ${nr} – 399,00\\s€$`));
    assert.strictEqual(sent[0].template_params.to_email, 'team@example.com');
    assert.strictEqual(sent[0].template_params.reply_to, 'mia@example.com');
    assert.strictEqual(sent[0].accessToken, 'priv_KEY-123');
    assert.strictEqual(sent[0].template_id, 'template_status');

    sent = [];
    await t.call('POST', `/api/team/orders/${o.id}/tracking`, { carrier: 'DHL', number: '00340434161234567890' });
    await t.call('PUT', `/api/team/orders/${o.id}`, { status: 'versendet', paymentStatus: 'bezahlt' }); await wait();
    assert.deepStrictEqual(subj().sort(), [`Deine Bestellung ${nr} ist unterwegs`, `Zahlung erhalten – Bestellung ${nr}`].sort());
    const ship = sent.find(m => /unterwegs/.test(m.template_params.subject)).template_params;
    assert.strictEqual(ship.to_email, 'mia@example.com');
    assert.match(ship.html, /dhl\.de.*piececode=00340434161234567890/);
    assert.match(ship.text, /00340434161234567890/);
    assert.ok(t.db.data.orders[0].history.some(h => /E-Mail „Bestellung ist versendet“ gesendet/.test(h.change)));

    // Hin und her stellen schickt nicht noch einmal
    sent = [];
    await t.call('PUT', `/api/team/orders/${o.id}`, { status: 'in_bearbeitung' });
    await t.call('PUT', `/api/team/orders/${o.id}`, { status: 'versendet' }); await wait();
    assert.strictEqual(sent.length, 0);

    // Retoure: Bestätigung an Kunden + Nachricht ans Team, danach Status-Mail
    const ret = await t.call('POST', `/api/orders/${nr}/return`, { t: o.viewToken, items: [{ index: 0, qty: 1 }], reason: 'Gefällt mir nicht', text: 'Zu groß<b>' }); await wait();
    assert.strictEqual(ret.status, 201);
    assert.deepStrictEqual(subj().sort(), [`Neue Retoure – Bestellung ${nr}`, `Retoure angemeldet – Bestellung ${nr}`].sort());
    assert.ok(!sent.some(m => m.template_params.html.includes('<b>Zu groß')), 'Kundentext wird maskiert');
    sent = [];
    const rid = t.db.data.returns[0].id;
    await t.call('PUT', `/api/team/returns/${rid}`, { status: 'genehmigt', teamNote: 'Bitte gut verpacken.' }); await wait();
    assert.deepStrictEqual(subj(), [`Deine Retoure ist genehmigt – Bestellung ${nr}`]);
    assert.match(sent[0].template_params.html, /Bitte gut verpacken/);

    // Kontaktformular -> Team, Antwort geht an den Absender
    sent = [];
    await t.call('POST', '/api/contact', { name: 'Leo', email: 'leo@example.com', message: 'Hallo!' }); await wait();
    assert.deepStrictEqual(subj(), ['Neue Nachricht von Leo']);
    assert.strictEqual(sent[0].template_params.reply_to, 'leo@example.com');

    // Ausgeschaltete Mail-Art geht nicht raus
    sent = [];
    await t.call('PUT', '/api/team/automails', { statusTemplateId: 'template_status', teamEmail: 'team@example.com', on: { team_nachricht: false } });
    await t.call('POST', '/api/contact', { name: 'Leo', email: 'leo@example.com', message: 'Nochmal' }); await wait();
    assert.strictEqual(sent.length, 0);
    assert.ok(t.db.data.mailSecrets.emailjsPrivateKey, 'Key bleibt beim Speichern ohne neuen Key erhalten');
  } finally { t.close(); }
});

test('Zahlung abgebrochen (Mollie) -> Mail mit Bezahl-Link; Test-Mail meldet EmailJS-Sperre verständlich', async () => {
  const t = setup(); sent = [];
  try {
    await t.login();
    await t.call('PUT', '/api/team/automails', { statusTemplateId: 'template_status', privateKey: 'priv_x', on: { zahlung_fehlgeschlagen: true } });
    const r = await t.call('POST', '/api/orders', orderBody(t.db));
    const o = t.db.data.orders[0];
    // Mollie-Status direkt setzen wie nach dem Webhook
    const ex = Extras.createExtras({ db: t.db, baseUrl: 'https://shop.example.com', log: () => {}, notifier: Notify.createNotifier({ db: t.db, baseUrl: 'https://shop.example.com', log: () => {} }) });
    t.db.tx(d => { d.orders[0].mollie = { id: 'tr_abc', status: 'open' }; });
    ex.applyMollieStatus(o.id, 'canceled', 'Mollie'); await wait();
    ex.applyMollieStatus(o.id, 'canceled', 'Mollie'); await wait();
    assert.strictEqual(sent.length, 1);
    assert.match(sent[0].template_params.subject, /Zahlung hat nicht geklappt/);
    assert.match(sent[0].template_params.html, new RegExp(`https://shop.example.com/bestellung/${r.data.number}\\?t=`));

    emailjsAnswer = { status: 403, body: 'API calls are disabled for non-browser applications' };
    const bad = await t.call('POST', '/api/team/automails/test', { kind: 'versendet', to: 'me@example.com' });
    assert.strictEqual(bad.status, 400);
    assert.match(bad.data.error, /non-browser applications/);
  } finally { emailjsAnswer = { status: 200, body: 'OK' }; t.close(); }
});
