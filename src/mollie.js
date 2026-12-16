'use strict';
/* =====================================================================
   Mollie – Online-Zahlung (PayPal, Karte, Apple Pay, Klarna, SEPA …)
   Der API-Key ist GEHEIM. Er steht nur auf dem Server (.env oder Team-Panel)
   bzw. in der Netlify-Umgebungsvariable MOLLIE_API_KEY – nie im Browser.
   Ablauf: Shop legt die Bestellung an -> Mollie-Zahlung mit genau der vom
   Server gerechneten Summe -> Kunde bezahlt auf der Mollie-Seite -> zurück
   zum Shop. Den Status holt der Shop immer selbst bei Mollie ab.
   ===================================================================== */
const API = 'https://api.mollie.com/v2/payments';
const keyOk = k => /^(test|live)_[A-Za-z0-9]{20,}$/.test(String(k || ''));

function createMollie(apiKey, fetchFn = globalThis.fetch) {
  if (!keyOk(apiKey) || !fetchFn) return null;
  async function call(url, opts = {}) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 12000);
    try {
      const r = await fetchFn(url, { ...opts, signal: ctl.signal, headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json', ...(opts.headers || {}) } });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.detail || j.title || 'Mollie ' + r.status);
      return j;
    } finally { clearTimeout(t); }
  }
  return {
    mode: apiKey.startsWith('live_') ? 'live' : 'test',
    async create({ amount, description, redirectUrl, webhookUrl, metadata }) {
      const body = { amount: { currency: 'EUR', value: (Math.round(amount * 100) / 100).toFixed(2) }, description, redirectUrl, metadata, locale: 'de_DE' };
      if (webhookUrl) body.webhookUrl = webhookUrl;
      const j = await call(API, { method: 'POST', body: JSON.stringify(body) });
      return { id: j.id, status: j.status, mode: j.mode, checkoutUrl: j._links && j._links.checkout && j._links.checkout.href };
    },
    async get(id) {
      if (!/^tr_\w+$/.test(id)) return null;
      const j = await call(`${API}/${id}`);
      return { id: j.id, status: j.status, mode: j.mode, amount: j.amount, metadata: j.metadata || {} };
    },
  };
}
module.exports = { createMollie, keyOk };
