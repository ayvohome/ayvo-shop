'use strict';
/* =====================================================================
   Zahlung
   ---------------------------------------------------------------------
   Zahlungsarten, die WIRKLICH funktionieren (ohne externe Anbindung):
   - "anfrage":  unverbindliche Anfrage, es wird nichts bezahlt.
   - "vorkasse": Kunde überweist auf das hinterlegte Konto. Das Team
                 markiert die Zahlung im Team-Panel als "bezahlt",
                 sobald das Geld wirklich auf dem Konto ist.

   Vorbereitet (Schlüssel können sicher hinterlegt werden), aber noch
   NICHT angebunden: Stripe und PayPal. Solange der Programmcode für die
   Anbindung fehlt, werden sie Kunden nicht angeboten – es wird nie eine
   Zahlung als erfolgreich vorgetäuscht.

   Geheime Schlüssel (Secret Keys) liegen nur in db.data.paymentSecrets
   auf dem Server und werden nie an den Browser geschickt.
   ===================================================================== */
const V = require('./validate');

const METHOD_INFO = {
  anfrage: { label: 'Unverbindliche Anfrage', hint: 'Es wird nichts bezahlt. Ihr meldet euch beim Kunden.', initialPaymentStatus: 'keine_zahlung', orderType: 'anfrage', live: true },
  vorkasse: { label: 'Vorkasse (Überweisung)', hint: 'Kunde überweist vorab. Ihr versendet nach Zahlungseingang.', initialPaymentStatus: 'offen', orderType: 'bestellung', live: true },
  paypal: { label: 'PayPal', hint: 'Vorbereitet – Anbindung noch nicht programmiert.', initialPaymentStatus: 'offen', orderType: 'bestellung', live: false },
  stripe: { label: 'Karte / Apple Pay / Google Pay (Stripe)', hint: 'Vorbereitet – Anbindung noch nicht programmiert.', initialPaymentStatus: 'offen', orderType: 'bestellung', live: false },
  // Version 6: Mollie (PayPal, Karte, Apple Pay, Klarna, SEPA …)
  mollie: { label: 'Online bezahlen (Mollie)', hint: 'Kunde bezahlt sofort auf der sicheren Mollie-Seite.', initialPaymentStatus: 'offen', orderType: 'bestellung', live: true },
};
/* Mollie mit API-Key geht nur, wenn ein Server den geheimen Schlüssel hat:
   Node-Server (.env / Team-Panel) oder Netlify-Funktion (Umgebungsvariable).
   app.js meldet hier, ob das so ist. */
let mollieApi = false;
const setMollieApi = v => { mollieApi = !!v; };
const mollieLinkOk = l => /^https:\/\/([\w-]+\.)*(mollie\.com|mollie\.me)\/\S+$/.test(String(l || ''));
const mollieReady = m => !!(m && m.enabled && (m.mode === 'link' ? mollieLinkOk(m.link) : mollieApi));

function defaultPayment() {
  return {
    anfrage: { enabled: true },
    vorkasse: { enabled: false, accountHolder: '', iban: '', bic: '', bankName: '', days: 7 },
    paypal: { enabled: false, mode: 'sandbox', clientId: '' },
    stripe: { enabled: false, mode: 'test', publishableKey: '' },
    mollie: { enabled: false, mode: 'api', link: '', methods: 'PayPal, Kreditkarte, Apple Pay, Klarna, SEPA' },
  };
}
const SECRET_KEYS = { paypal: ['secret'], stripe: ['secretKey', 'webhookSecret'], mollie: ['apiKey'] };

function ibanValid(iban) {
  const s = String(iban || '').replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s)) return false;
  const r = (s.slice(4) + s.slice(0, 4)).replace(/[A-Z]/g, c => String(c.charCodeAt(0) - 55));
  let mod = 0; for (const ch of r) mod = (mod * 10 + Number(ch)) % 97;
  return mod === 1;
}
const fmtIban = i => String(i || '').replace(/\s+/g, '').toUpperCase().replace(/(.{4})/g, '$1 ').trim();
const vorkasseReady = v => !!(v && v.accountHolder && ibanValid(v.iban));

