/* =====================================================================
   AYVO v8 – Discord-Live-Block (Mitglieder, gerade online, Avatare)

   Nutzung:  window.AyvoDiscord.mount(el, { discordUrl, discordServerId })

   Ablauf:
   1. Server-ID da?  GET https://discord.com/api/guilds/{id}/widget.json
      -> Servername, presence_count (online), members (max. 99), instant_invite
   2. Einladungscode aus discordUrl oder instant_invite?
      GET https://discord.com/api/v10/invites/{code}?with_counts=true
      -> approximate_member_count (Gesamtzahl Mitglieder)
   Seit 8.6 zuerst: Ayvo-API (/api/community/stats im eigenen Server, der
   https://api.ayvo-home.eu/v1/public/stats abfragt; ohne Server direkt).
   -> members, online, voice. Discord (oben) nur noch für Name + Avatare
   oder als Ersatz, wenn die Ayvo-API nicht antwortet.
   Beides ist öffentlich und braucht keinen Token. Ergebnis 5 Minuten in
   sessionStorage, Zeitlimit 6 Sekunden, Fehler werden leise abgefangen.
   Ehrlich: Es werden nur echte Zahlen von Discord gezeigt, sonst keine.
   ===================================================================== */
(function () {
  'use strict';

  var API = 'https://discord.com/api';
  var TTL = 5 * 60 * 1000;
  var TIMEOUT = 6000;
  var MAX_AVATARS = 12;
  var KEY = 'ayvo.dc8.';
  var fmt = function (n) { try { return new Intl.NumberFormat('de-DE').format(n); } catch (e) { return String(n); } };

  // Zustand des letzten mount-Aufrufs (für Aufräumen bei Seitenwechsel)
  var run = { id: 0, rafs: [], ctrls: [] };
  function cleanup() {
    run.rafs.forEach(function (r) { cancelAnimationFrame(r); });
    run.ctrls.forEach(function (c) { try { c.abort(); } catch (e) { } });
    run.rafs = []; run.ctrls = [];
  }

  /* ---------- kleine Helfer ---------- */
  function h(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  }
  // Nur feste, eigene SVG-Zeichenketten – keine Daten von außen
  var ICON = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
    '<path d="M8.5 5.5c-1.6.3-3 .8-4.2 1.5C2.5 10 2 13 2.2 16.3c1.4 1.1 3 1.8 4.6 2.2l1.1-1.9"/>' +
    '<path d="M15.5 5.5c1.6.3 3 .8 4.2 1.5 1.8 3 2.3 6 2.1 9.3-1.4 1.1-3 1.8-4.6 2.2l-1.1-1.9"/>' +
    '<path d="M7.5 7c2.9-1 6.1-1 9 0"/><path d="M7.5 16.2c2.9 1.1 6.1 1.1 9 0"/>' +
    '<circle cx="9" cy="12.3" r="1.2"/><circle cx="15" cy="12.3" r="1.2"/></svg>';
  var ARROW = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M7 17L17 7"/><path d="M9 7h8v8"/></svg>';
  function icon(markup, cls) { var s = h('span', cls); s.innerHTML = markup; return s; }

  // Nur echte Discord-Links zulassen
  function safeUrl(u) {
    try {
      var x = new URL(String(u || ''));
      if (x.protocol !== 'https:') return '';
      return /^(www\.)?(discord\.gg|discord\.com|discordapp\.com)$/i.test(x.hostname) ? x.href : '';
    } catch (e) { return ''; }
  }
  function inviteCode(u) {
    var m = String(u || '').match(/(?:discord\.gg|discord(?:app)?\.com\/invite)\/([A-Za-z0-9-]{2,64})/i);
    return m ? m[1] : '';
  }
  function avatarUrl(u) {
    try { var x = new URL(String(u || '')); return x.protocol === 'https:' ? x.href : ''; } catch (e) { return ''; }
  }
  var reduced = function () { return !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); };

  /* ---------- Abfragen ---------- */
  function getJSON(url) {
    var ctrl = new AbortController();
    run.ctrls.push(ctrl);
    var t = setTimeout(function () { ctrl.abort(); }, TIMEOUT);
    return fetch(url, { signal: ctrl.signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) return { ok: false, status: r.status };
        return r.json().then(function (d) { return { ok: true, status: r.status, data: d }; });
      })
      .catch(function () { return { ok: false, status: 0 }; })
      .then(function (res) { clearTimeout(t); return res; });
  }

  function readCache(k) {
    try {
      var c = JSON.parse(sessionStorage.getItem(k) || 'null');
      return c && Date.now() - c.t < TTL ? c.v : null;
    } catch (e) { return null; }
  }
  function writeCache(k, v) { try { sessionStorage.setItem(k, JSON.stringify({ t: Date.now(), v: v })); } catch (e) { } }

  // Ayvo-API: erst über den eigenen Server, sonst direkt (Netlify/HTML)
  function ayvoStats(statsUrl) {
    var num = function (v) { return typeof v === 'number' && isFinite(v) && v >= 0 ? Math.floor(v) : null; };
    var pick = function (r) {
      var d = r.ok && r.data; if (!d) return null;
      var s = { total: num(d.members), online: num(d.online), voice: num(d.voice) };
      return s.total == null && s.online == null ? null : s;
    };
    return getJSON('/api/community/stats').then(function (r) {
      var s = pick(r); if (s || !statsUrl) return s;
      return getJSON(statsUrl).then(pick);
    });
  }

  // Liefert { state: 'ok'|'off', name, online, total, voice, members, invite }
  function load(id, url, statsUrl) {
    var k = KEY + id + '|' + inviteCode(url) + '|' + (statsUrl || '');
    var hit = readCache(k);
    if (hit) return Promise.resolve(hit);
    return ayvoStats(statsUrl).then(function (s) {
      if (!s) return discordOnly(id, url);
      var res = { state: 'ok', name: '', online: s.online, total: s.total, voice: s.voice, invite: '', members: [] };
      if (!/^\d{17,20}$/.test(id)) return res;
      // Name + Avatare vom Discord-Widget dazu (Zahlen bleiben von der Ayvo-API)
      return getJSON(API + '/guilds/' + id + '/widget.json').then(function (w) {
        var d = w.ok && w.data; if (!d) return res;
        res.name = typeof d.name === 'string' ? d.name.slice(0, 100) : '';
        res.invite = safeUrl(d.instant_invite);
        res.members = (Array.isArray(d.members) ? d.members : []).slice(0, 99).map(function (m) {
          return { n: String((m && m.username) || '').slice(0, 40), a: avatarUrl(m && m.avatar_url) };
        });
        return res;
      });
    }).then(function (res) {
      if (res.state === 'ok') writeCache(k, res);
      return res;
    });
  }

  // Alter Weg: nur Discord (Widget + Einladung)
  function discordOnly(id, url) {
    if (!/^\d{17,20}$/.test(id)) return Promise.resolve({ state: 'off', status: 0 });
    return getJSON(API + '/guilds/' + id + '/widget.json').then(function (w) {
      if (!w.ok || !w.data) return { state: 'off', status: w.status }; // Widget aus, falsche ID oder kein Netz
      var d = w.data;
      var res = {
        state: 'ok',
        name: typeof d.name === 'string' ? d.name.slice(0, 100) : '',
        online: Number.isFinite(d.presence_count) ? d.presence_count : null,
        total: null,
        invite: safeUrl(d.instant_invite),
        members: (Array.isArray(d.members) ? d.members : []).slice(0, 99).map(function (m) {
          return { n: String((m && m.username) || '').slice(0, 40), a: avatarUrl(m && m.avatar_url) };
        })
      };
      var code = inviteCode(url) || inviteCode(res.invite);
      if (!code) return res;
      return getJSON(API + '/v10/invites/' + encodeURIComponent(code) + '?with_counts=true').then(function (iv) {
        var x = iv.ok && iv.data;
        // Nur übernehmen, wenn die Einladung wirklich zu diesem Server gehört
        if (x && (!x.guild || !x.guild.id || String(x.guild.id) === id)) {
          if (Number.isFinite(x.approximate_member_count)) res.total = x.approximate_member_count;
          if (res.online == null && Number.isFinite(x.approximate_presence_count)) res.online = x.approximate_presence_count;
        }
        return res;
      });
    });
  }

  /* ---------- Anzeige ---------- */
  function joinBtn(href) {
    var a = h('a', 'dc8-btn');
    a.href = href; a.target = '_blank'; a.rel = 'noopener';
    a.appendChild(icon(ICON, 'dc8-btn-ico'));
    a.appendChild(h('span', '', 'Discord beitreten'));
    a.appendChild(icon(ARROW, 'dc8-btn-arr'));
    return a;
  }
  function head(name) {
    var d = h('div', 'dc8-head');
    d.appendChild(icon(ICON, 'dc8-ico'));
    d.appendChild(h('span', 'dc8-name', name || 'Discord'));
    return d;
  }

  function renderSkeleton(el) {
    el.textContent = '';
    el.setAttribute('aria-busy', 'true');
    el.className = 'dc8 dc8--load';
    var row = h('div', 'dc8-stats');
    for (var i = 0; i < 2; i++) {
      var s = h('div', 'dc8-stat');
      s.appendChild(h('span', 'dc8-sk dc8-sk-num'));
      s.appendChild(h('span', 'dc8-sk dc8-sk-lbl'));
      row.appendChild(s);
    }
    var av = h('div', 'dc8-avs');
    for (var j = 0; j < 7; j++) av.appendChild(h('span', 'dc8-sk dc8-sk-av'));
    var sr = h('span', 'dc8-sr', 'Discord-Zahlen werden geladen …');
    el.appendChild(row); el.appendChild(av); el.appendChild(sr);
  }

  // Ersatz ohne Zahlen (keine ID, Widget aus, Fehler)
  function renderPlain(el, href) {
    el.textContent = '';
    el.removeAttribute('aria-busy');
    el.className = 'dc8 dc8--plain';
    var box = h('div', 'dc8-plain');
    box.appendChild(icon(ICON, 'dc8-ico dc8-ico-lg'));
    var txt = h('div', 'dc8-plain-txt');
    if (href) {
      txt.appendChild(h('p', 'dc8-plain-t', 'Komm in unsere Discord-Community'));
      txt.appendChild(h('p', 'dc8-plain-s', 'Stell Fragen, teile Ideen und bleib auf dem Laufenden.'));
    } else {
      txt.appendChild(h('p', 'dc8-plain-t', 'Der Community-Link folgt.'));
    }
    box.appendChild(txt);
    if (href) box.appendChild(joinBtn(href));
    el.appendChild(box);
  }

  function countUp(node, to) {
    if (reduced() || to < 10) { node.textContent = fmt(to); return; }
    var start = performance.now(), dur = 1100;
    var step = function (now) {
      var p = Math.min(1, (now - start) / dur);
      var e = 1 - Math.pow(1 - p, 3);
      node.textContent = fmt(Math.round(to * e));
      if (p < 1) run.rafs.push(requestAnimationFrame(step));
    };
    node.textContent = fmt(0);
    run.rafs.push(requestAnimationFrame(step));
  }

  function stat(value, label, live) {
    var s = h('div', 'dc8-stat' + (live ? ' dc8-stat--live' : ''));
    var num = h('span', 'dc8-num');
    num.setAttribute('aria-hidden', 'true');
    if (live) s.appendChild(h('span', 'dc8-dot'));
    s.appendChild(num);
    // Für Screenreader sofort der Endwert, nicht das Hochzählen
    s.appendChild(h('span', 'dc8-sr', fmt(value) + ' ' + label));
    var l = h('span', 'dc8-lbl', label);
    l.setAttribute('aria-hidden', 'true');
    s.appendChild(l);
    countUp(num, value);
    return s;
  }

  function avatar(m, i) {
    var li = h('li', 'dc8-av');
    li.style.setProperty('--i', String(i));
    var letter = (m.n.trim().charAt(0) || '?').toUpperCase();
    var fb = h('span', 'dc8-av-fb', letter);
    fb.setAttribute('aria-hidden', 'true');
    li.appendChild(fb);
    if (m.a) {
      var img = new Image();
      img.alt = m.n; img.loading = 'lazy'; img.decoding = 'async';
      img.referrerPolicy = 'no-referrer'; img.setAttribute('referrerpolicy', 'no-referrer');
      img.width = 44; img.height = 44; img.className = 'dc8-av-img';
      img.addEventListener('error', function () { img.remove(); li.title = m.n; });
      img.src = m.a;
      li.appendChild(img);
    } else {
      li.title = m.n;
      li.appendChild(h('span', 'dc8-sr', m.n));
    }
    return li;
  }

  function renderOk(el, r, href) {
    el.textContent = '';
    el.removeAttribute('aria-busy');
    el.className = 'dc8 dc8--ok';
    el.appendChild(head(r.name));

    var row = h('div', 'dc8-stats');
    row.setAttribute('aria-live', 'polite');
    if (r.total != null) row.appendChild(stat(r.total, 'Mitglieder auf Discord', false));
    if (r.online != null) row.appendChild(stat(r.online, 'gerade online', true));
    if (r.voice) row.appendChild(stat(r.voice, 'im Sprachkanal', true));
    if (row.childNodes.length) el.appendChild(row);

    var list = r.members.filter(function (m) { return m.n; });
    if (list.length) {
      var ul = h('ul', 'dc8-avs');
      ul.setAttribute('aria-label', 'Gerade online auf Discord');
      var shown = list.slice(0, MAX_AVATARS);
      shown.forEach(function (m, i) { ul.appendChild(avatar(m, i)); });
      var rest = Math.max(r.online || 0, list.length) - shown.length;
      if (rest > 0) {
        var more = h('li', 'dc8-av dc8-av-more');
        more.appendChild(h('span', '', '+' + fmt(rest)));
        more.appendChild(h('span', 'dc8-sr', ' weitere online'));
        ul.appendChild(more);
      }
      el.appendChild(ul);
    }

    var link = href || r.invite;
    if (link) el.appendChild(joinBtn(link));
    if (!row.childNodes.length && !list.length) renderPlain(el, link);
  }

  /* ---------- öffentlich ---------- */
  function mount(el, community) {
    if (!el) return;
    cleanup();
    var my = ++run.id;
    var c = community || {};
    var id = String(c.discordServerId || '').replace(/\D/g, '');
    var href = safeUrl(c.discordUrl);
    var statsUrl = typeof c.statsUrl === 'string' && /^https:\/\//.test(c.statsUrl) ? c.statsUrl : '';
    if (!/^\d{17,20}$/.test(id) && !statsUrl) { renderPlain(el, href); return; }
    renderSkeleton(el);
    load(id, href, statsUrl).then(function (r) {
      if (my !== run.id || !el.isConnected) return; // inzwischen neue Seite
      if (r.state === 'ok') renderOk(el, r, href);
      else renderPlain(el, href);
    }).catch(function () {
      if (my === run.id && el.isConnected) renderPlain(el, href);
    });
  }

  window.AyvoDiscord = { mount: mount };
})();

/* =====================================================================
   AYVO Store – Browser-Logik
   Seiten: Start, Store, Produkt + Konfigurator, Warenkorb, Kasse,
   Bestätigung, Über AYVO, Hilfe, Kontakt, Rechtliches
   Preise zeigt der Browser sofort an, aber der Server rechnet nach.
   ===================================================================== */
