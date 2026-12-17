/* AYVO Hell/Dunkel – wird im <head> geladen, damit die Seite nicht kurz aufblitzt.
   Version 4: Startet im AYVO-Nachtlook (tiefes Schwarz wie die AYVO-Website).
   Wer einmal auf Hell schaltet, bekommt beim nächsten Besuch wieder Hell. */
(function () {
  var KEY = 'ayvo-theme', root = document.documentElement;
  function saved() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function apply(t) {
    root.setAttribute('data-theme', t);
    var meta = document.querySelector('meta[name=theme-color]');
    if (meta) meta.setAttribute('content', t === 'dark' ? '#111214' : '#f5f5f7');
    var logos = document.querySelectorAll('img.logo, img.foot-logo');
    for (var i = 0; i < logos.length; i++) logos[i].src = t === 'dark' ? '/assets/logo-hell.svg' : '/assets/logo.svg';
    var b = document.getElementById('themeBtn');
    if (b) {
      b.setAttribute('aria-pressed', t === 'dark' ? 'true' : 'false');
      b.setAttribute('aria-label', t === 'dark' ? 'Hellen Modus einschalten' : 'Dunkelmodus einschalten');
      b.title = b.getAttribute('aria-label');
    }
  }
  apply(saved() || 'dark');
  // v6.3: Ladebildschirm nur beim ersten Besuch pro Sitzung und nicht bei "Bewegung reduzieren"
  try { if (sessionStorage.getItem('ayvo.intro') || matchMedia('(prefers-reduced-motion: reduce)').matches) root.classList.add('no-intro'); } catch (e) { root.classList.add('no-intro'); }
  document.addEventListener('DOMContentLoaded', function () {
    apply(root.getAttribute('data-theme'));
    var b = document.getElementById('themeBtn');
    if (b) b.addEventListener('click', function () {
      var t = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      root.classList.add('theme-fade');
      apply(t);
      try { localStorage.setItem(KEY, t); } catch (e) { }
      setTimeout(function () { root.classList.remove('theme-fade'); }, 400);
    });
  });
})();

/* Richtlinie: Kein Inline-CSS im HTML (die CSP erlaubt nur Stil-Dateien).
   Werte, die erst zur Laufzeit feststehen (Farbe einer Ausführung, Balkenhöhe,
   Bildausschnitt), stehen deshalb in data-style und werden hier über das
   CSSOM gesetzt. Das erlaubt die CSP, weil kein Stil-Text geparst wird. */
(function () {
  function one(el) {
    var css = el.getAttribute('data-style');
    el.removeAttribute('data-style');
    if (!css) return;
    css.split(';').forEach(function (d) {
      var i = d.indexOf(':');
      if (i < 1) return;
      el.style.setProperty(d.slice(0, i).trim(), d.slice(i + 1).trim());
    });
  }
  function scan(root) {
    if (root.nodeType !== 1) return;
    if (root.hasAttribute('data-style')) one(root);
    var list = root.querySelectorAll('[data-style]');
    for (var i = 0; i < list.length; i++) one(list[i]);
  }
  new MutationObserver(function (muts) {
    for (var i = 0; i < muts.length; i++) {
      var a = muts[i].addedNodes;
      for (var j = 0; j < a.length; j++) scan(a[j]);
    }
  }).observe(document.documentElement, { childList: true, subtree: true });
  window.AyvoStyle = { scan: scan };
})();
