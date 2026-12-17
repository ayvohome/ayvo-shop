'use strict';
/* =====================================================================
   Netlify-Funktion: Bezahlen mit Mollie
   Adresse im Browser:  /.netlify/functions/mollie

   GET  ?check=1   -> { ok, mode }   „Verbindung testen“ im Team-Panel
   GET  ?id=tr_…   -> { status, order, amount }   Status einer Zahlung
   POST { order: { number, items, shippingMethod, discountCode, total }, redirectUrl }
                   -> { checkoutUrl, id }   Zahlung anlegen

   Umgebungsvariable in Netlify (Site configuration -> Environment variables):
     MOLLIE_API_KEY   test_… oder live_… aus dem Mollie-Dashboard.
                      GEHEIM: steht nur hier, nie im Website-Code.

   Sicherheit: Der Preis kommt NIE vom Browser. Die Funktion lädt die
   veröffentlichten Shop-Daten (shop-daten.json dieser Website) und rechnet
   Produkte, Optionen, Versand, Sets, Vorbestell-Bonus und Rabattcode selbst
   nach – mit demselben Code wie der Shop. Weicht die Summe ab, gibt es
   keine Zahlung.
   ===================================================================== */
const load = (n, f = n) => { try { return require('./' + f); } catch { return require('../../../src/' + n); } };
const Pricing = load('pricing');
const Offers = load('offers');
const { createMollie } = load('mollie', 'mollie-api');

const res = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) });
const hits = new Map();
function tooMany(ip, max = 20, windowMs = 10 * 60e3) {
  const t = Date.now(); const list = (hits.get(ip) || []).filter(x => t - x < windowMs);
  list.push(t); hits.set(ip, list); return list.length > max;
}

/* Website-Adresse: nur aus Netlify selbst (nicht aus der Anfrage – sonst könnte man fremde Preise unterschieben) */
const siteUrl = () => String(process.env.URL || process.env.DEPLOY_PRIME_URL || '').replace(/\/+$/, '');

let cache = null;
async function shopData() {
  if (cache && Date.now() - cache.at < 60e3) return cache.data;
  const base = siteUrl(); if (!base) throw new Error('Website-Adresse unbekannt');
  const r = await fetch(base + '/shop-daten.json', { headers: { 'Cache-Control': 'no-cache' } });
  if (!r.ok) throw new Error('shop-daten.json nicht gefunden');
  const data = await r.json();
  cache = { at: Date.now(), data };
  return data;
}

const isBuyable = p => p.status === 'published' && p.availability !== 'out_of_stock' && p.availability !== 'coming_soon' && (p.stock == null || p.stock > 0);

/* Gleiche Rechnung wie im Shop (src/app.js quoteCart + src/extras.js priceCart) */
function price(d, order) {
  const items = Array.isArray(order.items) ? order.items.slice(0, 50) : [];
  if (!items.length) throw new Error('Der Warenkorb ist leer.');
  const lines = [];
  for (const it of items) {
    const p = (d.products || []).find(x => x.id === String(it.productId));
    const qty = Math.floor(Number(it.qty));
    if (!p || !isBuyable(p)) throw new Error('Ein Produkt ist nicht mehr erhältlich.');
    if (!(qty >= 1 && qty <= 10)) throw new Error('Menge muss zwischen 1 und 10 liegen.');
    const q = Pricing.quote(p, it.selection);
    if (!q.ok) throw new Error(`${p.name}: ${q.errors.join(' ')}`);
    lines.push({ productId: p.id, qty, unit: q.unit, total: Pricing.round(q.unit * qty), preorder: p.availability === 'preorder' });
  }
  const subtotal = Pricing.round(lines.reduce((s, l) => s + l.total, 0));
  const ships = (d.settings && d.settings.shippingMethods) || [];
  const method = ships.find(x => x.id === order.shippingMethod) || ships[0];
  const shop = (d.settings && d.settings.shop) || {};
  const bundles = Offers.bundleDiscounts(lines, d.bundles || []);
  const afterBundles = Offers.round(subtotal - bundles.reduce((s, b) => s + b.amount, 0));
  // Vorbestell-Bonus: ohne Server kann die Funktion nicht zählen, wie viele schon bestellt haben
  const pre = Offers.preorderBonus(shop.preorderBonus, lines, 0);
  const base = Offers.round(afterBundles - (pre ? Math.min(afterBundles, pre.amount) : 0));
  let discount = null;
  if (order.discountCode) {
    const code = Offers.normCode(order.discountCode);
    const disc = (d.discounts || []).find(x => Offers.normCode(x.code) === code);
    const chk = Offers.checkDiscount(disc, base, { total: 0, customer: 0 });
    if (!chk.ok) throw new Error(chk.error);
    discount = disc;
  }
  return Offers.summary({ lines, subtotal, shipMethod: method, shippingCost: Pricing.shippingCost, bundles, preorder: pre, discount, giftBalance: 0 });
}

