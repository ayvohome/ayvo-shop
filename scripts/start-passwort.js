'use strict';
/* =====================================================================
   AYVO – verschlüsseltes Start-Passwort für das Team-Panel erzeugen
   Aufruf:  node scripts/start-passwort.js "Mein-Start-Passwort-42" [--fest]
   --fest = Passwort gilt direkt, ohne Zwang zum Ändern beim ersten Login
   Schreibt team-start.json mit einem scrypt-Hash (kein Klartext).
   Die Datei darf ins Repository. Beim allerersten Server-Start (noch kein
   Team-Konto) legt der Server damit den Inhaber-Zugang an; beim ersten Login
   muss das Passwort sofort geändert werden. Danach wird die Datei nicht
   mehr gebraucht.
   ===================================================================== */
const fs = require('fs');
const path = require('path');
const { hashPassword, passwordProblems } = require('../src/auth');
const pw = process.argv[2];
if (!pw) { console.log('Aufruf: node scripts/start-passwort.js "Dein-Start-Passwort"'); process.exit(1); }
const probs = passwordProblems(pw);
if (probs.length) { console.log('Passwort zu schwach: ' + probs.join(', ')); process.exit(1); }
const out = path.join(__dirname, '..', 'team-start.json');
fs.writeFileSync(out, JSON.stringify({
  hinweis: 'Verschlüsseltes Start-Passwort (scrypt-Hash) für das Team-Panel. Gilt nur beim allerersten Start, danach muss es geändert werden.',
  passwordHash: hashPassword(pw),
  festesPasswort: process.argv.includes('--fest'),
}, null, 2) + '\n');
console.log('  ✓ team-start.json geschrieben (nur Hash, kein Klartext).');
