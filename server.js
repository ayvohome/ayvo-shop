'use strict';
/* =====================================================================
   AYVO Shop – Start
   Start:  node server.js   (oder Doppelklick auf start.bat unter Windows)
   Braucht Node.js 20 oder neuer. Keine Zusatzpakete.
   ===================================================================== */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { createDb } = require('./src/db');
const { createApp } = require('./src/app');
const { createMollie } = require('./src/mollie');
const { ensureInitialUser } = require('./src/auth');

// Einfache .env-Unterstützung (KEY=WERT pro Zeile)
const envFile = path.join(__dirname, '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && !line.trim().startsWith('#') && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const PORT = Number(process.env.PORT) || 3000;
const BASE_URL = process.env.BASE_URL || `http://localhost:${PORT}`;
const DATA_DIR = path.resolve(__dirname, process.env.DATA_DIR || './data');

const db = createDb(DATA_DIR);
if (db.fresh) console.log('  ✓ Neue Datenbank angelegt mit Beispieldaten:', db.file);
// v8.1: Start-Passwort verschlüsselt (nur scrypt-Hash) aus team-start.json – darf ins Repo
let startHash = '', startFixed = false;
try { const ts = JSON.parse(fs.readFileSync(path.join(__dirname, 'team-start.json'), 'utf8')); startHash = ts.passwordHash || ''; startFixed = ts.festesPasswort === true; } catch { }
// v8.9: festesPasswort = true -> das Passwort gilt direkt, kein Zwang zum Ändern beim ersten Login
const setup = ensureInitialUser(db, process.env.INITIAL_TEAM_PASSWORD, console.log, startHash, startFixed);
// v8.2: Ist schon ein Team-Konto da, setzt ein NEUER Hash in team-start.json das Inhaber-Passwort
// EINMAL zurück (z. B. wenn niemand mehr reinkommt). Gleicher Hash = nichts passiert.
// Danach muss beim ersten Login wieder ein eigenes Passwort gewählt werden.
if (/^scrypt\$/.test(startHash) && db.data.startHashApplied !== startHash) {
  db.tx(d => {
    if (!setup.created) {
      const owner = d.users.find(u => u.role === 'owner') || d.users[0];
      if (owner) {
        owner.passwordHash = startHash; owner.mustChangePassword = !startFixed; owner.passwordChangedAt = null;
        d.sessions = (d.sessions || []).filter(s => s.userId !== owner.id);
        d.audit.push({ at: new Date().toISOString(), user: 'system', action: 'team.reset', detail: 'Inhaber-Passwort aus team-start.json zurückgesetzt' });
        console.log(startFixed ? '  ✓ Inhaber-Passwort aus team-start.json gesetzt.' : '  ✓ Inhaber-Passwort aus team-start.json zurückgesetzt. Beim Login bitte neu festlegen.');
      }
    }
    d.startHashApplied = startHash;
  });
}
// Sicherheit: Das Start-Passwort wird nach dem Anlegen sofort aus .env entfernt,
// damit es nirgends im Klartext liegen bleibt (gespeichert ist nur der Hash).
if (setup.created && fs.existsSync(envFile)) {
  const txt = fs.readFileSync(envFile, 'utf8');
  const cleaned = txt.replace(/^(\s*INITIAL_TEAM_PASSWORD\s*=).*$/m, '$1');
  if (cleaned !== txt) { fs.writeFileSync(envFile, cleaned); console.log('  ✓ Start-Passwort aus .env entfernt (nur noch als Hash gespeichert).'); }
}
if (process.env.INITIAL_TEAM_PASSWORD && db.data.users.length && !db.data.users[0].mustChangePassword) {
  console.log('  Hinweis: INITIAL_TEAM_PASSWORD steht noch in .env, wird aber nicht mehr gebraucht. Bitte löschen.');
}

const mailer = require('./src/mail').mailerFromEnv(process.env);
if (mailer) console.log('  ✓ Bestellbestätigung per E-Mail ist an (Resend).');
// Mollie-Key aus .env hat Vorrang; sonst gilt der Key aus dem Team-Panel
const mollieEnv = process.env.MOLLIE_API_KEY ? createMollie(process.env.MOLLIE_API_KEY) : null;
const mailEnv = { RESEND_API_KEY: process.env.RESEND_API_KEY, MAIL_FROM: process.env.MAIL_FROM, MAIL_REPLY_TO: process.env.MAIL_REPLY_TO, MAIL_TEAM: process.env.MAIL_TEAM, EMAILJS_PRIVATE_KEY: process.env.EMAILJS_PRIVATE_KEY };
// Öffentlicher Schlüssel vom zentralen Panel (kein Geheimnis). Leer = Panel darf nichts.
let panelKey = process.env.AYVO_PANEL_KEY || '';
try { panelKey = panelKey || JSON.parse(fs.readFileSync(path.join(__dirname, 'panel-schluessel.json'), 'utf8')).oeffentlich || ''; } catch { }
const app = createApp({ db, baseUrl: BASE_URL, mailer, mollie: mollieEnv || undefined, mailEnv, panelKey });
const server = http.createServer((req, res) => {
  // Sicherheitsnetz: ein Fehler bei EINER Anfrage darf nie den ganzen Shop beenden
  Promise.resolve(app.handle(req, res)).catch(e => { console.log('Fehler:', e && e.message); try { if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Fehler'); } catch { } });
});
// Hängende Verbindungen kappen (Schutz gegen absichtlich langsame Anfragen)
server.headersTimeout = 15e3;
server.requestTimeout = 120e3;
server.on('error', e => {
  if (e.code === 'EADDRINUSE') console.log(`\n  ⚠  Port ${PORT} ist schon belegt. Läuft der Shop vielleicht schon in einem anderen Fenster?\n     Dann einfach http://localhost:${PORT} öffnen. Sonst in .env einen anderen PORT eintragen.\n`);
  else console.log('\n  ⚠  Server-Fehler:', e.message);
  process.exitCode = 1;
});
server.listen(PORT, () => {
  console.log(`\n  AYVO Shop läuft:   ${BASE_URL}\n  Team-Panel:        ${BASE_URL}/team\n  Dieses Fenster OFFEN lassen, solange du den Shop benutzt.\n  Beenden mit Strg+C\n`);
});
