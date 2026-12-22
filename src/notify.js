'use strict';
/* =====================================================================
   Automatische Status-E-Mails (Version 8.5)
   - an Kunden: Zahlung erhalten, Zahlung hat nicht geklappt, versendet,
     storniert, Geld erstattet, Retoure angemeldet + Retouren-Status
   - ans Team: neue Bestellung, neue Retoure, neue Kontakt-Nachricht

   Versand (das Erste, was eingerichtet ist, gewinnt):
   1. Resend  – RESEND_API_KEY + MAIL_FROM in .env (eigene Domain nötig)
   2. EmailJS – vom Server aus. Braucht im Team-Panel: Service ID + Public Key
      (wie bei der Bestätigung), eine zweite Vorlage „Status“ (Template ID)
      und den Private Key. In EmailJS muss unter Account → Security
      „Allow EmailJS API for non-browser applications“ an sein.
   Ohne Einrichtung passiert einfach nichts – der Shop läuft normal weiter.
   Ein Fehler beim Versand stoppt nie eine Bestellung.
   ===================================================================== */
const { esc, sendResend } = require('./mail');

const eur = n => (Math.round((+n || 0) * 100) / 100).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
const now = () => new Date().toISOString();

/* Alle Mail-Arten mit Name fürs Team-Panel. team: true = geht ans Team, nicht an den Kunden */
const KINDS = {
  bezahlt: { label: 'Zahlung ist angekommen' },
  zahlung_fehlgeschlagen: { label: 'Zahlung hat nicht geklappt (abgebrochen, abgelaufen, fehlgeschlagen)' },
  versendet: { label: 'Bestellung ist versendet (mit Sendungsnummer, wenn eingetragen)' },
  storniert: { label: 'Bestellung wurde storniert' },
  erstattet: { label: 'Geld wurde erstattet' },
  retoure_angemeldet: { label: 'Retoure ist angekommen (Bestätigung an Kunden)' },
  retoure_status: { label: 'Retoure: genehmigt, Paket erhalten, erstattet oder abgelehnt' },
  team_bestellung: { label: 'Ans Team: neue Bestellung oder Anfrage', team: true },
  team_retoure: { label: 'Ans Team: neue Retoure', team: true },
  team_nachricht: { label: 'Ans Team: neue Nachricht übers Kontaktformular', team: true },
};
const defaults = () => ({ teamEmail: '', statusTemplateId: '', on: Object.fromEntries(Object.keys(KINDS).map(k => [k, true])) });

const TRACK = {
  DHL: n => `https://www.dhl.de/de/privatkunden/pakete-empfangen/verfolgen.html?piececode=${encodeURIComponent(n)}`,
  'Deutsche Post': n => `https://www.deutschepost.de/de/s/sendungsverfolgung.html?piececode=${encodeURIComponent(n)}`,
  DPD: n => `https://tracking.dpd.de/status/de_DE/parcel/${encodeURIComponent(n)}`,
  GLS: n => `https://gls-group.com/DE/de/paketverfolgung?match=${encodeURIComponent(n)}`,
  UPS: n => `https://www.ups.com/track?loc=de_DE&tracknum=${encodeURIComponent(n)}`,
  Hermes: n => `https://www.myhermes.de/empfangen/sendungsverfolgung/sendungsinformation#${encodeURIComponent(n)}`,
};
const trackingUrl = t => (t && t.number && TRACK[t.carrier] ? TRACK[t.carrier](t.number) : '');

