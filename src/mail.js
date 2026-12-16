'use strict';
/* =====================================================================
   Bestellbestätigung per E-Mail
   Läuft im Node-Server UND in der Netlify-Funktion (gleicher Code).
   Versand über Resend (https://resend.com) – ohne Zusatzpakete, nur fetch.
   Ohne RESEND_API_KEY wird einfach keine E-Mail verschickt.
   ===================================================================== */
const Pricing = require('./pricing');

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const eur = n => (Math.round((+n || 0) * 100) / 100).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });

/* Baut Betreff, HTML und Text. order = gespeicherte Bestellung. */
function buildConfirmation(order, { shopName = 'Ayvo', contactEmail = '', test = false } = {}) {
  const isOrder = order.type === 'bestellung';
  const when = Pricing.formatDelivery(order.delivery);
  const subject = `${isOrder ? 'Bestellbestätigung' : 'Deine Anfrage'} ${order.number} – ${shopName}`;
  const lines = (order.items || []).map(i => ({ name: `${i.qty} × ${i.name}`, opts: (i.options || []).map(o => o.label).join(' · '), total: eur(i.total) }));
  const intro = isOrder
    ? `vielen Dank für deine Bestellung! Wir haben sie erhalten und bearbeiten sie jetzt.`
    : `vielen Dank für deine Anfrage! Sie ist bei uns angekommen. Es wurde nichts bezahlt – wir melden uns mit allen Details.`;
  const bank = isOrder && order.bank ? order.bank : null;
  const addr = order.shippingAddress || order.billing || {};
  const text = [
    `Hallo ${order.customer.firstName},`, '', intro, '',
    `Nummer: ${order.number}`,
    ...(when ? [`Voraussichtliche Lieferung: ${when} (Werktage, ca.)`] : []), '',
    ...lines.map(l => `${l.name}${l.opts ? ' (' + l.opts + ')' : ''}: ${l.total}`),
    `Versand: ${order.shipping ? eur(order.shipping) : 'kostenlos'}`,
    `Gesamt: ${eur(order.total)}`, '',
    ...(order.gift ? [`Als Geschenk verpackt${order.gift.message ? ' – Grußkarte: „' + order.gift.message + '“' : ''}`, ''] : []),
    ...(bank ? ['Bitte überweise den Betrag:', `Empfänger: ${bank.accountHolder}`, `IBAN: ${bank.iban}`, ...(bank.bic ? [`BIC: ${bank.bic}`] : []), `Verwendungszweck: ${order.number}`, ''] : []),
    `Lieferadresse: ${[addr.company, addr.street, `${addr.zip || ''} ${addr.city || ''}`.trim(), addr.country].filter(Boolean).join(', ')}`, '',
    ...(test ? ['Hinweis: Das ist eine Test-Version des Shops. Preise und Produkte sind Beispieldaten.', ''] : []),
    contactEmail ? `Fragen? Antworte einfach auf diese E-Mail oder schreib an ${contactEmail}.` : 'Fragen? Antworte einfach auf diese E-Mail.',
    '', `Dein ${shopName}-Team`,
  ].join('\n');

  const row = (a, b, strong) => `<tr><td style="padding:8px 0;color:#3c3f46;${strong ? 'font-weight:700;color:#111214' : ''}">${a}</td><td style="padding:8px 0;text-align:right;white-space:nowrap;${strong ? 'font-weight:700' : ''}">${b}</td></tr>`;
  const html = `<!doctype html><html lang="de"><body style="margin:0;background:#f5f5f7;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#111214">
<div style="max-width:560px;margin:0 auto;padding:32px 20px">
  <p style="margin:0 0 24px;font-size:20px;font-style:italic;font-weight:600;letter-spacing:.01em"><span style="color:#1f5fd6">//</span> ${esc(shopName)}</p>
  <div style="background:#fff;border-radius:20px;padding:28px;border:1px solid #e4e5ea">
    <h1 style="margin:0 0 6px;font-size:24px">${isOrder ? 'Danke für deine Bestellung!' : 'Danke für deine Anfrage!'}</h1>
    <p style="margin:0 0 18px;color:#5b5f69">Hallo ${esc(order.customer.firstName)}, ${esc(intro)}</p>
    <p style="margin:0 0 4px;font-size:13px;color:#5b5f69">Nummer</p><p style="margin:0 0 16px;font-weight:700">${esc(order.number)}</p>
    ${when ? `<div style="background:#eef3ff;border-radius:14px;padding:14px 16px;margin:0 0 18px"><p style="margin:0;font-size:13px;color:#1f5fd6;font-weight:700">Voraussichtliche Lieferung</p><p style="margin:4px 0 0;font-size:17px;font-weight:700">${esc(when)}</p><p style="margin:4px 0 0;font-size:12px;color:#5b5f69">Ungefährer Zeitraum in Werktagen. Wir melden uns, sobald dein Paket unterwegs ist.</p></div>` : ''}
    <table style="width:100%;border-collapse:collapse;font-size:14px">
      ${lines.map(l => row(`${esc(l.name)}${l.opts ? `<br><span style="font-size:12px;color:#7a7e88">${esc(l.opts)}</span>` : ''}`, esc(l.total))).join('')}
      ${row('Versand', order.shipping ? esc(eur(order.shipping)) : 'kostenlos')}
      ${row('Gesamt', esc(eur(order.total)), true)}
    </table>
    ${order.gift ? `<p style="margin:16px 0 0;font-size:14px">Als Geschenk verpackt${order.gift.message ? ` – Grußkarte: „${esc(order.gift.message)}“` : ''}</p>` : ''}
    ${bank ? `<div style="border:1px solid #e4e5ea;border-radius:14px;padding:14px 16px;margin-top:18px;font-size:14px"><p style="margin:0 0 6px;font-weight:700">Bitte überweise den Betrag</p>Empfänger: ${esc(bank.accountHolder)}<br>IBAN: ${esc(bank.iban)}${bank.bic ? `<br>BIC: ${esc(bank.bic)}` : ''}<br>Verwendungszweck: <b>${esc(order.number)}</b></div>` : ''}
    <p style="margin:18px 0 0;font-size:13px;color:#5b5f69">Lieferadresse: ${esc([addr.company, addr.street, `${addr.zip || ''} ${addr.city || ''}`.trim(), addr.country].filter(Boolean).join(', '))}</p>
  </div>
  ${test ? '<p style="margin:16px 4px 0;font-size:12px;color:#7a7e88">Hinweis: Das ist eine Test-Version des Shops. Preise und Produkte sind Beispieldaten.</p>' : ''}
  <p style="margin:16px 4px 0;font-size:12px;color:#7a7e88">Fragen? Antworte einfach auf diese E-Mail${contactEmail ? ` oder schreib an ${esc(contactEmail)}` : ''}.</p>
</div></body></html>`;
  return { subject, html, text };
}

/* Schickt die E-Mail über Resend. Wirft bei Fehlern. */
async function sendResend({ apiKey, from, to, bcc, replyTo, subject, html, text }) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [to], ...(bcc ? { bcc: [bcc] } : {}), ...(replyTo ? { reply_to: replyTo } : {}), subject, html, text }),
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) { let m = ''; try { m = (await r.json()).message || ''; } catch { } throw new Error(`Resend ${r.status}${m ? ': ' + m : ''}`); }
  return r.json();
}

/* Mailer aus Umgebungsvariablen. Gibt null zurück, wenn nichts eingerichtet ist. */
function mailerFromEnv(env) {
  if (!env.RESEND_API_KEY || !env.MAIL_FROM) return null;
  return async (order, opts) => {
    const m = buildConfirmation(order, opts);
    return sendResend({ apiKey: env.RESEND_API_KEY, from: env.MAIL_FROM, to: order.customer.email, bcc: env.MAIL_BCC || undefined, replyTo: env.MAIL_REPLY_TO || env.MAIL_BCC || undefined, ...m });
  };
}

module.exports = { buildConfirmation, sendResend, mailerFromEnv, esc };
