/* =====================================================================
   AYVO – Demo-Modus für statisches Hosting (z. B. Netlify)
   Ersetzt die Server-API durch fertige JSON-Dateien aus /demo-data/.
   Bestellungen und Nachrichten werden NICHT gesendet und NICHT bezahlt –
   sie landen nur im Browser (localStorage) dieses Geräts.
   ===================================================================== */
(function () {
  'use strict';
  var realFetch = window.fetch.bind(window);
  var cache = {};
  function load(name) {
    if (!cache[name]) cache[name] = realFetch('/demo-data/' + name + '.json', { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error('Demo-Daten fehlen: ' + name);
      return r.json();
    });
    return cache[name];
  }
  function reply(status, data) {
    return new Response(JSON.stringify(data), { status: status, headers: { 'Content-Type': 'application/json' } });
  }
  function body(opts) { try { return JSON.parse((opts && opts.body) || '{}'); } catch (e) { return {}; } }
  var P = function () { return window.AyvoPricing; };
  function buyable(p) { return p.availability !== 'out_of_stock' && p.availability !== 'coming_soon' && p.inStock !== false; }

  /* Gleiche Rechnung wie auf dem Server (src/app.js quoteCart) */
  function quoteCart(products, items) {
    var lines = [], problems = [];
    (Array.isArray(items) ? items.slice(0, 50) : []).forEach(function (it) {
      var p = products.find(function (x) { return x.id === String(it.productId); });
      var qty = Math.floor(Number(it.qty));
      if (!p) { problems.push({ key: it.key, error: 'Dieses Produkt ist nicht mehr erhältlich.' }); return; }
      if (!(qty >= 1 && qty <= 10)) { problems.push({ key: it.key, error: 'Menge muss zwischen 1 und 10 liegen.' }); return; }
      if (!buyable(p)) { problems.push({ key: it.key, error: p.name + ' ist zurzeit nicht verfügbar.' }); return; }
      var q = P().quote(p, it.selection);
      if (!q.ok) { problems.push({ key: it.key, error: p.name + ': ' + q.errors.join(' ') }); return; }
      lines.push({ key: P().lineKey(p.id, q.selection), productId: p.id, slug: p.slug, name: p.name, visual: p.visual, image: p.images[0] ? p.images[0].url : null,
        selection: q.selection, options: q.lines, base: q.base, unit: q.unit, qty: qty, total: P().round(q.unit * qty) });
    });
    return { lines: lines, problems: problems, subtotal: P().round(lines.reduce(function (s, l) { return s + l.total; }, 0)) };
  }
  var KEY = 'ayvo-demo-orders';
  function orders() { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } }

  async function handle(path, method, opts, url) {
    if (path === '/api/health') return reply(200, { ok: true, demo: true });
    if (path === '/api/settings') return reply(200, await load('settings'));
    if (path === '/api/categories') return reply(200, await load('categories'));
    if (path === '/api/products' && method === 'GET') {
      var list = await load('products'), q = (url.searchParams.get('q') || '').toLowerCase().trim();
      if (q) list = list.filter(function (x) { return [x.name, x.short, x.description, x.category && x.category.name].join(' ').toLowerCase().indexOf(q) >= 0; });
      return reply(200, list);
    }
    var m = path.match(/^\/api\/products\/([\w-]+)$/);
    if (m) {
      var prod = (await load('products')).find(function (x) { return x.slug === m[1] || x.id === m[1]; });
      return prod ? reply(200, Object.assign({}, prod, { preview: false })) : reply(404, { error: 'Produkt nicht gefunden.' });
    }
    if (path === '/api/cart/quote' && method === 'POST') return reply(200, quoteCart(await load('products'), body(opts).items));
    if (path === '/api/orders' && method === 'POST') {
      var b = body(opts), s = await load('settings');
      var cart = quoteCart(await load('products'), b.items);
      if (!cart.lines.length) return reply(400, { error: 'Dein Warenkorb ist leer.' });
      if (cart.problems.length) return reply(409, { error: 'Dein Warenkorb hat sich geändert. Bitte prüfe ihn noch einmal.', problems: cart.problems });
      var ship = s.shippingMethods.find(function (x) { return x.id === b.shippingMethod; });
      var shipping = P().shippingCost(ship, cart.subtotal), total = P().round(cart.subtotal + shipping);
      var all = orders(), number = 'DEMO-' + String(Object.keys(all).length + 1).padStart(4, '0'), token = Math.random().toString(36).slice(2);
      all[number] = { number: number, viewToken: token, createdAt: new Date().toISOString(), items: cart.lines, subtotal: cart.subtotal, shipping: shipping, total: total,
        paymentStatus: 'keine_zahlung', status: 'neu', firstName: (b.customer && b.customer.firstName) || '', type: 'anfrage', paymentMethod: 'anfrage', paymentLabel: 'Unverbindliche Anfrage (Demo)', bank: null, demo: true };
      try { localStorage.setItem(KEY, JSON.stringify(all)); } catch (e) { }
      return reply(201, { number: number, viewToken: token });
    }
    m = path.match(/^\/api\/orders\/([\w-]+)$/);
    if (m) {
      var o = orders()[m[1]];
      return o && o.viewToken === url.searchParams.get('t') ? reply(200, o) : reply(404, { error: 'Bestellung nicht gefunden.' });
    }
    if (path === '/api/contact' && method === 'POST') return reply(201, { ok: true, demo: true });
    return reply(404, { error: 'Diese Funktion gibt es in der Test-Version nicht.' });
  }

  window.fetch = function (input, opts) {
    var url = new URL(typeof input === 'string' ? input : input.url, location.href);
    if (url.origin === location.origin && url.pathname.indexOf('/api/') === 0) {
      return handle(url.pathname, ((opts && opts.method) || 'GET').toUpperCase(), opts, url);
    }
    return realFetch(input, opts);
  };
})();