/* ---------- Ein gemeinsames, schlichtes Layout für alle Mails ---------- */
function layout({ shopName = 'Ayvo', title, intro, rows = [], box = '', button = null, foot = '' }) {
  const row = (a, b, strong) => `<tr><td style="padding:7px 0;color:#3c3f46;${strong ? 'font-weight:700;color:#111214' : ''}">${a}</td><td style="padding:7px 0;text-align:right;${strong ? 'font-weight:700' : ''}">${b}</td></tr>`;
  const html = `<!doctype html><html lang="de"><body style="margin:0;background:#f5f5f7;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#111214">
<div style="max-width:560px;margin:0 auto;padding:32px 20px">
  <p style="margin:0 0 24px;font-size:20px;font-weight:700;letter-spacing:.02em;color:#111214">${esc(shopName)}</p>
  <div style="background:#fff;border-radius:20px;padding:28px;border:1px solid #e4e5ea">
    <h1 style="margin:0 0 8px;font-size:23px">${esc(title)}</h1>
    <p style="margin:0 0 18px;color:#3c3f46;line-height:1.5">${intro}</p>
    ${rows.length ? `<table style="width:100%;border-collapse:collapse;font-size:14px">${rows.map(r => row(esc(r[0]), esc(r[1]), r[2])).join('')}</table>` : ''}
    ${box ? `<div style="background:#eef3ff;border-radius:14px;padding:14px 16px;margin:18px 0 0;font-size:14px;line-height:1.5">${box}</div>` : ''}
    ${button ? `<p style="margin:22px 0 0"><a href="${esc(button.url)}" style="display:inline-block;background:#2f6fe4;color:#fff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:999px">${esc(button.label)}</a></p>` : ''}
  </div>
  ${foot ? `<p style="margin:16px 4px 0;font-size:12px;color:#7a7e88;line-height:1.5">${foot}</p>` : ''}
</div></body></html>`;
  return html;
}
/* Aus dem HTML einen lesbaren Text machen (für Mail-Programme ohne HTML) */
const toText = html => html.replace(/<(br|\/p|\/tr|\/h1|\/div)>/gi, '\n').replace(/<\/td><td[^>]*>/gi, ': ').replace(/<a [^>]*href="([^"]+)"[^>]*>([^<]*)<\/a>/gi, '$2: $1').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

/* ---------- Inhalte der einzelnen Mails ----------
   ctx: { order, ret, msg, site, contact, mailTexts, reason } */
