'use strict';
/* =====================================================================
   AYVO Shop – HTTP-Anwendung (ohne Zusatzpakete)
   Öffentlich:  /            Shop (Startseite, Store, Produkte, Warenkorb, Kasse ...)
                /api/...     Shop-Daten, Preis prüfen, Bestellung absenden
   Geschützt:   /team        Team-Panel
                /api/team/.. nur mit gültiger Sitzung + CSRF-Token
   ===================================================================== */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Pricing = require('./pricing');
const auth = require('./auth');
const V = require('./validate');
const Pay = require('./payments');
const Extras = require('./extras');
const Legal = require('./legal');
const Notify = require('./notify');
const { createMollie } = require('./mollie');
const { createZentrale } = require('./zentrale');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary' };
const IMAGE_TYPES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
const MAX_UPLOAD = 8 * 1024 * 1024;
const SITE_PAGES = /^\/($|store(\/[\w-]+)?$|produkt\/[\w-]+$|warenkorb$|kasse$|bestellung\/[\w-]+$|ueber-ayvo$|hilfe$|kontakt$|suche$|rechtliches\/[\w-]+$|konto$|bestellstatus$|garantie$|kompatibel$|datenschutz-faq$|en(\/.*)?$)/;

/* 8.12: Was das zentrale Ayvo-Panel hier darf (Rolle Admin). Alles andere bleibt zu: Mitarbeiter, Passwörter,
   Zahlungsdaten, Mail-Schlüssel, Sicherung und Zurücksetzen gehen nur im Team-Panel des Shops selbst. */
const PANEL_DARF = [
  ['GET', /^\/(dashboard|sales|stats|shop|products|categories|orders|orders\/[\w-]+|messages|discounts|reviews|returns|audit)$/],
  ['PUT', /^\/(shop|(products|orders|messages|discounts|reviews|returns)\/[\w-]+)$/],
  ['POST', /^\/(products|products\/[\w-]+\/duplicate|discounts|orders\/[\w-]+\/(notes|tracking))$/],
  ['DELETE', /^\/discounts\/[\w-]+$/],
];