exports.handler = async (event) => {
  const mollie = createMollie(process.env.MOLLIE_API_KEY);
  const q = event.queryStringParameters || {};
  const ip = (event.headers && (event.headers['x-nf-client-connection-ip'] || event.headers['client-ip'])) || 'x';
  try {
    if (event.httpMethod === 'GET') {
      if (q.check) return res(200, { ok: !!mollie, mode: mollie ? mollie.mode : null, site: !!siteUrl() });
      if (!mollie) return res(503, { error: 'Mollie ist nicht eingerichtet.' });
      if (!/^tr_\w{4,40}$/.test(q.id || '')) return res(400, { error: 'Zahlungs-ID fehlt.' });
      if (tooMany(ip, 60)) return res(429, { error: 'Zu viele Anfragen.' });
      const pay = await mollie.get(q.id);
      return res(200, { status: pay.status, order: pay.metadata.order || null, amount: pay.amount && pay.amount.value });
    }
    if (event.httpMethod !== 'POST') return res(405, { error: 'Nur GET/POST' });
    if (!mollie) return res(503, { error: 'Mollie ist noch nicht eingerichtet (MOLLIE_API_KEY fehlt in Netlify).' });
    if (tooMany(ip)) return res(429, { error: 'Zu viele Versuche. Bitte in ein paar Minuten noch einmal.' });
    let b; try { b = JSON.parse(event.body || '{}'); } catch { return res(400, { error: 'Ungültige Anfrage.' }); }
    const o = b.order || {};
    if (!/^AY-\d{4}-\d{5}$/.test(o.number || '')) return res(400, { error: 'Bestellnummer fehlt.' });
    if (o.giftCode) return res(400, { error: 'Gutscheinkarten können in dieser Website-Version nicht mit Mollie eingelöst werden. Bitte Vorkasse wählen.' });
    // Rücksprung nur auf diese Website
    const site = siteUrl();
    let back; try { back = new URL(String(b.redirectUrl || '')); } catch { return res(400, { error: 'Rücksprung-Adresse fehlt.' }); }
    const allowed = [site, process.env.DEPLOY_PRIME_URL, process.env.DEPLOY_URL].filter(Boolean).map(u => new URL(u).origin);
    if (!allowed.includes(back.origin) || !back.pathname.startsWith('/bestellung/')) return res(400, { error: 'Rücksprung-Adresse nicht erlaubt.' });

    const d = await shopData();
    const sh = (d.settings && d.settings.shop) || {};
    if (!sh.ordersOpen) return res(403, { error: sh.closedText || 'Bestellen ist noch nicht freigeschaltet.' });
    const mc = (d.payment && d.payment.mollie) || {};
    if (!mc.enabled) return res(403, { error: 'Mollie ist im Shop nicht eingeschaltet.' });
    const sum = price(d, o);
    if (!(sum.total >= 1)) return res(400, { error: 'Mollie braucht mindestens 1,00 €.' });
    if (o.total != null && Math.abs(Number(o.total) - sum.total) > 0.009) {
      return res(409, { error: `Der Preis hat sich geändert (jetzt ${sum.total.toFixed(2).replace('.', ',')} €). Bitte Warenkorb neu laden.`, total: sum.total });
    }
    const pay = await mollie.create({ amount: sum.total, description: `AYVO Bestellung ${o.number}`, redirectUrl: back.toString(), metadata: { order: o.number } });
    if (!pay.checkoutUrl) throw new Error('Mollie hat keine Bezahlseite geliefert.');
    return res(200, { checkoutUrl: pay.checkoutUrl, id: pay.id, total: sum.total });
  } catch (e) {
    const msg = String(e && e.message || e);
    const user = /Produkt|Menge|Warenkorb|Code|Rabatt|Mindest|gültig|abgelaufen|aktiv/i.test(msg);
    console.error('mollie:', msg);
    return res(user ? 400 : 502, { error: user ? msg : 'Mollie ist gerade nicht erreichbar. Bitte gleich noch einmal versuchen.' });
  }
};
// Für Tests
exports._price = price;
