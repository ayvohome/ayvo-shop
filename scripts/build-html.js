'use strict';
/* =====================================================================
   AYVO – Shop als EINE HTML-Datei bauen
   Aufruf:  node scripts/build-html.js   (oder Doppelklick html-bauen.bat / .command)
   Ergebnis: ayvo-shop.html – per Doppelklick im Browser öffnen, ohne Server.

   Alles steckt in der Datei: Design, Schrift, Logo, 3D-Modelle, Produkte.
   Der echte Server-Code läuft wie in der Netlify-Version im Browser.
   Seiten werden über # adressiert (z. B. ayvo-shop.html#/store),
   weil eine lokale Datei keine echten Unterseiten hat.
   Warenkorb und Bestellungen bleiben nur in diesem Browser.
   Team-Panel: ayvo-shop.html?team öffnen (Passwort ayvo-home-eu, nur in diesem Browser).
   ===================================================================== */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const OUT = path.resolve(ROOT, process.argv[2] || 'ayvo-shop.html');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ayvo-html-'));

// 1) Erst die Netlify-Version bauen (gleicher Datenstand, gleiche Sicherheitsregeln)
execFileSync(process.execPath, [path.join(__dirname, 'build-netlify.js'), tmp], { stdio: 'ignore', env: process.env });
const rd = p => fs.readFileSync(path.join(tmp, p), 'utf8');
const b64 = (p, type) => `data:${type};base64,${fs.readFileSync(path.join(tmp, p)).toString('base64')}`;
const need = (txt, find, label) => { if (!txt.includes(find)) throw new Error('Stelle nicht gefunden: ' + label); return txt; };
const swap = (txt, find, rep, label) => need(txt, find, label || find).split(find).join(rep);

// 2) Bilder + Schrift als Daten einbetten
const LOGO = b64('assets/logo.svg', 'image/svg+xml'), LOGO_HELL = b64('assets/logo-hell.svg', 'image/svg+xml'), FAV = b64('assets/favicon.svg', 'image/svg+xml');
let css = rd('assets/store.css');
// v8: Geist-Bild (Footer, Sticker) ebenfalls einbetten
const GEIST = b64('assets/geist.svg', 'image/svg+xml');
css = css.split('/assets/geist.svg').join(GEIST);
css = swap(css, 'url(/assets/fonts/manrope-latin.woff2)', `url(${b64('assets/fonts/manrope-latin.woff2', 'font/woff2')})`);
css = swap(css, 'url(/assets/fonts/manrope-latin-ext.woff2)', `url(${b64('assets/fonts/manrope-latin-ext.woff2', 'font/woff2')})`);
let theme = rd('assets/theme.js');
theme = swap(theme, "'/assets/logo-hell.svg'", JSON.stringify(LOGO_HELL));
theme = swap(theme, "'/assets/logo.svg'", JSON.stringify(LOGO));

// 3) Daten direkt in den Demo-Server
let server = rd('assets/demo-server.js');
server = swap(server, "fetch('/shop-daten.json', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error('shop-daten.json fehlt'); return r.json(); })",
  'Promise.resolve(JSON.parse(JSON.stringify(window.__AYVO_DB__)))', 'Demo-Daten laden');
server = server.replace("location.href = '/team'", "location.reload()");

// 4) Seitenwechsel über # statt über echte Pfade
let store = rd('assets/store.js');
store = store.split('/assets/logo-hell.svg').join(LOGO_HELL); // v8: Platzhalter-Logo einbetten
const LOC = `const LOC = () => { const h = location.hash.startsWith('#/') ? location.hash.slice(1) : '/'; const u = new URL(h, 'http://ayvo.local'); return { pathname: u.pathname, search: u.search, hash: u.hash }; };\n`;
store = swap(store, "  const app = $('#app');\n", "  const app = $('#app');\n" + LOC, 'Start');
store = store.split('location.pathname').join('LOC().pathname').split('location.search').join('LOC().search');
store = swap(store, "location.hash === '#konfigurator'", "LOC().hash === '#konfigurator'");
store = swap(store, "if (replace) history.replaceState(null, '', url); else history.pushState(null, '', url);",
  "const h = '#' + url; if (replace) history.replaceState(null, '', h); else history.pushState(null, '', h);");
let extras = rd('assets/extras.js');
extras = swap(extras, "new URLSearchParams(location.search)", "new URLSearchParams(window.AyvoStore.LOC ? window.AyvoStore.LOC().search : '')");
store = swap(store, "  window.AyvoStore = {", "  window.AyvoStore = { LOC,");
store = swap(store, "window.addEventListener('popstate', route);",
  "window.addEventListener('popstate', route); window.addEventListener('hashchange', () => { if (!location.hash || location.hash.startsWith('#/')) route(); });");