function build(kind, ctx) {
  const { order: o, ret, msg, site, contact } = ctx;
  const T = ctx.mailTexts || {};
  const hi = o ? `Hallo ${esc(o.customer.firstName)}, ` : ret ? `Hallo ${esc((ret.name || '').split(' ')[0])}, ` : '';
  const orderLink = o && o.viewToken ? `${site}/bestellung/${encodeURIComponent(o.number)}?t=${encodeURIComponent(o.viewToken)}` : `${site}/bestellstatus`;
  const foot = `Fragen? Antworte einfach auf diese E-Mail${contact ? ` oder schreib an ${esc(contact)}` : ''}.`;
  const sum = o ? [...(o.items || []).map(i => [`${i.qty} × ${i.name}`, eur(i.total)]), ['Gesamt', eur(o.total), true]] : [];
  const nr = o ? o.number : ret ? ret.orderNumber : '';
  let subject, p;
  switch (kind) {
    case 'bezahlt':
      subject = `Zahlung erhalten – Bestellung ${nr}`;
      p = { title: 'Deine Zahlung ist da', intro: `${hi}${esc(T.bezahlt || 'wir haben deine Zahlung erhalten. Jetzt machen wir deine Bestellung fertig.')}`, rows: sum, button: { label: 'Bestellung ansehen', url: orderLink } };
      break;
    case 'zahlung_fehlgeschlagen': {
      const why = { canceled: 'abgebrochen', expired: 'abgelaufen', failed: 'fehlgeschlagen' }[ctx.reason] || 'nicht abgeschlossen';
      subject = `Deine Zahlung hat nicht geklappt – Bestellung ${nr}`;
      p = { title: 'Deine Zahlung hat nicht geklappt', intro: `${hi}die Zahlung für deine Bestellung wurde ${why}. Es wurde nichts abgebucht. ${esc(T.zahlung_fehlgeschlagen || 'Deine Bestellung ist noch da – du kannst einfach noch einmal bezahlen.')}`, rows: sum, button: { label: 'Jetzt bezahlen', url: orderLink } };
      break;
    }
    case 'versendet': {
      const t = o.tracking && o.tracking.number ? o.tracking : null; const tu = trackingUrl(t);
      subject = `Deine Bestellung ${nr} ist unterwegs`;
      p = { title: 'Dein Paket ist unterwegs', intro: `${hi}${esc(T.versand || 'gute Nachrichten: Deine Bestellung ist unterwegs!')}`, rows: sum,
        box: t ? `<b>Sendungsnummer (${esc(t.carrier)})</b><br>${esc(t.number)}` : 'Die Sendungsnummer bekommst du, sobald sie da ist.',
        button: tu ? { label: 'Paket verfolgen', url: tu } : { label: 'Bestellung ansehen', url: orderLink } };
      break;
    }
    case 'storniert':
      subject = `Bestellung ${nr} storniert`;
      p = { title: 'Deine Bestellung wurde storniert', intro: `${hi}${esc(T.storniert || 'deine Bestellung wurde storniert.')}${o.paymentStatus === 'bezahlt' ? ' Was du schon bezahlt hast, bekommst du von uns zurück.' : ''}`, rows: sum };
      break;
    case 'erstattet':
      subject = `Geld erstattet – Bestellung ${nr}`;
      p = { title: 'Dein Geld ist auf dem Weg zurück', intro: `${hi}wir haben ${esc(eur(o.total))} für deine Bestellung erstattet. Je nach Bank kann es ein paar Tage dauern, bis du es siehst.` };
      break;
    case 'retoure_angemeldet':
      subject = `Retoure angemeldet – Bestellung ${nr}`;
      p = { title: 'Deine Retoure ist bei uns', intro: `${hi}wir haben deine Retoure erhalten und prüfen sie. Wir melden uns mit den nächsten Schritten. Bitte schick noch nichts zurück, bis wir uns gemeldet haben.`, rows: ret.items.map(i => [`${i.qty} × ${i.name}`, '']), box: `<b>Grund:</b> ${esc(ret.reason)}${ret.text ? `<br>${esc(ret.text)}` : ''}` };
      break;
    case 'retoure_status': {
      const S = {
        genehmigt: ['Deine Retoure ist genehmigt', 'deine Retoure ist genehmigt. Du kannst das Paket jetzt zurückschicken.'],
        erhalten: ['Dein Paket ist bei uns', 'dein Rücksende-Paket ist bei uns angekommen. Wir prüfen es und melden uns.'],
        erstattet: ['Deine Retoure ist erstattet', 'wir haben dir das Geld für deine Retoure erstattet. Je nach Bank kann es ein paar Tage dauern.'],
        abgelehnt: ['Zu deiner Retoure', 'leider können wir deine Retoure so nicht annehmen.'],
      }[ret.status] || ['Neuigkeiten zu deiner Retoure', 'es gibt Neuigkeiten zu deiner Retoure.'];
      subject = `${S[0]} – Bestellung ${nr}`;
      p = { title: S[0], intro: `${hi}${esc(S[1])}`, box: ret.teamNote ? `<b>Hinweis von uns:</b><br>${esc(ret.teamNote)}` : '' };
      break;
    }
    case 'team_bestellung':
      subject = `Neue ${o.type === 'bestellung' ? 'Bestellung' : 'Anfrage'} ${nr} – ${eur(o.total)}`;
      p = { title: `Neue ${o.type === 'bestellung' ? 'Bestellung' : 'Anfrage'}`, intro: `${esc(o.customer.firstName)} ${esc(o.customer.lastName || '')} (${esc(o.customer.email)}) hat bestellt. Zahlung: ${esc(o.paymentLabel || '')}.`, rows: sum, button: { label: 'Im Team-Panel öffnen', url: `${site}/team` } };
      break;
    case 'team_retoure':
      subject = `Neue Retoure – Bestellung ${nr}`;
      p = { title: 'Neue Retoure', intro: `${esc(ret.name)} (${esc(ret.email)}) hat eine Retoure angemeldet.`, rows: ret.items.map(i => [`${i.qty} × ${i.name}`, '']), box: `<b>Grund:</b> ${esc(ret.reason)}${ret.text ? `<br>${esc(ret.text)}` : ''}`, button: { label: 'Im Team-Panel öffnen', url: `${site}/team` } };
      break;
    case 'team_nachricht':
      subject = `Neue Nachricht von ${msg.name}`;
      p = { title: 'Neue Nachricht', intro: `${esc(msg.name)} (${esc(msg.email)}) hat über das Kontaktformular geschrieben. Antworte einfach auf diese E-Mail.`, box: esc(msg.message).replace(/\n/g, '<br>') };
      break;
    default: throw new Error('Unbekannte Mail-Art: ' + kind);
  }
  const html = layout({ ...p, foot: KINDS[kind].team ? 'Automatische Nachricht aus dem AYVO Shop.' : foot });
  return { subject, html, text: toText(html) };
}

