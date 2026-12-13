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
    const b = $('#banner'); if (settings.previewBanner) { b.textContent = settings.previewBanner; b.hidden = false; }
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
    if (p.visual === 'none' || !p.visual) return { html: `<img src="${BLANK}" alt="${esc(p.name)}">`, concept: false };
    return { html: visualImg(p.visual, lookFor(p, sel), w, h, `${p.name} – Konzept-Visualisierung`), concept: true };
  }
  const CONCEPT = '<span class="concept">Konzept-Visualisierung</span>';
  let pumping = false;
  function pump() {
    if (pumping || !has3D) return; pumping = true;
    const step = () => {
      const el = $$('img[data-v3d]').find(e => e.getBoundingClientRect().top < innerHeight * 2) || $('img[data-v3d]');
      if (!el) { pumping = false; return; }
      const key = el.dataset.v3d; const url = V.render(...JSON.parse(key));
      $$('img[data-v3d]').forEach(e => { if (e.dataset.v3d === key) { e.src = url; e.removeAttribute('data-v3d'); } });
      setTimeout(step, 10);
    };
    setTimeout(step, 30);
  }
  new MutationObserver(pump).observe(app, { childList: true, subtree: true });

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
  function updateBadge() { const n = cart.get().reduce((s, i) => s + i.qty, 0); const b = $('#badge'); b.textContent = n; b.hidden = !n; }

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
    $('#links').classList.remove('open'); $('#menuBtn').setAttribute('aria-expanded', 'false');
    const path = location.pathname;
    $$('#links a').forEach(a => a.toggleAttribute('aria-current', a.getAttribute('href') === path));
    try {
      await load();
      for (const [re, fn] of ROUTES) { const m = path.match(re); if (m) { await fn(m); break; } }
      motion(); onScroll();
    } catch (e) {
      app.innerHTML = `<div class="wrap empty"><h2>Der Shop ist gerade nicht erreichbar</h2><p>${location.protocol === 'file:' ? 'Bitte starte den Shop über den Server (Doppelklick auf <b>start.bat</b>) und öffne dann <b>http://localhost:3000</b>.' : esc(e.message)}</p></div>`;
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
  $('#menuBtn').addEventListener('click', () => { const o = $('#links').classList.toggle('open'); $('#menuBtn').setAttribute('aria-expanded', String(o)); });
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
    const sel = ['.section .eyebrow', '.section .title', '.section .lead', '.section .bullets li', '.tiles .tile', '.grid > *', '.feature-product > *', '.split .media',
      '.lifestyle', '.faq details', '.cta-end > *', '.page-head > *', '.note-concept', '.prose > *'];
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
  let ticking = false;
  function onScroll() {
    if (ticking) return; ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      const y = scrollY, max = document.documentElement.scrollHeight - innerHeight;
      bar.style.setProperty('--s', max > 0 ? (y / max).toFixed(4) : 0);
      if (reduceMotion) return;
      const hero = $('#heroStage');
      if (hero) { const r = hero.getBoundingClientRect(); const p = Math.min(1, Math.max(0, (innerHeight - r.top) / innerHeight - .35) / .5); hero.style.setProperty('--p', p.toFixed(3)); }
      const life = $('.lifestyle img');
      if (life) { const r = life.parentElement.getBoundingClientRect(); const c = (r.top + r.height / 2 - innerHeight / 2) / innerHeight; life.style.setProperty('--py', (c * -60).toFixed(1)); }
    });
  }
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onScroll);

  /* =====================================================================
     STARTSEITE
     ===================================================================== */
  function pageHome() {
    title('');
    const main = mainProduct();
    const acc = state.products.filter(p => p !== main);
    const look = main ? lookFor(main) : { body: '#ecebe6' };
    const H = state.settings.home || {};
    const hx = k => H[k] || {};
    // Eigenes Bild aus dem Team-Panel oder – falls keins – das 3D-Konzeptbild
    const slotImg = (k, kind, lk, w, h, alt) => hx(k).image
      ? `<img class="cover" src="${esc(hx(k).image)}" alt="${esc(hx(k).alt)}" style="object-position:${esc(hx(k).focus || 'center')}" loading="${k === 'hero' ? 'eager' : 'lazy'}">`
      : visualImg(kind, lk, w, h, alt) + CONCEPT;
    const t2 = (a, b) => `${esc(a)}${b ? `<br><span>${esc(b)}</span>` : ''}`;
    app.innerHTML = `
      <section class="hero">
        <div class="wrap hero-grid">
          <div>
            ${hx('hero').eyebrow ? `<p class="eyebrow">${esc(hx('hero').eyebrow)}</p>` : ''}
            <h1 class="display">${t2(hx('hero').title1 || 'AYVO', hx('hero').title2)}</h1>
          </div>
          <div class="hero-side">
            ${hx('hero').text ? `<p class="lead">${esc(hx('hero').text)}</p>` : ''}
            <div class="row">${main ? `<a class="btn primary" href="/produkt/${esc(main.slug)}" data-link>Jetzt konfigurieren</a>` : ''}<a class="btn ghost" href="#system" id="discover">Mehr erfahren</a></div>
          </div>
        </div>
        <div class="hero-stage" id="heroStage">${slotImg('hero', 'room:studio', { ...look, mount: 'stand' }, 2400, 1200, 'AYVO Smart-Home-Display auf dem Standfuß im Studiolicht – Konzept-Visualisierung')}</div>
      </section>

      <section class="section" id="system">
        <div class="wrap split">
          <div>
            ${hx('system').eyebrow ? `<p class="eyebrow">${esc(hx('system').eyebrow)}</p>` : ''}
            <h2 class="title">${t2(hx('system').title1, hx('system').title2)}</h2>
            ${hx('system').text ? `<p class="lead" style="margin-top:18px">${esc(hx('system').text)}</p>` : ''}
            <ul class="bullets"><li>An der Wand oder auf dem Standfuß</li><li>Ruhige, aufgeräumte Oberfläche</li><li>Klare Kacheln statt verschachtelter Menüs</li></ul>
          </div>
          <div class="media fill">${slotImg('system', 'room:studiowall', { ...look, mount: 'wall' }, 1600, 1200, 'AYVO Smart-Home-Display an einer hellen Wand – Konzept-Visualisierung')}</div>
        </div>
      </section>

      <section class="section soft">
        <div class="wrap areas">
          <div class="areas-head">
            <p class="eyebrow">Alles an einem Ort</p>
            <h2 class="title">Smart Home, <span>klar im Blick.</span></h2>
            <p class="note-concept">Konzept: Die Liste zeigt mögliche Bereiche. Welche Geräte und Integrationen unterstützt werden, wird noch bekannt gegeben.</p>
          </div>
          <ol class="area-list">
            ${[['Licht', 'Räume und Stimmungen mit einem Tipp schalten und dimmen.'],
              ['Raumklima', 'Temperatur pro Raum im Blick behalten.'],
              ['Beschattung', 'Rollos und Jalousien in Ruhe steuern.'],
              ['Sicherheit', 'Sehen, ob Fenster und Türen geschlossen sind.'],
              ['Szenen', 'Morgen, Abend, Kino oder Alles aus – mehrere Geräte auf einmal.']]
              .map(([t, d], k) => `<li><span class="num" aria-hidden="true">${String(k + 1).padStart(2, '0')}</span><h3>${t}</h3><p>${d}</p></li>`).join('')}
          </ol>
        </div>
      </section>

      ${main ? `<section class="section">
        <div class="wrap">
          <div class="feature-product">
            <div class="media">${productImg(main, { w: 1200, h: 900, sel: { ...P.defaultSelection(main) } }).html}${CONCEPT}</div>
            <div>
              <p class="eyebrow">${esc(main.category?.name || 'AYVO')}</p>
              <h2 class="title" style="font-size:40px">${esc(main.name)}</h2>
              <p class="lead" style="margin-top:10px">${esc(main.short)}</p>
              <p class="price-big">ab ${eur(main.price)}${main.comparePrice ? `<s>${eur(main.comparePrice)}</s>` : ''}</p>
              <p class="avail ${AVAIL[main.availability][1]}" style="margin-top:6px"><i></i>${AVAIL[main.availability][0]}</p>
              <div class="row" style="margin-top:24px"><a class="btn primary" href="/produkt/${esc(main.slug)}" data-link>Konfigurieren</a><a class="btn ghost" href="/produkt/${esc(main.slug)}" data-link>Details ansehen</a></div>
            </div>
          </div>
        </div>
      </section>` : ''}

      ${acc.length ? `<section class="section soft">
        <div class="wrap">
          <p class="eyebrow">Zubehör und Erweiterungen</p>
          <h2 class="title" style="margin-bottom:34px">Passend zu deinem Display.</h2>
          <div class="grid">${acc.map(card).join('')}</div>
        </div>
      </section>` : ''}

      <section class="section">
        <div class="wrap">
          <div class="lifestyle">${slotImg('lifestyle', 'room:kitchen', { ...look, mount: 'stand' }, 1800, 900, 'AYVO Smart-Home-Display auf dem Standfuß in einer Küche – Konzept-Visualisierung')}
            ${hx('lifestyle').title1 || hx('lifestyle').text ? `<div class="cap">${hx('lifestyle').eyebrow ? `<p class="eyebrow">${esc(hx('lifestyle').eyebrow)}</p>` : ''}<h2 style="font-size:28px;margin-top:6px">${esc(hx('lifestyle').title1)}</h2>${hx('lifestyle').text ? `<p class="muted" style="margin-top:6px">${esc(hx('lifestyle').text)}</p>` : ''}</div>` : ''}
          </div>
        </div>
      </section>

      <section class="section soft">
        <div class="wrap faq-wrap">
          <div><h2 class="title">Häufige Fragen</h2><p class="muted" style="margin-top:14px"><a class="text-link" href="/hilfe" data-link>Alle Fragen und Antworten</a></p></div>
          <div class="faq">${faqItems().map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</div>
        </div>
      </section>

      <section class="cta-end">
        <h2 class="title">Entdecke AYVO.</h2>
        <p class="lead">Konfiguriere dein Smart-Home-Display in wenigen Schritten.</p>
        <div class="row" style="justify-content:center;margin-top:26px">${main ? `<a class="btn primary" href="/produkt/${esc(main.slug)}" data-link>Jetzt konfigurieren</a>` : ''}<a class="btn ghost" href="/store" data-link>Alle Produkte</a></div>
      </section>`;
    $('#discover').addEventListener('click', e => { e.preventDefault(); $('#system').scrollIntoView({ behavior: 'smooth' }); });
  }

  function faqItems() {
    return [
      ['Was ist AYVO?', 'AYVO ist ein Smart-Home-System mit einem zentralen Bildschirm. Über das AYVO Smart-Home-Display behältst du dein Zuhause im Blick.'],
      ['Wie bringe ich das Display an?', 'Du kannst das Display mit der AYVO Wandhalterung an der Wand montieren oder auf den AYVO Standfuß stellen.'],
      ['Wann wird geliefert?', 'Der Liefertermin steht noch nicht fest. Bestellungen im Shop sind aktuell unverbindliche Anfragen.'],
      ['Muss ich online bezahlen?', 'Nein. Zurzeit ist keine Online-Zahlung eingerichtet. Du sendest eine unverbindliche Anfrage und wir melden uns bei dir.'],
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
        ${sw ? `<div class="swatches" aria-label="Ausführungen: ${esc(sw.options.map(o => o.label).join(', '))}">${sw.options.map(o => `<span style="background:${esc(o.hex)}" title="${esc(o.label)}"></span>`).join('')}</div>` : ''}
        <div class="meta"><span class="price">ab ${eur(p.price)}${p.comparePrice ? `<s>${eur(p.comparePrice)}</s>` : ''}</span><span class="avail ${ac}"><i></i>${al}</span></div>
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
        <h1 class="display" style="font-size:clamp(36px,5vw,60px)">${cat ? esc(cat.name) : 'Store.'} <span>${cat ? esc(cat.description) : 'Alles für dein AYVO System.'}</span></h1>
      </div>
      <div class="wrap">
        <div class="chips" role="group" aria-label="Kategorien">
          <a class="chip ${!cat ? 'on' : ''}" href="/store" data-link>Alle</a>
          ${state.categories.filter(c => c.count).map(c => `<a class="chip ${cat?.id === c.id ? 'on' : ''}" href="/store/${esc(c.slug)}" data-link>${esc(c.name)}</a>`).join('')}
        </div>
        <form class="filters" id="filters" role="search">
          <div class="f"><label for="fq">Suche</label><input class="in" id="fq" type="search" value="${esc(f.q)}" placeholder="Produkt suchen"></div>
          <div class="f"><label for="fmin">Preis ab</label><input class="in" id="fmin" type="number" min="0" step="1" inputmode="numeric" placeholder="${Math.floor(Math.min(...prices, 0))} €"></div>
          <div class="f"><label for="fmax">Preis bis</label><input class="in" id="fmax" type="number" min="0" step="1" inputmode="numeric" placeholder="${Math.ceil(Math.max(...prices, 0))} €"></div>
          <div class="f"><label for="favail">Verfügbarkeit</label><select class="in" id="favail"><option value="">Alle</option>${Object.entries(AVAIL).map(([k, [l]]) => `<option value="${k}">${l}</option>`).join('')}</select></div>
          <div class="f"><label for="ftype">Produkttyp</label><select class="in" id="ftype"><option value="">Alle</option><option value="zubehoer" ${f.type === 'zubehoer' ? 'selected' : ''}>Nur Zubehör</option>${Object.entries(TYPES).filter(([k]) => state.products.some(p => (p.visual || 'none') === k)).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></div>
        </form>
        <p class="muted small" id="count" aria-live="polite"></p>
        <div class="grid" id="grid" style="margin-top:14px"></div>
        <div style="height:90px"></div>
      </div>`;
    const render = () => {
      f.q = $('#fq').value.trim().toLowerCase(); f.min = $('#fmin').value; f.max = $('#fmax').value; f.avail = $('#favail').value; f.type = $('#ftype').value;
      const list = state.products.filter(p =>
        (!f.cat || p.category?.id === f.cat) &&
        (!f.q || [p.name, p.short, p.description, p.category?.name].join(' ').toLowerCase().includes(f.q)) &&
        (f.min === '' || p.price >= +f.min) && (f.max === '' || p.price <= +f.max) &&
        (!f.avail || p.availability === f.avail) &&
        (!f.type || (f.type === 'zubehoer' ? p.visual !== 'display' : (p.visual || 'none') === f.type)));
      $('#count').textContent = `${list.length} ${list.length === 1 ? 'Produkt' : 'Produkte'}`;
      $('#grid').innerHTML = list.length ? list.map(card).join('') : `<div class="empty" style="grid-column:1/-1"><h2>Keine Produkte gefunden</h2><p>Probiere einen anderen Suchbegriff oder setze die Filter zurück.</p><p style="margin-top:16px"><a class="btn ghost sm" href="/store" data-link>Filter zurücksetzen</a></p></div>`;
    };
    $('#filters').addEventListener('input', render);
    $('#filters').addEventListener('submit', e => e.preventDefault());
    render();
  }

  /* Suche im Kopf */
  const search = $('#search');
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
    if (!p) { title('Nicht gefunden'); app.innerHTML = `<div class="wrap empty"><h2>Dieses Produkt gibt es nicht (mehr).</h2><p><a href="/store" data-link>Zum Store</a></p></div>`; return; }
    title(p.seoTitle || p.name);
    let sel = P.defaultSelection(p);
    let qty = 1;
    const [al, ac] = AVAIL[p.availability] || ['', ''];
    const slides = [...(p.images || []).map((im, i) => ({ type: 'img', i, im })), ...(has3D && p.visual && p.visual !== 'none' ? [{ type: '3d' }] : [])];
    const related = (p.related || []).map(byId).filter(Boolean);
    app.innerHTML = `
      <div class="wrap page-head" style="padding-bottom:20px">
        <nav class="crumbs" aria-label="Brotkrumen"><a href="/" data-link>AYVO</a><span>›</span><a href="/store" data-link>Store</a>${p.category ? `<span>›</span><a href="/store/${esc(p.category.slug)}" data-link>${esc(p.category.name)}</a>` : ''}<span>›</span><span>${esc(p.name)}</span></nav>
      </div>
      <div class="wrap pd">
        <div class="gallery">
          <div class="stage" id="stage"></div>
          ${slides.length > 1 ? `<div class="thumbs" role="tablist" aria-label="Bilder">${slides.map((s, i) => `<button role="tab" data-slide="${i}" aria-label="${s.type === '3d' ? '3D-Ansicht' : 'Bild ' + (i + 1)}">${s.type === 'img' ? `<img src="${esc(s.im.url)}" alt="">` : '3D'}</button>`).join('')}</div>` : ''}
          ${has3D && slides.some(s => s.type === '3d') ? `<div class="thumbs" id="views" aria-label="Ansichten" style="margin-top:8px">${['Vorne', 'Seite', 'Front', 'Hinten'].map((v, i) => `<button class="chip" data-view="${i}" style="width:auto;padding:0 14px">${v}</button>`).join('')}</div>` : ''}
        </div>
        <div class="buy" id="konfigurator">
          <h1>${esc(p.name)}</h1>
          <p class="short">${esc(p.short)}</p>
          <div class="price-line"><b id="priceTop">${eur(p.price)}</b>${p.comparePrice ? `<s class="muted">${eur(p.comparePrice)}</s>` : ''}<span class="vat">inkl. ${esc(state.settings.vatRate)} % MwSt., zzgl. <a href="/rechtliches/versand" data-link>Versand</a></span></div>
          <p class="avail ${ac}" style="margin-top:8px"><i></i>${al}${p.lowStock ? ' – nur noch wenige da' : ''}</p>
          ${p.preview ? '<p class="devnote"><b>Vorschau</b> – dieses Produkt ist nicht veröffentlicht und nur für das Team sichtbar.</p>' : ''}
          ${p.devData ? '<p class="devnote">Beispieldaten: Preis und Angaben sind noch nicht final.</p>' : ''}
          <form id="cfg" novalidate></form>
          <div class="summary" aria-live="polite"><table id="sum"></table></div>
          <div class="add-row">
            <div class="qty" role="group" aria-label="Menge"><button type="button" id="qMinus" aria-label="Weniger">−</button><output id="qVal">1</output><button type="button" id="qPlus" aria-label="Mehr">+</button></div>
            <button class="btn primary" id="addBtn" ${buyable(p) ? '' : 'disabled'}>${buyable(p) ? 'In den Warenkorb' : al}</button>
          </div>
          <div class="err-box" id="cfgErr" role="alert"></div>
        </div>
      </div>
      <div class="wrap details">
        <div><h2>Beschreibung</h2><p>${esc(p.description) || '<span class="muted">Wird ergänzt.</span>'}</p>
          ${p.features?.length ? `<h2 style="margin-top:34px">Merkmale</h2><ul class="bullets" style="margin-top:0">${p.features.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</div>
        <div><h2>Technische Daten</h2>${p.specs?.length ? `<table class="specs">${p.specs.map(s => `<tr><td>${esc(s.label)}</td><td>${esc(s.value)}</td></tr>`).join('')}</table>` : '<p class="muted">Die technischen Daten werden ergänzt, sobald sie final sind.</p>'}
          ${p.inBox?.length ? `<h2 style="margin-top:34px">Lieferumfang</h2><ul class="bullets" style="margin-top:0">${p.inBox.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</div>
      </div>
      ${p.faq?.length ? `<div class="wrap"><h2 class="title" style="font-size:32px">Hinweise und Fragen</h2><div class="faq" style="margin:10px 0 0">${p.faq.map(f => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}</div></div>` : ''}
      ${related.length ? `<section class="section"><div class="wrap"><h2 class="title" style="font-size:32px;margin-bottom:28px">Passt dazu.</h2><div class="grid">${related.map(card).join('')}</div></div></section>` : '<div style="height:80px"></div>'}`;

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
      if (!viewer) viewer = V.viewer(stage);
      viewer.set(p.visual, lookFor(p, sel)); viewer.start();
      stage.insertAdjacentHTML('beforeend', `${CONCEPT}<span class="hint">Ziehen zum Drehen</span>`);
    }
    showSlide(0);
    $$('[data-slide]').forEach(b => b.addEventListener('click', () => showSlide(+b.dataset.slide)));
    $$('[data-view]').forEach(b => b.addEventListener('click', () => viewer?.view(+b.dataset.view)));
    cleanup.push(() => viewer?.stop());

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
            return `<label class="sw" title="${esc(o.label)}${w ? ' – ' + esc(w) : ''}"><input type="radio" name="${esc(g.id)}" value="${esc(o.id)}" ${sel[g.id] === o.id ? 'checked' : ''} ${w ? 'disabled' : ''} aria-label="${esc(o.label)}${+o.price ? ', ' + priceTxt(o) : ''}${w ? ', ' + esc(w) : ''}"><i style="background:${esc(o.hex)}"></i></label>`;
          }).join('')}</div><p class="sw-label">${esc(cur?.label || 'Bitte wählen')}${cur && +cur.price ? ' <span class="muted">' + priceTxt(cur) + '</span>' : ''}</p></fieldset>`;
        }
        return `<fieldset class="grp">${legend}<div class="opts">${(g.type === 'single' && !g.required ? [{ id: '', label: 'Keine Auswahl', description: '', price: 0, available: true, requires: [] }] : []).concat(g.options).map(o => {
          const w = o.id ? why(o) : '';
          const checked = g.type === 'multi' ? (sel[g.id] || []).includes(o.id) : (sel[g.id] || '') === o.id;
          return `<label class="opt">
            <input type="${g.type === 'multi' ? 'checkbox' : 'radio'}" name="${esc(g.id)}" value="${esc(o.id)}" ${checked ? 'checked' : ''} ${w ? 'disabled' : ''}>
            ${g.type === 'multi' ? '<span class="box" aria-hidden="true"></span>' : ''}
            <span style="flex:1"><b>${esc(o.label)}</b>${o.description ? `<small>${esc(o.description)}</small>` : ''}${w ? `<small class="why">${esc(w)}</small>` : ''}</span>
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
    if (location.hash === '#konfigurator') setTimeout(() => $('#konfigurator').scrollIntoView({ behavior: 'smooth' }), 60);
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
    app.innerHTML = `<div class="wrap page-head"><h1 class="display" style="font-size:clamp(34px,4.5vw,52px)">Warenkorb</h1></div><div class="wrap"><div class="skel" style="height:200px;border-radius:20px"></div></div>`;
    const draw = async () => {
      const q = await quoteCart();
      // Positionen, die es nicht mehr gibt, bleiben sichtbar mit Hinweis
      const items = cart.get();
      if (!items.length) {
        app.innerHTML = `<div class="wrap empty"><h2>Dein Warenkorb ist leer.</h2><p>Entdecke das AYVO Smart-Home-Display und passendes Zubehör.</p><p style="margin-top:20px"><a class="btn primary" href="/store" data-link>Zum Store</a></p></div>`;
        return;
      }
      const ship = state.settings.shippingMethods[0];
      const shipCost = P.shippingCost(ship, q.subtotal);
      app.innerHTML = `
        <div class="wrap page-head"><h1 class="display" style="font-size:clamp(34px,4.5vw,52px)">Warenkorb</h1>
          <p class="muted" style="margin-top:8px">Preise werden vom Server geprüft. Bestellungen sind aktuell unverbindliche Anfragen.</p></div>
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
                  <p class="small muted" style="margin-top:6px">Einzelpreis ${eur(l.unit)}</p></div>
                <div class="right"><b>${eur(l.total)}</b>
                  <div class="qty" role="group" aria-label="Menge ${esc(l.name)}"><button data-q="${esc(it.key)}" data-d="-1" aria-label="Weniger">−</button><output>${l.qty}</output><button data-q="${esc(it.key)}" data-d="1" aria-label="Mehr">+</button></div>
                  <button class="link-btn" data-remove="${esc(it.key)}">Entfernen</button></div>
              </div>`;
            }).join('')}
          </div>
          <aside class="box" aria-label="Zusammenfassung">
            <h2>Zusammenfassung</h2>
            <div class="sumrow"><span>Zwischensumme</span><span>${eur(q.subtotal)}</span></div>
            <div class="sumrow"><span>Versand (${esc(ship.label)})</span><span>${shipCost ? eur(shipCost) : 'kostenlos'}</span></div>
            ${ship.freeFrom && q.subtotal < ship.freeFrom ? `<p class="small muted">Versandkostenfrei ab ${eur(ship.freeFrom)}.</p>` : ''}
            <div class="sumrow total"><span>Gesamt</span><span>${eur(q.subtotal + shipCost)}</span></div>
            <p class="small muted">inkl. ${esc(state.settings.vatRate)} % MwSt. Versandart wählst du an der Kasse.</p>
            ${q.problems.length ? '<p class="warnbox">Bitte entferne zuerst die nicht verfügbaren Positionen.</p>' : ''}
            <a class="btn primary" style="width:100%;margin-top:16px" href="/kasse" data-link ${q.problems.length || !q.lines.length ? 'aria-disabled="true" tabindex="-1" style="width:100%;margin-top:16px;pointer-events:none;opacity:.45"' : ''}>Zur Kasse</a>
            <a class="btn ghost" style="width:100%;margin-top:10px" href="/store" data-link>Weiter einkaufen</a>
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
    const q = await quoteCart();
    if (!q.lines.length || q.problems.length) { go('/warenkorb', { replace: true }); return; }
    const S = state.settings;
    let shipId = S.shippingMethods[0].id;
    const PM = S.paymentMethods?.length ? S.paymentMethods : [{ id: 'anfrage', label: 'Unverbindliche Anfrage' }];
    let payId = PM[0].id;
    const isOrder = () => payId !== 'anfrage';
    const saved = JSON.parse(sessionStorage.getItem('ayvo.checkout') || '{}');
    const v = (k, d = '') => esc(saved[k] ?? d);
    app.innerHTML = `
      <div class="wrap page-head"><nav class="crumbs"><a href="/warenkorb" data-link>Warenkorb</a><span>›</span><span>Kasse</span></nav>
        <h1 class="display" style="font-size:clamp(34px,4.5vw,52px)">Kasse</h1>
        <p class="warnbox" style="max-width:760px" id="coHint"></p></div>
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
              <div class="full"><label for="company">Firma <small>optional</small></label><input class="in" id="company" autocomplete="organization" value="${v('company')}"></div>
              <div class="full"><label for="street">Straße und Hausnummer</label><input class="in" id="street" autocomplete="street-address" required value="${v('street')}"><p class="field-err" data-for="street"></p></div>
              <div><label for="zip">PLZ</label><input class="in" id="zip" autocomplete="postal-code" inputmode="numeric" required value="${v('zip')}"><p class="field-err" data-for="zip"></p></div>
              <div><label for="city">Ort</label><input class="in" id="city" autocomplete="address-level2" required value="${v('city')}"><p class="field-err" data-for="city"></p></div>
              <div class="full"><label for="country">Land</label><select class="in" id="country" autocomplete="country-name"><option>Deutschland</option><option>Österreich</option><option>Schweiz</option></select></div>
            </div>
            <label class="check"><input type="checkbox" id="diffShip"> Lieferung an eine andere Adresse</label>
            <div class="form" id="shipForm" hidden>
              <div class="full"><label for="sStreet">Straße und Hausnummer</label><input class="in" id="sStreet"><p class="field-err" data-for="sStreet"></p></div>
              <div><label for="sZip">PLZ</label><input class="in" id="sZip"><p class="field-err" data-for="sZip"></p></div>
              <div><label for="sCity">Ort</label><input class="in" id="sCity"><p class="field-err" data-for="sCity"></p></div>
            </div></fieldset>
          <fieldset><legend><span class="step">3</span>Versandart</legend>
            ${S.shippingMethods.map((m, i) => `<label class="radio-card"><span><input type="radio" name="ship" value="${esc(m.id)}" ${i ? '' : 'checked'}>${esc(m.label)}${m.freeFrom != null ? ` <span class="muted small">(kostenlos ab ${eur(m.freeFrom)})</span>` : ''}</span><b>${P.shippingCost(m, q.subtotal) ? eur(P.shippingCost(m, q.subtotal)) : 'kostenlos'}</b></label>`).join('')}
          </fieldset>
          <fieldset><legend><span class="step">4</span>Zahlung</legend>
            ${PM.map((m, i) => `<label class="radio-card"><span><input type="radio" name="pay" value="${esc(m.id)}" ${i ? '' : 'checked'}>${esc(m.label)}</span><span class="small muted">${m.id === 'vorkasse' ? 'Bankdaten nach der Bestellung' : m.id === 'anfrage' ? 'keine Zahlung' : ''}</span></label>`).join('')}
            <p class="info" id="payInfo"></p>
          </fieldset>
          <fieldset><legend><span class="step">5</span>Prüfen und absenden</legend>
            <label for="note" class="fl" style="margin-top:12px">Anmerkung <small class="muted">optional</small></label><textarea class="in" id="note" maxlength="1000"></textarea>
            <label class="check"><input type="checkbox" id="terms"> <span id="termsText"></span></label>
            <p class="field-err" data-for="terms"></p>
            <div class="err-box" id="coErr" role="alert"></div>
            <button class="btn primary" id="submit" style="width:100%;margin-top:18px" type="submit">Anfrage absenden</button>
          </fieldset>
        </div>
        <aside class="box" aria-label="Deine Bestellung"><h2>Deine Auswahl</h2>
          ${q.lines.map(l => `<div style="padding:10px 0;border-bottom:1px solid var(--line)"><div class="sumrow" style="padding:0"><b>${l.qty} × ${esc(l.name)}</b><span>${eur(l.total)}</span></div><p class="small muted">${l.options.map(o => esc(o.label)).join(' · ')}</p></div>`).join('')}
          <div class="sumrow" style="margin-top:8px"><span>Zwischensumme</span><span>${eur(q.subtotal)}</span></div>
          <div class="sumrow"><span>Versand</span><span id="shipCost"></span></div>
          <div class="sumrow total"><span>Gesamt</span><span id="grand"></span></div>
          <p class="small muted">inkl. ${esc(S.vatRate)} % MwSt.</p>
        </aside>
      </form>`;
    const payTexts = () => {
      const vk = PM.find(m => m.id === 'vorkasse');
      $('#coHint').innerHTML = isOrder()
        ? '<b>Vorkasse:</b> Nach dem Absenden bekommst du unsere Bankdaten. Wir versenden, sobald deine Überweisung angekommen ist.'
        : '<b>Hinweis:</b> Du sendest eine <b>unverbindliche Anfrage</b>. Es wird nichts abgebucht und keine Zahlung bestätigt.';
      $('#payInfo').textContent = isOrder() ? `Bitte überweise den Betrag innerhalb von ${vk?.bank?.days || 7} Tagen. Als Verwendungszweck gibst du deine Bestellnummer an.` : 'Wir melden uns nach deiner Anfrage persönlich bei dir.';
      $('#termsText').innerHTML = isOrder()
        ? 'Ich bestelle zahlungspflichtig per Vorkasse. Die <a href="/rechtliches/agb" data-link>AGB</a>, die <a href="/rechtliches/widerruf" data-link>Widerrufsbelehrung</a> und die <a href="/rechtliches/datenschutz" data-link>Datenschutzhinweise</a> habe ich gelesen.'
        : 'Ich habe verstanden, dass dies eine <b>unverbindliche Anfrage</b> ist und keine Zahlung erfolgt. Die <a href="/rechtliches/datenschutz" data-link>Datenschutzhinweise</a> habe ich gelesen.';
      $('#submit').textContent = isOrder() ? 'Zahlungspflichtig bestellen' : 'Anfrage absenden';
    };
    const total = () => { const m = S.shippingMethods.find(x => x.id === shipId); const sc = P.shippingCost(m, q.subtotal); $('#shipCost').textContent = sc ? eur(sc) : 'kostenlos'; $('#grand').textContent = eur(q.subtotal + sc); return P.round(q.subtotal + sc); };
    total(); payTexts();
    $$('input[name=pay]').forEach(r => r.addEventListener('change', () => { payId = r.value; payTexts(); }));
    $('#diffShip').addEventListener('change', e => { $('#shipForm').hidden = !e.target.checked; });
    $$('input[name=ship]').forEach(r => r.addEventListener('change', () => { shipId = r.value; total(); }));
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
        const r = await api('/api/orders', { method: 'POST', body: JSON.stringify({
          idempotencyKey: idem, acceptTerms: true, shippingMethod: shipId, paymentMethod: payId, expectedTotal: total(), note: $('#note').value,
          customer: { firstName: $('#firstName').value, lastName: $('#lastName').value, email: $('#email').value, phone: $('#phone').value },
          billing: { company: $('#company').value, street: $('#street').value, zip: $('#zip').value, city: $('#city').value, country: $('#country').value },
          shippingSame: !$('#diffShip').checked,
          shippingAddress: $('#diffShip').checked ? { street: $('#sStreet').value, zip: $('#sZip').value, city: $('#sCity').value, country: $('#country').value } : null,
          items: cart.get(),
        }) });
        cart.set([]); sessionStorage.removeItem('ayvo.idem'); sessionStorage.removeItem('ayvo.checkout');
        go(`/bestellung/${encodeURIComponent(r.number)}?t=${encodeURIComponent(r.viewToken)}`, { replace: true });
      } catch (err) {
        $('#coErr').textContent = err.message + (err.status === 409 ? ' ' : '');
        if (err.status === 409) $('#coErr').insertAdjacentHTML('beforeend', ' <a href="/warenkorb" data-link>Zum Warenkorb</a>');
        btn.disabled = false; payTexts(); sending = false;
      }
    });
  }

  async function pageDone(number) {
    title('Bestellung eingegangen');
    const t = new URLSearchParams(location.search).get('t') || '';
    let o;
    try { o = await api(`/api/orders/${encodeURIComponent(number)}?t=${encodeURIComponent(t)}`); }
    catch { app.innerHTML = '<div class="wrap empty"><h2>Bestellung nicht gefunden.</h2></div>'; return; }
    app.innerHTML = `<div class="wrap done">
      <div class="check-icon"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7"/></svg></div>
      <h1 class="display" style="font-size:44px">Danke, ${esc(o.firstName)}!</h1>
      ${o.demo ? '<p class="warnbox" style="max-width:560px;margin:18px auto 0">Test-Version: Diese Bestellung wurde nicht gesendet und nur in deinem Browser gespeichert.</p>' : ''}
      ${o.paymentMethod === 'vorkasse' && o.bank ? `
      <p class="lead" style="margin:14px auto 0">Deine Bestellung <b>${esc(o.number)}</b> ist eingegangen. Bitte überweise jetzt den Betrag.</p>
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
      </div>` : `
      <p class="lead" style="margin:14px auto 0">Deine Anfrage <b>${esc(o.number)}</b> ist eingegangen. Wir melden uns per E-Mail bei dir.</p>
      <p class="warnbox" style="text-align:left;margin-top:24px"><b>Es wurde nichts bezahlt.</b> Das ist eine unverbindliche Anfrage. Zahlungsstatus: keine Zahlung.</p>`}
      <div class="box" style="text-align:left;margin-top:24px;position:static">
        ${o.items.map(i => `<div class="sumrow"><span>${i.qty} × ${esc(i.name)}<br><span class="small muted">${i.options.map(x => esc(x.label)).join(' · ')}</span></span><span>${eur(i.total)}</span></div>`).join('')}
        <div class="sumrow"><span>Versand</span><span>${o.shipping ? eur(o.shipping) : 'kostenlos'}</span></div>
        <div class="sumrow total"><span>Gesamt</span><span>${eur(o.total)}</span></div>
      </div>
      <p style="margin-top:28px"><a class="btn ghost" href="/" data-link>Zur Startseite</a></p></div>`;
    $$('[data-copy]').forEach(b => b.addEventListener('click', async () => { try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'kopiert ✓'; } catch { b.textContent = 'bitte markieren'; } }));
  }

  /* =====================================================================
     INFO-SEITEN
     ===================================================================== */
  function pageAbout() {
    title('Über AYVO');
    const main = mainProduct();
    app.innerHTML = `<div class="wrap page-head"><p class="eyebrow">Über AYVO</p><h1 class="display" style="font-size:clamp(36px,5vw,60px)">Smart Home, <span>klar im Blick.</span></h1></div>
      <div class="wrap split" style="padding-bottom:90px">
        <div class="prose" style="padding:0"><p class="lead">AYVO ist ein Smart-Home-System mit einem zentralen Bildschirm. Unser Ziel: ein Zuhause, das sich ruhig und verständlich bedienen lässt.</p>
          <h2>Was uns wichtig ist</h2><p>Klarheit statt Menü-Dschungel. Ein Gerät, das gut aussieht und in jeden Raum passt. Und ehrliche Informationen: Wir zeigen nur, was bestätigt ist.</p>
          <h2>Community</h2><p>Ideen und Wünsche kommen direkt aus unserer Community. So entsteht AYVO gemeinsam.</p>
          <p style="margin-top:22px"><a class="btn primary" href="/store" data-link>Zum Store</a></p></div>
        <div class="media">${main ? productImg(main, { w: 1200, h: 900 }).html : ''}${CONCEPT}</div>
      </div>`;
  }
  function pageHelp() {
    title('Hilfe & FAQ');
    app.innerHTML = `<div class="wrap page-head"><h1 class="display" style="font-size:clamp(36px,5vw,60px)">Hilfe <span>&amp; FAQ</span></h1></div>
      <div class="wrap"><div class="faq" style="margin:0 0 30px">${faqItems().concat([['Kann ich meine Anfrage ändern?', 'Ja. Schreib uns über das Kontaktformular und nenne deine Anfragenummer.'], ['Wie funktioniert der Versand?', 'Siehe Versandinformationen. Angaben werden vor dem Verkaufsstart ergänzt.']]).map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</div>
      <p style="padding-bottom:90px">Nicht gefunden, was du suchst? <a href="/kontakt" data-link>Schreib uns</a>.</p></div>`;
  }
  function pageContact() {
    title('Kontakt');
    const c = state.settings.contact;
    const isPh = s => /^\[Platzhalter/.test(s || '');
    const show = s => isPh(s) ? `<span class="placeholder">${esc(s)}</span>` : esc(s);
    app.innerHTML = `<div class="wrap page-head"><h1 class="display" style="font-size:clamp(36px,5vw,60px)">Kontakt</h1></div>
      <div class="wrap split" style="align-items:start;padding-bottom:90px">
        <div class="prose" style="padding:0"><h2>So erreichst du uns</h2><p><b>E-Mail:</b> ${show(c.email)}</p><p><b>Telefon:</b> ${show(c.phone)}</p><p><b>Adresse:</b> ${show(c.address)}</p></div>
        <form id="contact" class="box" style="position:static" novalidate>
          <h2>Nachricht schreiben</h2>
          <div class="form" style="grid-template-columns:1fr">
            <div><label for="cName">Name</label><input class="in" id="cName" required autocomplete="name"></div>
            <div><label for="cEmail">E-Mail</label><input class="in" id="cEmail" type="email" required autocomplete="email"></div>
            <div><label for="cMsg">Nachricht</label><textarea class="in" id="cMsg" required maxlength="3000"></textarea></div>
            <input type="text" name="website" id="cWeb" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px" aria-hidden="true">
          </div>
          <div class="err-box" id="cErr" role="alert"></div>
          <button class="btn primary" style="width:100%;margin-top:14px" id="cSend">Senden</button>
        </form>
      </div>`;
    $('#contact').addEventListener('submit', async e => {
      e.preventDefault(); const btn = $('#cSend'); btn.disabled = true;
      try {
        const r = await api('/api/contact', { method: 'POST', body: JSON.stringify({ name: $('#cName').value, email: $('#cEmail').value, message: $('#cMsg').value, website: $('#cWeb').value }) });
        $('#contact').innerHTML = r.demo ? '<h2>Test-Version</h2><p class="muted">Das Formular funktioniert, aber in dieser Test-Version wird keine Nachricht gesendet.</p>'
          : '<h2>Danke!</h2><p class="muted">Deine Nachricht ist angekommen. Wir melden uns.</p>';
      } catch (err) { $('#cErr').textContent = err.message; btn.disabled = false; }
    });
  }
  const LEGAL = { impressum: 'Impressum', datenschutz: 'Datenschutzerklärung', widerruf: 'Widerrufsbelehrung', versand: 'Versandinformationen', zahlung: 'Zahlungsinformationen', agb: 'Allgemeine Geschäftsbedingungen' };
  function pageLegal(key) {
    if (!LEGAL[key]) { app.innerHTML = '<div class="wrap empty"><h2>Seite nicht gefunden.</h2></div>'; return; }
    title(LEGAL[key]);
    const txt = state.settings.legal[key] || '';
    const ship = key === 'versand' ? `<h2>Versandarten</h2>${state.settings.shippingMethods.map(m => `<p>${esc(m.label)}: ${m.price ? eur(m.price) : 'kostenlos'}${m.freeFrom != null ? `, kostenlos ab ${eur(m.freeFrom)}` : ''}</p>`).join('')}` : '';
    app.innerHTML = `<div class="wrap page-head"><nav class="crumbs"><a href="/" data-link>AYVO</a><span>›</span><span>Rechtliches</span></nav><h1 class="display" style="font-size:clamp(34px,4.5vw,52px)">${LEGAL[key]}</h1></div>
      <div class="wrap prose">${/^\[Platzhalter/.test(txt) ? `<p class="placeholder">${esc(txt)}</p>` : `<p>${esc(txt)}</p>`}${ship}</div>`;
  }

  /* ---------------- Start ---------------- */
  $('#year').textContent = new Date().getFullYear();
  updateBadge();
  window.addEventListener('storage', e => { if (e.key === CART_KEY) updateBadge(); });
  route();
})();