/* Welche Zahlungsarten darf der Kunde an der Kasse wählen? */
function availableMethods(cfg) {
  const out = [];
  if (mollieReady(cfg.mollie)) out.push('mollie');
  if (cfg.anfrage?.enabled) out.push('anfrage');
  if (cfg.vorkasse?.enabled && vorkasseReady(cfg.vorkasse)) out.push('vorkasse');
  // paypal/stripe erst, wenn die echte Anbindung programmiert ist (METHOD_INFO.live = true)
  for (const k of ['paypal', 'stripe']) if (cfg[k]?.enabled && METHOD_INFO[k].live) out.push(k);
  if (!out.length) out.push('anfrage'); // Notfall: nie ohne Möglichkeit
  return out;
}
/* withBank: Kontodaten nur für die eigene Bestellung. In den öffentlichen Shop-Daten steht nur die Frist (8.10). */
function publicMethods(cfg, { withBank = false } = {}) {
  return availableMethods(cfg).map(k => ({ id: k, label: METHOD_INFO[k].label,
    ...(k === 'mollie' ? { mollie: { mode: cfg.mollie.mode, link: cfg.mollie.mode === 'link' ? cfg.mollie.link : '', methods: cfg.mollie.methods || '' } } : {}),
    ...(k === 'vorkasse' ? { bank: withBank ? { accountHolder: cfg.vorkasse.accountHolder, iban: fmtIban(cfg.vorkasse.iban), bic: cfg.vorkasse.bic, bankName: cfg.vorkasse.bankName, days: cfg.vorkasse.days } : { days: cfg.vorkasse.days } } : {}) }));
}

const mask = v => (v ? { set: true, hint: '••••' + String(v).slice(-4) } : { set: false, hint: '' });
/* Ansicht fürs Team-Panel: Konfiguration + nur maskierte Geheimnisse */
function teamView(cfg, secrets = {}) {
  const status = {};
  for (const k of Object.keys(METHOD_INFO)) {
    const c = cfg[k] || {};
    let state, text;
    if (!c.enabled) { state = 'aus'; text = 'Ausgeschaltet'; }
    else if (k === 'vorkasse' && !vorkasseReady(c)) { state = 'unvollstaendig'; text = 'Kontoinhaber und gültige IBAN fehlen – wird Kunden noch nicht angezeigt'; }
    else if (k === 'mollie' && !mollieReady(c)) { state = 'unvollstaendig'; text = c.mode === 'link' ? 'Gültiger Mollie-Zahlungslink fehlt – wird Kunden noch nicht angezeigt' : 'Kein API-Key auf dem Server – wird Kunden noch nicht angezeigt'; }
    else if (!METHOD_INFO[k].live) { state = 'vorbereitet'; text = 'Schlüssel gespeichert, aber Anbindung noch nicht programmiert – wird Kunden nicht angezeigt'; }
    else { state = 'aktiv'; text = 'Aktiv – Kunden können das wählen'; }
    status[k] = { state, text, label: METHOD_INFO[k].label, hint: METHOD_INFO[k].hint };
  }
  const sec = {};
  for (const [k, keys] of Object.entries(SECRET_KEYS)) sec[k] = Object.fromEntries(keys.map(x => [x, mask(secrets[k]?.[x])]));
  return { config: cfg, secrets: sec, status, available: availableMethods(cfg), mollieApi };
}

