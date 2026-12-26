'use strict';
/* 8.12 Zentrales Panel: nur echte, frische Unterschriften für genau diese Website kommen durch. */
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { createDb } = require('../src/db');
const { createApp } = require('../src/app');

const A = require('../src/auth');

const paar = () => { const k = crypto.generateKeyPairSync('ed25519'); return { pub: k.publicKey.export({ format: 'jwk' }).x, priv: k.privateKey }; };
const kopf = (priv, m, pfad, body = '', { ziel = 'shop', zeit = Date.now() } = {}) => {
  const nonce = crypto.randomBytes(18).toString('base64url');
  const text = ['ayvo-panel-v1', ziel, m, pfad, zeit, nonce, 'david', crypto.createHash('sha256').update(body).digest('hex')].join('\n');
  return { 'Content-Type': 'application/json', 'x-ayvo-zeit': String(zeit), 'x-ayvo-nonce': nonce, 'x-ayvo-nutzer': 'david', 'x-ayvo-signatur': crypto.sign(null, Buffer.from(text), priv).toString('base64url') };
};
const ticket = (priv, ziel = 'shop', bis = Date.now() + 30e3) => { const t = Buffer.from(JSON.stringify({ ziel, nutzer: 'david', bis, nonce: crypto.randomBytes(18).toString('base64url') })).toString('base64url'); return t + '.' + crypto.sign(null, Buffer.from('ayvo-ticket-v1\n' + t), priv).toString('base64url'); };

test('Zentrales Panel', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ayvo-panel-'));
  const db = createDb(dir); const k = paar();
  A.ensureInitialUser(db, 'Start-Passwort-1', () => { });
  const app = createApp({ db, log: () => { }, panelKey: k.pub });
  const server = http.createServer((q, s) => app.handle(q, s)).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const ruf = (m, p, h, body) => fetch(base + p, { method: m, headers: h, body: body || undefined });
  try {
    const p = '/api/team/shop';
    const body = JSON.stringify({ ...db.data.settings.shop, maintenance: { enabled: true, text: '', until: '20:00', label: '' } });
    const h = kopf(k.priv, 'PUT', p, body);
    assert.equal((await ruf('PUT', p, h, body)).status, 200);
    assert.equal(db.data.settings.shop.maintenance.enabled, true, 'landet direkt in den Daten vom Shop');
    assert.match(JSON.stringify(db.data.audit), /zentrale:david/);
    assert.equal((await ruf('PUT', p, h, body)).status, 401, 'zweites Mal = abgelehnt');
    assert.equal((await ruf('PUT', p, kopf(k.priv, 'PUT', p, body), body.replace('20:00', '21:00'))).status, 401, 'Inhalt verändert');
    assert.equal((await ruf('GET', p, kopf(k.priv, 'GET', p, '', { ziel: 'website' }))).status, 401, 'für andere Website');
    assert.equal((await ruf('GET', p, kopf(k.priv, 'GET', p, '', { zeit: Date.now() - 61e3 }))).status, 401, 'zu alt');
    assert.equal((await ruf('GET', p, kopf(paar().priv, 'GET', p))).status, 401, 'fremder Schlüssel');
    for (const [m, x] of [['GET', '/api/team/backup'], ['POST', '/api/team/restore'], ['POST', '/api/team/reset'], ['GET', '/api/team/users'], ['POST', '/api/team/users'], ['GET', '/api/team/payment'], ['GET', '/api/team/automails']]) assert.equal((await ruf(m, x, kopf(k.priv, m, x, m === 'POST' ? '{}' : ''), m === 'POST' ? '{}' : '')).status, 403, x);
    const oeffnen = t => fetch(base + '/team/zentrale', { method: 'POST', body: new URLSearchParams({ ticket: t }) });
    const t = ticket(k.priv); const r = await oeffnen(t);
    assert.equal(r.status, 200);
    const cookie = r.headers.get('set-cookie').split(';')[0];
    assert.equal((await (await fetch(base + '/api/team/me', { headers: { cookie } })).json()).loggedIn, true);
    assert.equal((await oeffnen(t)).status, 403, 'Ticket gilt nur einmal');
    assert.equal((await oeffnen(ticket(k.priv, 'marketplace'))).status, 403);
    assert.equal((await oeffnen(ticket(k.priv, 'shop', Date.now() - 1))).status, 403);
    const ohne = createApp({ db, log: () => { } });
    const s2 = http.createServer((q, s) => ohne.handle(q, s)).listen(0);
    assert.equal((await fetch(`http://127.0.0.1:${s2.address().port}${p}`, { headers: kopf(k.priv, 'GET', p) })).status, 401, 'ohne Schlüssel ist die Brücke aus');
    s2.closeAllConnections(); s2.close();
  } finally { server.closeAllConnections(); server.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
