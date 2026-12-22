/* =====================================================================
   AYVO – Test-Version für Netlify: der Shop-Server läuft im Browser.
   Diese Datei wird von scripts/build-netlify.js gebaut. Sie enthält den
   ECHTEN Server-Code aus src/ (gleiche Prüfungen, gleiche Preise) und
   leitet alle /api/-Aufrufe dorthin um statt ins Internet.

   WICHTIG:
   - Startdaten für ALLE Besucher kommen aus /shop-daten.json (Team-Panel ->
     „Veröffentlichen“). Neue Version dort = jeder Browser übernimmt sie,
     eigene Bestellungen/Konto im Browser bleiben erhalten.
   - Bestellungen, Konten, Bilder-Uploads liegen nur im Browser dieses Geräts.
   - Das Team-Passwort (ayvo-home-eu) steht als Hash in shop-daten.json und ist
     damit nicht wirklich geheim. Echte Sicherheit: Node-Server (start.bat).
   ===================================================================== */
(function () {
  'use strict';
  var DB_KEY = 'ayvo-demo-db-v1', COOKIE_KEY = 'ayvo-demo-cookies', IDB = 'ayvo-demo-media';
  var PRIVATE = ['orders', 'messages', 'audit', 'sessions', 'customers', 'customerSessions', 'notify', 'returns', 'warranty', 'serials', 'stats', 'idempotency', 'counters'];

  /* ---------------- SHA-256 (synchron, klein) ---------------- */
  var K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
  function sha256(bytes) {
    var l = bytes.length, n = ((l + 9 + 63) >> 6) << 6, m = new Uint8Array(n);
    m.set(bytes); m[l] = 0x80;
    var dv = new DataView(m.buffer); dv.setUint32(n - 4, l * 8); dv.setUint32(n - 8, Math.floor(l / 0x20000000));
    var h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19], w = new Uint32Array(64);
    for (var o = 0; o < n; o += 64) {
      for (var i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
      for (i = 16; i < 64; i++) {
        var a = w[i - 15], b = w[i - 2];
        var s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
        var s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
      }
      var A = h[0], B = h[1], C = h[2], D = h[3], E = h[4], F = h[5], G = h[6], H = h[7];
      for (i = 0; i < 64; i++) {
        var S1 = ((E >>> 6) | (E << 26)) ^ ((E >>> 11) | (E << 21)) ^ ((E >>> 25) | (E << 7));
        var t1 = (H + S1 + ((E & F) ^ (~E & G)) + K[i] + w[i]) | 0;
        var S0 = ((A >>> 2) | (A << 30)) ^ ((A >>> 13) | (A << 19)) ^ ((A >>> 22) | (A << 10));
        var t2 = (S0 + ((A & B) ^ (A & C) ^ (B & C))) | 0;
        H = G; G = F; F = E; E = (D + t1) | 0; D = C; C = B; B = A; A = (t1 + t2) | 0;
      }
      h[0] = (h[0] + A) | 0; h[1] = (h[1] + B) | 0; h[2] = (h[2] + C) | 0; h[3] = (h[3] + D) | 0;
      h[4] = (h[4] + E) | 0; h[5] = (h[5] + F) | 0; h[6] = (h[6] + G) | 0; h[7] = (h[7] + H) | 0;
    }
    return h.map(function (x) { return (x >>> 0).toString(16).padStart(8, '0'); }).join('');
  }

  /* ---------------- Mini-"Buffer" für den Server-Code ---------------- */
  var enc = new TextEncoder(), dec = new TextDecoder();
  class Buf extends Uint8Array {
    static from(v, e) {
      if (typeof v === 'string') {
        if (e === 'base64' || e === 'base64url') { var s = atob(v.replace(/-/g, '+').replace(/_/g, '/')); var u = new Buf(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
        var x = enc.encode(v), r = new Buf(x.length); r.set(x); return r;
      }
      var y = new Buf(v.length); y.set(v); return y;
    }
    static concat(list) { var n = list.reduce(function (s, c) { return s + c.length; }, 0), r = new Buf(n), o = 0; list.forEach(function (c) { r.set(c, o); o += c.length; }); return r; }
    static isBuffer(v) { return v instanceof Buf; }
    toString(e) {
      if (e === 'hex') return Array.from(this, function (b) { return b.toString(16).padStart(2, '0'); }).join('');
      if (e === 'base64' || e === 'base64url') { var s = ''; for (var i = 0; i < this.length; i++) s += String.fromCharCode(this[i]); var b = btoa(s); return e === 'base64' ? b : b.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
      if (e === 'ascii' || e === 'latin1') return String.fromCharCode.apply(null, Array.from(this));
      return dec.decode(this);
    }
    equals(o) { if (o.length !== this.length) return false; for (var i = 0; i < o.length; i++) if (o[i] !== this[i]) return false; return true; }
  }

  /* ---------------- Ersatz für Node-Module ---------------- */
  function rnd(n) { var u = new Buf(n); crypto.getRandomValues(u); return u; }
  var nodeCrypto = {
    randomUUID: function () { if (crypto.randomUUID) return crypto.randomUUID(); var b = rnd(16); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128; var h = b.toString('hex'); return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20); },
    randomBytes: rnd,
    createHash: function () { var data = ''; return { update: function (s) { data += String(s); return this; }, digest: function () { return sha256(enc.encode(data)); } }; },
    timingSafeEqual: function (a, b) { return a.length === b.length && Buf.from(a).equals(b); },
  };
  var media = {};       // Dateiname -> Blob-URL (Bilder, die in der Test-Version hochgeladen wurden)
  var MIME = { '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
  var nodeFs = {
    writeFileSync: function (file, buf) {
      var name = String(file).split('/').pop(), blob = new Blob([buf], { type: MIME[name.slice(name.lastIndexOf('.'))] || 'application/octet-stream' });
      media[name] = URL.createObjectURL(blob);
      idb('readwrite', function (st) { st.put(blob, name); });
    },
    rm: function (file, opts, cb) { var name = String(file).split('/').pop(); delete media[name]; idb('readwrite', function (st) { st.delete(name); }); if (cb) cb(); },
    readFile: function (f, cb) { cb(new Error('Keine Dateien in der Test-Version')); },
  };
  var nodePath = { sep: '/', join: function () { return Array.prototype.slice.call(arguments).join('/').replace(/\/+/g, '/'); }, normalize: function (p) { return p; }, extname: function (p) { var i = p.lastIndexOf('.'); return i < 0 ? '' : p.slice(i); } };
  /* Login im Browser: SHA-256 statt scrypt (Groß/klein egal) */
  var demoAuth = function (real) {
    return Object.assign({}, real, {
      hashPassword: function (pw) { return 'demo$' + sha256(enc.encode(String(pw).trim().toLowerCase())); },
      verifyPassword: function (pw, stored) { return 'demo$' + sha256(enc.encode(String(pw).trim().toLowerCase())) === stored; },
    });
  };

  /* ---------------- Module laden (wie require in Node) ---------------- */
  var SOURCES = {/*__MODULES__*/};
  var cache = {};
  function req(name) {
    if (name === 'fs') return nodeFs;
    if (name === 'path') return nodePath;
    if (name === 'crypto') return nodeCrypto;
    var key = name.replace(/^\.\//, '');
    if (cache[key]) return cache[key].exports;
    var module = { exports: {} }; cache[key] = module;
    SOURCES[key](module, module.exports, req, Buf, '/src');
    if (key === 'auth') module.exports = demoAuth(module.exports);
    return module.exports;
  }

  /* ---------------- Datenbank im Browser ---------------- */
  var initial = null;
  function loadInitial() {
    if (!initial) initial = fetch('/shop-daten.json', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error('shop-daten.json fehlt'); return r.json(); });
    return initial;
  }
  function readDb() { try { var s = localStorage.getItem(DB_KEY); return s ? JSON.parse(s) : null; } catch (e) { return null; } }
  function writeDb(data) {
    try { localStorage.setItem(DB_KEY, JSON.stringify(data)); }
    catch (e) { throw new (req('./validate').BadRequest)('Der Speicher im Browser ist voll. Bitte kleinere Bilder nehmen oder „Daten in diesem Browser zurücksetzen“.', 507); }
  }
  var db = {
    data: null, uploadsDir: '/uploads',
    tx: function (fn) {
      var backup = JSON.stringify(db.data);
      try { var r = fn(db.data); writeDb(db.data); return r; }
      catch (e) { db.data = JSON.parse(backup); throw e; }
    },
    save: function () { writeDb(db.data); return Promise.resolve(); },
  };

  /* ---------------- Bilder (IndexedDB) ---------------- */
  var idbReady = null;
  function openIdb() {
    if (!idbReady) idbReady = new Promise(function (res) {
      if (!window.indexedDB) return res(null);
      var r = indexedDB.open(IDB, 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('files'); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { res(null); };
    });
    return idbReady;
  }
  function idb(mode, fn) { return openIdb().then(function (d) { if (!d) return; var t = d.transaction('files', mode); fn(t.objectStore('files')); return new Promise(function (ok) { t.oncomplete = ok; t.onerror = ok; }); }); }
  var mediaLoaded = openIdb().then(function (d) {
    if (!d) return;
    return new Promise(function (ok) {
      var st = d.transaction('files', 'readonly').objectStore('files'), c = st.openCursor();
      c.onsuccess = function () { var cur = c.result; if (!cur) return ok(); media[cur.key] = URL.createObjectURL(cur.value); cur.continue(); };
      c.onerror = function () { ok(); };
    });
  });

  /* ---------------- App starten ---------------- */
  var app = null, checked = false;
  async function ready() {
    await mediaLoaded;
    var data = readDb();
    if (!data) { data = await loadInitial(); writeDb(data); }
    else if (!checked) {
      checked = true;
      // Neue Veröffentlichung? Öffentliche Daten übernehmen, eigene (private) Daten behalten
      try {
        var pub = await loadInitial();
        if (pub.publishedAt && pub.publishedAt !== data.publishedAt) {
          var merged = Object.assign({}, pub);
          PRIVATE.forEach(function (k) { if (data[k] !== undefined) merged[k] = data[k]; });
          // Bewertungen: veröffentlichte + eigene, noch nicht veröffentlichte
          var ids = {}; (pub.reviews || []).forEach(function (r) { ids[r.id] = 1; });
          merged.reviews = (pub.reviews || []).concat((data.reviews || []).filter(function (r) { return !ids[r.id] && r.status !== 'ok'; }));
          data = merged; writeDb(data);
        }
      } catch (e) { /* offline: mit gespeicherten Daten weiter */ }
    }
    db.data = data;                       // bei jeder Anfrage frisch lesen: mehrere Tabs bleiben gleich
    if (!app) app = req('./app').createApp({ db: db, baseUrl: location.origin, demo: true, mollie: /^https?:$/.test(location.protocol) ? 'client' : undefined, log: function () { console.warn.apply(console, arguments); } });
    return app;
  }
  /* Cookies (Team-Login + Kundenkonto) im localStorage */
  function jar() { try { return JSON.parse(localStorage.getItem(COOKIE_KEY) || '{}') || {}; } catch (e) { return {}; } }
  function cookie() { var j = jar(); return Object.keys(j).map(function (k) { return k + '=' + j[k]; }).join('; '); }
  function setCookie(h) {
    (Array.isArray(h) ? h : [h]).forEach(function (one) {
      var m = String(one).match(/^([^=]+)=([^;]*)/); if (!m) return;
      var j = jar();
      if (/Max-Age=0/i.test(one) || !m[2]) delete j[m[1]]; else j[m[1]] = m[2];
      try { localStorage.setItem(COOKIE_KEY, JSON.stringify(j)); } catch (e) { }
    });
  }
  async function toBytes(body) {
    if (body == null) return new Buf(0);
    if (typeof body === 'string') return Buf.from(body);
    var ab = await new Response(body).arrayBuffer(); return Buf.from(new Uint8Array(ab));
  }
  function rewriteUploads(text) {
    return text.replace(/\/uploads\/([\w-]+\.(?:jpg|png|webp))/g, function (all, f) { return media[f] || all; });
  }
  var DEMO_FLAG = /^\/api\/(contact|orders\/[\w-]+)$/;

  async function handle(url, method, headersIn, body) {
    var a = await ready();
    var bytes = await toBytes(body);
    var headers = { cookie: cookie(), 'content-length': String(bytes.length) };
    new Headers(headersIn || {}).forEach(function (v, k) { headers[k.toLowerCase()] = v; });
    if (url.pathname === '/api/team/password' && method === 'POST') {
      return new Response(JSON.stringify({ error: 'In der Website-Version (Netlify) ist das Passwort fest: ayvo-home-eu. Ändern geht nur im Projekt (scripts/build-netlify.js) und dann neu bauen – oder mit dem Node-Server.' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
    }
    if (url.pathname === '/api/demo/reset' && method === 'POST') {
      localStorage.removeItem(DB_KEY); localStorage.removeItem(COOKIE_KEY); localStorage.removeItem('ayvo-demo-cookie');
      await idb('readwrite', function (st) { st.clear(); });
      return new Response('{"ok":true}', { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    var listeners = {};
    var rq = {
      method: method, url: url.pathname + url.search, headers: headers, socket: { remoteAddress: 'browser' },
      on: function (ev, cb) { listeners[ev] = cb; if (ev === 'end') setTimeout(function () { if (bytes.length && listeners.data) listeners.data(bytes); listeners.end(); }, 0); return rq; },
      destroy: function () { },
    };
    return new Promise(function (resolve) {
      var status = 200, outHeaders = {};
      var rs = {
        writeHead: function (s, h) { status = s; outHeaders = h || {}; },
        setHeader: function (k, v) { outHeaders[k] = v; },
        end: function (text) {
          var h = {};
          Object.keys(outHeaders).forEach(function (k) { if (k.toLowerCase() === 'set-cookie') setCookie(outHeaders[k]); else h[k] = outHeaders[k]; });
          text = text == null ? '' : String(text);
          if (/json/.test(h['Content-Type'] || '')) {
            text = rewriteUploads(text);
            if (DEMO_FLAG.test(url.pathname) && status < 300) { try { var o = JSON.parse(text); o.demo = true; text = JSON.stringify(o); } catch (e) { } }
          }
          resolve(new Response(status === 204 ? null : text, { status: status, headers: h }));
        },
      };
      a.handle(rq, rs).catch(function (e) { console.error(e); resolve(new Response('{"error":"Fehler in der Test-Version."}', { status: 500, headers: { 'Content-Type': 'application/json' } })); });
    });
  }

  var realFetch = window.fetch.bind(window);
  window.fetch = function (input, opts) {
    opts = opts || {};
    var url = new URL(typeof input === 'string' ? input : input.url, location.href);
    if (url.origin === location.origin && url.pathname.indexOf('/api/') === 0) {
      return handle(url, String(opts.method || (input && input.method) || 'GET').toUpperCase(), opts.headers, opts.body);
    }
    return realFetch(input, opts);
  };
  document.addEventListener('DOMContentLoaded', function () {
    var b = document.getElementById('demoReset');
    if (b) b.addEventListener('click', function () {
      if (!confirm('Alle Daten in diesem Browser löschen (auch nicht veröffentlichte Änderungen!) und mit shop-daten.json neu starten?')) return;
      window.AYVO_DEMO.reset().then(function () { location.href = '/team'; });
    });
  });
  window.AYVO_DEMO = { reset: function () { return window.fetch('/api/demo/reset', { method: 'POST' }); } };
})();