/* EmailJS vom Server aus (REST-API mit Private Key) */
async function sendEmailjs({ serviceId, templateId, publicKey, privateKey, params }) {
  const r = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(10000),
    body: JSON.stringify({ service_id: serviceId, template_id: templateId, user_id: publicKey, accessToken: privateKey, template_params: params }),
  });
  if (!r.ok) {
    const m = (await r.text().catch(() => '')).slice(0, 200);
    if (r.status === 403 && /non-browser/i.test(m)) throw new Error('EmailJS blockiert Server-Mails: In EmailJS unter Account → Security „Allow EmailJS API for non-browser applications“ einschalten.');
    throw new Error(`EmailJS ${r.status}${m ? ': ' + m : ''}`);
  }
}

/* ---------- Der Notifier ---------- */
function createNotifier({ db, env = {}, baseUrl = '', log = console.log }) {
  const cfg = () => { const a = (db.data.settings.shop || {}).autoMails || {}; const d = defaults(); return { ...d, ...a, on: { ...d.on, ...(a.on || {}) } }; };
  const site = () => (((db.data.settings.shop || {}).seo || {}).siteUrl || baseUrl || '').replace(/\/+$/, '');
  const contact = () => { const e = (db.data.settings.contact || {}).email || ''; return /^\[/.test(e) ? '' : e; };
  const teamAddress = () => cfg().teamEmail || env.MAIL_TEAM || contact();

  /* Welcher Versandweg ist bereit? */
  function transport() {
    if (env.RESEND_API_KEY && env.MAIL_FROM) return { kind: 'resend' };
    const ej = db.data.settings.emailjs || {}; const c = cfg();
    const privateKey = env.EMAILJS_PRIVATE_KEY || (db.data.mailSecrets || {}).emailjsPrivateKey || '';
    if (ej.serviceId && ej.publicKey && c.statusTemplateId && privateKey) return { kind: 'emailjs', serviceId: ej.serviceId, publicKey: ej.publicKey, templateId: c.statusTemplateId, privateKey };
    return null;
  }
  function status() {
    const t = transport(); const c = cfg(); const ej = db.data.settings.emailjs || {};
    const missing = [];
    if (!t) {
      if (!ej.serviceId || !ej.publicKey) missing.push('Service ID und Public Key (oben bei der Bestätigungs-E-Mail)');
      if (!c.statusTemplateId) missing.push('Template ID der Status-Vorlage');
      if (!(env.EMAILJS_PRIVATE_KEY || (db.data.mailSecrets || {}).emailjsPrivateKey)) missing.push('Private Key');
    }
    return { active: !!t, via: t ? t.kind : null, missing, teamEmail: c.teamEmail, teamAddress: teamAddress(), statusTemplateId: c.statusTemplateId, on: c.on, privateKeySet: !!(db.data.mailSecrets || {}).emailjsPrivateKey, privateKeyEnv: !!env.EMAILJS_PRIVATE_KEY, kinds: Object.fromEntries(Object.entries(KINDS).map(([k, v]) => [k, v.label])) };
  }

  async function deliver({ to, replyTo, subject, html, text }) {
    const t = transport(); if (!t) return 'aus';
    subject = String(subject).replace(/[\r\n]+/g, ' ').slice(0, 200);
    if (t.kind === 'resend') await sendResend({ apiKey: env.RESEND_API_KEY, from: env.MAIL_FROM, to, replyTo: replyTo || env.MAIL_REPLY_TO || undefined, subject, html, text });
    else await sendEmailjs({ ...t, params: { to_email: to, reply_to: replyTo || contact(), subject, html, text, shop_name: 'Ayvo' } });
    return 'gesendet';
  }

  /* Schickt eine Mail-Art. Gibt 'gesendet' | 'aus' | 'fehler' zurück. Wirft nie. */
  async function send(kind, ctx = {}, { force = false, to: forceTo, throwErrors = false } = {}) {
    try {
      const c = cfg();
      if (!force && !c.on[kind]) return 'aus';
      if (!transport()) return 'aus';
      const isTeam = !!KINDS[kind].team;
      const to = forceTo || (isTeam ? teamAddress() : ctx.order ? ctx.order.customer.email : ctx.ret ? ctx.ret.email : '');
      if (!to) return 'aus';
      const m = build(kind, { ...ctx, site: site(), contact: contact(), mailTexts: (db.data.settings.shop || {}).mailTexts });
      const replyTo = kind === 'team_nachricht' ? ctx.msg.email : (kind === 'team_bestellung' ? ctx.order.customer.email : kind === 'team_retoure' ? ctx.ret.email : undefined);
      return await deliver({ to, replyTo, ...m });
    } catch (e) { if (throwErrors) throw e; log(`E-Mail „${kind}“ fehlgeschlagen:`, e.message); return 'fehler'; }
  }

  /* Für Bestellungen: nur einmal pro Schlüssel senden + im Verlauf vermerken. Läuft im Hintergrund. */
  function orderMail(orderId, kind, { key = kind, reason } = {}) {
    const o = db.data.orders.find(x => x.id === orderId); if (!o) return Promise.resolve('aus');
    if ((o.mailsSent || {})[key]) return Promise.resolve('schon');
    return send(kind, { order: o, reason }).then(state => {
      if (state === 'aus') return state;
      db.tx(d => {
        const x = d.orders.find(y => y.id === orderId); if (!x) return;
        if (state === 'gesendet') x.mailsSent = { ...(x.mailsSent || {}), [key]: now() };
        x.history.push({ at: now(), by: 'System', change: `E-Mail „${KINDS[kind].label.replace(/ \(.*\)$/, '')}“ ${state === 'gesendet' ? 'gesendet' : 'fehlgeschlagen'}` });
      });
      return state;
    });
  }
  const fire = p => { Promise.resolve(p).catch(e => log('E-Mail:', e.message)); };

  return { KINDS, cfg, status, transport, send, orderMail, fire, build: (k, ctx) => build(k, { site: site(), contact: contact(), ...ctx }) };
}

/* Daten fürs Team-Panel prüfen */
function cleanAutoMails(b, V) {
  const id = V.str(b.statusTemplateId, 64, { name: 'Template ID' });
  if (id && !/^[\w-]+$/.test(id)) throw new V.BadRequest('Template ID: nur Buchstaben, Zahlen, - und _');
  const teamEmail = b.teamEmail ? V.email(b.teamEmail) : '';
  const on = Object.fromEntries(Object.keys(KINDS).map(k => [k, !!(b.on || {})[k]]));
  return { statusTemplateId: id, teamEmail, on };
}

module.exports = { createNotifier, KINDS, build, layout, defaults, cleanAutoMails, trackingUrl };