function createApp({ db, baseUrl = 'http://localhost:3000', log = console.log, mailer = null, mollie = undefined, demo = false, mailEnv = {}, panelKey = '' }) {
  const zentrale = createZentrale({ ziel: 'shop', schluessel: panelKey });
  const panelLimiter = auth.createLimiter({ max: 20, windowMs: 15 * 60e3 });
  const secureCookie = baseUrl.startsWith('https');
  // Version 6: Datenformat erweitern (Rabatte, Gutscheine, Konten …) – schadet nie, wenn schon da
  Extras.migrate(db.data);
  // Mollie: 'client' = Netlify-Funktion übernimmt (Browser-Version); sonst Schlüssel aus .env oder Team-Panel (nur Server)
  const mollieProvider = () => (mollie === 'client' ? null : mollie || createMollie((db.data.paymentSecrets.mollie || {}).apiKey));
  const mollieOn = () => mollie === 'client' || !!mollieProvider();
  Pay.setMollieApi(mollieOn());
  // Version 8.5: automatische Status-E-Mails (Resend aus .env oder EmailJS vom Server)
  const notifier = Notify.createNotifier({ db, env: mailEnv || {}, baseUrl, log });
  const extras = Extras.createExtras({ db, baseUrl, log, notifier, mollieClient: mollie === 'client', get mollie() { return mollieProvider(); } });
  const loginLimiter = auth.createLimiter({ max: 5, windowMs: 15 * 60e3 });
  const globalLoginLimiter = auth.createLimiter({ max: 30, windowMs: 15 * 60e3 });
  const orderLimiter = auth.createLimiter({ max: 10, windowMs: 60 * 60e3 });
  const contactLimiter = auth.createLimiter({ max: 5, windowMs: 60 * 60e3 });
  // 8.11: jeder Versuch zählt (auch ungültige und Honeypot), dazu eine Obergrenze für alle zusammen
  const contactTries = auth.createLimiter({ max: 6, windowMs: 10 * 60e3 });
  const contactAll = auth.createLimiter({ max: 100, windowMs: 60 * 60e3 });
  // 8.10: Falsche Rabatt-/Gutschein-Codes beim Bestellen zählen, Gesamt-Bremse gegen Überlastung
  const codeLimiter = auth.createLimiter({ max: 20, windowMs: 15 * 60e3 });
  const apiLimiter = auth.createLimiter({ max: 600, windowMs: 60e3 });
  const now = () => new Date().toISOString();

  /* ---------------- Helfer ---------------- */
  // YouTube/Vimeo lassen sich unter COEP nicht einbetten -> gibt es so ein Produktvideo, bleibt COEP im Shop aus
  const hasEmbed = () => db.data.products.some(p => p.status === 'published' && /(youtube\.com|youtu\.be|vimeo\.com)\//.test(p.video || ''));
  function headers(extra = {}) {
    return {
      ...(hasEmbed() ? {} : { 'Cross-Origin-Embedder-Policy': 'credentialless' }),   // Bilder von außen (Discord-Avatare) laden weiter, nur ohne Cookies
      'Cross-Origin-Resource-Policy': 'same-origin',
      ...(secureCookie ? { 'Strict-Transport-Security': 'max-age=31536000' } : {}),
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Permissions-Policy': 'geolocation=(), payment=(), usb=(), camera=(self), microphone=(self)',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'X-Frame-Options': 'DENY',
      'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob: https:; media-src 'self' blob: https:; frame-src https://www.youtube-nocookie.com https://player.vimeo.com; style-src 'self'; script-src 'self'; connect-src 'self' https://api.emailjs.com https://discord.com https://api.ayvo-home.eu; frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self' https://www.mollie.com",
      ...extra,
    };
  }
  function json(res, status, data, extra = {}) {
    res.writeHead(status, headers({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra }));
    res.end(JSON.stringify(data));
  }
  const fail = (res, status, error, extra) => json(res, status, { error }, extra);
  function readBody(req, limit = 1e6) {
    if (req.rohBody) return Promise.resolve(req.rohBody);
    return new Promise((resolve, reject) => {
      const chunks = []; let size = 0;
      req.on('data', c => { size += c.length; if (size > limit) { reject(new V.BadRequest('Anfrage ist zu groß.', 413)); req.destroy(); } else chunks.push(c); });
      req.on('end', () => resolve(Buffer.concat(chunks)));
      req.on('error', reject);
    });
  }
  async function readJson(req, limit) {
    if (!String(req.headers['content-type'] || '').startsWith('application/json')) throw new V.BadRequest('JSON erwartet.', 415);
    // Öffentliche Formulare brauchen nur wenig Platz, große Daten darf nur das Team schicken
    const buf = await readBody(req, limit || (/^\/api\/team\/(?!login)/.test(req.url) ? 1e6 : 100e3));
    let data; try { data = buf.length ? JSON.parse(buf.toString('utf8')) : {}; } catch { throw new V.BadRequest('Ungültiges JSON.'); }
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new V.BadRequest('Ungültiges JSON.');
    return data;
  }
  const decode = s => { try { return decodeURIComponent(s); } catch { return ''; } };
  const tokenOk = (o, t) => { const a = Buffer.from(String(t || '')), b = Buffer.from(String((o && o.viewToken) || '')); return b.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b); };
  const cookies = req => Object.fromEntries(String(req.headers.cookie || '').split(';').map(s => s.trim().split('=')).filter(p => p[0]).map(([k, ...v]) => [k, decode(v.join('='))]));
  const ip = req => auth.clientIp(req);
  const audit = (d, user, action, detail, ref = null) => { d.audit.push({ at: now(), user, action, detail, ref }); if (d.audit.length > 2000) d.audit.splice(0, d.audit.length - 2000); };
  // Secure auch dann, wenn BASE_URL fehlt, der Proxy aber https meldet
  const isHttps = req => secureCookie || /^https\b/i.test(String(req.headers['x-forwarded-proto'] || ''));
  const sessionCookie = (token, maxAge, secure) => `ayvo_team=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;

  /* ---------------- Öffentliche Darstellung ---------------- */
  const mediaUrl = id => { const m = db.data.media.find(x => x.id === id); return m ? `/uploads/${m.file}` : null; };
  function publicProduct(p) {
    const cat = db.data.categories.find(c => c.id === p.categoryId);
    return {
      id: p.id, slug: p.slug, name: p.name, short: p.short, description: p.description, price: p.price, comparePrice: p.comparePrice, currency: p.currency,
      category: cat ? { id: cat.id, name: cat.name, slug: cat.slug } : null, availability: p.availability,
      inStock: p.stock == null ? null : p.stock > 0, lowStock: p.stock != null && p.stock > 0 && p.stock <= 5,
      images: p.images.map(im => ({ url: mediaUrl(im.mediaId), alt: im.alt || p.name })).filter(i => i.url),
      features: p.features, specs: p.specs, inBox: p.inBox, faq: p.faq, related: p.related, groups: p.groups, visual: p.visual,
      seoTitle: p.seoTitle, seoDescription: p.seoDescription, devData: p.devData, video: p.video || '', giftCard: !!p.giftCard, en: p.en || null,
    };
  }
  const isBuyable = p => p.status === 'published' && p.availability !== 'out_of_stock' && p.availability !== 'coming_soon' && (p.stock == null || p.stock > 0);
  const publishedProducts = () => db.data.products.filter(p => p.status === 'published');
  // EmailJS: Service-ID, Template-ID und Public Key sind laut EmailJS zum Veröffentlichen gedacht (kein Geheimnis)
  // Version 8.6: Community-Zahlen von der Ayvo-API (zählt der Ayvo-Bot direkt im Discord)
  const STATS_DEFAULT = 'https://api.ayvo-home.eu/v1/public/stats';
  const statsUrl = () => { const u = ((db.data.settings.community || {}).statsUrl); return u === '' ? '' : (u || STATS_DEFAULT); };
  // Nur echte Internet-Adressen, keine Weiterleitungen: der Server darf nicht als Sprungbrett ins interne Netz dienen
  const urlOk = u => { try { const x = new URL(u); return x.protocol === 'https:' && /\.[a-z]{2,}$/i.test(x.hostname) && !/\.(local|internal|localhost|lan|home)$/i.test(x.hostname); } catch { return false; } };
  async function getJson(url) {
    const r = await fetch(url, { headers: { Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(5000) });
    if (!r.ok) throw new Error('Antwort ' + r.status);
    return r.json();
  }
  const count = v => (Number.isFinite(v) && v >= 0 ? Math.floor(v) : null);
  // Ergebnis 60 s merken; viele Besucher gleichzeitig = trotzdem nur EINE Abfrage
  function cached(ms, load) {
    let c = { key: null, at: 0, job: null };
    return key => { if (c.key !== key || Date.now() - c.at > ms) c = { key, at: Date.now(), job: load(key) }; return c.job; };
  }
  const loadStats = cached(60e3, async url => {
    if (!urlOk(url)) throw new Error('Statistik-Adresse nicht erlaubt');
    const j = await getJson(url);
    const data = { members: count(j.members), online: count(j.online), voice: count(j.voice), updatedAt: typeof j.updatedAt === 'string' ? j.updatedAt.slice(0, 40) : null };
    if (data.members == null && data.online == null) throw new Error('Statistik ohne Zahlen');
    return data;
  });
  async function communityStats() { const url = statsUrl(); return url ? loadStats(url) : null; }
  /* 8.10: Servername + Avatare holt der Server bei Discord. Die Server-ID steht damit nicht mehr in den Shop-Daten. */
  const loadWidget = cached(60e3, async id => {
    const w = await getJson(`https://discord.com/api/guilds/${id}/widget.json`);
    const https = u => (/^https:\/\/cdn\.discordapp\.com\//.test(String(u || '')) ? String(u).slice(0, 300) : '');
    return { name: typeof w.name === 'string' ? w.name.slice(0, 100) : '', online: count(w.presence_count), members: (Array.isArray(w.members) ? w.members : []).slice(0, 99).map(m => ({ n: String((m && m.username) || '').slice(0, 40), a: https(m && m.avatar_url) })) };
  });
  const loadInvite = cached(60e3, async code => {
    const x = await getJson(`https://discord.com/api/v10/invites/${encodeURIComponent(code)}?with_counts=true`);
    return { guild: String((x.guild && x.guild.id) || ''), total: count(x.approximate_member_count), online: count(x.approximate_presence_count) };
  });
  async function communityLive() {
    const c = db.data.settings.community || {}; const quiet = p => p.catch(() => null);
    const id = /^\d{17,20}$/.test(c.discordServerId || '') ? c.discordServerId : '';
    const code = (String(c.discordUrl || '').match(/(?:discord\.gg|discord\.com\/invite)\/([A-Za-z0-9-]{2,64})/i) || [])[1];
    const [s, w] = await Promise.all([quiet(communityStats()), id ? quiet(loadWidget(id)) : null]);
    if (!s && !w) return null;
    let total = s ? s.members : null, online = s ? s.online : w.online;
    if (!s && code) { const iv = await quiet(loadInvite(code)); if (iv && (!iv.guild || iv.guild === id)) { total = iv.total; if (online == null) online = iv.online; } }
    return { name: w ? w.name : '', total, online, voice: s ? s.voice : null, members: w ? w.members : [] };
  }
  const emailjsCfg = () => { const e = db.data.settings.emailjs || {}; return e.serviceId && e.templateId && e.publicKey ? { serviceId: e.serviceId, templateId: e.templateId, publicKey: e.publicKey } : null; };
  const deliveryCfg = () => ({ minDays: 3, maxDays: 7, note: '', ...(db.data.settings.delivery || {}) });
  /* 8.10: Nur was die Shop-Seite zum Anzeigen braucht. NICHT dabei: EmailJS-Daten, Mail-Texte, Bankdaten,
     Discord-Server-ID, interne Adressen, Kontaktdaten. Neues Feld hier = für JEDEN sichtbar, also vorher überlegen. */
  function shopStart() {
    const s = db.data.settings; const c = s.community || {};
    Pay.setMollieApi(mollieOn());
    return {
      previewBanner: s.previewBanner, vatRate: s.vatRate, shippingMethods: s.shippingMethods, paymentMethods: Pay.publicMethods(db.data.payment),
      home: publicHome(), launch: s.launch || { date: null, label: '' }, delivery: deliveryCfg(),
      community: { discordUrl: c.discordUrl || '', live: !!(statsUrl() || c.discordServerId), reviews: c.reviews || [] }, ...extras.publicExtras(),
    };
  }
  const LEGAL_KEYS = ['impressum', 'datenschutz', 'widerruf', 'versand', 'zahlung', 'agb'];
  const legalText = k => Legal.fillLegal((db.data.settings.legal || {})[k], (db.data.settings.shop || {}).company, ((db.data.settings.shop || {}).seo || {}).siteUrl || baseUrl);
  const contactInfo = () => { const c = db.data.settings.contact || {}; return { email: c.email || '', phone: c.phone || '', address: c.address || '' }; };
  /* EmailJS läuft im Browser des Kunden und braucht dafür seine IDs. Die gibt es nur noch zur eigenen,
     frischen Bestellung (mit Abruf-Token) und nur, solange die Bestätigung noch nicht raus ist. */
  function confirmCfg(o) {
    const ej = emailjsCfg();
    if (!ej || mailer || (o.mail && o.mail !== 'aus') || Date.now() - Date.parse(o.createdAt) > 60 * 60e3) return null;
    const T = (db.data.settings.shop || {}).mailTexts || {}; const mail = contactInfo().email;
    return { emailjs: ej, intro: T[o.paymentMethod === 'mollie' ? 'mollie' : o.type === 'bestellung' ? 'bestellung' : 'anfrage'] || '', replyTo: /^\[/.test(mail) ? '' : mail };
  }
  const HOME_SLOTS = ['hero', 'system', 'lifestyle'];
  const HOME_NAMES = { hero: 'Startseite: Titelbild', system: 'Startseite: Das AYVO System', lifestyle: 'Startseite: Lifestyle-Bild' };
  function publicHome() {
    const h = db.data.home || {};
    return Object.fromEntries(HOME_SLOTS.map(k => { const x = h[k] || {}; return [k, { ...x, image: x.mediaId ? mediaUrl(x.mediaId) : null }]; }));
  }
  const homeUses = id => HOME_SLOTS.filter(k => db.data.home?.[k]?.mediaId === id).map(k => ({ id: 'home-' + k, name: HOME_NAMES[k] }));

  /* Warenkorb prüfen: Preise IMMER vom Server */
  function quoteCart(items) {
    items = V.arr(items, 50, 'Warenkorb');
    const lines = []; const problems = [];
    for (const it of items) {
      if (!it || typeof it !== 'object') throw new V.BadRequest('Warenkorb ist ungültig.');
      const p = db.data.products.find(x => x.id === String(it.productId));
      const qty = Math.floor(Number(it.qty));
      if (!p || p.status !== 'published') { problems.push({ key: it.key, error: 'Dieses Produkt ist nicht mehr erhältlich.' }); continue; }
      if (!(qty >= 1 && qty <= 10)) { problems.push({ key: it.key, error: 'Menge muss zwischen 1 und 10 liegen.' }); continue; }
      if (!isBuyable(p)) { problems.push({ key: it.key, error: `${p.name} ist zurzeit nicht verfügbar.` }); continue; }
      if (p.stock != null && qty > p.stock) { problems.push({ key: it.key, error: `Von ${p.name} sind nur noch ${p.stock} Stück da.` }); continue; }
      const q = Pricing.quote(p, it.selection);
      if (!q.ok) { problems.push({ key: it.key, error: `${p.name}: ${q.errors.join(' ')}` }); continue; }
      lines.push({ key: Pricing.lineKey(p.id, q.selection), productId: p.id, slug: p.slug, name: p.name, visual: p.visual, image: p.images[0] ? mediaUrl(p.images[0].mediaId) : null, selection: q.selection, options: q.lines, base: q.base, unit: q.unit, qty, total: Pricing.round(q.unit * qty) });
    }
    const subtotal = Pricing.round(lines.reduce((s, l) => s + l.total, 0));
    return { lines, problems, subtotal };
  }

  /* ---------------- Statische Dateien ---------------- */
  function serveFile(res, file, { cache = 'no-cache', transform } = {}) {
    fs.readFile(file, (err, buf) => {
      if (err) return notFound(res);
      const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
      const body = transform ? transform(buf.toString('utf8')) : buf;
      // Bilder, Schrift, CSS dürfen auch andere *.ayvo-home.eu-Seiten nutzen, Seiten und API nicht
      res.writeHead(200, headers({ 'Content-Type': type, 'Cache-Control': cache, ...(type.startsWith('text/html') ? {} : { 'Cross-Origin-Resource-Policy': 'same-site' }) }));
      res.end(body);
    });
  }
  function notFound(res) {
    res.writeHead(404, headers({ 'Content-Type': 'text/html; charset=utf-8' }));
    res.end('<!doctype html><meta charset="utf-8"><title>Nicht gefunden – AYVO</title><link rel="stylesheet" href="/assets/store.css"><body class="page-404"><h1>Seite nicht gefunden</h1><p><a href="/">Zurück zu AYVO</a></p>');
  }
  const escHtml = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  /* Seitentitel und Beschreibung für Suchmaschinen und Link-Vorschauen */
  function seoFor(pathname) {
    let title = 'AYVO – Dein Zuhause. Auf einen Blick.';
    let noindex = false;
    let desc = 'AYVO ist das Smart-Home-System mit zentralem Bildschirm. Entdecke das AYVO Smart-Home-Display und passendes Zubehör.';
    const m = pathname.match(/^\/produkt\/([\w-]+)/);
    if (m) {
      const p = publishedProducts().find(x => x.slug === m[1]);
      if (p) { title = (p.seoTitle || p.name) + ' – AYVO'; desc = p.seoDescription || p.short || desc; }
    } else {
      // Eigene Titel + Beschreibungen je Seite (SEO: keine doppelten Beschreibungen)
      const PAGES = {
        '/store': ['Store – AYVO', 'Alle Produkte von AYVO: Smart-Home-Display, Wandhalterung, Standfuß, Sets und Gutscheinkarte.'],
        '/warenkorb': ['Warenkorb – AYVO', 'Dein Warenkorb bei AYVO.', true],
        '/kasse': ['Kasse – AYVO', 'Bestellung oder Anfrage bei AYVO abschließen.', true],
        '/konto': ['Mein Konto – AYVO', 'Bestellungen und Adressen in deinem AYVO-Konto.', true],
        '/bestellstatus': ['Bestellstatus – AYVO', 'Den Stand deiner AYVO-Bestellung mit Bestellnummer und E-Mail ansehen.', true],
        '/ueber-ayvo': ['Über AYVO', 'Wer hinter AYVO steht und warum wir ein ruhiges Smart-Home-Display bauen.'],
        '/hilfe': ['Hilfe & FAQ – AYVO', 'Antworten zu Lieferung, Montage, Zahlung, Versand und unterstützten Geräten.'],
        '/kontakt': ['Kontakt – AYVO', 'Schreib dem AYVO-Team eine Nachricht.'],
        '/kompatibel': ['Passt AYVO zu mir? – AYVO', 'Prüfe, welche Geräte du zu Hause hast und was davon bestätigt ist.'],
        '/garantie': ['Garantie registrieren – AYVO', 'Registriere die Garantie für dein AYVO-Gerät.'],
        '/datenschutz-faq': ['Datenschutz-FAQ – AYVO', 'Die wichtigsten Fragen zu Daten und Privatsphäre bei AYVO.'],
      };
      const key = Object.keys(PAGES).find(k => pathname === k || (k === '/store' && pathname.startsWith('/store')));
      if (key) { [title, desc] = PAGES[key]; noindex = !!PAGES[key][2]; }
      else if (pathname.startsWith('/rechtliches/')) { const n = { impressum: 'Impressum', datenschutz: 'Datenschutzerklärung', agb: 'AGB', widerruf: 'Widerrufsbelehrung', versand: 'Versand', zahlung: 'Zahlung' }[pathname.slice(13)]; if (n) { title = n + ' – AYVO'; desc = n + ' von AYVO.'; } }
      else if (pathname.startsWith('/bestellung/')) noindex = true;
    }
    return html => html.replace('<title>AYVO</title>', `<title>${escHtml(title)}</title>`)
      .replace('<!--SEO-->', `${noindex ? '<meta name="robots" content="noindex">\n' : ''}<meta name="description" content="${escHtml(desc)}">\n<meta property="og:title" content="${escHtml(title)}">\n<meta property="og:description" content="${escHtml(desc)}">\n<meta property="og:type" content="website">\n<meta property="og:site_name" content="AYVO">\n<meta property="og:image" content="${escHtml((db.data.settings.shop.seo.siteUrl || baseUrl).replace(/\/+$/, ''))}/assets/og.png">\n<meta name="twitter:card" content="summary_large_image">`);
  }

  /* ---------------- Team-Absicherung ---------------- */
  function requireTeam(req, res, { allowMustChange = false } = {}) {
    const token = cookies(req).ayvo_team;
    const s = auth.getSession(db, token);
    if (!s) { fail(res, 401, 'Bitte melde dich an.'); return null; }
    if (req.method !== 'GET' && req.headers['x-ayvo-csrf'] !== s.session.csrf) { fail(res, 403, 'Sicherheitsprüfung fehlgeschlagen. Bitte Seite neu laden.'); return null; }
    if (s.user.mustChangePassword && !allowMustChange) { fail(res, 403, 'Bitte ändere zuerst das Start-Passwort.'); return null; }
    return { ...s, token };
  }

  /* ---------------- Zentrales Panel (8.12) ---------------- */
  async function panelZugang(req, res, p) {
    const key = ip(req);
    if (panelLimiter.blocked(key)) { fail(res, 429, 'Zu viele ungültige Anfragen.'); return null; }
    req.rohBody = await readBody(req);
    const z = zentrale.pruefe(req, req.rohBody);
    if (!z) { panelLimiter.hit(key); fail(res, 401, 'Die Unterschrift vom zentralen Panel stimmt nicht.'); return null; }
    if (!PANEL_DARF.some(([m, re]) => m === req.method && re.test(p.slice('/api/team'.length)))) { fail(res, 403, 'Das geht nur direkt im Team-Panel des Shops.'); return null; }
    return { user: { id: 'zentrale', username: 'zentrale:' + z.nutzer, role: 'admin' }, session: {}, token: null };
  }
  /* Knopf "Öffnen" im Panel: gültiges Ticket = Inhaber-Sitzung für 1 Stunde */
  async function panelTicket(req, res) {
    const key = ip(req);
    if (panelLimiter.blocked(key)) return fail(res, 429, 'Zu viele Versuche.');
    const b = new URLSearchParams((await readBody(req, 5000)).toString('utf8'));
    const z = zentrale.pruefeTicket(b.get('ticket'));
    const owner = db.data.users.find(u => u.role === 'owner');
    if (!z || !owner) { panelLimiter.hit(key); return fail(res, 403, 'Der Link ist abgelaufen. Bitte im zentralen Panel noch einmal auf Öffnen klicken.'); }
    const { token } = auth.createSession(db, owner.id, 1);
    db.tx(d => audit(d, 'zentrale:' + z.nutzer, 'login', 'Über das zentrale Panel angemeldet'));
    // Eigene Seite statt 302: erst die Weiterleitung von hier aus schickt das SameSite=Strict-Cookie mit
    res.writeHead(200, headers({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Set-Cookie': sessionCookie(token, 3600, isHttps(req)) }));
    res.end('<!doctype html><html lang="de"><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=/team/"><title>AYVO</title><p>Du wirst angemeldet. <a href="/team/">Weiter</a></p></html>');
  }

  /* =====================================================================
     ROUTER
     ===================================================================== */
  async function handle(req, res) {
    // Kaputte Adressen (z. B. „//“) haben bis 8.9 den ganzen Server beendet
    let url; try { url = new URL(req.url, 'http://x'); } catch { return fail(res, 400, 'Ungültige Adresse.'); }
    const p = url.pathname;
    const M = req.method;
    try {
      if (p.startsWith('/api/')) {
        const who = ip(req);
        // Ohne echte Besucher-Adresse (lokal oder Proxy meldet nichts) würde die Bremse alle gemeinsam treffen
        if (!auth.isPrivateIp(who)) { if (apiLimiter.blocked(who)) return fail(res, 429, 'Zu viele Anfragen. Bitte kurz warten.', { 'Retry-After': '60' }); apiLimiter.hit(who); }
        // Fremde Websites dürfen im Namen eines Besuchers nichts auslösen
        const from = req.headers['sec-fetch-site'];
        if (M !== 'GET' && M !== 'HEAD' && p !== '/api/mollie/webhook' && from && from !== 'same-origin' && from !== 'none') return fail(res, 403, 'Anfrage von einer fremden Seite abgelehnt.');
      }
      /* ---------- Öffentliche API ---------- */
      if (p === '/api/health') return json(res, 200, { ok: true, ayvo: true });
      // 8.10: /api/settings gibt es nicht mehr (404). Der Shop bekommt nur noch das Nötigste, und die Adresse
      // lässt sich nicht einfach im Browser öffnen. Rechtstexte und Kontakt kommen erst, wenn jemand die Seite öffnet.
      if (p.startsWith('/api/shop/') && M === 'GET' && !['document', 'iframe'].includes(req.headers['sec-fetch-dest'])) {
        const key = p.slice('/api/shop/'.length);
        if (key === 'start') { const ps = shopStart(); if (ps.maintenance && auth.getSession(db, cookies(req).ayvo_team)) ps.teamView = true; return json(res, 200, ps); }
        if (key === 'kontakt') return json(res, 200, contactInfo());
        if (LEGAL_KEYS.includes(key)) return json(res, 200, { text: legalText(key) });
      }
      if (p === '/api/categories' && M === 'GET') {
        const counts = {}; publishedProducts().forEach(x => { counts[x.categoryId] = (counts[x.categoryId] || 0) + 1; });
        return json(res, 200, db.data.categories.filter(c => c.published).sort((a, b) => a.sort - b.sort).map(c => ({ id: c.id, name: c.name, slug: c.slug, description: c.description, image: c.imageMediaId ? mediaUrl(c.imageMediaId) : null, count: counts[c.id] || 0 })));
      }
      if (p === '/api/products' && M === 'GET') {
        const q = (url.searchParams.get('q') || '').toLowerCase().trim();
        let list = publishedProducts().map(publicProduct);
        if (q) list = list.filter(x => [x.name, x.short, x.description, x.category?.name].join(' ').toLowerCase().includes(q));
        return json(res, 200, list);
      }
      let m;
      if ((m = p.match(/^\/api\/products\/([\w-]+)$/)) && M === 'GET') {
        let prod = publishedProducts().find(x => x.slug === m[1] || x.id === m[1]);
        // Vorschau für Entwürfe: nur mit gültiger Team-Sitzung
        if (!prod && url.searchParams.get('preview') === '1' && auth.getSession(db, cookies(req).ayvo_team)) prod = db.data.products.find(x => x.slug === m[1] || x.id === m[1]);
        return prod ? json(res, 200, { ...publicProduct(prod), preview: prod.status !== 'published' }) : fail(res, 404, 'Produkt nicht gefunden.');
      }
      if (p === '/api/cart/quote' && M === 'POST') {
        const body = await readJson(req);
        return json(res, 200, quoteCart(body.items));
      }
      if (p === '/api/orders' && M === 'POST') return await createOrder(req, res);
      if ((m = p.match(/^\/api\/orders\/([\w-]+)$/)) && M === 'GET') {
        // Bestätigungsseite: nur mit geheimem Abruf-Token aus der Bestellung
        const o = db.data.orders.find(x => x.number === m[1]);
        const t = url.searchParams.get('t') || '';
        if (!tokenOk(o, t)) return fail(res, 404, 'Bestellung nicht gefunden.');
        const ex = await extras.orderView(o); const o2 = db.data.orders.find(x => x.id === o.id) || o;
        return json(res, 200, { number: o2.number, createdAt: o2.createdAt, items: o2.items, subtotal: o2.subtotal, shipping: o2.shipping, total: o2.total, paymentStatus: o2.paymentStatus, firstName: o2.customer.firstName, type: o2.type || 'anfrage', paymentLabel: o2.paymentLabel || 'Unverbindliche Anfrage', bank: o2.bank || null, delivery: o2.delivery || null, gift: o2.gift || null, mail: o2.mail || 'aus', email: o2.customer.email.replace(/^(.)[^@]*(@.*)$/, '$1•••$2'), ...ex, paymentMethod: o2.paymentMethod || 'anfrage', confirm: confirmCfg(o2) });
      }
      if ((m = p.match(/^\/api\/orders\/([\w-]+)\/mail$/)) && M === 'POST') {
        // Der Browser meldet, ob die EmailJS-Bestätigung rausging (nur mit Abruf-Token, nur einmal)
        const b = await readJson(req);
        const o = db.data.orders.find(x => x.number === m[1]);
        const t = String(b.t || '');
        if (!tokenOk(o, t)) return fail(res, 404, 'Bestellung nicht gefunden.');
        const state = b.state === 'gesendet' ? 'gesendet' : 'fehler';
        if (!o.mail || o.mail === 'aus') db.tx(d => { const x = d.orders.find(y => y.id === o.id); x.mail = state; x.history.push({ at: now(), by: 'System', change: state === 'gesendet' ? 'Bestätigung per E-Mail gesendet (EmailJS)' : 'Bestätigungs-E-Mail (EmailJS) fehlgeschlagen' }); });
        return json(res, 200, { ok: true });
      }
      if (p.startsWith('/api/') && await extras.publicRoutes({ p, M, req, res, url, json, fail, readJson, readBody, ip: ip(req), cookies: cookies(req), quoteCart, isPage: x => SITE_PAGES.test(x), secure: isHttps(req) })) return;
      if (p === '/api/community/stats' && M === 'GET') {
        try { const s = await communityStats(); return s ? json(res, 200, s, { 'Cache-Control': 'public, max-age=60' }) : fail(res, 404, 'Keine Statistik eingerichtet.'); }
        catch (e) { return fail(res, 502, 'Statistik gerade nicht erreichbar.'); }
      }
      if (p === '/api/community/live' && M === 'GET') {
        const s = await communityLive(); return s ? json(res, 200, s, { 'Cache-Control': 'public, max-age=60' }) : fail(res, 404, 'Gerade keine Daten.');
      }
      if (p === '/api/contact' && M === 'POST') {
        const tooMany = () => contactLimiter.blocked(ip(req)) || contactTries.blocked(ip(req)) || contactAll.blocked('all');
        const stop = () => fail(res, 429, 'Zu viele Nachrichten. Bitte später erneut versuchen.', { 'Retry-After': '600' });
        if (tooMany()) return stop();
        const b = await readJson(req);
        if (tooMany()) return stop();
        contactTries.hit(ip(req));
        if (b.website) return fail(res, 400, 'Nachricht abgelehnt. Bitte lade die Seite neu und versuche es noch einmal.'); // Honeypot: das Feld sehen nur Bots
        const msg = { id: crypto.randomUUID(), at: now(), name: V.str(b.name, 100, { required: true, name: 'Name' }), email: V.email(b.email), message: V.str(b.message, 3000, { required: true, name: 'Nachricht' }), read: false };
        contactLimiter.hit(ip(req)); contactAll.hit('all');
        db.tx(d => { d.messages.unshift(msg); d.messages = d.messages.slice(0, 500); });
        notifier.fire(notifier.send('team_nachricht', { msg }));
        return json(res, 200, { ok: true });
      }

      /* ---------- Team: Login / Logout / Ich ---------- */
      if (p === '/api/team/login' && M === 'POST') {
        const key = ip(req);
        if (loginLimiter.blocked(key) || globalLoginLimiter.blocked('all')) return fail(res, 429, `Zu viele Fehlversuche. Bitte in ${Math.ceil(loginLimiter.retryAfter(key) / 60) || 15} Minuten erneut versuchen.`, { 'Retry-After': String(loginLimiter.retryAfter(key) || 900) });
        const b = await readJson(req);
        // Version 6: mehrere Mitarbeiter. Ohne Benutzernamen = Inhaber-Zugang (wie bisher)
        const uname = String(b.username || '').trim().toLowerCase();
        const user = uname ? db.data.users.find(u => u.username === uname) : (db.data.users.find(u => u.role === 'owner') || db.data.users[0]);
        if (!db.data.users.length) return fail(res, 503, 'Der Team-Zugang ist noch nicht eingerichtet. Siehe README: INITIAL_TEAM_PASSWORD.');
        // Noch einmal prüfen: viele Anfragen gleichzeitig dürfen die Bremse nicht umgehen
        if (loginLimiter.blocked(key) || globalLoginLimiter.blocked('all')) return fail(res, 429, 'Zu viele Fehlversuche. Bitte in 15 Minuten erneut versuchen.', { 'Retry-After': '900' });
        const ok = auth.verifyLogin(String(b.password || '').slice(0, 500), user);
        if (!ok) {
          loginLimiter.hit(key); globalLoginLimiter.hit('all');
          db.tx(d => audit(d, 'unbekannt', 'login.fehlgeschlagen', `IP ${key}`));
          await new Promise(r => setTimeout(r, 400));
          return fail(res, 401, uname ? 'Benutzername oder Passwort ist falsch.' : 'Das Passwort ist falsch.');
        }
        loginLimiter.reset(key);
        const { token, csrf } = auth.createSession(db, user.id);
        db.tx(d => audit(d, user.username, 'login', 'Angemeldet'));
        return json(res, 200, { ok: true, csrf, mustChangePassword: user.mustChangePassword }, { 'Set-Cookie': sessionCookie(token, auth.SESSION_HOURS * 3600, isHttps(req)) });
      }
      if (p === '/api/team/logout' && M === 'POST') {
        const s = requireTeam(req, res, { allowMustChange: true }); if (!s) return;
        auth.destroySession(db, s.token);
        return json(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie('', 0, isHttps(req)) });
      }
      if (p === '/api/team/me' && M === 'GET') {
        const s = auth.getSession(db, cookies(req).ayvo_team);
        if (!s) return json(res, 200, { loggedIn: false, setupDone: db.data.users.length > 0 });
        return json(res, 200, { loggedIn: true, csrf: s.session.csrf, mustChangePassword: s.user.mustChangePassword, username: s.user.username, role: s.user.role, roleLabel: (Extras.ROLES[s.user.role] || {}).label || s.user.role });
      }
      if (p === '/api/team/password' && M === 'POST') {
        const s = requireTeam(req, res, { allowMustChange: true }); if (!s) return;
        const key = 'pw:' + ip(req);
        if (loginLimiter.blocked(key)) return fail(res, 429, 'Zu viele Fehlversuche. Bitte später erneut versuchen.');
        const b = await readJson(req);
        if (loginLimiter.blocked(key)) return fail(res, 429, 'Zu viele Fehlversuche. Bitte später erneut versuchen.');
        if (!auth.verifyPassword(String(b.current || ''), s.user.passwordHash)) { loginLimiter.hit(key); return fail(res, 400, 'Das aktuelle Passwort ist falsch.'); }
        if (String(b.next) !== String(b.confirm)) return fail(res, 400, 'Die neuen Passwörter stimmen nicht überein.');
        const probs = auth.passwordProblems(b.next);
        if (probs.length) return fail(res, 400, 'Das neue Passwort braucht ' + probs.join(' und ') + '.');
        if (auth.verifyPassword(String(b.next), s.user.passwordHash)) return fail(res, 400, 'Das neue Passwort muss sich vom alten unterscheiden.');
        db.tx(d => {
          const u = d.users.find(x => x.id === s.user.id);
          u.passwordHash = auth.hashPassword(String(b.next)); u.mustChangePassword = false; u.passwordChangedAt = now();
          audit(d, u.username, 'passwort.geaendert', 'Team-Passwort geändert, andere Sitzungen beendet');
        });
        auth.destroyAllSessions(db, s.user.id, s.token);   // alle anderen Geräte abmelden
        return json(res, 200, { ok: true });
      }
      if (p === '/api/team/sessions/logout-all' && M === 'POST') {
        const s = requireTeam(req, res); if (!s) return;
        auth.destroyAllSessions(db, s.user.id, s.token);
        db.tx(d => audit(d, s.user.username, 'sitzungen.beendet', 'Alle anderen Sitzungen beendet'));
        return json(res, 200, { ok: true });
      }

      /* ---------- Team: geschützte API ---------- */
      if (p.startsWith('/api/team/')) {
        const s = zentrale.gemeint(req) ? await panelZugang(req, res, p) : requireTeam(req, res); if (!s) return;
        return await teamApi(req, res, url, s);
      }
      if (p.startsWith('/api/')) return fail(res, 404, 'Nicht gefunden.');

      if (p === '/team/zentrale' && M === 'POST') return await panelTicket(req, res);

      /* ---------- Dateien ---------- */
      if (M !== 'GET' && M !== 'HEAD') return fail(res, 405, 'Methode nicht erlaubt.');
      if ((m = p.match(/^\/uploads\/([\w-]+\.(?:jpg|png|webp))$/))) return serveFile(res, path.join(db.uploadsDir, m[1]), { cache: 'public, max-age=31536000, immutable' });
      if (p === '/shared/pricing.js') return serveFile(res, path.join(__dirname, 'pricing.js'));
      if (p === '/team' || p === '/team/') return serveFile(res, path.join(PUBLIC_DIR, 'team', 'index.html'));
      if (p.startsWith('/team/') || p.startsWith('/assets/') || p.startsWith('/vendor/')) {
        const file = path.normalize(path.join(PUBLIC_DIR, p));
        if (!file.startsWith(PUBLIC_DIR + path.sep)) return notFound(res);
        return serveFile(res, file, { cache: p.startsWith('/vendor/') ? 'public, max-age=86400' : 'no-cache' });
      }
      if (p === '/favicon.ico') return serveFile(res, path.join(PUBLIC_DIR, 'assets', 'favicon.svg'));
      // Version 6: Google-Shopping-Feed, Sitemap, robots.txt
      const site = () => (db.data.settings.shop.seo.siteUrl || baseUrl).replace(/\/+$/, '');
      if (p === '/feed.xml') { res.writeHead(200, headers({ 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'no-cache' })); return res.end(extras.feedXml(site(), mediaUrl)); }
      if (p === '/sitemap.xml') { res.writeHead(200, headers({ 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'no-cache' })); return res.end(extras.sitemapXml(site())); }
      if (p === '/robots.txt') { res.writeHead(200, headers({ 'Content-Type': 'text/plain; charset=utf-8' })); return res.end(`User-agent: *\nDisallow: /team\nDisallow: /api/\nDisallow: /kasse\nDisallow: /konto\nSitemap: ${site()}/sitemap.xml\n`); }
      if (SITE_PAGES.test(p)) return serveFile(res, path.join(PUBLIC_DIR, 'index.html'), { transform: seoFor(p) });
      return notFound(res);
    } catch (e) {
      if (e instanceof V.BadRequest) return fail(res, e.status, e.message);
      log('Fehler:', e && e.stack || e);
      return fail(res, 500, 'Da ist etwas schiefgelaufen. Bitte versuche es erneut.');
    }
  }

  /* =====================================================================
     BESTELLUNG (Anfrage) – Preise werden hier neu berechnet
     ===================================================================== */
  async function createOrder(req, res) {
    if (orderLimiter.blocked(ip(req))) return fail(res, 429, 'Zu viele Bestellungen in kurzer Zeit. Bitte später erneut versuchen.');
    extras.orderGate();   // Bestell-Schalter im Team-Panel
    Pay.setMollieApi(mollieOn());
    const b = await readJson(req);
    const key = V.str(b.idempotencyKey, 80, { required: true, name: 'Bestell-Schlüssel' });
    const dup = db.data.orders.find(o => o.idempotencyKey === key);
    // Den Abruf-Link gibt es nur zurück, wenn es wirklich dieselbe Person ist
    if (dup && String((b.customer || {}).email || '').trim().toLowerCase() !== dup.customer.email.toLowerCase()) throw new V.BadRequest('Bitte lade die Seite neu und versuche es noch einmal.', 409);
    if (dup) return json(res, 200, { number: dup.number, viewToken: dup.viewToken, duplicate: true }); // doppeltes Absenden

    if (!b.acceptTerms) throw new V.BadRequest('Bitte bestätige die Hinweise zur Anfrage.');
    const c = b.customer || {};
    const customer = {
      firstName: V.str(c.firstName, 80, { required: true, name: 'Vorname' }),
      lastName: V.str(c.lastName, 80, { required: true, name: 'Nachname' }),
      email: V.email(c.email),
      phone: V.str(c.phone, 40, { name: 'Telefon' }),
    };
    const addr = (a, name) => ({
      street: V.str(a?.street, 120, { required: true, name: `${name}: Straße` }),
      zip: V.str(a?.zip, 12, { required: true, name: `${name}: PLZ` }),
      city: V.str(a?.city, 80, { required: true, name: `${name}: Ort` }),
      country: V.str(a?.country || 'Deutschland', 60, { name: `${name}: Land` }),
      company: V.str(a?.company, 100, { name: `${name}: Firma` }),
    });
    const billing = addr(b.billing, 'Rechnungsadresse');
    const shippingAddress = b.shippingSame !== false ? null : addr(b.shippingAddress, 'Lieferadresse');
    const method = db.data.settings.shippingMethods.find(x => x.id === b.shippingMethod);
    if (!method) throw new V.BadRequest('Bitte eine Versandart wählen.');
    const note = V.str(b.note, 1000, { name: 'Anmerkung' });
    // Geschenk-Option (kostenlos): Verpackung + Grußkarte
    const gift = b.gift && b.gift.wrap ? { wrap: true, message: V.str(b.gift.message, 300, { name: 'Grußkarte' }) } : null;
    const payMethod = b.paymentMethod || Pay.availableMethods(db.data.payment)[0];
    if (!Pay.availableMethods(db.data.payment).includes(payMethod)) throw new V.BadRequest('Diese Zahlungsart ist nicht verfügbar. Bitte eine andere wählen.');
    const provider = Pay.METHOD_INFO[payMethod];
    const bankSnap = payMethod === 'vorkasse' ? Pay.publicMethods(db.data.payment, { withBank: true }).find(x => x.id === 'vorkasse').bank : null;

    const cart = quoteCart(b.items);
    if (cart.problems.length) return json(res, 409, { error: 'Dein Warenkorb hat sich geändert. Bitte prüfe ihn noch einmal.', problems: cart.problems });
    if (!cart.lines.length) throw new V.BadRequest('Dein Warenkorb ist leer.');
    // Version 6: Rabattcode, Sets, Vorbestell-Bonus, Gutscheinkarte – alles vom Server gerechnet
    if (orderLimiter.blocked(ip(req))) return fail(res, 429, 'Zu viele Bestellungen in kurzer Zeit. Bitte später erneut versuchen.');
    if ((b.discountCode || b.giftCode) && codeLimiter.blocked(ip(req))) return fail(res, 429, 'Zu viele falsche Codes. Bitte später erneut versuchen.');
    let priced;
    try { priced = extras.priceCart(cart, { method, code: b.discountCode, giftCode: b.giftCode, email: customer.email }); }
    catch (e) { if (e instanceof V.BadRequest) codeLimiter.hit(ip(req)); throw e; }
    const shipping = priced.shipping;
    const total = priced.total;
    if (payMethod === 'mollie' && total < 1) throw new V.BadRequest('Online-Zahlung geht ab 1 €. Bitte eine andere Zahlungsart wählen.');
    if (b.giftCode && priced.total === 0 && payMethod === 'mollie') throw new V.BadRequest('Die Gutscheinkarte deckt alles ab. Bitte „Vorkasse“ oder „Anfrage“ wählen.');
    // Preis-Check: Hat der Browser einen anderen Gesamtpreis gesehen? Dann nicht still weitermachen.
    if (b.expectedTotal != null && Math.abs(Number(b.expectedTotal) - total) > 0.005) return json(res, 409, { error: 'Die Preise haben sich geändert. Bitte prüfe deine Bestellung noch einmal.', total });
    const account = (() => { try { const t = cookies(req).ayvo_kunde; if (!t) return null; const h = crypto.createHash('sha256').update(String(t)).digest('hex'); const s = db.data.customerSessions.find(x => x.id === h && x.expiresAt > Date.now()); return s ? s.customerId : null; } catch { return null; } })();

    let order;
    db.tx(d => {
      // Lagerbestand prüfen und abziehen (in derselben Transaktion)
      for (const l of cart.lines) {
        const prod = d.products.find(x => x.id === l.productId);
        if (prod.stock != null) {
          const want = cart.lines.filter(x => x.productId === prod.id).reduce((s, x) => s + x.qty, 0);
          if (want > prod.stock) throw new V.BadRequest(`Von ${prod.name} sind nur noch ${prod.stock} Stück da.`, 409);
        }
      }
      for (const l of cart.lines) { const prod = d.products.find(x => x.id === l.productId); if (prod.stock != null) prod.stock -= l.qty; }
      d.counters.order += 1;
      const number = `AY-${new Date().getFullYear()}-${String(d.counters.order).padStart(5, '0')}`;
      order = {
        id: crypto.randomUUID(), number, idempotencyKey: key, viewToken: crypto.randomBytes(18).toString('base64url'), createdAt: now(), updatedAt: now(),
        type: provider.orderType, customer, billing, shippingAddress, shippingMethod: { id: method.id, label: method.label },
        items: cart.lines.map(l => ({ productId: l.productId, name: l.name, options: l.options, base: l.base, unit: l.unit, qty: l.qty, total: l.total })),
        subtotal: cart.subtotal, shipping, total, currency: 'EUR', vatRate: d.settings.vatRate,
        reductions: priced.reductions, discount: priced.discount ? { code: priced.discount.code, label: priced.discount.label } : null, giftUsed: priced.gift ? { code: priced.giftCard.code, amount: priced.gift } : null, accountId: account, notes: [], tracking: null,
        paymentMethod: payMethod, paymentLabel: provider.label, bank: bankSnap, paymentStatus: provider.initialPaymentStatus, status: 'neu', note, gift,
        delivery: Pricing.deliveryWindow(deliveryCfg(), (d.settings.launch || {}).date, new Date()), mail: mailer ? 'wird gesendet' : 'aus',
        history: [{ at: now(), by: 'Kunde', change: payMethod === 'vorkasse' ? 'Bestellung eingegangen (Vorkasse, Zahlung offen)' : 'Anfrage eingegangen' }],
      };
      // Gutscheinkarte einlösen (Guthaben abziehen) und gekaufte Gutscheinkarten anlegen
      if (priced.gift) { const g = d.giftcards.find(x => x.code === priced.giftCard.code); g.balance = Pricing.round(g.balance - priced.gift); g.uses = g.uses || []; g.uses.push({ at: now(), order: number, amount: priced.gift }); }
      if (total === 0 && payMethod !== 'anfrage') order.paymentStatus = 'bezahlt';
      d.orders.unshift(order);
      Extras.issueGiftcards(d, order);
      audit(d, 'shop', 'bestellung.neu', `${payMethod === 'vorkasse' ? 'Bestellung (Vorkasse)' : 'Anfrage'} ${number} eingegangen (${total.toFixed(2)} €)`, order.id);
    });
    orderLimiter.hit(ip(req));
    // Team bekommt eine Nachricht über die neue Bestellung (im Hintergrund)
    notifier.fire(notifier.orderMail(order.id, 'team_bestellung'));
    // Bestellbestätigung per E-Mail (nur wenn eingerichtet). Ein Fehler hier stoppt die Bestellung nie.
    if (mailer) {
      let state = 'gesendet';
      try { await mailer(order, { shopName: 'Ayvo', contactEmail: /^\[/.test(db.data.settings.contact.email) ? '' : db.data.settings.contact.email }); }
      catch (e) { state = 'fehler'; log('E-Mail-Versand fehlgeschlagen:', e.message); }
      db.tx(d => { const o = d.orders.find(x => x.id === order.id); if (o) { o.mail = state; o.history.push({ at: now(), by: 'System', change: state === 'gesendet' ? 'Bestätigung per E-Mail gesendet' : 'Bestätigungs-E-Mail fehlgeschlagen' }); } });
      order.mail = state;
    }
    // Mollie: Zahlung starten und den Kunden zur Mollie-Seite schicken
    let checkoutUrl = null, mollieClient = false, payError = null;
    if (payMethod === 'mollie' && order.paymentStatus !== 'bezahlt') {
      const mm = db.data.payment.mollie || {};
      if (mm.mode === 'link') checkoutUrl = null; // Zahlungslink: Kunde bezahlt auf der Danke-Seite
      else if (mollie === 'client') mollieClient = true;
      else { try { checkoutUrl = await extras.mollieStart(order); } catch (e) { log('Mollie:', e.message); payError = 'Mollie ist gerade nicht erreichbar. Du kannst auf der nächsten Seite erneut bezahlen.'; } }
    }
    return json(res, 201, { number: order.number, viewToken: order.viewToken, mail: order.mail, checkoutUrl, mollieClient, payError });
  }

  /* =====================================================================
     TEAM-API
     ===================================================================== */
  async function teamApi(req, res, url, s) {
    const p = url.pathname.slice('/api/team'.length);
    const M = req.method;
    const who = s.user.username;
    let m;
    if (!Extras.allowed(s.user.role, p, M)) return fail(res, 403, 'Dafür hat deine Rolle keine Berechtigung.');
    if (await extras.teamRoutes({ p, M, req, res, url, json, fail, readJson, user: s.user, demo }, who)) return;

    /* --- Übersicht --- */
    if (p === '/dashboard' && M === 'GET') {
      const d = db.data;
      const orders = d.orders.filter(o => o.status !== 'storniert');
      return json(res, 200, {
        published: d.products.filter(x => x.status === 'published').length,
        drafts: d.products.filter(x => x.status === 'draft').length,
        archived: d.products.filter(x => x.status === 'archived').length,
        orders: d.orders.length,
        newOrders: d.orders.filter(o => o.status === 'neu').length,
        volume: Pricing.round(orders.reduce((a, o) => a + o.total, 0)),
        paid: Pricing.round(orders.filter(o => o.paymentStatus === 'bezahlt').reduce((a, o) => a + o.total, 0)),
        openPayments: orders.filter(o => o.paymentStatus === 'offen').length,
        openAmount: Pricing.round(orders.filter(o => o.paymentStatus === 'offen').reduce((a, o) => a + o.total, 0)),
        paymentAvailable: Pay.availableMethods(d.payment).map(k => Pay.METHOD_INFO[k].label),
        lowStock: d.products.filter(x => x.stock != null && x.stock <= ((d.settings.shop || {}).lowStockAt ?? 5)).map(x => ({ id: x.id, name: x.name, stock: x.stock })),
        unreadMessages: d.messages.filter(x => !x.read).length,
        devProducts: d.products.filter(x => x.devData).length,
        recentOrders: d.orders.slice(0, 5).map(o => ({ id: o.id, number: o.number, createdAt: o.createdAt, total: o.total, status: o.status, paymentStatus: o.paymentStatus, name: o.customer.firstName + ' ' + o.customer.lastName })),
      });
    }

    /* --- Produkte --- */
    if (p === '/products' && M === 'GET') return json(res, 200, db.data.products.map(x => ({ ...x, imageUrls: x.images.map(i => mediaUrl(i.mediaId)) })));
    if (p === '/products' && M === 'POST') {
      const b = await readJson(req);
      const clean = V.cleanProduct({ status: 'draft', ...b }, { db });
      const prod = { id: crypto.randomUUID(), createdAt: now(), updatedAt: now(), ...clean };
      db.tx(d => { d.products.push(prod); audit(d, who, 'produkt.neu', `„${prod.name}“ angelegt`, prod.id); });
      return json(res, 201, prod);
    }
    if ((m = p.match(/^\/products\/([\w-]+)$/))) {
      const prod = db.data.products.find(x => x.id === m[1]);
      if (!prod) return fail(res, 404, 'Produkt nicht gefunden.');
      if (M === 'GET') return json(res, 200, { ...prod, imageUrls: prod.images.map(i => mediaUrl(i.mediaId)) });
      if (M === 'PUT') {
        const b = await readJson(req);
        if (b.updatedAt && b.updatedAt !== prod.updatedAt) return fail(res, 409, 'Jemand hat dieses Produkt inzwischen geändert. Bitte neu laden.');
        const clean = V.cleanProduct(b, { db, existing: prod });
        const statusChanged = clean.status !== prod.status;
        db.tx(d => {
          const x = d.products.find(y => y.id === prod.id);
          Object.assign(x, clean, { updatedAt: now() });
          audit(d, who, statusChanged ? 'produkt.status' : 'produkt.geaendert', statusChanged ? `„${x.name}“ → ${clean.status}` : `„${x.name}“ gespeichert`, x.id);
        });
        return json(res, 200, db.data.products.find(y => y.id === prod.id));
      }
      if (M === 'DELETE') {
        db.tx(d => {
          d.products = d.products.filter(y => y.id !== prod.id);
          d.products.forEach(y => { y.related = y.related.filter(r => r !== prod.id); });
          audit(d, who, 'produkt.geloescht', `„${prod.name}“ gelöscht`, prod.id);
        });
        return json(res, 200, { ok: true });
      }
    }
    if ((m = p.match(/^\/products\/([\w-]+)\/duplicate$/)) && M === 'POST') {
      const prod = db.data.products.find(x => x.id === m[1]);
      if (!prod) return fail(res, 404, 'Produkt nicht gefunden.');
      const copy = JSON.parse(JSON.stringify(prod));
      // neue IDs für Gruppen/Optionen, Abhängigkeiten umschreiben
      const map = {};
      copy.groups.forEach(g => { g.id = crypto.randomUUID(); g.options.forEach(o => { const n = crypto.randomUUID(); map[o.id] = n; o.id = n; }); });
      copy.groups.forEach(g => g.options.forEach(o => { o.requires = o.requires.map(r => map[r]).filter(Boolean); }));
      let slug = prod.slug + '-kopie'; let i = 2; while (db.data.products.some(x => x.slug === slug)) slug = `${prod.slug}-kopie-${i++}`;
      Object.assign(copy, { id: crypto.randomUUID(), name: prod.name + ' (Kopie)', slug, status: 'draft', createdAt: now(), updatedAt: now() });
      db.tx(d => { d.products.push(copy); audit(d, who, 'produkt.dupliziert', `„${prod.name}“ dupliziert`, copy.id); });
      return json(res, 201, copy);
    }

    /* --- Kategorien --- */
    if (p === '/categories' && M === 'GET') return json(res, 200, db.data.categories.slice().sort((a, b) => a.sort - b.sort).map(c => ({ ...c, productCount: db.data.products.filter(x => x.categoryId === c.id).length, imageUrl: c.imageMediaId ? mediaUrl(c.imageMediaId) : null })));
    if (p === '/categories' && M === 'POST') {
      const b = await readJson(req);
      const c = { id: crypto.randomUUID(), createdAt: now(), updatedAt: now(), ...V.cleanCategory(b, { db }) };
      db.tx(d => { d.categories.push(c); audit(d, who, 'kategorie.neu', `„${c.name}“ angelegt`, c.id); });
      return json(res, 201, c);
    }
    if ((m = p.match(/^\/categories\/([\w-]+)$/))) {
      const c = db.data.categories.find(x => x.id === m[1]);
      if (!c) return fail(res, 404, 'Kategorie nicht gefunden.');
      if (M === 'PUT') {
        const b = await readJson(req);
        const clean = V.cleanCategory(b, { db, existing: c });
        db.tx(d => { Object.assign(d.categories.find(x => x.id === c.id), clean, { updatedAt: now() }); audit(d, who, 'kategorie.geaendert', `„${clean.name}“ gespeichert`, c.id); });
        return json(res, 200, db.data.categories.find(x => x.id === c.id));
      }
      if (M === 'DELETE') {
        const moveTo = url.searchParams.get('moveTo');
        const assigned = db.data.products.filter(x => x.categoryId === c.id);
        if (assigned.length && !moveTo) return fail(res, 409, `In dieser Kategorie sind noch ${assigned.length} Produkte. Wähle eine neue Kategorie für sie.`);
        if (moveTo && (moveTo === c.id || !db.data.categories.some(x => x.id === moveTo))) return fail(res, 400, 'Ziel-Kategorie ist ungültig.');
        db.tx(d => {
          d.products.forEach(x => { if (x.categoryId === c.id) x.categoryId = moveTo; });
          d.categories = d.categories.filter(x => x.id !== c.id);
          audit(d, who, 'kategorie.geloescht', `„${c.name}“ gelöscht${assigned.length ? `, ${assigned.length} Produkte verschoben` : ''}`, c.id);
        });
        return json(res, 200, { ok: true });
      }
    }

    /* --- Medien / Bilder --- */
    if (p === '/media' && M === 'GET') {
      return json(res, 200, db.data.media.map(x => ({ ...x, url: `/uploads/${x.file}`, usedBy: db.data.products.filter(pr => pr.images.some(i => i.mediaId === x.id)).map(pr => ({ id: pr.id, name: pr.name })).concat(homeUses(x.id)) })));
    }
    if (p === '/media' && M === 'POST') {
      const type = String(req.headers['content-type'] || '').split(';')[0];
      if (!IMAGE_TYPES[type]) return fail(res, 415, 'Ungültiges Dateiformat. Erlaubt sind JPG, PNG und WebP.');
      const len = Number(req.headers['content-length'] || 0);
      if (len > MAX_UPLOAD) return fail(res, 413, 'Das Bild ist zu groß (max. 8 MB).');
      const buf = await readBody(req, MAX_UPLOAD);
      if (!buf.length) return fail(res, 400, 'Leere Datei.');
      // Echten Dateiinhalt prüfen (nicht nur den Dateinamen)
      const magic = type === 'image/jpeg' ? buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff
        : type === 'image/png' ? buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
          : buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP';
      if (!magic) return fail(res, 415, 'Die Datei ist kein gültiges Bild.');
      const fileId = crypto.randomUUID();
      const file = fileId + IMAGE_TYPES[type];
      fs.writeFileSync(path.join(db.uploadsDir, file), buf);
      const media = {
        id: fileId, file, mime: type, size: buf.length, createdAt: now(),
        originalName: V.str(decode(url.searchParams.get('name') || ''), 120, { name: 'Dateiname' }).replace(/[^\w .-]/g, ''),
        alt: V.str(decode(url.searchParams.get('alt') || ''), 200, { name: 'Alternativtext' }),
        width: Number(url.searchParams.get('w')) || null, height: Number(url.searchParams.get('h')) || null,
      };
      db.tx(d => { d.media.push(media); audit(d, who, 'bild.hochgeladen', `${media.originalName || file} (${Math.round(buf.length / 1024)} KB)`, media.id); });
      return json(res, 201, { ...media, url: `/uploads/${file}` });
    }
    if ((m = p.match(/^\/media\/([\w-]+)$/))) {
      const media = db.data.media.find(x => x.id === m[1]);
      if (!media) return fail(res, 404, 'Bild nicht gefunden.');
      if (M === 'PUT') {
        const b = await readJson(req);
        db.tx(d => { d.media.find(x => x.id === media.id).alt = V.str(b.alt, 200, { name: 'Alternativtext' }); });
        return json(res, 200, { ok: true });
      }
      if (M === 'DELETE') {
        const used = db.data.products.filter(pr => pr.images.some(i => i.mediaId === media.id)).map(pr => ({ name: pr.name })).concat(homeUses(media.id));
        if (used.length && url.searchParams.get('force') !== '1') return fail(res, 409, `Das Bild wird noch benutzt von: ${used.map(u => u.name).join(', ')}.`);
        db.tx(d => {
          d.products.forEach(pr => { pr.images = pr.images.filter(i => i.mediaId !== media.id); });
          d.categories.forEach(c => { if (c.imageMediaId === media.id) c.imageMediaId = null; });
          HOME_SLOTS.forEach(k => { if (d.home?.[k]?.mediaId === media.id) d.home[k].mediaId = null; });
          d.media = d.media.filter(x => x.id !== media.id);
          audit(d, who, 'bild.geloescht', media.originalName || media.file, media.id);
        });
        fs.rm(path.join(db.uploadsDir, media.file), { force: true }, () => {});
        return json(res, 200, { ok: true });
      }
    }

    /* --- Bestellungen --- */
    if (p === '/orders' && M === 'GET') {
      const q = (url.searchParams.get('q') || '').toLowerCase();
      const st = url.searchParams.get('status') || '';
      const pay = url.searchParams.get('pay') || '';
      const sort = url.searchParams.get('sort') || 'neueste';
      let list = db.data.orders.filter(o => (!st || o.status === st) && (!pay || o.paymentStatus === pay) && (!q || [o.number, o.customer.email, o.customer.lastName, o.customer.firstName].join(' ').toLowerCase().includes(q)));
      list = list.slice().sort(sort === 'aelteste' ? (a, b) => a.createdAt.localeCompare(b.createdAt) : sort === 'betrag' ? (a, b) => b.total - a.total : (a, b) => b.createdAt.localeCompare(a.createdAt));
      return json(res, 200, list.map(o => ({ id: o.id, number: o.number, createdAt: o.createdAt, name: `${o.customer.firstName} ${o.customer.lastName}`, email: o.customer.email, total: o.total, status: o.status, paymentStatus: o.paymentStatus, paymentLabel: o.paymentLabel || 'Unverbindliche Anfrage', type: o.type || 'anfrage', items: o.items.reduce((a, i) => a + i.qty, 0) })));
    }
    if ((m = p.match(/^\/orders\/([\w-]+)$/))) {
      const o = db.data.orders.find(x => x.id === m[1]);
      if (!o) return fail(res, 404, 'Bestellung nicht gefunden.');
      if (M === 'GET') { const { idempotencyKey, viewToken, ...rest } = o; return json(res, 200, rest); }
      if (M === 'PUT') {
        const b = await readJson(req);
        const changes = [];
        const before = { status: o.status, paymentStatus: o.paymentStatus };
        db.tx(d => {
          const x = d.orders.find(y => y.id === o.id);
          if (b.status && b.status !== x.status) { V.oneOf(b.status, V.ORDER_STATUS, 'Bestellstatus'); changes.push(`Bestellstatus: ${x.status} → ${b.status}`); x.status = b.status; }
          if (b.paymentStatus && b.paymentStatus !== x.paymentStatus) { V.oneOf(b.paymentStatus, V.PAYMENT_STATUS, 'Zahlungsstatus'); changes.push(`Zahlungsstatus: ${x.paymentStatus} → ${b.paymentStatus}`); x.paymentStatus = b.paymentStatus; }
          if (b.internalNote != null) { const n = V.str(b.internalNote, 2000, { name: 'Interne Notiz' }); if (n !== (x.internalNote || '')) { x.internalNote = n; changes.push('Interne Notiz geändert'); } }
          if (!changes.length) return;
          if (b.paymentStatus === 'bezahlt') { const n = Extras.activateOrderGiftcards(d, x); if (n) changes.push(`${n} Gutscheinkarte(n) aktiviert`); }
          x.updatedAt = now();
          x.history.push(...changes.map(c => ({ at: now(), by: who, change: c })));
          audit(d, who, 'bestellung.geaendert', `${x.number}: ${changes.join(', ')}`, x.id);
        });
        // Automatische Kunden-E-Mails bei Statuswechsel (nur einmal pro Art, im Hintergrund)
        const after = db.data.orders.find(x => x.id === o.id);
        if (after.status !== before.status && ['versendet', 'storniert'].includes(after.status)) notifier.fire(notifier.orderMail(o.id, after.status));
        if (after.paymentStatus !== before.paymentStatus && ['bezahlt', 'erstattet'].includes(after.paymentStatus)) notifier.fire(notifier.orderMail(o.id, after.paymentStatus));
        return json(res, 200, { ok: true, changes });
      }
    }

    /* --- Nachrichten (Kontaktformular) --- */
    if (p === '/messages' && M === 'GET') return json(res, 200, db.data.messages);
    if ((m = p.match(/^\/messages\/([\w-]+)$/)) && M === 'PUT') {
      db.tx(d => { const x = d.messages.find(y => y.id === m[1]); if (x) x.read = true; });
      return json(res, 200, { ok: true });
    }

    /* --- Zahlung --- */
    if (p === '/payment' && M === 'GET') return json(res, 200, Pay.teamView(db.data.payment, db.data.paymentSecrets));
    if (p === '/payment' && M === 'PUT') {
      const b = await readJson(req);
      const { cfg, secrets } = Pay.cleanPayment(b, db.data.paymentSecrets);
      db.tx(d => { d.payment = cfg; d.paymentSecrets = secrets; audit(d, who, 'zahlung.geaendert', `Zahlungsarten gespeichert (verfügbar: ${Pay.availableMethods(cfg).join(', ')})`); });
      return json(res, 200, Pay.teamView(db.data.payment, db.data.paymentSecrets));
    }

    /* --- Startseite (Bilder + Texte) --- */
    if (p === '/home' && M === 'GET') return json(res, 200, publicHome());
    if (p === '/home' && M === 'PUT') {
      const b = await readJson(req);
      const clean = {};
      for (const k of HOME_SLOTS) {
        const x = b[k] || {};
        const mediaId = x.mediaId ? String(x.mediaId) : null;
        if (mediaId && !db.data.media.some(mm => mm.id === mediaId)) throw new V.BadRequest('Das gewählte Bild gibt es nicht mehr.');
        clean[k] = {
          mediaId, alt: V.str(x.alt, 200, { name: 'Alternativtext' }), focus: V.oneOf(x.focus || 'center', ['center', 'top', 'bottom', 'left', 'right'], 'Bildausschnitt'),
          eyebrow: V.str(x.eyebrow, 60, { name: 'Überzeile' }), title1: V.str(x.title1, 80, { name: 'Überschrift' }), title2: V.str(x.title2, 80, { name: 'Überschrift Zeile 2' }), text: V.str(x.text, 400, { name: 'Text' }),
        };
        if (mediaId && !clean[k].alt) throw new V.BadRequest(`Bitte einen Alternativtext für „${HOME_NAMES[k]}“ eintragen (was ist auf dem Bild zu sehen?).`);
      }
      db.tx(d => { d.home = clean; audit(d, who, 'startseite.geaendert', 'Startseite gespeichert'); });
      return json(res, 200, publicHome());
    }

    /* --- E-Mail-Bestätigung: Status + Test-Mail (Schlüssel steht nur in .env, nie im Browser) --- */
    if (p === '/mail' && M === 'GET') return json(res, 200, { active: !!mailer, where: 'server' });
    if (p === '/mail/test' && M === 'POST') {
      if (!mailer) return fail(res, 400, 'E-Mail ist nicht eingerichtet. Trage RESEND_API_KEY und MAIL_FROM in .env ein und starte den Shop neu.');
      const b = await readJson(req);
      const to = V.email(b.to);
      const demo = { number: 'AY-2026-00000', type: 'anfrage', customer: { firstName: 'Team', email: to }, billing: { street: 'Musterstraße 1', zip: '12345', city: 'Musterstadt', country: 'Deutschland' }, items: [{ qty: 1, name: 'Test-Artikel', total: 0, options: [] }], shipping: 0, total: 0, delivery: Pricing.deliveryWindow(deliveryCfg(), null, new Date()) };
      try { await mailer(demo, { test: true }); } catch (e) { log('Test-Mail fehlgeschlagen:', e.message); return fail(res, 502, 'Test-Mail fehlgeschlagen: ' + e.message); }
      db.tx(d => audit(d, who, 'mail.test', 'Test-Mail an ' + to + ' gesendet'));
      return json(res, 200, { ok: true });
    }

    /* --- Rechtstexte, wie Besucher sie sehen (Firmendaten eingesetzt) --- */
    if (p === '/legal-view' && M === 'GET') return json(res, 200, Object.fromEntries(LEGAL_KEYS.map(k => [k, legalText(k)])));

    /* --- Einstellungen --- */
    if (p === '/settings' && M === 'GET') return json(res, 200, db.data.settings);
    if (p === '/settings' && M === 'PUT') {
      const b = await readJson(req);
      const legalKeys = ['impressum', 'datenschutz', 'widerruf', 'versand', 'zahlung', 'agb'];
      const clean = {
        previewBanner: V.str(b.previewBanner, 300, { name: 'Hinweis-Banner' }),
        currency: 'EUR',
        vatRate: V.num(b.vatRate, { name: 'MwSt.-Satz', max: 30 }),
        pricesIncludeVat: true,
        paymentProvider: 'none',
        shippingMethods: V.arr(b.shippingMethods, 10, 'Versandarten').map(x => ({
          id: V.slugify(x.id || x.label) || crypto.randomUUID().slice(0, 8), label: V.str(x.label, 80, { required: true, name: 'Versandart' }),
          price: V.num(x.price, { name: 'Versandkosten', max: 1000 }), freeFrom: V.num(x.freeFrom, { name: 'Versandkostenfrei ab', max: 100000, nullable: true }),
        })),
        contact: { email: V.str(b.contact?.email, 200, { name: 'E-Mail' }), phone: V.str(b.contact?.phone, 200, { name: 'Telefon' }), address: V.str(b.contact?.address, 400, { name: 'Adresse' }) },
        legal: Object.fromEntries(legalKeys.map(k => [k, V.str(b.legal?.[k], 20000, { name: 'Rechtstext' })])),
        // Lieferzeit in Werktagen (für Danke-Seite + E-Mail)
        delivery: (() => { const mn = Math.max(0, Math.min(90, Math.floor(+b.delivery?.minDays || 0))); const mx = Math.max(mn, Math.min(120, Math.floor(+b.delivery?.maxDays || mn))); return { minDays: mn, maxDays: mx, note: V.str(b.delivery?.note, 200, { name: 'Lieferhinweis' }) }; })(),
        // EmailJS (Bestellbestätigung direkt aus der Website)
        emailjs: (() => { const id = (v, n) => { const x = V.str(v, 64, { name: n }); if (x && !/^[\w-]+$/.test(x)) throw new V.BadRequest(`${n}: nur Buchstaben, Zahlen, - und _`); return x; }; return { serviceId: id(b.emailjs?.serviceId, 'Service-ID'), templateId: id(b.emailjs?.templateId, 'Template-ID'), publicKey: id(b.emailjs?.publicKey, 'Public Key') }; })(),
        // Verkaufsstart (für den Countdown) – leer = "Termin folgt"
        launch: { date: /^\d{4}-\d{2}-\d{2}$/.test(String(b.launch?.date || '')) ? b.launch.date : null, label: V.str(b.launch?.label, 120, { name: 'Start-Text' }) },
        // Community: Discord-Link + echte Kundenstimmen (nur was das Team selbst einträgt)
        community: {
          discordUrl: /^https:\/\/(discord\.gg|discord\.com)\//.test(String(b.community?.discordUrl || '')) ? String(b.community.discordUrl).slice(0, 200) : '',
          // v8: Server-ID für die Live-Mitgliederzahl (Discord-Widget muss im Server eingeschaltet sein)
          statsUrl: (() => { const u = String(b.community?.statsUrl ?? STATS_DEFAULT).trim(); if (u && (!urlOk(u) || !/^https:\/\/[\w.-]+(:\d+)?\/[\w./?=&-]*$/.test(u))) throw new V.BadRequest('Statistik-Adresse bitte so: https://api.ayvo-home.eu/v1/public/stats'); return u.slice(0, 200); })(),
          discordServerId: /^\d{17,20}$/.test(String(b.community?.discordServerId || '').trim()) ? String(b.community.discordServerId).trim() : '',
          reviews: V.arr(b.community?.reviews || [], 30, 'Kundenstimmen').map(r => ({ name: V.str(r.name, 60, { required: true, name: 'Name' }), text: V.str(r.text, 400, { required: true, name: 'Text' }), stars: Math.max(1, Math.min(5, Math.round(Number(r.stars) || 5))) })),
        },
      };
      if (!clean.shippingMethods.length) throw new V.BadRequest('Mindestens eine Versandart wird gebraucht.');
      db.tx(d => { d.settings = { ...d.settings, ...clean }; audit(d, who, 'einstellungen.geaendert', 'Shop-Einstellungen gespeichert'); });
      return json(res, 200, clean);
    }

    /* --- Protokoll --- */
    if (p === '/audit' && M === 'GET') return json(res, 200, db.data.audit.slice(-300).reverse());

    return fail(res, 404, 'Nicht gefunden.');
  }

  return { handle };
}

module.exports = { createApp };
