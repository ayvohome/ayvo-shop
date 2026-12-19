/* =====================================================================
   AYVO Team-Panel
   Alle Daten kommen vom Server. Der Server prüft bei JEDER Anfrage
   Sitzung + CSRF-Token. Ausblenden von Knöpfen ist hier nur Komfort.
   ===================================================================== */
(() => {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const eur = n => (+n || 0).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
  const dt = s => new Date(s).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' });
  const main = $('#main');
  const V = window.AyvoVisual; const has3D = V && V.supported();
  const STATUS = { draft: 'Entwurf', published: 'Veröffentlicht', archived: 'Archiviert' };
  const AVAIL = { in_stock: 'Verfügbar', preorder: 'Vorbestellbar', out_of_stock: 'Ausverkauft', coming_soon: 'Demnächst' };
  const VISUAL = { display: 'Smart-Home-Display', mini: 'Smart-Home-Display Mini', wallmount: 'Wandhalterung', stand: 'Standfuß', bundle: 'Set', none: 'Kein 3D-Bild' };
  const ORDER = { neu: 'Neu', bestaetigt: 'Bestätigt', in_bearbeitung: 'In Bearbeitung', versandbereit: 'Versandbereit', versendet: 'Versendet', abgeschlossen: 'Abgeschlossen', storniert: 'Storniert' };
  const PAY = { keine_zahlung: 'Keine Zahlung (Anfrage)', offen: 'Offen', bezahlt: 'Bezahlt', erstattet: 'Erstattet' };

  const ICONS = {"home": "<path d=\"M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z\"/>", "box": "<path d=\"M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z\"/><path d=\"M3 7.5 12 12l9-4.5M12 12v9\"/>", "plus": "<path d=\"M12 5v14M5 12h14\"/>", "layout": "<rect x=\"3\" y=\"4\" width=\"18\" height=\"16\" rx=\"2\"/><path d=\"M3 10h18M9 10v10\"/>", "tag": "<path d=\"M3 12V4h8l10 10-8 8z\"/><circle cx=\"7.5\" cy=\"8.5\" r=\"1.5\"/>", "sliders": "<path d=\"M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0\"/><circle cx=\"16\" cy=\"6\" r=\"2\"/><circle cx=\"10\" cy=\"12\" r=\"2\"/><circle cx=\"18\" cy=\"18\" r=\"2\"/>", "image": "<rect x=\"3\" y=\"4\" width=\"18\" height=\"16\" rx=\"2\"/><circle cx=\"9\" cy=\"10\" r=\"2\"/><path d=\"m21 16-5-5-9 9\"/>", "cart": "<path d=\"M6 7h15l-1.5 9h-12z\"/><path d=\"M6 7 5 3H2\"/><circle cx=\"9\" cy=\"20\" r=\"1.3\"/><circle cx=\"18\" cy=\"20\" r=\"1.3\"/>", "mail": "<rect x=\"3\" y=\"5\" width=\"18\" height=\"14\" rx=\"2\"/><path d=\"m3 7 9 6 9-6\"/>", "card": "<rect x=\"2.5\" y=\"5\" width=\"19\" height=\"14\" rx=\"2\"/><path d=\"M2.5 10h19M6 15h4\"/>", "gear": "<circle cx=\"12\" cy=\"12\" r=\"3\"/><path d=\"M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z\"/>", "lock": "<rect x=\"5\" y=\"11\" width=\"14\" height=\"10\" rx=\"2\"/><path d=\"M8 11V7a4 4 0 0 1 8 0v4\"/>"};
  const I = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[k]}</svg>`;
  /* ---------------- Server ---------------- */
  let csrf = '';
  const OFFLINE = 'Der AYVO-Server ist nicht erreichbar. Starte ihn mit Doppelklick auf start.bat, lass das schwarze Fenster offen und lade diese Seite dann neu.';
  const NO_SERVER = 'Diese Seite läuft nicht über den AYVO-Server (z. B. Live Server, GitHub Pages oder Datei direkt geöffnet). Starte start.bat und öffne http://localhost:3000/team.';
  async function api(path, { method = 'GET', body, raw, type } = {}) {
    const headers = {};
    if (body !== undefined && !raw) headers['Content-Type'] = 'application/json';
    if (type) headers['Content-Type'] = type;
    if (method !== 'GET') headers['X-AYVO-CSRF'] = csrf;
    let r;
    try { r = await fetch(path, { method, headers, credentials: 'same-origin', body: raw ? body : body !== undefined ? JSON.stringify(body) : undefined }); }
    catch { throw new Error(OFFLINE); }
    const isJson = (r.headers.get('content-type') || '').includes('application/json');
    if (!isJson && [404, 405, 501].includes(r.status)) throw new Error(NO_SERVER);
    const data = await r.json().catch(() => ({}));
    if (r.status === 401 && !path.endsWith('/login')) { showLogin(); throw new Error(data.error || 'Bitte melde dich an.'); }
    if (!r.ok) { const e = new Error(data.error || 'Fehler ' + r.status); e.status = r.status; throw e; }
    return data;
  }
  let tt;
  function toast(msg, bad) { const t = $('#toast'); t.textContent = msg; t.style.background = bad ? '#8a1c15' : ''; t.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('show'), bad ? 5000 : 2800); }
  /* E-Mail-Bestätigung: Status + Test-Mail. Der Resend-Schlüssel steht NIE im Browser,
     sondern in .env (Server) bzw. in den Netlify-Umgebungsvariablen. */
  const NF = '/.netlify/functions/bestellbestaetigung';
  /* Test-Mail über EmailJS mit Beispiel-Bestellung */
  async function emailjsTest(v, to) {
    const P = window.AyvoPricing; const win = P.deliveryWindow({ minDays: +$('#dmin').value || 0, maxDays: +$('#dmax').value || 0 }, $('#ld').value || null);
    const params = { to_email: to, to_name: 'Team', order_number: 'AY-TEST-00000', order_type: 'Anfrage', intro: 'das ist eine Test-Mail aus deinem Ayvo-Admin. So sieht die Bestätigung für Kunden aus.', items: '1 × AYVO Smart-Home-Display (Beispiel): 0,00 €', items_html: '<tr><td class="u-716b3d">1 × AYVO Smart-Home-Display (Beispiel)</td><td class="u-0c6ce6">0,00 €</td></tr>', shipping: 'kostenlos', total: '0,00 €', delivery: P.formatDelivery(win), address: 'Musterstraße 1, 12345 Musterstadt, Deutschland', gift: '', bank_info: '', reply_to: '', shop_name: 'Ayvo' };
    const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 10000);
    try {
      const r = await fetch('https://api.emailjs.com/api/v1.0/email/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctl.signal, body: JSON.stringify({ service_id: v.serviceId, template_id: v.templateId, user_id: v.publicKey, template_params: params }) });
      if (!r.ok) throw new Error((await r.text().catch(() => '')).slice(0, 140) || 'Fehler ' + r.status);
    } finally { clearTimeout(tm); }
  }

  async function mailStatus() {
    const box = $('#mailStat'); if (!box) return;
    const demo = !!window.AYVO_DEMO;
    let st = { active: false, reachable: true };
    try {
      if (demo) {
        if (!/^https?:$/.test(location.protocol)) st.reachable = false;
        else { const r = await fetch(NF, { cache: 'no-store' }); const ct = r.headers.get('content-type') || ''; if (r.ok && ct.includes('json')) st = { ...(await r.json()), reachable: true }; else st.reachable = false; }
      } else st = { ...(await api('/api/team/mail')), reachable: true };
    } catch { st.reachable = false; }
    const where = demo ? 'Netlify → Site configuration → Environment variables' : 'die Datei .env (danach Shop neu starten)';
    if (!st.active) { box.hidden = true; return; }
    box.hidden = false;
    box.innerHTML = st.active
      ? `<p><span class="pill published">E-Mail aktiv</span> Kunden bekommen nach der Bestellung automatisch eine Bestätigung.${st.copyTo ? ` Kopie an ${esc(st.copyTo)}.` : ''}</p>
         <p class="hint">Solange deine Domain bei Resend nicht bestätigt ist, kommen E-Mails nur an deine eigene Resend-Adresse an (Test-Modus).</p>
         <div class="u-5371db row">${demo ? '' : '<input class="u-c3b421 in" id="mtTo" type="email" placeholder="deine@email.de" aria-label="Test-Mail an">'}<button type="button" class="btn ghost sm" id="mtBtn">Test-Mail senden</button><span class="small" id="mtOut" role="status"></span></div>`
      : `<p><span class="pill draft">E-Mail aus</span> ${st.reachable ? `Trage <code>RESEND_API_KEY</code> und <code>MAIL_FROM</code> in ${where} ein.` : demo ? 'Die E-Mail-Funktion ist hier nicht erreichbar. Sie läuft nur, wenn die Seite über GitHub oder die Netlify-CLI veröffentlicht wurde (nicht per Drag &amp; Drop oder als Datei).' : 'Status konnte nicht geladen werden.'}</p>
         <p class="hint">Ohne E-Mail läuft alles normal weiter: Der Kunde sieht seine Bestätigung mit Lieferzeitraum auf der Danke-Seite. Anleitung: README, Abschnitt „E-Mail-Bestätigung“.</p>`;
    $('#mtBtn')?.addEventListener('click', e => busy(e.currentTarget, async () => {
      const out = $('#mtOut'); out.textContent = '';
      try {
        if (demo) { const r = await fetch(NF, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ test: true }) }); const j = await r.json(); if (!r.ok) throw new Error(j.error || 'Fehler'); out.textContent = `Gesendet an ${j.to}. Schau ins Postfach.`; }
        else { await api('/api/team/mail/test', { method: 'POST', body: { to: $('#mtTo').value.trim() } }); out.textContent = 'Gesendet. Schau ins Postfach.'; }
      } catch (err) { out.textContent = err.message; }
    }));
  }

  /* Automatische Status-E-Mails (Version 8.5): Einstellungen, Private Key, Test */
  async function autoMails() {
    const box = $('#amPanel'); if (!box) return;
    let st;
    try { st = await api('/api/team/automails'); } catch (e) { box.innerHTML = '<h2>Automatische E-Mails</h2><p class="small muted">Nur Inhaber und Admins können das einstellen.</p>'; return; }
    const kinds = Object.entries(st.kinds || {});
    const keyHint = s => s.privateKeyEnv ? 'steht in .env' : s.privateKeySet ? 'gespeichert – leer lassen' : 'aus EmailJS einfügen';
    const state = s => s.active
      ? `<span class="pill published">Aktiv</span> Läuft über ${s.via === 'resend' ? 'Resend (.env)' : 'EmailJS vom Server'}. Team-Nachrichten gehen an <b>${esc(s.teamAddress || '–')}</b>.`
      : `<span class="pill draft">Noch aus</span> Es fehlt: ${esc((s.missing || []).join(', ') || 'Versandweg')}.`;
    box.innerHTML = `<h2>Automatische E-Mails</h2>
      <p class="hint">Der Shop schreibt Kunden automatisch, wenn sich etwas tut: Zahlung angekommen, Zahlung hat nicht geklappt, versendet, storniert, Geld erstattet und bei Retouren. Das Team bekommt eine Nachricht bei neuen Bestellungen, Retouren und Kontakt-Nachrichten. Jede Mail geht pro Bestellung nur einmal raus und steht im Verlauf der Bestellung.</p>
      <p class="small" id="amState">${state(st)}</p>
      <h3 class="u-b7fcef">EmailJS-Status-Vorlage</h3>
      <p class="hint">Einmal einrichten: In EmailJS eine zweite Vorlage anlegen (Datei <code>emailjs-vorlage-status.html</code> im Shop-Ordner, Anleitung steht drin). Unter <b>Account → Security</b> den Haken bei <b>„Allow EmailJS API for non-browser applications“</b> setzen. Den <b>Private Key</b> findest du unter <b>Account → API Keys</b>. Er ist geheim und bleibt nur auf dem Server.</p>
      <div class="u-357df5 grid3">
        <div><label class="fl" for="amT">Template ID (Status)</label><input class="in" id="amT" value="${esc(st.statusTemplateId || '')}" placeholder="template_xxxxxxx" autocomplete="off" spellcheck="false"></div>
        <div><label class="fl" for="amK">Private Key</label><input class="in" id="amK" type="password" value="" placeholder="${keyHint(st)}" autocomplete="off" spellcheck="false"></div>
        <div><label class="fl" for="amE">Team-E-Mail (bekommt die Team-Nachrichten)</label><input class="in" id="amE" type="email" value="${esc(st.teamEmail || '')}" placeholder="${esc(st.teamAddress || 'team@ayvo-home.eu')}"></div></div>
      <h3 class="u-b7fcef">Welche Mails rausgehen</h3>
      ${kinds.map(([k, l]) => `<label class="fl"><input type="checkbox" data-am="${k}" ${st.on[k] ? 'checked' : ''}> ${esc(l)}</label>`).join('')}
      <div class="u-5371db row"><button type="button" class="btn primary sm" id="amSave">Speichern</button></div>
      <h3 class="u-b7fcef">Test</h3>
      <div class="u-000370 row"><select class="in" id="amKind" aria-label="Welche Mail testen">${kinds.map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select><input class="u-c3b421 in" id="amTo" type="email" placeholder="deine@email.de" aria-label="Test-Mail an"><button type="button" class="btn ghost sm" id="amTest">Test-Mail senden</button></div>
      <p class="small" id="amOut" role="status"></p>`;
    $('#amSave').addEventListener('click', e => busy(e.currentTarget, async () => {
      const key = $('#amK').value.trim();
      const on = {}; box.querySelectorAll('[data-am]').forEach(c => { on[c.dataset.am] = c.checked; });
      const s2 = await api('/api/team/automails', { method: 'PUT', body: { statusTemplateId: $('#amT').value.trim(), teamEmail: $('#amE').value.trim(), on, ...(key ? { privateKey: key } : {}) } });
      $('#amK').value = ''; $('#amK').placeholder = keyHint(s2);
      $('#amState').innerHTML = state(s2); toast('Automatische E-Mails gespeichert.');
    }));
    $('#amTest').addEventListener('click', e => busy(e.currentTarget, async () => {
      const out = $('#amOut'); out.textContent = '';
      try { await api('/api/team/automails/test', { method: 'POST', body: { kind: $('#amKind').value, to: $('#amTo').value.trim() } }); out.textContent = 'Gesendet! Schau ins Postfach (auch Spam).'; }
      catch (err) { out.textContent = err.message; }
    }));
  }


  async function busy(btn, fn) {
    if (btn.disabled) return; const txt = btn.innerHTML; btn.disabled = true; btn.innerHTML = '<span class="spin"></span> ' + txt;
    try { return await fn(); } catch (e) { toast(e.message, true); } finally { btn.disabled = false; btn.innerHTML = txt; }
  }

  /* ---------------- Anmeldung ---------------- */
  function show(id) { ['login', 'forcePw', 'shell'].forEach(x => { $('#' + x).hidden = x !== id; }); }
  function showLogin() { show('login'); setTimeout(() => $('#pw').focus(), 30); }
  let me = null;
  async function boot() {
    me = await api('/api/team/me');
    if (!me.loggedIn) { showLogin(); if (!me.setupDone) $('#loginErr').textContent = 'Der Team-Zugang ist noch nicht eingerichtet. Trage INITIAL_TEAM_PASSWORD in die Datei .env ein und starte den Server neu (siehe README).'; return; }
    csrf = me.csrf;
    if (me.mustChangePassword) { show('forcePw'); $('#fCur').focus(); return; }
    // 8.8: vom Team-Login der Wartungsseite zurück in den Shop
    const weiter = new URLSearchParams(location.search).get('weiter');
    if (weiter && /^\/(?![\/\\])[\w\-\/.?=&]*$/.test(weiter)) { location.href = weiter; return; }
    show('shell'); window.AyvoTeamExtras?.boot?.(me); route();
  }
  $('#loginForm').addEventListener('submit', e => {
    e.preventDefault();
    busy($('#loginBtn'), async () => {
      $('#loginErr').textContent = '';
      try { const r = await api('/api/team/login', { method: 'POST', body: { password: $('#pw').value, username: $('#un')?.value.trim() || '' } }); $('#pw').value = ''; csrf = r.csrf; await boot(); }
      catch (err) { $('#loginErr').textContent = err.message; $('#pw').select(); }
    });
  });
  $('#forceForm').addEventListener('submit', async e => {
    e.preventDefault(); $('#forceErr').textContent = '';
    try {
      await api('/api/team/password', { method: 'POST', body: { current: $('#fCur').value, next: $('#fNew').value, confirm: $('#fConf').value } });
      ['fCur', 'fNew', 'fConf'].forEach(id => { $('#' + id).value = ''; });
      toast('Passwort geändert. Willkommen!'); await boot();
    } catch (err) { $('#forceErr').textContent = err.message; }
  });
  async function logout() { try { await api('/api/team/logout', { method: 'POST' }); } catch { } csrf = ''; showLogin(); toast('Abgemeldet.'); }
  $('#logout').addEventListener('click', logout);
  $('#forceLogout').addEventListener('click', logout);
  $('#sideToggle').addEventListener('click', () => { const o = $('#side').classList.toggle('open'); $('#sideToggle').setAttribute('aria-expanded', String(o)); });

  /* ---------------- Router ---------------- */
  let leaveGuard = null;
  let lastHash = location.hash;
  window.addEventListener('hashchange', () => {
    // Bugfix 6.1: „Abbrechen“ beim Verlassen setzt die Adresse zurück (sonst passt Menü/URL nicht mehr zur Seite)
    if (leaveGuard && !leaveGuard()) { history.replaceState(null, '', lastHash || '#/'); return; }
    lastHash = location.hash; leaveGuard = null; route();
  });
  window.addEventListener('beforeunload', e => { if (leaveGuard && dirty) { e.preventDefault(); e.returnValue = ''; } });
  let dirty = false;
  async function route() {
    $('#side').classList.remove('open');
    const h = location.hash.replace(/^#\/?/, '');
    const [a, b] = h.split('/');
    $$('#sideNav a').forEach(x => x.toggleAttribute('aria-current', x.dataset.nav === (a.split('?')[0] === 'bestellungen' ? 'bestellungen' : a === 'produkt' ? (b === 'neu' ? 'neu' : 'produkte') : a === 'bestellung' ? 'bestellungen' : a || '')));
    main.innerHTML = '<div class="u-ad312a skel"></div>';
    refreshCounts();
    try {
      if (!a) await pDashboard();
      else if (a === 'produkte') await pProducts();
      else if (a === 'produkt') await pEditor(b);
      else if (a === 'kategorien') await pCategories();
      else if (a === 'startseite') await pHome();
      else if (a === 'zahlung') await pPayment();
      else if (a === 'konfigurator') await pConfigList();
      else if (a === 'bestellungen') await pOrders();
      else if (a === 'bestellung') await pOrder(b);
      else if (a === 'nachrichten') await pMessages();
      else if (a === 'medien') await pMedia();
      else if (a === 'einstellungen') await pSettings();
      else if (a === 'sicherheit') await pSecurity();
      else if (window.AyvoTeamExtras && window.AyvoTeamExtras.pages[a]) await window.AyvoTeamExtras.pages[a](b);
      else main.innerHTML = '<h1>Nicht gefunden</h1>';
      await window.AyvoTeamExtras?.after?.(a, b);
    } catch (e) { if (e.status !== 401) main.innerHTML = `<div class="panel"><h2>Fehler</h2><p>${esc(e.message)}</p></div>`; }
    main.focus({ preventScroll: true }); window.scrollTo(0, 0);
  }
  const go = h => { location.hash = h; };

  /* Bild eines Produkts (echtes Foto oder 3D-Bild) */
  function thumb(p, w = 320, h = 240) {
    if (p.imageUrls?.[0]) return `<img src="${esc(p.imageUrls[0])}" alt="">`;
    if (has3D && p.visual && p.visual !== 'none') {
      const body = p.groups.find(g => g.visualRole === 'body')?.options.find(o => o.isDefault)?.hex || '#ecebe6';
      return `<img src="${V.render(p.visual, { body, mount: p.visual === 'display' ? 'wall' : p.visual === 'bundle' ? 'stand' : 'none' }, w, h)}" alt="">`;
    }
    return '<img alt="">';
  }

  /* =====================================================================
     ÜBERSICHT
     ===================================================================== */
  /* Zähler im Menü (neue Bestellungen, offene Zahlungen, ungelesene Nachrichten) */
  let countsAt = 0;
  async function refreshCounts(force) {
    if (!force && Date.now() - countsAt < 4000) return; countsAt = Date.now();
    try {
      const d = await api('/api/team/dashboard');
      const set = (k, n, title) => { const el = $(`[data-count="${k}"]`); if (!el) return; el.hidden = !n; el.textContent = n; el.title = title; };
      set('orders', d.newOrders, `${d.newOrders} neue Bestellung(en)`); set('messages', d.unreadMessages, `${d.unreadMessages} ungelesen`); set('payments', d.openPayments, `${d.openPayments} offene Zahlung(en)`);
    } catch { }
  }
  const payPill = o => `<span class="pill ${o.paymentStatus}">${PAY[o.paymentStatus]}</span>`;

  async function pDashboard() {
    const [d, s, media, pay] = await Promise.all([api('/api/team/dashboard'), api('/api/team/settings'), api('/api/team/media'), api('/api/team/payment')]);
    const legalOpen = Object.values(s.legal).filter(t => /^\[Platzhalter/.test(t)).length;
    const hour = new Date().getHours();
    const todo = [
      [d.newOrders, 'neue Bestellung' + (d.newOrders === 1 ? '' : 'en'), 'Ansehen und bestätigen', '#/bestellungen', 'cart'],
      [d.openPayments, 'offene Zahlung' + (d.openPayments === 1 ? '' : 'en'), `${eur(d.openAmount)} warten auf Überweisung`, '#/bestellungen?pay=offen', 'card'],
      [d.unreadMessages, 'ungelesene Nachricht' + (d.unreadMessages === 1 ? '' : 'en'), 'Aus dem Kontaktformular', '#/nachrichten', 'mail'],
    ];
    const open = todo.filter(x => x[0]);
    main.innerHTML = `
      <div class="head"><div><h1>${hour < 11 ? 'Guten Morgen' : hour < 18 ? 'Hallo' : 'Guten Abend'}.</h1><p class="muted">Das ist heute im AYVO Shop los.</p></div>
        <div class="row"><a class="btn ghost sm" href="/" target="_blank" rel="noopener">Shop ansehen ↗</a><a class="btn primary sm" href="#/produkt/neu">+ Neues Produkt</a></div></div>
      <section aria-labelledby="todoH"><h2 class="sec-h" id="todoH">Zu erledigen</h2>
        ${open.length ? `<div class="todo">${open.map(([n, t, sub, href, ic]) => `<a class="todo-item" href="${href}">${I(ic)}<b>${n}</b><span>${t}<small>${sub}</small></span><i aria-hidden="true">→</i></a>`).join('')}</div>`
          : '<div class="panel calm"><p><b>Alles erledigt.</b> <span class="muted">Keine neuen Bestellungen, Zahlungen oder Nachrichten.</span></p></div>'}
      </section>
      <section aria-labelledby="kpiH"><h2 class="sec-h" id="kpiH">Zahlen</h2>
      <div class="kpis">
        <div class="kpi"><b>${d.orders}</b><span>Bestellungen & Anfragen</span></div>
        <div class="kpi"><b>${eur(d.paid)}</b><span>Bezahlt (bestätigt)</span></div>
        <div class="kpi"><b>${eur(d.openAmount)}</b><span>Zahlung offen</span></div>
        <div class="kpi"><b>${d.published}</b><span>Produkte online · ${d.drafts} Entwürfe</span></div>
      </div></section>
      <div class="grid2">
        <div class="panel"><h2>Neueste Bestellungen <a class="small" href="#/bestellungen">Alle</a></h2>
          ${d.recentOrders.length ? `<table class="t"><thead><tr><th>Nr.</th><th>Summe</th><th>Zahlung</th><th>Status</th></tr></thead>${d.recentOrders.map(o => `<tr><td><a href="#/bestellung/${o.id}">${esc(o.number)}</a><div class="small muted">${dt(o.createdAt)} · ${esc(o.name)}</div></td><td>${eur(o.total)}</td><td>${payPill(o)}</td><td><span class="pill ${o.status}">${ORDER[o.status]}</span></td></tr>`).join('')}</table>` : '<p class="muted">Noch keine Bestellungen. Sobald jemand im Shop bestellt oder anfragt, erscheint es hier.</p>'}
        </div>
        <div class="panel"><h2>Vor dem Verkaufsstart</h2><ul class="checklist">
          ${[[true, 'Start-Passwort geändert'], [legalOpen === 0, `Rechtstexte ergänzt${legalOpen ? ` (${legalOpen} Platzhalter offen)` : ''}`, '#/einstellungen'],
            [media.length > 0, 'Echte Produktbilder hochgeladen', '#/medien'], [d.devProducts === 0, `Beispieldaten ersetzt${d.devProducts ? ` (${d.devProducts} Produkte markiert)` : ''}`, '#/produkte'],
            [!/Platzhalter/.test(s.contact.email), 'Kontaktdaten eingetragen', '#/einstellungen'],
            [pay.available.includes('vorkasse'), `Zahlung eingerichtet${pay.available.includes('vorkasse') ? ' (Vorkasse aktiv)' : ' (nur Anfragen)'}`, '#/zahlung']]
            .map(([ok, t, l]) => `<li><i class="${ok ? 'y' : 'n'}">${ok ? '✓' : '!'}</i>${l && !ok ? `<a href="${l}">${t}</a>` : t}</li>`).join('')}
        </ul>
        <p class="u-002535 small muted">Kunden können zahlen mit: <b>${esc(d.paymentAvailable.join(', '))}</b></p></div>
      </div>
      ${d.lowStock.length ? `<div class="panel"><h2>Niedriger Lagerbestand</h2>${d.lowStock.map(x => `<p><a href="#/produkt/${x.id}">${esc(x.name)}</a> – noch ${x.stock}</p>`).join('')}</div>` : ''}`;
  }

  /* =====================================================================
     ZAHLUNG – Zahlungsarten, Bankdaten, Schlüssel
     ===================================================================== */
  async function pPayment() {
    let v = await api('/api/team/payment');
    const c = JSON.parse(JSON.stringify(v.config));
    const ST = { aus: ['Aus', ''], unvollstaendig: ['Unvollständig', 'warn'], vorbereitet: ['Vorbereitet', 'warn'], aktiv: ['Aktiv', 'ok'] };
    const st = k => `<span class="pill ${ST[v.status[k].state][1]}">${ST[v.status[k].state][0]}</span>`;
    const sec = (prov, key, label, ph) => { const m = v.secrets[prov][key]; return `<div class="full"><label class="fl" for="s-${prov}-${key}">${label} <span class="muted">(geheim – wird nur auf dem Server gespeichert)</span></label>
      <input class="in" id="s-${prov}-${key}" type="password" autocomplete="off" spellcheck="false" placeholder="${m.set ? `Gespeichert (${m.hint}) – leer lassen = unverändert` : ph}">
      ${m.set ? `<label class="small"><input type="checkbox" id="c-${prov}-${key}"> Gespeicherten Schlüssel löschen</label>` : ''}</div>`; };
    const sw = (k) => `<label class="switch"><input type="checkbox" data-en="${k}" ${c[k].enabled ? 'checked' : ''}><span aria-hidden="true"></span><b>${c[k].enabled ? 'An' : 'Aus'}</b></label>`;
    main.innerHTML = `<div class="head"><div><h1>Zahlung</h1><p class="muted">Lege fest, wie Kunden bezahlen. Geheime Schlüssel werden nie im Browser angezeigt.</p></div></div>
      <div class="panel calm" role="status"><p>Kunden sehen an der Kasse gerade: <b>${v.available.map(k => esc(v.status[k].label)).join(' · ')}</b></p></div>
      <div class="pay-grid">
        <section class="panel pay-card"><div class="pay-h"><div><h2>Unverbindliche Anfrage</h2><p class="muted small">${esc(v.status.anfrage.hint)}</p></div>${sw('anfrage')}</div>
          <p class="state">${st('anfrage')} ${esc(v.status.anfrage.text)}</p></section>

        <section class="panel pay-card"><div class="pay-h"><div><h2>Vorkasse (Überweisung)</h2><p class="muted small">${esc(v.status.vorkasse.hint)}</p></div>${sw('vorkasse')}</div>
          <p class="state">${st('vorkasse')} ${esc(v.status.vorkasse.text)}</p>
          <div class="grid2">
            <div class="full"><label class="fl" for="vk-h">Kontoinhaber *</label><input class="in" id="vk-h" value="${esc(c.vorkasse.accountHolder)}" maxlength="120" placeholder="z. B. AYVO GmbH"></div>
            <div class="full"><label class="fl" for="vk-i">IBAN *</label><input class="in mono" id="vk-i" value="${esc(c.vorkasse.iban.replace(/(.{4})/g, '$1 ').trim())}" maxlength="42" placeholder="DE00 0000 0000 0000 0000 00" spellcheck="false"><p class="hint" id="ibanHint"></p></div>
            <div><label class="fl" for="vk-b">BIC</label><input class="in mono" id="vk-b" value="${esc(c.vorkasse.bic)}" maxlength="11" spellcheck="false"></div>
            <div><label class="fl" for="vk-n">Bank</label><input class="in" id="vk-n" value="${esc(c.vorkasse.bankName)}" maxlength="80"></div>
            <div><label class="fl" for="vk-d">Zahlungsfrist (Tage)</label><input class="in" id="vk-d" type="number" min="1" max="60" value="${c.vorkasse.days}"></div>
          </div>
          <p class="hint">Diese Bankdaten sieht der Kunde nach der Bestellung. Sobald das Geld da ist: Bestellung öffnen → „Zahlung eingegangen“.</p></section>

        <section class="panel pay-card pay-mollie"><div class="pay-h"><div><h2>Mollie <span class="u-8b6852 pill ok">neu</span></h2><p class="muted small">PayPal, Kreditkarte, Apple Pay, Klarna, SEPA – Kunde bezahlt auf der sicheren Mollie-Seite.</p></div>${sw('mollie')}</div>
          <p class="state">${st('mollie')} ${esc(v.status.mollie.text)}</p>
          <div class="grid2">
            <div class="full"><label class="fl">Art der Anbindung</label>
              <label class="radio-line"><input type="radio" name="ml-mode" value="api" ${c.mollie.mode !== 'link' ? 'checked' : ''}> <span><b>Automatisch (empfohlen)</b> – genauer Betrag, Status „bezahlt“ kommt automatisch. Braucht den geheimen API-Key ${window.AYVO_DEMO ? 'in Netlify (siehe unten)' : 'auf dem Server'}.</span></label>
              <label class="radio-line"><input type="radio" name="ml-mode" value="link" ${c.mollie.mode === 'link' ? 'checked' : ''}> <span><b>Einfacher Zahlungslink</b> – ohne Schlüssel. Kunde tippt den Betrag selbst ein, du prüfst die Zahlung von Hand.</span></label></div>
            <div class="full" id="ml-linkbox"><label class="fl" for="ml-l">Mollie-Zahlungslink (wiederverwendbar, „Kunde legt Betrag fest“)</label><input class="in mono" id="ml-l" value="${esc(c.mollie.link || '')}" placeholder="https://payment-links.mollie.com/payment/…" spellcheck="false"><p class="hint">In Mollie: Zahlungslinks → Neuer Link → Betrag: „Kunde legt den Preis fest“ → wiederverwendbar → Link kopieren.</p></div>
            <div class="full"><label class="fl" for="ml-t">Text für Kunden (welche Zahlarten)</label><input class="in" id="ml-t" value="${esc(c.mollie.methods || '')}" maxlength="120"></div>
            ${window.AYVO_DEMO ? `<div class="full mollie-help"><p><b>So kommt der API-Key sicher zu Netlify</b> (der Key darf nie in den Website-Code):</p><ol class="small"><li>Bei <b>mollie.com</b> anmelden → Entwickler → API-Schlüssel → <b>Test-API-Key</b> kopieren (beginnt mit <code>test_</code>).</li><li>In <b>Netlify</b>: deine Seite → <b>Project configuration → Environment variables → Add a variable</b>.</li><li>Key: <code>MOLLIE_API_KEY</code> · Value: dein Key → <b>Create variable</b>.</li><li>Die Seite einmal <b>neu veröffentlichen</b>. <b>Wichtig:</b> Die Mollie-Funktion läuft nur, wenn Netlify die Seite <b>über GitHub</b> baut – reines Drag &amp; Drop baut keine Funktionen (Anleitung: README, „Mollie auf Netlify“). Ohne GitHub: oben „Einfacher Zahlungslink“ nehmen.</li><li>Hier auf <b>„Verbindung testen“</b> klicken. Klappt das, Mollie einschalten und speichern.</li></ol><button type="button" class="btn ghost sm" id="mlTest">Verbindung testen</button> <span class="small" id="mlTestRes" role="status"></span><p class="hint">Später für echtes Geld: in Mollie den <b>Live-Key</b> (<code>live_…</code>) nehmen und in Netlify austauschen.</p></div>`
              : location.protocol === 'file:' ? '<p class="full hint bad">In der HTML-Datei gibt es keinen Server – hier geht nur „Einfacher Zahlungslink“.</p>'
              : sec('mollie', 'apiKey', 'Mollie API-Key', 'test_… oder live_…')}
          </div></section>

        <section class="panel pay-card"><div class="pay-h"><div><h2>Stripe</h2><p class="muted small">Karte, Apple Pay, Google Pay. ${esc(v.status.stripe.hint)}</p></div>${sw('stripe')}</div>
          <p class="state">${st('stripe')} ${esc(v.status.stripe.text)}</p>
          <div class="grid2">
            <div><label class="fl" for="st-m">Modus</label><select class="in" id="st-m"><option value="test" ${c.stripe.mode === 'test' ? 'selected' : ''}>Test</option><option value="live" ${c.stripe.mode === 'live' ? 'selected' : ''}>Live (echtes Geld)</option></select></div>
            <div><label class="fl" for="st-p">Publishable Key</label><input class="in mono" id="st-p" value="${esc(c.stripe.publishableKey)}" placeholder="pk_test_…" spellcheck="false"></div>
            ${sec('stripe', 'secretKey', 'Secret Key', 'sk_test_…')}
            ${sec('stripe', 'webhookSecret', 'Webhook-Secret', 'whsec_…')}
          </div></section>

        <section class="panel pay-card"><div class="pay-h"><div><h2>PayPal</h2><p class="muted small">${esc(v.status.paypal.hint)}</p></div>${sw('paypal')}</div>
          <p class="state">${st('paypal')} ${esc(v.status.paypal.text)}</p>
          <div class="grid2">
            <div><label class="fl" for="pp-m">Modus</label><select class="in" id="pp-m"><option value="sandbox" ${c.paypal.mode === 'sandbox' ? 'selected' : ''}>Sandbox (Test)</option><option value="live" ${c.paypal.mode === 'live' ? 'selected' : ''}>Live (echtes Geld)</option></select></div>
            <div><label class="fl" for="pp-c">Client-ID</label><input class="in mono" id="pp-c" value="${esc(c.paypal.clientId)}" spellcheck="false"></div>
            ${sec('paypal', 'secret', 'Secret', 'PayPal Secret')}
          </div></section>
      </div>
      <div class="panel calm"><p class="small"><b>Ehrlich:</b> Stripe und PayPal sind vorbereitet – die Schlüssel werden sicher gespeichert, aber die eigentliche Anbindung (Bezahlseite + Rückmeldung „bezahlt“) muss noch programmiert werden. Bis dahin bekommen Kunden diese Optionen nicht angezeigt, und keine Zahlung wird automatisch als „bezahlt“ markiert. Details im README, Abschnitt „Zahlung“.</p></div>
      <div class="savebar"><span class="u-6129ef muted small" id="pDirty"></span><button type="button" class="btn primary" id="pSave">Zahlung speichern</button></div>`;
    dirty = false; leaveGuard = () => !dirty || confirm('Es gibt ungespeicherte Änderungen. Trotzdem verlassen?');
    main.addEventListener('input', function onIn() { const d = $('#pDirty'); if (!d) return main.removeEventListener('input', onIn); dirty = true; d.textContent = 'Ungespeicherte Änderungen'; });
    $$('[data-en]').forEach(x => x.addEventListener('change', () => { x.parentElement.querySelector('b').textContent = x.checked ? 'An' : 'Aus'; }));
    const ibanOk = s => { s = s.replace(/\s+/g, '').toUpperCase(); if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s)) return false; const r = (s.slice(4) + s.slice(0, 4)).replace(/[A-Z]/g, ch => String(ch.charCodeAt(0) - 55)); let m = 0; for (const ch of r) m = (m * 10 + +ch) % 97; return m === 1; };
    const checkIban = () => { const val = $('#vk-i').value.trim(); const h = $('#ibanHint'); h.textContent = !val ? '' : ibanOk(val) ? '✓ IBAN sieht gültig aus' : 'Diese IBAN ist ungültig (Prüfziffer stimmt nicht).'; h.className = 'hint ' + (!val ? '' : ibanOk(val) ? 'good' : 'bad'); };
    $('#vk-i').addEventListener('input', checkIban); checkIban();
    const mlMode = () => $('input[name=ml-mode]:checked')?.value || 'api';
    const mlShow = () => { $('#ml-linkbox').hidden = mlMode() !== 'link'; }; mlShow();
    $$('input[name=ml-mode]').forEach(r => r.addEventListener('change', mlShow));
    $('#mlTest')?.addEventListener('click', async () => {
      const out = $('#mlTestRes'); out.textContent = 'Prüfe …';
      try { const r = await fetch('/.netlify/functions/mollie?check=1'); const ct = r.headers.get('content-type') || ''; if (!ct.includes('json')) throw new Error('Die Mollie-Funktion läuft noch nicht auf Netlify (siehe README, „Mollie“ – Netlify mit GitHub verbinden).'); const j = await r.json();
        out.className = 'small ' + (j.ok ? 'good' : 'bad'); out.textContent = j.ok ? `✓ Verbunden (${j.mode === 'live' ? 'LIVE – echtes Geld' : 'Testmodus'}). Jetzt Mollie einschalten und speichern.` : (j.error || 'Kein API-Key in Netlify gefunden.'); }
      catch (err) { out.className = 'small bad'; out.textContent = err.message; }
    });
    $('#pSave').addEventListener('click', e => busy(e.currentTarget, async () => {
      const en = k => $(`[data-en="${k}"]`).checked;
      const secrets = { stripe: { secretKey: $('#s-stripe-secretKey').value, webhookSecret: $('#s-stripe-webhookSecret').value }, paypal: { secret: $('#s-paypal-secret').value }, mollie: { apiKey: $('#s-mollie-apiKey')?.value || '' } };
      const clear = { stripe: { secretKey: !!$('#c-stripe-secretKey')?.checked, webhookSecret: !!$('#c-stripe-webhookSecret')?.checked }, paypal: { secret: !!$('#c-paypal-secret')?.checked }, mollie: { apiKey: !!$('#c-mollie-apiKey')?.checked } };
      try {
        await api('/api/team/payment', { method: 'PUT', body: {
          anfrage: { enabled: en('anfrage') },
          vorkasse: { enabled: en('vorkasse'), accountHolder: $('#vk-h').value, iban: $('#vk-i').value, bic: $('#vk-b').value, bankName: $('#vk-n').value, days: +$('#vk-d').value || 7 },
          stripe: { enabled: en('stripe'), mode: $('#st-m').value, publishableKey: $('#st-p').value.trim() },
          paypal: { enabled: en('paypal'), mode: $('#pp-m').value, clientId: $('#pp-c').value.trim() },
          mollie: { enabled: en('mollie'), mode: mlMode(), link: $('#ml-l').value.trim(), methods: $('#ml-t').value.trim() },
          secrets, clear } });
        dirty = false; toast('Zahlung gespeichert.'); refreshCounts(true); pPayment();
      } catch (err) { toast(err.message, true); }
    }));
  }

  /* =====================================================================
     PRODUKTE
     ===================================================================== */
  async function pProducts() {
    const [products, cats] = await Promise.all([api('/api/team/products'), api('/api/team/categories')]);
    const catName = id => cats.find(c => c.id === id)?.name || '–';
    main.innerHTML = `
      <div class="head"><div><h1>Produkte</h1><p class="muted">${products.length} Produkte</p></div><a class="btn primary sm" href="#/produkt/neu">+ Neues Produkt</a></div>
      <div class="toolbar"><input class="in" id="q" type="search" placeholder="Suchen …" aria-label="Produkte suchen">
        <select class="in" id="fs" aria-label="Status"><option value="">Alle Status</option>${Object.entries(STATUS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
        <select class="in" id="fc" aria-label="Kategorie"><option value="">Alle Kategorien</option>${cats.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></div>
      <div class="panel tw"><table class="t"><thead><tr><th></th><th>Produkt</th><th>Kategorie</th><th>Preis</th><th>Status</th><th>Verfügbarkeit</th><th>Geändert</th><th></th></tr></thead><tbody id="rows"></tbody></table></div>`;
    const draw = () => {
      const q = $('#q').value.toLowerCase(), fs = $('#fs').value, fc = $('#fc').value;
      const list = products.filter(p => (!q || (p.name + ' ' + p.sku + ' ' + p.short).toLowerCase().includes(q)) && (!fs || p.status === fs) && (!fc || p.categoryId === fc));
      $('#rows').innerHTML = list.map(p => `<tr>
        <td>${thumb(p)}</td>
        <td><a href="#/produkt/${p.id}"><b>${esc(p.name)}</b></a>${p.devData ? ' <span class="pill">Beispieldaten</span>' : ''}<div class="small muted">/${esc(p.slug)}</div></td>
        <td>${esc(catName(p.categoryId))}</td><td>${eur(p.price)}</td>
        <td><span class="pill ${p.status}">${STATUS[p.status]}</span></td>
        <td>${AVAIL[p.availability]}${p.stock != null ? ` <span class="small muted">(${p.stock})</span>` : ''}</td>
        <td class="small muted">${dt(p.updatedAt)}</td>
        <td class="u-4ddbe9"><a class="btn ghost sm" href="#/produkt/${p.id}">Bearbeiten</a> <button class="btn ghost sm" data-dup="${p.id}">Duplizieren</button></td></tr>`).join('') || '<tr><td colspan="8" class="muted">Keine Produkte gefunden.</td></tr>';
      $$('[data-dup]').forEach(b => b.addEventListener('click', () => busy(b, async () => { const c = await api(`/api/team/products/${b.dataset.dup}/duplicate`, { method: 'POST' }); toast('Kopie als Entwurf angelegt.'); go('/produkt/' + c.id); })));
    };
    ['q', 'fs', 'fc'].forEach(id => $('#' + id).addEventListener('input', draw));
    draw();
  }

  /* ---------------- Produkt-Editor ---------------- */
  const blankProduct = () => ({ name: '', slug: '', short: '', description: '', price: 0, comparePrice: null, categoryId: null, status: 'draft', availability: 'in_stock', stock: null, sku: '', visual: 'none', features: [], specs: [], inBox: [], faq: [], related: [], images: [], groups: [], seoTitle: '', seoDescription: '', devData: false });
  async function pEditor(id, focusSection) {
    const isNew = id === 'neu';
    const [cats, all, media] = await Promise.all([api('/api/team/categories'), api('/api/team/products'), api('/api/team/media')]);
    let p = isNew ? blankProduct() : await api('/api/team/products/' + id);
    p = JSON.parse(JSON.stringify(p));
    dirty = false;
    leaveGuard = () => !dirty || confirm('Es gibt ungespeicherte Änderungen. Trotzdem verlassen?');
    const mediaUrl = mid => media.find(m => m.id === mid)?.url;
    const others = all.filter(x => x.id !== p.id);
    const SECS = [['allg', '1. Allgemein'], ['besch', '2. Beschreibung'], ['preis', '3. Preis & Verfügbarkeit'], ['bilder', '4. Bilder & Medien'], ['kat', '5. Kategorie'], ['merk', '6. Merkmale'], ['tech', '7. Technische Daten'], ['var', '8. Varianten'], ['konf', '9. Konfigurator'], ['seo', '10. SEO'], ['status', '11. Veröffentlichung']];

    main.innerHTML = `
      <div class="head"><div><p class="small"><a href="#/produkte">← Produkte</a></p><h1>${isNew ? 'Neues Produkt' : esc(p.name)}</h1>${!isNew ? `<p class="muted small">Status: <span class="pill ${p.status}">${STATUS[p.status]}</span> · zuletzt geändert ${dt(p.updatedAt)}</p>` : ''}</div>
        ${!isNew ? `<div class="row"><a class="btn ghost sm" target="_blank" rel="noopener" href="/produkt/${esc(p.slug)}${p.status !== 'published' ? '?vorschau=1' : ''}">Vorschau ↗</a><button class="btn ghost sm" id="dup">Duplizieren</button><button class="u-12f507 btn ghost sm" id="del">Löschen</button></div>` : ''}</div>
      <div class="editor">
        <nav class="toc" aria-label="Abschnitte">${SECS.map(([k, t]) => `<a href="#" data-sec="${k}">${t}</a>`).join('')}</nav>
        <form id="ed" novalidate>
          <section class="panel sec" id="s-allg"><h2>1. Allgemeine Informationen</h2>
            <div class="grid2">
              <div class="full"><label class="fl" for="e-name">Produktname *</label><input class="in" id="e-name" data-k="name" maxlength="120" required></div>
              <div><label class="fl" for="e-slug">URL-Slug</label><input class="in" id="e-slug" data-k="slug" maxlength="80"><p class="hint">Wird automatisch aus dem Namen erzeugt. Shop-Adresse: /produkt/<b id="slugPrev"></b></p></div>
              <div><label class="fl" for="e-sku">SKU / Artikelnummer</label><input class="in" id="e-sku" data-k="sku" maxlength="60"></div>
              <div class="full"><label class="fl" for="e-short">Kurzbeschreibung</label><input class="in" id="e-short" data-k="short" maxlength="200"></div>
              <div><label class="fl" for="e-visual">3D-Bild</label><select class="in" id="e-visual" data-k="visual">${Object.entries(VISUAL).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select><p class="hint">Wird nur gezeigt, solange keine echten Fotos hochgeladen sind.</p></div>
              <div><label class="fl"><input type="checkbox" data-k="devData" class="u-487b71">Als Beispieldaten kennzeichnen</label><p class="hint">Zeigt im Shop den Hinweis „Beispieldaten“.</p></div>
            </div></section>
          <section class="panel sec" id="s-besch"><h2>2. Beschreibung</h2>
            <label class="fl" for="e-desc">Ausführliche Beschreibung</label><textarea class="in" id="e-desc" data-k="description" rows="8" maxlength="8000"></textarea>
            <p class="hint">Absätze mit einer Leerzeile trennen. Keine unbestätigten Funktionen versprechen.</p></section>
          <section class="panel sec" id="s-preis"><h2>3. Preis und Verfügbarkeit</h2>
            <div class="grid3">
              <div><label class="fl" for="e-price">Basispreis (€, inkl. MwSt.) *</label><input class="in" id="e-price" type="number" step="0.01" min="0" data-k="price"></div>
              <div><label class="fl" for="e-cmp">Alter Preis für Sale (€)</label><input class="in" id="e-cmp" type="number" step="0.01" min="0" data-k="comparePrice" placeholder="optional – wird durchgestrichen"><p class="hint">Nur eintragen, wenn der Preis gesenkt ist. Pflicht (Preisangabenverordnung): der alte Preis muss der niedrigste Preis der letzten 30 Tage sein.</p></div>
              <div><label class="fl" for="e-avail">Verfügbarkeit</label><select class="in" id="e-avail" data-k="availability">${Object.entries(AVAIL).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
              <div><label class="fl"><input type="checkbox" id="e-track" class="u-487b71">Lagerbestand verwalten</label><input class="in" id="e-stock" type="number" min="0" step="1" placeholder="Stück" aria-label="Lagerbestand"></div>
            </div><p class="hint">Währung: EUR. Endpreis im Shop = Basispreis + gewählte Aufpreise.</p></section>
          <section class="panel sec" id="s-bilder"><h2>4. Bilder und Medien</h2>
            <div class="imgs" id="imgList"></div>
            <div class="u-553a64 row"><label class="u-b202c6 btn ghost sm">Bilder hochladen<input type="file" id="upl" accept="image/jpeg,image/png,image/webp" multiple hidden></label><button type="button" class="btn ghost sm" id="pick">Aus Mediathek wählen</button></div>
            <p class="hint">Das erste Bild ist das Hauptbild. JPG, PNG oder WebP, max. 8 MB. Große Bilder werden vor dem Hochladen verkleinert. Bitte nur Bilder, die wirklich dieses Produkt zeigen.</p></section>
          <section class="panel sec" id="s-kat"><h2>5. Kategorie</h2>
            <select class="u-0894cd in" id="e-cat" data-k="categoryId"><option value="">Keine Kategorie</option>${cats.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select>
            <p class="hint"><a href="#/kategorien">Kategorien verwalten</a></p></section>
          <section class="panel sec" id="s-merk"><h2>6. Merkmale</h2><div id="featList"></div><button type="button" class="u-5371db btn ghost sm" data-add="features">+ Merkmal</button>
            <h2 class="u-b89a77">Lieferumfang</h2><div id="boxList"></div><button type="button" class="u-5371db btn ghost sm" data-add="inBox">+ Eintrag</button></section>
          <section class="panel sec" id="s-tech"><h2>7. Technische Daten</h2><div id="specList"></div><button type="button" class="u-5371db btn ghost sm" data-add="specs">+ Zeile</button>
            <p class="hint">Nur bestätigte Angaben eintragen. Leer lassen ist besser als raten.</p>
            <h2 class="u-b89a77">FAQ / Hinweise</h2><div id="faqList"></div><button type="button" class="u-5371db btn ghost sm" data-add="faq">+ Frage</button>
            <h2 class="u-b89a77">Passende Produkte</h2><select class="in" id="e-rel" multiple size="4" aria-label="Passende Produkte">${others.map(o => `<option value="${o.id}">${esc(o.name)}</option>`).join('')}</select><p class="hint">Mehrfachauswahl mit Strg/Cmd.</p></section>
          <section class="panel sec" id="s-var"><h2>8. Varianten</h2>
            <p>Varianten wie <b>Farbe oder Gehäuseausführung</b> legst du im Konfigurator (Abschnitt 9) als Gruppe mit Darstellung „Farbfelder“ an. So hat jede Variante eigenen Aufpreis, Verfügbarkeit und Vorauswahl, und die 3D-Ansicht färbt sich passend ein.</p></section>
          <section class="panel sec" id="s-konf"><h2>9. Konfigurator <button type="button" class="btn ghost sm" id="addGroup">+ Optionsgruppe</button></h2>
            <p class="hint">Pflicht = Kunde muss wählen. Vorausgewählt = Standard. „Nur mit“ = Option ist nur wählbar, wenn die genannte andere Option gewählt ist (Abhängigkeit). Aufpreise können auch negativ sein.</p>
            <div id="groups"></div></section>
          <section class="panel sec" id="s-seo"><h2>10. SEO</h2>
            <div class="grid2"><div><label class="fl" for="e-st">SEO-Titel <span id="stc" class="muted"></span></label><input class="in" id="e-st" data-k="seoTitle" maxlength="70"></div>
            <div><label class="fl" for="e-sd">SEO-Beschreibung <span id="sdc" class="muted"></span></label><input class="in" id="e-sd" data-k="seoDescription" maxlength="170"></div></div></section>
          <section class="panel" id="sec-v6"><h2>Video, Gutschein &amp; Englisch</h2>
            <div class="grid2">
              <div class="full"><label class="fl" for="e-vid">Produktvideo (YouTube-, Vimeo- oder .mp4-Link)</label><input class="in" id="e-vid" data-k="video" placeholder="https://www.youtube.com/watch?v=…" maxlength="300"><p class="hint">Erscheint als Knopf „Produktvideo ansehen“ unter dem Bild. YouTube/Vimeo laden erst beim Klick (Datenschutz).</p></div>
              <div class="full"><label class="fl"><input type="checkbox" data-k="giftCard" class="u-487b71">Das ist eine Gutscheinkarte</label><p class="hint">Der Preis ist der Gutscheinwert. Nach Zahlungseingang bekommt der Kunde einen Code auf seiner Bestellseite.</p></div>
              <div><label class="fl" for="e-enn">Name (Englisch)</label><input class="in" id="e-enn" data-en="name" maxlength="120"></div>
              <div><label class="fl" for="e-ens">Kurzbeschreibung (Englisch)</label><input class="in" id="e-ens" data-en="short" maxlength="200"></div>
              <div class="full"><label class="fl" for="e-end">Beschreibung (Englisch)</label><textarea class="in" id="e-end" data-en="description" rows="4" maxlength="8000"></textarea><p class="hint">Leer lassen = im englischen Shop steht der deutsche Text.</p></div>
            </div></section>
          <section class="panel sec" id="s-status"><h2>11. Veröffentlichungsstatus</h2>
            <div class="row">${Object.entries(STATUS).map(([k, v]) => `<label class="u-1386d5 radio-card"><span><input type="radio" name="st" value="${k}">${v}</span></label>`).join('')}</div>
            <p class="hint">Nur veröffentlichte Produkte erscheinen im Shop. Archivierte bleiben gespeichert, sind aber unsichtbar.</p></section>
          <div class="savebar"><span class="u-6129ef muted small" id="dirtyNote"></span>
            <button type="button" class="btn ghost" id="saveDraft">Als Entwurf speichern</button>
            <button type="button" class="btn primary" id="savePub">Speichern${p.status === 'published' ? '' : ' & veröffentlichen'}</button></div>
        </form>
        <aside class="pv"><div class="panel"><h2>Vorschau</h2><div class="img" id="pvImg"></div><p class="u-002535"><b id="pvName"></b></p><p class="muted small" id="pvShort"></p><p class="u-d43169" id="pvPrice"></p><div id="pvCfg" class="u-d43169 small muted"></div></div></aside>
      </div>`;

    const ed = $('#ed');
    /* --- Felder befüllen --- */
    $$('[data-k]', ed).forEach(inp => {
      const k = inp.dataset.k;
      if (inp.type === 'checkbox') inp.checked = !!p[k]; else inp.value = p[k] ?? '';
      inp.addEventListener('input', () => {
        p[k] = inp.type === 'checkbox' ? inp.checked : inp.type === 'number' ? (inp.value === '' ? (k === 'comparePrice' ? null : 0) : +inp.value) : inp.value;
        if (k === 'categoryId' && !inp.value) p.categoryId = null;
        if (k === 'name' && (isNew || !p._slugTouched) && isNew) { p.slug = slugify(p.name); $('#e-slug').value = p.slug; }
        if (k === 'slug') p._slugTouched = true;
        markDirty(); preview();
      });
    });
    $$('[data-en]', ed).forEach(inp => { inp.value = (p.en || {})[inp.dataset.en] || ''; inp.addEventListener('input', () => markDirty()); });
    $('#e-track').checked = p.stock != null; $('#e-stock').value = p.stock ?? ''; $('#e-stock').disabled = p.stock == null;
    $('#e-track').addEventListener('change', e => { $('#e-stock').disabled = !e.target.checked; p.stock = e.target.checked ? (+$('#e-stock').value || 0) : null; if (e.target.checked && $('#e-stock').value === '') $('#e-stock').value = 0; markDirty(); });
    $('#e-stock').addEventListener('input', e => { p.stock = Math.max(0, Math.floor(+e.target.value || 0)); markDirty(); });
    $$('#e-rel option').forEach(o => { o.selected = p.related.includes(o.value); });
    $('#e-rel').addEventListener('change', () => { p.related = $$('#e-rel option').filter(o => o.selected).map(o => o.value); markDirty(); });
    $$('input[name=st]').forEach(r => { r.checked = r.value === p.status; r.addEventListener('change', () => { p.status = r.value; markDirty(); }); });
    $$('.toc a').forEach(a => a.addEventListener('click', e => { e.preventDefault(); $('#s-' + a.dataset.sec).scrollIntoView({ behavior: 'smooth' }); }));
    function markDirty() { dirty = true; $('#dirtyNote').textContent = 'Ungespeicherte Änderungen'; }
    const slugify = s => String(s).toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);

    /* --- einfache Listen (Merkmale, Lieferumfang, Specs, FAQ) --- */
    function list(key, el, two) {
      const box = $('#' + el);
      box.innerHTML = p[key].map((it, i) => two
        ? `<div class="list-row two"><input class="in" data-li="${i}" data-f="${two[0]}" value="${esc(it[two[0]])}" placeholder="${two[2]}"><input class="in" data-li="${i}" data-f="${two[1]}" value="${esc(it[two[1]])}" placeholder="${two[3]}"><button type="button" class="mini del" data-rm="${i}" aria-label="Entfernen">✕</button></div>`
        : `<div class="list-row"><input class="in" data-li="${i}" value="${esc(it)}"><button type="button" class="mini del" data-rm="${i}" aria-label="Entfernen">✕</button></div>`).join('') || '<p class="muted small">Noch keine Einträge.</p>';
      $$('[data-li]', box).forEach(inp => inp.addEventListener('input', () => { if (two) p[key][inp.dataset.li][inp.dataset.f] = inp.value; else p[key][inp.dataset.li] = inp.value; markDirty(); }));
      $$('[data-rm]', box).forEach(b => b.addEventListener('click', () => { p[key].splice(+b.dataset.rm, 1); markDirty(); list(key, el, two); }));
    }
    const LISTS = { features: ['featList'], inBox: ['boxList'], specs: ['specList', ['label', 'value', 'Bezeichnung', 'Wert']], faq: ['faqList', ['q', 'a', 'Frage', 'Antwort']] };
    Object.entries(LISTS).forEach(([k, [el, two]]) => list(k, el, two));
    $$('[data-add]').forEach(b => b.addEventListener('click', () => { const k = b.dataset.add; const [el, two] = LISTS[k]; p[k].push(two ? { [two[0]]: '', [two[1]]: '' } : ''); markDirty(); list(k, el, two); $(`#${el} .list-row:last-child input`)?.focus(); }));

    /* --- Bilder --- */
    function drawImages() {
      $('#imgList').innerHTML = p.images.map((im, i) => `<div class="imgc ${i ? '' : 'main'}"><img src="${esc(mediaUrl(im.mediaId) || '')}" alt=""><div class="b">
        ${i ? '' : '<span class="tag-main">Hauptbild</span>'}
        <input class="in" data-alt="${i}" value="${esc(im.alt)}" placeholder="Alternativtext (was ist zu sehen?)" aria-label="Alternativtext">
        <div class="acts"><button type="button" class="mini" data-mv="${i}" data-d="-1" ${i ? '' : 'disabled'} aria-label="Nach vorne">←</button><button type="button" class="mini" data-mv="${i}" data-d="1" ${i < p.images.length - 1 ? '' : 'disabled'} aria-label="Nach hinten">→</button>
        ${i ? `<button type="button" class="mini" data-main="${i}" title="Als Hauptbild" aria-label="Als Hauptbild">★</button>` : ''}<button type="button" class="mini del" data-rmi="${i}" aria-label="Bild entfernen">✕</button></div></div></div>`).join('') || '<p class="muted small">Noch keine echten Bilder. Im Shop wird solange das 3D-Bild gezeigt.</p>';
      $$('[data-alt]').forEach(i => i.addEventListener('input', () => { p.images[i.dataset.alt].alt = i.value; markDirty(); }));
      $$('[data-mv]').forEach(b => b.addEventListener('click', () => { const i = +b.dataset.mv, j = i + +b.dataset.d; [p.images[i], p.images[j]] = [p.images[j], p.images[i]]; markDirty(); drawImages(); preview(); }));
      $$('[data-main]').forEach(b => b.addEventListener('click', () => { const [im] = p.images.splice(+b.dataset.main, 1); p.images.unshift(im); markDirty(); drawImages(); preview(); }));
      $$('[data-rmi]').forEach(b => b.addEventListener('click', () => { p.images.splice(+b.dataset.rmi, 1); markDirty(); drawImages(); preview(); }));
    }
    drawImages();
    $('#upl').addEventListener('change', async e => {
      for (const f of e.target.files) {
        try { const m = await upload(f); media.push(m); p.images.push({ mediaId: m.id, alt: m.alt || '' }); markDirty(); drawImages(); preview(); toast('Bild wurde hochgeladen.'); }
        catch (err) { toast(`${f.name}: ${err.message}`, true); }
      }
      e.target.value = '';
    });
    $('#pick').addEventListener('click', () => pickMedia(media, m => { if (p.images.some(i => i.mediaId === m.id)) return toast('Dieses Bild ist schon zugeordnet.'); p.images.push({ mediaId: m.id, alt: m.alt || '' }); markDirty(); drawImages(); preview(); }));

    /* --- Konfigurator --- */
    const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'x' + Math.random().toString(36).slice(2) + Date.now().toString(36));
    function drawGroups() {
      const allOpts = p.groups.flatMap(g => g.options.map(o => ({ id: o.id, label: `${g.name}: ${o.label}`, gid: g.id })));
      const reqText = o => o.requires.length ? `Nur wählbar mit: <b>${o.requires.map(r => esc(allOpts.find(x => x.id === r)?.label || "?")).join(" oder ")}</b>` : "Abhängigkeit: keine (immer wählbar)";
      $('#groups').innerHTML = p.groups.map((g, gi) => `<div class="grp-card" data-g="${gi}">
        <div class="grp-top">
          <div><label class="fl">Name der Gruppe</label><input class="in" data-gk="name" value="${esc(g.name)}" maxlength="60"></div>
          <div><label class="fl">Beschreibung</label><input class="in" data-gk="description" value="${esc(g.description)}" maxlength="300"></div>
          <div><label class="fl">Auswahl</label><select class="in" data-gk="type"><option value="single" ${g.type === 'single' ? 'selected' : ''}>Eine Option</option><option value="multi" ${g.type === 'multi' ? 'selected' : ''}>Mehrere Optionen</option></select></div>
          <div><label class="fl">Darstellung</label><select class="in" data-gk="display"><option value="card" ${g.display === 'card' ? 'selected' : ''}>Karten</option><option value="swatch" ${g.display === 'swatch' ? 'selected' : ''} ${g.type === 'multi' ? 'disabled' : ''}>Farbfelder</option></select></div>
          <div><label class="fl">Wirkt auf 3D</label><select class="in" data-gk="visualRole"><option value="">Nein</option><option value="body" ${g.visualRole === 'body' ? 'selected' : ''}>Gehäusefarbe</option><option value="mount" ${g.visualRole === 'mount' ? 'selected' : ''}>Montageart</option></select></div>
          <div class="u-959bb5 row"><button type="button" class="mini" data-gmv="-1" ${gi ? '' : 'disabled'} aria-label="Gruppe nach oben">↑</button><button type="button" class="mini" data-gmv="1" ${gi < p.groups.length - 1 ? '' : 'disabled'} aria-label="Gruppe nach unten">↓</button><button type="button" class="mini del" data-grm aria-label="Gruppe löschen">✕</button></div>
        </div>
        <div class="u-5371db flags"><label><input type="checkbox" data-gk="required" ${g.required ? 'checked' : ''}> Pflichtauswahl</label></div>
        ${g.options.map((o, oi) => `<div class="opt-row" data-o="${oi}">
          ${g.display === 'swatch' ? `<input type="color" data-ok="hex" value="${esc(o.hex || '#cccccc')}" aria-label="Farbe">` : '<span></span>'}
          <input class="in" data-ok="label" value="${esc(o.label)}" placeholder="Name der Option" aria-label="Name der Option">
          <input class="in od" data-ok="description" value="${esc(o.description)}" placeholder="Beschreibung (optional)" aria-label="Beschreibung">
          <input class="in" data-ok="price" type="number" step="0.01" value="${+o.price || 0}" aria-label="Aufpreis in Euro" title="Aufpreis €">
          <details class="rq"${o.requires.length ? ' open' : ''}><summary>${reqText(o)}</summary><div class="rq-list">${allOpts.filter(x => x.gid !== g.id).map(x => `<label><input type="checkbox" data-rq="${x.id}" ${o.requires.includes(x.id) ? 'checked' : ''}> ${esc(x.label)}</label>`).join('') || '<span class="muted">Keine anderen Optionen vorhanden.</span>'}</div></details>
          <div class="flags"><label><input type="checkbox" data-ok="available" ${o.available ? 'checked' : ''}> verfügbar</label><label><input type="checkbox" data-ok="isDefault" ${o.isDefault ? 'checked' : ''}> vorausgewählt</label>
            <button type="button" class="mini" data-omv="-1" ${oi ? '' : 'disabled'} aria-label="Option nach oben">↑</button><button type="button" class="mini del" data-orm aria-label="Option löschen">✕</button></div>
        </div>`).join('')}
        <button type="button" class="u-5371db btn ghost sm" data-oadd>+ Option</button>
      </div>`).join('') || '<p class="u-002535 muted small">Noch keine Optionen. Ohne Konfigurator wird das Produkt zum Basispreis verkauft.</p>';

      $$('#groups [data-g]').forEach(card => {
        const g = p.groups[card.dataset.g];
        $$('[data-gk]', card).forEach(inp => inp.addEventListener(inp.tagName === 'SELECT' || inp.type === 'checkbox' ? 'change' : 'input', () => {
          const k = inp.dataset.gk;
          g[k] = inp.type === 'checkbox' ? inp.checked : (k === 'visualRole' && !inp.value ? null : inp.value);
          if (k === 'type' && g.type === 'multi') g.display = 'card';
          if (k === 'display' && g.display === 'swatch') g.options.forEach(o => { o.hex ||= '#cccccc'; });
          markDirty(); preview(); if (['type', 'display'].includes(k)) drawGroups();
        }));
        $$('.opt-row', card).forEach(row => {
          const o = g.options[row.dataset.o];
          $$('[data-ok]', row).forEach(inp => inp.addEventListener(inp.type === 'checkbox' || inp.tagName === 'SELECT' ? 'change' : 'input', () => {
            const k = inp.dataset.ok;
            if (k === 'price') o.price = +inp.value || 0;
            else if (inp.type === 'checkbox') { o[k] = inp.checked; if (k === 'isDefault' && inp.checked && g.type === 'single') { g.options.forEach(x => { if (x !== o) x.isDefault = false; }); drawGroups(); } }
            else o[k] = inp.value;
            markDirty(); preview();
          }));
          $$('[data-rq]', row).forEach(cb => cb.addEventListener('change', () => { o.requires = $$('[data-rq]', row).filter(x => x.checked).map(x => x.dataset.rq); markDirty(); preview(); $('summary', row).innerHTML = reqText(o); }));
          $('[data-omv]', row)?.addEventListener('click', () => { const i = +row.dataset.o; [g.options[i - 1], g.options[i]] = [g.options[i], g.options[i - 1]]; markDirty(); drawGroups(); });
          $('[data-orm]', row).addEventListener('click', () => {
            if (g.options.length <= 1) return toast('Eine Gruppe braucht mindestens eine Option. Lösche sonst die ganze Gruppe.', true);
            const rmId = o.id; g.options.splice(+row.dataset.o, 1); p.groups.forEach(x => x.options.forEach(y => { y.requires = y.requires.filter(r => r !== rmId); }));
            markDirty(); drawGroups(); preview();
          });
        });
        $('[data-oadd]', card).addEventListener('click', () => { g.options.push({ id: uuid(), label: '', description: '', price: 0, available: true, isDefault: false, hex: g.display === 'swatch' ? '#cccccc' : null, requires: [] }); markDirty(); drawGroups(); $$('.opt-row:last-of-type [data-ok=label]', card).pop()?.focus(); });
        $('[data-grm]', card).addEventListener('click', () => {
          if (!confirm(`Gruppe „${g.name || 'ohne Namen'}“ mit allen Optionen löschen?`)) return;
          const ids = g.options.map(x => x.id); p.groups.splice(+card.dataset.g, 1); p.groups.forEach(x => x.options.forEach(y => { y.requires = y.requires.filter(r => !ids.includes(r)); }));
          markDirty(); drawGroups(); preview();
        });
        $$('[data-gmv]', card).forEach(b => b.addEventListener('click', () => { const i = +card.dataset.g, j = i + +b.dataset.gmv; [p.groups[i], p.groups[j]] = [p.groups[j], p.groups[i]]; markDirty(); drawGroups(); }));
      });
    }
    drawGroups();
    $('#addGroup').addEventListener('click', () => { p.groups.push({ id: uuid(), name: '', description: '', type: 'single', required: true, display: 'card', visualRole: null, options: [{ id: uuid(), label: '', description: '', price: 0, available: true, isDefault: true, hex: null, requires: [] }] }); markDirty(); drawGroups(); $$('#groups [data-gk=name]').pop()?.focus(); });

    /* --- Vorschau rechts --- */
    let pvT;
    function preview() {
      $('#slugPrev').textContent = p.slug || '…';
      $('#stc').textContent = `(${(p.seoTitle || '').length}/70)`; $('#sdc').textContent = `(${(p.seoDescription || '').length}/170)`;
      $('#pvName').textContent = p.name || 'Ohne Namen'; $('#pvShort').textContent = p.short;
      let q = null;
      try { q = window.AyvoPricing.quote(p, window.AyvoPricing.defaultSelection(p)); } catch { }
      $('#pvPrice').innerHTML = `ab <b>${eur(p.price)}</b>${q ? ` · Standard-Auswahl: <b>${eur(q.unit)}</b>` : ''}`;
      $('#pvCfg').textContent = p.groups.map(g => `${g.name || '?'} (${g.options.length})`).join(' · ');
      clearTimeout(pvT);
      pvT = setTimeout(() => { $('#pvImg').innerHTML = p.images[0] ? `<img src="${esc(mediaUrl(p.images[0].mediaId) || '')}" alt="">` : thumb({ ...p, imageUrls: [] }, 600, 450); }, 150);
    }
    preview();

    /* --- Speichern --- */
    async function save(status, btn) {
      p.en = { ...(p.en || {}) }; $$('[data-en]').forEach(x => { p.en[x.dataset.en] = x.value; });
      const body = { ...p, status: status || p.status }; delete body._slugTouched; delete body.imageUrls;
      if (!body.name.trim()) { toast('Bitte einen Produktnamen eingeben.', true); $('#e-name').focus(); return; }
      if (body.groups.some(g => !g.name.trim() || g.options.some(o => !o.label.trim()))) { toast('Bitte allen Optionsgruppen und Optionen einen Namen geben.', true); $('#s-konf').scrollIntoView(); return; }
      await busy(btn, async () => {
        const r = isNew ? await api('/api/team/products', { method: 'POST', body }) : await api('/api/team/products/' + p.id, { method: 'PUT', body });
        dirty = false; leaveGuard = null;
        toast(body.status === 'published' ? (p.status === 'published' ? 'Produkt erfolgreich gespeichert.' : 'Produkt wurde veröffentlicht.') : body.status === 'archived' ? 'Produkt wurde archiviert.' : 'Produkt als Entwurf gespeichert.');
        if (isNew) go('/produkt/' + r.id); else pEditor(r.id);
      });
    }
    $('#saveDraft').addEventListener('click', e => save('draft', e.currentTarget));
    $('#savePub').addEventListener('click', e => save(p.status === 'archived' || p.status === 'draft' ? 'published' : p.status, e.currentTarget));
    if (!isNew) {
      $('#dup').addEventListener('click', e => busy(e.currentTarget, async () => { const c = await api(`/api/team/products/${p.id}/duplicate`, { method: 'POST' }); dirty = false; leaveGuard = null; toast('Kopie als Entwurf angelegt.'); go('/produkt/' + c.id); }));
      $('#del').addEventListener('click', e => {
        if (!confirm(`„${p.name}“ endgültig löschen? Das kann nicht rückgängig gemacht werden.\n\nTipp: „Archivieren“ blendet es nur aus.`)) return;
        busy(e.currentTarget, async () => { await api('/api/team/products/' + p.id, { method: 'DELETE' }); dirty = false; leaveGuard = null; toast('Produkt gelöscht.'); go('/produkte'); });
      });
    }
    if (focusSection) setTimeout(() => $('#s-' + focusSection)?.scrollIntoView(), 50);
  }

  /* ---------------- Bilder hochladen (mit Verkleinerung) ---------------- */
  async function upload(file, alt = '') {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Ungültiges Dateiformat. Erlaubt: JPG, PNG, WebP.');
    if (file.size > 30 * 1024 * 1024) throw new Error('Datei ist zu groß.');
    let blob = file, w = null, h = null, type = file.type;
    try {
      const bmp = await createImageBitmap(file);
      w = bmp.width; h = bmp.height;
      const max = 2400;
      if (Math.max(w, h) > max || file.size > 2.5 * 1024 * 1024) {
        const s = Math.min(1, max / Math.max(w, h));
        const c = document.createElement('canvas'); c.width = Math.round(w * s); c.height = Math.round(h * s);
        c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
        const out = await new Promise(r => c.toBlob(r, 'image/webp', .88));
        if (out && out.type === 'image/webp') { blob = out; type = 'image/webp'; w = c.width; h = c.height; }
      }
    } catch { /* Browser kann das Bild nicht lesen: Server prüft trotzdem */ }
    if (blob.size > 8 * 1024 * 1024) throw new Error('Das Bild ist auch nach dem Verkleinern größer als 8 MB.');
    const q = new URLSearchParams({ name: file.name, alt, ...(w ? { w, h } : {}) });
    return api('/api/team/media?' + q, { method: 'POST', raw: true, body: blob, type });
  }
  function pickMedia(media, onPick) {
    const d = document.createElement('div'); d.className = 'picker'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', 'Bild aus Mediathek wählen');
    d.innerHTML = `<div class="picker-in"><div class="u-617963 head"><h1 class="u-b5ef88">Mediathek</h1><button class="mini" data-x aria-label="Schließen">✕</button></div>
      ${media.length ? `<div class="media-grid">${media.map(m => `<button data-m="${m.id}" title="${esc(m.originalName || '')}"><img src="${esc(m.url)}" alt="${esc(m.alt)}"></button>`).join('')}</div>` : '<p class="muted">Noch keine Bilder hochgeladen.</p>'}</div>`;
    document.body.appendChild(d);
    const close = () => d.remove();
    d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-x]')) close(); const b = e.target.closest('[data-m]'); if (b) { onPick(media.find(m => m.id === b.dataset.m)); close(); } });
    d.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
    $('button', d).focus();
  }

  /* =====================================================================
     KATEGORIEN
     ===================================================================== */
  async function pCategories() {
    const [cats, media] = await Promise.all([api('/api/team/categories'), api('/api/team/media')]);
    main.innerHTML = `<div class="head"><div><h1>Kategorien</h1><p class="muted">Sortierung: kleine Zahl zuerst.</p></div></div>
      <div class="panel tw"><table class="t"><thead><tr><th>Name</th><th>Slug</th><th>Beschreibung</th><th>Sortierung</th><th>Sichtbar</th><th>Produkte</th><th></th></tr></thead><tbody>
      ${cats.map(c => `<tr data-c="${c.id}"><td><input class="in" data-f="name" value="${esc(c.name)}" aria-label="Name"></td><td><input class="in" data-f="slug" value="${esc(c.slug)}" aria-label="Slug"></td>
        <td><input class="in" data-f="description" value="${esc(c.description)}" aria-label="Beschreibung"></td><td><input class="u-8db8d8 in" data-f="sort" type="number" value="${c.sort}" aria-label="Sortierung"></td>
        <td><input type="checkbox" data-f="published" ${c.published ? 'checked' : ''} aria-label="Veröffentlicht"></td><td>${c.productCount}</td>
        <td class="u-4ddbe9"><button class="btn ghost sm" data-save>Speichern</button> <button class="u-12f507 btn ghost sm" data-del>Löschen</button></td></tr>`).join('')}
      </tbody></table></div>
      <div class="panel"><h2>Neue Kategorie</h2><div class="grid3"><input class="in" id="nName" placeholder="Name" aria-label="Name"><input class="in" id="nDesc" placeholder="Beschreibung" aria-label="Beschreibung"><button class="btn primary" id="nAdd">Anlegen</button></div></div>`;
    const read = tr => Object.fromEntries($$('[data-f]', tr).map(i => [i.dataset.f, i.type === 'checkbox' ? i.checked : i.type === 'number' ? +i.value : i.value]));
    $$('[data-save]').forEach(b => b.addEventListener('click', () => busy(b, async () => { const tr = b.closest('tr'); const c = cats.find(x => x.id === tr.dataset.c); await api('/api/team/categories/' + c.id, { method: 'PUT', body: { ...c, ...read(tr) } }); toast('Kategorie gespeichert.'); pCategories(); })));
    $$('[data-del]').forEach(b => b.addEventListener('click', async () => {
      const c = cats.find(x => x.id === b.closest('tr').dataset.c);
      let moveTo = '';
      if (c.productCount) {
        const others = cats.filter(x => x.id !== c.id);
        const choice = prompt(`In „${c.name}“ sind ${c.productCount} Produkte. Wohin sollen sie verschoben werden? Nummer eingeben:\n\n${others.map((o, i) => `${i + 1} = ${o.name}`).join('\n')}`);
        if (!choice) return; const target = others[+choice - 1]; if (!target) return toast('Ungültige Auswahl.', true); moveTo = target.id;
      } else if (!confirm(`Kategorie „${c.name}“ löschen?`)) return;
      busy(b, async () => { await api(`/api/team/categories/${c.id}${moveTo ? '?moveTo=' + moveTo : ''}`, { method: 'DELETE' }); toast('Kategorie gelöscht.'); pCategories(); });
    }));
    $('#nAdd').addEventListener('click', e => busy(e.currentTarget, async () => { await api('/api/team/categories', { method: 'POST', body: { name: $('#nName').value, description: $('#nDesc').value, sort: cats.length + 1, published: true } }); toast('Kategorie angelegt.'); pCategories(); }));
    void media;
  }

  /* =====================================================================
     KONFIGURATOR-ÜBERSICHT
     ===================================================================== */
  async function pConfigList() {
    const products = await api('/api/team/products');
    main.innerHTML = `<div class="head"><div><h1>Konfigurator-Verwaltung</h1><p class="muted">Wähle ein Produkt, um Optionen, Aufpreise, Pflichtfelder, Vorauswahl, Abhängigkeiten und Reihenfolge festzulegen.</p></div></div>
      <div class="panel tw"><table class="t"><thead><tr><th></th><th>Produkt</th><th>Optionsgruppen</th><th>Preis Standard-Auswahl</th><th></th></tr></thead><tbody>
      ${products.map(p => { let q; try { q = window.AyvoPricing.quote(p, window.AyvoPricing.defaultSelection(p)); } catch { } return `<tr><td>${thumb(p)}</td><td><b>${esc(p.name)}</b> <span class="pill ${p.status}">${STATUS[p.status]}</span></td>
        <td>${p.groups.map(g => `${esc(g.name)} <span class="muted small">(${g.options.length}${g.required ? ', Pflicht' : ''})</span>`).join('<br>') || '<span class="muted">keine</span>'}</td><td>${q ? eur(q.unit) : '–'}</td>
        <td><a class="btn ghost sm" href="#/produkt/${p.id}" data-konf>Konfigurator bearbeiten</a></td></tr>`; }).join('')}</tbody></table></div>`;
    $$('[data-konf]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); const id = a.getAttribute('href').split('/').pop(); history.pushState(null, '', '#/produkt/' + id); pEditor(id, 'konf'); }));
  }

  /* =====================================================================
     BESTELLUNGEN
     ===================================================================== */
  async function pOrders() {
    main.innerHTML = `<div class="head"><div><h1>Bestellungen</h1><p class="muted">Anfragen und Bestellungen. Zahlungsstatus nur ändern, wenn Geld wirklich angekommen ist.</p></div></div>
      <div class="toolbar"><input class="in" id="oq" type="search" placeholder="Nr., Name oder E-Mail" aria-label="Suchen"><select class="in" id="os" aria-label="Bestellstatus"><option value="">Alle Status</option>${Object.entries(ORDER).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
      <select class="in" id="op" aria-label="Zahlungsstatus"><option value="">Alle Zahlungen</option>${Object.entries(PAY).map(([k, v]) => `<option value="${k}" ${new URLSearchParams(location.hash.split('?')[1] || '').get('pay') === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
      <select class="in" id="oo" aria-label="Sortierung"><option value="neueste">Neueste zuerst</option><option value="aelteste">Älteste zuerst</option><option value="betrag">Höchster Betrag</option></select></div>
      <div class="panel tw"><table class="t"><thead><tr><th>Nr.</th><th>Datum</th><th>Kunde</th><th>Artikel</th><th>Summe</th><th>Zahlung</th><th>Status</th></tr></thead><tbody id="orows"></tbody></table></div>`;
    let t;
    const draw = async () => {
      const list = await api(`/api/team/orders?${new URLSearchParams({ q: $('#oq').value, status: $('#os').value, pay: $('#op').value, sort: $('#oo').value })}`);
      $('#orows').innerHTML = list.map(o => `<tr><td><a href="#/bestellung/${o.id}"><b>${esc(o.number)}</b></a></td><td class="small">${dt(o.createdAt)}</td><td>${esc(o.name)}<div class="small muted">${esc(o.email)}</div></td><td>${o.items}</td><td>${eur(o.total)}</td>
        <td>${payPill(o)}<div class="small muted">${esc(o.paymentLabel)}</div></td><td><span class="pill ${o.status}">${ORDER[o.status]}</span></td></tr>`).join('') || '<tr><td colspan="7" class="muted">Keine Bestellungen gefunden.</td></tr>';
    };
    ['oq', 'os', 'op', 'oo'].forEach(id => $('#' + id).addEventListener('input', () => { clearTimeout(t); t = setTimeout(draw, 200); }));
    await draw();
  }
  async function pOrder(id) {
    const o = await api('/api/team/orders/' + id);
    const addr = a => a ? `${a.company ? esc(a.company) + '<br>' : ''}${esc(a.street)}<br>${esc(a.zip)} ${esc(a.city)}<br>${esc(a.country)}` : '<span class="muted">wie Rechnungsadresse</span>';
    main.innerHTML = `<div class="head"><div><p class="small"><a href="#/bestellungen">← Bestellungen</a></p><h1>${esc(o.number)}</h1><p class="muted">${dt(o.createdAt)} · ${o.type === 'bestellung' ? 'Bestellung' : 'Unverbindliche Anfrage'}</p></div></div>
      <div class="panel pay-strip ${o.paymentStatus}"><div><span class="fl">Zahlung</span><b>${esc(o.paymentLabel || 'Unverbindliche Anfrage')}</b> · ${payPill(o)} · <b>${eur(o.total)}</b>
        ${o.paymentMethod === 'vorkasse' ? `<div class="small muted">Verwendungszweck: <code>${esc(o.number)}</code>${o.bank ? ` · Konto: ${esc(o.bank.iban)}` : ''}</div>` : ''}</div>
        ${o.paymentStatus === 'offen' ? '<button class="btn primary sm" id="markPaid">Zahlung eingegangen</button>' : ''}</div>
      <div class="grid2">
        <div class="panel"><h2>Kunde</h2><p><b>${esc(o.customer.firstName)} ${esc(o.customer.lastName)}</b><br><a href="mailto:${esc(o.customer.email)}">${esc(o.customer.email)}</a>${o.customer.phone ? '<br>' + esc(o.customer.phone) : ''}</p>
          <div class="u-553a64 grid2"><div><p class="fl">Rechnungsadresse</p><p>${addr(o.billing)}</p></div><div><p class="fl">Lieferadresse</p><p>${addr(o.shippingAddress)}</p></div></div>
          <p class="u-002535"><span class="fl">Versandart</span>${esc(o.shippingMethod.label)}</p>${o.note ? `<p class="u-002535"><span class="fl">Anmerkung des Kunden</span>${esc(o.note)}</p>` : ''}${o.delivery ? `<p class="u-002535"><span class="fl">Lieferzeitraum (dem Kunden genannt)</span>${esc(window.AyvoPricing.formatDelivery(o.delivery))}</p>` : ''}<p class="u-002535"><span class="fl">Bestätigungs-E-Mail</span>${o.mail === 'gesendet' ? 'gesendet' : o.mail === 'fehler' ? 'fehlgeschlagen' : 'keine (nicht eingerichtet)'}</p>${o.gift ? `<p class="u-002535"><span class="fl">Als Geschenk verpacken</span>${o.gift.message ? 'Grußkarte: „' + esc(o.gift.message) + '“' : 'Ohne Grußkarte'}</p>` : ''}</div>
        <div class="panel"><h2>Status</h2>
          <label class="fl" for="ost">Bestellstatus (Bearbeitung / Versand)</label><select class="in" id="ost">${Object.entries(ORDER).map(([k, v]) => `<option value="${k}" ${o.status === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
          <label class="u-002535 fl" for="opay">Zahlungsstatus</label><select class="in" id="opay">${Object.entries(PAY).map(([k, v]) => `<option value="${k}" ${o.paymentStatus === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
          <p class="hint">Zahlungsstatus nur ändern, wenn eine Zahlung wirklich eingegangen ist.</p>
          <label class="u-002535 fl" for="onote">Interne Notiz</label><textarea class="in" id="onote" rows="3">${esc(o.internalNote || '')}</textarea>
          <button class="u-002535 btn primary" id="osave">Bestellung aktualisieren</button></div>
      </div>
      <div class="panel tw"><h2>Artikel</h2><table class="t"><thead><tr><th>Produkt</th><th>Konfiguration</th><th>Einzelpreis</th><th>Menge</th><th>Summe</th></tr></thead><tbody>
        ${o.items.map(i => `<tr><td><b>${esc(i.name)}</b><div class="small muted">Basis ${eur(i.base)}</div></td><td>${i.options.map(x => `${esc(x.group)}: ${esc(x.label)}${x.price ? ` (${x.price > 0 ? '+' : '−'}${eur(Math.abs(x.price))})` : ''}`).join('<br>') || '–'}</td><td>${eur(i.unit)}</td><td>${i.qty}</td><td>${eur(i.total)}</td></tr>`).join('')}
        <tr><td colspan="4" class="u-f6e3d7">Zwischensumme</td><td>${eur(o.subtotal)}</td></tr><tr><td colspan="4" class="u-f6e3d7">Versand</td><td>${eur(o.shipping)}</td></tr><tr><td colspan="4" class="u-f6e3d7"><b>Gesamt</b> <span class="small muted">inkl. ${o.vatRate} % MwSt.</span></td><td><b>${eur(o.total)}</b></td></tr></tbody></table></div>
      <div class="panel"><h2>Verlauf</h2><ul class="hist">${o.history.slice().reverse().map(h => `<li>${dt(h.at)} · <b>${esc(h.by)}</b> · ${esc(h.change)}</li>`).join('')}</ul></div>`;
    $('#markPaid')?.addEventListener('click', e => busy(e.currentTarget, async () => {
      if (!confirm(`Ist ${eur(o.total)} für ${o.number} wirklich auf dem Konto eingegangen?`)) return;
      await api('/api/team/orders/' + id, { method: 'PUT', body: { paymentStatus: 'bezahlt', status: o.status === 'neu' ? 'bestaetigt' : o.status } });
      toast('Als bezahlt markiert.'); refreshCounts(true); pOrder(id);
    }));
    window.AyvoTeamExtras?.order?.(o, () => pOrder(id));
    $('#osave').addEventListener('click', e => busy(e.currentTarget, async () => {
      const r = await api('/api/team/orders/' + id, { method: 'PUT', body: { status: $('#ost').value, paymentStatus: $('#opay').value, internalNote: $('#onote').value } });
      toast(r.changes.length ? 'Bestellung wurde aktualisiert.' : 'Keine Änderungen.'); pOrder(id);
    }));
  }

  /* ---------------- Nachrichten ---------------- */
  async function pMessages() {
    const list = await api('/api/team/messages');
    main.innerHTML = `<div class="head"><h1>Nachrichten</h1></div>${list.map(m => `<div class="panel" data-style="${m.read ? 'opacity:.75' : ''}"><h2>${esc(m.name)} <span class="small muted">${dt(m.at)}</span></h2><p><a href="mailto:${esc(m.email)}">${esc(m.email)}</a></p><p class="u-d13b37">${esc(m.message)}</p>${m.read ? '' : `<button class="u-5371db btn ghost sm" data-read="${m.id}">Als gelesen markieren</button>`}</div>`).join('') || '<div class="panel"><p class="muted">Keine Nachrichten aus dem Kontaktformular.</p></div>'}`;
    $$('[data-read]').forEach(b => b.addEventListener('click', () => busy(b, async () => { await api('/api/team/messages/' + b.dataset.read, { method: 'PUT', body: {} }); pMessages(); })));
  }

  /* =====================================================================
     MEDIEN
     ===================================================================== */
  async function pMedia() {
    const media = await api('/api/team/media');
    main.innerHTML = `<div class="head"><div><h1>Medien / Bilder</h1><p class="muted">${media.length} Bilder. Ersetze die 3D-Bilder durch echte Produktfotos.</p></div></div>
      <div class="panel"><div class="drop" id="drop" tabindex="0" role="button" aria-label="Bilder hochladen">Bilder hierher ziehen oder <u>klicken</u> zum Auswählen<br><span class="small">JPG, PNG, WebP · max. 8 MB</span></div><input type="file" id="mfile" accept="image/jpeg,image/png,image/webp" multiple hidden></div>
      <div class="media-grid">${media.map(m => `<div class="imgc"><img src="${esc(m.url)}" alt="${esc(m.alt)}"><div class="b">
        <span class="small muted">${esc(m.originalName || m.file)} · ${Math.round(m.size / 1024)} KB${m.width ? ` · ${m.width}×${m.height}` : ''}</span>
        <input class="in" data-alt="${m.id}" value="${esc(m.alt)}" placeholder="Alternativtext" aria-label="Alternativtext">
        <span class="small">${m.usedBy.length ? 'Benutzt von: ' + m.usedBy.map(u => `<a href="#/produkt/${u.id}">${esc(u.name)}</a>`).join(', ') : '<span class="muted">Nicht zugeordnet</span>'}</span>
        <div class="acts"><button class="btn ghost sm" data-savealt="${m.id}">Alt-Text speichern</button><button class="mini del" data-delm="${m.id}" aria-label="Bild löschen">✕</button></div></div></div>`).join('')}</div>`;
    const doUpload = async files => { for (const f of files) { try { await upload(f); toast('Bild wurde hochgeladen.'); } catch (e) { toast(`${f.name}: ${e.message}`, true); } } pMedia(); };
    const drop = $('#drop');
    drop.addEventListener('click', () => $('#mfile').click());
    drop.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#mfile').click(); } });
    $('#mfile').addEventListener('change', e => doUpload([...e.target.files]));
    drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); doUpload([...e.dataTransfer.files]); });
    $$('[data-savealt]').forEach(b => b.addEventListener('click', () => busy(b, async () => { await api('/api/team/media/' + b.dataset.savealt, { method: 'PUT', body: { alt: $(`[data-alt="${b.dataset.savealt}"]`).value } }); toast('Alternativtext gespeichert.'); })));
    $$('[data-delm]').forEach(b => b.addEventListener('click', async () => {
      const m = media.find(x => x.id === b.dataset.delm);
      if (!confirm(m.usedBy.length ? `Dieses Bild wird benutzt von: ${m.usedBy.map(u => u.name).join(', ')}.\nTrotzdem löschen? Es wird dort entfernt.` : 'Bild löschen?')) return;
      busy(b, async () => { await api(`/api/team/media/${m.id}${m.usedBy.length ? '?force=1' : ''}`, { method: 'DELETE' }); toast('Bild gelöscht.'); pMedia(); });
    }));
  }

  /* =====================================================================
     SHOP-EINSTELLUNGEN
     ===================================================================== */
  /* =====================================================================
     STARTSEITE – Bilder und Texte
     ===================================================================== */
  async function pHome() {
    const [home, media] = await Promise.all([api('/api/team/home'), api('/api/team/media')]);
    const SLOTS = {
      hero: { name: 'Titelbild (ganz oben)', tip: 'Breites Querformat, am besten 2400 × 1200 Pixel. Das Produkt in die Mitte.', kind: 'room:studio', look: { body: '#ecebe6', mount: 'stand' }, w: 1200, h: 600, two: true },
      system: { name: 'Abschnitt „Das AYVO System“', tip: 'Format 4:3, z. B. 1600 × 1200 Pixel.', kind: 'room:studiowall', look: { body: '#ecebe6', mount: 'wall' }, w: 800, h: 600, two: true },
      lifestyle: { name: 'Lifestyle-Bild (unten)', tip: 'Breites Querformat 2:1, z. B. 2400 × 1200 Pixel. Unten links liegt der Text darüber.', kind: 'room:kitchen', look: { body: '#ecebe6', mount: 'stand' }, w: 1200, h: 600, two: false },
    };
    const FOCUS = { center: 'Mitte', top: 'Oben', bottom: 'Unten', left: 'Links', right: 'Rechts' };
    const state = JSON.parse(JSON.stringify(home));
    dirty = false;
    const markDirty = () => { dirty = true; $('#hDirty').textContent = 'Ungespeicherte Änderungen'; };
    leaveGuard = () => !dirty || confirm('Es gibt ungespeicherte Änderungen. Trotzdem verlassen?');
    main.innerHTML = `<div class="head"><div><h1>Startseite</h1><p class="muted">Bilder und Texte der Startseite. Ohne eigenes Bild zeigt der Shop automatisch das 3D-Bild.</p></div>
        <a class="btn ghost sm" href="/" target="_blank" rel="noopener">Startseite ansehen ↗</a></div>
      ${Object.entries(SLOTS).map(([k, S]) => `<div class="panel home-slot" data-slot="${k}"><h2>${S.name}</h2>
        <div class="home-grid">
          <div><div class="home-prev" data-prev></div>
            <div class="u-002535 row"><label class="u-b202c6 btn ghost sm">Bild hochladen<input type="file" data-up accept="image/jpeg,image/png,image/webp" hidden></label>
              <button type="button" class="btn ghost sm" data-pick>Aus Mediathek</button><button type="button" class="u-12f507 btn ghost sm" data-clear>Bild entfernen</button></div>
            <p class="hint">${S.tip} Nur eigene Bilder oder Bilder mit Nutzungsrecht verwenden.</p></div>
          <div class="grid2">
            <div class="full"><label class="fl">Alternativtext (Pflicht bei eigenem Bild)</label><input class="in" data-f="alt" maxlength="200" placeholder="Was ist auf dem Bild zu sehen?"></div>
            <div><label class="fl">Bildausschnitt</label><select class="in" data-f="focus">${Object.entries(FOCUS).map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></div>
            <div><label class="fl">Überzeile</label><input class="in" data-f="eyebrow" maxlength="60"></div>
            <div class="full"><label class="fl">Überschrift</label><input class="in" data-f="title1" maxlength="80"></div>
            ${S.two ? '<div class="full"><label class="fl">Überschrift Zeile 2 (grau)</label><input class="in" data-f="title2" maxlength="80"></div>' : ''}
            <div class="full"><label class="fl">Text</label><textarea class="in" data-f="text" rows="3" maxlength="400"></textarea></div>
          </div>
        </div></div>`).join('')}
      <div class="savebar"><span class="u-6129ef muted small" id="hDirty"></span><button type="button" class="btn primary" id="hSave">Startseite speichern</button></div>`;
    const prev = k => {
      const box = $(`[data-slot="${k}"] [data-prev]`), x = state[k], S = SLOTS[k];
      if (x.image) box.innerHTML = `<img src="${esc(x.image)}" alt="${esc(x.alt)}" data-style="object-position:${esc(x.focus)}"><span class="tag">Eigenes Bild</span>`;
      else { box.innerHTML = `<img alt="3D-Bild" src="${has3D ? V.render(S.kind, S.look, S.w, S.h) : ''}"><span class="tag">3D-Bild (Standard)</span>`; }
      $(`[data-slot="${k}"] [data-clear]`).disabled = !x.image;
    };
    Object.keys(SLOTS).forEach(k => {
      const card = $(`[data-slot="${k}"]`), x = state[k];
      $$('[data-f]', card).forEach(inp => { inp.value = x[inp.dataset.f] ?? ''; inp.addEventListener('input', () => { x[inp.dataset.f] = inp.value; markDirty(); if (inp.dataset.f === 'focus') prev(k); }); });
      const setImg = m => { x.mediaId = m.id; x.image = m.url; if (!x.alt) { x.alt = m.alt || ''; $('[data-f=alt]', card).value = x.alt; } markDirty(); prev(k); };
      $('[data-up]', card).addEventListener('change', async e => {
        const f = e.target.files[0]; e.target.value = ''; if (!f) return;
        try { toast('Bild wird hochgeladen …'); const m = await upload(f, x.alt); media.unshift(m); setImg(m); toast('Bild hochgeladen. Jetzt noch speichern.'); } catch (err) { toast(err.message, true); }
      });
      $('[data-pick]', card).addEventListener('click', () => pickMedia(media, setImg));
      $('[data-clear]', card).addEventListener('click', () => { x.mediaId = null; x.image = null; markDirty(); prev(k); });
      setTimeout(() => prev(k), 30 * Object.keys(SLOTS).indexOf(k));
    });
    $('#hSave').addEventListener('click', e => busy(e.currentTarget, async () => {
      try {
        const saved = await api('/api/team/home', { method: 'PUT', body: state });
        Object.assign(state, saved); dirty = false; $('#hDirty').textContent = ''; toast('Startseite gespeichert.');
      } catch (err) { toast(err.message, true); }
    }));
  }

  async function pSettings() {
    const s = await api('/api/team/settings');
    const LEG = { impressum: 'Impressum', datenschutz: 'Datenschutzerklärung', widerruf: 'Widerrufsbelehrung', versand: 'Versandinformationen', zahlung: 'Zahlungsinformationen', agb: 'AGB' };
    main.innerHTML = `<div class="head"><div><h1>Shop-Einstellungen</h1><p class="muted">Texte mit „[Platzhalter …]“ müssen vor dem Verkaufsstart ersetzt und rechtlich geprüft werden.</p></div></div>
      <div class="panel"><h2>Allgemein</h2><div class="grid2"><div class="full"><label class="fl" for="sb">Hinweis-Banner oben im Shop (leer = aus)</label><input class="in" id="sb" value="${esc(s.previewBanner)}" maxlength="300"></div>
        <div><label class="fl" for="vat">MwSt.-Satz in %</label><input class="in" id="vat" type="number" step="0.1" value="${s.vatRate}"></div><div><label class="fl">Zahlungsanbieter</label><input class="in" value="Keiner (Anfrage-Modus)" disabled><p class="hint">Einrichtung siehe README, Abschnitt „Zahlung“.</p></div></div></div>
      <div class="panel"><h2>Versandarten <button class="btn ghost sm" id="addShip">+ Versandart</button></h2><div id="ships"></div></div>
      <div class="panel"><h2>Kontakt</h2><div class="grid3"><div><label class="fl" for="ce">E-Mail</label><input class="in" id="ce" value="${esc(s.contact.email)}"></div><div><label class="fl" for="cp">Telefon</label><input class="in" id="cp" value="${esc(s.contact.phone)}"></div><div><label class="fl" for="ca">Adresse</label><input class="in" id="ca" value="${esc(s.contact.address)}"></div></div></div>
      <div class="panel"><h2>Lieferzeit &amp; Bestellbestätigung</h2>
        <div class="grid2"><div><label class="fl" for="dmin">Lieferung frühestens nach … Werktagen</label><input class="in" id="dmin" type="number" min="0" max="90" value="${esc(s.delivery?.minDays ?? 3)}"></div>
        <div><label class="fl" for="dmax">spätestens nach … Werktagen</label><input class="in" id="dmax" type="number" min="0" max="120" value="${esc(s.delivery?.maxDays ?? 7)}"></div></div>
        <p class="hint">Der Kunde sieht daraus einen ungefähren Zeitraum mit echten Daten, z. B. „Fr, 18.12. – Di, 22.12.“ – auf der Produktseite, im Warenkorb, auf der Danke-Seite und in der E-Mail. Gezählt wird Mo–Fr (Feiertage nicht). Liegt der Verkaufsstart in der Zukunft, wird ab dem Starttermin gerechnet.</p>
        <p id="dPrev" class="u-d43169 small"></p>
        <h3 class="u-b7fcef">Bestätigungs-E-Mail über EmailJS</h3>
        <p class="hint">Kostenlos, ohne Server und ohne eigene Domain – verschickt z. B. über dein Gmail. Die drei Werte findest du in deinem EmailJS-Konto (Anleitung in der README, Abschnitt „E-Mail mit EmailJS“). Sie dürfen öffentlich sein.</p>
        <div class="u-357df5 grid3">
          <div><label class="fl" for="ejS">Service ID</label><input class="in" id="ejS" value="${esc(s.emailjs?.serviceId || '')}" placeholder="service_xxxxxxx" autocomplete="off" spellcheck="false"></div>
          <div><label class="fl" for="ejT">Template ID</label><input class="in" id="ejT" value="${esc(s.emailjs?.templateId || '')}" placeholder="template_xxxxxxx" autocomplete="off" spellcheck="false"></div>
          <div><label class="fl" for="ejK">Public Key</label><input class="in" id="ejK" value="${esc(s.emailjs?.publicKey || '')}" placeholder="aBcD1234…" autocomplete="off" spellcheck="false"></div></div>
        <div class="u-000370 row"><input class="u-c3b421 in" id="ejTo" type="email" placeholder="deine@email.de" aria-label="Test-Mail an"><button type="button" class="btn ghost sm" id="ejTest">Test-Mail senden</button><span class="small" id="ejOut" role="status"></span></div>
        <p class="u-d43169 small muted" id="ejState"></p>
        ${window.AYVO_DEMO ? `<div class="u-002535 warnbox"><b>Wichtig in der Netlify-Version:</b> Was du hier speicherst, gilt nur in <i>deinem</i> Browser. Damit <b>alle Kunden</b> die E-Mail bekommen: Werte eintragen → <button type="button" class="link-btn" id="ejDl">ayvo-email.js herunterladen</button> → die Datei im Netlify-Ordner ersetzen → Ordner neu hochladen.${(window.AYVO_EMAILJS || {}).publicKey ? '<br>Auf der Website ist bereits eine EmailJS-Einstellung aktiv (aus ayvo-email.js).' : ''}</div>` : ''}
        <div class="mailstat" id="mailStat" hidden></div></div>
      <div class="panel" id="amPanel"><h2>Automatische E-Mails</h2><p class="small muted">Lädt …</p></div>
      <div class="panel"><h2>Verkaufsstart</h2><div class="grid2"><div><label class="fl" for="ld">Starttermin (für den Countdown)</label><input class="in" id="ld" type="date" value="${esc(s.launch?.date || '')}"><p class="hint">Leer = im Shop steht „Termin folgt“.</p></div><div><label class="fl" for="ll">Text dazu (optional)</label><input class="in" id="ll" maxlength="120" value="${esc(s.launch?.label || '')}" placeholder="z. B. Auslieferung ab"></div></div><p class="u-5371db hint">Einträge der Warteliste landen unter <b>Nachrichten</b>.</p></div>
      <div class="panel"><h2>Community</h2><label class="fl" for="dc">Discord-Einladungslink</label><input class="in" id="dc" value="${esc(s.community?.discordUrl || '')}" placeholder="https://discord.gg/…"><p class="hint">Nur Links von discord.gg oder discord.com. Leer = kein Discord-Knopf.</p>
        <label class="fl" for="dcst">Community-Zahlen (Ayvo-API)</label><input class="in" id="dcst" value="${esc(s.community?.statsUrl ?? 'https://api.ayvo-home.eu/v1/public/stats')}" placeholder="https://api.ayvo-home.eu/v1/public/stats" autocomplete="off" spellcheck="false"><p class="hint">Von hier kommen Mitglieder, gerade online und im Sprachkanal. Leer = nur Discord-Widget (unten).</p>
        <label class="fl" for="dcs">Discord-Server-ID (Servername und Avatare, Ersatz für die Zahlen)</label><input class="in" id="dcs" inputmode="numeric" value="${esc(s.community?.discordServerId || '')}" placeholder="z. B. 123456789012345678" autocomplete="off" spellcheck="false"><p class="hint">So geht es: In Discord <b>Servereinstellungen → Widget</b> öffnen, <b>Server-Widget aktivieren</b> einschalten und dort die <b>Server-ID</b> kopieren. Am besten auch einen <b>Einladungskanal</b> wählen, dann zeigt der Shop die Gesamtzahl der Mitglieder. Leer = keine Zahlen, nur der Discord-Knopf.</p><p class="row"><button type="button" class="btn ghost sm" id="dcsTest">Verbindung testen</button></p><p class="small muted" id="dcsOut" role="status"></p>
        <h3 class="u-88f8ba">Kundenstimmen <button class="btn ghost sm" id="addRev">+ Stimme</button></h3><p class="hint">Nur echte Stimmen eintragen, die du veröffentlichen darfst. Leer = der Shop zeigt „Noch keine Stimmen“.</p><div id="revs"></div></div>
      <div class="panel"><h2>Rechtliche Seiten</h2>${Object.entries(LEG).map(([k, l]) => `<label class="u-002535 fl" for="lg-${k}">${l} <a class="small" href="/rechtliches/${k}" target="_blank" rel="noopener">ansehen ↗</a></label><textarea class="in" id="lg-${k}" rows="4">${esc(s.legal[k])}</textarea>`).join('')}</div>
      <div class="savebar"><button class="btn primary" id="ssave">Einstellungen speichern</button></div>`;
    const ships = s.shippingMethods.map(x => ({ ...x }));
    const drawShips = () => {
      $('#ships').innerHTML = '<div class="u-1f8149 list-row small muted"><span>Bezeichnung</span><span>Preis (€)</span><span>Kostenlos ab (€)</span><span class="u-6dbe49"></span></div>' + ships.map((m, i) => `<div class="u-3b5e97 list-row"><input class="in" data-si="${i}" data-sf="label" value="${esc(m.label)}" aria-label="Bezeichnung"><input class="in" type="number" step="0.01" data-si="${i}" data-sf="price" value="${m.price}" aria-label="Preis €" title="Preis €"><input class="in" type="number" step="0.01" data-si="${i}" data-sf="freeFrom" value="${m.freeFrom ?? ''}" placeholder="kostenlos ab €" aria-label="Kostenlos ab €"><button class="mini del" data-sr="${i}" aria-label="Entfernen">✕</button></div>`).join('');
      $$('[data-si]').forEach(inp => inp.addEventListener('input', () => { const m = ships[inp.dataset.si]; m[inp.dataset.sf] = inp.dataset.sf === 'label' ? inp.value : inp.value === '' ? null : +inp.value; }));
      $$('[data-sr]').forEach(b => b.addEventListener('click', () => { ships.splice(+b.dataset.sr, 1); drawShips(); }));
    };
    drawShips();
    const revs = (s.community?.reviews || []).map(x => ({ ...x }));
    const drawRevs = () => {
      $('#revs').innerHTML = revs.map((r, i) => `<div class="u-6968f9 list-row"><input class="in" data-ri="${i}" data-rf="name" value="${esc(r.name)}" placeholder="Name" aria-label="Name"><input class="in" data-ri="${i}" data-rf="text" value="${esc(r.text)}" placeholder="Was wurde gesagt?" aria-label="Text"><input class="in" type="number" min="1" max="5" data-ri="${i}" data-rf="stars" value="${r.stars || 5}" aria-label="Sterne"><button class="mini del" data-rr="${i}" aria-label="Entfernen">✕</button></div>`).join('');
      $$('[data-ri]').forEach(inp => inp.addEventListener('input', () => { revs[inp.dataset.ri][inp.dataset.rf] = inp.dataset.rf === 'stars' ? +inp.value : inp.value; }));
      $$('[data-rr]').forEach(b => b.addEventListener('click', () => { revs.splice(+b.dataset.rr, 1); drawRevs(); }));
    };
    drawRevs();
    $('#addRev').addEventListener('click', () => { revs.push({ name: '', text: '', stars: 5 }); drawRevs(); });
    $('#addShip').addEventListener('click', () => { ships.push({ id: '', label: 'Neue Versandart', price: 0, freeFrom: null }); drawShips(); });
    const dPrev = () => { try { $('#dPrev').innerHTML = 'Vorschau heute: <b>' + esc(window.AyvoPricing.formatDelivery(window.AyvoPricing.deliveryWindow({ minDays: +$('#dmin').value, maxDays: +$('#dmax').value }, $('#ld').value || null))) + '</b>'; } catch { } };
    ['#dmin', '#dmax', '#ld'].forEach(id => $(id).addEventListener('input', dPrev)); dPrev();
    mailStatus();
    autoMails();
    const ejVals = () => ({ serviceId: $('#ejS').value.trim(), templateId: $('#ejT').value.trim(), publicKey: $('#ejK').value.trim() });
    { const F = window.AYVO_EMAILJS || {}; if (!$('#ejS').value && F.serviceId) { $('#ejS').value = F.serviceId; $('#ejT').value = F.templateId || ''; $('#ejK').value = F.publicKey || ''; } }
    $('#ejDl')?.addEventListener('click', () => {
      const v = ejVals();
      const txt = `/* AYVO – Bestellbestätigung per E-Mail (EmailJS). Erstellt im Team-Panel. */\nwindow.AYVO_EMAILJS = ${JSON.stringify(v, null, 2)};\n`;
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'text/javascript' })); a.download = 'ayvo-email.js'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    });
    const ejState = () => { const v = ejVals(); const n = [v.serviceId, v.templateId, v.publicKey].filter(Boolean).length; $('#ejState').innerHTML = n === 3 ? '<span class="pill published">E-Mail aktiv</span> Kunden bekommen nach der Bestellung automatisch eine Bestätigung (nach dem Speichern).' : n ? '<span class="pill draft">Unvollständig</span> Bitte alle drei Werte eintragen.' : '<span class="pill draft">E-Mail aus</span> Ohne EmailJS sieht der Kunde seine Bestätigung nur auf der Danke-Seite.'; };
    ['#ejS', '#ejT', '#ejK'].forEach(id => $(id).addEventListener('input', ejState)); ejState();
    $('#ejTest').addEventListener('click', e => busy(e.currentTarget, async () => {
      const v = ejVals(); const to = $('#ejTo').value.trim(); const out = $('#ejOut'); out.textContent = '';
      if (!v.serviceId || !v.templateId || !v.publicKey) { out.textContent = 'Erst alle drei Werte eintragen.'; return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(to)) { out.textContent = 'Bitte deine E-Mail-Adresse eintragen.'; return; }
      try { await emailjsTest(v, to); out.textContent = 'Gesendet! Schau ins Postfach (auch Spam).'; }
      catch (err) { out.textContent = 'Fehlgeschlagen: ' + (err.message || 'unbekannt') + ' – IDs und Vorlage prüfen.'; }
    }));
    // Community: Discord-Widget testen (gleiche öffentlichen Abfragen wie im Shop, ohne Token)
    $('#dcsTest').addEventListener('click', e => busy(e.currentTarget, async () => {
      const out = $('#dcsOut'); out.textContent = 'Teste …';
      // 1) Ayvo-API über den eigenen Server (gilt die gespeicherte Adresse)
      let ay = '';
      try { const r = await fetch('/api/community/stats', { cache: 'no-store' }); const j = await r.json(); ay = r.ok ? `Ayvo-API: ${j.members ?? '–'} Mitglieder, ${j.online ?? '–'} online, ${j.voice ?? 0} im Sprachkanal. ` : 'Ayvo-API: ' + (j.error || 'keine Antwort') + ' (Adresse speichern und nochmal testen). '; }
      catch { ay = 'Ayvo-API: nicht erreichbar. '; }
      const id = $('#dcs').value.replace(/\D/g, '');
      if (!id) { out.textContent = ay + 'Discord-Widget: keine Server-ID (dann ohne Servername und Avatare).'; return; }
      if (!/^\d{17,20}$/.test(id)) { out.textContent = ay + 'Server-ID falsch: Sie hat 17 bis 20 Ziffern. In Discord unter Servereinstellungen → Widget kopieren.'; return; }
      const get = async url => {
        const c = new AbortController(); const t = setTimeout(() => c.abort(), 6000);
        try { const r = await fetch(url, { signal: c.signal, credentials: 'omit', cache: 'no-store' }); return { status: r.status, data: r.ok ? await r.json() : null }; }
        catch { return { status: 0, data: null }; } finally { clearTimeout(t); }
      };
      const w = await get('https://discord.com/api/guilds/' + id + '/widget.json');
      if (w.status === 403) { out.textContent = ay + 'Widget ist aus: In Discord Servereinstellungen → Widget → Server-Widget aktivieren.'; return; }
      if (w.status === 404 || w.status === 400) { out.textContent = 'Server-ID falsch: Diesen Server gibt es nicht. Bitte die ID aus Servereinstellungen → Widget kopieren.'; return; }
      if (w.status === 429) { out.textContent = 'Zu viele Anfragen an Discord. Bitte kurz warten und nochmal testen.'; return; }
      if (!w.data) { out.textContent = 'Discord ist gerade nicht erreichbar. Internet prüfen und nochmal testen.'; return; }
      const fmt = n => new Intl.NumberFormat('de-DE').format(n);
      const code = (($('#dc').value || '') + ' ' + (w.data.instant_invite || '')).match(/(?:discord\.gg|discord(?:app)?\.com\/invite)\/([A-Za-z0-9-]{2,64})/i)?.[1];
      let total = null;
      if (code) { const iv = await get('https://discord.com/api/v10/invites/' + encodeURIComponent(code) + '?with_counts=true'); if (iv.data && (!iv.data.guild || String(iv.data.guild.id) === id) && Number.isFinite(iv.data.approximate_member_count)) total = iv.data.approximate_member_count; }
      out.textContent = ay + 'Discord verbunden: ' + (w.data.name || 'Discord-Server') + ' – ' + fmt(w.data.presence_count || 0) + ' online, ' +
        (total != null ? fmt(total) + ' Mitglieder' : 'Gesamtzahl unbekannt (Einladungslink oben eintragen oder im Widget einen Einladungskanal wählen)') + '. Speichern nicht vergessen.';
    }));
    $('#ssave').addEventListener('click', e => busy(e.currentTarget, async () => {
      await api('/api/team/settings', { method: 'PUT', body: { previewBanner: $('#sb').value, vatRate: +$('#vat').value, shippingMethods: ships.map(m => ({ ...m, price: m.price ?? 0 })), contact: { email: $('#ce').value, phone: $('#cp').value, address: $('#ca').value }, legal: Object.fromEntries(Object.keys(LEG).map(k => [k, $('#lg-' + k).value])), delivery: { minDays: +$('#dmin').value || 0, maxDays: +$('#dmax').value || 0 }, emailjs: ejVals(), launch: { date: $('#ld').value || null, label: $('#ll').value }, community: { discordUrl: $('#dc').value.trim(), discordServerId: $('#dcs').value.replace(/\D/g, ''), statsUrl: $('#dcst').value.trim(), reviews: revs.filter(r => r.name.trim() && r.text.trim()) } } });
      toast('Einstellungen gespeichert.');
    }));
  }

  /* =====================================================================
     SICHERHEIT
     ===================================================================== */
  async function pSecurity() {
    const log = await api('/api/team/audit');
    main.innerHTML = `<div class="head"><h1>Sicherheit</h1></div>
      <div class="grid2">
        <form class="panel" id="pwf" novalidate><h2>Team-Passwort ändern</h2>
          <label class="fl" for="c1">Aktuelles Passwort</label><input class="in" id="c1" type="password" autocomplete="current-password">
          <label class="u-5371db fl" for="c2">Neues Passwort</label><input class="in" id="c2" type="password" autocomplete="new-password" aria-describedby="rules2">
          <p class="hint" id="rules2">Mindestens 10 Zeichen und 3 von 4: kleine Buchstaben, große Buchstaben, Zahlen, Sonderzeichen.</p>
          <label class="u-5371db fl" for="c3">Neues Passwort bestätigen</label><input class="in" id="c3" type="password" autocomplete="new-password">
          <p class="err-box" id="pwErr" role="alert"></p>
          <button class="u-5371db btn primary">Passwort ändern</button>
          <p class="u-5371db hint">Danach werden alle anderen Geräte abgemeldet.</p></form>
        <div class="panel"><h2>Sitzungen</h2><p>Du bist auf diesem Gerät angemeldet. Sitzungen laufen nach 8 Stunden ab.</p><button class="u-002535 btn ghost" id="lall">Alle anderen Geräte abmelden</button>
          <h2 class="u-b89a77">Schutz</h2><ul class="u-8ae1e2 bullets"><li>Passwort wird nur als scrypt-Hash gespeichert</li><li>Max. 5 Fehlversuche pro 15 Minuten</li><li>Jede Änderung wird protokolliert</li></ul></div>
      </div>
      <div class="panel tw"><h2>Protokoll (letzte 300 Einträge)</h2><table class="t"><thead><tr><th>Zeit</th><th>Wer</th><th>Aktion</th><th>Details</th></tr></thead><tbody>${log.map(l => `<tr><td class="small">${dt(l.at)}</td><td>${esc(l.user)}</td><td><span class="pill">${esc(l.action)}</span></td><td>${esc(l.detail)}</td></tr>`).join('')}</tbody></table></div>`;
    $('#pwf').addEventListener('submit', async e => {
      e.preventDefault(); $('#pwErr').textContent = '';
      try { await api('/api/team/password', { method: 'POST', body: { current: $('#c1').value, next: $('#c2').value, confirm: $('#c3').value } }); ['c1', 'c2', 'c3'].forEach(i => { $('#' + i).value = ''; }); toast('Passwort wurde geändert.'); pSecurity(); }
      catch (err) { $('#pwErr').textContent = err.message; }
    });
    $('#lall').addEventListener('click', e => busy(e.currentTarget, async () => { await api('/api/team/sessions/logout-all', { method: 'POST' }); toast('Alle anderen Geräte wurden abgemeldet.'); }));
  }

  /* Version 6: Schnittstelle für team-extras.js (Rabattcodes, Gutscheine, Shop-Status …) */
  window.AyvoTeam = { api, esc, eur, dt, toast, busy, main, refreshCounts, ORDER, PAY, setDirty: (v, guard) => { dirty = v; leaveGuard = guard || null; }, me: () => me };
  document.getElementById('bootNote')?.remove();
  boot().catch(err => { showLogin(); $('#loginErr').textContent = err.message; });
})();
