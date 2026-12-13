/* AYVO Dunkelmodus – wird im <head> geladen, damit die Seite nicht kurz hell aufblitzt. */
(function () {
  var KEY = 'ayvo-theme', root = document.documentElement;
  function saved() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function system() { return window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; }
  function apply(t) {
    root.setAttribute('data-theme', t);
    var meta = document.querySelector('meta[name=theme-color]');
    if (meta) meta.setAttribute('content', t === 'dark' ? '#111113' : '#f6f5f2');
    var logos = document.querySelectorAll('img.logo, img.foot-logo');
    for (var i = 0; i < logos.length; i++) logos[i].src = t === 'dark' ? '/assets/logo-hell.svg' : '/assets/logo.svg';
    var b = document.getElementById('themeBtn');
    if (b) {
      b.setAttribute('aria-pressed', t === 'dark' ? 'true' : 'false');
      b.setAttribute('aria-label', t === 'dark' ? 'Hellen Modus einschalten' : 'Dunkelmodus einschalten');
      b.title = b.getAttribute('aria-label');
    }
  }
  apply(saved() || system());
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
  if (window.matchMedia) matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function (e) { if (!saved()) apply(e.matches ? 'dark' : 'light'); });
})();
