'use strict';
/* =====================================================================
   AYVO – Test-Version für Netlify bauen
   Aufruf:  node scripts/build-netlify.js [zielordner]
   Ergebnis: Ordner "netlify-demo/" – den Ordner auf app.netlify.com/drop ziehen.

   Netlify hat keinen Node-Server. Darum läuft der ECHTE Server-Code aus
   src/ in der Test-Version direkt im Browser (assets/demo-server.js).
   Shop UND Team-Panel funktionieren, aber alle Änderungen, Bestellungen
   und Bilder bleiben nur im Browser des jeweiligen Geräts.

   Mit kommen: deine Produkte, Kategorien, Startseite, Texte, Bilder.
   NICHT mit kommen: echte Passwörter, Kundendaten, Bestellungen,
   Nachrichten, Protokoll, Bankdaten und Zahlungs-Schlüssel.
   Team-Passwort: ayvo-home-eu (steht als Hash im Website-Code – siehe README,
   „Sicherheit in der Netlify-Version“).
   Version 6: Daten für ALLE Besucher liegen in shop-daten.json (Team-Panel ->
   „Veröffentlichen“), Mollie über die Netlify-Funktion netlify/functions/mollie.
   ===================================================================== */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { createDb } = require('../src/db');

const ROOT = path.join(__dirname, '..');
const DATA_DIR = path.resolve(ROOT, process.env.DATA_DIR || './data');
const OUT = path.resolve(ROOT, process.argv[2] || 'netlify-demo');
const DEMO_PASSWORD = 'ayvo-home-eu';
const MODULES = ['app', 'zentrale', 'auth', 'validate', 'pricing', 'payments', 'offers', 'extras', 'mollie', 'legal', 'rechtstexte', 'mail', 'notify'];
const Extras = require('../src/extras');

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    const a = path.join(from, e.name), b = path.join(to, e.name);
    if (e.isDirectory()) copyDir(a, b); else fs.copyFileSync(a, b);
  }
}
function inject(html, marker, add, where = 'before') {
  if (!html.includes(marker)) throw new Error('Einfügestelle nicht gefunden: ' + marker);
  return html.replace(marker, () => (where === 'before' ? add + marker : marker + add));
}

// 1) Daten lesen (Kopie, damit am echten Shop nichts verändert wird)
const hasDb = fs.existsSync(path.join(DATA_DIR, 'db.json'));
if (!hasDb) console.log('  Hinweis: Keine data/db.json gefunden – es werden die Beispieldaten benutzt.');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ayvo-netlify-'));
if (hasDb) fs.copyFileSync(path.join(DATA_DIR, 'db.json'), path.join(tmp, 'db.json'));
const src = createDb(tmp).data;
Extras.migrate(src);
const Pay = require('../src/payments');

// 2) Sauberer Test-Datenstand: nichts Geheimes, nichts Persönliches
const pub = Extras.exportData(src);
const data = {
  ...pub,
  counters: { ...(src.counters || {}), order: 0 },
  // Zahlungs-Einstellungen ohne Geheimnisse (Bankdaten für Vorkasse sind öffentlich gedacht, Schlüssel nie)
  payment: { ...Pay.defaultPayment(), ...(src.payment || {}) }, paymentSecrets: {},
  users: [{
    id: crypto.randomUUID(), username: 'team', role: 'owner',
    passwordHash: 'demo$' + crypto.createHash('sha256').update(DEMO_PASSWORD).digest('hex'),
    mustChangePassword: false, createdAt: new Date().toISOString(), passwordChangedAt: null,
  }],
};
delete data.idempotency;
// Gutscheinkarten brauchen einen Server (Code muss überall gelten) -> in der Website-Version ausgeblendet
for (const p of data.products || []) if (p.giftCard) p.status = 'draft';

// 3) Dateien zusammenstellen
fs.rmSync(OUT, { recursive: true, force: true });
copyDir(path.join(ROOT, 'public'), OUT);
fs.mkdirSync(path.join(OUT, 'shared'), { recursive: true });
fs.copyFileSync(path.join(ROOT, 'src', 'pricing.js'), path.join(OUT, 'shared', 'pricing.js'));

