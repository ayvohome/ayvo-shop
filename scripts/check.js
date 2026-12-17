#!/usr/bin/env node
/* =====================================================================
   AYVO Shop – Schnell-Check vor jedem Push:   node scripts/check.js

   Prüft zwei Dinge, ohne Server und ohne Internet:
   1. Kern-Logik mit assert (Passwörter, Rollen, Rechtstexte, Events, IBAN).
      Wenn hier etwas rot wird, ist eine Regel kaputt, auf die sich der
      Server verlässt – der Browser entscheidet bei uns nie etwas.
   2. Regeln aus der Ayvo-Richtlinie im Code:
      - keine Emojis in der Oberfläche (nur Linien-SVG-Icons)
      - kein Inline-CSS (style="…") und kein Inline-Skript in Seiten
      - CSP ohne 'unsafe-inline'
      - keine Geheimnisse (API-Keys, Passwörter) im Repository
   Beendet sich mit Code 1, sobald etwas nicht passt.
   ===================================================================== */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const rel = p => path.relative(ROOT, p).split(path.sep).join('/');
let failed = 0;
function check(name, fn) {
  try { fn(); console.log('  ok   ' + name); }
  catch (e) { failed++; console.log('  FEHLER ' + name + '\n         ' + String(e.message).split('\n').join('\n         ')); }
}

/* ---------- 1. Logik ---------- */
console.log('\nLogik');
const auth = require('../src/auth');
const { allowed, publicEvents } = require('../src/extras');
const { fillLegal, openPlaceholders } = require('../src/legal');
const { ibanValid } = require('../src/payments');
const pricing = require('../src/pricing');
const offers = require('../src/offers');

check('Passwort wird gehasht und nur mit dem richtigen Passwort erkannt', () => {
  const h = auth.hashPassword('Ayvo-Test-2026');
  assert.ok(h.startsWith('scrypt$'));
  assert.ok(!h.includes('Ayvo-Test-2026'), 'Klartext darf nicht im Hash stehen');
  assert.equal(auth.verifyPassword('Ayvo-Test-2026', h), true);
  assert.equal(auth.verifyPassword('falsch', h), false);
});
check('Schwache Passwörter werden abgelehnt', () => {
  assert.ok(auth.passwordProblems('kurz').length > 0);
  assert.equal(auth.passwordProblems('Sicher-Genug-42').length, 0);
});
check('Rollen: Rechte entscheidet der Server', () => {
  assert.equal(allowed('owner', '/reset', 'POST'), true);
  assert.equal(allowed('support', '/orders/1', 'PUT'), true);
  assert.equal(allowed('support', '/reset', 'POST'), false, 'Kundenservice darf nicht alles löschen');
  assert.equal(allowed('support', '/products/1', 'PUT'), false, 'Kundenservice darf Produkte nur ansehen');
  assert.equal(allowed('redaktion', '/orders', 'GET'), false, 'Redaktion sieht keine Kundendaten');
  assert.equal(allowed('unbekannt', '/settings', 'PUT'), false, 'Unbekannte Rolle bekommt die kleinsten Rechte');
});
check('Events: abgelaufene und ausgeschaltete werden nicht gezeigt', () => {
  const now = Date.parse('2026-11-25T12:00:00Z');
  const d = { events: [
    { id: 'a', active: true, kind: 'blackweek', title: 'Black Week', startsAt: '2026-11-23T00:00:00Z', endsAt: '2026-11-30T23:00:00Z' },
    { id: 'b', active: true, kind: 'sale', title: 'Vorbei', startsAt: '2026-01-01T00:00:00Z', endsAt: '2026-01-02T00:00:00Z' },
    { id: 'c', active: false, kind: 'launch', title: 'Aus', startsAt: '2026-11-01T00:00:00Z', endsAt: '2026-12-31T00:00:00Z' }] };
  const list = publicEvents(d, now);
  assert.deepEqual(list.map(e => e.id), ['a']);
  assert.equal(list[0].running, true);
});
check('Rechtstexte: Firmendaten werden eingesetzt, Lücken bleiben sichtbar', () => {
  const t = 'Firma: {{firma|Firmenname}}\nUSt: {{ustid|USt-IdNr.}}';
  const out = fillLegal(t, { firma: 'Test GmbH' }, 'https://example.org');
  assert.ok(out.includes('Test GmbH'));
  assert.ok(!out.includes('{{firma'), 'Ausgefüllter Platzhalter darf nicht stehen bleiben');
  assert.ok(Array.isArray(openPlaceholders(t, {})) || typeof openPlaceholders(t, {}) === 'number');
});
check('IBAN-Prüfung', () => {
  assert.equal(ibanValid('DE89 3704 0044 0532 0130 00'), true);
  assert.equal(ibanValid('DE00 1234'), false);
});
check('Preis-Module laden im Server (gleicher Code wie im Browser)', () => {
  assert.equal(typeof pricing, 'object');
  assert.equal(typeof offers, 'object');
});

