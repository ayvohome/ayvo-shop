'use strict';
/* =====================================================================
   AYVO – Test-Version für Netlify bauen
   Aufruf:  node scripts/build-netlify.js
   Ergebnis: Ordner "netlify-demo/" – den Ordner auf app.netlify.com/drop ziehen.

   Nimmt deine echten Shop-Daten (data/db.json + Bilder), also genau die
   Produkte, Texte und Bilder, die du im Team-Panel gepflegt hast.
   Was NICHT mitkommt: Team-Panel, Passwörter, Kundendaten, Bestellungen,
   Zahlungs-Schlüssel und Bankdaten. Die Test-Version nimmt nur "Anfragen"
   an, und auch die werden nicht gesendet.
   ===================================================================== */
const fs = require('fs');
const path = require('path');
const http = require('http');
const { createDb } = require('../src/db');
const { createApp } = require('../src/app');

const ROOT = path.join(__dirname, '..');
const DATA_DIR = path.resolve(ROOT, process.env.DATA_DIR || './data');
const OUT = path.resolve(ROOT, process.argv[2] || 'netlify-demo');

const BANNER = 'Test-Version: Alle Produkte, Preise und Angaben sind Beispieldaten. Bestellungen und Nachrichten werden hier nicht gesendet, es wird nichts bezahlt.';

function copyDir(from, to, skip = () => false) {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    const a = path.join(from, e.name), b = path.join(to, e.name);
    if (skip(a, e)) continue;
    if (e.isDirectory()) copyDir(a, b, skip); else fs.copyFileSync(a, b);
  }
}

(async () => {
  if (!fs.existsSync(path.join(DATA_DIR, 'db.json'))) console.log('  Hinweis: Keine data/db.json gefunden – es werden die Beispieldaten benutzt.');
  // Eine Kopie der Datenbank benutzen, damit am echten Shop nichts verändert wird.
  const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'ayvo-netlify-'));
  if (fs.existsSync(path.join(DATA_DIR, 'db.json'))) fs.copyFileSync(path.join(DATA_DIR, 'db.json'), path.join(tmp, 'db.json'));
  const uploads = path.join(DATA_DIR, 'uploads');
  const db = createDb(tmp);
  const app = createApp({ db, log: () => {} });
  const server = http.createServer((req, res) => app.handle(req, res));
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const get = async p => { const r = await fetch(base + p); if (!r.ok) throw new Error(p + ' → ' + r.status); return r.json(); };

  const settings = await get('/api/settings');
  const categories = await get('/api/categories');
  const products = await get('/api/products');
  const html = await (await fetch(base + '/')).text();
  server.close();

  // Test-Version: nur unverbindliche Anfrage, keine Bankdaten nach außen.
  settings.previewBanner = BANNER;
  settings.paymentMethods = (settings.paymentMethods || []).filter(m => m.id === 'anfrage');
  if (!settings.paymentMethods.length) settings.paymentMethods = [{ id: 'anfrage', label: 'Unverbindliche Anfrage' }];

  fs.rmSync(OUT, { recursive: true, force: true });
  copyDir(path.join(ROOT, 'public'), OUT, (a) => a.startsWith(path.join(ROOT, 'public', 'team')));
  fs.mkdirSync(path.join(OUT, 'shared'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'src', 'pricing.js'), path.join(OUT, 'shared', 'pricing.js'));
  const vendor = path.join(ROOT, 'public', 'vendor');
  if (!fs.existsSync(path.join(OUT, 'vendor')) && fs.existsSync(vendor)) copyDir(vendor, path.join(OUT, 'vendor'));
  fs.copyFileSync(path.join(__dirname, 'netlify', 'demo-api.js'), path.join(OUT, 'assets', 'demo-api.js'));

  // Nur Bilder kopieren, die öffentlich benutzt werden
  const used = new Set();
  const collect = v => { if (typeof v === 'string' && v.startsWith('/uploads/')) used.add(v.slice(9)); else if (v && typeof v === 'object') Object.values(v).forEach(collect); };
  collect(settings); collect(categories); collect(products);
  fs.mkdirSync(path.join(OUT, 'uploads'), { recursive: true });
  let copied = 0;
  for (const f of used) { const src = path.join(uploads, f); if (fs.existsSync(src)) { fs.copyFileSync(src, path.join(OUT, 'uploads', f)); copied++; } }

  fs.mkdirSync(path.join(OUT, 'demo-data'), { recursive: true });
  const w = (n, d) => fs.writeFileSync(path.join(OUT, 'demo-data', n + '.json'), JSON.stringify(d));
  w('settings', settings); w('categories', categories); w('products', products);

  // index.html: Demo-Skript vor store.js laden
  const page = html.replace('<script src="/shared/pricing.js"></script>', '<script src="/shared/pricing.js"></script>\n<script src="/assets/demo-api.js"></script>');
  if (page === html) throw new Error('index.html: Einfügestelle für demo-api.js nicht gefunden');
  fs.writeFileSync(path.join(OUT, 'index.html'), page);

  // Team-Panel gibt es nur mit dem echten Server
  fs.mkdirSync(path.join(OUT, 'team'), { recursive: true });
  fs.writeFileSync(path.join(OUT, 'team', 'index.html'), `<!DOCTYPE html><html lang="de"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>AYVO Team</title><link rel="stylesheet" href="/assets/store.css"><script src="/assets/theme.js"></script></head>
<body><main class="wrap empty" style="padding:120px 24px;text-align:center"><img class="logo" src="/assets/logo.svg" alt="AYVO" width="120" height="35" style="margin:0 auto 28px"><h1>Team-Panel nur mit Server</h1>
<p class="muted" style="max-width:520px;margin:14px auto 26px">Das ist die Test-Version auf Netlify. Produkte bearbeiten, Bestellungen und Zahlung gehen nur im echten Shop: auf deinem PC mit start.bat starten und dann http://localhost:3000/team öffnen.</p>
<a class="btn dark" href="/">Zum Shop</a></main></body></html>`);

  // Netlify: alle Seiten auf index.html leiten (die Seite baut sich selbst), Sicherheits-Header
  fs.writeFileSync(path.join(OUT, '_redirects'), '/team /team/index.html 200\n/team/* /team/index.html 200\n/* /index.html 200\n');
  fs.writeFileSync(path.join(OUT, '_headers'), `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  X-Frame-Options: DENY
  Content-Security-Policy: default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'
`);
  console.log(`\n  ✓ Test-Version gebaut: ${OUT}\n    ${products.length} Produkte, ${categories.length} Kategorien, ${copied} Bilder.\n    Jetzt den Ordner auf https://app.netlify.com/drop ziehen.\n`);
})().catch(e => { console.error('  ⚠  Fehler:', e.message); process.exit(1); });