(() => {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const app = $('#app');
  const eur = n => (+n || 0).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const P = window.AyvoPricing;
  const V = window.AyvoVisual;
  const has3D = V && V.supported();
  const AVAIL = { in_stock: ['Verfügbar', ''], preorder: ['Vorbestellbar', 'preorder'], out_of_stock: ['Ausverkauft', 'out'], coming_soon: ['Demnächst', 'soon'] };
  const buyable = p => !['out_of_stock', 'coming_soon'].includes(p.availability) && p.inStock !== false;

  /* ---------------- Daten vom Server ---------------- */
  const state = { products: null, categories: null, settings: null };
  async function api(path, opts = {}) {
    let r;
    try { r = await fetch(path, { ...opts, headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) } }); }
    catch { throw new Error('Der AYVO-Server ist nicht erreichbar. Starte ihn mit Doppelklick auf start.bat, lass das schwarze Fenster offen und lade die Seite neu.'); }
    const data = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(data.error || 'Fehler ' + r.status); e.status = r.status; e.data = data; throw e; }
    return data;
  }
  async function load(force) {
    if (state.products && !force) return;
    const [products, categories, settings] = await Promise.all([api('/api/products'), api('/api/categories'), api('/api/settings')]);
    Object.assign(state, { products, categories, settings });
    window.AyvoExtras?.onLoad?.(state);   // Version 6: z. B. englische Texte
    const b = $('#banner');
    if (settings.previewBanner) {
      const full = String(settings.previewBanner), cut = full.search(/[.!?](\s|$)/), first = cut > 0 ? full.slice(0, cut + 1) : full;
      b.innerHTML = first.length < full.length
        ? `<span class="b-full">${esc(full)}</span><span class="b-short">${esc(first)} <button type="button" class="b-more" aria-expanded="false">Mehr</button></span>`
        : `<span>${esc(full)}</span>`;
      $('.b-more', b)?.addEventListener('click', e => { b.classList.add('open'); e.currentTarget.setAttribute('aria-expanded', 'true'); });
      b.hidden = false;
    }
  }
  const bySlug = slug => state.products.find(p => p.slug === slug);
  const byId = id => state.products.find(p => p.id === id);
  const mainProduct = () => state.products.find(p => p.visual === 'display') || state.products[0];

  /* ---------------- Bilder ----------------
     Echte Fotos (vom Team hochgeladen) haben Vorrang.
     Sonst: 3D-Konzept-Visualisierung, nacheinander im Hintergrund gerechnet. */
  function lookFor(p, sel) {
    const look = { body: '#ecebe6', mount: p.visual === 'display' ? 'wall' : 'none' };
    if (p.visual === 'bundle') look.mount = 'stand';
    for (const g of p.groups || []) {
      const v = sel ? sel[g.id] : P.defaultSelection(p)[g.id];
      const o = g.options.find(x => x.id === v);
      if (!o) continue;
      if (g.visualRole === 'body' && o.hex) look.body = o.hex;
      if (g.visualRole === 'mount') look.mount = /stand/i.test(o.label) ? 'stand' : /wand/i.test(o.label) ? 'wall' : 'none';
    }
    return look;
  }
  const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  function visualImg(kind, look, w, h, alt, view = 0, cls = '') {
    if (!has3D) return `<img class="${cls}" src="${BLANK}" alt="${esc(alt)}">`;
    const args = [kind, look, w, h, view];
    const done = V.cached(...args);
    return `<img class="${cls}" src="${done || BLANK}" ${done ? '' : `data-v3d="${esc(JSON.stringify(args))}"`} alt="${esc(alt)}" width="${w}" height="${h}">`;
  }
  function productImg(p, { sel, w = 900, h = 680, index = 0 } = {}) {
    if (p.images && p.images[index]) return { html: `<img src="${esc(p.images[index].url)}" alt="${esc(p.images[index].alt)}" loading="lazy">`, concept: false };
    // Ohne Foto und ohne 3D-Modell (z. B. Gutscheinkarte): ruhige Fläche mit dem Ayvo-Zeichen statt leerem Bild
    if (p.visual === 'none' || !p.visual) return { html: `<span class="img-ph" role="img" aria-label="${esc(p.name)}"><img src="/assets/logo-hell.svg" alt="" width="86" height="32"></span>`, concept: false };
    return { html: visualImg(p.visual, lookFor(p, sel), w, h, `${p.name} – 3D-Ansicht`), concept: true };
  }
  const CONCEPT = ''; // Release: keine Konzept-Hinweise mehr an Bildern
  /* v6.3 (schneller): Bilder werden nur gerechnet, wenn sie bald zu sehen sind, und nur in
     Pausen des Browsers (requestIdleCallback). Schon gerechnete Bilder kommen sofort aus dem Speicher.
     Vorher wurden alle Bilder der Seite direkt nacheinander gerechnet – das hat Scrollen ruckeln lassen. */
  let pumping = false;
  const idle = (fn, t = 300) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: t }) : setTimeout(fn, 16));
  const warmed = has3D && V.warm ? V.warm : Promise.resolve();
  function fillCached() {
    if (!has3D) return;
    $$('img[data-v3d]').forEach(e => { const url = V.cached(...JSON.parse(e.dataset.v3d)); if (url) { e.src = url; e.removeAttribute('data-v3d'); } });
  }
  function pump() {
    if (pumping || !has3D) return; pumping = true;
    warmed.then(() => {
      fillCached();
      const step = () => {
        const near = $$('img[data-v3d]').filter(e => { const r = e.getBoundingClientRect(); return r.bottom > -innerHeight * .5 && r.top < innerHeight * 1.6 && (r.width || r.height); });
        const el = near[0];
        if (!el) { pumping = false; return; }
        const key = el.dataset.v3d; const url = V.render(...JSON.parse(key));
        $$('img[data-v3d]').forEach(e => { if (e.dataset.v3d === key) { e.src = url; e.removeAttribute('data-v3d'); } });
        idle(step);
      };
      idle(step);
    });
  }
  new MutationObserver(pump).observe(app, { childList: true, subtree: true });
  let pumpT = 0;
  addEventListener('scroll', () => { if (pumpT) return; pumpT = setTimeout(() => { pumpT = 0; pump(); }, 120); }, { passive: true });
  /* 3D-Live-Ansichten erst bauen, wenn man in ihre Nähe scrollt (spart beim Laden viel Zeit) */
  function whenNear(el, fn, margin = '350px') {
    if (!el) return;
    if (!('IntersectionObserver' in window)) { fn(); return; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); fn(); } }, { rootMargin: margin });
    io.observe(el); cleanup.push(() => io.disconnect());
  }

  /* ---------------- Warenkorb (bleibt im Browser gespeichert) ---------------- */
  const CART_KEY = 'ayvo.cart.v3';
  const cart = {
    get() { try { return JSON.parse(localStorage.getItem(CART_KEY)) || []; } catch { return []; } },
    set(items) { localStorage.setItem(CART_KEY, JSON.stringify(items)); updateBadge(); },
    add(productId, selection, qty) {
      const items = cart.get(); const key = P.lineKey(productId, selection);
      const it = items.find(i => i.key === key);
      if (it) it.qty = Math.min(10, it.qty + qty); else items.push({ key, productId, selection, qty });
      cart.set(items);
    },
  };
  let lastN = null;
  function updateBadge() {
    const n = cart.get().reduce((s, i) => s + i.qty, 0); const b = $('#badge'); b.textContent = n; b.hidden = !n;
    const link = b.closest('a'); link.setAttribute('aria-label', n ? `Warenkorb, ${n} ${n === 1 ? 'Artikel' : 'Artikel'}` : 'Warenkorb');
    if (lastN !== null && n > lastN) { b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump'); }
    lastN = n;
  }

  /* ---------------- Toast ---------------- */
  let tt;
  function toast(html, ms = 3200) { const t = $('#toast'); t.innerHTML = html; t.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('show'), ms); }

  /* ---------------- Router ---------------- */
  let cleanup = [];
  const ROUTES = [
    [/^\/$/, pageHome],
    [/^\/store\/?$/, () => pageStore(null)],
    [/^\/store\/([\w-]+)$/, m => pageStore(m[1])],
    [/^\/produkt\/([\w-]+)$/, m => pageProduct(m[1])],
    [/^\/warenkorb$/, pageCart],
    [/^\/kasse$/, pageCheckout],
    [/^\/bestellung\/([\w-]+)$/, m => pageDone(m[1])],
    [/^\/ueber-ayvo$/, pageAbout],
    [/^\/hilfe$/, pageHelp],
    [/^\/kontakt$/, pageContact],
    [/^\/rechtliches\/([\w-]+)$/, m => pageLegal(m[1])],
  ];
  async function route() {
    cleanup.forEach(f => f()); cleanup = [];
    setMenu(false);
    const path = location.pathname;
    $$('#links a').forEach(a => { if (a.getAttribute('href') === path + location.search) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    try {
      await load();
      let found = false;
      // Version 6.1: Wartungsmodus u. Ä. – Zusatz-Skript darf die Seite ersetzen
      if (window.AyvoExtras?.block?.(path)) found = true;
      else for (const [re, fn] of ROUTES) { const m = path.match(re); if (m) { found = true; await fn(m); break; } }
      if (!found) app.innerHTML = '<div class="wrap empty"><h1>Seite nicht gefunden.</h1><p><a href="/" data-link>Zur Startseite</a></p></div>';
      try { await window.AyvoExtras?.after?.(path); } catch (e) { console.warn(e); }
      motion(); onScroll(); introEnd();
    } catch (e) {
      app.innerHTML = `<div class="wrap empty"><h1>Der Shop ist gerade nicht erreichbar</h1><p>${location.protocol === 'file:' ? 'Bitte starte den Shop über den Server (Doppelklick auf <b>start.bat</b>) und öffne dann <b>http://localhost:3000</b>.' : esc(e.message)}</p></div>`; introEnd();
    }
  }
  function go(url, { replace = false } = {}) {
    if (replace) history.replaceState(null, '', url); else history.pushState(null, '', url);
    route(); window.scrollTo(0, 0); app.focus({ preventScroll: true });
  }
  document.addEventListener('click', e => {
    const a = e.target.closest('a[data-link]');
    if (a && !e.metaKey && !e.ctrlKey && !e.shiftKey && a.origin === location.origin) { e.preventDefault(); closeSearch(); go(a.getAttribute('href')); }
  });
  window.addEventListener('popstate', route);
  function setMenu(o) { if (o) document.documentElement.style.setProperty('--menu-top', Math.round($('#nav').getBoundingClientRect().bottom) + 'px'); $('#links').classList.toggle('open', o); $('#menuBtn').setAttribute('aria-expanded', String(o)); $('#menuBtn').setAttribute('aria-label', o ? 'Menü schließen' : 'Menü öffnen'); document.body.classList.toggle('menu-open', o); }
  $('#menuBtn').addEventListener('click', () => setMenu(!$('#links').classList.contains('open')));
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#links').classList.contains('open')) { setMenu(false); $('#menuBtn').focus(); } });
  document.addEventListener('click', e => { if ($('#links').classList.contains('open') && !e.target.closest('#links,#menuBtn')) setMenu(false); });
  const title = t => { document.title = t ? `${t} – AYVO` : 'AYVO – Dein Zuhause. Auf einen Blick.'; };


  /* =====================================================================
     SCROLL-ANIMATIONEN – Elemente blenden beim Scrollen ein,
     das Titelbild öffnet sich, das Lifestyle-Bild bewegt sich mit.
     ===================================================================== */
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const bar = document.createElement('div'); bar.className = 'scroll-bar'; bar.setAttribute('aria-hidden', 'true'); document.body.appendChild(bar);
  let revealIO = null;
  function motion() {
    if (revealIO) revealIO.disconnect();
    const sel = ['.a7-rv', '.a7 .grid > *', '.a7 .qc > *', '.section .eyebrow', '.section .title', '.section .lead', '.section .bullets li', '.tiles .tile', '.grid > *', '.feature-product > *', '.split .media',
      '.lifestyle', '.faq details', '.cta-end > *', '.page-head > *', '.note-concept', '.prose > *', '.facts li', '.demo', '.steps li', '.area-list li', '.qc > *', '.sec-head > *', '.nv-stats li', '.nv-steps li', '.bento > *', '.nv-tl li', '.nv-end-card', '.demo-stats li', '.cmp-col', '.review', '.join-card', '.planer-box', '.voice', '.chat'];
    const els = $$(sel.join(','), app).filter(el => !el.closest('.rv'));
    if (reduceMotion || !('IntersectionObserver' in window)) return;
    revealIO = new IntersectionObserver(entries => entries.forEach(en => { if (en.isIntersecting) { en.target.classList.add('rv-on'); revealIO.unobserve(en.target); } }), { rootMargin: '0px 0px -8% 0px', threshold: .08 });
    els.forEach(el => {
      const sibs = [...el.parentElement.children].filter(x => els.includes(x));
      el.style.setProperty('--d', Math.min(sibs.indexOf(el), 6));
      el.classList.add('rv'); if (el.matches('.split .media, .lifestyle, .feature-product > .media')) el.classList.add('zoom');
      revealIO.observe(el);
    });
  }
  // Sicherheitsnetz: Alles, was schon im oder über dem Bild ist, wird sichtbar –
  // auch wenn man sehr schnell scrollt, springt (#anker) oder druckt.
  function revealPassed(all) {
    $$('.rv:not(.rv-on)', app).forEach(el => { if (all || el.getBoundingClientRect().top < innerHeight * .96) { el.classList.add('rv-on'); revealIO?.unobserve(el); } });
  }
  addEventListener('beforeprint', () => revealPassed(true));
  let ticking = false;
  function onScroll() {
    if (ticking) return; ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      const y = scrollY, max = document.documentElement.scrollHeight - innerHeight;
      bar.style.setProperty('--s', max > 0 ? (y / max).toFixed(4) : 0);
      revealPassed(false);
      document.body.classList.toggle('scrolled', y > 8);
      if (reduceMotion) return;
      const hero = $('#heroStage');
      if (hero) { const r = hero.getBoundingClientRect(); const p = Math.min(1, Math.max(0, (innerHeight - r.top) / innerHeight - .35) / .5); hero.style.setProperty('--p', p.toFixed(3)); }
      const life = $('.lifestyle img');
      if (life) { const r = life.parentElement.getBoundingClientRect(); const c = Math.max(-1, Math.min(1, (r.top + r.height / 2 - innerHeight / 2) / innerHeight)); life.style.setProperty('--py', (c * -30).toFixed(1)); }
    });
  }
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onScroll);

  /* =====================================================================
     STARTSEITE
     ===================================================================== */
  /* =====================================================================
     STARTSEITE v7 – ruhig, großzügig, das Gerät im Mittelpunkt.
     Aufbau wie eine Produktseite eines Hardware-Herstellers:
     1 Gerät groß  2 Eine klare Aussage  3 Wand oder Tisch  4 Ausprobieren
     5 Was es kann  6 Die Details  7 Zusammenstellen  8 Zubehör  9 Ablauf
     10 Warteliste  11 Fragen  12 Abschluss.
     Alle Texte sind ehrlich: keine erfundenen Zahlen, Bewertungen oder Technikdaten.
     ===================================================================== */
  const ICO = {
    light: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1 2V16h5.2v-.2c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z"/>',
    temp: '<path d="M10 14.5V5a2 2 0 1 1 4 0v9.5a4 4 0 1 1-4 0z"/><path d="M12 9v7"/>',
    blind: '<path d="M4 4h16M5 4v12M19 4v12M5 8h14M5 12h14M5 16h14M12 16v4"/>',
    safe: '<path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6l7-3z"/><path d="M9 12l2 2 4-4"/>',
    scene: '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z"/>',
    music: '<path d="M9 18V6l11-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
  };
  const ico = k => `<svg class="a7-ico" viewBox="0 0 24 24" aria-hidden="true">${ICO[k]}</svg>`;
  const chev = '<svg class="a7-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';

  /* =====================================================================
     STARTSEITE v8 – Knowunity-Stil (nur Inspiration), AYVO-Farben.
     1 Blaues Hero-Panel mit 3D-Bühne und Geist  2 Laufband „Steuert:“
     3 Alles an einem Ort (aufgefächerte Karten)  4 Probier es aus (Demo)
     5 Wand oder Tisch  6 Schnell-Konfigurator  7 Community + echte Shop-Zahlen
     8 Zubehör und Sets  9 Ablauf  10 Warteliste  11 Fragen  12 Schluss.
     Ehrlich: keine erfundenen Zahlen, Bewertungen oder Technikdaten.
     ===================================================================== */
  // Zusätzliche Linien-Icons nur für die Startseite (gleicher Strich wie ICO)
  const K8I = {
    grid: '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>',
    play: '<circle cx="12" cy="12" r="9"/><path d="M10 8.5v7l6-3.5z"/>',
    home: '<path d="M4 11l8-7 8 7v9H4z"/><path d="M10 20v-5h4v5"/>',
    people: '<circle cx="9" cy="9" r="3.2"/><path d="M3.5 19c.6-3 2.8-4.6 5.5-4.6s4.9 1.6 5.5 4.6"/><circle cx="16.5" cy="8" r="2.6"/><path d="M16 13.2c2.4 0 4 1.4 4.5 3.8"/>',
    box: '<path d="M3 8l9-5 9 5-9 5-9-5z"/><path d="M3 8v8l9 5 9-5V8M12 13v8"/>',
    steps: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1.3"/><circle cx="4.5" cy="12" r="1.3"/><circle cx="4.5" cy="18" r="1.3"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/>',
    ask: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.3a2.5 2.5 0 1 1 3.6 2.3c-.8.4-1.2 1-1.2 1.9v.5M12 17h.01"/>',
    sliders: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>',
    moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
    film: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M7 5v14M17 5v14M3 9.5h4M3 14.5h4M17 9.5h4M17 14.5h4"/>',
    power: '<path d="M12 3v8"/><path d="M6.6 6.6a8 8 0 1 0 10.8 0"/>',
    cal: '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M8 3v4M16 3v4M4 10h16"/>',
  };
  const k8ico = (k, cls = 'k8-ico') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICO[k] || K8I[k] || ''}</svg>`;
  // „Sticker“: leicht gedrehtes, farbiges rundes Quadrat mit Linien-Icon
  const k8sticker = (k, tone = '') => `<span class="k8-sticker ${tone}" aria-hidden="true">${k8ico(k)}</span>`;
  // Abschnitts-Kopf: Sticker, fette H2, graue Unterzeile (zentriert)
  const k8head = (k, id, h2, sub, tone) => `<div class="k8-head a7-rv">${k8sticker(k, tone)}<h2 class="k8-h2" id="${id}">${h2}</h2>${sub ? `<p class="k8-sub">${sub}</p>` : ''}</div>`;
  // Der Ayvo-Geist als Inline-SVG (Augen in eigener Gruppe, damit sie der Maus folgen können)
  const k8ghost = cls => `<svg class="k8-ghost ${cls}" viewBox="40 90 930 830" aria-hidden="true" focusable="false"><path class="k8-ghost-body" d="M148 520 C113 297 277 103 478 103 C672 103 829 268 813 479 C811 510 795 543 816 561 C841 583 864 556 883 545 C922 523 961 554 951 598 C931 687 847 755 759 765 C722 769 710 776 686 809 C636 879 581 901 522 901 C398 901 396 772 284 811 C192 843 88 788 67 704 C49 633 79 563 148 520Z"/><g class="k8-eyes"><rect x="348" y="350" width="91" height="224" rx="45.5"/><rect x="530" y="350" width="91" height="224" rx="45.5"/></g></svg>`;
  // Augen folgen der Maus – nur mit echter Maus und ohne „weniger Bewegung“
  function k8eyes() {
    const ghosts = $$('.k8-ghost.k8-follow', app);
    if (!ghosts.length || reduceMotion || !matchMedia('(hover:hover) and (pointer:fine)').matches) return;
    let raf = 0, last = null;
    const move = () => {
      raf = 0; if (!last) return;
      ghosts.forEach(g => {
        const r = g.getBoundingClientRect(); if (!r.width || r.bottom < 0 || r.top > innerHeight) return;
        const cx = r.left + r.width / 2, cy = r.top + r.height * .45;
        const dx = Math.max(-1, Math.min(1, (last.x - cx) / 420)), dy = Math.max(-1, Math.min(1, (last.y - cy) / 320));
        g.style.setProperty('--ex', dx.toFixed(3)); g.style.setProperty('--ey', dy.toFixed(3));
      });
    };
    const onMove = e => { last = { x: e.clientX, y: e.clientY }; if (!raf) raf = requestAnimationFrame(move); };
    document.addEventListener('pointermove', onMove, { passive: true });
    cleanup.push(() => { document.removeEventListener('pointermove', onMove); cancelAnimationFrame(raf); });
  }
  // Aufgefächerte Karten: Reiter schalten die vordere Karte um (Tastatur: Tab + Enter/Leertaste, Pfeiltasten)
  function k8fan(CAN) {
    const root = $('#k8Fan'); if (!root) return;
    const tabs = $$('[data-fan]', root), card = $('#k8FanCard');
    const show = (i, focus) => {
      const [k, h, d] = CAN[i];
      tabs.forEach((b, j) => b.setAttribute('aria-pressed', String(j === i)));
      root.style.setProperty('--fan', i);
      root.dataset.tone = String(i % 3);
      $('.k8-fan-ico', card).innerHTML = k8ico(k);
      $('.k8-fan-h', card).textContent = h;
      $('.k8-fan-p', card).textContent = d;
      $('.k8-fan-n', card).textContent = `${String(i + 1).padStart(2, '0')} / ${String(CAN.length).padStart(2, '0')}`;
      if (!reduceMotion) { card.classList.remove('k8-in'); void card.offsetWidth; card.classList.add('k8-in'); }
      if (focus) tabs[i].focus();
    };
    tabs.forEach((b, i) => {
      b.addEventListener('click', () => show(i));
      b.addEventListener('keydown', e => {
        const n = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!n) return;
        e.preventDefault(); show((i + n + tabs.length) % tabs.length, true);
      });
    });
    return show;
  }

  function pageHome() {
    title('');
    const main = mainProduct();
    const acc = state.products.filter(p => p !== main);
    // Startseite zeigt das Gerät wie auf dem Produktfoto: die dunkelste Ausführung (falls vorhanden)
    const look = main ? lookFor(main) : { body: '#16171a' };
    const bodyOpts = (main?.groups || []).find(g => g.visualRole === 'body')?.options.filter(o => /^#[0-9a-f]{6}$/i.test(o.hex || '')) || [];
    const lum = h => { const n = parseInt(h.slice(1), 16); return (n >> 16) * .3 + ((n >> 8) & 255) * .59 + (n & 255) * .11; };
    if (bodyOpts.length) look.body = bodyOpts.reduce((a, o) => lum(o.hex) < lum(a.hex) ? o : a).hex;
    const H = state.settings.home || {};
    const hx = k => H[k] || {};
    const S = state.settings;
    const PM = S.paymentMethods?.length ? S.paymentMethods : [{ id: 'anfrage', label: 'Unverbindliche Anfrage' }];
    const hasVK = PM.some(m => m.id === 'vorkasse');
    const slotImg = (k, kind, lk, w, h, alt) => hx(k).image
      ? `<img class="cover" src="${esc(hx(k).image)}" alt="${esc(hx(k).alt)}" data-style="object-position:${esc(hx(k).focus || 'center')}" loading="lazy">`
      : visualImg(kind, lk, w, h, alt, 0, 'cover') + CONCEPT;
    const heroStatic = hx('hero').image
      ? `<img class="cover" src="${esc(hx('hero').image)}" alt="${esc(hx('hero').alt)}" data-style="object-position:${esc(hx('hero').focus || 'center')}" loading="eager">`
      : visualImg(main?.visual || 'display', { ...look, mount: 'stand' }, 1600, 1100, `${main ? main.name : 'AYVO Smart-Home-Display'} auf dem Standfuß`) + CONCEPT;
    const live = !hx('hero').image && has3D && main;
    const name = main ? main.name : 'AYVO';
    const t1 = hx('hero').title1 || 'Dein Zuhause.', t2 = hx('hero').title2 || (hx('hero').title1 ? '' : 'Auf einen Blick.');
    const sys = hx('system'), life = hx('lifestyle');
    const CAN = [
      ['light', 'Licht', 'Räume und Stimmungen mit einem Tipp schalten und dimmen.'],
      ['temp', 'Raumklima', 'Die Temperatur in jedem Raum im Blick.'],
      ['blind', 'Beschattung', 'Rollos und Jalousien in Ruhe steuern.'],
      ['safe', 'Sicherheit', 'Sehen, ob Fenster und Türen geschlossen sind.'],
      ['scene', 'Szenen', `${Object.keys(SCENES).join(', ').replace(/, ([^,]*)$/, ' oder $1')}. Mehrere Geräte auf einmal.`],
    ];
    const STEPS = [
      ['Morgen', 'Guten Morgen.', 'Küche hell, Flur an, Schlafzimmer sanft.', 'sun'],
      ['Abend', 'Warm gedimmt.', 'Wohnzimmer gemütlich, alles andere leiser.', 'moon'],
      ['Kino', 'Licht runter.', 'Fast dunkel, nur ein leichter Schein.', 'film'],
      ['Alles aus', 'Tür zu, alles aus.', 'Beim Gehen einmal tippen.', 'power'],
    ];
    // Laufband: Bereiche springen zu den Karten, Szenen zur Demo
    const CHIPS = [...CAN.map(([k, h], i) => [k, h, `fan:${i}`]), ...STEPS.map(([sc, , , k]) => [k, sc, `scene:${sc}`])];
    const chipRow = real => CHIPS.map(([k, h, to]) => real
      ? `<li><button type="button" class="k8-chip" data-chip="${esc(to)}">${k8ico(k)}<span>${esc(h)}</span></button></li>`
      : `<li><button type="button" class="k8-chip" tabindex="-1" data-chip="${esc(to)}">${k8ico(k)}<span>${esc(h)}</span></button></li>`).join('');
    // Echte Zahlen aus den Shop-Daten (nichts geschätzt)
    const gBody = (main?.groups || []).find(g => g.visualRole === 'body');
    const gMount = (main?.groups || []).find(g => g.visualRole === 'mount');
    const mounts = (gMount?.options || []).filter(o => /wand|stand/i.test(o.label));
    const FACTS = [
      gBody?.options.length ? [String(gBody.options.length), gBody.options.length === 1 ? 'Ausführung' : 'Ausführungen', gBody.options.map(o => o.label).join(', ')] : null,
      mounts.length ? [String(mounts.length), mounts.length === 1 ? 'Montageart' : 'Montagearten', mounts.map(o => o.label).join(' oder ')] : null,
      main ? [eur(main.price).replace(/,00(?=\s)/, ''), 'Preis ab', name] : null,
      [String(state.products.length), state.products.length === 1 ? 'Produkt im Store' : 'Produkte im Store', ''],
    ].filter(Boolean);
    const C = S.community || {};
    const R = C.reviews || [];
    const ctrl = live ? `<div class="k8-ctrl" role="group" aria-label="3D-Ansicht einstellen">
            <div class="k8-seg" role="group" aria-label="Aufstellung"><button type="button" data-mount="stand" aria-pressed="true">Tisch</button><button type="button" data-mount="wall" aria-pressed="false">Wand</button></div>
            <div class="k8-leds" role="group" aria-label="Lichtfarbe der Leiste">
              <button type="button" data-led="#4d8dff" aria-pressed="true" aria-label="Blau"><i class="led-blue"></i></button>
              <button type="button" data-led="#ffae5c" aria-pressed="false" aria-label="Warm"><i class="led-warm"></i></button>
              <button type="button" data-led="rgb" aria-pressed="false" aria-label="Farbwechsel"><i class="led-rgb"></i></button>
            </div>
            <button type="button" class="k8-arlink" id="arBtn">${k8ico('home')}In deinem Raum ansehen</button>
          </div>` : '';
    app.innerHTML = `
      <div class="k8">
      <section class="a7-hero k8-hero" aria-labelledby="k8h">
        <div class="k8-panel">
          <div class="k8-hero-grid">
            <div class="k8-hero-copy">
              <p class="k8-kicker"><span>${esc(name)}</span>${main ? `<span class="k8-stat"><span class="k8-dot" aria-hidden="true"></span>${esc(AVAIL[main.availability][0])}</span>` : ''}</p>
              <h1 class="k8-h1" id="k8h"><span>${esc(t1)}</span>${t2 ? ` <span>${esc(t2)}</span>` : ''}</h1>
              <p class="k8-lead">${esc(hx('hero').text || 'Licht, Raumklima, Beschattung und Szenen auf einem ruhigen Bildschirm.')}</p>
              <div class="k8-cta">
                ${main ? `<a class="k8-btn" href="#konfigurieren" id="toCfg">Konfigurieren</a>` : ''}
                <a class="k8-btn k8-btn-dark" href="#erleben" id="discover">Ausprobieren</a>
              </div>
              ${main ? `<p class="k8-price"><span>ab <b>${eur(main.price)}</b></span><a href="#warteliste" id="launch">${k8ico('cal')}<span>${launchText().html}</span></a></p>` : ''}
            </div>
            <div class="k8-stage-col">
            ${live ? `<div class="k8-stage nv-stage is-live" id="heroStage">
                <div class="hx-3d" id="hx3d" aria-describedby="hxHint"></div>
                <p class="hx-say" id="hxSay" role="status" aria-live="polite"></p>
                ${CONCEPT}
              </div>`
            : `<div class="k8-stage ${hx('hero').image ? 'has-photo' : ''}" id="heroStage">${hx('hero').image || has3D ? heroStatic : k8ghost('k8-ghost-hero k8-follow')}</div>`}
            ${ctrl}
            </div>
          </div>
          ${hx('hero').image || has3D ? k8ghost('k8-ghost-peek k8-follow') : ''}
        </div>
        ${live ? '<p class="k8-hint" id="hxHint">Zum Drehen ziehen. Auf den Bildschirm tippen schaltet Licht, Musik oder Temperatur.</p>' : ''}
      </section>

      <section class="k8-marquee" aria-label="Was AYVO steuert">
        <p class="k8-marquee-lbl">Steuert:</p>
        <div class="k8-track">
          <ul class="k8-belt">${chipRow(true)}</ul>
          <ul class="k8-belt k8-copy" aria-hidden="true">${chipRow(false)}</ul>
        </div>
      </section>

      <section class="k8-sec" id="system" aria-labelledby="k8s">
        <div class="k8-wrap">
          ${k8head('grid', 'k8s', sys.title1 ? `${esc(sys.title1)}${sys.title2 ? ` <span>${esc(sys.title2)}</span>` : ''}` : 'Alles an einem Ort.', esc(sys.text || 'Licht, Raumklima, Beschattung und Szenen. Ruhig gestaltet, mit einem Tipp erreichbar und ohne Menüs, in denen man sich verliert.'))}
          <div class="k8-fan a7-rv" id="k8Fan" data-tone="0">
            <div class="k8-tabs" role="group" aria-label="Bereich wählen">${CAN.map(([k, h], i) => `<button type="button" class="k8-tab" data-fan="${i}" aria-pressed="${i === 0}" aria-controls="k8FanCard">${k8ico(k)}<span>${esc(h)}</span></button>`).join('')}</div>
            <div class="k8-fan-stage">
              <i class="k8-layer k8-l3" aria-hidden="true"></i><i class="k8-layer k8-l2" aria-hidden="true"></i><i class="k8-layer k8-l1" aria-hidden="true"></i>
              <article class="k8-fan-card" id="k8FanCard" aria-live="polite">
                <span class="k8-fan-ico" aria-hidden="true">${k8ico(CAN[0][0])}</span>
                <p class="k8-fan-n">01 / ${String(CAN.length).padStart(2, '0')}</p>
                <h3 class="k8-fan-h">${esc(CAN[0][1])}</h3>
                <p class="k8-fan-p">${esc(CAN[0][2])}</p>
                <a class="k8-more" href="#erleben" id="k8FanTry">Ausprobieren ${chev}</a>
              </article>
            </div>
          </div>
        </div>
      </section>

      <section class="k8-sec" id="erleben" aria-labelledby="k8t">
        <div class="k8-wrap">
          ${k8head('play', 'k8t', 'Probier es aus.', 'Wähle einen Moment oder tippe direkt auf einen Raum. Die Oberfläche ist hier im Browser nachgebaut.', 'k8-t2')}
          <div class="k8-try a7-rv">
            <ol class="k8-steps nv-steps" aria-label="Szenen ausprobieren">
              ${STEPS.map(([sc, h, d, k]) => `<li><button type="button" class="nv-step" data-step="${esc(sc)}" aria-pressed="false">${k8ico(k)}<span><b>${esc(h)}</b><small>${esc(d)}</small></span></button></li>`).join('')}
            </ol>
            <div class="k8-try-demo">${demoHtml()}</div>
          </div>
          
        </div>
      </section>

      <section class="k8-sec" aria-labelledby="k8p">
        <div class="k8-wrap">
          ${k8head('home', 'k8p', esc(life.title1 || 'Wand oder Tisch.'), esc(life.text || 'An der Wand im Flur oder auf dem Standfuß in der Küche. AYVO passt sich deinem Alltag an.'), 'k8-t3')}
          <div class="k8-duo">
            <figure class="k8-duo-card a7-rv"><div class="k8-media">${slotImg('system', 'room:studiowall', { ...look, mount: 'wall' }, 1400, 1050, 'AYVO Smart-Home-Display an der Wand')}</div>
              <figcaption><b>An der Wand.</b> Mit der Wandhalterung sitzt das Display flach und aufgeräumt, wie ein Bild mit Funktion.</figcaption></figure>
            <figure class="k8-duo-card a7-rv"><div class="k8-media">${slotImg('lifestyle', 'room:kitchen', { ...look, mount: 'stand' }, 1400, 1050, 'AYVO Smart-Home-Display auf dem Standfuß im Wohnzimmer')}</div>
              <figcaption><b>Auf dem Standfuß.</b> Leicht geneigt, damit du es im Vorbeigehen und im Sitzen gut siehst.</figcaption></figure>
          </div>
        </div>
      </section>

      ${main ? `<div class="k8-cfg">${quickCfgHtml(main)}</div>` : ''}

      <section class="k8-sec" id="community" aria-labelledby="k8c">
        <div class="k8-wrap">
          ${k8head('people', 'k8c', 'Unsere Community.', 'Ideen, Fragen und Neuigkeiten direkt vom Team. Komm vorbei und rede mit.', 'k8-t2')}
          <div class="dc8" id="dcLive"></div>
          ${FACTS.length ? `<div class="k8-facts-box a7-rv"><p class="k8-facts-lbl">Der Shop in Zahlen</p><ul class="k8-facts">${FACTS.map(([n, l, s]) => `<li><b>${esc(n)}</b><span>${esc(l)}</span>${s ? `<small>${esc(s)}</small>` : ''}</li>`).join('')}</ul></div>` : ''}
          ${R.length ? `<div class="k8-reviews">${R.slice(0, 3).map(r => `<figure class="k8-review a7-rv"><blockquote>${esc(r.text)}</blockquote><figcaption>${esc(r.name || '')}</figcaption></figure>`).join('')}</div>` : ''}
        </div>
      </section>

      ${acc.length ? `<section class="k8-sec" aria-labelledby="k8z">
        <div class="k8-wrap">
          ${k8head('box', 'k8z', 'Zubehör und Sets.', 'Alles, damit das Display genau dort sitzt, wo du es brauchst.', 'k8-t3')}
          <div class="grid k8-grid">${acc.map(card).join('')}</div>
          <p class="k8-center"><a class="k8-btn k8-btn-ghost" href="/store" data-link>Alle Produkte ansehen</a></p>
        </div>
      </section>` : ''}

      <section class="k8-sec" id="ablauf" aria-labelledby="k8f">
        <div class="k8-wrap">
          ${k8head('steps', 'k8f', 'So läuft es ab.', 'Drei Schritte, ohne Kleingedrucktes.')}
          <ol class="k8-flow">
            <li class="a7-rv"><span class="k8-big" aria-hidden="true">1</span><div><h3>Zusammenstellen</h3><p>Farbe, Montage und Zubehör wählen. Der Preis rechnet sofort mit, der Server prüft ihn noch einmal nach.</p></div></li>
            <li class="a7-rv"><span class="k8-big" aria-hidden="true">2</span><div><h3>${hasVK ? 'Anfragen oder bestellen' : 'Unverbindlich anfragen'}</h3><p>${hasVK ? 'Als unverbindliche Anfrage oder per Vorkasse. Die Bankdaten siehst du erst nach der Bestellung.' : 'Du schickst eine Anfrage. Es wird nichts abgebucht und du gehst keine Verpflichtung ein.'}</p></div></li>
            <li class="a7-rv"><span class="k8-big" aria-hidden="true">3</span><div><h3>Wir melden uns</h3><p>Du bekommst sofort eine Bestellnummer. Sobald der Liefertermin feststeht, hörst du persönlich von uns.</p></div></li>
          </ol>
        </div>
      </section>

      <section class="k8-sec k8-join-sec" aria-labelledby="k8w">
        <div class="k8-wrap">
          <div class="k8-join a7-rv" id="warteliste">
            <div class="k8-join-copy">
              <p class="k8-join-eye">${k8ico('mail')}Warteliste</p>
              <h2 class="k8-h2" id="k8w">Sei von Anfang an dabei.</h2>
              <p class="k8-join-text">Wir schreiben dir einmal, sobald du bestellen kannst. Kein Newsletter.</p>
              <form id="waitForm" class="k8-form" novalidate><label class="sr" for="wlMail">E-Mail</label><input class="in" id="wlMail" type="email" autocomplete="email" placeholder="deine@email.de" required><input class="sr" tabindex="-1" autocomplete="off" id="wlHp" aria-hidden="true"><button class="k8-btn k8-btn-dark" type="submit">Vormerken</button></form>
              <p class="k8-wl-out" id="wlOut" role="status" aria-live="polite"></p>
            </div>
            ${k8ghost('k8-ghost-side k8-follow')}
          </div>
        </div>
      </section>

      <section class="k8-sec" id="fragen" aria-labelledby="k8q">
        <div class="k8-wrap k8-narrow">
          ${k8head('ask', 'k8q', 'Fragen und Antworten.', 'Das Wichtigste kurz erklärt.', 'k8-t2')}
          <div class="k8-faq">${faqItems().map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a).replace(/\n/g, '<br>')}</p></details>`).join('')}</div>
          <p class="k8-center"><a class="k8-more" href="/hilfe" data-link>Alle Fragen ${chev}</a></p>
        </div>
      </section>

      <section class="k8-end" aria-labelledby="k8e">
        <div class="k8-wrap">
          <div class="k8-end-card a7-rv">
            <h2 class="k8-h2" id="k8e">Dein Zuhause wartet.</h2>
            <div class="k8-cta">${main ? `<a class="k8-btn" href="/produkt/${esc(main.slug)}" data-link>Jetzt konfigurieren</a>` : ''}<a class="k8-btn k8-btn-ghost" href="/store" data-link>Alle Produkte</a></div>
          </div>
        </div>
      </section>
      </div>`;
    const smooth = id => e => { e.preventDefault(); $(id)?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' }); };
    $('#discover').addEventListener('click', smooth('#erleben'));
    $('#k8FanTry').addEventListener('click', smooth('#erleben'));
    $('#toCfg')?.addEventListener('click', smooth('#konfigurieren'));
    $('#launch')?.addEventListener('click', smooth('#warteliste'));
    initDemo();
    $$('.nv-step', app).forEach(b => b.addEventListener('click', () => $(`#demo [data-scene="${CSS.escape(b.dataset.step)}"]`)?.click()));
    const fan = k8fan(CAN);
    // Laufband-Chips: zum Bereich springen und ihn gleich auswählen
    $$('[data-chip]', app).forEach(b => b.addEventListener('click', () => {
      const [kind, v] = b.dataset.chip.split(':');
      if (kind === 'fan') { fan?.(+v); $('#system').scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' }); }
      else { $(`#demo [data-scene="${CSS.escape(v)}"]`)?.click(); $('#erleben').scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' }); }
    }));
    if (main) {
      initQuickCfg(main);
      // Erst die Seite zeigen, dann das große 3D oben bauen
      let alive = true; cleanup.push(() => { alive = false; });
      if (live) requestAnimationFrame(() => setTimeout(() => { if (alive) initHeroLive(main, look); }, 30));
    }
    liveClock(); initLaunch(); initWaitlist(); k8eyes();
    window.AyvoDiscord && window.AyvoDiscord.mount(document.getElementById('dcLive'), state.settings.community || {});
  }

  /* =====================================================================
     ERLEBNIS-BAUSTEINE (15.12. abends)
     3D-Bühne mit Steuerung, Rundgang beim Scrollen, Sprach-Demo, Raum-Planer,
     Vergleich, Beispiel-Statistik, Community + Warteliste, FAQ-Chat, Kamera-Vorschau.
     Alles mit Rücksicht auf "weniger Bewegung" und ohne erfundene Fakten.
     ===================================================================== */
  const fmtDate = d => d.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' });
  const fmtTime = d => d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  function liveClock() {
    if (!has3D || !V.setScreen) return;
    const tick = () => { const d = new Date(); V.setScreen({ time: fmtTime(d), date: fmtDate(d) }); };
    tick(); const t = setInterval(tick, 20000); cleanup.push(() => clearInterval(t));
  }
  // Was passiert, wenn man auf den 3D-Bildschirm tippt
  function screenAction(k) {
    if (!V.setScreen) return;
    const s = V.screenState();
    if (k === 'lights') { V.setScreen({ lights: !s.lights }); say(!s.lights ? 'Licht an' : 'Licht aus'); }
    else if (k === 'music') { V.setScreen({ music: !s.music }); say(!s.music ? 'Musik läuft' : 'Musik pausiert'); }
    else if (k === 'temp') { const n = s.temp >= 24 ? 19 : s.temp + 1; V.setScreen({ temp: n }); say(`Ziel: ${n} °C`); }
    else if (k === 'status') say('Alle Geräte sind verbunden');
    else if (k === 'logo') say('Hallo! Ich bin Ayvo.');
  }
  let sayT;
  function say(txt) { const el = $('#hxSay'); if (!el) return; el.textContent = txt; el.classList.add('on'); clearTimeout(sayT); sayT = setTimeout(() => el.classList.remove('on'), 2200); }

  function heroLiveHtml() {
    return `<div class="nv-stage is-live" id="heroStage">
        <div class="hx-3d" id="hx3d" aria-describedby="hxHint"></div>
        <p class="hx-say" id="hxSay" role="status" aria-live="polite"></p>
        ${CONCEPT}
      </div>
      <div class="wrap hx-ctrl" role="group" aria-label="3D-Ansicht einstellen">
        <div class="seg" role="group" aria-label="Aufstellung"><button type="button" data-mount="stand" aria-pressed="true">Tisch</button><button type="button" data-mount="wall" aria-pressed="false">Wand</button></div>
        <div class="seg hx-led" role="group" aria-label="Lichtfarbe der Leiste"><button type="button" data-led="#4d8dff" aria-pressed="true"><i class="u-552b59"></i>Blau</button><button type="button" data-led="#ffae5c" aria-pressed="false"><i class="u-bb33b3"></i>Warm</button><button type="button" data-led="rgb" aria-pressed="false"><i class="rgb"></i>RGB</button></div>
        <label class="hx-mood"><span aria-hidden="true">Morgen</span><input type="range" id="hxMood" min="0" max="100" value="100" aria-label="Tageszeit von Morgen bis Nacht"><span aria-hidden="true">Nacht</span></label>
        <button type="button" class="btn ghost sm" id="arBtn">Ins Zimmer stellen</button>
      </div>
      <p class="hx-hint" id="hxHint">Ziehen zum Drehen · Tipp auf den Bildschirm: Licht, Musik oder Temperatur</p>`;
  }
  function initHeroLive(main, look) {
    const host = $('#hx3d'); if (!host || !has3D) return;
    const stage = $('#heroStage');
    const viewer = V.viewer(host, { interactive: true, autoSpin: !reduceMotion });
    let mount = 'stand';
    viewer.set(main.visual === 'mini' ? 'mini' : 'display', { ...look, mount });
    viewer.onTap(k => { if (k) { screenAction(k); click(); } });
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) viewer.start(); else viewer.stop(); }, { rootMargin: '100px' });
    io.observe(host);
    cleanup.push(() => { io.disconnect(); viewer.destroy(); });
    const press = (sel, btn) => $$(sel).forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
    $$('[data-mount]').forEach(b => b.addEventListener('click', () => { mount = b.dataset.mount; press('[data-mount]', b); viewer.set('display', { ...look, mount }); }));
    $$('[data-led]').forEach(b => b.addEventListener('click', () => { press('[data-led]', b); viewer.led(b.dataset.led); stage.style.setProperty('--led', b.dataset.led === 'rgb' ? '#9b7bff' : b.dataset.led); }));
    const mood = $('#hxMood');
    if (mood) {
    const setMood = () => { const v = mood.value / 100; viewer.mood(v); stage.style.setProperty('--night', v.toFixed(2)); mood.setAttribute('aria-valuetext', v > .66 ? 'Nacht' : v > .33 ? 'Abend' : 'Morgen'); };
    mood.addEventListener('input', setMood); setMood();
    }
    // Blaues Licht folgt der Maus (nur mit Maus, nicht bei "weniger Bewegung")
    if (!reduceMotion && matchMedia('(hover:hover)').matches) {
      stage.addEventListener('pointermove', e => { const r = stage.getBoundingClientRect(); stage.style.setProperty('--mx', ((e.clientX - r.left) / r.width * 100).toFixed(1) + '%'); stage.style.setProperty('--my', ((e.clientY - r.top) / r.height * 100).toFixed(1) + '%'); stage.classList.add('follow'); });
      stage.addEventListener('pointerleave', () => stage.classList.remove('follow'));
    }
    $('#arBtn')?.addEventListener('click', () => openAR(main, { ...look, mount: 'stand' }));
  }

  /* ---------- Start-Animation (einmal pro Besuch) ---------- */
  // v6.3: Der Ladebildschirm steht schon im HTML (sofort sichtbar) und geht weg, sobald die erste Seite
  // fertig ist – mindestens 0,45 s (damit die Animation nicht flackert), höchstens 1,4 s.
  let introEnd = () => { };
  function intro() {
    const el = $('#intro'); if (!el) return;
    if (document.documentElement.classList.contains('no-intro')) { el.remove(); return; }
    try { sessionStorage.setItem('ayvo.intro', '1'); } catch { }
    let gone = false;
    const end = () => { if (gone) return; gone = true; el.classList.add('out'); setTimeout(() => el.remove(), 420); };
    const t0 = performance.now();
    introEnd = () => setTimeout(end, Math.max(0, 450 - (performance.now() - t0)));
    el.addEventListener('click', end); setTimeout(end, 1400);
  }

  /* ---------- Klick-Töne (leise, abschaltbar) ---------- */
  let actx = null;
  const soundOn = () => { try { return localStorage.getItem('ayvo.sound') !== 'off'; } catch { return true; } };
  function click() {
    if (!soundOn()) return;
    try {
      actx ||= new (window.AudioContext || window.webkitAudioContext)();
      const o = actx.createOscillator(), g = actx.createGain(); o.type = 'sine'; o.frequency.value = 1650;
      g.gain.setValueAtTime(.0001, actx.currentTime); g.gain.exponentialRampToValueAtTime(.035, actx.currentTime + .005); g.gain.exponentialRampToValueAtTime(.0001, actx.currentTime + .06);
      o.connect(g).connect(actx.destination); o.start(); o.stop(actx.currentTime + .07);
    } catch { /* kein Ton möglich */ }
  }
  function soundUi() {
    const b = $('#soundBtn'); if (!b) return;
    const draw = () => { const on = soundOn(); b.setAttribute('aria-pressed', String(on)); b.setAttribute('aria-label', on ? 'Klick-Töne ausschalten' : 'Klick-Töne einschalten'); b.title = b.getAttribute('aria-label'); };
    b.addEventListener('click', () => { try { localStorage.setItem('ayvo.sound', soundOn() ? 'off' : 'on'); } catch { } draw(); click(); });
    draw();
    // Auf kleinen Handys stehen Sprache, Hell/Dunkel und Töne im Menü – diese Knöpfe lösen die Original-Knöpfe aus
    document.addEventListener('click', e => { const px = e.target.closest('[data-proxy]'); if (px) document.getElementById(px.dataset.proxy)?.click(); });
    document.addEventListener('click', e => { if (e.target.closest('#soundBtn')) return; if (e.target.closest('button,.btn,.pill,.chip,[data-scene],.d-room,.nv-step')) click(); });
  }

  /* ---------- Rundgang beim Scrollen (Kamera fährt ums Gerät) ---------- */
  const TOUR = [
    ['Glasfront', 'Eine durchgehende Glasfläche. Ruhig, klar, leicht abzuwischen.', 0, 1.42, 1],
    ['Lichtleiste', 'Ein schmales Licht unten und an der Seite zeigt dir, was gerade passiert.', 1.25, 1.35, .9],
    ['Tischständer', 'Flacher Fuß, schräger Hals: Das Display steht sicher im angenehmen Winkel.', 2.5, 1.05, 1.05],
    ['Was drin steckt', 'Glas, Bildschirm, Platine, Lautsprecher, Gehäuse. Schematische Darstellung, keine technischen Daten.', .55, 1.3, 1.25],
  ];
  function tourHtml() {
    if (!has3D) return '';
    return `<section class="tour ${reduceMotion ? 'still' : ''}" id="rundgang" aria-label="Rundgang ums Gerät">
      <div class="tour-sticky">
        <div class="tour-stage" id="tourStage"></div>
        <div class="wrap tour-copy">
          <p class="eyebrow">Einmal rundherum</p>
          <ol class="tour-caps">${TOUR.map(([h, d], i) => `<li data-i="${i}" class="${i ? '' : 'on'}"><span class="num" aria-hidden="true">${String(i + 1).padStart(2, '0')}</span><b>${esc(h)}</b><small>${esc(d)}</small>${reduceMotion ? `<button type="button" class="text-link tour-go" data-go="${i}">Zeigen</button>` : ''}</li>`).join('')}</ol>
          <div class="tour-bar" aria-hidden="true"><i id="tourBar"></i></div>
        </div>
      </div>
    </section>`;
  }
  function initTour(main, look) {
    const host = $('#tourStage'); if (!host) return;
    const viewer = V.viewer(host, { interactive: false, autoSpin: false });
    viewer.set(main.visual === 'mini' ? 'mini' : 'display', { ...look, mount: 'stand' });
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) viewer.start(); else viewer.stop(); }, { rootMargin: '100px' });
    io.observe(host);
    let cur = -1;
    const show = (i, frac = 1) => {
      const [, , az, el, zoom] = TOUR[i];
      viewer.orbit(az, el, zoom); viewer.explode(i === 3 ? Math.min(1, frac * 1.4) : 0);
      if (i !== cur) { cur = i; $$('.tour-caps li').forEach(li => li.classList.toggle('on', +li.dataset.i === i)); }
    };
    show(0);
    const sec = $('#rundgang');
    const onTour = () => {
      if (reduceMotion) return;
      const r = sec.getBoundingClientRect(), total = r.height - innerHeight;
      const p = Math.min(1, Math.max(0, -r.top / total));
      $('#tourBar').style.transform = `scaleX(${p.toFixed(3)})`;
      const i = Math.min(3, Math.floor(p * 4)); show(i, p * 4 - i);
    };
    addEventListener('scroll', onTour, { passive: true }); onTour();
    $$('.tour-go').forEach(b => b.addEventListener('click', () => show(+b.dataset.go)));
    cleanup.push(() => { removeEventListener('scroll', onTour); io.disconnect(); viewer.destroy(); });
  }

  /* ---------- Sprach-Demo "Hey Ayvo" ---------- */
  function voiceHtml() {
    return `<div class="voice" id="voice">
      <button type="button" class="voice-mic" id="micBtn" aria-describedby="voiceOut"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg><span>Hey Ayvo</span></button>
      <form id="voiceForm" class="voice-form"><label class="sr" for="voiceIn">Befehl eingeben</label><input class="in" id="voiceIn" placeholder="oder tippen: „Kino“, „Licht aus“, „Musik an“" autocomplete="off"><button class="btn ghost sm" type="submit">Los</button></form>
      <p class="voice-out" id="voiceOut" role="status" aria-live="polite">Sag oder tippe einen Befehl. Es wird nichts gesteuert, nur die Vorschau reagiert.</p>
    </div>`;
  }
  function runCommand(raw) {
    const t = String(raw || '').toLowerCase().replace(/hey ayvo[,!]?\s*/, '').trim();
    const scene = n => $(`#demo [data-scene="${n}"]`)?.click();
    let out;
    if (!t) out = 'Ich habe nichts verstanden. Versuch es mit „Kino“ oder „Licht aus“.';
    else if (/kino|film/.test(t)) { scene('Kino'); out = 'Kino-Modus: Licht runter.'; }
    else if (/morgen|aufstehen/.test(t)) { scene('Morgen'); out = 'Guten Morgen! Küche und Flur sind hell.'; }
    else if (/abend|gemütlich/.test(t)) { scene('Abend'); out = 'Abend-Stimmung ist an.'; }
    else if (/(alles|licht).*(aus)|gute nacht|schlafen/.test(t)) { scene('Alles aus'); V.setScreen?.({ lights: false }); out = 'Alles aus. Gute Nacht!'; }
    else if (/licht.*an|hell/.test(t)) { scene('Abend'); V.setScreen?.({ lights: true }); out = 'Licht ist an.'; }
    else if (/musik|song|lied/.test(t)) { const on = !/aus|stop|pause/.test(t); V.setScreen?.({ music: on }); out = on ? 'Musik läuft.' : 'Musik ist pausiert.'; }
    else if (/(\d{2}).*grad|temperatur.*?(\d{2})/.test(t)) { const n = Math.max(15, Math.min(28, +(t.match(/\d{2}/)[0]))); V.setScreen?.({ temp: n }); out = `Okay, ${n} °C.`; }
    else if (/wie spät|uhrzeit|zeit/.test(t)) out = `Es ist ${fmtTime(new Date())} Uhr.`;
    else out = 'Das kann ich hier noch nicht. Probier „Kino“, „Musik an“ oder „22 Grad“.';
    V.setScreen?.({ voice: raw.slice(0, 40) }); setTimeout(() => V.setScreen?.({ voice: '' }), 2600);
    $('#voiceOut').textContent = out;
  }
  function initVoice() {
    const form = $('#voiceForm'); if (!form) return;
    form.addEventListener('submit', e => { e.preventDefault(); runCommand($('#voiceIn').value); $('#voiceIn').value = ''; });
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const mic = $('#micBtn');
    if (!SR) { mic.disabled = true; mic.title = 'Spracheingabe geht in diesem Browser nicht – bitte tippen.'; $('#voiceOut').textContent = 'Spracheingabe gibt es in diesem Browser nicht. Tipp den Befehl einfach ein.'; return; }
    let rec = null;
    mic.addEventListener('click', () => {
      if (rec) { rec.stop(); return; }
      rec = new SR(); rec.lang = 'de-DE'; rec.interimResults = false; rec.maxAlternatives = 1;
      mic.classList.add('on'); $('#voiceOut').textContent = 'Ich höre zu …';
      rec.onresult = e => runCommand(e.results[0][0].transcript);
      rec.onerror = e => { $('#voiceOut').textContent = e.error === 'not-allowed' ? 'Mikrofon ist blockiert. Erlaube es im Browser oder tippe den Befehl.' : 'Das hat nicht geklappt. Tipp den Befehl einfach ein.'; };
      rec.onend = () => { mic.classList.remove('on'); rec = null; };
      rec.start();
    });
    cleanup.push(() => rec?.abort());
  }

  /* ---------- Beispiel-Statistik ---------- */
  function statsDemoHtml() {
    const S = [[3, '', 'Lampen automatisch ausgeschaltet'], [0.4, ' kWh', 'Strom gespart'], [12, '', 'Szenen gestartet'], [2, '', 'Hinweise: Fenster offen']];
    return `<section class="section" id="ein-tag"><div class="wrap">
      <div class="sec-head nv-center"><p class="eyebrow">Ein Tag mit AYVO</p><h2 class="title">So könnte dein Tag aussehen.</h2></div>
      <ul class="demo-stats">${S.map(([n, u, l]) => `<li><b data-count="${n}" data-unit="${u}">0${u}</b><span>${l}</span></li>`).join('')}</ul>
      <p class="note-concept nv-center"><b>Beispielwerte</b> zur Veranschaulichung, keine echten Messungen.</p>
    </div></section>`;
  }
  function initCounters() {
    const els = $$('[data-count]'); if (!els.length) return;
    const fmt = (v, n) => (n % 1 ? v.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : Math.round(v));
    const run = el => { const n = +el.dataset.count, u = el.dataset.unit; if (reduceMotion) { el.textContent = fmt(n, n) + u; return; } const t0 = performance.now(); const f = t => { const k = Math.min(1, (t - t0) / 1200), e = 1 - Math.pow(1 - k, 3); el.textContent = fmt(n * e, n) + u; if (k < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); };
    const io = new IntersectionObserver(en => en.forEach(e => { if (e.isIntersecting) { run(e.target); io.unobserve(e.target); } }), { threshold: .4 });
    els.forEach(el => io.observe(el)); cleanup.push(() => io.disconnect());
  }

  /* ---------- Vergleich Normal vs. Mini ---------- */
  function compareHtml(main, look) {
    const mini = state.products.find(p => p.visual === 'mini' || /mini/i.test(p.slug));
    const img = (kind, alt) => has3D ? visualImg(kind, { ...look, mount: 'stand' }, 900, 700, alt) : '';
    const rows = [
      ['Preis', `ab ${eur(main.price)}`, mini ? `ab ${eur(mini.price)}` : 'folgt'],
      ['Format', 'Groß, für den Mittelpunkt', 'Kompakt, für kleinere Räume'],
      ['Oberfläche', 'AYVO-Oberfläche', 'Die gleiche AYVO-Oberfläche'],
      ['Aufstellung', 'Tisch oder Wand', 'Tisch oder Wand'],
      ['Ideal für', 'Wohnzimmer, Flur, Küche', 'Schlafzimmer, Flur, Küche'],
    ];
    return `<section class="section" id="vergleich"><div class="wrap">
      <div class="sec-head nv-center"><p class="eyebrow">Vergleich</p><h2 class="title">Groß oder Mini?</h2><p class="lead">Gleiche Oberfläche, zwei Größen. Technische Daten folgen, sobald sie feststehen.</p></div>
      <div class="cmp">
        <div class="cmp-col"><div class="cmp-img">${img('display', `${main.name}`)}</div><h3>${esc(main.name.replace(/^AYVO\s*/, ''))}</h3><a class="btn primary sm" href="/produkt/${esc(main.slug)}" data-link>Ansehen</a></div>
        <div class="cmp-col"><div class="cmp-img mini">${img('mini', 'AYVO Smart-Home-Display Mini')}</div><h3>Smart-Home-Display Mini ${mini ? '' : '<span class="tag-soon">geplant</span>'}</h3>${mini ? `<a class="btn primary sm" href="/produkt/${esc(mini.slug)}" data-link>Ansehen</a>` : '<a class="btn ghost sm" href="#warteliste">Vormerken</a>'}</div>
        <table class="cmp-table"><caption class="sr">Vergleich der beiden Displays</caption><thead><tr><th scope="col"><span class="sr">Merkmal</span></th><th scope="col">Display</th><th scope="col">Mini</th></tr></thead><tbody>${rows.map(([k, a, b]) => `<tr><th scope="row">${k}</th><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join('')}</tbody></table>
      </div>
    </div></section>`;
  }

  /* ---------- Raum-Planer ---------- */
  const PLAN_ROOMS = ['Flur', 'Wohnzimmer', 'Küche', 'Schlafzimmer', 'Büro', 'Kinderzimmer', 'Bad', 'Esszimmer'];
  function plannerHtml() {
    return `<section class="section" id="planer"><div class="wrap planer">
      <div><p class="eyebrow">Raum-Planer</p><h2 class="title">Wie viele Displays brauchst du?</h2><p class="lead">Tipp deine Räume an. Faustregel: ein Display reicht für bis zu drei Räume, die nah beieinander liegen.</p></div>
      <div class="planer-box">
        <div class="planer-rooms" role="group" aria-label="Räume auswählen">${PLAN_ROOMS.map(r => `<button type="button" class="chip" data-room-p="${r}" aria-pressed="false">${r}</button>`).join('')}</div>
        <div class="planer-out" id="planOut" aria-live="polite"></div>
      </div>
    </div></section>`;
  }
  function initPlanner(main) {
    const out = $('#planOut'); if (!out) return;
    const sel = new Set(['Flur', 'Wohnzimmer', 'Küche']);
    const order = ['Wohnzimmer', 'Flur', 'Küche', 'Esszimmer', 'Büro', 'Schlafzimmer', 'Kinderzimmer', 'Bad'];
    const draw = () => {
      $$('[data-room-p]').forEach(b => b.setAttribute('aria-pressed', String(sel.has(b.dataset.roomP))));
      const n = sel.size;
      if (!n) { out.innerHTML = '<p class="muted">Wähle mindestens einen Raum.</p>'; return; }
      const k = Math.max(1, Math.ceil(n / 3));
      const where = order.filter(r => sel.has(r)).slice(0, k).map(r => `${r} (${['Flur', 'Küche', 'Bad'].includes(r) ? 'Wand' : 'Tisch'})`);
      out.innerHTML = `<p class="planer-n"><b>${k}</b> ${k === 1 ? 'Display' : 'Displays'}</p><p>Für ${n} ${n === 1 ? 'Raum' : 'Räume'}. Vorschlag: ${esc(where.join(', '))}.</p>
        <p class="planer-sum">${k} × ${eur(main.price)} = <b>${eur(k * main.price)}</b> <small class="muted">ohne Zubehör</small></p>
        <button type="button" class="btn primary sm" id="planAdd" ${buyable(main) ? '' : 'disabled'}>${k} in den Warenkorb</button>`;
      $('#planAdd').addEventListener('click', () => { cart.add(main.id, P.defaultSelection(main), k); toast(`${k} × ${esc(main.name)} liegen im Warenkorb. <a href="/warenkorb" data-link>Zum Warenkorb</a>`, 4500); });
    };
    $$('[data-room-p]').forEach(b => b.addEventListener('click', () => { const r = b.dataset.roomP; sel.has(r) ? sel.delete(r) : sel.add(r); draw(); }));
    draw();
  }

  /* ---------- Community, Stimmen, Warteliste + Countdown ---------- */
  function launchText() {
    const L = state.settings.launch || {};
    if (!L.date) return { html: 'Starttermin folgt', live: false };
    const end = new Date(L.date + 'T00:00:00'), ms = end - new Date();
    if (ms <= 0) return { html: `${esc(L.label || 'Gestartet am')} ${end.toLocaleDateString('de-DE')}`, live: false };
    const d = Math.floor(ms / 864e5), h = Math.floor(ms % 864e5 / 36e5), m = Math.floor(ms % 36e5 / 6e4);
    return { html: `${esc(L.label || 'Start in')} <b>${d}</b> T · <b>${h}</b> Std · <b>${m}</b> Min`, live: true };
  }
  function initLaunch() {
    const el = $('#launch'); if (!el) return;
    const draw = () => { const t = launchText(); el.querySelector('span').innerHTML = t.html; };
    draw(); const t = setInterval(draw, 30000); cleanup.push(() => clearInterval(t));
  }
  function communityHtml() {
    const C = state.settings.community || {}; const R = C.reviews || [];
    return `<section class="section" id="community"><div class="wrap">
      <div class="sec-head nv-center"><p class="eyebrow">Community</p><h2 class="title">Das sagen die Ersten.</h2></div>
      ${R.length ? `<div class="reviews">${R.map(r => `<figure class="review"><p class="stars" aria-label="${r.stars} von 5 Sternen">${'★'.repeat(r.stars)}<span aria-hidden="true">${'★'.repeat(5 - r.stars)}</span></p><blockquote>${esc(r.text)}</blockquote><figcaption>${esc(r.name)}</figcaption></figure>`).join('')}</div>`
        : '<p class="reviews-empty">Noch keine Stimmen. AYVO wird gerade fertig – sei einer der Ersten.</p>'}
      <div class="join">
        <div class="join-card" id="warteliste">
          <h3>Auf die Warteliste</h3><p class="muted">Wir schreiben dir einmal, sobald du bestellen kannst. Kein Newsletter.</p>
          <form id="waitForm" novalidate><label class="sr" for="wlMail">E-Mail</label><input class="in" id="wlMail" type="email" autocomplete="email" placeholder="deine@email.de" required><input class="sr" tabindex="-1" autocomplete="off" id="wlHp" aria-hidden="true"><button class="btn primary" type="submit">Vormerken</button></form>
          <p class="small muted" id="wlOut" role="status" aria-live="polite"></p>
        </div>
        <div class="join-card"><h3>Mitreden</h3><p class="muted">Ideen, Fragen und Neuigkeiten direkt vom Team.</p>${C.discordUrl ? `<a class="btn ghost" href="${esc(C.discordUrl)}" target="_blank" rel="noopener">Zum Discord</a>` : '<p class="small muted">Der Discord-Link folgt.</p>'}</div>
      </div>
    </div></section>`;
  }
  function initWaitlist() {
    const f = $('#waitForm'); if (!f) return;
    f.addEventListener('submit', async e => {
      e.preventDefault(); const mail = $('#wlMail').value.trim(); const out = $('#wlOut');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) { out.textContent = 'Bitte gib eine gültige E-Mail-Adresse ein.'; $('#wlMail').focus(); return; }
      const b = f.querySelector('button'); b.disabled = true;
      try { await api('/api/contact', { method: 'POST', body: JSON.stringify({ name: 'Warteliste', email: mail, message: 'Warteliste: Bitte informieren, sobald AYVO bestellbar ist.', website: $('#wlHp').value }) }); out.textContent = 'Danke! Du stehst auf der Warteliste.'; f.reset(); }
      catch (err) { out.textContent = err.message; }
      b.disabled = false;
    });
  }

  /* ---------- FAQ als Chat ---------- */
  /* Ungefährer Lieferzeitraum – gleiche Rechnung wie auf dem Server (shared/pricing.js) */
  function deliveryText() {
    try { const S = state.settings; if (!S || !S.delivery || !window.AyvoPricing.formatDelivery) return ''; return window.AyvoPricing.formatDelivery(window.AyvoPricing.deliveryWindow(S.delivery, (S.launch || {}).date)); } catch { return ''; }
  }
  const deliveryLine = cls => { const t = deliveryText(); return t ? `<p class="dlv ${cls || ''}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h11v9H3zM14 10h4l3 3v3h-7z"/><circle cx="7" cy="17.5" r="1.6"/><circle cx="17" cy="17.5" r="1.6"/></svg><span>Lieferung ca. <b>${esc(t)}</b></span></p>` : ''; };

  function faqChatHtml() {
    const Q = faqItems();
    return `<div class="chat" id="chat">
      <div class="chat-log" id="chatLog" role="log" aria-live="polite" aria-label="Fragen an Ayvo"><p class="msg bot">Hi! Ich bin Ayvo. Was möchtest du wissen?</p></div>
      <div class="chat-chips" role="group" aria-label="Häufige Fragen">${Q.slice(0, 5).map(([q], i) => `<button type="button" class="chip" data-q="${i}">${esc(q)}</button>`).join('')}</div>
      <form class="chat-form" id="chatForm"><label class="sr" for="chatIn">Eigene Frage</label><input class="in" id="chatIn" placeholder="Eigene Frage stellen …" autocomplete="off" maxlength="200"><button class="btn primary sm" type="submit">Senden</button></form>
    </div>`;
  }
  function initChat() {
    const log = $('#chatLog'); if (!log) return;
    const Q = faqItems();
    const add = (cls, html) => { const p = document.createElement('p'); p.className = 'msg ' + cls; p.innerHTML = html; log.appendChild(p); log.scrollTop = log.scrollHeight; };
    const answer = q => {
      add('me', esc(q));
      const words = q.toLowerCase().match(/[a-zäöüß]{4,}/g) || [];
      let best = -1, score = 0;
      Q.forEach(([qq, a], i) => { const hay = (qq + ' ' + a).toLowerCase(); const s = words.filter(w => hay.includes(w)).length; if (s > score) { score = s; best = i; } });
      setTimeout(() => add('bot', best >= 0 ? esc(Q[best][1]).replace(/\n/g, '<br>') : 'Dazu weiß ich noch nichts. Schreib uns gern über die <a href="/kontakt" data-link>Kontaktseite</a>.'), reduceMotion ? 0 : 350);
    };
    $$('[data-q]').forEach(b => b.addEventListener('click', () => answer(Q[+b.dataset.q][0])));
    $('#chatForm').addEventListener('submit', e => { e.preventDefault(); const v = $('#chatIn').value.trim(); if (v) answer(v); $('#chatIn').value = ''; });
  }

  /* ---------- Kamera-Vorschau ("Ins Zimmer stellen") ---------- */
  function openAR(main, look) {
    let dlg = $('#arDlg');
    if (!dlg) {
      dlg = document.createElement('dialog'); dlg.id = 'arDlg'; dlg.className = 'ar';
      dlg.innerHTML = `<div class="ar-view" id="arView"><video id="arVideo" playsinline muted></video><img id="arImg" alt="AYVO Display – verschiebbar"><p class="ar-msg" id="arMsg"></p></div>
        <div class="ar-bar"><label>Größe <input type="range" id="arSize" min="20" max="90" value="45" aria-label="Größe des Displays"></label><button type="button" class="btn primary sm" id="arClose">Fertig</button></div>
        <p class="ar-note">Kamera-Vorschau zum Ausprobieren: Display mit dem Finger verschieben. Kein echtes AR-Tracking, nichts wird gespeichert.</p>`;
      document.body.appendChild(dlg);
    }
    const img = $('#arImg'), view = $('#arView'), video = $('#arVideo'), msg = $('#arMsg');
    img.src = V.render(main.visual === 'mini' ? 'mini' : 'display', look, 900, 700);
    let pos = { x: 50, y: 60 }; const place = () => { img.style.left = pos.x + '%'; img.style.top = pos.y + '%'; img.style.width = $('#arSize').value + '%'; };
    place(); $('#arSize').oninput = place;
    let drag = false;
    img.onpointerdown = e => { drag = true; img.setPointerCapture(e.pointerId); };
    img.onpointermove = e => { if (!drag) return; const r = view.getBoundingClientRect(); pos = { x: Math.max(0, Math.min(100, (e.clientX - r.left) / r.width * 100)), y: Math.max(0, Math.min(100, (e.clientY - r.top) / r.height * 100)) }; place(); };
    img.onpointerup = () => { drag = false; };
    let stream = null;
    const stop = () => { stream?.getTracks().forEach(t => t.stop()); stream = null; video.srcObject = null; };
    $('#arClose').onclick = () => dlg.close();
    dlg.onclose = () => { stop(); $('#arBtn')?.focus(); };
    msg.textContent = 'Kamera wird gestartet …'; view.classList.remove('nocam');
    dlg.showModal();
    if (!navigator.mediaDevices?.getUserMedia) { msg.textContent = 'Kamera ist hier nicht verfügbar. Probier es am Handy.'; view.classList.add('nocam'); return; }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
      .then(s => { stream = s; video.srcObject = s; video.play(); msg.textContent = ''; if (!dlg.open) stop(); })
      .catch(() => { msg.textContent = 'Kein Kamera-Zugriff. Erlaube die Kamera im Browser oder probier es am Handy.'; view.classList.add('nocam'); });
  }

  /* ---------------------------------------------------------------------
     LIVE-VORSCHAU der AYVO-Oberfläche (Startseite)
     Nachbau im Browser: Uhr, Szenen-Pills, Raum-Kacheln mit Glühbirne.
     Alles nur Beispielwerte – es wird nichts gesteuert.
     --------------------------------------------------------------------- */
  const ROOMS = [['Wohnzimmer', 21.5], ['Küche', 22], ['Schlafzimmer', 19], ['Flur', 20], ['Bad', 23], ['Büro', 21]];
  const SCENES = {
    Morgen: [70, 100, 40, 60, 80, 0],
    Abend: [60, 35, 20, 15, 0, 0],
    Kino: [8, 0, 0, 5, 0, 0],
    'Alles aus': [0, 0, 0, 0, 0, 0],
  };
  function demoHtml() {
    return `<div class="demo" id="demo">
      <div class="demo-screen" role="group" aria-label="Interaktive Vorschau der AYVO-Oberfläche">
        <div class="d-top">
          <div><p class="d-greet" id="dGreet">Hallo</p><p class="d-sub" id="dSub" aria-live="polite"></p></div>
          <p class="d-clock" id="dClock" aria-label="Uhrzeit">--:--</p>
        </div>
        <div class="d-scenes" role="group" aria-label="Szenen">${Object.keys(SCENES).map(n => `<button type="button" data-scene="${n}" aria-pressed="false">${n}</button>`).join('')}</div>
        <div class="d-rooms">${ROOMS.map(([n, t], i) => `<button type="button" class="d-room" data-room="${i}" aria-pressed="false">
          <svg class="bulb" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1 2V16h5.2v-.2c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z"/></svg>
          <span class="d-name">${n}</span><span class="d-val"><span>${t.toLocaleString('de-DE')} °C</span><b data-pct>Aus</b></span>
          <i class="d-bar" aria-hidden="true"><i></i></i></button>`).join('')}</div>
        
      </div>
    </div>`;
  }
  function initDemo() {
    const root = $('#demo'); if (!root) return;
    const level = SCENES.Abend.slice(); let scene = 'Abend';
    const clock = () => {
      const d = new Date(), h = d.getHours();
      $('#dClock').textContent = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
      $('#dGreet').textContent = h < 11 ? 'Guten Morgen' : h < 18 ? 'Guten Tag' : 'Guten Abend';
    };
    const draw = () => {
      $$('[data-scene]', root).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.scene === scene)));
      $$('.d-room', root).forEach((b, i) => {
        const v = level[i];
        b.setAttribute('aria-pressed', String(v > 0));
        b.style.setProperty('--lv', (v / 100).toFixed(2));
        $('[data-pct]', b).textContent = v ? `${v} %` : 'Aus';
        b.setAttribute('aria-label', `${ROOMS[i][0]}: Licht ${v ? v + ' Prozent' : 'aus'}, ${ROOMS[i][1].toLocaleString('de-DE')} Grad`);
      });
      $$('.nv-step').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.step === scene)));
      const on = level.filter(Boolean).length;
      $('#dSub').textContent = `${on ? on + (on === 1 ? ' Licht an' : ' Lichter an') : 'Alle Lichter aus'}${scene ? ` · Szene „${scene}“` : ''}`;
    };
    root.addEventListener('click', e => {
      const sc = e.target.closest('[data-scene]'), rm = e.target.closest('.d-room');
      if (sc) { scene = sc.dataset.scene; SCENES[scene].forEach((v, i) => { level[i] = v; }); }
      else if (rm) { const i = +rm.dataset.room; level[i] = level[i] ? 0 : (SCENES[scene]?.[i] || 70); scene = null; }
      else return;
      draw();
    });
    clock(); draw();
    const t = setInterval(clock, 15000); cleanup.push(() => clearInterval(t));
  }

  /* ---------------------------------------------------------------------
     SCHNELL-KONFIGURATOR (Startseite)
     Nur die sichtbaren Gruppen (Farbe + Montage). Alles andere bleibt auf
     der Produktseite. Gleiche Preislogik wie dort (AyvoPricing).
     --------------------------------------------------------------------- */
  function quickCfgHtml(p) {
    const groups = (p.groups || []).filter(g => g.visualRole && g.type === 'single');
    if (!groups.length) return '';
    return `<section class="section" id="konfigurieren">
      <div class="wrap qc">
        <div class="qc-stage" id="qcStage"></div>
        <div class="qc-panel">
          <p class="eyebrow">Mach es zu deinem</p>
          <h2 class="title">${esc(p.name)}</h2>
          <p class="u-5371db lead">${esc(p.short)}</p>
          <form id="qcForm" novalidate>${groups.map(g => `<fieldset class="qc-grp"><legend>${esc(g.name)}</legend><div class="qc-opts ${g.display === 'swatch' ? 'sw-row' : 'pills'}" data-g="${esc(g.id)}"></div></fieldset>`).join('')}</form>
          <div class="qc-buy">
            <div><b class="qc-price" id="qcPrice">${eur(p.price)}</b><span class="vat">inkl. ${esc(state.settings.vatRate)} % MwSt.</span></div>
            <p class="avail ${AVAIL[p.availability][1]}"><i></i>${AVAIL[p.availability][0]}</p>
          </div>
          <div class="row qc-actions">
            <button type="button" class="btn primary" id="qcAdd" ${buyable(p) ? '' : 'disabled'}>${buyable(p) ? 'In den Warenkorb' : esc(AVAIL[p.availability][0])}</button>
            <a class="btn ghost" id="qcMore" href="/produkt/${esc(p.slug)}" data-link>Alle Optionen</a>
          </div>
          <p class="u-553a64 small muted">Weitere Optionen wie Extras findest du auf der Produktseite.</p>
        </div>
      </div>
    </section>`;
  }
  function initQuickCfg(p) {
    const form = $('#qcForm'); if (!form) return;
    let sel = P.defaultSelection(p);
    const groups = (p.groups || []).filter(g => g.visualRole && g.type === 'single');
    const stage = $('#qcStage');
    let viewer = null, io = null;
    if (has3D) {
      stage.insertAdjacentHTML('beforeend', `${CONCEPT}<span class="hint">Ziehen zum Drehen</span>`);
      // v6.3: 3D erst bauen, wenn man in die Nähe scrollt; danach nur rechnen, solange es zu sehen ist
      whenNear(stage, () => {
        viewer = V.viewer(stage, { interactive: true, autoSpin: !reduceMotion });
        viewer.set(p.visual, lookFor(p, sel));
        io = new IntersectionObserver(([e]) => { if (e.isIntersecting) viewer.start(); else viewer.stop(); }, { rootMargin: '120px' });
        io.observe(stage);
        cleanup.push(() => { io.disconnect(); viewer.destroy ? viewer.destroy() : viewer.stop(); });
      });
    } else stage.innerHTML = productImg(p, { sel, w: 1200, h: 900 }).html;
    const priceTxt = o => +o.price ? (o.price > 0 ? '+ ' : '− ') + eur(Math.abs(o.price)) : '';
    const draw = () => {
      for (const g of groups) {
        const box = $(`[data-g="${CSS.escape(g.id)}"]`, form);
        box.innerHTML = g.options.map(o => {
          const st = P.optionState(o, sel); const off = !st.ok;
          if (g.display === 'swatch') return `<label class="sw" title="${esc(o.label)}"><input type="radio" name="${esc(g.id)}" value="${esc(o.id)}" ${sel[g.id] === o.id ? 'checked' : ''} ${off ? 'disabled' : ''} aria-label="${esc(o.label)}${priceTxt(o) ? ', ' + priceTxt(o) : ''}"><i data-style="background:${esc(o.hex)}"></i></label>`;
          return `<label class="pill"><input type="radio" name="${esc(g.id)}" value="${esc(o.id)}" ${sel[g.id] === o.id ? 'checked' : ''} ${off ? 'disabled' : ''}><span>${esc(o.label)}${priceTxt(o) ? ` <small>${priceTxt(o)}</small>` : ''}</span></label>`;
        }).join('') + (g.display === 'swatch' ? `<span class="sw-now">${esc(g.options.find(o => o.id === sel[g.id])?.label || '')}</span>` : '');
      }
      const q = P.quote(p, sel);
      $('#qcPrice').textContent = eur(q.unit);
      $('#qcMore').href = `/produkt/${p.slug}#konfigurator`;
      return q;
    };
    form.addEventListener('change', e => {
      const g = groups.find(x => x.id === e.target.name); if (!g) return;
      sel[g.id] = e.target.value; sel = P.fixDependencies(p, sel);
      draw();
      $(`input[name="${CSS.escape(g.id)}"][value="${CSS.escape(e.target.value)}"]`, form)?.focus();
      if (viewer) viewer.set(p.visual, lookFor(p, sel));
      else stage.innerHTML = productImg(p, { sel, w: 1200, h: 900 }).html;
    });
    $('#qcAdd').addEventListener('click', () => {
      const q = P.quote(p, sel);
      if (!q.ok) { toast(esc(q.errors.join(' '))); return; }
      cart.add(p.id, q.selection, 1);
      toast(`${esc(p.name)} liegt im Warenkorb. <a href="/warenkorb" data-link>Zum Warenkorb</a>`, 4500);
    });
    draw();
  }

  /* Kleine Linien-Icons (gleicher Stil wie die Navigation: 1,7 px Strich, runde Enden) */
  const ICON = {
    cal: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="3"/><path d="M8 3v4M16 3v4M4 10h16"/></svg>',
    box: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8l9-5 9 5-9 5-9-5z"/><path d="M3 8v8l9 5 9-5V8M12 13v8"/></svg>',
    shield: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6l7-3z"/><path d="M9 12l2 2 4-4"/></svg>',
    home: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11l8-7 8 7v9H4z"/><path d="M10 20v-5h4v5"/></svg>',
  };

  function faqItems() {
    return [
      ['Was ist AYVO?', 'AYVO ist ein Smart-Home-System mit einem zentralen Bildschirm. Über das AYVO Smart-Home-Display behältst du dein Zuhause im Blick.'],
      ['Wie bringe ich das Display an?', 'Du kannst das Display mit der AYVO Wandhalterung an der Wand montieren oder auf den AYVO Standfuß stellen.'],
      ['Wann wird geliefert?', 'Der Liefertermin steht noch nicht fest. Bestellungen im Shop sind aktuell unverbindliche Anfragen.'],
      (state.settings.paymentMethods || []).some(m => m.id === 'vorkasse')
        ? ['Wie bezahle ich?', 'Du kannst eine unverbindliche Anfrage senden oder per Vorkasse bestellen. Bei Vorkasse siehst du nach der Bestellung unsere Bankdaten und überweist mit deiner Bestellnummer. Kartendaten gibst du im Shop nie ein.']
        : ['Muss ich online bezahlen?', 'Nein. Zurzeit ist keine Online-Zahlung eingerichtet. Du sendest eine unverbindliche Anfrage und wir melden uns bei dir.'],
      ...(state.settings.shippingMethods?.length ? [['Was kostet der Versand?', state.settings.shippingMethods.map(m => `${m.label}: ${m.price ? eur(m.price) : 'kostenlos'}${m.freeFrom != null ? `, kostenlos ab ${eur(m.freeFrom)} Warenwert` : ''}`).join('\n')]] : []),
      ['Welche Geräte werden unterstützt?', 'Die unterstützten Geräte und Integrationen werden noch bekannt gegeben. Wir geben hier nur bestätigte Informationen an.'],
    ];
  }

  /* ---------------- Produktkarte ---------------- */
  function card(p) {
    const img = productImg(p, { w: 900, h: 680 });
    const sw = (p.groups || []).find(g => g.display === 'swatch');
    const [al, ac] = AVAIL[p.availability] || ['', ''];
    return `<article class="card">
      <a class="img" href="/produkt/${esc(p.slug)}" data-link tabindex="-1" aria-hidden="true">${img.html}${img.concept ? CONCEPT : ''}</a>
      <div class="body">
        <h3><a href="/produkt/${esc(p.slug)}" data-link>${esc(p.name)}</a></h3>
        <p class="short">${esc(p.short)}</p>
        ${sw ? `<div class="swatches" aria-label="Ausführungen: ${esc(sw.options.map(o => o.label).join(', '))}">${sw.options.map(o => `<span data-style="background:${esc(o.hex)}" title="${esc(o.label)}"></span>`).join('')}</div>` : ''}
        <div class="meta"><span class="price">ab ${eur(p.price)}${p.comparePrice > p.price ? `<s>${eur(p.comparePrice)}</s><em class="sale-tag">−${Math.round((1 - p.price / p.comparePrice) * 100)} %</em>` : ''}</span><span class="avail ${ac}"><i></i>${al}</span></div>
        <span class="card-cta" aria-hidden="true">${p.groups?.length ? 'Konfigurieren' : 'Ansehen'}</span>
      </div>
    </article>`;
  }

  /* =====================================================================
     STORE + SUCHE + FILTER
     ===================================================================== */
  const TYPES = { display: 'Smart-Home-Display', wallmount: 'Halterung', stand: 'Standfuß', bundle: 'Set', none: 'Zubehör' };
  function pageStore(catSlug) {
    const params = new URLSearchParams(location.search);
    const cat = catSlug ? state.categories.find(c => c.slug === catSlug) : null;
    title(cat ? cat.name : 'Store');
    const prices = state.products.map(p => p.price);
    const f = { q: params.get('q') || '', cat: cat?.id || '', min: '', max: '', avail: '', type: params.get('typ') === 'zubehoer' ? 'zubehoer' : '' };
    app.innerHTML = `
      <div class="wrap page-head">
        <nav class="crumbs" aria-label="Brotkrumen"><a href="/" data-link>AYVO</a><span>›</span><a href="/store" data-link>Store</a>${cat ? `<span>›</span><span>${esc(cat.name)}</span>` : ''}</nav>
        <h1 class="u-72baed display">${cat ? esc(cat.name) : 'Store.'} <span>${cat ? esc(cat.description) : 'Alles für dein AYVO System.'}</span></h1>
      </div>
      <div class="wrap">
        <div class="chips" role="group" aria-label="Kategorien">
          <a class="chip ${!cat ? 'on' : ''}" href="/store" data-link>Alle</a>
          ${state.categories.filter(c => c.count).map(c => `<a class="chip ${cat?.id === c.id ? 'on' : ''}" href="/store/${esc(c.slug)}" data-link>${esc(c.name)}</a>`).join('')}
        </div>
        <form class="filters" id="filters" role="search">
          <div class="f f-search"><label for="fq">Suche</label><div class="f-row"><input class="in" id="fq" type="search" value="${esc(f.q)}" placeholder="Produkt suchen"><button type="button" class="btn ghost sm f-toggle" id="fToggle" aria-expanded="false" aria-controls="filters">Filter<span class="f-n" id="fN" hidden></span></button></div></div>
          <div class="f"><label for="fmin">Preis ab</label><input class="in" id="fmin" type="number" min="0" step="1" inputmode="numeric" placeholder="${Math.floor(Math.min(...prices, 0))} €"></div>
          <div class="f"><label for="fmax">Preis bis</label><input class="in" id="fmax" type="number" min="0" step="1" inputmode="numeric" placeholder="${Math.ceil(Math.max(...prices, 0))} €"></div>
          <div class="f"><label for="favail">Verfügbarkeit</label><select class="in" id="favail"><option value="">Alle</option>${Object.entries(AVAIL).map(([k, [l]]) => `<option value="${k}">${l}</option>`).join('')}</select></div>
          <div class="f"><label for="fsort">Sortieren</label><select class="in" id="fsort"><option value="">Empfohlen</option><option value="asc">Preis aufsteigend</option><option value="desc">Preis absteigend</option><option value="name">Name A–Z</option></select></div>
          <div class="f"><label for="ftype">Produkttyp</label><select class="in" id="ftype"><option value="">Alle</option><option value="zubehoer" ${f.type === 'zubehoer' ? 'selected' : ''}>Nur Zubehör</option>${Object.entries(TYPES).filter(([k]) => state.products.some(p => (p.visual || 'none') === k)).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></div>
        </form>
        <div class="count-row"><p class="muted small" id="count" aria-live="polite"></p><button type="button" class="link-btn" id="fReset" hidden>Filter zurücksetzen</button></div>
        <h2 class="sr">Produkte</h2><div class="u-553a64 grid" id="grid"></div>
        <div class="u-5a135c"></div>
      </div>`;
    const render = () => {
      f.q = $('#fq').value.trim().toLowerCase(); f.min = $('#fmin').value; f.max = $('#fmax').value; f.avail = $('#favail').value; f.type = $('#ftype').value;
      const list = state.products.filter(p =>
        (!f.cat || p.category?.id === f.cat) &&
        (!f.q || [p.name, p.short, p.description, p.category?.name].join(' ').toLowerCase().includes(f.q)) &&
        (f.min === '' || p.price >= +f.min) && (f.max === '' || p.price <= +f.max) &&
        (!f.avail || p.availability === f.avail) &&
        (!f.type || (f.type === 'zubehoer' ? p.visual !== 'display' : (p.visual || 'none') === f.type)));
      const so = $('#fsort').value;
      if (so === 'asc') list.sort((a, b) => a.price - b.price);
      else if (so === 'desc') list.sort((a, b) => b.price - a.price);
      else if (so === 'name') list.sort((a, b) => a.name.localeCompare(b.name, 'de'));
      $('#fReset').hidden = !(f.q || f.min || f.max || f.avail || f.type || so);
      const n = [f.min, f.max, f.avail, f.type, so].filter(Boolean).length; $('#fN').hidden = !n; $('#fN').textContent = n;
      $('#count').textContent = `${list.length} ${list.length === 1 ? 'Produkt' : 'Produkte'}`;
      $('#grid').innerHTML = list.length ? list.map(card).join('') : `<div class="u-1b9b41 empty"><h2>Keine Produkte gefunden</h2><p>Probiere einen anderen Suchbegriff oder setze die Filter zurück.</p><p class="u-b0043e"><a class="btn ghost sm" href="/store" data-link>Filter zurücksetzen</a></p></div>`;
    };
    $('#filters').addEventListener('input', render);
    $('#fReset').addEventListener('click', () => { $('#filters').reset(); $$('#filters input').forEach(i => { i.value = ''; }); $$('#filters select').forEach(x => { x.value = ''; }); render(); $('#fq').focus(); });
    $('#filters').addEventListener('submit', e => e.preventDefault());
    $('#fToggle').addEventListener('click', e => { const open = $('#filters').classList.toggle('f-open'); e.currentTarget.setAttribute('aria-expanded', String(open)); if (open) $('#fmin').focus(); });
    render();
  }

  /* Suche im Kopf */
  const search = $('#search');
  // Suche ist ein modaler Dialog: Tab bleibt im Dialog, Esc schließt (siehe unten)
  search.addEventListener('keydown', e => {
    if (e.key !== 'Tab') return;
    const f = $$('input, a[href], button:not([disabled])', search).filter(el => el.offsetParent !== null);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  function openSearch() { search.hidden = false; $('#searchInput').value = ''; $('#searchResults').innerHTML = ''; $('#searchInput').focus(); document.body.style.overflow = 'hidden'; }
  function closeSearch() { if (search.hidden) return; search.hidden = true; document.body.style.overflow = ''; $('#searchBtn').focus(); }
  $('#searchBtn').addEventListener('click', async () => { await load(); openSearch(); });
  search.addEventListener('click', e => { if (e.target === search) closeSearch(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSearch(); });
  $('#searchInput').addEventListener('input', e => {
    const q = e.target.value.trim().toLowerCase();
    if (!q) { $('#searchResults').innerHTML = ''; return; }
    const list = state.products.filter(p => [p.name, p.short, p.description, p.category?.name].join(' ').toLowerCase().includes(q));
    $('#searchResults').innerHTML = list.length ? list.map(p => `<a class="sr-item" href="/produkt/${esc(p.slug)}" data-link>${productImg(p, { w: 360, h: 270 }).html}<span><b>${esc(p.name)}</b><br><span class="muted small">${esc(p.short)} · ab ${eur(p.price)}</span></span></a>`).join('')
      : `<p class="muted">Keine Treffer für „${esc(q)}“.</p>`;
    pump();
  });
  $('#searchInput').addEventListener('keydown', e => { if (e.key === 'Enter') { const a = $('#searchResults a'); if (a) a.click(); else { closeSearch(); go('/store?q=' + encodeURIComponent(e.target.value)); } } });

  /* =====================================================================
     PRODUKTSEITE + KONFIGURATOR
     ===================================================================== */
  async function pageProduct(slug) {
    let p = bySlug(slug);
    if (!p && new URLSearchParams(location.search).get('vorschau') === '1') { try { p = await api(`/api/products/${encodeURIComponent(slug)}?preview=1`); } catch { /* keine Vorschau */ } }
    if (!p) { title('Nicht gefunden'); app.innerHTML = `<div class="wrap empty"><h1>Dieses Produkt gibt es nicht (mehr).</h1><p><a href="/store" data-link>Zum Store</a></p></div>`; return; }
    title(p.seoTitle || p.name);
    let sel = P.defaultSelection(p);
    let qty = 1;
    const [al, ac] = AVAIL[p.availability] || ['', ''];
    const slides = [...(p.images || []).map((im, i) => ({ type: 'img', i, im })), ...(has3D && p.visual && p.visual !== 'none' ? [{ type: '3d' }] : [])];
    const related = (p.related || []).map(byId).filter(Boolean);
    app.innerHTML = `
      <div class="u-79845e wrap page-head">
        <nav class="crumbs" aria-label="Brotkrumen"><a href="/" data-link>AYVO</a><span>›</span><a href="/store" data-link>Store</a>${p.category ? `<span>›</span><a href="/store/${esc(p.category.slug)}" data-link>${esc(p.category.name)}</a>` : ''}<span>›</span><span>${esc(p.name)}</span></nav>
      </div>
      <div class="wrap pd">
        <div class="gallery">
          <div class="stage" id="stage"></div>
          ${slides.length > 1 ? `<div class="thumbs" role="tablist" aria-label="Bilder">${slides.map((s, i) => `<button role="tab" data-slide="${i}" aria-label="${s.type === '3d' ? '3D-Ansicht' : 'Bild ' + (i + 1)}">${s.type === 'img' ? `<img src="${esc(s.im.url)}" alt="">` : '3D'}</button>`).join('')}</div>` : ''}
          ${has3D && slides.some(s => s.type === '3d') ? `<div class="seg" id="views" role="group" aria-label="Ansicht wählen">${['Schräg', 'Links', 'Frontal', 'Rechts'].map((v, i) => `<button type="button" data-view="${i}" aria-pressed="false">${v}</button>`).join('')}</div>` : ''}
        </div>
        <div class="buy" id="konfigurator">
          <h1>${esc(p.name)}</h1>
          <p class="short">${esc(p.short)}</p>
          <div class="price-line"><b id="priceTop">${eur(p.price)}</b>${p.comparePrice > p.price ? `<s class="muted" aria-label="statt ${eur(p.comparePrice)}">${eur(p.comparePrice)}</s><em class="sale-tag">Sale −${Math.round((1 - p.price / p.comparePrice) * 100)} %</em>` : ''}<span class="vat">inkl. ${esc(state.settings.vatRate)} % MwSt., zzgl. <a href="/rechtliches/versand" data-link>Versand</a></span></div>${deliveryLine()}
          <p class="u-d43169 avail ${ac}"><i></i>${al}${p.lowStock ? ' – nur noch wenige da' : ''}</p>
          ${p.preview ? '<p class="devnote"><b>Vorschau</b> – dieses Produkt ist nicht veröffentlicht und nur für das Team sichtbar.</p>' : ''}
          
          <form id="cfg" novalidate></form>
          <div class="summary" aria-live="polite"><table id="sum"></table></div>
          <div class="add-row">
            <div class="qty" role="group" aria-label="Menge"><button type="button" id="qMinus" aria-label="Weniger">−</button><output id="qVal">1</output><button type="button" id="qPlus" aria-label="Mehr">+</button></div>
            <button class="btn primary" id="addBtn" ${buyable(p) ? '' : 'disabled'}>${buyable(p) ? 'In den Warenkorb' : al}</button>
          </div>
          <div class="err-box" id="cfgErr" role="alert"></div>
          ${buyable(p) ? buyFacts(p) : ''}
        </div>
      </div>
      ${buyable(p) ? `<div class="buybar" id="buybar" aria-hidden="true"><div class="bb-txt"><span class="bb-name">${esc(p.name)}</span><b id="bbPrice">${eur(p.price)}</b></div><button type="button" class="btn primary" id="bbAdd" tabindex="-1">In den Warenkorb</button></div>` : ''}
      <div class="wrap details">
        <div><h2>Beschreibung</h2><p>${esc(p.description) || '<span class="muted">Wird ergänzt.</span>'}</p>
          ${p.features?.length ? `<h2 class="u-11f87e">Merkmale</h2><ul class="u-53896a bullets">${p.features.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</div>
        <div><h2>Technische Daten</h2>${p.specs?.length ? `<table class="specs">${p.specs.map(s => `<tr><td>${esc(s.label)}</td><td>${esc(s.value)}</td></tr>`).join('')}</table>` : '<p class="muted">Die technischen Daten werden ergänzt, sobald sie final sind.</p>'}
          ${p.inBox?.length ? `<h2 class="u-11f87e">Lieferumfang</h2><ul class="u-53896a bullets">${p.inBox.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</div>
      </div>
      ${p.faq?.length ? `<div class="wrap pd-faq"><h2 class="u-9628ac title">Hinweise und Fragen</h2><div class="u-446a57 faq">${p.faq.map(f => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}</div></div>` : ''}
      ${related.length ? `<section class="section"><div class="wrap"><h2 class="u-b09ec2 title">Passt dazu.</h2><div class="grid">${related.map(card).join('')}</div></div></section>` : '<div class="u-998af9"></div>'}`;

    /* Galerie */
    let viewer = null, slide = 0;
    const stage = $('#stage');
    function showSlide(i) {
      slide = i; const s = slides[i];
      $$('[data-slide]').forEach(b => b.setAttribute('aria-current', String(+b.dataset.slide === i)));
      if ($('#views')) $('#views').hidden = !s || s.type !== '3d';
      if (viewer && (!s || s.type !== '3d')) viewer.stop();
      $$('img,.concept,.hint', stage).forEach(e => e.remove());
      $$('canvas', stage).forEach(c => { c.hidden = !s || s.type !== '3d'; });
      if (!s) { stage.insertAdjacentHTML('beforeend', productImg(p, { sel, w: 1200, h: 990 }).html); return; }
      if (s.type === 'img') { stage.insertAdjacentHTML('beforeend', `<img src="${esc(s.im.url)}" alt="${esc(s.im.alt)}">`); return; }
      if (!viewer) viewer = V.viewer(stage, { autoSpin: !reduceMotion });
      viewer.set(p.visual, lookFor(p, sel)); viewer.start();
      stage.insertAdjacentHTML('beforeend', `${CONCEPT}<span class="hint">Ziehen zum Drehen</span>`);
    }
    showSlide(0);
    $$('[data-slide]').forEach(b => b.addEventListener('click', () => showSlide(+b.dataset.slide)));
    $$('[data-view]').forEach(b => b.addEventListener('click', () => { viewer?.view(+b.dataset.view); $$('[data-view]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); }));
    stage.addEventListener('pointerdown', () => $$('[data-view]').forEach(x => x.setAttribute('aria-pressed', 'false')));
    cleanup.push(() => { if (viewer) viewer.destroy ? viewer.destroy() : viewer.stop(); });

    /* Konfigurator */
    function renderCfg() {
      const form = $('#cfg');
      form.innerHTML = (p.groups || []).map(g => {
        const legend = `<legend>${esc(g.name)}${g.required ? '' : '<span>optional</span>'}</legend>${g.description ? `<p class="gdesc">${esc(g.description)}</p>` : ''}`;
        const why = o => { const st = P.optionState(o, sel); if (st.ok) return ''; if (st.reason !== 'missing') return 'Nicht verfügbar'; const need = st.missing.map(id => p.groups.flatMap(x => x.options).find(x => x.id === id)?.label).filter(Boolean); return 'Nur mit: ' + need.join(', '); };
        const priceTxt = o => +o.price ? (o.price > 0 ? '+ ' : '− ') + eur(Math.abs(o.price)) : (g.options.some(x => +x.price) ? 'inklusive' : '');
        if (g.type === 'single' && g.display === 'swatch') {
          const cur = g.options.find(o => o.id === sel[g.id]);
          return `<fieldset class="grp">${legend}<div class="sw-row">${g.options.map(o => {
            const w = why(o);
            return `<label class="sw" title="${esc(o.label)}${w ? ' – ' + esc(w) : ''}"><input type="radio" name="${esc(g.id)}" value="${esc(o.id)}" ${sel[g.id] === o.id ? 'checked' : ''} ${w ? 'disabled' : ''} aria-label="${esc(o.label)}${+o.price ? ', ' + priceTxt(o) : ''}${w ? ', ' + esc(w) : ''}"><i data-style="background:${esc(o.hex)}"></i></label>`;
          }).join('')}</div><p class="sw-label">${esc(cur?.label || 'Bitte wählen')}${cur && +cur.price ? ' <span class="muted">' + priceTxt(cur) + '</span>' : ''}</p></fieldset>`;
        }
        return `<fieldset class="grp">${legend}<div class="opts">${(g.type === 'single' && !g.required ? [{ id: '', label: 'Keine Auswahl', description: '', price: 0, available: true, requires: [] }] : []).concat(g.options).map(o => {
          const w = o.id ? why(o) : '';
          const checked = g.type === 'multi' ? (sel[g.id] || []).includes(o.id) : (sel[g.id] || '') === o.id;
          return `<label class="opt">
            <input type="${g.type === 'multi' ? 'checkbox' : 'radio'}" name="${esc(g.id)}" value="${esc(o.id)}" ${checked ? 'checked' : ''} ${w ? 'disabled' : ''}>
            ${g.type === 'multi' ? '<span class="ck" aria-hidden="true"></span>' : ''}
            <span class="u-da5cd6"><b>${esc(o.label)}</b>${o.description ? `<small>${esc(o.description)}</small>` : ''}${w ? `<small class="why">${esc(w)}</small>` : ''}</span>
            <span class="p">${priceTxt(o)}</span></label>`;
        }).join('')}</div></fieldset>`;
      }).join('');
      renderSum();
    }
    function renderSum() {
      const q = P.quote(p, sel);
      $('#sum').innerHTML = `<tr><td>Basispreis</td><td>${eur(q.base)}</td></tr>${q.lines.map(l => `<tr><td>${esc(l.group)}: ${esc(l.label)}</td><td>${l.price ? (l.price > 0 ? '+ ' : '− ') + eur(Math.abs(l.price)) : 'inklusive'}</td></tr>`).join('')}
        ${qty > 1 ? `<tr><td>Menge</td><td>× ${qty}</td></tr>` : ''}<tr class="total"><td>Gesamt</td><td>${eur(q.unit * qty)}</td></tr>`;
      $('#priceTop').textContent = eur(q.unit);
      if ($('#bbPrice')) $('#bbPrice').textContent = eur(q.unit * qty);
      $('#cfgErr').textContent = q.ok ? '' : q.errors.join(' ');
      return q;
    }
    $('#cfg').addEventListener('change', e => {
      const g = p.groups.find(x => x.id === e.target.name); if (!g) return;
      if (g.type === 'multi') sel[g.id] = $$(`input[name="${CSS.escape(g.id)}"]:checked`, $('#cfg')).map(i => i.value);
      else sel[g.id] = e.target.value || null;
      const before = JSON.stringify(sel);
      sel = P.fixDependencies(p, sel);
      if (JSON.stringify(sel) !== before) toast('Eine Option passt nicht mehr zu deiner Auswahl und wurde entfernt.');
      renderCfg();
      const focus = $(`input[name="${CSS.escape(g.id)}"][value="${CSS.escape(e.target.value)}"]`, $('#cfg')); focus?.focus();
      if (g.visualRole && slides[slide]?.type === '3d') viewer?.set(p.visual, lookFor(p, sel));
      else if (g.visualRole && !slides.length) showSlide(0);
    });
    $('#qMinus').addEventListener('click', () => { qty = Math.max(1, qty - 1); $('#qVal').textContent = qty; renderSum(); });
    $('#qPlus').addEventListener('click', () => { qty = Math.min(10, qty + 1); $('#qVal').textContent = qty; renderSum(); });
    $('#addBtn').addEventListener('click', () => {
      const q = P.quote(p, sel);
      if (!q.ok) { $('#cfgErr').textContent = q.errors.join(' '); return; }
      cart.add(p.id, q.selection, qty);
      toast(`${esc(p.name)} liegt im Warenkorb. <a href="/warenkorb" data-link>Zum Warenkorb</a>`, 4500);
    });
    renderCfg();
    /* Kaufleiste: erscheint am Handy, sobald der Warenkorb-Knopf nach oben aus dem Bild scrollt */
    const bar = $('#buybar');
    if (bar && 'IntersectionObserver' in window) {
      $('#bbAdd').addEventListener('click', () => {
        $('#addBtn').click();
        if ($('#cfgErr').textContent) $('#cfgErr').scrollIntoView({ block: 'center', behavior: reduceMotion ? 'auto' : 'smooth' });
      });
      /* v6.3: Leiste zeigt Preis + Knopf, sobald der Preis oben verschwindet und solange der echte Knopf nicht im Bild ist */
      const seen = { price: true, add: false };
      const io = new IntersectionObserver(entries => {
        entries.forEach(e => {
          if (e.target.classList.contains('add-row')) seen.add = e.isIntersecting;
          else seen.price = e.isIntersecting || e.boundingClientRect.top > 0; /* Preis noch unten = Seite oben */
        });
        const show = !seen.price && !seen.add;
        bar.classList.toggle('show', show); bar.setAttribute('aria-hidden', String(!show));
        $('#bbAdd').tabIndex = show ? 0 : -1; document.body.classList.toggle('has-buybar', show);
      });
      io.observe($('.price-line')); io.observe($('.add-row'));
      cleanup.push(() => { io.disconnect(); document.body.classList.remove('has-buybar'); });
    }
    if (location.hash === '#konfigurator') setTimeout(() => $('#konfigurator').scrollIntoView({ behavior: 'smooth' }), 60);
  }

  /* Vertrauens-Infos unter dem Kaufen-Knopf – alles aus den Shop-Einstellungen */
  function buyFacts(p) {
    const S = state.settings, ship = S.shippingMethods?.[0];
    const vk = (S.paymentMethods || []).some(m => m.id === 'vorkasse');
    return `<ul class="buy-facts">
      ${ship ? `<li>${ICON.box}<span><b>Versand</b> ${ship.price ? eur(ship.price) : 'kostenlos'}${ship.freeFrom != null ? `, ab ${eur(ship.freeFrom)} kostenlos` : ''}</span></li>` : ''}
      ${p.availability === 'preorder' ? `<li>${ICON.cal}<span><b>Lieferung</b> Termin steht noch nicht fest. Wir melden uns, sobald er feststeht.</span></li>` : ''}
      <li>${ICON.shield}<span><b>Zahlung</b> ${vk ? 'Unverbindliche Anfrage oder Vorkasse.' : 'Unverbindliche Anfrage, es wird nichts bezahlt.'} Keine Kartendaten im Shop.</span></li>
    </ul>`;
  }

  /* =====================================================================
     WARENKORB
     ===================================================================== */
  async function quoteCart() {
    const items = cart.get();
    if (!items.length) return { lines: [], problems: [], subtotal: 0 };
    return api('/api/cart/quote', { method: 'POST', body: JSON.stringify({ items }) });
  }
  async function pageCart() {
    title('Warenkorb');
    app.innerHTML = `<div class="wrap page-head"><h1 class="u-bf15a6 display">Warenkorb</h1></div><div class="wrap"><div class="u-73274a skel"></div></div>`;
    const draw = async () => {
      const q = await quoteCart();
      // Positionen, die es nicht mehr gibt, bleiben sichtbar mit Hinweis
      const items = cart.get();
      if (!items.length) {
        const m = mainProduct();
        app.innerHTML = `<div class="wrap empty cart-empty"><span class="empty-ic" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 8h14l-1 13H6z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg></span><h1>Dein Warenkorb ist leer.</h1><p>Stell dir dein AYVO Display zusammen oder stöbere im Zubehör.</p>
          <div class="u-f91a75 row">${m ? `<a class="btn primary" href="/produkt/${esc(m.slug)}" data-link>Display konfigurieren</a>` : ''}<a class="btn ghost" href="/store" data-link>Zum Store</a></div></div>
          ${state.products.length ? `<div class="u-e4f5dc wrap"><h2 class="u-df690a title">Beliebt bei AYVO.</h2><div class="grid">${state.products.slice(0, 3).map(card).join('')}</div></div>` : ''}`;
        return;
      }
      const ship = state.settings.shippingMethods[0];
      // Version 6: Set-Rabatt und Vorbestell-Bonus rechnet der Server
      let off = null; try { off = q.lines.length ? await api('/api/offers/check', { method: 'POST', body: JSON.stringify({ items, shippingMethod: ship.id }) }) : null; } catch { }
      const goods = off ? off.goods : q.subtotal;
      const shipCost = off ? off.shipping : P.shippingCost(ship, q.subtotal);
      app.innerHTML = `
        <div class="wrap page-head"><h1 class="u-bf15a6 display">Warenkorb</h1>
          <p class="u-d43169 muted">${items.reduce((n, i) => n + i.qty, 0)} Artikel · Preise werden vom Server geprüft.</p></div>
        <div class="wrap cart">
          <div>
            ${items.map(it => {
              const l = q.lines.find(x => x.key === it.key);
              const prob = q.problems.find(x => x.key === it.key);
              const p = byId(it.productId);
              if (!l) return `<div class="line"><div class="thumb">${p ? productImg(p, { sel: it.selection, w: 360, h: 270 }).html : ''}</div><div><h3>${esc(p?.name || 'Nicht mehr verfügbares Produkt')}</h3><p class="problem">${esc(prob?.error || 'Nicht mehr verfügbar.')}</p></div><div class="right"><button class="link-btn" data-remove="${esc(it.key)}">Entfernen</button></div></div>`;
              const img = l.image ? `<img src="${esc(l.image)}" alt="">` : p ? productImg(p, { sel: l.selection, w: 360, h: 270 }).html : '';
              return `<div class="line">
                <a class="thumb" href="/produkt/${esc(l.slug)}" data-link tabindex="-1">${img}</a>
                <div><h3><a href="/produkt/${esc(l.slug)}" data-link>${esc(l.name)}</a></h3>
                  <ul>${l.options.map(o => `<li>${esc(o.group)}: ${esc(o.label)}${o.price ? ` (${o.price > 0 ? '+' : '−'} ${eur(Math.abs(o.price))})` : ''}</li>`).join('')}</ul>
                  <p class="u-9e3c4c small muted">Einzelpreis ${eur(l.unit)}</p></div>
                <div class="right"><b>${eur(l.total)}</b>
                  <div class="qty" role="group" aria-label="Menge ${esc(l.name)}"><button data-q="${esc(it.key)}" data-d="-1" aria-label="Weniger">−</button><output>${l.qty}</output><button data-q="${esc(it.key)}" data-d="1" aria-label="Mehr">+</button></div>
                  <button class="link-btn" data-remove="${esc(it.key)}">Entfernen</button></div>
              </div>`;
            }).join('')}
          </div>
          <aside class="box" aria-label="Zusammenfassung">
            <h2>Zusammenfassung</h2>
            <div class="sumrow"><span>Zwischensumme</span><span>${eur(q.subtotal)}</span></div>
            ${(off?.reductions || []).map(r => `<div class="sumrow save"><span>${esc(r.label)}</span><span>− ${eur(r.amount)}</span></div>`).join('')}
            <div class="sumrow"><span>Versand (${esc(ship.label)})</span><span>${shipCost ? eur(shipCost) : 'kostenlos'}</span></div>
            ${ship.freeFrom ? `<div class="ship-meter"><span class="track" role="progressbar" aria-label="Fortschritt bis zum kostenlosen Versand" aria-valuemin="0" aria-valuemax="${ship.freeFrom}" aria-valuenow="${Math.min(goods, ship.freeFrom)}"><i data-style="--v:${Math.min(1, goods / ship.freeFrom).toFixed(3)}"></i></span><p class="small">${goods >= ship.freeFrom ? '<b><svg class="ic-i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20 9 7l8 8z"/><path d="M14 4v2M19 9h2M17.5 5.5 16 7"/></svg>Der Versand ist kostenlos.</b>' : `Noch <b>${eur(ship.freeFrom - goods)}</b> bis zum kostenlosen Versand.`}</p></div>` : ''}
            <div class="sumrow total"><span>Gesamt</span><span>${eur(goods + shipCost)}</span></div>
            <p class="small muted">inkl. ${esc(state.settings.vatRate)} % MwSt. Wir liefern nur per Versand. Rabattcode oder Gutscheinkarte gibst du an der Kasse ein.</p>${deliveryLine('sm')}
            <div id="cartUpsell"></div>
            ${q.problems.length ? '<p class="warnbox">Bitte entferne zuerst die nicht verfügbaren Positionen.</p>' : ''}
            <a class="u-92432f btn primary${q.problems.length || !q.lines.length ? ' is-disabled' : ''}" href="/kasse" data-link ${q.problems.length || !q.lines.length ? 'aria-disabled="true" tabindex="-1"' : ''}>Zur Kasse</a>
            <a class="u-baf38b btn ghost" href="/store" data-link>Weiter einkaufen</a>
          </aside>
        </div>`;
      $$('[data-remove]').forEach(b => b.addEventListener('click', () => { cart.set(cart.get().filter(i => i.key !== b.dataset.remove)); toast('Position entfernt.'); draw(); }));
      $$('[data-q]').forEach(b => b.addEventListener('click', () => {
        const items = cart.get(); const it = items.find(i => i.key === b.dataset.q);
        it.qty = Math.max(1, Math.min(10, it.qty + +b.dataset.d)); cart.set(items); draw();
      }));
    };
    await draw();
  }

  /* =====================================================================
     KASSE (unverbindliche Anfrage – keine Zahlung)
     ===================================================================== */
  async function pageCheckout() {
    title('Kasse');
    const S = state.settings;
    // Version 6: Bestell-Schalter im Team-Panel
    if (S.ordersOpen === false) {
      app.innerHTML = `<div class="wrap empty"><span class="empty-ic" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg></span><h1>Bestellen ist noch nicht freigeschaltet.</h1><p>${esc(S.closedText || '')}</p>
        <div class="u-f91a75 row"><a class="btn primary" href="/#warteliste" data-link>Zur Warteliste</a><a class="btn ghost" href="/warenkorb" data-link>Zurück zum Warenkorb</a></div></div>`;
      return;
    }
    const q = await quoteCart();
    if (!q.lines.length || q.problems.length) { go('/warenkorb', { replace: true }); return; }
    const ship = S.shippingMethods[0]; const shipId = ship.id;   // Version 6: nur Versand
    const PM = S.paymentMethods?.length ? S.paymentMethods : [{ id: 'anfrage', label: 'Unverbindliche Anfrage' }];
    let payId = PM[0].id;
    const isOrder = () => payId !== 'anfrage';
    const saved = JSON.parse(sessionStorage.getItem('ayvo.checkout') || '{}');
    let acc = null; try { acc = await api('/api/account'); if (!acc.loggedIn) acc = null; } catch { }
    if (acc && !saved.email) { const [fn, ...ln] = String(acc.name || '').split(' '); Object.assign(saved, { firstName: fn, lastName: ln.join(' '), email: acc.email }); }
    const v = (k, d = '') => esc(saved[k] ?? d);
    const codes = { code: sessionStorage.getItem('ayvo.code') || '', gift: sessionStorage.getItem('ayvo.gift') || '' };
    const addrOpts = acc && acc.addresses.length ? `<div class="full"><label for="addrPick">Gespeicherte Adresse</label><select class="in" id="addrPick"><option value="">– neue Adresse eingeben –</option>${acc.addresses.map((a, i) => `<option value="${i}">${esc(a.label)}: ${esc(a.street)}, ${esc(a.zip)} ${esc(a.city)}</option>`).join('')}</select></div>` : '';
    const payHint = m => m.id === 'vorkasse' ? 'Bankdaten nach der Bestellung' : m.id === 'anfrage' ? 'keine Zahlung' : m.id === 'mollie' ? esc(m.mollie?.methods || 'PayPal, Karte, Klarna …') : '';
    app.innerHTML = `
      <div class="wrap page-head"><nav class="crumbs"><a href="/warenkorb" data-link>Warenkorb</a><span>›</span><span>Kasse</span></nav>
        <h1 class="u-bf15a6 display">Kasse</h1>
        ${acc ? `<p class="u-9e3c4c muted">Angemeldet als <b>${esc(acc.email)}</b> · Die Bestellung erscheint in <a href="/konto" data-link>deinem Konto</a>.</p>` : `<p class="u-9e3c4c muted">Schon ein Konto? <a href="/konto?weiter=/kasse" data-link>Anmelden</a> – dann siehst du deine Bestellungen später gesammelt. Ohne Konto geht es auch.</p>`}
        <p class="u-9b8984 warnbox" id="coHint"></p></div>
      <form class="wrap co" id="co" novalidate>
        <div>
          <fieldset><legend><span class="step">1</span>Kontakt</legend>
            <div class="form">
              <div><label for="firstName">Vorname</label><input class="in" id="firstName" autocomplete="given-name" required value="${v('firstName')}"><p class="field-err" data-for="firstName"></p></div>
              <div><label for="lastName">Nachname</label><input class="in" id="lastName" autocomplete="family-name" required value="${v('lastName')}"><p class="field-err" data-for="lastName"></p></div>
              <div><label for="email">E-Mail</label><input class="in" id="email" type="email" autocomplete="email" required value="${v('email')}"><p class="field-err" data-for="email"></p></div>
              <div><label for="phone">Telefon <small>optional</small></label><input class="in" id="phone" type="tel" autocomplete="tel" value="${v('phone')}"></div>
            </div></fieldset>
          <fieldset><legend><span class="step">2</span>Rechnungsadresse</legend>
            <div class="form">
              ${addrOpts}
              <div class="full"><label for="company">Firma <small>optional</small></label><input class="in" id="company" autocomplete="organization" value="${v('company')}"></div>
              <div class="full"><label for="street">Straße und Hausnummer</label><input class="in" id="street" autocomplete="street-address" required value="${v('street')}"><p class="field-err" data-for="street"></p></div>
              <div><label for="zip">PLZ</label><input class="in" id="zip" autocomplete="postal-code" inputmode="numeric" required value="${v('zip')}"><p class="field-err" data-for="zip"></p></div>
              <div><label for="city">Ort</label><input class="in" id="city" autocomplete="address-level2" required value="${v('city')}"><p class="field-err" data-for="city"></p></div>
              <div class="full"><label for="country">Land</label><select class="in" id="country" autocomplete="country-name"><option>Deutschland</option><option>Österreich</option><option>Schweiz</option></select></div>
            </div>
            <label class="check"><input type="checkbox" id="diffShip"> Lieferung an eine andere Adresse</label>
            <div class="form" id="shipForm" hidden>
              ${acc && acc.addresses.length ? `<div class="full"><label for="addrPick2">Gespeicherte Lieferadresse</label><select class="in" id="addrPick2"><option value="">– neue Adresse eingeben –</option>${acc.addresses.map((a, i) => `<option value="${i}">${esc(a.label)}: ${esc(a.street)}, ${esc(a.zip)} ${esc(a.city)}</option>`).join('')}</select></div>` : ''}
              <div class="full"><label for="sStreet">Straße und Hausnummer</label><input class="in" id="sStreet"><p class="field-err" data-for="sStreet"></p></div>
              <div><label for="sZip">PLZ</label><input class="in" id="sZip"><p class="field-err" data-for="sZip"></p></div>
              <div><label for="sCity">Ort</label><input class="in" id="sCity"><p class="field-err" data-for="sCity"></p></div>
            </div></fieldset>
          <fieldset><legend><span class="step">3</span>Versand</legend>
            <div class="radio-card is-static"><span>${esc(ship.label)}${ship.freeFrom != null ? ` <span class="muted small">(kostenlos ab ${eur(ship.freeFrom)})</span>` : ''}</span><b id="shipCost2"></b></div>
            <p class="u-d43169 small muted">Wir liefern nur per Versand – eine Abholung ist nicht möglich.</p>
          </fieldset>
          <fieldset><legend><span class="step">4</span>Zahlung</legend>
            ${PM.map((m, i) => `<label class="radio-card"><span><input type="radio" name="pay" value="${esc(m.id)}" ${i ? '' : 'checked'}>${esc(m.label)}</span><span class="small muted">${payHint(m)}</span></label>`).join('')}
            <p class="info" id="payInfo"></p>
          </fieldset>
          <fieldset><legend><span class="step">5</span>Prüfen und absenden</legend>
            <label for="note" class="u-002535 fl">Anmerkung <small class="muted">optional</small></label><textarea class="in" id="note" maxlength="1000"></textarea>
            <div class="gift"><label class="ck"><input type="checkbox" id="giftWrap"> <span><b>Als Geschenk verpacken</b> <small class="muted">kostenlos</small></span></label>
              <div id="giftMore" hidden><label for="giftMsg" class="u-5371db fl">Grußkarte <small class="muted">optional, max. 300 Zeichen</small></label><textarea class="in" id="giftMsg" maxlength="300" rows="3" placeholder="Alles Gute zum neuen Zuhause!"></textarea></div></div>
            <label class="check"><input type="checkbox" id="terms"> <span id="termsText"></span></label>
            <p class="field-err" data-for="terms"></p>
            <div class="err-box" id="coErr" role="alert"></div>
            <button class="u-235c18 btn primary" id="submit" type="submit">Anfrage absenden</button>
          </fieldset>
        </div>
        <aside class="box" aria-label="Deine Bestellung"><h2>Deine Auswahl</h2>
          ${q.lines.map(l => `<div class="co-line"><div class="u-57ce1f sumrow"><b>${esc(l.name)}</b><span>${eur(l.total)}</span></div><p class="small muted">${l.options.map(o => esc(o.label)).join(' · ')}</p>
            <div class="co-edit"><div class="qty sm" role="group" aria-label="Menge ${esc(l.name)}"><button type="button" data-coq="-1" data-key="${esc(l.key)}" aria-label="Weniger" ${l.qty <= 1 ? 'disabled' : ''}>−</button><output aria-live="polite">${l.qty}</output><button type="button" data-coq="1" data-key="${esc(l.key)}" aria-label="Mehr" ${l.qty >= 10 ? 'disabled' : ''}>+</button></div>
            <button type="button" class="link-btn co-rm" data-corm="${esc(l.key)}">Entfernen</button></div></div>`).join('')}
          <div class="u-d43169 sumrow"><span>Zwischensumme</span><span>${eur(q.subtotal)}</span></div>
          <div id="redRows"></div>
          <div class="sumrow"><span>Versand</span><span id="shipCost"></span></div>
          <div id="giftRow"></div>
          <div class="sumrow total"><span>Gesamt</span><span id="grand"></span></div>
          <p class="small muted">inkl. ${esc(S.vatRate)} % MwSt.</p>${deliveryLine('sm')}
          <div class="codes">
            <details id="codeBox" ${codes.code ? 'open' : ''}><summary>Rabattcode eingeben</summary>
              <div class="code-row"><label class="sr" for="dCode">Rabattcode</label><input class="in" id="dCode" autocomplete="off" autocapitalize="characters" placeholder="z. B. WILLKOMMEN10" value="${esc(codes.code)}"><button type="button" class="btn ghost sm" id="dApply">Einlösen</button></div>
              <p class="small code-msg" id="dMsg" role="status"></p></details>
            <details id="giftBox" ${codes.gift ? 'open' : ''}><summary>Gutscheinkarte einlösen</summary>
              <div class="code-row"><label class="sr" for="gCode">Code der Gutscheinkarte</label><input class="in" id="gCode" autocomplete="off" autocapitalize="characters" placeholder="AYVO-XXXX-XXXX-XXXX" value="${esc(codes.gift)}"><button type="button" class="btn ghost sm" id="gApply">Einlösen</button></div>
              <p class="small code-msg" id="gMsg" role="status"></p></details>
          </div>
          <div id="coUpsell"></div>
        </aside>
      </form>`;
    // Version 6.1: Artikel direkt an der Kasse ändern oder entfernen
    const coChange = (key, fn) => {
      const items = cart.get(); const it = items.find(i => i.key === key); if (!it) return;
      fn(it, items); cart.set(items.filter(i => i.qty > 0));
      if (!cart.get().length) { toast('Dein Warenkorb ist jetzt leer.'); go('/warenkorb', { replace: true }); return; }
      route();
    };
    $$('[data-coq]').forEach(b => b.addEventListener('click', () => coChange(b.dataset.key, it => { it.qty = Math.max(1, Math.min(10, it.qty + +b.dataset.coq)); })));
    $$('[data-corm]').forEach(b => b.addEventListener('click', () => coChange(b.dataset.corm, it => { it.qty = 0; toast('Artikel entfernt.'); })));
    const payTexts = () => {
      const pm = PM.find(m => m.id === payId) || {};
      const vk = PM.find(m => m.id === 'vorkasse');
      $('#coHint').innerHTML = payId === 'mollie'
        ? `<b>Online bezahlen:</b> Nach dem Absenden geht es zur sicheren Bezahlseite von Mollie (${esc(pm.mollie?.methods || 'PayPal, Karte, Klarna …')}). Danach kommst du automatisch zurück.`
        : isOrder() ? '<b>Vorkasse:</b> Nach dem Absenden bekommst du unsere Bankdaten. Wir versenden, sobald deine Überweisung angekommen ist.'
        : '<b>Hinweis:</b> Du sendest eine <b>unverbindliche Anfrage</b>. Es wird nichts abgebucht und keine Zahlung bestätigt.';
      $('#payInfo').textContent = payId === 'mollie' ? (pm.mollie?.mode === 'link' ? 'Nach dem Absenden zeigen wir dir den Betrag und den Mollie-Bezahllink.' : 'Deine Zahlungsdaten gibst du nur bei Mollie ein – nicht hier im Shop.')
        : isOrder() ? `Bitte überweise den Betrag innerhalb von ${vk?.bank?.days || 7} Tagen. Als Verwendungszweck gibst du deine Bestellnummer an.` : 'Wir melden uns nach deiner Anfrage persönlich bei dir.';
      $('#termsText').innerHTML = isOrder()
        ? `Ich bestelle zahlungspflichtig${payId === 'mollie' ? ' und bezahle online über Mollie' : ' per Vorkasse'}. Die <a href="/rechtliches/agb" data-link>AGB</a>, die <a href="/rechtliches/widerruf" data-link>Widerrufsbelehrung</a> und die <a href="/rechtliches/datenschutz" data-link>Datenschutzhinweise</a> habe ich gelesen.`
        : 'Ich habe verstanden, dass dies eine <b>unverbindliche Anfrage</b> ist und keine Zahlung erfolgt. Die <a href="/rechtliches/datenschutz" data-link>Datenschutzhinweise</a> habe ich gelesen.';
      $('#submit').textContent = payId === 'mollie' ? 'Zahlungspflichtig bestellen und bezahlen' : isOrder() ? 'Zahlungspflichtig bestellen' : 'Anfrage absenden';
    };
    /* Summe: rechnet immer der Server (Rabatte, Sets, Bonus, Gutschein) */
    let priced = null;
    async function reprice(showMsg) {
      try {
        priced = await api('/api/offers/check', { method: 'POST', body: JSON.stringify({ items: cart.get(), shippingMethod: shipId, code: codes.code, giftCode: codes.gift, email: $('#email').value.trim() }) });
      } catch (e) { $('#dMsg').textContent = e.message; return; }
      $('#redRows').innerHTML = priced.reductions.map(r => `<div class="sumrow save"><span>${esc(r.label)}</span><span>− ${eur(r.amount)}</span></div>`).join('');
      $('#shipCost').textContent = $('#shipCost2').textContent = priced.shipping ? eur(priced.shipping) : 'kostenlos';
      $('#giftRow').innerHTML = priced.gift ? `<div class="sumrow save"><span>Gutscheinkarte</span><span>− ${eur(priced.gift)}</span></div>` : '';
      $('#grand').textContent = eur(priced.total);
      const dm = $('#dMsg'), gm = $('#gMsg');
      if (codes.code) { dm.className = 'small code-msg ' + (priced.codeError ? 'bad' : 'ok'); dm.textContent = priced.codeError || `✓ ${priced.discount.label} – Code ${priced.discount.code}`; if (priced.codeError && !showMsg) { codes.code = ''; sessionStorage.removeItem('ayvo.code'); } }
      else if (showMsg === 'code') { dm.textContent = ''; }
      if (codes.gift) { gm.className = 'small code-msg ' + (priced.giftError ? 'bad' : 'ok'); gm.textContent = priced.giftError || `✓ Guthaben ${eur(priced.giftCard.balance)} – davon werden ${eur(priced.gift)} genutzt`; if (priced.giftError && !showMsg) { codes.gift = ''; sessionStorage.removeItem('ayvo.gift'); } }
      return priced;
    }
    const applyCode = async kind => {
      const inp = kind === 'code' ? $('#dCode') : $('#gCode');
      codes[kind] = inp.value.trim().toUpperCase(); inp.value = codes[kind];
      const r = await reprice(kind);
      const err = kind === 'code' ? r?.codeError : r?.giftError;
      if (err) { codes[kind] = ''; await reprice(); (kind === 'code' ? $('#dMsg') : $('#gMsg')).textContent = err; (kind === 'code' ? $('#dMsg') : $('#gMsg')).className = 'small code-msg bad'; }
      else if (codes[kind]) sessionStorage.setItem(kind === 'code' ? 'ayvo.code' : 'ayvo.gift', codes[kind]); else sessionStorage.removeItem(kind === 'code' ? 'ayvo.code' : 'ayvo.gift');
    };
    $('#dApply').addEventListener('click', () => applyCode('code'));
    $('#gApply').addEventListener('click', () => applyCode('gift'));
    $('#dCode').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); applyCode('code'); } });
    $('#gCode').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); applyCode('gift'); } });
    $('#email').addEventListener('change', () => { if (codes.code) reprice(true); });
    await reprice(); payTexts();
    const fillAddr = (sel, pre) => { const a = acc?.addresses?.[+sel.value]; if (!a) return; if (pre === '') { $('#company').value = a.company || ''; $('#street').value = a.street; $('#zip').value = a.zip; $('#city').value = a.city; } else { $('#sStreet').value = a.street; $('#sZip').value = a.zip; $('#sCity').value = a.city; } };
    $('#addrPick')?.addEventListener('change', e => fillAddr(e.target, ''));
    $('#addrPick2')?.addEventListener('change', e => fillAddr(e.target, 's'));
    $$('input[name=pay]').forEach(r => r.addEventListener('change', () => { payId = r.value; payTexts(); }));
    $('#diffShip').addEventListener('change', e => { $('#shipForm').hidden = !e.target.checked; });
    $('#co').addEventListener('input', () => sessionStorage.setItem('ayvo.checkout', JSON.stringify(Object.fromEntries(['firstName', 'lastName', 'email', 'phone', 'company', 'street', 'zip', 'city'].map(k => [k, $('#' + k).value])))));
    // Ein fester Schlüssel pro Warenkorb verhindert doppelte Bestellungen beim Doppelklick
    const idem = sessionStorage.getItem('ayvo.idem') || (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2));
    sessionStorage.setItem('ayvo.idem', idem);
    let sending = false;
    $('#co').addEventListener('submit', async e => {
      e.preventDefault(); if (sending) return;
      $$('.field-err').forEach(x => { x.textContent = ''; }); $$('.in.err').forEach(x => x.classList.remove('err'));
      const req = ['firstName', 'lastName', 'email', 'street', 'zip', 'city'].concat($('#diffShip').checked ? ['sStreet', 'sZip', 'sCity'] : []);
      const bad = [];
      req.forEach(id => { if (!$('#' + id).value.trim()) bad.push([id, 'Bitte ausfüllen.']); });
      if ($('#email').value && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test($('#email').value.trim())) bad.push(['email', 'Bitte eine gültige E-Mail-Adresse eingeben.']);
      if (!$('#terms').checked) bad.push(['terms', 'Bitte bestätige den Hinweis.']);
      if (bad.length) {
        bad.forEach(([id, msg]) => { $(`[data-for="${id}"]`).textContent = msg; $('#' + id).classList?.add('err'); $('#' + id).setAttribute('aria-invalid', 'true'); });
        $('#' + bad[0][0]).focus(); return;
      }
      sending = true; const btn = $('#submit'); btn.disabled = true; btn.innerHTML = '<span class="spin"></span> Wird gesendet …';
      try {
        await reprice(true);
        const customer = { firstName: $('#firstName').value, lastName: $('#lastName').value, email: $('#email').value.trim(), phone: $('#phone').value };
        const billing = { company: $('#company').value, street: $('#street').value, zip: $('#zip').value, city: $('#city').value, country: $('#country').value };
        const shippingAddress = $('#diffShip').checked ? { street: $('#sStreet').value, zip: $('#sZip').value, city: $('#sCity').value, country: $('#country').value } : null;
        const items = cart.get();
        const r = await api('/api/orders', { method: 'POST', body: JSON.stringify({
          idempotencyKey: idem, acceptTerms: true, shippingMethod: shipId, paymentMethod: payId, expectedTotal: priced ? priced.total : undefined, note: $('#note').value, gift: $('#giftWrap')?.checked ? { wrap: true, message: $('#giftMsg').value } : null,
          discountCode: codes.code || undefined, giftCode: codes.gift || undefined,
          customer, billing, shippingSame: !$('#diffShip').checked, shippingAddress, items,
        }) });
        if (!r.duplicate && r.mail !== 'gesendet') await sendConfirmation(r, { firstName: customer.firstName, email: customer.email }, billing, shippingAddress);
        cart.set([]); ['ayvo.idem', 'ayvo.checkout', 'ayvo.code', 'ayvo.gift'].forEach(k => sessionStorage.removeItem(k));
        const doneUrl = `/bestellung/${encodeURIComponent(r.number)}?t=${encodeURIComponent(r.viewToken)}`;
        // Mollie: direkt zur Bezahlseite
        if (r.checkoutUrl) { btn.innerHTML = '<span class="spin"></span> Weiter zu Mollie …'; location.href = r.checkoutUrl; return; }
        if (r.mollieClient) {
          btn.innerHTML = '<span class="spin"></span> Weiter zu Mollie …';
          const url = await window.AyvoMollie.start({ number: r.number, t: r.viewToken, items, shippingMethod: shipId, discountCode: codes.code, giftCode: codes.gift, email: customer.email, total: priced?.total });
          if (url) { location.href = url; return; }
        }
        go(doneUrl + (r.payError ? '&payfail=1' : ''), { replace: true });
      } catch (err) {
        $('#coErr').textContent = err.message + (err.status === 409 ? ' ' : '');
        if (err.status === 409) $('#coErr').insertAdjacentHTML('beforeend', ' <a href="/warenkorb" data-link>Zum Warenkorb</a>');
        btn.disabled = false; payTexts(); sending = false;
      }
    });
    window.AyvoExtras?.checkout?.({ q, reprice });
  }

  /* Version 6: Mollie über die Netlify-Funktion (nur Netlify-Version; Schlüssel liegt NUR bei Netlify) */
  window.AyvoMollie = {
    fn: '/.netlify/functions/mollie',
    async start(o) {
      // Für "erneut bezahlen" merken wir uns, was bestellt wurde (nur in diesem Browser)
      try { if (o.items) localStorage.setItem('ayvo.mo.' + o.number, JSON.stringify(o)); else o = { ...JSON.parse(localStorage.getItem('ayvo.mo.' + o.number) || '{}'), t: o.t, number: o.number }; } catch { }
      try {
        if (!o.items) throw new Error('Bestelldaten fehlen in diesem Browser.');
        const res = await fetch(this.fn, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ order: o, redirectUrl: `${location.origin}/bestellung/${encodeURIComponent(o.number)}?t=${encodeURIComponent(o.t)}&mollie=1` }) });
        const j = await res.json().catch(() => ({}));
        if (!res.ok || !j.checkoutUrl) throw new Error(j.error || 'Mollie nicht erreichbar');
        await api(`/api/orders/${encodeURIComponent(o.number)}/mollie`, { method: 'POST', body: JSON.stringify({ t: o.t, id: j.id }) });
        try { localStorage.setItem('ayvo.mollie.' + o.number, j.id); } catch { }
        return j.checkoutUrl;
      } catch (e) { try { sessionStorage.setItem('ayvo.payfail.' + o.number, e.message); } catch { } return null; }
    },
    async status(number, t) {
      let id = null; try { id = localStorage.getItem('ayvo.mollie.' + number); } catch { }
      if (!id) return null;
      try {
        const res = await fetch(`${this.fn}?id=${encodeURIComponent(id)}`); const j = await res.json();
        if (!res.ok || j.order !== number) return null;
        await api(`/api/orders/${encodeURIComponent(number)}/mollie`, { method: 'POST', body: JSON.stringify({ t, status: j.status }) });
        return j.status;
      } catch { return null; }
    },
  };

  /* ---------- E-Mail über EmailJS (läuft im Browser, kein Server nötig) ---------- */
  async function emailjsSend(ej, params) {
    const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 10000);
    try {
      const res = await fetch('https://api.emailjs.com/api/v1.0/email/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctl.signal,
        body: JSON.stringify({ service_id: ej.serviceId, template_id: ej.templateId, user_id: ej.publicKey, template_params: params }) });
      if (!res.ok) throw new Error((await res.text().catch(() => '')) || 'EmailJS ' + res.status);
    } finally { clearTimeout(tm); }
  }
  window.AyvoMail = { send: emailjsSend, params: o => orderMailParams(o) };
  /* Werte für die EmailJS-Vorlage ({{order_number}}, {{items}}, {{delivery}} …) */
  function orderMailParams(o) {
    const P = window.AyvoPricing; const isOrder = o.type === 'bestellung';
    const when = o.delivery && P.formatDelivery ? P.formatDelivery(o.delivery) : '';
    const a = o.shippingAddress || o.billing || {};
    // Version 6: Rabatte und Gutschein erscheinen als eigene Zeilen
    const red = [...(o.reductions || []).map(r => [r.label, -r.amount]), ...(o.giftUsed ? [['Gutscheinkarte', -o.giftUsed.amount]] : [])];
    const items = (o.items || []).map(i => `${i.qty} × ${i.name}${(i.options || []).length ? ' (' + i.options.map(x => x.label).join(', ') + ')' : ''}: ${eur(i.total)}`).concat(red.map(([l, a]) => `${l}: − ${eur(-a)}`));
    const h = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const S = state.settings || {}; const contact = S.contact && !/^\[/.test(S.contact.email || '') ? S.contact.email : '';
    return {
      to_email: o.customer.email, to_name: o.customer.firstName,
      order_number: o.number, order_type: isOrder ? 'Bestellung' : 'Anfrage',
      intro: (S.mailTexts || {})[o.paymentMethod === 'mollie' ? 'mollie' : isOrder ? 'bestellung' : 'anfrage'] || (isOrder ? 'vielen Dank für deine Bestellung! Wir haben sie erhalten und bearbeiten sie jetzt.' : 'vielen Dank für deine Anfrage! Sie ist bei uns angekommen. Es wurde nichts bezahlt – wir melden uns mit allen Details.'),
      items: items.join('\n'),
      items_html: (o.items || []).map(i => `<tr><td class="u-716b3d">${h(i.qty + ' × ' + i.name)}${(i.options || []).length ? `<br><span class="u-7ca32e">${h(i.options.map(x => x.label).join(' · '))}</span>` : ''}</td><td class="u-aff63f">${h(eur(i.total))}</td></tr>`).join('') + red.map(([l, a]) => `<tr><td class="u-4cb115">${h(l)}</td><td class="u-9bea7f">− ${h(eur(-a))}</td></tr>`).join(''),
      shipping: o.shipping ? eur(o.shipping) : 'kostenlos', total: eur(o.total),
      delivery: when || 'wird noch bekannt gegeben',
      address: [a.company, a.street, `${a.zip || ''} ${a.city || ''}`.trim(), a.country].filter(Boolean).join(', '),
      gift: o.gift ? 'Als Geschenk verpackt' + (o.gift.message ? ' – Grußkarte: „' + o.gift.message + '“' : '') : '',
      bank_info: isOrder && o.bank ? `Bitte überweise ${eur(o.total)} an ${o.bank.accountHolder}, IBAN ${o.bank.iban}${o.bank.bic ? ', BIC ' + o.bank.bic : ''}. Verwendungszweck: ${o.number}` : '',
      reply_to: contact, shop_name: 'Ayvo',
    };
  }

  /* Netlify-Version: Bestätigung über /.netlify/functions/bestellbestaetigung (Schlüssel liegt nur bei Netlify) */
  async function sendConfirmation(r, customer, billing, shippingAddress) {
    let ms = 'aus';
    const F = window.AYVO_EMAILJS || {};
    const ej = (state.settings && state.settings.emailjs) || (F.serviceId && F.templateId && F.publicKey ? F : null);
    // 1) Standard: EmailJS direkt aus der Website (im Admin eingetragen)
    if (ej) {
      try {
        const o = await api(`/api/orders/${encodeURIComponent(r.number)}?t=${encodeURIComponent(r.viewToken)}`);
        await emailjsSend(ej, orderMailParams({ ...o, customer, billing, shippingAddress }));
        ms = 'gesendet';
      } catch { ms = 'fehler'; }
      try { sessionStorage.setItem('ayvo.mail.' + r.number, ms); } catch { }
      try { await api(`/api/orders/${encodeURIComponent(r.number)}/mail`, { method: 'POST', body: JSON.stringify({ t: r.viewToken, state: ms }) }); } catch { }
      return;
    }
    // 2) Profi-Option: Netlify-Funktion mit Resend
    if (!window.AYVO_DEMO || !/^https?:$/.test(location.protocol)) return;
    try {
      const o = await api(`/api/orders/${encodeURIComponent(r.number)}?t=${encodeURIComponent(r.viewToken)}`);
      const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 9000);
      const res = await fetch('/.netlify/functions/bestellbestaetigung', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctl.signal,
        body: JSON.stringify({ order: { number: o.number, type: o.type, items: o.items, shipping: o.shipping, total: o.total, delivery: o.delivery, gift: o.gift, bank: o.bank, customer, billing, shippingAddress } }) });
      clearTimeout(tm);
      const ct = res.headers.get('content-type') || '';
      if (ct.includes('json')) { const j = await res.json(); ms = j.mail || (res.ok ? 'aus' : 'fehler'); }
    } catch { ms = 'aus'; }
    try { sessionStorage.setItem('ayvo.mail.' + r.number, ms); } catch { }
  }

  async function pageDone(number) {
    title('Deine Bestellung');
    const sp = new URLSearchParams(location.search);
    const t = sp.get('t') || '';
    const get = () => api(`/api/orders/${encodeURIComponent(number)}?t=${encodeURIComponent(t)}`);
    let o;
    try { o = await get(); }
    catch { app.innerHTML = '<div class="wrap empty"><h1>Bestellung nicht gefunden.</h1><p><a href="/bestellstatus" data-link>Bestellung mit Nummer und E-Mail suchen</a></p></div>'; return; }
    // Version 6: Rückkehr von Mollie – Status abfragen (Netlify: über die Funktion)
    if (o.paymentMethod === 'mollie' && o.paymentStatus !== 'bezahlt' && window.AYVO_DEMO) { const st = await window.AyvoMollie.status(number, t); if (st) o = await get(); }
    const isMollie = o.paymentMethod === 'mollie';
    const mollieCfg = (state.settings.paymentMethods || []).find(m => m.id === 'mollie')?.mollie || {};
    const paid = o.paymentStatus === 'bezahlt';
    const STEPS = [['neu', 'Eingegangen'], ['bestaetigt', 'Bestätigt'], ['in_bearbeitung', 'In Bearbeitung'], ['versandbereit', 'Versandbereit'], ['versendet', 'Unterwegs'], ['abgeschlossen', 'Zugestellt']];
    const idx = Math.max(0, STEPS.findIndex(s => s[0] === o.status));
    const TRACK = { DHL: 'https://www.dhl.de/de/privatkunden/pakete-empfangen/verfolgen.html?piececode=', DPD: 'https://tracking.dpd.de/status/de_DE/parcel/', Hermes: 'https://www.myhermes.de/empfangen/sendungsverfolgung/sendungsinformation/#', GLS: 'https://gls-group.com/DE/de/paketverfolgung?match=', UPS: 'https://www.ups.com/track?tracknum=', 'Deutsche Post': 'https://www.deutschepost.de/de/s/sendungsverfolgung.html?piececode=' };
    const trackUrl = o.tracking && o.tracking.number && TRACK[o.tracking.carrier] ? TRACK[o.tracking.carrier] + encodeURIComponent(o.tracking.number) : '';
    const mailSent = (() => { let m = o.mail || 'aus'; try { m = sessionStorage.getItem('ayvo.mail.' + o.number) || m; } catch { } return m; })();
    const when = o.delivery && window.AyvoPricing.formatDelivery ? window.AyvoPricing.formatDelivery(o.delivery) : '';
    const shipped = ['versendet', 'abgeschlossen'].includes(o.status);
    const payFail = sp.get('payfail') || (() => { try { return sessionStorage.getItem('ayvo.payfail.' + o.number); } catch { return null; } })();
    const head = o.status === 'storniert' ? `Bestellung ${esc(o.number)} wurde storniert.`
      : isMollie && !paid ? `Deine Bestellung <b>${esc(o.number)}</b> ist angelegt – die Zahlung ist noch offen.`
      : o.type === 'anfrage' ? `Deine Anfrage <b>${esc(o.number)}</b> ist eingegangen. Wir melden uns per E-Mail bei dir.`
      : `Deine Bestellung <b>${esc(o.number)}</b> ist eingegangen${paid ? ' und bezahlt' : ''}.`;
    app.innerHTML = `<div class="wrap done">
      <div class="check-icon${isMollie && !paid ? ' wait' : ''}"><svg viewBox="0 0 24 24">${isMollie && !paid ? '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>' : '<path d="M5 12.5l4.5 4.5L19 7"/>'}</svg></div>
      <h1 class="u-caedd3 display">${isMollie && !paid ? 'Fast geschafft' : 'Danke'}, ${esc(o.firstName)}!</h1>
      <p class="u-85aa95 lead">${head}</p>
      ${o.demo ? `<p class="u-ec5582 warnbox">${mailSent === 'gesendet' ? 'Diese Bestellung wurde per E-Mail bestätigt.' : 'Hinweis: Diese Bestellung ist nur in deinem Browser gespeichert. Bitte mach einen Screenshot dieser Seite.'}</p>` : ''}
      ${o.status !== 'storniert' && o.type !== 'anfrage' ? `<ol class="o-steps" aria-label="Bestellstatus">${STEPS.map(([k, l], i) => `<li class="${i < idx ? 'done' : i === idx ? 'now' : ''}"${i === idx ? ' aria-current="step"' : ''}><i></i><span>${l}</span></li>`).join('')}</ol>` : ''}
      ${o.tracking && o.tracking.number ? `<div class="di track"><span class="di-k">Sendungsverfolgung</span><b class="di-v">${esc(o.tracking.carrier)} · ${esc(o.tracking.number)}</b>${trackUrl ? `<a class="btn ghost sm" href="${esc(trackUrl)}" target="_blank" rel="noopener">Paket verfolgen ↗</a>` : ''}</div>` : ''}
      ${isMollie && !paid && o.status !== 'storniert' ? `<div class="paybox">
        <h2>Jetzt bezahlen: ${eur(o.total)}</h2>
        ${o.mollie && ['canceled', 'expired', 'failed'].includes(o.mollie.status) ? `<p class="warnbox">Die Zahlung wurde ${({ canceled: 'abgebrochen', expired: 'nicht rechtzeitig abgeschlossen', failed: 'abgelehnt' })[o.mollie.status]}. Du kannst es einfach noch einmal versuchen.</p>` : ''}
        ${payFail ? '<p class="warnbox">Die Bezahlseite konnte gerade nicht geöffnet werden. Bitte noch einmal versuchen.</p>' : ''}
        ${mollieCfg.mode === 'link'
          ? `<p>Klick auf den Knopf. Auf der Mollie-Seite gibst du bitte <b>genau ${eur(o.total)}</b> ein und – falls gefragt – als Beschreibung <b>${esc(o.number)}</b>.</p><a class="btn primary" href="${esc(mollieCfg.link)}" target="_blank" rel="noopener">Mit Mollie bezahlen ↗</a><p class="u-5371db small muted">Wir ordnen deine Zahlung von Hand zu und bestätigen sie per E-Mail.</p>`
          : `<p>Du bezahlst sicher auf der Seite von Mollie (${esc(mollieCfg.methods || 'PayPal, Karte, Klarna …')}).</p><button class="btn primary" id="payNow">Mit Mollie bezahlen</button>${o.mollie && o.mollie.status === 'open' ? '<p class="u-5371db small muted">Schon bezahlt? <button type="button" class="link-btn" id="payCheck">Status neu prüfen</button></p>' : ''}`}
        <p class="err-box" id="payErr" role="alert"></p></div>` : ''}
      ${o.paymentMethod === 'vorkasse' && o.bank && !paid ? `
      <div class="bankbox" aria-label="Bankdaten für die Überweisung">
        <h2>Überweisung (Vorkasse)</h2>
        <dl>
          <dt>Betrag</dt><dd><b>${eur(o.total)}</b></dd>
          <dt>Empfänger</dt><dd>${esc(o.bank.accountHolder)}</dd>
          <dt>IBAN</dt><dd><code>${esc(o.bank.iban)}</code> <button type="button" class="link-btn" data-copy="${esc(o.bank.iban.replace(/\s/g, ''))}">kopieren</button></dd>
          ${o.bank.bic ? `<dt>BIC</dt><dd><code>${esc(o.bank.bic)}</code></dd>` : ''}
          ${o.bank.bankName ? `<dt>Bank</dt><dd>${esc(o.bank.bankName)}</dd>` : ''}
          <dt>Verwendungszweck</dt><dd><code>${esc(o.number)}</code> <button type="button" class="link-btn" data-copy="${esc(o.number)}">kopieren</button></dd>
        </dl>
        <p class="small muted">Bitte innerhalb von ${esc(o.bank.days || 7)} Tagen überweisen. Zahlungsstatus: <b>offen</b> – wir bestätigen den Eingang per E-Mail.</p>
      </div>` : ''}
      ${o.type === 'anfrage' ? '<p class="u-974527 warnbox"><b>Es wurde nichts bezahlt.</b> Das ist eine unverbindliche Anfrage. Zahlungsstatus: keine Zahlung.</p>' : ''}
      ${(o.giftcards || []).length ? `<div class="gc-box"><h2>Deine Gutscheinkarten</h2>${o.giftcards.map(g => `<div class="gc-card"><span class="gc-v">${eur(g.value)}</span>${g.code ? `<code>${esc(g.code)}</code> <button type="button" class="link-btn" data-copy="${esc(g.code)}">kopieren</button>` : '<span class="small muted">Der Code erscheint hier, sobald deine Zahlung eingegangen ist.</span>'}</div>`).join('')}</div>` : ''}
      <div class="done-info">
        ${when && o.status !== 'storniert' && !shipped ? `<div class="di"><span class="di-k">Voraussichtliche Lieferung</span><b class="di-v">${esc(when)}</b><span class="small muted">Ungefährer Zeitraum in Werktagen. Wir melden uns, sobald dein Paket unterwegs ist.</span></div>` : ''}
        <div class="di"><span class="di-k">Bestätigung</span>${mailSent === 'gesendet'
          ? `<b class="di-v">Per E-Mail unterwegs</b><span class="small muted">An ${esc(o.email || 'deine E-Mail-Adresse')}. Schau auch im Spam-Ordner nach.</span>`
          : `<b class="di-v">Diese Seite ist deine Bestätigung</b><span class="small muted">${mailSent === 'fehler' ? 'Die E-Mail konnte gerade nicht verschickt werden. ' : ''}Speichere dir den Link oder <button type="button" class="link-btn" id="printDone">drucke sie aus</button>.</span>`}</div>
      </div>
      <div class="u-770d53 box">
        ${o.items.map(i => `<div class="sumrow"><span>${i.qty} × ${esc(i.name)}<br><span class="small muted">${i.options.map(x => esc(x.label)).join(' · ')}</span></span><span>${eur(i.total)}</span></div>`).join('')}
        ${(o.reductions || []).map(r => `<div class="sumrow save"><span>${esc(r.label)}</span><span>− ${eur(r.amount)}</span></div>`).join('')}
        <div class="sumrow"><span>Versand</span><span>${o.shipping ? eur(o.shipping) : 'kostenlos'}</span></div>
        ${o.giftUsed ? `<div class="sumrow save"><span>Gutscheinkarte</span><span>− ${eur(o.giftUsed.amount)}</span></div>` : ''}
        <div class="sumrow total"><span>Gesamt</span><span>${eur(o.total)}</span></div>
        <p class="small muted">Zahlung: ${esc(o.paymentLabel)} · ${({ keine_zahlung: 'keine Zahlung', offen: 'offen', bezahlt: 'bezahlt ✓', erstattet: 'erstattet' })[o.paymentStatus] || ''}</p>
      </div>
      <div id="afterSale"></div>
      <p class="u-47c857 u-9b54a3 row"><a class="btn ghost" href="/" data-link>Zur Startseite</a> <button type="button" class="btn ghost" id="copyLink">Link zu dieser Seite kopieren</button></p></div>`;
    $$('[data-copy]').forEach(b => b.addEventListener('click', async () => { try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'kopiert ✓'; } catch { b.textContent = 'bitte markieren'; } }));
    $('#printDone')?.addEventListener('click', () => print());
    $('#copyLink')?.addEventListener('click', async e => { try { await navigator.clipboard.writeText(location.href); e.target.textContent = 'Link kopiert ✓'; } catch { e.target.textContent = 'Bitte Adresse oben kopieren'; } });
    $('#payNow')?.addEventListener('click', async e => {
      const b = e.currentTarget; b.disabled = true; b.innerHTML = '<span class="spin"></span> Weiter zu Mollie …'; $('#payErr').textContent = '';
      try {
        const r = await api(`/api/orders/${encodeURIComponent(number)}/pay`, { method: 'POST', body: JSON.stringify({ t }) });
        let url = r.checkoutUrl;
        if (r.client) url = await window.AyvoMollie.start({ number, t });
        if (url) { location.href = url; return; }
        throw new Error('Die Bezahlseite konnte nicht geöffnet werden. Ist Mollie im Team-Panel eingerichtet?');
      } catch (err) { $('#payErr').textContent = err.message; b.disabled = false; b.textContent = 'Mit Mollie bezahlen'; }
    });
    $('#payCheck')?.addEventListener('click', () => route());
    // Auf Mollie warten: kurz nach der Rückkehr kann die Zahlung noch "offen" sein
    if (isMollie && !paid && sp.get('mollie') && !sessionStorage.getItem('ayvo.mpoll.' + number)) { sessionStorage.setItem('ayvo.mpoll.' + number, '1'); setTimeout(() => { if (location.pathname.endsWith(number)) route(); }, 2500); }
    window.AyvoExtras?.orderPage?.(o, { number, t, shipped });
  }

  /* =====================================================================
     INFO-SEITEN
     ===================================================================== */
  function pageAbout() {
    title('Über AYVO');
    const main = mainProduct();
    app.innerHTML = `<div class="wrap page-head"><p class="eyebrow">Über AYVO</p><h1 class="u-72baed display">Smart Home, <span>klar im Blick.</span></h1></div>
      <div class="u-5c424b wrap split">
        <div class="u-57ce1f prose"><p class="lead">AYVO ist ein Smart-Home-System mit einem zentralen Bildschirm. Unser Ziel: ein Zuhause, das sich ruhig und verständlich bedienen lässt.</p>
          <h2>Was uns wichtig ist</h2><p>Klarheit statt Menü-Dschungel. Ein Gerät, das gut aussieht und in jeden Raum passt. Und ehrliche Informationen: Wir zeigen nur, was bestätigt ist.</p>
          <h2>Community</h2><p>Ideen und Wünsche kommen direkt aus unserer Community. So entsteht AYVO gemeinsam.</p>
          <p class="u-b89a77"><a class="btn primary" href="/store" data-link>Zum Store</a></p></div>
        <div class="media">${main ? productImg(main, { w: 1200, h: 900 }).html : ''}${CONCEPT}</div>
      </div>`;
  }
  function pageHelp() {
    title('Hilfe & FAQ');
    app.innerHTML = `<div class="wrap page-head"><h1 class="u-72baed display">Hilfe <span>&amp; FAQ</span></h1></div>
      <div class="wrap"><div class="u-12a8d0 faq">${faqItems().concat([['Kann ich meine Anfrage ändern?', 'Ja. Schreib uns über das Kontaktformular und nenne deine Anfragenummer.'], ['Wie funktioniert der Versand?', 'Siehe Versandinformationen. Angaben werden vor dem Verkaufsstart ergänzt.']]).map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</div>
      <p class="u-5c424b">Nicht gefunden, was du suchst? <a href="/kontakt" data-link>Schreib uns</a>.</p></div>`;
  }
  function pageContact() {
    title('Kontakt');
    const c = state.settings.contact;
    const isPh = s => /^\[Platzhalter/.test(s || '');
    const show = s => isPh(s) ? `<span class="placeholder">${esc(s)}</span>` : esc(s);
    app.innerHTML = `<div class="wrap page-head"><h1 class="u-72baed display">Kontakt</h1></div>
      <div class="u-f6006a wrap split">
        <div class="u-57ce1f prose"><h2>So erreichst du uns</h2><p><b>E-Mail:</b> ${show(c.email)}</p><p><b>Telefon:</b> ${show(c.phone)}</p><p><b>Adresse:</b> ${show(c.address)}</p></div>
        <form id="contact" class="u-1e8900 box" novalidate>
          <h2>Nachricht schreiben</h2>
          <div class="u-d7614d form">
            <div><label for="cName">Name</label><input class="in" id="cName" required autocomplete="name"></div>
            <div><label for="cEmail">E-Mail</label><input class="in" id="cEmail" type="email" required autocomplete="email"></div>
            <div><label for="cMsg">Nachricht</label><textarea class="in" id="cMsg" required maxlength="3000"></textarea></div>
            <input type="text" name="website" id="cWeb" tabindex="-1" autocomplete="off" class="u-a36be4" aria-hidden="true">
          </div>
          <div class="err-box" id="cErr" role="alert"></div>
          <button class="u-578e3b btn primary" id="cSend">Senden</button>
        </form>
      </div>`;
    $('#contact').addEventListener('submit', async e => {
      e.preventDefault(); const btn = $('#cSend'); btn.disabled = true;
      try {
        const r = await api('/api/contact', { method: 'POST', body: JSON.stringify({ name: $('#cName').value, email: $('#cEmail').value, message: $('#cMsg').value, website: $('#cWeb').value }) });
        const ce = (state.settings.contact || {}).email || '', ceOk = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(ce);
        $('#contact').innerHTML = r.demo ? `<h2>Fast geschafft</h2><p class="muted">In dieser Website-Version wird das Formular nicht automatisch verschickt.${ceOk ? ` Bitte schreib uns direkt: <a href="mailto:${esc(ce)}?subject=${encodeURIComponent('Anfrage über den AYVO Shop')}&body=${encodeURIComponent($('#cMsg').value)}">${esc(ce)}</a>` : ' Bitte nutze unseren Discord oder schreib uns per E-Mail.'}</p>`
          : '<h2>Danke!</h2><p class="muted">Deine Nachricht ist angekommen. Wir melden uns.</p>';
      } catch (err) { $('#cErr').textContent = err.message; btn.disabled = false; }
    });
  }
  const LEGAL = { impressum: 'Impressum', datenschutz: 'Datenschutzerklärung', widerruf: 'Widerrufsbelehrung', versand: 'Versandinformationen', zahlung: 'Zahlungsinformationen', agb: 'Allgemeine Geschäftsbedingungen' };
  function pageLegal(key) {
    if (!LEGAL[key]) { app.innerHTML = '<div class="wrap empty"><h1>Seite nicht gefunden.</h1></div>'; return; }
    title(LEGAL[key]);
    const txt = state.settings.legal[key] || '';
    const ship = key === 'versand' ? `<h2>Versandarten</h2>${state.settings.shippingMethods.map(m => `<p>${esc(m.label)}: ${m.price ? eur(m.price) : 'kostenlos'}${m.freeFrom != null ? `, kostenlos ab ${eur(m.freeFrom)}` : ''}</p>`).join('')}` : '';
    app.innerHTML = `<div class="wrap page-head"><nav class="crumbs"><a href="/" data-link>AYVO</a><span>›</span><span>Rechtliches</span></nav><h1 class="u-bf15a6 display">${LEGAL[key]}</h1></div>
      <div class="wrap prose">${/^\[Platzhalter/.test(txt) ? `<p class="placeholder">${esc(txt)}</p>` : `<p>${esc(txt)}</p>`}${ship}</div>`;
  }

  /* ---------------- Start ---------------- */
  $('#year').textContent = new Date().getFullYear();
  updateBadge();
  window.addEventListener('storage', e => { if (e.key === CART_KEY) updateBadge(); });
  soundUi(); intro();
  document.addEventListener('change', e => { if (e.target.id === 'giftWrap') { const m = $('#giftMore'); if (m) m.hidden = !e.target.checked; } });
  /* Version 6: Schnittstelle für Zusatz-Funktionen (assets/extras.js) */
  window.AyvoStore = { api, state, esc, eur, $, $$, toast, go, cart, byId, bySlug, title, productImg, card, quoteCart, load, app, CONCEPT, reduceMotion, updateBadge, route,
    addRoute: (re, fn) => ROUTES.push([re, fn]), cleanup: f => cleanup.push(f), sendConfirmation, orderMailParams, faqItems, buyable, mainProduct };
  // Start erst, wenn alle Skripte geladen sind (Zusatz-Funktionen können noch Seiten anmelden)
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => route(), { once: true }); else setTimeout(route);
})();