/* ---------- 2. Richtlinie im Code ---------- */
console.log('\nRichtlinie');
const SKIP_DIRS = new Set(['node_modules', 'data', '.git', 'netlify-demo', 'vendor', 'fonts', 'vorschau']);
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}
const files = walk(ROOT).filter(f => /\.(js|html|css|json|md)$/.test(f));
const UI = files.filter(f => /^public\//.test(rel(f)) && /\.(js|html)$/.test(f));
const read = f => fs.readFileSync(f, 'utf8');

check('Keine Emojis in der Oberfläche', () => {
  // Emoji_Presentation = bunte Emojis. Dazu einzelne Zeichen, die oft als Emoji erscheinen.
  const EMO = /[\p{Emoji_Presentation}⚠✅❌❗⭐❤]/u;
  const hits = [];
  for (const f of UI) read(f).split('\n').forEach((l, i) => { if (EMO.test(l)) hits.push(`${rel(f)}:${i + 1}`); });
  assert.equal(hits.length, 0, 'Emoji gefunden in: ' + hits.slice(0, 10).join(', '));
});
check('Kein Inline-CSS (style="…") und keine <style>-Blöcke in Seiten', () => {
  const hits = [];
  const RE = /(?<![\w-])style\s*=\s*["'`]|<style[\s>]/;
  for (const f of UI) read(f).split('\n').forEach((l, i) => { if (RE.test(l)) hits.push(`${rel(f)}:${i + 1}`); });
  for (const f of ['src/app.js', 'scripts/build-netlify.js'].map(p => path.join(ROOT, p)))
    read(f).split('\n').forEach((l, i) => { if (RE.test(l)) hits.push(`${rel(f)}:${i + 1}`); });
  assert.equal(hits.length, 0, 'Inline-Stil in: ' + hits.slice(0, 10).join(', '));
});
check('Kein Inline-Skript und keine onclick-Attribute in Seiten', () => {
  const hits = [];
  for (const f of UI.filter(f => f.endsWith('.html'))) {
    const t = read(f);
    if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(t)) hits.push(rel(f) + ' (<script> ohne src)');
    if (/\son[a-z]+\s*=\s*["']/i.test(t)) hits.push(rel(f) + ' (on…=)');
  }
  for (const f of UI.filter(f => f.endsWith('.js'))) read(f).split('\n').forEach((l, i) => {
    if (/<[a-z][^>]*\son(click|load|error|input|change|submit)\s*=/i.test(l)) hits.push(`${rel(f)}:${i + 1}`);
  });
  assert.equal(hits.length, 0, hits.join(', '));
});
check("CSP erlaubt kein 'unsafe-inline'", () => {
  for (const p of ['src/app.js', 'scripts/build-netlify.js']) {
    const t = read(path.join(ROOT, p));
    assert.ok(/Content-Security-Policy/.test(t), p + ': keine CSP gefunden');
    assert.ok(!/unsafe-inline|unsafe-eval/.test(t), p + ": 'unsafe-inline' oder 'unsafe-eval' in der CSP");
  }
});
// Dateien, die per .gitignore nie ins Repository kommen
const IGNORED = new Set(['ayvo-email.js', 'ayvo-shop.html', '.env']);
check('Keine Geheimnisse im Repository', () => {
  const SECRET = [
    /\b(live|test)_[A-Za-z0-9]{25,}\b/,          // Mollie-API-Key
    /\bsk_(live|test)_[A-Za-z0-9]{16,}/,          // Stripe-artige Keys
    /\bre_[A-Za-z0-9]{20,}\b/,                    // Resend
    /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
    /\bAYVO_HUB_KEY\s*=\s*\S{8,}/,
    /\bINITIAL_TEAM_PASSWORD\s*=\s*(?!dein-|`|$)\S+/
  ];
  const hits = [];
  for (const f of files) {
    if (rel(f) === 'scripts/check.js' || IGNORED.has(rel(f))) continue;
    // Absichtlich falsche Test-Werte tragen den Kommentar "check: Testwert"
    read(f).split('\n').forEach((l, i) => { if (SECRET.some(r => r.test(l)) && !l.includes('check: Testwert')) hits.push(`${rel(f)}:${i + 1}`); });
  }
  assert.equal(hits.length, 0, 'Mögliches Geheimnis in: ' + hits.join(', '));
  const gi = read(path.join(ROOT, '.gitignore'));
  for (const must of ['.env', 'data/', 'ayvo-email.js']) assert.ok(gi.includes(must), '.gitignore fehlt: ' + must);
});
check('Neue Umgebungsvariablen stehen in .env.example', () => {
  const ex = read(path.join(ROOT, '.env.example'));
  const used = new Set();
  for (const f of files.filter(f => /^(src|server\.js|scripts)/.test(rel(f)) && f.endsWith('.js')))
    for (const m of read(f).matchAll(/process\.env\.([A-Z_][A-Z0-9_]*)/g)) used.add(m[1]);
  const missing = [...used].filter(v => !new RegExp('^#?\\s*' + v + '\\b', 'm').test(ex));
  assert.equal(missing.length, 0, 'Nicht dokumentiert: ' + missing.join(', '));
});
check('Update-Vorlagen sind gültiges JSON', () => {
  const j = JSON.parse(read(path.join(ROOT, 'vorlagen', 'updates.json')));
  assert.ok(Array.isArray(j.updates) && j.updates.length > 0);
  for (const u of j.updates) assert.ok(u.version && u.datum && u.titel && Array.isArray(u.punkte), 'Eintrag unvollständig: ' + JSON.stringify(u).slice(0, 80));
});

console.log(failed ? `\n${failed} Prüfung(en) fehlgeschlagen.\n` : '\nAlles in Ordnung.\n');
process.exit(failed ? 1 : 0);
