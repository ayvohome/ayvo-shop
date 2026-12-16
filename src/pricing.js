/* =====================================================================
   Preisberechnung + Konfigurator-Regeln
   Diese Datei läuft im Server UND im Browser (gleicher Code).
   Der Browser zeigt den Preis sofort an. Der Server rechnet beim
   Bezahlen/Absenden immer selbst nach und vertraut dem Browser nie.

   Endpreis = Basispreis + Summe aller gewählten Aufpreise
   ===================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AyvoPricing = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const round = n => Math.round((+n || 0) * 100) / 100;

  /* Alle gewählten Options-IDs (für Abhängigkeiten) */
  function selectedIds(sel) {
    const ids = [];
    for (const v of Object.values(sel || {})) {
      if (Array.isArray(v)) ids.push(...v); else if (v) ids.push(v);
    }
    return ids;
  }
  /* Ist eine Option gerade wählbar? (verfügbar + Abhängigkeiten erfüllt) */
  function optionState(option, sel) {
    if (!option.available) return { ok: false, reason: 'Nicht verfügbar' };
    const ids = selectedIds(sel);
    const missing = (option.requires || []).filter(r => !ids.includes(r));
    if (missing.length) return { ok: false, reason: 'missing', missing };
    return { ok: true };
  }

  /* Vorauswahl laut Team-Panel */
  function defaultSelection(product) {
    const sel = {};
    for (const g of product.groups || []) {
      const avail = g.options.filter(o => o.available);
      if (g.type === 'multi') sel[g.id] = avail.filter(o => o.isDefault).map(o => o.id);
      else {
        const d = avail.find(o => o.isDefault) || (g.required ? avail[0] : null);
        sel[g.id] = d ? d.id : null;
      }
    }
    return fixDependencies(product, sel);
  }

  /* Entfernt Optionen, deren Abhängigkeit nicht mehr erfüllt ist
     (z. B. Kabelabdeckung, wenn man von Wandmontage auf Standfuß wechselt) */
  function fixDependencies(product, sel) {
    const out = JSON.parse(JSON.stringify(sel || {}));
    for (let pass = 0; pass < 5; pass++) {
      let changed = false;
      for (const g of product.groups || []) {
        if (g.type === 'multi') {
          const before = (out[g.id] || []).length;
          out[g.id] = (out[g.id] || []).filter(id => { const o = g.options.find(x => x.id === id); return o && optionState(o, out).ok; });
          if (out[g.id].length !== before) changed = true;
        } else if (out[g.id]) {
          const o = g.options.find(x => x.id === out[g.id]);
          if (!o || !optionState(o, out).ok) {
            const alt = g.options.find(x => x.available && optionState(x, out).ok && x.isDefault) || (g.required ? g.options.find(x => x.available && optionState(x, out).ok) : null);
            out[g.id] = alt ? alt.id : null; changed = true;
          }
        }
      }
      if (!changed) break;
    }
    return out;
  }

  /* Prüft eine Auswahl vollständig und rechnet den Preis */
  function quote(product, sel) {
    const errors = [];
    sel = sel && typeof sel === 'object' ? sel : {};
    const groups = product.groups || [];
    for (const k of Object.keys(sel)) if (!groups.some(g => g.id === k)) errors.push('Unbekannte Optionsgruppe.');
    const lines = [];
    const norm = {};
    for (const g of groups) {
      const v = sel[g.id];
      if (g.type === 'multi') {
        const arr = Array.isArray(v) ? [...new Set(v)] : (v == null ? [] : null);
        if (!arr) { errors.push(`${g.name}: ungültige Auswahl.`); continue; }
        if (g.required && !arr.length) errors.push(`${g.name}: Bitte mindestens eine Option wählen.`);
        norm[g.id] = [];
        for (const id of arr) {
          const o = g.options.find(x => x.id === id);
          if (!o) { errors.push(`${g.name}: Option existiert nicht.`); continue; }
          norm[g.id].push(id);
          lines.push({ groupId: g.id, group: g.name, optionId: o.id, label: o.label, price: round(o.price) });
        }
      } else {
        if (v == null || v === '') {
          if (g.required) errors.push(`${g.name}: Bitte eine Option wählen.`);
          norm[g.id] = null; continue;
        }
        const o = g.options.find(x => x.id === v);
        if (!o) { errors.push(`${g.name}: Option existiert nicht.`); continue; }
        norm[g.id] = o.id;
        lines.push({ groupId: g.id, group: g.name, optionId: o.id, label: o.label, price: round(o.price) });
      }
    }
    // Verfügbarkeit + Abhängigkeiten
    for (const l of lines) {
      const g = groups.find(x => x.id === l.groupId); const o = g.options.find(x => x.id === l.optionId);
      const st = optionState(o, norm);
      if (!st.ok) errors.push(st.reason === 'missing' ? `${l.label} ist mit deiner Auswahl nicht kombinierbar.` : `${l.label} ist nicht verfügbar.`);
    }
    const base = round(product.price);
    const extras = round(lines.reduce((s, l) => s + l.price, 0));
    return { ok: errors.length === 0, errors: [...new Set(errors)], selection: norm, base, lines, unit: round(base + extras) };
  }

  /* Stabiler Schlüssel: gleiche Konfiguration = gleiche Warenkorb-Position */
  function lineKey(productId, sel) {
    const s = {};
    for (const k of Object.keys(sel || {}).sort()) s[k] = Array.isArray(sel[k]) ? [...sel[k]].sort() : sel[k];
    return productId + '|' + JSON.stringify(s);
  }

  /* Versandkosten */
  function shippingCost(method, subtotal) {
    if (!method) return 0;
    if (method.freeFrom != null && subtotal >= method.freeFrom) return 0;
    return round(method.price);
  }

  /* Lieferzeitraum: ab heute (oder ab Verkaufsstart, falls der später ist)
     min. bis max. Werktage (Mo–Fr, Feiertage werden nicht abgezogen).
     Ergebnis als Datum JJJJ-MM-TT, damit Server und Browser gleich rechnen. */
  function deliveryWindow(cfg, launchDate, now) {
    cfg = cfg || {};
    const min = Math.max(0, Math.min(90, Math.floor(+cfg.minDays || 0)));
    const max = Math.max(min, Math.min(120, Math.floor(+cfg.maxDays || min)));
    const pad = n => String(n).padStart(2, '0');
    const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    let start = now ? new Date(now) : new Date();
    start = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    if (launchDate && /^\d{4}-\d{2}-\d{2}$/.test(launchDate)) {
      const [y, m, d] = launchDate.split('-').map(Number); const l = new Date(y, m - 1, d);
      if (l > start) start = l;
    }
    const add = n => { const d = new Date(start); let left = n; while (left > 0) { d.setDate(d.getDate() + 1); const w = d.getDay(); if (w !== 0 && w !== 6) left--; } return d; };
    return { from: iso(add(min)), to: iso(add(max)), minDays: min, maxDays: max };
  }
  function formatDelivery(win) {
    if (!win || !win.from) return '';
    const T = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
    const f = s => { const [y, m, d] = s.split('-').map(Number); const dt = new Date(y, m - 1, d); return `${T[dt.getDay()]}, ${d}.${m}.`; };
    return win.from === win.to ? f(win.from) : `${f(win.from)} – ${f(win.to)}`;
  }

  return { quote, defaultSelection, fixDependencies, optionState, lineKey, shippingCost, round, deliveryWindow, formatDelivery };
});