fs.mkdirSync(path.join(OUT, 'uploads'), { recursive: true });
let copied = 0;
for (const m of data.media || []) {
  const f = path.join(DATA_DIR, 'uploads', m.file);
  if (fs.existsSync(f)) { fs.copyFileSync(f, path.join(OUT, 'uploads', m.file)); copied++; }
}
data.media = (data.media || []).filter(m => fs.existsSync(path.join(OUT, 'uploads', m.file)));
// Daten für alle Besucher (wird im Team-Panel unter „Veröffentlichen“ neu erzeugt)
fs.writeFileSync(path.join(OUT, 'shop-daten.json'), JSON.stringify(data));
// Suchmaschinen: Sitemap, Google-Shopping-Feed, robots.txt (Adresse aus Team-Panel -> Shop-Status -> SEO)
const SITE = (data.settings.shop.seo && data.settings.shop.seo.siteUrl) || 'https://shop.ayvo-home.eu';
const mu = id => { const m = (data.media || []).find(x => x.id === id); return m ? '/uploads/' + m.file : '/assets/og.png'; };
const ex = Extras.createExtras({ db: { data, tx: f => f(data) }, baseUrl: SITE, log: () => {}, mollie: null });
fs.writeFileSync(path.join(OUT, 'feed.xml'), ex.feedXml(SITE, mu));
fs.writeFileSync(path.join(OUT, 'sitemap.xml'), ex.sitemapXml(SITE));
fs.writeFileSync(path.join(OUT, 'robots.txt'), `User-agent: *\nDisallow: /team\nDisallow: /bestellung/\nDisallow: /konto\nSitemap: ${SITE}/sitemap.xml\n`);

// 4) Server-Code für den Browser bündeln
const mods = MODULES.map(n => {
  const code = fs.readFileSync(path.join(ROOT, 'src', n + '.js'), 'utf8');
  return `${JSON.stringify(n)}: function (module, exports, require, Buffer, __dirname) {\n${code}\n}`;
}).join(',\n');
const runtime = fs.readFileSync(path.join(__dirname, 'netlify', 'demo-runtime.js'), 'utf8');
if (!runtime.includes('/*__MODULES__*/')) throw new Error('demo-runtime.js: Platzhalter fehlt');
fs.writeFileSync(path.join(OUT, 'assets', 'demo-server.js'), runtime.replace('/*__MODULES__*/', () => mods));
const TAG = '<script src="/assets/demo-server.js"></script>\n';
// E-Mail-Einstellungen für ALLE Besucher: ayvo-email.js (mit einem Texteditor änderbar, dann neu hochladen)
const EJ = (data.settings && data.settings.emailjs) || {};
const EJ_FILE = path.join(ROOT, 'ayvo-email.js'); // eigene Datei im Projekt (z. B. Davids EmailJS-Werte) hat Vorrang
if (fs.existsSync(EJ_FILE)) fs.copyFileSync(EJ_FILE, path.join(OUT, 'ayvo-email.js'));
else fs.writeFileSync(path.join(OUT, 'ayvo-email.js'), `/* AYVO – Bestellbestätigung per E-Mail (EmailJS)
   Trag hier deine drei Werte aus dem EmailJS-Konto ein (Anleitung: README, „E-Mail mit EmailJS“).
   Diese Werte dürfen öffentlich sein. Danach den Ordner neu auf Netlify hochladen.
   Leer lassen = keine E-Mail, der Kunde sieht seine Bestätigung auf der Danke-Seite. */
window.AYVO_EMAILJS = {
  serviceId: ${JSON.stringify(EJ.serviceId || '')},
  templateId: ${JSON.stringify(EJ.templateId || '')},
  publicKey: ${JSON.stringify(EJ.publicKey || '')}
};
`);
const EJTAG = '<script src="/ayvo-email.js"></script>\n';
fs.writeFileSync(path.join(OUT, 'LIES-MICH.txt'), `AYVO Shop – Netlify-Version

HOCHLADEN
1. Diesen Ordner (entpackt!) auf https://app.netlify.com/drop ziehen.
2. Netlify zeigt dir den Link zu deinem Shop.
3. Update: in Netlify deine Seite -> Deploys -> Ordner wieder ins Feld ziehen.
Team-Panel: deine-seite.netlify.app/team  -  Passwort: ayvo-home-eu

ÄNDERUNGEN FÜR ALLE BESUCHER (wichtig!)
Was du im Team-Panel änderst, gilt erst nur in deinem Browser.
Team-Panel -> "Veröffentlichen" -> shop-daten.json herunterladen ->
die Datei hier im Ordner ersetzen -> Ordner neu hochladen.
Bestellungen freischalten: Team-Panel -> Shop-Status -> Schalter AN -> Speichern -> Veröffentlichen.

MOLLIE (Bezahlen mit PayPal, Karte, Apple Pay, Klarna ...)
1. Netlify: Site configuration -> Environment variables -> Add variable
   Name: MOLLIE_API_KEY   Wert: dein test_... oder live_... Key aus mollie.com
2. Die Mollie-Funktion läuft nur, wenn Netlify die Seite über GitHub baut
   (Drag & Drop baut keine Funktionen). Anleitung: README, "Mollie auf Netlify".
3. Team-Panel -> Zahlung -> Mollie an -> "Verbindung testen" -> Speichern -> Veröffentlichen.
Ohne Funktion geht der Modus "Einfacher Zahlungslink" (Kunde tippt den Betrag selbst ein).

BESTELLBESTÄTIGUNG PER E-MAIL (EmailJS)
1. Konto auf emailjs.com, Gmail verbinden, Vorlage anlegen (Anleitung: README im Projekt, "E-Mail mit EmailJS").
2. Die Datei ayvo-email.js in diesem Ordner mit dem Editor öffnen, die drei Werte eintragen, speichern.
   (Oder im Team-Panel eintragen und "ayvo-email.js herunterladen" klicken, Datei hier ersetzen.)
3. Ordner neu hochladen. Ab jetzt bekommt jeder Kunde nach der Bestellung eine E-Mail.
`);

