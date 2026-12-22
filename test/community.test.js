'use strict';
/* Community-Zahlen (Version 8.6): Server fragt die Ayvo-API ab, prüft die Werte und merkt sie sich 60 Sekunden. */
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createDb } = require('../src/db');
const { createApp } = require('../src/app');

const realFetch = global.fetch;
let calls = 0; let answer = { status: 200, body: { members: 301, online: 92, voice: 1, updatedAt: '2026-12-18T18:09:05.198Z', extra: '<b>' } };
global.fetch = async (url, o) => {
  if (String(url).startsWith('https://api.ayvo-home.eu/')) { calls++; return new Response(JSON.stringify(answer.body), { status: answer.status, headers: { 'Content-Type': 'application/json' } }); }
  if (String(url).startsWith('https://discord.com/api/guilds/')) return new Response(JSON.stringify({ id: '123456789012345678', name: 'Ayvo', presence_count: 5, members: [{ username: 'Mia', avatar_url: 'https://cdn.discordapp.com/x.png' }, { username: 'Tom', avatar_url: 'https://boese.example/x.png' }] }), { status: 200 });
  return realFetch(url, o);
};

test('Community-Zahlen kommen von der Ayvo-API, sauber gefiltert und zwischengespeichert', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ayvo-cs-'));
  const db = createDb(dir);
  const app = createApp({ db, log: () => {} });
  const server = http.createServer(app.handle).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const set = await (await realFetch(base + '/api/shop/start')).json();
    assert.strictEqual(set.community.live, true); assert.strictEqual(set.community.statsUrl, undefined);
    const r = await realFetch(base + '/api/community/stats');
    assert.strictEqual(r.status, 200);
    assert.deepStrictEqual(await r.json(), { members: 301, online: 92, voice: 1, updatedAt: '2026-12-18T18:09:05.198Z' });
    await realFetch(base + '/api/community/stats');
    assert.strictEqual(calls, 1, 'zweiter Aufruf kommt aus dem Zwischenspeicher');
    // 8.10: Name + Avatare über den Server, ohne die Server-ID zu verraten
    db.tx(d => { d.settings.community = { ...(d.settings.community || {}), discordServerId: '123456789012345678' }; });
    const live = await (await realFetch(base + '/api/community/live')).json();
    assert.deepStrictEqual(live, { name: 'Ayvo', total: 301, online: 92, voice: 1, members: [{ n: 'Mia', a: 'https://cdn.discordapp.com/x.png' }, { n: 'Tom', a: '' }] });
    assert.ok(!JSON.stringify(live).includes('123456789012345678'));
    // Kaputte Antwort -> 502, Seite zeigt dann den Discord-Ersatz
    db.tx(d => { d.settings.community = { ...(d.settings.community || {}), statsUrl: 'https://api.ayvo-home.eu/v1/kaputt' }; });
    answer = { status: 500, body: {} };
    assert.strictEqual((await realFetch(base + '/api/community/stats')).status, 502);
    // Leer = aus
    db.tx(d => { d.settings.community.statsUrl = ''; });
    assert.strictEqual((await realFetch(base + '/api/community/stats')).status, 404);
  } finally { server.closeAllConnections(); server.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