// 5) Seite zusammenbauen: Shop und Team-Panel stecken beide in der Datei.
//    ayvo-shop.html        -> Shop
//    ayvo-shop.html?team   -> Team-Panel (Passwort ayvo-home-eu)
const bodyOf = (doc, label) => {
  const m = doc.match(/<body[^>]*>([\s\S]*)<\/body>/); if (!m) throw new Error('Body fehlt: ' + label);
  return m[1].replace(/<script src="[^"]+"( defer)?><\/script>\n?/g, '').split('src="/assets/logo.svg"').join(`src="${LOGO}"`).split('src="/assets/geist.svg"').join(`src="${GEIST}"`);
};
let shopDoc = rd('index.html');
shopDoc = swap(shopDoc, '<a href="/team">Team-Zugang</a>', '<a href="?team">Team-Zugang</a>', 'Team-Link');
const shopBody = bodyOf(shopDoc, 'Shop');
const teamBody = bodyOf(rd('team/index.html'), 'Team')
  .replace(/Bleibt diese Meldung stehen[^<]*<b>start\.bat<\/b>[^<]*<b>http:\/\/localhost:3000\/team<\/b> öffnen\./, 'Bitte kurz warten.');
const head = shopDoc.slice(0, shopDoc.indexOf('<body'))
  .replace(/<link rel="preload"[^>]*>\n?/, '')
  .replace('<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">', `<link rel="icon" href="${FAV}" type="image/svg+xml">`);
const esc = code => code.replace(/<\/script/gi, '<\\/script');
const block = (id, code) => `<script type="text/plain" id="${id}">\n${esc(code)}\n</script>\n`;
const MODE = `<script>window.__AYVO_MODE__ = /(^|[?&])team(=|&|$)/.test(location.search.slice(1)) ? 'team' : 'shop'; if (window.__AYVO_MODE__ === 'team') document.title = 'AYVO Team';</script>\n`;
const BOOT = `<script>
(function () {
  /* Startet je nach Adresse den Shop oder das Team-Panel */
  var team = window.__AYVO_MODE__ === 'team';
  var tpl = document.getElementById(team ? 'tTeam' : 'tShop');
  if (team) {
    document.body.className = 'team';
    var st = document.createElement('style'); st.textContent = document.getElementById('cssTeam').textContent; document.head.appendChild(st);
    var meta = document.querySelector('meta[name=robots]'); if (meta) meta.content = 'noindex, nofollow';
    /* Links wie "/" oder "/produkt/..." zeigen im Team-Panel auf den Shop in dieser Datei */
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a[href^="/"]'); if (!a) return;
      var href = a.getAttribute('href'); if (href.indexOf('//') === 0) return;
      e.preventDefault();
      var u = location.href.split(/[?#]/)[0] + (href === '/' ? '' : '#' + href);
      if (a.target === '_blank') window.open(u, '_blank', 'noopener'); else location.href = u;
    }, true);
  }
  document.body.insertBefore(tpl.content.cloneNode(true), tpl);
  var order = team ? ['jsThree', 'js3d', 'jsPricing', 'jsServer', 'jsTeam', 'jsTeamX'] : ['jsServer', 'jsThree', 'js3d', 'jsPricing', 'jsStore', 'jsI18n', 'jsExtras'];
  order.forEach(function (id) { var s = document.createElement('script'); s.textContent = document.getElementById(id).textContent; document.body.appendChild(s); });
})();
</script>
`;
// Davids 3D-Modelle direkt einbetten (eine Datei kann nichts nachladen)
const raw = p => fs.readFileSync(path.join(tmp, p)).toString('base64');
const GLB_DATA = 'window.AYVO_GLB_DATA = ' + JSON.stringify({
  standard: raw('assets/models/ayvo-standard.glb'), tischstaender: raw('assets/models/ayvo-tischstaender.glb'),
  wandhalterung: raw('assets/models/ayvo-wandhalterung.glb'), grain: b64('assets/models/ayvo-grain-normal.webp', 'image/webp'),
}) + ';\n';
let html = head.replace('<script src="/assets/theme.js"></script>', () => MODE + `<style>\n${css}\n</style>\n<script>\n${esc(theme)}\n</script>`)
  .replace('<link rel="stylesheet" href="/assets/store.css">\n', '') +
  '<body>\n' +
  `<template id="tShop">${shopBody}</template>\n` +
  `<template id="tTeam">${teamBody}</template>\n` +
  block('cssTeam', rd('team/team.css')) +
  block('jsServer', `window.__AYVO_DB__ = ${rd('shop-daten.json')};\n${rd('ayvo-email.js')}\n${server}`) +
  block('jsThree', rd('vendor/three-kit.js')) +
  block('js3d', GLB_DATA + rd('assets/ayvo3d.js')) +
  block('jsPricing', rd('shared/pricing.js')) +
  block('jsStore', store) +
  block('jsI18n', rd('assets/i18n-en.js')) +
  block('jsExtras', extras) +
  block('jsTeam', rd('team/team.js')) +
  block('jsTeamX', rd('team/team-extras.js')) +
  BOOT + '</body>\n</html>\n';
if (/(src|href)="\/(assets|vendor|shared|demo-data|team)\//.test(html.replace(/<script type="text\/plain"[\s\S]*?<\/script>/g, ''))) throw new Error('Es zeigt noch ein Link auf eine externe Datei.');

fs.writeFileSync(OUT, html);
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\n  ✓ Eine Datei gebaut: ${OUT} (${Math.round(html.length / 1024)} KB)\n    Doppelklick öffnet den Shop im Browser. Kein Server nötig.\n`);
