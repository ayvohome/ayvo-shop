'use strict';
/* =====================================================================
   AYVO Shop – Version 6: Zusatz-Funktionen (Server-Teil)
   Rabattcodes, Sets, Vorbestell-Bonus, Gutscheinkarten, Bestell-Schalter,
   Kundenkonto mit Adressen + Bestellhistorie, Status-Seite mit
   Sendungsnummer, Bewertungen (nur nach Kauf), Retouren, Garantie,
   „Benachrichtige mich“, Besucher-Statistik ohne Cookies, Mitarbeiter-
   Rollen, Notizen, Mail-Texte, Shopping-Feed/Sitemap, Mollie.

   Wird von app.js eingebunden. Läuft im Node-Server UND (Netlify/HTML)
   im Browser – darum nur Module, die es dort auch gibt.
   ===================================================================== */
const crypto = require('crypto');
const V = require('./validate');
const Pricing = require('./pricing');
const Offers = require('./offers');
const auth = require('./auth');

const now = () => new Date().toISOString();
const PLACE = 'Bitte im Team-Panel eintragen';

/* ---------------- Standardwerte + Migration ---------------- */
function defaultShop() {
  return {
    ordersOpen: false,
    maintenance: { enabled: false, text: 'Wir bauen gerade um und sind gleich wieder da.', until: '', label: 'Update' },
    company: { firma: '', strasse: '', ort: '', telefon: '', email: '', register: '', ustid: '', verantwortlich: '', hoster: '' },
    closedText: 'Der Verkauf ist noch nicht freigeschaltet. Du kannst dich in die Warteliste eintragen – wir sagen dir Bescheid.',
    demoNotice: { enabled: false, text: 'Alle Bilder sind Demo-Darstellungen. Das echte Produkt kann anders aussehen.' },
    announce: { enabled: false, text: '', link: '' },
    preorderBonus: { enabled: false, percent: 10, limit: 100, label: 'Vorbestell-Bonus für die ersten 100' },
    lowStockAt: 5,
    cookieBanner: true,
    mailTexts: {
      bestellung: 'vielen Dank für deine Bestellung! Wir haben sie erhalten und bearbeiten sie jetzt.',
      anfrage: 'vielen Dank für deine Anfrage! Sie ist bei uns angekommen. Es wurde nichts bezahlt – wir melden uns mit allen Details.',
      mollie: 'vielen Dank für deine Bestellung! Sobald deine Zahlung bei Mollie bestätigt ist, geht es los.',
      versand: 'gute Nachrichten: Deine Bestellung ist unterwegs!',
      bezahlt: 'wir haben deine Zahlung erhalten. Jetzt machen wir deine Bestellung fertig.',
      zahlung_fehlgeschlagen: 'Deine Bestellung ist noch da – du kannst einfach noch einmal bezahlen.',
      storniert: 'deine Bestellung wurde storniert.',
    },
    autoMails: require('./notify').defaults(),
    compat: [
      { name: 'Home Assistant', status: 'ja', note: 'AYVO ist als Oberfläche für Home Assistant gedacht.' },
      ...['Philips Hue', 'IKEA Smart Home', 'Matter', 'Zigbee', 'Amazon Alexa', 'Google Home', 'Apple Home'].map(name => ({ name, status: 'unklar', note: 'Noch nicht bestätigt – das Team trägt es hier ein, sobald es getestet ist.' })),
    ],
    seo: { siteUrl: '', description: 'AYVO – das Smart-Home-Display für dein Zuhause. Alles auf einen Blick.' },
    privacyFaq: [
      { q: 'Läuft AYVO lokal?', a: 'AYVO ist als Oberfläche für Home Assistant gedacht und soll in deinem Heimnetz laufen. Welche Funktionen eine Internetverbindung brauchen, steht auf der Produktseite. (Bitte im Team-Panel prüfen und anpassen.)' },
      { q: 'Werden meine Daten verkauft?', a: 'Nein. Der Shop nutzt keine Werbe- oder Tracking-Cookies. Die Besucher-Statistik zählt nur Seitenaufrufe, ohne Cookies und ohne IP-Adresse.' },
    ],
  };
}
function migrate(d) {
  for (const k of ['discounts', 'bundles', 'giftcards', 'notify', 'reviews', 'returns', 'warranty', 'serials', 'customers', 'customerSessions', 'events']) if (!Array.isArray(d[k])) d[k] = [];
  if (!d.stats || typeof d.stats !== 'object') d.stats = { days: {} };
  d.settings = d.settings || {};
  // alter Vorschau-Text passt nicht mehr, sobald echt bezahlt wird
  if (/^Vorschau-Shop: Alle Produkte, Preise und Angaben sind Beispieldaten/.test(d.settings.previewBanner || '')) d.settings.previewBanner = 'Alle Bilder sind Demo-Darstellungen. Das echte Produkt kann anders aussehen.';
  const def = defaultShop();
  d.settings.shop = { ...def, ...(d.settings.shop || {}) };
  d.settings.shop.mailTexts = { ...def.mailTexts, ...(d.settings.shop.mailTexts || {}) };
  d.settings.shop.company = { ...def.company, ...(d.settings.shop.company || {}) };
  { const a = d.settings.shop.autoMails || {}; d.settings.shop.autoMails = { ...def.autoMails, ...a, on: { ...def.autoMails.on, ...(a.on || {}) } }; }
  if (!d.mailSecrets || typeof d.mailSecrets !== 'object') d.mailSecrets = {};
  // Version 6: nur noch Versand – Abholung entfällt
  if (Array.isArray(d.settings.shippingMethods)) {
    const keep = d.settings.shippingMethods.filter(m => !/abhol/i.test(m.id + ' ' + m.label));
    if (keep.length) d.settings.shippingMethods = keep;
  }
  if (d.payment && !d.payment.mollie) d.payment.mollie = { enabled: false, mode: 'api', link: '', methods: 'PayPal, Kreditkarte, Apple Pay, Klarna, SEPA' };
  for (const o of d.orders || []) { if (!Array.isArray(o.notes)) o.notes = o.internalNote ? [{ at: o.updatedAt || o.createdAt, by: 'Team', text: o.internalNote }] : []; }
  for (const u of d.users || []) if (!u.role) u.role = 'owner';
  // Version 8: neue Ausführung „Sand“ einmalig bei allen Produkten mit Farbauswahl ergänzen.
  // Läuft nur einmal (Merker in d.migrations) – wer Sand danach löscht, bekommt es nicht zurück.
  d.migrations = d.migrations && typeof d.migrations === 'object' ? d.migrations : {};
  if (!d.migrations.sand) {
    for (const p of d.products || []) for (const g of p.groups || []) {
      if (g.visualRole !== 'body' || !Array.isArray(g.options) || g.options.some(o => /^sand$/i.test(o.label || ''))) continue;
      g.options.push({ id: crypto.randomUUID(), label: 'Sand', description: 'Warmes, helles Beige. Passt zu Holz und hellen Wänden.', price: 0, available: true, isDefault: false, hex: '#c2a37a', requires: [] });
    }
    d.migrations.sand = true;
  }
  // Version 8.4 (Release): Demo-Hinweise einmalig ausschalten, Beispieldaten-Markierung weg,
  // Farben Weiß/Sand an Davids Blender-Materialien (Kreideweiß/Sand) angleichen
  if (!d.migrations.release) {
    if (/Demo-Darstellungen|Beispieldaten/.test(d.settings.previewBanner || '')) d.settings.previewBanner = '';
    if (d.settings.demoNotice) d.settings.demoNotice.enabled = false;
    for (const p of d.products || []) {
      p.devData = false;
      for (const g of p.groups || []) if (g.visualRole === 'body') for (const o of g.options || []) {
        if (/^sand$/i.test(o.label) && o.hex === '#cdb999') o.hex = '#c2a37a';
        if (/^wei(ß|ss)$/i.test(o.label) && o.hex === '#ecebe6') o.hex = '#e9e6df';
      }
    }
    d.migrations.release = true;
  }
  // Version 8.3: echte Rechtstexte + Kontakt statt Platzhalter/Vorlagen (nur wo noch nichts Eigenes steht)
  const { RECHTSTEXTE, KONTAKT } = require('./rechtstexte');
  const leer = v => !v || /^\[Platzhalter|\[Bitte eintragen|\{\{/.test(String(v));
  d.settings.legal = d.settings.legal || {};
  for (const k of Object.keys(RECHTSTEXTE)) if (leer(d.settings.legal[k])) d.settings.legal[k] = RECHTSTEXTE[k];
  d.settings.contact = d.settings.contact || {};
  if (leer(d.settings.contact.email)) d.settings.contact.email = KONTAKT.email;
  if (leer(d.settings.contact.address)) d.settings.contact.address = KONTAKT.address;
  if (/^\[Platzhalter/.test(d.settings.contact.phone || '')) d.settings.contact.phone = '';
}

/* ---------------- Rollen ---------------- */
const ROLES = {
  owner: { label: 'Inhaber', all: true },
  admin: { label: 'Admin', all: true },
  // Kundenservice: Bestellungen, Nachrichten, Retouren, Garantie, Bewertungen bearbeiten – Shop-Inhalte nur ansehen
  support: { label: 'Kundenservice', write: [/^\/orders/, /^\/messages/, /^\/returns/, /^\/warranty/, /^\/reviews/, /^\/notify/],
    read: [/^\/dashboard$/, /^\/products/, /^\/categories$/, /^\/media$/, /^\/settings$/, /^\/payment$/, /^\/giftcards$/, /^\/sales$/, /^\/discounts$/] },
  // Redaktion: Produkte, Kategorien, Bilder, Startseite, Bewertungen – keine Bestellungen/Kundendaten
  redaktion: { label: 'Redaktion', write: [/^\/products/, /^\/categories/, /^\/media/, /^\/home/, /^\/reviews/, /^\/events/],
    read: [/^\/dashboard$/, /^\/settings$/, /^\/payment$/, /^\/stats$/, /^\/bundles$/] },
};
function allowed(role, p, method) {
  const r = ROLES[role] || ROLES.support;
  if (r.all) return true;
  if (r.write.some(re => re.test(p))) return true;
  return method === 'GET' && r.read.some(re => re.test(p));
}

/* ---------------- Hilfen ---------------- */
const tokenOk = (o, t) => { t = String(t || ''); return !!(o && o.viewToken && t.length === o.viewToken.length && crypto.timingSafeEqual(Buffer.from(t), Buffer.from(o.viewToken))); };
const codeGen = (prefix, n = 10) => { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; const b = crypto.randomBytes(n); let s = ''; for (let i = 0; i < n; i++) s += A[b[i] % A.length]; return prefix + s.replace(/(.{4})(?=.)/g, '$1-'); };
const day = () => Offers.today();
const lc = s => String(s || '').trim().toLowerCase();

function discountUsage(d, code, email) {
  const c = Offers.normCode(code);
  const used = d.orders.filter(o => o.status !== 'storniert' && o.discount && o.discount.code === c);
  return { total: used.length, byCustomer: email ? used.filter(o => lc(o.customer.email) === lc(email)).length : 0 };
}
function preorderUsed(d) { return d.orders.filter(o => o.status !== 'storniert' && (o.reductions || []).some(r => r.kind === 'vorbestellung')).length; }
function findDiscount(d, code) { const c = Offers.normCode(code); return c ? d.discounts.find(x => x.code === c) : null; }
function findGift(d, code) { const c = Offers.normCode(code); return c ? d.giftcards.find(x => x.code === c) : null; }

/* Preis inklusive aller Angebote. cart = quoteCart-Ergebnis (Preise vom Server). */
function priceCart(d, cart, { method, code, giftCode, email, strictCode = true }) {
  const products = d.products;
  const lines = cart.lines.map(l => ({ ...l, preorder: (products.find(p => p.id === l.productId) || {}).availability === 'preorder' }));
  const bundles = Offers.bundleDiscounts(lines, d.bundles);
  const afterBundles = Offers.round(cart.subtotal - bundles.reduce((s, b) => s + b.amount, 0));
  const pre = Offers.preorderBonus(d.settings.shop.preorderBonus, lines, preorderUsed(d));
  const base = Offers.round(afterBundles - (pre ? Math.min(afterBundles, pre.amount) : 0));
  let discount = null, codeError = null, giftError = null, gift = null;
  if (code) {
    const disc = findDiscount(d, code);
    const chk = Offers.checkDiscount(disc, base, disc ? discountUsage(d, disc.code, email) : null);
    if (chk.ok) discount = disc; else codeError = chk.error;
    if (!chk.ok && strictCode) throw new V.BadRequest(chk.error);
  }
  if (giftCode) {
    gift = findGift(d, giftCode);
    if (!gift) giftError = 'Diese Gutscheinkarte gibt es nicht.';
    else if (!gift.active) giftError = 'Diese Gutscheinkarte ist noch nicht aktiviert (wird nach Zahlungseingang freigeschaltet).';
    else if (!(gift.balance > 0)) giftError = 'Auf dieser Gutscheinkarte ist kein Guthaben mehr.';
    else if (gift.expiresAt && day() > gift.expiresAt) giftError = 'Diese Gutscheinkarte ist abgelaufen.';
    if (giftError) { if (strictCode) throw new V.BadRequest(giftError); gift = null; }
  }
  const sum = Offers.summary({ lines, subtotal: cart.subtotal, shipMethod: method, shippingCost: Pricing.shippingCost, bundles, preorder: pre, discount, giftBalance: gift ? gift.balance : 0 });
  return { ...sum, discount: discount ? { code: discount.code, label: Offers.label(discount) } : null, giftCard: gift ? { code: gift.code, balance: gift.balance } : null, codeError, giftError };
}

/* ---------------- Gutscheinkarten aus einer Bestellung ---------------- */
function issueGiftcards(d, order) {
  for (const it of order.items) {
    const p = d.products.find(x => x.id === it.productId);
    if (!p || !p.giftCard) continue;
    for (let i = 0; i < it.qty; i++) d.giftcards.unshift({ id: crypto.randomUUID(), code: codeGen('AYVO-', 12), value: it.unit, balance: it.unit, active: order.paymentStatus === 'bezahlt', orderNumber: order.number, createdAt: now(), expiresAt: null, note: `Gekauft mit ${order.number}`, uses: [] });
  }
}
function activateOrderGiftcards(d, order) {
  let n = 0; for (const g of d.giftcards) if (g.orderNumber === order.number && !g.active && !g.blocked) { g.active = true; n++; }
  return n;
}

/* ---------------- Shop-Daten zum Veröffentlichen (Netlify) ----------------
   Alles, was ALLE Besucher sehen sollen (Produkte, Texte, Rabattcodes, Zahlungs-Einstellungen …).
   NICHT dabei: Bestellungen, Kundendaten, Nachrichten, Protokoll, geheime Schlüssel. */
const PRIVATE_KEYS = ['orders', 'messages', 'audit', 'sessions', 'customers', 'customerSessions', 'notify', 'returns', 'warranty', 'stats', 'paymentSecrets', 'mailSecrets', 'idempotency', 'startHashApplied', 'serials'];
function exportData(d) {
  const out = {};
  for (const [k, v] of Object.entries(d)) if (!PRIVATE_KEYS.includes(k)) out[k] = JSON.parse(JSON.stringify(v));
  out.reviews = (d.reviews || []).filter(r => r.status === 'ok').map(r => ({ ...r, orderNumber: '' }));
  out.giftcards = (d.giftcards || []).map(g => ({ ...g, uses: [] }));
  out.orders = []; out.messages = []; out.audit = []; out.sessions = []; out.customers = []; out.customerSessions = []; out.notify = []; out.returns = []; out.warranty = []; out.stats = { days: {} }; out.paymentSecrets = {}; out.mailSecrets = {};
  out.publishedAt = new Date().toISOString();
  return out;
}

/* ---------------- Statistik (ohne Cookies, ohne IP) ---------------- */
function hit(d, path) {
  const k = day(); const s = d.stats.days[k] = d.stats.days[k] || { views: 0, paths: {} };
  s.views++; const p = String(path || '/').replace(/[?#].*$/, '').replace(/\/(produkt|bestellung)\/[\w-]+/, (m, a) => a === 'bestellung' ? '/bestellung/…' : m).slice(0, 80) || '/';
  if (Object.keys(s.paths).length < 200 || s.paths[p]) s.paths[p] = (s.paths[p] || 0) + 1;
  const keys = Object.keys(d.stats.days).sort(); while (keys.length > 120) delete d.stats.days[keys.shift()];
}

/* ---------------- Feeds (Google Shopping, Sitemap) ---------------- */
const x = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
function feedXml(d, base, mediaUrl) {
  const items = d.products.filter(p => p.status === 'published' && !p.giftCard).map(p => {
    const img = p.images && p.images[0] ? base + mediaUrl(p.images[0].mediaId) : base + '/assets/og.png';
    const av = p.availability === 'preorder' ? 'preorder' : p.availability === 'in_stock' && (p.stock == null || p.stock > 0) ? 'in_stock' : 'out_of_stock';
    return `  <item>\n    <g:id>${x(p.sku || p.id)}</g:id>\n    <title>${x(p.name)}</title>\n    <description>${x(p.short || p.description || p.name)}</description>\n    <link>${x(base + '/produkt/' + p.slug)}</link>\n    <g:image_link>${x(img)}</g:image_link>\n    <g:price>${Number(p.price).toFixed(2)} EUR</g:price>\n    <g:availability>${av}</g:availability>\n    <g:condition>new</g:condition>\n    <g:brand>AYVO</g:brand>\n    <g:identifier_exists>no</g:identifier_exists>\n  </item>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">\n<channel>\n  <title>AYVO Store</title>\n  <link>${x(base)}</link>\n  <description>${x(d.settings.shop.seo.description)}</description>\n${items}\n</channel>\n</rss>\n`;
}
function sitemapXml(d, base) {
  const urls = ['/', '/store', '/ueber-ayvo', '/hilfe', '/kontakt', '/kompatibel', '/garantie', '/bestellstatus', ...d.categories.filter(c => c.published).map(c => '/store/' + c.slug), ...d.products.filter(p => p.status === 'published').map(p => '/produkt/' + p.slug), ...['impressum', 'datenschutz', 'agb', 'widerruf', 'versand', 'zahlung'].map(k => '/rechtliches/' + k)];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u => `  <url><loc>${x(base + u)}</loc></url>`).join('\n')}\n</urlset>\n`;
}

/* ---------------- Öffentliche Einstellungen (Zusatz) ---------------- */
function publicExtras(d) {
  const s = d.settings.shop;
  const pb = s.preorderBonus;
  return {
    ordersOpen: !!s.ordersOpen, maintenance: s.maintenance && s.maintenance.enabled ? { enabled: true, text: s.maintenance.text, until: s.maintenance.until || '', label: s.maintenance.label || '' } : null, closedText: s.closedText, demoNotice: s.demoNotice, announce: s.announce, cookieBanner: s.cookieBanner !== false,
    preorderBonus: pb && pb.enabled ? { percent: pb.percent, limit: pb.limit, label: pb.label, left: pb.limit ? Math.max(0, pb.limit - preorderUsed(d)) : null } : null,
    bundles: d.bundles.filter(b => b.active).map(b => ({ id: b.id, name: b.name, productIds: b.productIds, percent: b.percent, text: b.text || '' })),
    compat: s.compat || [], privacyFaq: s.privacyFaq || [], seo: { description: (s.seo || {}).description || '' },
    reviewStats: reviewStats(d),
    events: publicEvents(d),
  };
}
/* ---------------- Events (Black Week, Eröffnung, Sale …) ----------------
   Laufende und kommende Events (noch nicht vorbei). Der Shop zeigt Leiste, Startseiten-Karte, Countdown. */
const EVENT_KINDS = { blackweek: 'Black Week', eroeffnung: 'Eröffnung', sale: 'Sale', launch: 'Verkaufsstart', sonstiges: 'Event' };
function publicEvents(d, at = Date.now()) {
  return (d.events || []).filter(e => e.active && (!e.endsAt || Date.parse(e.endsAt) > at))
    .sort((a, b) => Date.parse(a.startsAt || 0) - Date.parse(b.startsAt || 0))
    .map(e => ({ id: e.id, kind: e.kind, kindLabel: EVENT_KINDS[e.kind] || 'Event', title: e.title, text: e.text, startsAt: e.startsAt, endsAt: e.endsAt, code: e.code, link: e.link, linkText: e.linkText,
      showBar: e.showBar !== false, showHome: e.showHome !== false, showCountdown: e.showCountdown !== false, running: !e.startsAt || Date.parse(e.startsAt) <= at }));
}
function reviewStats(d) {
  const out = {};
  for (const r of d.reviews) if (r.status === 'ok') { const s = out[r.productId] = out[r.productId] || { n: 0, sum: 0 }; s.n++; s.sum += r.rating; }
  for (const k of Object.keys(out)) out[k] = { n: out[k].n, avg: Math.round(out[k].sum / out[k].n * 10) / 10 };
  return out;
}

/* ---------------- Kunden-Sitzung ---------------- */
const CUST_HOURS = 24 * 30;
const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
function customerOf(d, token) {
  if (!token) return null;
  const s = d.customerSessions.find(x => x.id === sha(token));
  if (!s || s.expiresAt < Date.now()) return null;
  return d.customers.find(c => c.id === s.customerId) || null;
}
const custView = c => ({ id: c.id, email: c.email, name: c.name, addresses: c.addresses || [], createdAt: c.createdAt });
function cleanAddress(a, i) {
  return { id: /^[\w-]{6,64}$/.test(a && a.id || '') ? a.id : crypto.randomUUID(), label: V.str(a && a.label, 40, { name: 'Name der Adresse' }) || `Adresse ${i + 1}`,
    company: V.str(a && a.company, 100, { name: 'Firma' }), street: V.str(a && a.street, 120, { required: true, name: 'Straße' }), zip: V.str(a && a.zip, 12, { required: true, name: 'PLZ' }),
    city: V.str(a && a.city, 80, { required: true, name: 'Ort' }), country: V.str(a && a.country || 'Deutschland', 60, { name: 'Land' }) };
}

/* =====================================================================
   Routen
   ctx: { db, req, res, url, p, M, json, fail, readJson, ip, cookies, setCookie, quoteCart, mediaUrl, mollie, baseUrl, audit }
   Rückgabe: true, wenn die Route behandelt wurde.
   ===================================================================== */
function createExtras(opts) {
  const { db, baseUrl, log, notifier = null, mollieClient = false } = opts;
  // Immer frisch lesen: Der Schlüssel kann im Team-Panel auch nach dem Start eingetragen werden (8.10)
  const mollieNow = () => opts.mollie || null;
  const N = notifier || { fire() { }, orderMail: async () => 'aus', send: async () => 'aus' };
  const lim = { check: auth.createLimiter({ max: 40, windowMs: 15 * 60e3 }), form: auth.createLimiter({ max: 8, windowMs: 60 * 60e3 }), login: auth.createLimiter({ max: 5, windowMs: 15 * 60e3 }), lookup: auth.createLimiter({ max: 10, windowMs: 15 * 60e3 }), account: auth.createLimiter({ max: 20, windowMs: 15 * 60e3 }), hit: auth.createLimiter({ max: 60, windowMs: 60e3 }) };
  const audit = (d, user, action, detail, ref = null) => { d.audit.push({ at: now(), user, action, detail, ref }); if (d.audit.length > 2000) d.audit.splice(0, d.audit.length - 2000); };
  const custCookie = (secure, token, maxAge) => `ayvo_kunde=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;

  /* ---------- Mollie (nur Server mit API-Key) ---------- */
  const molliePublicBase = /^https:\/\//.test(baseUrl) && !/localhost|127\.0\.0\.1/.test(baseUrl);
  async function mollieStart(order) {
    const redirectUrl = `${baseUrl}/bestellung/${encodeURIComponent(order.number)}?t=${encodeURIComponent(order.viewToken)}&mollie=1`;
    const mollie = mollieNow(); if (!mollie) throw new Error('Mollie ist nicht eingerichtet');
    const pay = await mollie.create({ amount: order.total, description: `AYVO Bestellung ${order.number}`, redirectUrl, webhookUrl: molliePublicBase ? `${baseUrl}/api/mollie/webhook` : undefined, metadata: { order: order.number } });
    db.tx(d => { const o = d.orders.find(y => y.id === order.id); o.mollie = { id: pay.id, status: pay.status, mode: pay.mode }; o.history.push({ at: now(), by: 'System', change: `Mollie-Zahlung gestartet (${pay.id})` }); });
    return pay.checkoutUrl;
  }
  async function mollieSync(order) {
    const mollie = mollieNow();
    if (!mollie || !order.mollie || !order.mollie.id || order.paymentStatus === 'bezahlt') return;
    const pay = await mollie.get(order.mollie.id);
    if (!pay || (pay.metadata && pay.metadata.order !== order.number)) return;
    // Betrag prüfen: „bezahlt“ zählt nur, wenn auch die ganze Summe bezahlt wurde
    if (pay.status === 'paid' && pay.amount && (pay.amount.currency !== 'EUR' || Number(pay.amount.value) + 0.005 < order.total)) { log('Mollie: Betrag passt nicht zu', order.number); return; }
    applyMollieStatus(order.id, pay.status, 'Mollie');
  }
  function applyMollieStatus(orderId, status, by) {
    let mail = null;
    db.tx(d => {
      const o = d.orders.find(y => y.id === orderId); if (!o || !o.mollie) return;
      if (o.mollie.status === status) return;
      if (status === 'paid' && o.paymentStatus !== 'bezahlt') mail = ['bezahlt', {}];
      else if (['canceled', 'expired', 'failed'].includes(status)) mail = ['zahlung_fehlgeschlagen', { key: 'zahlung_' + o.mollie.id, reason: status }];
      o.mollie.status = status;
      if (status === 'paid' && o.paymentStatus !== 'bezahlt') { o.paymentStatus = 'bezahlt'; if (o.status === 'neu') o.status = 'bestaetigt'; activateOrderGiftcards(d, o); o.history.push({ at: now(), by, change: 'Zahlung über Mollie bestätigt' }); audit(d, by, 'zahlung.mollie', `${o.number} bezahlt (Mollie)`, o.id); }
      else if (['canceled', 'expired', 'failed'].includes(status)) o.history.push({ at: now(), by, change: `Mollie-Zahlung ${({ canceled: 'abgebrochen', expired: 'abgelaufen', failed: 'fehlgeschlagen' })[status]}` });
    });
    if (mail) N.fire(N.orderMail(orderId, mail[0], mail[1]));
  }

  async function publicRoutes(c) {
    const { p, M, json, fail, readJson, req } = c; const d = db.data; let m;
    if (p === '/api/hit' && M === 'POST') {
      const b = await readJson(req); const path = V.str(b.path, 200);
      // Jeder Aufruf schreibt auf die Festplatte -> Bremse, und nur echte Seiten zählen
      if (!lim.hit.blocked(c.ip) && c.isPage(path.replace(/[?#].*$/, ''))) { lim.hit.hit(c.ip); db.tx(dd => hit(dd, path)); }
      return json(c.res, 200, { ok: true }), true;
    }
    if (p === '/api/offers/check' && M === 'POST') {
      if (lim.check.blocked(c.ip)) return fail(c.res, 429, 'Zu viele Versuche. Bitte in ein paar Minuten noch einmal.'), true;
      const b = await readJson(req);
      const cart = c.quoteCart(b.items);
      const method = d.settings.shippingMethods.find(x => x.id === b.shippingMethod) || d.settings.shippingMethods[0];
      const r = priceCart(d, cart, { method, code: b.code, giftCode: b.giftCode, email: b.email, strictCode: false });
      if (r.codeError || r.giftError) lim.check.hit(c.ip);
      return json(c.res, 200, r), true;
    }
    if (p === '/api/reviews' && M === 'GET') {
      const pid = c.url.searchParams.get('product') || '';
      return json(c.res, 200, d.reviews.filter(r => r.status === 'ok' && (!pid || r.productId === pid)).slice(0, 100).map(r => ({ id: r.id, productId: r.productId, rating: r.rating, title: r.title, text: r.text, name: r.name, at: r.at, verified: true, reply: r.reply || '' }))), true;
    }
    if (p === '/api/reviews' && M === 'POST') {
      const b = await readJson(req);
      const o = d.orders.find(x => x.number === String(b.number || ''));
      if (!tokenOk(o, b.t)) return fail(c.res, 404, 'Bestellung nicht gefunden.'), true;
      if (!['versendet', 'abgeschlossen'].includes(o.status)) throw new V.BadRequest('Bewerten kannst du, sobald deine Bestellung verschickt wurde.');
      const pid = String(b.productId || '');
      if (!o.items.some(i => i.productId === pid)) throw new V.BadRequest('Dieses Produkt ist nicht in deiner Bestellung.');
      if (d.reviews.some(r => r.orderNumber === o.number && r.productId === pid)) throw new V.BadRequest('Du hast dieses Produkt schon bewertet. Danke!');
      const rating = Math.round(V.num(b.rating, { min: 1, max: 5, name: 'Sterne' }));
      const r = { id: crypto.randomUUID(), at: now(), productId: pid, orderNumber: o.number, rating, title: V.str(b.title, 80, { name: 'Überschrift' }), text: V.str(b.text, 2000, { required: true, name: 'Text' }), name: V.str(b.name, 40, { name: 'Name' }) || o.customer.firstName, status: 'neu' };
      db.tx(dd => { dd.reviews.unshift(r); });
      return json(c.res, 201, { ok: true }), true;
    }
    if (p === '/api/notify' && M === 'POST') {
      if (lim.form.blocked(c.ip)) return fail(c.res, 429, 'Zu viele Anfragen. Bitte später noch einmal.'), true;
      const b = await readJson(req); if (b.website) { lim.form.hit(c.ip); return fail(c.res, 400, 'Anfrage abgelehnt. Bitte lade die Seite neu.'), true; }
      const prod = d.products.find(x => x.id === String(b.productId || '') && x.status === 'published');
      if (!prod) throw new V.BadRequest('Produkt nicht gefunden.');
      const email = V.email(b.email);
      lim.form.hit(c.ip);
      db.tx(dd => { if (!dd.notify.some(n => n.productId === prod.id && lc(n.email) === lc(email) && !n.done)) dd.notify.unshift({ id: crypto.randomUUID(), at: now(), productId: prod.id, product: prod.name, email, done: false }); dd.notify = dd.notify.slice(0, 3000); });
      return json(c.res, 200, { ok: true }), true;
    }
    if (p === '/api/orders/lookup' && M === 'POST') {
      if (lim.lookup.blocked(c.ip)) return fail(c.res, 429, 'Zu viele Versuche. Bitte in 15 Minuten noch einmal.'), true;
      const b = await readJson(req); const who = lc(b.email).slice(0, 200);
      if (lim.lookup.blocked(c.ip) || lim.lookup.blocked('m:' + who)) return fail(c.res, 429, 'Zu viele Versuche. Bitte in 15 Minuten noch einmal.'), true;
      const o = d.orders.find(x => x.number === V.str(b.number, 20).toUpperCase());
      if (!o || lc(o.customer.email) !== who) { lim.lookup.hit(c.ip); lim.lookup.hit('m:' + who); return fail(c.res, 404, 'Keine Bestellung mit dieser Nummer und E-Mail gefunden.'), true; }
      return json(c.res, 200, { number: o.number, t: o.viewToken }), true;
    }
    if ((m = p.match(/^\/api\/orders\/([\w-]+)\/(return|pay|mollie)$/)) && M === 'POST') {
      const b = await readJson(req);
      const o = d.orders.find(x => x.number === m[1]);
      if (!tokenOk(o, b.t)) return fail(c.res, 404, 'Bestellung nicht gefunden.'), true;
      if (m[2] === 'return') {
        if (!['versendet', 'abgeschlossen'].includes(o.status)) throw new V.BadRequest('Eine Retoure kannst du anmelden, sobald die Bestellung verschickt wurde.');
        if (d.returns.some(r => r.orderNumber === o.number && r.status !== 'abgelehnt')) throw new V.BadRequest('Für diese Bestellung ist schon eine Retoure angemeldet.');
        const items = V.arr(b.items, 30, 'Artikel').map(i => { const it = o.items[Math.floor(+i.index)]; if (!it) throw new V.BadRequest('Artikel nicht gefunden.'); return { name: it.name, qty: Math.max(1, Math.min(it.qty, Math.floor(+i.qty || 1))) }; });
        if (!items.length) throw new V.BadRequest('Bitte mindestens einen Artikel wählen.');
        const r = { id: crypto.randomUUID(), at: now(), orderNumber: o.number, email: o.customer.email, name: `${o.customer.firstName} ${o.customer.lastName}`, items, reason: V.str(b.reason, 60, { required: true, name: 'Grund' }), text: V.str(b.text, 1000, { name: 'Beschreibung' }), status: 'angemeldet' };
        db.tx(dd => { dd.returns.unshift(r); const x = dd.orders.find(y => y.id === o.id); x.history.push({ at: now(), by: 'Kunde', change: 'Retoure angemeldet' }); });
        // Bestätigung an den Kunden + Nachricht ans Team (im Hintergrund)
        N.fire(N.send('retoure_angemeldet', { ret: r, order: o }));
        N.fire(N.send('team_retoure', { ret: r, order: o }));
        return json(c.res, 201, { ok: true }), true;
      }
      if (m[2] === 'pay') {
        if (o.paymentMethod !== 'mollie' || o.paymentStatus === 'bezahlt') throw new V.BadRequest('Für diese Bestellung ist keine Online-Zahlung offen.');
        if (!mollieNow()) { if (mollieClient) return json(c.res, 200, { client: true }), true; throw new V.BadRequest('Online-Zahlung ist gerade nicht eingerichtet. Bitte schreib uns.', 503); }
        try { return json(c.res, 200, { checkoutUrl: await mollieStart(o) }), true; }
        catch (e) { log('Mollie:', e.message); return fail(c.res, 502, 'Mollie ist gerade nicht erreichbar. Bitte gleich noch einmal versuchen.'), true; }
      }
      // m[2] === 'mollie': nur Netlify/HTML (Zahlung läuft über die Netlify-Funktion, alles im Browser)
      // Auf dem echten Server NIE: sonst könnte sich jeder Kunde selbst auf „bezahlt“ setzen (Lücke bis 8.9)
      if (!mollieClient) return fail(c.res, 403, 'Nicht erlaubt.'), true;
      db.tx(dd => {
        const x = dd.orders.find(y => y.id === o.id);
        if (b.id && /^tr_\w+$/.test(b.id)) { x.mollie = { ...(x.mollie || {}), id: b.id, status: x.mollie && x.mollie.status || 'open' }; }
        if (b.status && x.mollie) { const st = V.oneOf(b.status, ['open', 'pending', 'authorized', 'paid', 'canceled', 'expired', 'failed'], 'Status'); if (st !== x.mollie.status) { x.mollie.status = st; if (st === 'paid' && x.paymentStatus !== 'bezahlt') { x.paymentStatus = 'bezahlt'; if (x.status === 'neu') x.status = 'bestaetigt'; activateOrderGiftcards(dd, x); x.history.push({ at: now(), by: 'Mollie', change: 'Zahlung über Mollie bestätigt' }); } } }
      });
      return json(c.res, 200, { ok: true }), true;
    }
    if (p === '/api/mollie/webhook' && M === 'POST') {
      // Mollie schickt nur die Zahlungs-ID. Den Status holen wir selbst ab (so kann niemand etwas vortäuschen).
      const raw = await c.readBody(req, 4000); const id = new URLSearchParams(raw.toString('utf8')).get('id') || '';
      const o = /^tr_\w+$/.test(id) ? d.orders.find(x => x.mollie && x.mollie.id === id) : null;
      if (o && mollieNow()) { try { await mollieSync(o); } catch (e) { log('Mollie-Webhook:', e.message); } }
      c.res.writeHead(200, { 'Content-Type': 'text/plain' }); c.res.end('ok'); return true;
    }
    if (p === '/api/warranty' && M === 'POST') {
      if (lim.form.blocked(c.ip)) return fail(c.res, 429, 'Zu viele Anfragen. Bitte später noch einmal.'), true;
      const b = await readJson(req); if (b.website) { lim.form.hit(c.ip); return fail(c.res, 400, 'Anfrage abgelehnt. Bitte lade die Seite neu.'), true; }
      const w = { id: crypto.randomUUID(), at: now(), serial: V.str(b.serial, 40, { required: true, name: 'Seriennummer' }).toUpperCase(), name: V.str(b.name, 100, { required: true, name: 'Name' }), email: V.email(b.email), orderNumber: V.str(b.orderNumber, 20, { name: 'Bestellnummer' }).toUpperCase(), bought: /^\d{4}-\d{2}-\d{2}$/.test(b.bought || '') ? b.bought : '', status: 'neu' };
      if (!/^[A-Z0-9-]{4,40}$/.test(w.serial)) throw new V.BadRequest('Die Seriennummer darf nur Buchstaben, Zahlen und Bindestriche enthalten.');
      if (lim.form.blocked(c.ip)) return fail(c.res, 429, 'Zu viele Anfragen. Bitte später noch einmal.'), true;
      lim.form.hit(c.ip);   // jeder Versuch zählt, damit niemand Nummern durchprobiert
      // 8.11: Nur Seriennummern, die das Team eingetragen hat (Team-Panel -> Garantie). Gleiche Antwort für „unbekannt“ und „vergeben“.
      if (!(d.serials || []).length) throw new V.BadRequest('Die Garantie-Registrierung ist noch nicht freigeschaltet. Bitte schreib uns über das Kontaktformular.');
      if (!d.serials.includes(w.serial) || d.warranty.some(x => x.serial === w.serial)) throw new V.BadRequest('Diese Seriennummer ist unbekannt oder schon registriert. Bitte prüfe sie oder schreib uns über das Kontaktformular.');
      db.tx(dd => { dd.warranty.unshift(w); });
      return json(c.res, 201, { ok: true }), true;
    }

    /* ---------- Kundenkonto ---------- */
    if (p.startsWith('/api/account')) {
      const token = c.cookies.ayvo_kunde; const me = customerOf(d, token);
      if (p === '/api/account' && M === 'GET') {
        if (!me) return json(c.res, 200, { loggedIn: false }), true;
        const orders = d.orders.filter(o => o.accountId === me.id).map(o => ({ number: o.number, t: o.viewToken, createdAt: o.createdAt, total: o.total, status: o.status, paymentStatus: o.paymentStatus, items: o.items.map(i => ({ name: i.name, qty: i.qty })) }));
        return json(c.res, 200, { loggedIn: true, ...custView(me), orders }), true;
      }
      if (p === '/api/account/register' && M === 'POST') {
        if (lim.form.blocked(c.ip)) return fail(c.res, 429, 'Zu viele Anfragen. Bitte später noch einmal.'), true;
        const b = await readJson(req);
        const email = V.email(b.email); const name = V.str(b.name, 80, { required: true, name: 'Name' });
        if (lim.form.blocked(c.ip)) return fail(c.res, 429, 'Zu viele Anfragen. Bitte später noch einmal.'), true;
        const pw = String(b.password || ''); if (pw.length < 8) throw new V.BadRequest('Das Passwort braucht mindestens 8 Zeichen.'); if (pw.length > 200) throw new V.BadRequest('Passwort zu lang.');
        if (d.customers.some(x => lc(x.email) === lc(email))) throw new V.BadRequest('Mit dieser E-Mail gibt es schon ein Konto. Bitte anmelden.');
        lim.form.hit(c.ip);
        const cust = { id: crypto.randomUUID(), email, name, passwordHash: auth.hashPassword(pw), addresses: [], createdAt: now() };
        const t = crypto.randomBytes(32).toString('base64url');
        db.tx(dd => { dd.customers.push(cust); dd.customerSessions = dd.customerSessions.filter(s => s.expiresAt > Date.now()); dd.customerSessions.push({ id: sha(t), customerId: cust.id, expiresAt: Date.now() + CUST_HOURS * 3600e3 }); });
        return json(c.res, 201, { ok: true }, { 'Set-Cookie': custCookie(c.secure, t, CUST_HOURS * 3600) }), true;
      }
      if (p === '/api/account/login' && M === 'POST') {
        if (lim.login.blocked(c.ip)) return fail(c.res, 429, 'Zu viele Fehlversuche. Bitte in 15 Minuten noch einmal.'), true;
        const b = await readJson(req);
        const mail = lc(b.email).slice(0, 200);
        if (lim.login.blocked(c.ip) || lim.account.blocked(mail)) return fail(c.res, 429, 'Zu viele Fehlversuche. Bitte in 15 Minuten noch einmal.'), true;
        const cust = d.customers.find(x => lc(x.email) === mail);
        if (!auth.verifyLogin(String(b.password || '').slice(0, 500), cust)) { lim.login.hit(c.ip); lim.account.hit(mail); return fail(c.res, 401, 'E-Mail oder Passwort stimmt nicht.'), true; }
        const t = crypto.randomBytes(32).toString('base64url');
        db.tx(dd => { dd.customerSessions = dd.customerSessions.filter(s => s.expiresAt > Date.now()); dd.customerSessions.push({ id: sha(t), customerId: cust.id, expiresAt: Date.now() + CUST_HOURS * 3600e3 }); });
        return json(c.res, 200, { ok: true }, { 'Set-Cookie': custCookie(c.secure, t, CUST_HOURS * 3600) }), true;
      }
      if (p === '/api/account/logout' && M === 'POST') {
        if (token) db.tx(dd => { dd.customerSessions = dd.customerSessions.filter(s => s.id !== sha(token)); });
        return json(c.res, 200, { ok: true }, { 'Set-Cookie': custCookie(c.secure, '', 0) }), true;
      }
      if (!me) return fail(c.res, 401, 'Bitte melde dich an.'), true;
      if (p === '/api/account/addresses' && M === 'PUT') {
        const b = await readJson(req);
        const list = V.arr(b.addresses, 10, 'Adressen').map(cleanAddress);
        db.tx(dd => { dd.customers.find(x => x.id === me.id).addresses = list; });
        return json(c.res, 200, { ok: true, addresses: list }), true;
      }
      if (p === '/api/account' && M === 'DELETE') {
        db.tx(dd => { dd.customers = dd.customers.filter(x => x.id !== me.id); dd.customerSessions = dd.customerSessions.filter(s => s.customerId !== me.id); dd.orders.forEach(o => { if (o.accountId === me.id) o.accountId = null; }); });
        return json(c.res, 200, { ok: true }, { 'Set-Cookie': custCookie(c.secure, '', 0) }), true;
      }
      return fail(c.res, 404, 'Nicht gefunden.'), true;
    }
    return false;
  }

  /* Zusätze zur Bestellansicht für Kunden */
  async function orderView(o) {
    if (mollieNow() && o.mollie && o.paymentStatus !== 'bezahlt') { try { await mollieSync(o); } catch (e) { log('Mollie:', e.message); } o = db.data.orders.find(x => x.id === o.id); }
    const d = db.data;
    return {
      status: o.status, tracking: o.tracking || null, reductions: o.reductions || [], giftUsed: o.giftUsed || null, discount: o.discount || null,
      mollie: o.mollie ? { status: o.mollie.status } : null,
      giftcards: d.giftcards.filter(g => g.orderNumber === o.number).map(g => ({ code: g.active ? g.code : null, value: g.value, active: g.active })),
      returnState: (d.returns.find(r => r.orderNumber === o.number) || {}).status || null,
      reviewed: d.reviews.filter(r => r.orderNumber === o.number).map(r => r.productId),
      itemIds: o.items.map(i => i.productId), paymentMethod: o.paymentMethod,
    };
  }

  /* ---------- Bestellung: Prüfen + Preis (wird von app.js aufgerufen) ---------- */
  function orderGate() {
    if ((db.data.settings.shop.maintenance || {}).enabled) throw new V.BadRequest('Der Shop ist gerade im Wartungsmodus. Bitte später noch einmal versuchen.', 503);
    if (!db.data.settings.shop.ordersOpen) throw new V.BadRequest(db.data.settings.shop.closedText || 'Bestellungen sind noch nicht freigeschaltet.', 403);
  }

  /* =====================================================================
     TEAM
     ===================================================================== */
  async function teamRoutes(c, who) {
    const { p, M, json, fail, readJson, req } = c; const d = db.data; let m;
    const crud = async (list, clean, label) => {
      if (M === 'GET' && !m) return json(c.res, 200, d[list]), true;
      if (M === 'POST' && !m) { const b = await readJson(req); const it = { id: crypto.randomUUID(), createdAt: now(), ...clean(b, null) }; db.tx(dd => { dd[list].unshift(it); audit(dd, who, list + '.neu', `${label} „${it.code || it.name}“ angelegt`); }); return json(c.res, 201, it), true; }
      const it = m && d[list].find(x => x.id === m[1]); if (!it) return fail(c.res, 404, 'Nicht gefunden.'), true;
      if (M === 'PUT') { const b = await readJson(req); const cl = clean(b, it); db.tx(dd => { Object.assign(dd[list].find(x => x.id === it.id), cl, { updatedAt: now() }); audit(dd, who, list + '.geaendert', `${label} „${it.code || it.name}“ geändert`); }); return json(c.res, 200, d[list].find(x => x.id === it.id)), true; }
      if (M === 'DELETE') { db.tx(dd => { dd[list] = dd[list].filter(x => x.id !== it.id); audit(dd, who, list + '.geloescht', `${label} „${it.code || it.name}“ gelöscht`); }); return json(c.res, 200, { ok: true }), true; }
      return false;
    };
    const date = (v, name) => { const s = V.str(v, 10, { name }); if (s && !/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new V.BadRequest(`${name}: Bitte ein Datum wählen.`); return s || null; };
    const intOrNull = (v, name, max = 1e6) => { const n = V.num(v, { name, max, nullable: true }); return n == null ? null : Math.floor(n); };

    if (p === '/events' || (m = p.match(/^\/events\/([\w-]+)$/))) {
      const when = (v, name, req) => { const t = V.str(v, 30, { name, required: req }); if (!t) return null; const ms = Date.parse(t); if (!Number.isFinite(ms)) throw new V.BadRequest(`${name}: Bitte Datum und Uhrzeit wählen.`); return new Date(ms).toISOString(); };
      return crud('events', b => {
        const startsAt = when(b.startsAt, 'Start'), endsAt = when(b.endsAt, 'Ende');
        if (startsAt && endsAt && Date.parse(endsAt) <= Date.parse(startsAt)) throw new V.BadRequest('Das Ende muss nach dem Start liegen.');
        const link = V.str(b.link, 300, { name: 'Link' });
        if (link && !/^(\/[\w\-/?=&#%.]*|https:\/\/[^\s"<>]+)$/.test(link)) throw new V.BadRequest('Link bitte als /store oder https://… eintragen.');
        const code = b.code ? Offers.normCode(V.str(b.code, 30, { name: 'Code' })) : '';
        return { kind: V.oneOf(b.kind || 'sonstiges', Object.keys(EVENT_KINDS), 'Art'), name: V.str(b.title, 80, { required: true, name: 'Titel' }), title: V.str(b.title, 80, { required: true, name: 'Titel' }),
          text: V.str(b.text, 300, { name: 'Text' }), startsAt, endsAt, code, link, linkText: V.str(b.linkText, 40, { name: 'Knopf-Text' }),
          showBar: b.showBar !== false, showHome: b.showHome !== false, showCountdown: b.showCountdown !== false, active: b.active !== false };
      }, 'Event');
    }
    if (p === '/backup' && M === 'GET') {
      // Komplette Sicherung als Datei – ohne geheime Schlüssel und ohne Logins
      if (!['owner', 'admin'].includes(c.user.role)) return fail(c.res, 403, 'Nur Inhaber und Admins dürfen Sicherungen machen.'), true;
      const out = JSON.parse(JSON.stringify(d));
      // 8.10: auch der EmailJS-Schlüssel und die Team-Logins (Passwort-Hashes) bleiben auf dem Server
      delete out.paymentSecrets; delete out.mailSecrets; delete out.users; delete out.startHashApplied; delete out.sessions; delete out.customerSessions; delete out.idempotency;
      out.backupAt = now(); out.backupOf = 'AYVO Shop';
      db.tx(dd => audit(dd, who, 'backup', 'Sicherung heruntergeladen'));
      return json(c.res, 200, out), true;
    }
    if (p === '/restore' && M === 'POST') {
      if (c.user.role !== 'owner') return fail(c.res, 403, 'Nur der Inhaber darf eine Sicherung einspielen.'), true;
      const b = await readJson(req, 25 * 1024 * 1024);
      const x = b && b.data;
      if (!x || x.backupOf !== 'AYVO Shop' || !Array.isArray(x.products) || !Array.isArray(x.categories) || !x.settings) return fail(c.res, 400, 'Das ist keine AYVO-Sicherung.'), true;
      db.tx(dd => {
        // Logins + Schlüssel kommen nie aus der Datei: eine untergeschobene Sicherung kann keinen Zugang anlegen
        const keep = { paymentSecrets: dd.paymentSecrets, mailSecrets: dd.mailSecrets, sessions: dd.sessions, customerSessions: [], users: dd.users, startHashApplied: dd.startHashApplied };
        for (const k of Object.keys(dd)) delete dd[k];
        Object.assign(dd, x, keep);
        delete dd.backupAt; delete dd.backupOf;
        dd.media = (Array.isArray(dd.media) ? dd.media : []).filter(m => m && /^[\w-]+\.(jpg|png|webp)$/.test(m.file || ''));   // keine fremden Datei-Pfade
        migrate(dd);
        if (!dd.users.some(u => u.id === c.user.id)) dd.users.push(c.user); // wer einspielt, bleibt drin
        audit(dd, who, 'backup.eingespielt', `Sicherung vom ${String(x.backupAt || '').slice(0, 10)} eingespielt`);
      });
      return json(c.res, 200, { ok: true }), true;
    }
    if (p === '/reset' && M === 'POST') {
      // Alles löschen, was sich beim Testen ansammelt (Einnahmen = Bestellungen). Nur Inhaber/Admin, mit Bestätigungswort.
      if (!['owner', 'admin'].includes(c.user.role)) return fail(c.res, 403, 'Nur Inhaber und Admins dürfen Daten zurücksetzen.'), true;
      const b = await readJson(req);
      if (String(b.confirm || '').trim().toUpperCase() !== 'LÖSCHEN') return fail(c.res, 400, 'Bitte zur Sicherheit LÖSCHEN eintippen.'), true;
      const WHAT = { orders: 'Bestellungen & Einnahmen', messages: 'Nachrichten', stats: 'Besucher-Statistik', reviews: 'Bewertungen', returns: 'Retouren', warranty: 'Garantie-Registrierungen', notify: 'Benachrichtigen-Liste', customers: 'Kundenkonten', giftcards: 'Gutscheinkarten', audit: 'Protokoll' };
      const what = V.arr(b.what, 20, 'Auswahl').map(x => V.oneOf(x, Object.keys(WHAT), 'Auswahl'));
      if (!what.length) return fail(c.res, 400, 'Bitte mindestens einen Bereich auswählen.'), true;
      const n = {};
      db.tx(dd => {
        for (const k of what) {
          if (k === 'stats') { n.stats = Object.keys((dd.stats || {}).days || {}).length; dd.stats = { days: {} }; continue; }
          if (k === 'customers') { n.customers = dd.customers.length; dd.customers = []; dd.customerSessions = []; continue; }
          if (k === 'orders') { n.orders = dd.orders.length; dd.orders = []; if (b.resetNumbers) dd.counters = { ...(dd.counters || {}), order: 0 }; if (dd.idempotency) dd.idempotency = {}; continue; }
          n[k] = (dd[k] || []).length; dd[k] = [];
        }
        audit(dd, who, 'daten.zurueckgesetzt', 'Zurückgesetzt: ' + what.map(k => WHAT[k]).join(', '));
      });
      return json(c.res, 200, { ok: true, deleted: n }), true;
    }
    if (p === '/discounts' || (m = p.match(/^\/discounts\/([\w-]+)$/))) {
      // Nutzungen gleich mitzählen
      if (M === 'GET' && !m) return json(c.res, 200, d.discounts.map(x => ({ ...x, used: discountUsage(d, x.code).total }))), true;
      return crud('discounts', (b, old) => {
        const code = Offers.normCode(V.str(b.code, 30, { required: true, name: 'Code' }));
        if (!/^[A-Z0-9_-]{3,30}$/.test(code)) throw new V.BadRequest('Der Code darf nur Buchstaben, Zahlen, - und _ enthalten (3–30 Zeichen).');
        if (d.discounts.some(x => x.code === code && (!old || x.id !== old.id))) throw new V.BadRequest('Diesen Code gibt es schon.');
        const type = V.oneOf(b.type, ['percent', 'amount'], 'Rabatt-Art');
        const value = V.num(b.value, { min: 0.01, max: type === 'percent' ? 100 : 100000, name: type === 'percent' ? 'Prozent' : 'Betrag' });
        return { code, type, value, active: !!b.active, note: V.str(b.note, 120, { name: 'Notiz' }), minOrder: V.num(b.minOrder, { name: 'Mindestbestellwert', nullable: true }), maxUses: intOrNull(b.maxUses, 'Maximale Nutzung gesamt'), maxPerCustomer: intOrNull(b.maxPerCustomer, 'Maximale Nutzung pro Kunde', 1000), startsAt: date(b.startsAt, 'Gültig ab'), expiresAt: date(b.expiresAt, 'Ablaufdatum') };
      }, 'Rabattcode');
    }
    if (p === '/bundles' || (m = p.match(/^\/bundles\/([\w-]+)$/))) {
      return crud('bundles', b => {
        const ids = [...new Set(V.arr(b.productIds, 6, 'Produkte').map(String))];
        if (ids.length < 2) throw new V.BadRequest('Ein Set braucht mindestens 2 Produkte.');
        if (ids.some(id => !d.products.some(x => x.id === id))) throw new V.BadRequest('Ein Produkt gibt es nicht mehr.');
        return { name: V.str(b.name, 60, { required: true, name: 'Name' }), text: V.str(b.text, 200, { name: 'Text' }), productIds: ids, percent: V.num(b.percent, { min: 1, max: 50, name: 'Prozent' }), active: !!b.active };
      }, 'Set');
    }
    if (p === '/giftcards' || (m = p.match(/^\/giftcards\/([\w-]+)$/))) {
      if (M === 'POST' && !m) {
        const b = await readJson(req);
        const value = V.num(b.value, { min: 1, max: 5000, name: 'Wert' });
        const g = { id: crypto.randomUUID(), code: b.code ? Offers.normCode(V.str(b.code, 30)) : codeGen('AYVO-', 12), value, balance: value, active: true, orderNumber: null, createdAt: now(), expiresAt: date(b.expiresAt, 'Ablaufdatum'), note: V.str(b.note, 120, { name: 'Notiz' }), uses: [] };
        if (d.giftcards.some(x => x.code === g.code)) throw new V.BadRequest('Diesen Code gibt es schon.');
        db.tx(dd => { dd.giftcards.unshift(g); audit(dd, who, 'gutschein.neu', `Gutscheinkarte ${g.code} (${value} €) erstellt`); });
        return json(c.res, 201, g), true;
      }
      return crud('giftcards', (b, old) => ({ active: !!b.active, blocked: !b.active, balance: V.num(b.balance ?? old.balance, { max: 5000, name: 'Guthaben' }), note: V.str(b.note ?? old.note, 120, { name: 'Notiz' }), expiresAt: date(b.expiresAt ?? old.expiresAt, 'Ablaufdatum') }), 'Gutscheinkarte');
    }
    if (p === '/notify' || (m = p.match(/^\/notify\/([\w-]+)$/))) return crud('notify', b => ({ done: !!b.done }), 'Benachrichtigung');
    if (p === '/reviews' || (m = p.match(/^\/reviews\/([\w-]+)$/))) return crud('reviews', (b, old) => ({ status: V.oneOf(b.status || old.status, ['neu', 'ok', 'abgelehnt'], 'Status'), reply: V.str(b.reply ?? old.reply, 600, { name: 'Antwort' }) }), 'Bewertung');
    if ((m = p.match(/^\/returns\/([\w-]+)$/)) && M === 'PUT') {
      // Retouren-Status geändert -> Kunde bekommt automatisch Bescheid
      const old = d.returns.find(x => x.id === m[1]); const was = old && old.status;
      const handled = await crud('returns', (b, o) => ({ status: V.oneOf(b.status || o.status, ['angemeldet', 'genehmigt', 'erhalten', 'erstattet', 'abgelehnt'], 'Status'), teamNote: V.str(b.teamNote ?? o.teamNote, 600, { name: 'Notiz' }) }), 'Retoure');
      const now2 = old && db.data.returns.find(x => x.id === old.id);
      if (now2 && now2.status !== was && now2.status !== 'angemeldet') N.fire(N.send('retoure_status', { ret: now2 }));
      return handled;
    }
    if (p === '/returns' || (m = p.match(/^\/returns\/([\w-]+)$/))) return crud('returns', (b, old) => ({ status: V.oneOf(b.status || old.status, ['angemeldet', 'genehmigt', 'erhalten', 'erstattet', 'abgelehnt'], 'Status'), teamNote: V.str(b.teamNote ?? old.teamNote, 600, { name: 'Notiz' }) }), 'Retoure');
    if (p === '/warranty/serials' && M === 'GET') return json(c.res, 200, { serials: d.serials }), true;
    if (p === '/warranty/serials' && M === 'PUT') {
      const b = await readJson(req);
      const list = [...new Set(V.arr(b.serials, 20000, 'Seriennummern').map(x => V.str(x, 40, { name: 'Seriennummer' }).toUpperCase()).filter(Boolean))];
      const bad = list.find(x => !/^[A-Z0-9-]{4,40}$/.test(x)); if (bad) throw new V.BadRequest(`Seriennummer „${bad}“: nur Buchstaben, Zahlen und Bindestriche (4–40 Zeichen).`);
      db.tx(dd => { dd.serials = list; audit(dd, who, 'garantie.seriennummern', `${list.length} gültige Seriennummern gespeichert`); });
      return json(c.res, 200, { serials: list }), true;
    }
    if (p === '/warranty' || (m = p.match(/^\/warranty\/([\w-]+)$/))) return crud('warranty', (b, old) => ({ status: V.oneOf(b.status || old.status, ['neu', 'geprueft', 'abgelehnt'], 'Status') }), 'Garantie');

    if (p === '/stats' && M === 'GET') {
      const days = Object.entries(d.stats.days).sort((a, b) => a[0].localeCompare(b[0])).slice(-60);
      const paths = {}; for (const [, s] of days.slice(-30)) for (const [k, v] of Object.entries(s.paths)) paths[k] = (paths[k] || 0) + v;
      return json(c.res, 200, { days: days.map(([k, s]) => ({ day: k, views: s.views })), top: Object.entries(paths).sort((a, b) => b[1] - a[1]).slice(0, 15) }), true;
    }
    if (p === '/sales' && M === 'GET') {
      const valid = d.orders.filter(o => o.status !== 'storniert');
      const byDay = {}; const byProduct = {};
      for (const o of valid) { const k = o.createdAt.slice(0, 10); const s = byDay[k] = byDay[k] || { orders: 0, total: 0, paid: 0 }; s.orders++; s.total += o.total; if (o.paymentStatus === 'bezahlt') s.paid += o.total; for (const i of o.items) { const b = byProduct[i.name] = byProduct[i.name] || { qty: 0, total: 0 }; b.qty += i.qty; b.total += i.total; } }
      const r2 = n => Math.round(n * 100) / 100;
      const sum = list => r2(list.reduce((s, o) => s + o.total, 0));
      const since = days => { const t = Date.now() - days * 864e5; return valid.filter(o => Date.parse(o.createdAt) >= t); };
      return json(c.res, 200, {
        days: Object.entries(byDay).sort((a, b) => a[0].localeCompare(b[0])).slice(-60).map(([k, v]) => ({ day: k, orders: v.orders, total: r2(v.total), paid: r2(v.paid) })),
        products: Object.entries(byProduct).sort((a, b) => b[1].total - a[1].total).slice(0, 10).map(([k, v]) => ({ name: k, qty: v.qty, total: r2(v.total) })),
        totals: { all: sum(valid), d7: sum(since(7)), d30: sum(since(30)), orders: valid.length, avg: valid.length ? r2(sum(valid) / valid.length) : 0, paid: sum(valid.filter(o => o.paymentStatus === 'bezahlt')), discounts: r2(valid.reduce((s, o) => s + (o.reductions || []).reduce((a, r) => a + r.amount, 0), 0)) },
        stock: d.products.filter(x => x.stock != null && x.stock <= (d.settings.shop.lowStockAt ?? 5)).map(x => ({ id: x.id, name: x.name, stock: x.stock })),
      }), true;
    }
    /* --- Automatische E-Mails (Version 8.5) --- */
    if (p === '/automails' && M === 'GET') return json(c.res, 200, N.status ? N.status() : { active: false }), true;
    if (p === '/automails' && M === 'PUT') {
      const b = await readJson(req); const Nf = require('./notify');
      const clean = Nf.cleanAutoMails(b, V);
      const key = b.privateKey == null ? null : V.str(b.privateKey, 120, { name: 'Private Key' });
      if (key && !/^[\w-]+$/.test(key)) throw new V.BadRequest('Private Key: nur Buchstaben, Zahlen, - und _');
      db.tx(dd => {
        dd.settings.shop.autoMails = clean;
        if (key !== null && (key || b.clearPrivateKey)) dd.mailSecrets = { ...(dd.mailSecrets || {}), emailjsPrivateKey: key };
        audit(dd, who, 'mails.einstellungen', 'Automatische E-Mails gespeichert' + (key ? ' (Private Key neu)' : ''));
      });
      return json(c.res, 200, N.status()), true;
    }
    if (p === '/automails/test' && M === 'POST') {
      const b = await readJson(req); const Nf = require('./notify');
      const kind = V.oneOf(b.kind || 'versendet', Object.keys(Nf.KINDS), 'Mail-Art'); const to = V.email(b.to);
      if (!N.transport || !N.transport()) throw new V.BadRequest('Automatische E-Mails sind noch nicht eingerichtet: ' + (N.status().missing.join(', ') || 'Versandweg fehlt') + '.');
      const order = { id: 'test', number: 'AY-TEST-00001', viewToken: '', type: 'bestellung', total: 399, paymentStatus: 'bezahlt', paymentLabel: 'Online bezahlen (Mollie)', customer: { firstName: 'Test', lastName: 'Kunde', email: to }, items: [{ qty: 1, name: 'AYVO Smart-Home-Display', total: 399 }], tracking: { carrier: 'DHL', number: '00340434161234567890' } };
      const ret = { orderNumber: order.number, name: 'Test Kunde', email: to, items: [{ qty: 1, name: 'AYVO Smart-Home-Display' }], reason: 'Gefällt mir nicht', text: '', status: 'genehmigt', teamNote: 'Bitte gut verpackt zurückschicken.' };
      const msg = { name: 'Test Kunde', email: to, message: 'Das ist eine Test-Nachricht aus dem Team-Panel.' };
      const state = await N.send(kind, { order, ret, msg, reason: 'canceled' }, { force: true, to, throwErrors: true }).catch(e => { throw new V.BadRequest('Test-Mail fehlgeschlagen: ' + e.message); });
      db.tx(dd => audit(dd, who, 'mails.test', `Test-Mail „${kind}“ an ${to}`));
      return json(c.res, 200, { ok: state === 'gesendet', state }), true;
    }
    if (p === '/shop' && M === 'GET') return json(c.res, 200, d.settings.shop), true;
    if (p === '/shop' && M === 'PUT') {
      const b = await readJson(req); const old = d.settings.shop;
      const clean = {
        ordersOpen: !!b.ordersOpen, closedText: V.str(b.closedText ?? old.closedText, 300, { name: 'Text bei geschlossenem Shop' }),
        demoNotice: { enabled: !!(b.demoNotice || old.demoNotice).enabled, text: V.str((b.demoNotice || old.demoNotice).text, 300, { name: 'Demo-Hinweis' }) },
        announce: { enabled: !!(b.announce || {}).enabled, text: V.str((b.announce || {}).text, 160, { name: 'Aktionsleiste' }), link: V.str((b.announce || {}).link, 200, { name: 'Link' }) },
        preorderBonus: { enabled: !!(b.preorderBonus || {}).enabled, percent: V.num((b.preorderBonus || {}).percent ?? 10, { min: 0, max: 50, name: 'Bonus in %' }), limit: Math.floor(V.num((b.preorderBonus || {}).limit ?? 100, { min: 0, max: 100000, name: 'Anzahl' })), label: V.str((b.preorderBonus || {}).label, 80, { name: 'Bonus-Text' }) },
        lowStockAt: Math.floor(V.num(b.lowStockAt ?? 5, { min: 0, max: 1000, name: 'Lagerwarnung ab' })),
        cookieBanner: b.cookieBanner !== false,
        mailTexts: Object.fromEntries(['bestellung', 'anfrage', 'mollie', 'versand', 'bezahlt', 'zahlung_fehlgeschlagen', 'storniert'].map(k => [k, V.str((b.mailTexts || {})[k] ?? old.mailTexts[k], 600, { name: 'Mail-Text' })])),
        autoMails: old.autoMails,
        compat: V.arr(b.compat ?? old.compat, 60, 'Kompatibilität').map(x => ({ name: V.str(x.name, 60, { required: true, name: 'System' }), status: V.oneOf(x.status || 'unklar', ['ja', 'geplant', 'nein', 'unklar'], 'Status'), note: V.str(x.note, 200, { name: 'Hinweis' }) })),
        seo: { siteUrl: V.str((b.seo || old.seo).siteUrl, 200, { name: 'Website-Adresse' }).replace(/\/+$/, ''), description: V.str((b.seo || old.seo).description, 170, { name: 'Beschreibung' }) },
        privacyFaq: V.arr(b.privacyFaq ?? old.privacyFaq, 20, 'Datenschutz-FAQ').map(f => ({ q: V.str(f.q, 200, { required: true, name: 'Frage' }), a: V.str(f.a, 1500, { required: true, name: 'Antwort' }) })),
        maintenance: { enabled: !!(b.maintenance || old.maintenance || {}).enabled, text: V.str((b.maintenance || old.maintenance || {}).text, 300, { name: 'Wartungs-Text' }), until: V.str((b.maintenance || old.maintenance || {}).until, 5, { name: 'Wartung bis' }), label: V.str((b.maintenance || old.maintenance || {}).label, 40, { name: 'Wartungs-Stichwort' }) },
        company: Object.fromEntries(Object.keys(require('./legal').COMPANY_FIELDS).map(k => [k, V.str((b.company || old.company || {})[k], 200, { name: require('./legal').COMPANY_FIELDS[k] })])),
      };
      if (clean.company.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean.company.email)) throw new V.BadRequest('Firmendaten: E-Mail sieht nicht richtig aus.');
      if (clean.maintenance.until && !/^([01]\d|2[0-3]):[0-5]\d$/.test(clean.maintenance.until)) throw new V.BadRequest('Wartung bis: Uhrzeit bitte so: 20:00');
      if (clean.announce.link && !/^(\/|https:\/\/)/.test(clean.announce.link)) throw new V.BadRequest('Der Link der Aktionsleiste muss mit / oder https:// beginnen.');
      if (clean.seo.siteUrl && !/^https:\/\/[\w.-]+(:\d+)?$/.test(clean.seo.siteUrl)) throw new V.BadRequest('Website-Adresse bitte so: https://dein-shop.de');
      const changes = [];
      if (clean.ordersOpen !== old.ordersOpen) changes.push(clean.ordersOpen ? 'Bestellungen FREIGESCHALTET' : 'Bestellungen GESPERRT');
      if (clean.maintenance.enabled !== !!(old.maintenance || {}).enabled) changes.push(clean.maintenance.enabled ? 'Wartungsmodus AN' : 'Wartungsmodus AUS');
      db.tx(dd => { dd.settings.shop = { ...old, ...clean }; audit(dd, who, 'shop.einstellungen', changes.join(', ') || 'Shop-Einstellungen gespeichert'); });
      return json(c.res, 200, clean), true;
    }
    if ((m = p.match(/^\/orders\/([\w-]+)\/(notes|tracking|giftcards)$/)) && M === 'POST') {
      const o = d.orders.find(x => x.id === m[1]); if (!o) return fail(c.res, 404, 'Bestellung nicht gefunden.'), true;
      const b = await readJson(req);
      db.tx(dd => {
        const x = dd.orders.find(y => y.id === o.id);
        if (m[2] === 'notes') { x.notes = x.notes || []; x.notes.push({ at: now(), by: who, text: V.str(b.text, 1000, { required: true, name: 'Notiz' }) }); }
        if (m[2] === 'tracking') { x.tracking = { carrier: V.oneOf(b.carrier || 'DHL', ['DHL', 'DPD', 'Hermes', 'GLS', 'UPS', 'Deutsche Post', 'Andere'], 'Versanddienst'), number: V.str(b.number, 60, { name: 'Sendungsnummer' }) }; x.history.push({ at: now(), by: who, change: `Sendungsnummer: ${x.tracking.carrier} ${x.tracking.number}` }); }
        if (m[2] === 'giftcards') { const n = activateOrderGiftcards(dd, x); x.history.push({ at: now(), by: who, change: `${n} Gutscheinkarte(n) aktiviert` }); }
      });
      return json(c.res, 200, d.orders.find(x => x.id === o.id)), true;
    }
    if (p === '/legal-templates' && M === 'GET') return json(c.res, 200, require('./legal').LEGAL_TEMPLATES), true;
    if (p === '/legal-template' && M === 'POST') {
      const b = await readJson(req); const T = require('./legal').LEGAL_TEMPLATES;
      const keys = b.key === 'alle' ? Object.keys(T) : [V.oneOf(b.key, Object.keys(T), 'Rechtstext')];
      const done = [];
      db.tx(dd => { for (const k of keys) { if (!b.force && dd.settings.legal[k] && !/^\[Platzhalter/.test(dd.settings.legal[k])) continue; dd.settings.legal[k] = T[k]; done.push(k); } audit(dd, who, 'rechtstexte.vorlage', `Vorlage eingefügt: ${done.join(', ') || 'keine (schon ausgefüllt)'}`); });
      return json(c.res, 200, { ok: true, done }), true;
    }
    if (p === '/export' && M === 'GET') {
      // Nur für die Netlify-Version. Der echte Server gibt keine Passwort-Hashes und Gutschein-Codes heraus.
      const out = exportData(d); if (!c.demo) { out.users = []; out.giftcards = []; }
      return json(c.res, 200, out), true;
    }
    if (p === '/users' && M === 'GET') return json(c.res, 200, { roles: Object.fromEntries(Object.entries(ROLES).map(([k, v]) => [k, v.label])), users: d.users.map(u => ({ id: u.id, username: u.username, role: u.role, createdAt: u.createdAt })) }), true;
    if ((p === '/users' && M === 'POST') || ((m = p.match(/^\/users\/([\w-]+)$/)) && (M === 'PUT' || M === 'DELETE'))) {
      const me = c.user; if (!['owner', 'admin'].includes(me.role)) return fail(c.res, 403, 'Nur Inhaber und Admins dürfen Mitarbeiter verwalten.'), true;
      if (M === 'POST') {
        const b = await readJson(req);
        const username = V.str(b.username, 40, { required: true, name: 'Benutzername' }).toLowerCase();
        if (!/^[a-z0-9._-]{3,40}$/.test(username)) throw new V.BadRequest('Benutzername: 3–40 Zeichen, nur a–z, 0–9, Punkt, - und _.');
        if (d.users.some(u => u.username === username)) throw new V.BadRequest('Diesen Benutzernamen gibt es schon.');
        const role = V.oneOf(b.role, Object.keys(ROLES).filter(r => r !== 'owner'), 'Rolle');
        const probs = auth.passwordProblems(b.password); if (probs.length && !c.demo) throw new V.BadRequest('Das Passwort braucht ' + probs.join(' und ') + '.');
        const u = { id: crypto.randomUUID(), username, role, passwordHash: auth.hashPassword(String(b.password)), mustChangePassword: !c.demo, createdAt: now(), passwordChangedAt: null };
        db.tx(dd => { dd.users.push(u); audit(dd, who, 'mitarbeiter.neu', `${username} (${ROLES[role].label}) angelegt`); });
        return json(c.res, 201, { ok: true }), true;
      }
      const u = d.users.find(x => x.id === m[1]); if (!u) return fail(c.res, 404, 'Nicht gefunden.'), true;
      if (u.role === 'owner') return fail(c.res, 400, 'Der Inhaber-Zugang kann hier nicht geändert werden.'), true;
      if (M === 'DELETE') { db.tx(dd => { dd.users = dd.users.filter(x => x.id !== u.id); dd.sessions = dd.sessions.filter(s => s.userId !== u.id); audit(dd, who, 'mitarbeiter.geloescht', `${u.username} gelöscht`); }); return json(c.res, 200, { ok: true }), true; }
      const b = await readJson(req); const role = V.oneOf(b.role, Object.keys(ROLES).filter(r => r !== 'owner'), 'Rolle');
      db.tx(dd => { dd.users.find(x => x.id === u.id).role = role; audit(dd, who, 'mitarbeiter.rolle', `${u.username} → ${ROLES[role].label}`); });
      return json(c.res, 200, { ok: true }), true;
    }
    return false;
  }

  return { publicRoutes, teamRoutes, orderView, orderGate, priceCart: (cart, o) => priceCart(db.data, cart, o), issueGiftcards, mollieStart, applyMollieStatus, publicExtras: () => publicExtras(db.data), feedXml: (base, mu) => feedXml(db.data, base, mu), sitemapXml: base => sitemapXml(db.data, base) };
}

module.exports = { createExtras, publicEvents, EVENT_KINDS, exportData, PRIVATE_KEYS, migrate, defaultShop, allowed, ROLES, priceCart, discountUsage, issueGiftcards, activateOrderGiftcards, PLACE };