// 5) Shop-Seite: Demo-Server laden, Link "Team-Zugang" im Fußbereich
const esc = t => String(t || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const DESC = esc(data.settings.shop.seo && data.settings.shop.seo.description);
let shop = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8').replace('<!--SEO-->', `<meta name="description" content="${DESC}">
<meta property="og:title" content="AYVO"><meta property="og:description" content="${DESC}"><meta property="og:type" content="website">
<meta property="og:site_name" content="AYVO"><meta property="og:image" content="${SITE}/assets/og.png"><meta name="twitter:card" content="summary_large_image">`);
shop = inject(shop, '<script src="/vendor/three-kit.js" defer></script>', TAG + EJTAG);
shop = inject(shop, '<a href="/kontakt" data-link>Kontakt</a>', '<a href="/team">Team-Zugang</a>', 'after');
fs.writeFileSync(path.join(OUT, 'index.html'), shop);

// 6) Team-Panel: Demo-Server laden, Hinweis aufs Test-Passwort, Zurücksetzen-Knopf
let team = fs.readFileSync(path.join(ROOT, 'public', 'team', 'index.html'), 'utf8');
team = inject(team, '<script src="/team/team.js"></script>', TAG + EJTAG);
team = team.replace('<p class="muted">Melde dich mit dem Team-Passwort an.</p>',
  '<p class="muted">Melde dich mit dem Team-Passwort an.</p>\n    <p class="u-553a64 hint">Website-Version: Änderungen gelten erst für alle Besucher nach „Veröffentlichen“.</p>');
team = inject(team, '<button class="link-btn" id="logout">', '<button class="link-btn" id="demoReset" type="button">Daten in diesem Browser zurücksetzen</button>\n      ');
fs.writeFileSync(path.join(OUT, 'team', 'index.html'), team);

// 7) Netlify: alle Shop-Seiten auf index.html, Team auf team/index.html; Sicherheits-Header
// Netlify-Funktion für die Bestellbestätigung per E-Mail (braucht Git- oder CLI-Deploy, siehe README)
const FN = path.join(OUT, 'netlify', 'functions', 'bestellbestaetigung');
fs.mkdirSync(FN, { recursive: true });
fs.copyFileSync(path.join(__dirname, 'netlify', 'functions', 'bestellbestaetigung.js'), path.join(FN, 'bestellbestaetigung.js'));
fs.copyFileSync(path.join(ROOT, 'src', 'mail.js'), path.join(FN, 'mail.js'));
fs.copyFileSync(path.join(ROOT, 'src', 'pricing.js'), path.join(FN, 'pricing.js'));
const FM = path.join(OUT, 'netlify', 'functions', 'mollie');
fs.mkdirSync(FM, { recursive: true });
fs.copyFileSync(path.join(__dirname, 'netlify', 'functions', 'mollie.js'), path.join(FM, 'mollie.js'));
fs.copyFileSync(path.join(ROOT, 'src', 'pricing.js'), path.join(FM, 'pricing.js'));
fs.copyFileSync(path.join(ROOT, 'src', 'offers.js'), path.join(FM, 'offers.js'));
fs.copyFileSync(path.join(ROOT, 'src', 'mollie.js'), path.join(FM, 'mollie-api.js'));
fs.writeFileSync(path.join(OUT, 'netlify.toml'), '# Netlify-Einstellungen: Seite liegt direkt in diesem Ordner, Funktionen in netlify/functions\n[build]\n  publish = "."\n  functions = "netlify/functions"\n');
fs.writeFileSync(path.join(OUT, '_redirects'), '/netlify/* /404 404!\n/netlify.toml /404 404!\n/team /team/index.html 200\n/team/* /team/index.html 200\n/* /index.html 200\n');
fs.writeFileSync(path.join(OUT, '_headers'), `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  X-Frame-Options: DENY
  Content-Security-Policy: default-src 'self'; img-src 'self' data: blob: https:; media-src 'self' blob: https:; frame-src https://www.youtube-nocookie.com https://player.vimeo.com; style-src 'self'; script-src 'self'; connect-src 'self' https://api.emailjs.com https://discord.com https://api.ayvo-home.eu; frame-ancestors 'none'; base-uri 'self'; form-action 'self' https://www.mollie.com
/team/*
  X-Robots-Tag: noindex
/bestellung/*
  X-Robots-Tag: noindex
`);
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\n  ✓ Test-Version gebaut: ${OUT}\n    ${data.products.length} Produkte, ${data.categories.length} Kategorien, ${copied} Bilder.\n    Team-Zugang: /team  ·  Passwort: ${DEMO_PASSWORD}\n    Jetzt den Ordner auf https://app.netlify.com/drop ziehen.\n`);
