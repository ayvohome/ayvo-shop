'use strict';
/* =====================================================================
   Netlify-Funktion: Bestellbestätigung per E-Mail (Resend)
   Adresse im Browser:  /.netlify/functions/bestellbestaetigung

   GET              -> { active: true/false }  (für die Anzeige im Admin)
   POST {test:true} -> Test-Mail, geht NUR an MAIL_BCC (deine eigene Adresse)
   POST {order}     -> Bestätigung an den Kunden (+ Kopie an MAIL_BCC)

   Umgebungsvariablen in Netlify (Site configuration -> Environment variables):
     RESEND_API_KEY  Schlüssel von resend.com (geheim, steht NIE im Browser)
     MAIL_FROM       z. B. Ayvo <bestellung@deine-domain.de>
     MAIL_BCC        deine Adresse – bekommt eine Kopie jeder Bestellung
     MAIL_TESTHINWEIS=aus  entfernt den Satz "Test-Version" aus der E-Mail
   Ohne diese Werte antwortet die Funktion nur "aus" – der Shop läuft normal weiter.
   ===================================================================== */
// Beim Bauen wird mail.js neben diese Datei kopiert; im Projekt liegt sie in src/
let M; try { M = require('./mail'); } catch { M = require('../../../src/mail'); }
const { buildConfirmation, sendResend } = M;

const hits = new Map(); // einfache Bremse pro IP (gilt pro laufender Instanz)
function tooMany(ip, max = 5, windowMs = 60 * 60e3) {
  const t = Date.now(); const list = (hits.get(ip) || []).filter(x => t - x < windowMs);
  list.push(t); hits.set(ip, list); return list.length > max;
}
const res = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) });
const str = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
const num = v => { const n = Number(v); return Number.isFinite(n) && n >= 0 && n < 1e6 ? Math.round(n * 100) / 100 : 0; };
const MAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/* Nimmt nur genau die Felder an, die in der E-Mail vorkommen. */
function cleanOrder(o) {
  if (!o || !/^AY-\d{4}-\d{5}$/.test(o.number || '')) throw new Error('Bestellnummer fehlt');
  const email = str(o.customer && o.customer.email, 200);
  if (!MAIL_RE.test(email)) throw new Error('E-Mail ungültig');
  const addr = a => a ? { company: str(a.company, 100), street: str(a.street, 120), zip: str(a.zip, 12), city: str(a.city, 80), country: str(a.country, 60) } : null;
  const items = (Array.isArray(o.items) ? o.items : []).slice(0, 30).map(i => ({
    qty: Math.max(1, Math.min(99, Math.floor(+i.qty || 1))), name: str(i.name, 120), total: num(i.total),
    options: (Array.isArray(i.options) ? i.options : []).slice(0, 12).map(x => ({ label: str(x && x.label, 80) })),
  }));
  if (!items.length) throw new Error('Keine Artikel');
  const d = o.delivery || {};
  return {
    number: o.number, type: o.type === 'bestellung' ? 'bestellung' : 'anfrage',
    customer: { firstName: str(o.customer.firstName, 80) || 'du', email },
    billing: addr(o.billing), shippingAddress: addr(o.shippingAddress),
    items, shipping: num(o.shipping), total: num(o.total),
    delivery: DATE_RE.test(d.from) && DATE_RE.test(d.to) ? { from: d.from, to: d.to } : null,
    gift: o.gift && o.gift.wrap ? { wrap: true, message: str(o.gift.message, 300) } : null,
    // Bankdaten NIE vom Browser übernehmen: sonst könnte jemand Ayvo-Mails mit seiner eigenen IBAN verschicken
    bank: null,
  };
}

exports.handler = async (event) => {
  const env = process.env;
  const active = !!(env.RESEND_API_KEY && env.MAIL_FROM);
  if (event.httpMethod === 'GET') return res(200, { active, copyTo: env.MAIL_BCC ? env.MAIL_BCC.replace(/^(.)[^@]*(@.*)$/, '$1•••$2') : '' });
  if (event.httpMethod !== 'POST') return res(405, { error: 'Nur GET/POST' });
  // Nur Aufrufe von der eigenen Seite annehmen
  const origin = event.headers.origin || event.headers.Origin || '';
  const host = event.headers.host || '';
  let from = ''; try { from = new URL(origin).host; } catch { }
  if (!from || from !== host) return res(403, { error: 'Nicht erlaubt' });
  if (!active) return res(200, { mail: 'aus' });
  const ip = event.headers['x-nf-client-connection-ip'] || event.headers['x-forwarded-for'] || 'x';
  if (tooMany(ip)) return res(429, { error: 'Zu viele E-Mails. Bitte später erneut versuchen.' });
  let body; try { body = JSON.parse(event.body || '{}'); } catch { return res(400, { error: 'Ungültige Anfrage' }); }

  try {
    if (body.test) {
      if (!env.MAIL_BCC) return res(400, { error: 'Für die Test-Mail bitte MAIL_BCC (deine Adresse) in Netlify eintragen.' });
      const demo = { number: 'AY-2026-00000', type: 'anfrage', customer: { firstName: 'Team', email: env.MAIL_BCC }, billing: { street: 'Musterstraße 1', zip: '12345', city: 'Musterstadt', country: 'Deutschland' }, items: [{ qty: 1, name: 'Test-Artikel', total: 0, options: [] }], shipping: 0, total: 0, delivery: null };
      const m = buildConfirmation(demo, { test: true });
      await sendResend({ apiKey: env.RESEND_API_KEY, from: env.MAIL_FROM, to: env.MAIL_BCC, subject: 'Test: ' + m.subject, html: m.html, text: m.text });
      return res(200, { mail: 'gesendet', to: env.MAIL_BCC });
    }
    const order = cleanOrder(body.order);
    const m = buildConfirmation(order, { test: env.MAIL_TESTHINWEIS !== 'aus' });
    await sendResend({ apiKey: env.RESEND_API_KEY, from: env.MAIL_FROM, to: order.customer.email, bcc: env.MAIL_BCC || undefined, replyTo: env.MAIL_BCC || undefined, ...m });
    return res(200, { mail: 'gesendet' });
  } catch (e) {
    console.log('Mail-Fehler:', e.message);
    return res(502, { mail: 'fehler', error: 'E-Mail konnte nicht gesendet werden.' });
  }
};
exports.cleanOrder = cleanOrder;
