/* =====================================================================
   AYVO – Angebote: Rabattcodes, Sets (Bundles), Vorbestell-Bonus,
   Gutscheinkarten und die Endsumme.
   Diese Datei läuft im Server, im Browser UND in der Netlify-Funktion
   für Mollie (gleicher Code = überall der gleiche Preis).

   Reihenfolge der Rechnung:
     Warenwert
     − Set-Rabatt (alle Produkte eines Sets im Warenkorb)
     − Vorbestell-Bonus (die ersten N Vorbestellungen)
     − Rabattcode
     = Warenwert nach Rabatt  -> daraus werden die Versandkosten berechnet
     + Versand
     − Gutscheinkarte (Guthaben)
     = Gesamt
   ===================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AyvoOffers = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const round = n => Math.round((+n || 0) * 100) / 100;
  const normCode = s => String(s || '').trim().toUpperCase().replace(/\s+/g, '');
  const today = now => { const d = now ? new Date(now) : new Date(); const p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };

  /* ---------- Rabattcode prüfen ----------
     disc: { code, type: 'percent'|'amount', value, active, expiresAt (JJJJ-MM-TT), minOrder, maxUses, maxPerCustomer }
     usage: { total, byCustomer } – wie oft schon benutzt (zählt der Server aus den Bestellungen) */
  function checkDiscount(disc, base, usage, now) {
    if (!disc) return { ok: false, error: 'Diesen Rabattcode gibt es nicht.' };
    if (!disc.active) return { ok: false, error: 'Dieser Rabattcode ist gerade nicht aktiv.' };
    if (disc.startsAt && today(now) < disc.startsAt) return { ok: false, error: 'Dieser Rabattcode gilt noch nicht.' };
    if (disc.expiresAt && today(now) > disc.expiresAt) return { ok: false, error: 'Dieser Rabattcode ist abgelaufen.' };
    if (disc.minOrder && base < disc.minOrder) return { ok: false, error: `Dieser Code gilt ab einem Bestellwert von ${fmt(disc.minOrder)}. Dir fehlen noch ${fmt(disc.minOrder - base)}.` };
    usage = usage || {};
    if (disc.maxUses != null && (usage.total || 0) >= disc.maxUses) return { ok: false, error: 'Dieser Rabattcode wurde schon so oft benutzt, wie es erlaubt ist.' };
    if (disc.maxPerCustomer != null && (usage.byCustomer || 0) >= disc.maxPerCustomer) return { ok: false, error: 'Du hast diesen Rabattcode schon benutzt.' };
    const amount = discountAmount(disc, base);
    if (amount <= 0) return { ok: false, error: 'Dieser Rabattcode bringt bei deinem Warenkorb keinen Rabatt.' };
    return { ok: true, amount, label: label(disc) };
  }
  function discountAmount(disc, base) {
    if (!disc || base <= 0) return 0;
    if (disc.type === 'percent') return round(Math.min(base, base * Math.max(0, Math.min(100, +disc.value || 0)) / 100));
    return round(Math.min(base, Math.max(0, +disc.value || 0)));
  }
  const fmt = n => (Math.round(n * 100) / 100).toFixed(2).replace('.', ',') + ' €';
  const label = d => d.type === 'percent' ? `${String(+d.value).replace('.', ',')} % Rabatt` : `${fmt(+d.value)} Rabatt`;

  /* ---------- Sets: alle Produkte eines Sets im Warenkorb -> X % auf diese Produkte ---------- */
  function bundleDiscounts(lines, bundles) {
    const out = [];
    for (const b of (bundles || [])) {
      if (!b.active || !(b.productIds || []).length || !(b.percent > 0)) continue;
      const per = b.productIds.map(id => lines.filter(l => l.productId === id));
      if (per.some(x => !x.length)) continue;
      const sets = Math.min(...per.map(x => x.reduce((s, l) => s + l.qty, 0)));
      // je Produkt der günstigste Einzelpreis zählt (fair, falls mehrere Ausführungen im Warenkorb)
      const setPrice = per.reduce((s, x) => s + Math.min(...x.map(l => l.unit)), 0);
      const amount = round(setPrice * sets * Math.min(50, b.percent) / 100);
      if (amount > 0) out.push({ id: b.id, label: `Set „${b.name}“ −${b.percent} %`, amount });
    }
    return out;
  }

  /* ---------- Vorbestell-Bonus: die ersten N Vorbestellungen bekommen X % ---------- */
  function preorderBonus(cfg, lines, used) {
    if (!cfg || !cfg.enabled || !(cfg.percent > 0)) return null;
    if (cfg.limit && (used || 0) >= cfg.limit) return null;
    const base = round(lines.filter(l => l.preorder).reduce((s, l) => s + l.total, 0));
    if (!base) return null;
    return { label: cfg.label || `Vorbestell-Bonus −${cfg.percent} %`, amount: round(base * Math.min(50, cfg.percent) / 100) };
  }

  /* ---------- Endsumme ---------- */
  function summary({ lines, subtotal, shipMethod, shippingCost, bundles, preorder, discount, giftBalance }) {
    subtotal = round(subtotal != null ? subtotal : lines.reduce((s, l) => s + l.total, 0));
    const reductions = [];
    let goods = subtotal;
    for (const b of (bundles || [])) { const a = Math.min(goods, b.amount); if (a > 0) { reductions.push({ kind: 'set', label: b.label, amount: round(a) }); goods = round(goods - a); } }
    if (preorder) { const a = Math.min(goods, preorder.amount); if (a > 0) { reductions.push({ kind: 'vorbestellung', label: preorder.label, amount: round(a) }); goods = round(goods - a); } }
    if (discount) { const a = Math.min(goods, discountAmount(discount, goods)); if (a > 0) { reductions.push({ kind: 'code', label: `Code ${discount.code}`, code: discount.code, amount: round(a) }); goods = round(goods - a); } }
    const shipping = round(shippingCost ? shippingCost(shipMethod, goods) : 0);
    let total = round(goods + shipping);
    let gift = 0;
    if (giftBalance > 0) { gift = round(Math.min(total, giftBalance)); total = round(total - gift); }
    return { subtotal, reductions, discountTotal: round(subtotal - goods), goods, shipping, gift, total };
  }

  return { normCode, checkDiscount, discountAmount, bundleDiscounts, preorderBonus, summary, round, today, label };
});
