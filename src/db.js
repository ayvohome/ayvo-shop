'use strict';
/* =====================================================================
   Datenbank: eine JSON-Datei (data/db.json)
   - Keine Zusatzpakete nötig.
   - Schreibt "atomar": erst in eine Temp-Datei, dann umbenennen.
     So geht die Datei bei einem Absturz nicht kaputt.
   - Migrationen: Jede Änderung am Datenformat bekommt eine Nummer.
   Für viel Verkehr später auf PostgreSQL wechseln (siehe README).
   ===================================================================== */
const fs = require('fs');
const path = require('path');
const { seedData } = require('./seed');

const SCHEMA_VERSION = 3;

// Migrationen: Index = von Version (i) auf (i+1)
const MIGRATIONS = [
  // 0 -> 1: Grundstruktur
  db => Object.assign(db, {
    categories: db.categories || [], products: db.products || [], media: db.media || [],
    orders: db.orders || [], users: db.users || [], sessions: db.sessions || [],
    audit: db.audit || [], messages: db.messages || [], settings: db.settings || {}, counters: db.counters || { order: 0 },
  }),
  // 1 -> 2: Startseiten-Bilder und -Texte
  db => { db.home = db.home || require('./seed').defaultHome(); },
  // 2 -> 3: Zahlungsarten + geheime Schlüssel (nur Server)
  db => { db.payment = db.payment || require('./payments').defaultPayment(); db.paymentSecrets = db.paymentSecrets || {}; },
];

function createDb(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(path.join(dataDir, 'uploads'), { recursive: true });
  const file = path.join(dataDir, 'db.json');
  let data;
  let fresh = false;
  if (fs.existsSync(file)) {
    data = JSON.parse(fs.readFileSync(file, 'utf8'));
  } else {
    data = { schemaVersion: 0 };
    fresh = true;
  }
  // Migrationen ausführen
  while ((data.schemaVersion || 0) < SCHEMA_VERSION) {
    const v = data.schemaVersion || 0;
    MIGRATIONS[v](data);
    data.schemaVersion = v + 1;
  }
  if (fresh) Object.assign(data, seedData(), { schemaVersion: SCHEMA_VERSION });

  let writing = Promise.resolve();
  function persistNow() {
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data, null, 1), { mode: 0o600 });
    fs.renameSync(tmp, file);
  }
  if (fresh) persistNow();

  return {
    data,
    file,
    dataDir,
    uploadsDir: path.join(dataDir, 'uploads'),
    fresh,
    /* Änderung ausführen und speichern. fn bekommt die Daten.
       Wirft fn einen Fehler, wird nichts gespeichert (wie eine Transaktion). */
    tx(fn) {
      const backup = JSON.stringify(data);
      try {
        const result = fn(data);
        persistNow();
        return result;
      } catch (e) {
        const restored = JSON.parse(backup);
        for (const k of Object.keys(data)) delete data[k];
        Object.assign(data, restored);
        throw e;
      }
    },
    save() { writing = writing.then(persistNow); return writing; },
  };
}

module.exports = { createDb, SCHEMA_VERSION };