function cleanPayment(b, oldSecrets = {}) {
  const v = b.vorkasse || {};
  const cfg = {
    anfrage: { enabled: !!b.anfrage?.enabled },
    vorkasse: {
      enabled: !!v.enabled,
      accountHolder: V.str(v.accountHolder, 120, { name: 'Kontoinhaber' }),
      iban: V.str(v.iban, 42, { name: 'IBAN' }).replace(/\s+/g, '').toUpperCase(),
      bic: V.str(v.bic, 11, { name: 'BIC' }).replace(/\s+/g, '').toUpperCase(),
      bankName: V.str(v.bankName, 80, { name: 'Bank' }),
      days: Math.round(V.num(v.days ?? 7, { name: 'Zahlungsfrist', max: 60 }) || 7),
    },
    paypal: { enabled: !!b.paypal?.enabled, mode: V.oneOf(b.paypal?.mode || 'sandbox', ['sandbox', 'live'], 'PayPal-Modus'), clientId: V.str(b.paypal?.clientId, 200, { name: 'PayPal Client-ID' }) },
    stripe: { enabled: !!b.stripe?.enabled, mode: V.oneOf(b.stripe?.mode || 'test', ['test', 'live'], 'Stripe-Modus'), publishableKey: V.str(b.stripe?.publishableKey, 200, { name: 'Stripe Publishable Key' }) },
    mollie: { enabled: !!b.mollie?.enabled, mode: V.oneOf(b.mollie?.mode || 'api', ['api', 'link'], 'Mollie-Art'), link: V.str(b.mollie?.link, 300, { name: 'Mollie-Zahlungslink' }), methods: V.str(b.mollie?.methods, 120, { name: 'Zahlarten-Text' }) },
  };
  if (cfg.mollie.link && !mollieLinkOk(cfg.mollie.link)) throw new V.BadRequest('Der Mollie-Zahlungslink muss mit https:// beginnen und von mollie.com oder mollie.me sein.');
  if (cfg.vorkasse.iban && !ibanValid(cfg.vorkasse.iban)) throw new V.BadRequest('Die IBAN ist ungültig. Bitte noch einmal prüfen.');
  if (cfg.vorkasse.bic && !/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(cfg.vorkasse.bic)) throw new V.BadRequest('Die BIC ist ungültig (8 oder 11 Zeichen).');
  if (cfg.stripe.publishableKey && !/^pk_(test|live)_/.test(cfg.stripe.publishableKey)) throw new V.BadRequest('Der Stripe Publishable Key beginnt mit pk_test_ oder pk_live_.');
  if (cfg.stripe.publishableKey && !cfg.stripe.publishableKey.startsWith('pk_' + cfg.stripe.mode)) throw new V.BadRequest(`Der Stripe-Schlüssel passt nicht zum Modus „${cfg.stripe.mode}“.`);
  // Geheimnisse: leer = unverändert lassen, clear = löschen
  const secrets = JSON.parse(JSON.stringify(oldSecrets || {}));
  for (const [k, keys] of Object.entries(SECRET_KEYS)) {
    secrets[k] = secrets[k] || {};
    for (const x of keys) {
      const nv = b.secrets?.[k]?.[x];
      if (b.clear?.[k]?.[x]) delete secrets[k][x];
      else if (typeof nv === 'string' && nv.trim()) {
        const val = V.str(nv.trim(), 300, { name: 'Geheimer Schlüssel' });
        if (k === 'stripe' && x === 'secretKey' && !/^(sk|rk)_(test|live)_/.test(val)) throw new V.BadRequest('Der Stripe Secret Key beginnt mit sk_test_ oder sk_live_.');
        if (k === 'stripe' && x === 'webhookSecret' && !val.startsWith('whsec_')) throw new V.BadRequest('Das Stripe Webhook-Secret beginnt mit whsec_.');
        if (k === 'mollie' && !/^(test|live)_[A-Za-z0-9]{20,}$/.test(val)) throw new V.BadRequest('Der Mollie API-Key beginnt mit test_ oder live_.');
        secrets[k][x] = val;
      }
    }
  }
  if (!cfg.anfrage.enabled && !(cfg.vorkasse.enabled && vorkasseReady(cfg.vorkasse)) && !(cfg.mollie.enabled && (cfg.mollie.mode === 'link' ? mollieLinkOk(cfg.mollie.link) : mollieApi || secrets.mollie?.apiKey))) throw new V.BadRequest('Mindestens eine Zahlungsart muss für Kunden verfügbar sein: Anfrage, vollständige Vorkasse oder Mollie.');
  return { cfg, secrets };
}

/* Alt: für bestehenden Code */
function getProvider() { return METHOD_INFO.anfrage; }
module.exports = { METHOD_INFO, defaultPayment, availableMethods, publicMethods, teamView, cleanPayment, ibanValid, fmtIban, getProvider, setMollieApi, mollieLinkOk };
