/* =====================================================================
   AYVO Team-Panel – Version 6: neue Bereiche
   Shop-Status (Bestell-Schalter, Demo-Hinweis, Aktionsleiste …), Rabattcodes,
   Sets, Gutscheinkarten, Bewertungen, Retouren, Garantie, „Benachrichtige
   mich“, Umsatz, Besucher-Statistik, Mitarbeiter & Rollen, Veröffentlichen
   (Netlify), Bestellung: Notizen, Sendungsnummer, Versandlabel.
   Der Server prüft jede Anfrage selbst (Login, CSRF, Rolle).
   ===================================================================== */
(() => {
  'use strict';
  const T = window.AyvoTeam; if (!T) return;
  const { api, esc, eur, dt, toast, busy, main } = T;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const d10 = s => (s ? new Date(s + (s.length === 10 ? 'T12:00' : '')).toLocaleDateString('de-DE') : '–');
  const ICON = {
    power: '<path d="M12 3v8"/><path d="M6.3 6.3a8 8 0 1 0 11.4 0"/>', percent: '<path d="M19 5 5 19"/><circle cx="7" cy="7" r="2.5"/><circle cx="17" cy="17" r="2.5"/>', gift: '<rect x="3" y="8" width="18" height="13" rx="2"/><path d="M12 8v13M3 12h18M12 8S10 3 7.5 4 9 8 12 8zm0 0s2-5 4.5-4S15 8 12 8z"/>',
    layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>', star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>', back: '<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
    shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/>', bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/>', chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.5a5 5 0 0 1 5.5 5"/>', upload: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v4h16v-4"/>',
  };
  const I = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;
  const pill = (txt, cls = '') => `<span class="pill ${cls}">${esc(txt)}</span>`;
  const head = (h, sub, right = '') => `<div class="head"><div><h1>${h}</h1>${sub ? `<p class="muted">${sub}</p>` : ''}</div>${right}</div>`;
  const yes = (v) => v ? 'checked' : '';

  /* ---------------- Navigation (6.1): Gruppen zum Aufklappen, Suche, Handy-Menü ----------------
     Die vorhandenen Links aus index.html werden wiederverwendet (gleiche data-nav), nur neu sortiert. */
  Object.assign(ICON, {
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
    scale: '<path d="M12 3v18M5 21h14M6 7h12"/><path d="m6 7-3 7a3 3 0 0 0 6 0zM18 7l-3 7a3 3 0 0 0 6 0z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  });
  const nav = $('#sideNav');
  const link = (h, k, icon, label) => `<a href="#/${h}" data-nav="${h}">${I(icon)}<span>${label}</span>${k ? `<span class="cnt" data-count="${k}" hidden></span>` : ''}</a>`;
  const NAV = [
    { id: 'start', label: '', items: ['', 'shop'] },
    { id: 'verkauf', label: 'Verkauf', items: ['bestellungen', 'nachrichten', 'retouren', 'benachrichtigen'] },
    { id: 'marketing', label: 'Marketing', items: ['events', 'rabatte', 'gutscheine', 'sets', 'bewertungen'] },
    { id: 'katalog', label: 'Shop-Inhalte', items: ['produkte', 'neu', 'kategorien', 'konfigurator', 'startseite', 'medien'] },
    { id: 'zahlen', label: 'Zahlen', items: ['umsatz', 'statistik'] },
    { id: 'einst', label: 'Einstellungen', items: ['zahlung', 'einstellungen', 'rechtliches', 'garantie', 'mitarbeiter', 'sicherheit', 'veroeffentlichen', 'daten'] },
  ];
  const NEW = { shop: ['', 'power', 'Shop-Status'], events: ['', 'calendar', 'Events'], rabatte: ['', 'percent', 'Rabattcodes'], gutscheine: ['', 'gift', 'Gutscheinkarten'], sets: ['', 'layers', 'Sets'],
    bewertungen: ['reviews', 'star', 'Bewertungen'], retouren: ['returns', 'back', 'Retouren'], garantie: ['', 'shield', 'Garantie'], benachrichtigen: ['', 'bell', 'Benachrichtigen'],
    umsatz: ['', 'chart', 'Umsatz'], statistik: ['', 'eye', 'Besucher'], mitarbeiter: ['', 'users', 'Mitarbeiter'], rechtliches: ['', 'scale', 'Rechtliches'], daten: ['', 'database', 'Daten & Sicherung'],
    veroeffentlichen: ['', 'upload', 'Veröffentlichen'] };
  const LS = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { } } };
  const closed = new Set(JSON.parse(LS.get('ayvo.team.nav') || '[]'));
  if (nav && !nav.dataset.v61) {
    nav.dataset.v61 = '1';
    const old = Object.fromEntries($$('a[data-nav]', nav).map(a => [a.dataset.nav, a]));
    // Texte etwas klarer
    if (old.einstellungen) $('span', old.einstellungen).textContent = 'Versand & Texte';
    const get = k => old[k] || (NEW[k] && (k !== 'veroeffentlichen' || window.AYVO_DEMO) ? Object.assign(document.createElement('template'), { innerHTML: link(k, ...NEW[k]) }).content.firstChild : null);
    nav.innerHTML = `<div class="nav-find"><label class="sr" for="navFind">Seite suchen</label>${I('search')}<input id="navFind" type="search" placeholder="Seite suchen …" autocomplete="off"></div>`;
    for (const g of NAV) {
      const links = g.items.map(get).filter(Boolean);
      if (!g.label) { links.forEach(a => nav.appendChild(a)); continue; }
      const box = document.createElement('div'); box.className = 'ng'; box.dataset.g = g.id;
      const open = !closed.has(g.id);
      box.innerHTML = `<button type="button" class="ng-h" aria-expanded="${open}" aria-controls="ng-${g.id}"><span>${g.label}</span><span class="ng-cnt" hidden></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button><div class="ng-b" id="ng-${g.id}" ${open ? '' : 'hidden'}></div>`;
      links.forEach(a => $('.ng-b', box).appendChild(a));
      nav.appendChild(box);
    }
    const setOpen = (box, o, remember = true) => {
      $('.ng-h', box).setAttribute('aria-expanded', String(o)); $('.ng-b', box).hidden = !o;
      if (remember) { o ? closed.delete(box.dataset.g) : closed.add(box.dataset.g); LS.set('ayvo.team.nav', JSON.stringify([...closed])); }
    };
    $$('.ng-h', nav).forEach(b => b.onclick = () => setOpen(b.parentElement, b.getAttribute('aria-expanded') !== 'true'));
    // Suche: filtert Links, öffnet passende Gruppen; Enter öffnet den ersten Treffer
    const find = $('#navFind');
    find.oninput = () => {
      const q = find.value.trim().toLowerCase();
      $$('a[data-nav]', nav).forEach(a => { a.classList.toggle('nav-miss', !!q && !a.textContent.toLowerCase().includes(q)); });
      $$('.ng', nav).forEach(box => { const any = $$('a[data-nav]:not(.nav-miss):not([hidden])', box).length; box.hidden = !!q && !any; if (q) { $('.ng-h', box).setAttribute('aria-expanded', 'true'); $('.ng-b', box).hidden = false; } else setOpen(box, !closed.has(box.dataset.g), false); });
    };
    find.onkeydown = e => { if (e.key === 'Enter') { const a = $('a[data-nav]:not(.nav-miss):not([hidden])', nav); if (a) { location.hash = a.getAttribute('href'); find.value = ''; find.oninput(); } } if (e.key === 'Escape') { find.value = ''; find.oninput(); } };
    // Zähler einer zugeklappten Gruppe oben anzeigen
    const sumCounts = () => $$('.ng', nav).forEach(box => { const n = $$('.cnt:not([hidden])', box).reduce((s, c) => s + (+c.textContent || 0), 0); const el = $('.ng-cnt', box); if (el.hidden !== !n) el.hidden = !n; if (el.textContent !== String(n)) el.textContent = n; });
    new MutationObserver(sumCounts).observe(nav, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });
    // Handy: Menü schließt bei Klick daneben oder mit Esc
    const side = $('#side');
    if (side && !$('#sideShade')) {
      side.insertAdjacentHTML('afterend', '<div class="side-shade" id="sideShade" hidden></div>');
      const shade = $('#sideShade');
      const sync = () => { const o = side.classList.contains('open'); shade.hidden = !o; document.body.classList.toggle('nav-open', o); if (o) setTimeout(() => ($('a[aria-current]', nav) || $('a', nav)).focus({ preventScroll: false }), 60); };
      new MutationObserver(sync).observe(side, { attributes: true, attributeFilter: ['class'] });
      shade.onclick = () => { side.classList.remove('open'); $('#sideToggle')?.setAttribute('aria-expanded', 'false'); };
      addEventListener('keydown', e => { if (e.key === 'Escape' && side.classList.contains('open')) { shade.onclick(); $('#sideToggle')?.focus(); } });
    }
  }
  // Aktiver Menüpunkt + dessen Gruppe aufklappen
  function markNav() {
    const [a, b] = location.hash.replace(/^#\/?/, '').split('/');
    const key = a === 'produkt' ? (b === 'neu' ? 'neu' : 'produkte') : a === 'bestellung' ? 'bestellungen' : (a || '').split('?')[0];
    $$('#sideNav a[data-nav]').forEach(x => x.toggleAttribute('aria-current', x.dataset.nav === key));
    const cur = $('#sideNav a[aria-current]'); const box = cur && cur.closest('.ng');
    if (box && $('.ng-b', box).hidden) { $('.ng-h', box).setAttribute('aria-expanded', 'true'); $('.ng-b', box).hidden = false; }
    const tm = $('.top-mobile b'); if (tm) tm.textContent = cur ? cur.querySelector('span').textContent : 'AYVO Team';
  }
  addEventListener('hashchange', () => setTimeout(markNav, 0));

  /* ---------------- Shop-Status ---------------- */
  async function pShop() {
    const s = await api('/api/team/shop');
    const comp = (s.compat || []).map(x => ({ ...x }));
    const pf = (s.privacyFaq || []).map(x => ({ ...x }));
    const ST = { ja: 'Passt', geplant: 'Geplant', nein: 'Nicht unterstützt', unklar: 'Wird geprüft' };
    main.innerHTML = head('Shop-Status', 'Verkauf freischalten, Hinweise, Aktionen und Texte.') + `
      <section class="panel big-switch ${s.ordersOpen ? 'on' : 'off'}" id="ordBox">
        <div><h2>Bestellungen ${s.ordersOpen ? 'sind FREIGESCHALTET' : 'sind GESPERRT'}</h2>
        <p class="muted">${s.ordersOpen ? 'Kunden können jetzt bestellen und bezahlen.' : 'Niemand kann bestellen. Kunden sehen an der Kasse den Text unten und können sich in die Warteliste eintragen.'}</p></div>
        <label class="switch xl"><input type="checkbox" id="sOpen" ${yes(s.ordersOpen)}><span aria-hidden="true"></span><b>${s.ordersOpen ? 'An' : 'Aus'}</b></label></section>
      <section class="panel maint-box ${(s.maintenance || {}).enabled ? 'on' : ''}" id="maintBox"><div class="pay-h"><div><h2>Wartungsmodus</h2><p class="muted small">An = Besucher sehen nur „Gleich wieder da“ (Impressum + Datenschutz bleiben erreichbar), niemand kann bestellen. Du selbst kannst den Shop trotzdem ansehen: <a href="/?vorschau=1" target="_blank" rel="noopener">Shop mit Vorschau öffnen ↗</a></p></div>
        <label class="switch"><input type="checkbox" id="sMaint" ${yes((s.maintenance || {}).enabled)}><span aria-hidden="true"></span><b>${(s.maintenance || {}).enabled ? 'An' : 'Aus'}</b></label></div>
        <div class="grid2"><div><label class="fl" for="sMaintU">Bis (Uhrzeit, optional)</label><input class="in" id="sMaintU" type="time" value="${esc((s.maintenance || {}).until || '')}"></div><div><label class="fl" for="sMaintL">Stichwort (klein unter der Überschrift)</label><input class="in" id="sMaintL" maxlength="40" value="${esc((s.maintenance || {}).label ?? 'Update')}"></div></div>
        <label class="fl" for="sMaintT">Text für Besucher</label><input class="in" id="sMaintT" maxlength="300" value="${esc((s.maintenance || {}).text || '')}">
        <p class="muted small">Überschrift wird automatisch: „Wartungsarbeiten bis 20:00 Uhr“ (ohne Uhrzeit nur „Wartungsarbeiten“). Die Seite prüft jede Minute von selbst, ob der Shop wieder offen ist.</p></section>
      <div class="grid2">
        <section class="panel"><h2>Text, solange gesperrt</h2><textarea class="in" id="sClosed" rows="3" maxlength="300">${esc(s.closedText)}</textarea></section>
        <section class="panel"><h2>Hinweis: Bilder sind Demos</h2><label class="fl"><input type="checkbox" id="sDemoOn" ${yes(s.demoNotice.enabled)}> Hinweis anzeigen (Startseite, Produkte, Fußzeile)</label><textarea class="in" id="sDemo" rows="2" maxlength="300">${esc(s.demoNotice.text)}</textarea></section>
        <section class="panel"><h2>Aktionsleiste ganz oben</h2><label class="fl"><input type="checkbox" id="sAnnOn" ${yes(s.announce.enabled)}> Anzeigen</label><input class="in" id="sAnn" maxlength="160" value="${esc(s.announce.text)}" placeholder="z. B. Vorbestellen und 10 % sparen"><label class="u-d43169 fl" for="sAnnL">Link <small class="muted">optional, z. B. /store</small></label><input class="in" id="sAnnL" maxlength="200" value="${esc(s.announce.link)}"></section>
        <section class="panel"><h2>Vorbestell-Bonus</h2><label class="fl"><input type="checkbox" id="sPbOn" ${yes(s.preorderBonus.enabled)}> Bonus für vorbestellbare Produkte</label>
          <div class="grid2"><div><label class="fl" for="sPbP">Rabatt in %</label><input class="in" id="sPbP" type="number" min="0" max="50" value="${s.preorderBonus.percent}"></div><div><label class="fl" for="sPbL">für die ersten … Bestellungen</label><input class="in" id="sPbL" type="number" min="0" value="${s.preorderBonus.limit}"></div></div>
          <label class="fl" for="sPbT">Text im Shop</label><input class="in" id="sPbT" maxlength="80" value="${esc(s.preorderBonus.label)}"></section>
        <section class="panel"><h2>Lager &amp; Cookie-Hinweis</h2><label class="fl" for="sLow">Lagerwarnung ab … Stück</label><input class="in" id="sLow" type="number" min="0" value="${s.lowStockAt}"><label class="u-5371db fl"><input type="checkbox" id="sCookie" ${yes(s.cookieBanner !== false)}> Cookie-/Speicher-Hinweis zeigen</label><p class="hint">Der Shop nutzt keine Tracking-Cookies. Der Hinweis erklärt das kurz.</p></section>
        <section class="panel"><h2>Suchmaschinen &amp; Google Shopping</h2><label class="fl" for="sUrl">Adresse deiner Website</label><input class="in" id="sUrl" value="${esc(s.seo.siteUrl)}" placeholder="https://ayvo-home.eu"><label class="u-d43169 fl" for="sDesc">Beschreibung (max. 170 Zeichen)</label><input class="in" id="sDesc" maxlength="170" value="${esc(s.seo.description)}">
          <p class="hint">Produkt-Feed für Google Merchant Center: <code>${esc((s.seo.siteUrl || location.origin) + '/feed.xml')}</code> · Sitemap: <code>/sitemap.xml</code>${window.AYVO_DEMO ? '<br>Netlify: Feed und Sitemap werden beim Bauen erzeugt – nach Änderungen „Veröffentlichen“.' : ''}</p></section>
      </div>
      <section class="panel"><h2>Texte in Bestätigungs-E-Mails</h2><div class="grid2">
        ${[['bestellung', 'Bestellung (Vorkasse)'], ['mollie', 'Bestellung (Mollie)'], ['anfrage', 'Anfrage'], ['versand', 'Versand-Nachricht'], ['bezahlt', 'Zahlung angekommen'], ['zahlung_fehlgeschlagen', 'Zahlung hat nicht geklappt'], ['storniert', 'Storniert']].map(([k, l]) => `<div><label class="fl" for="mt-${k}">${l}</label><textarea class="in" id="mt-${k}" rows="3" maxlength="600">${esc(s.mailTexts[k] || '')}</textarea></div>`).join('')}</div>
        <p class="hint">Erscheint in der E-Mail nach „Hallo Vorname,“. Die Versand-Nachricht schickst du in der Bestellung mit „Versand-Mail“.</p></section>
      <section class="panel"><h2>Kompatibilitäts-Check <small class="muted">(Seite /kompatibel)</small></h2><p class="hint">Nur eintragen, was wirklich stimmt – Kunden verlassen sich darauf.</p><div id="compList"></div><button type="button" class="btn ghost sm" id="compAdd">+ System hinzufügen</button></section>
      <section class="panel"><h2>Datenschutz-FAQ <small class="muted">(Seite /datenschutz-faq und Hilfe)</small></h2><div id="pfList"></div><button type="button" class="btn ghost sm" id="pfAdd">+ Frage hinzufügen</button></section>
      <section class="panel"><h2>Rechtstexte-Vorlagen</h2><p>Impressum, Datenschutz, AGB, Widerruf, Versand und Zahlung als <b>Vorlage mit [Platzhaltern]</b>. Es werden nur Texte ersetzt, die noch „[Platzhalter …]“ sind. Danach unter <a href="#/einstellungen">Versand &amp; Texte</a> ausfüllen und am besten prüfen lassen.</p><button type="button" class="btn ghost sm" id="legalTpl">Vorlagen einfügen</button></section>
      <div class="savebar"><span class="u-6129ef muted small" id="sDirty"></span><button type="button" class="btn primary" id="sSave">Shop-Status speichern</button></div>`;
    const drawComp = () => { $('#compList').innerHTML = comp.map((c, i) => `<div class="row-ed"><input class="in" data-c="${i}" data-k="name" value="${esc(c.name)}" placeholder="z. B. Philips Hue" aria-label="System"><select class="in" data-c="${i}" data-k="status" aria-label="Status">${Object.entries(ST).map(([k, v]) => `<option value="${k}" ${c.status === k ? 'selected' : ''}>${v}</option>`).join('')}</select><input class="in" data-c="${i}" data-k="note" value="${esc(c.note)}" placeholder="Hinweis (optional)" aria-label="Hinweis"><button type="button" class="link-btn" data-cdel="${i}">Entfernen</button></div>`).join('') || '<p class="muted small">Noch leer.</p>';
      $$('[data-c]').forEach(x => x.oninput = x.onchange = () => { comp[+x.dataset.c][x.dataset.k] = x.value; mark(); }); $$('[data-cdel]').forEach(b => b.onclick = () => { comp.splice(+b.dataset.cdel, 1); drawComp(); mark(); }); };
    const drawPf = () => { $('#pfList').innerHTML = pf.map((f, i) => `<div class="pf-ed"><input class="in" data-f="${i}" data-k="q" value="${esc(f.q)}" placeholder="Frage" aria-label="Frage"><textarea class="in" data-f="${i}" data-k="a" rows="2" placeholder="Antwort" aria-label="Antwort">${esc(f.a)}</textarea><button type="button" class="link-btn" data-fdel="${i}">Entfernen</button></div>`).join('');
      $$('[data-f]').forEach(x => x.oninput = () => { pf[+x.dataset.f][x.dataset.k] = x.value; mark(); }); $$('[data-fdel]').forEach(b => b.onclick = () => { pf.splice(+b.dataset.fdel, 1); drawPf(); mark(); }); };
    const mark = () => { if (!$('#sDirty')) return main.removeEventListener('input', mark); T.setDirty(true, () => confirm('Es gibt ungespeicherte Änderungen. Trotzdem verlassen?')); $('#sDirty').textContent = 'Ungespeicherte Änderungen'; };
    drawComp(); drawPf();
    main.addEventListener('input', mark);
    $('#compAdd').onclick = () => { comp.push({ name: '', status: 'unklar', note: '' }); drawComp(); };
    $('#pfAdd').onclick = () => { pf.push({ q: '', a: '' }); drawPf(); };
    $('#sMaint').onchange = e => { $('#maintBox').classList.toggle('on', e.target.checked); e.target.parentElement.querySelector('b').textContent = e.target.checked ? 'An' : 'Aus'; };
    $('#sOpen').onchange = e => { $('#ordBox').className = 'panel big-switch ' + (e.target.checked ? 'on' : 'off'); $('#ordBox b').textContent = e.target.checked ? 'An' : 'Aus'; $('#ordBox h2').textContent = 'Bestellungen ' + (e.target.checked ? 'werden FREIGESCHALTET (noch speichern)' : 'werden GESPERRT (noch speichern)'); };
    $('#legalTpl').onclick = e => busy(e.currentTarget, async () => { const r = await api('/api/team/legal-template', { method: 'POST', body: { key: 'alle' } }); toast(r.done.length ? `Vorlagen eingefügt: ${r.done.join(', ')}` : 'Alle Texte sind schon ausgefüllt – nichts überschrieben.'); });
    $('#sSave').onclick = e => busy(e.currentTarget, async () => {
      if ($('#sOpen').checked && !s.ordersOpen && !confirm('Bestellungen jetzt FREISCHALTEN? Ab dann können Kunden verbindlich bestellen.')) return;
      await api('/api/team/shop', { method: 'PUT', body: {
        ordersOpen: $('#sOpen').checked, maintenance: { enabled: $('#sMaint').checked, text: $('#sMaintT').value, until: $('#sMaintU').value, label: $('#sMaintL').value }, closedText: $('#sClosed').value, demoNotice: { enabled: $('#sDemoOn').checked, text: $('#sDemo').value },
        announce: { enabled: $('#sAnnOn').checked, text: $('#sAnn').value, link: $('#sAnnL').value.trim() },
        preorderBonus: { enabled: $('#sPbOn').checked, percent: +$('#sPbP').value || 0, limit: +$('#sPbL').value || 0, label: $('#sPbT').value },
        lowStockAt: +$('#sLow').value || 0, cookieBanner: $('#sCookie').checked,
        mailTexts: Object.fromEntries(['bestellung', 'mollie', 'anfrage', 'versand', 'bezahlt', 'zahlung_fehlgeschlagen', 'storniert'].map(k => [k, $('#mt-' + k).value])),
        compat: comp.filter(c => c.name.trim()), privacyFaq: pf.filter(f => f.q.trim() && f.a.trim()), seo: { siteUrl: $('#sUrl').value.trim(), description: $('#sDesc').value } } });
      T.setDirty(false); toast('Gespeichert.' + (window.AYVO_DEMO ? ' Für alle Besucher: „Veröffentlichen“.' : '')); pShop();
    });
  }

  /* ---------------- Rabattcodes ---------------- */
  async function pDiscounts() {
    const list = await api('/api/team/discounts');
    const today = new Date().toISOString().slice(0, 10);
    const state = x => !x.active ? ['Inaktiv', ''] : x.expiresAt && x.expiresAt < today ? ['Abgelaufen', 'warn'] : x.maxUses != null && x.used >= x.maxUses ? ['Aufgebraucht', 'warn'] : x.startsAt && x.startsAt > today ? ['Startet bald', 'warn'] : ['Aktiv', 'ok'];
    main.innerHTML = head('Rabattcodes', 'Codes, die Kunden an der Kasse eingeben.', '<button class="btn primary sm" id="dNew">+ Neuer Code</button>') + `
      <div id="dForm"></div>
      <div class="panel tw"><table class="t"><thead><tr><th>Code</th><th>Rabatt</th><th>Regeln</th><th>Benutzt</th><th>Status</th><th></th></tr></thead><tbody>
      ${list.map(x => { const [st, cls] = state(x); return `<tr><td><b class="mono">${esc(x.code)}</b>${x.note ? `<div class="small muted">${esc(x.note)}</div>` : ''}</td><td>${x.type === 'percent' ? x.value + ' %' : eur(x.value)}</td>
        <td class="small">${[x.minOrder ? 'ab ' + eur(x.minOrder) : '', x.maxUses != null ? `max. ${x.maxUses}× gesamt` : '', x.maxPerCustomer != null ? `max. ${x.maxPerCustomer}× pro Kunde` : '', x.startsAt ? 'ab ' + d10(x.startsAt) : '', x.expiresAt ? 'bis ' + d10(x.expiresAt) : ''].filter(Boolean).join(' · ') || 'keine'}</td>
        <td>${x.used}${x.maxUses != null ? ' / ' + x.maxUses : ''}</td><td>${pill(st, cls)}</td>
        <td class="u-4ddbe9"><button class="btn ghost sm" data-ed="${x.id}">Bearbeiten</button> <button class="btn ghost sm" data-tg="${x.id}">${x.active ? 'Deaktivieren' : 'Aktivieren'}</button> <button class="link-btn" data-rm="${x.id}">Löschen</button></td></tr>`; }).join('') || '<tr><td colspan="6" class="muted">Noch keine Rabattcodes. Leg mit „+ Neuer Code“ den ersten an.</td></tr>'}</tbody></table></div>
      <p class="hint">Benutzt = Bestellungen mit diesem Code (stornierte zählen nicht). Pro Kunde zählt die E-Mail-Adresse.${window.AYVO_DEMO ? ' <b>Netlify-Version:</b> Es zählen nur Bestellungen, die in diesem Browser liegen. Grenzen „gesamt“ und „pro Kunde“ sind dort nicht sicher – das geht nur mit dem Server. Neue Codes nach dem Speichern veröffentlichen.' : ''}</p>`;
    const form = x => {
      x = x || { code: '', type: 'percent', value: 10, active: true, minOrder: null, maxUses: null, maxPerCustomer: 1, startsAt: '', expiresAt: '', note: '' };
      $('#dForm').innerHTML = `<section class="panel"><h2>${x.id ? 'Code bearbeiten' : 'Neuer Rabattcode'}</h2><div class="grid3">
        <div><label class="fl" for="fc">Code *</label><div class="code-row"><input class="in mono" id="fc" value="${esc(x.code)}" maxlength="30" autocapitalize="characters"><button type="button" class="btn ghost sm" id="fGen">Zufall</button></div></div>
        <div><label class="fl" for="ft">Art</label><select class="in" id="ft"><option value="percent" ${x.type === 'percent' ? 'selected' : ''}>Prozent (%)</option><option value="amount" ${x.type === 'amount' ? 'selected' : ''}>Betrag (€)</option></select></div>
        <div><label class="fl" for="fv">Wert *</label><input class="in" id="fv" type="number" min="0.01" step="0.01" value="${x.value}"></div>
        <div><label class="fl" for="fm">Mindestbestellwert (€)</label><input class="in" id="fm" type="number" min="0" step="0.01" value="${x.minOrder ?? ''}" placeholder="keiner"></div>
        <div><label class="fl" for="fu">Max. Nutzung gesamt</label><input class="in" id="fu" type="number" min="1" value="${x.maxUses ?? ''}" placeholder="unbegrenzt"></div>
        <div><label class="fl" for="fpc">Max. pro Kunde</label><input class="in" id="fpc" type="number" min="1" value="${x.maxPerCustomer ?? ''}" placeholder="unbegrenzt"></div>
        <div><label class="fl" for="fs">Gültig ab</label><input class="in" id="fs" type="date" value="${esc(x.startsAt || '')}"></div>
        <div><label class="fl" for="fe">Ablaufdatum (letzter Tag)</label><input class="in" id="fe" type="date" value="${esc(x.expiresAt || '')}"></div>
        <div><label class="fl" for="fn">Notiz (nur intern)</label><input class="in" id="fn" maxlength="120" value="${esc(x.note || '')}" placeholder="z. B. Instagram-Aktion"></div>
        <div class="full"><label class="switch"><input type="checkbox" id="fa" ${yes(x.active)}><span aria-hidden="true"></span><b>Aktiv</b></label></div></div>
        <div class="u-553a64 row"><button class="btn primary sm" id="fSave">${x.id ? 'Speichern' : 'Code anlegen'}</button><button class="btn ghost sm" id="fCancel">Abbrechen</button></div></section>`;
      $('#fGen').onclick = () => { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; const r = crypto.getRandomValues(new Uint8Array(8)); $('#fc').value = 'AYVO' + [...r].map(b => A[b % A.length]).join(''); };
      $('#fCancel').onclick = () => { $('#dForm').innerHTML = ''; };
      $('#fSave').onclick = e => busy(e.currentTarget, async () => {
        const num = id => $(id).value === '' ? null : +$(id).value;
        const body = { code: $('#fc').value, type: $('#ft').value, value: +$('#fv').value, minOrder: num('#fm'), maxUses: num('#fu'), maxPerCustomer: num('#fpc'), startsAt: $('#fs').value, expiresAt: $('#fe').value, note: $('#fn').value, active: $('#fa').checked };
        await api('/api/team/discounts' + (x.id ? '/' + x.id : ''), { method: x.id ? 'PUT' : 'POST', body }); toast('Gespeichert.'); pDiscounts();
      });
      $('#fc').focus();
    };
    $('#dNew').onclick = () => form();
    $$('[data-ed]').forEach(b => b.onclick = () => form(list.find(x => x.id === b.dataset.ed)));
    $$('[data-tg]').forEach(b => b.onclick = e => busy(e.currentTarget, async () => { const x = list.find(y => y.id === b.dataset.tg); await api('/api/team/discounts/' + x.id, { method: 'PUT', body: { ...x, active: !x.active } }); pDiscounts(); }));
    $$('[data-rm]').forEach(b => b.onclick = e => busy(e.currentTarget, async () => { if (!confirm('Code wirklich löschen?')) return; await api('/api/team/discounts/' + b.dataset.rm, { method: 'DELETE' }); pDiscounts(); }));
  }

  /* ---------------- Gutscheinkarten ---------------- */
  async function pGift() {
    const list = await api('/api/team/giftcards');
    main.innerHTML = head('Gutscheinkarten', 'Gekaufte und selbst erstellte Gutscheine. Kunden lösen sie an der Kasse ein.', '<button class="btn primary sm" id="gNew">+ Gutschein erstellen</button>') + `<div id="gForm"></div>
      <div class="panel tw"><table class="t"><thead><tr><th>Code</th><th>Wert</th><th>Guthaben</th><th>Herkunft</th><th>Status</th><th></th></tr></thead><tbody>
      ${list.map(g => `<tr><td><b class="mono">${esc(g.code)}</b>${g.note ? `<div class="small muted">${esc(g.note)}</div>` : ''}</td><td>${eur(g.value)}</td><td><b>${eur(g.balance)}</b>${(g.uses || []).length ? `<div class="small muted">${g.uses.map(u => esc(u.order) + ': −' + eur(u.amount)).join(', ')}</div>` : ''}</td>
        <td class="small">${g.orderNumber ? 'Gekauft: ' + esc(g.orderNumber) : 'Von Hand'} · ${dt(g.createdAt)}${g.expiresAt ? ' · bis ' + d10(g.expiresAt) : ''}</td><td>${g.active ? pill('Aktiv', 'ok') : pill(g.orderNumber && !g.blocked ? 'Wartet auf Zahlung' : 'Gesperrt', 'warn')}</td>
        <td><button class="btn ghost sm" data-tg="${g.id}">${g.active ? 'Sperren' : 'Aktivieren'}</button></td></tr>`).join('') || '<tr><td colspan="6" class="muted">Noch keine Gutscheinkarten. Gekaufte Karten erscheinen hier automatisch (Produkt „AYVO Gutscheinkarte“).</td></tr>'}</tbody></table></div>
      <p class="hint">Gekaufte Karten werden aktiv, sobald die Bestellung bezahlt ist (Mollie automatisch, Vorkasse mit „Zahlung eingegangen“).${window.AYVO_DEMO ? ' <b>Netlify-Version:</b> Das Guthaben wird nur in dem Browser abgezogen, in dem bestellt wurde – bitte Einlösungen von Hand prüfen. Sicher geht das nur mit dem Server.' : ''}</p>`;
    $('#gNew').onclick = () => {
      $('#gForm').innerHTML = `<section class="panel"><h2>Gutschein erstellen</h2><div class="grid3"><div><label class="fl" for="gv">Wert (€) *</label><input class="in" id="gv" type="number" min="1" max="5000" value="50"></div><div><label class="fl" for="ge">Gültig bis</label><input class="in" id="ge" type="date"></div><div><label class="fl" for="gn">Notiz</label><input class="in" id="gn" placeholder="z. B. Gewinnspiel"></div></div><button class="u-002535 btn primary sm" id="gSave">Erstellen</button></section>`;
      $('#gSave').onclick = e => busy(e.currentTarget, async () => { const g = await api('/api/team/giftcards', { method: 'POST', body: { value: +$('#gv').value, expiresAt: $('#ge').value, note: $('#gn').value } }); toast('Erstellt: ' + g.code); pGift(); });
    };
    $$('[data-tg]').forEach(b => b.onclick = e => busy(e.currentTarget, async () => { const g = list.find(x => x.id === b.dataset.tg); await api('/api/team/giftcards/' + g.id, { method: 'PUT', body: { ...g, active: !g.active } }); pGift(); }));
  }

  /* ---------------- Sets ---------------- */
  async function pSets() {
    const [list, products] = await Promise.all([api('/api/team/bundles'), api('/api/team/products')]);
    const name = id => products.find(p => p.id === id)?.name || '(gelöscht)';
    main.innerHTML = head('Sets', 'Kauft jemand alle Produkte eines Sets, gibt es automatisch Rabatt.', '<button class="btn primary sm" id="bNew">+ Neues Set</button>') + `<div id="bForm"></div>
      <div class="panel tw"><table class="t"><thead><tr><th>Set</th><th>Produkte</th><th>Rabatt</th><th>Status</th><th></th></tr></thead><tbody>
      ${list.map(b => `<tr><td><b>${esc(b.name)}</b>${b.text ? `<div class="small muted">${esc(b.text)}</div>` : ''}</td><td class="small">${b.productIds.map(name).map(esc).join(' + ')}</td><td>−${b.percent} %</td><td>${b.active ? pill('Aktiv', 'ok') : pill('Aus')}</td><td><button class="btn ghost sm" data-ed="${b.id}">Bearbeiten</button> <button class="link-btn" data-rm="${b.id}">Löschen</button></td></tr>`).join('') || '<tr><td colspan="5" class="muted">Noch keine Sets.</td></tr>'}</tbody></table></div>`;
    const form = b => {
      b = b || { name: '', text: '', productIds: [], percent: 10, active: true };
      $('#bForm').innerHTML = `<section class="panel"><h2>${b.id ? 'Set bearbeiten' : 'Neues Set'}</h2><div class="grid2"><div><label class="fl" for="bn">Name *</label><input class="in" id="bn" value="${esc(b.name)}" maxlength="60" placeholder="z. B. Wand-Set"></div><div><label class="fl" for="bp">Rabatt in % (1–50)</label><input class="in" id="bp" type="number" min="1" max="50" value="${b.percent}"></div>
        <div class="full"><label class="fl" for="bt">Kurzer Text</label><input class="in" id="bt" value="${esc(b.text)}" maxlength="200"></div>
        <div class="full"><p class="fl">Produkte (mind. 2)</p>${products.filter(p => p.status === 'published').map(p => `<label class="check"><input type="checkbox" value="${p.id}" ${b.productIds.includes(p.id) ? 'checked' : ''} data-bp> ${esc(p.name)} <span class="muted small">${eur(p.price)}</span></label>`).join('')}</div>
        <div class="full"><label class="switch"><input type="checkbox" id="ba" ${yes(b.active)}><span aria-hidden="true"></span><b>Aktiv</b></label></div></div>
        <button class="u-002535 btn primary sm" id="bSave">Speichern</button></section>`;
      $('#bSave').onclick = e => busy(e.currentTarget, async () => { await api('/api/team/bundles' + (b.id ? '/' + b.id : ''), { method: b.id ? 'PUT' : 'POST', body: { name: $('#bn').value, percent: +$('#bp').value, text: $('#bt').value, productIds: $$('[data-bp]:checked').map(x => x.value), active: $('#ba').checked } }); toast('Gespeichert.'); pSets(); });
    };
    $('#bNew').onclick = () => form();
    $$('[data-ed]').forEach(x => x.onclick = () => form(list.find(b => b.id === x.dataset.ed)));
    $$('[data-rm]').forEach(x => x.onclick = e => busy(e.currentTarget, async () => { if (!confirm('Set löschen?')) return; await api('/api/team/bundles/' + x.dataset.rm, { method: 'DELETE' }); pSets(); }));
  }

  /* ---------------- Bewertungen ---------------- */
  async function pReviews() {
    const [list, products] = await Promise.all([api('/api/team/reviews'), api('/api/team/products')]);
    const pn = id => products.find(p => p.id === id)?.name || '';
    const S = { neu: ['Neu – prüfen', 'warn'], ok: ['Veröffentlicht', 'ok'], abgelehnt: ['Abgelehnt', ''] };
    main.innerHTML = head('Bewertungen', 'Nur Kunden mit verschickter Bestellung können bewerten. Du gibst jede Bewertung frei.') +
      (list.map(r => `<div class="panel rv-adm"><h2>${'★'.repeat(r.rating)}<span class="muted">${'★'.repeat(5 - r.rating)}</span> ${esc(r.title || '')} ${pill(S[r.status][0], S[r.status][1])}</h2>
        <p class="small muted">${esc(pn(r.productId))} · ${esc(r.name)} · ${dt(r.at)}${r.orderNumber ? ' · ' + esc(r.orderNumber) : ''}</p><p class="u-d13b37">${esc(r.text)}</p>
        <label class="u-5371db fl" for="rr-${r.id}">Öffentliche Antwort <small class="muted">optional</small></label><textarea class="in" id="rr-${r.id}" rows="2" maxlength="600">${esc(r.reply || '')}</textarea>
        <div class="u-5371db row"><button class="btn primary sm" data-st="ok" data-id="${r.id}">Veröffentlichen</button><button class="btn ghost sm" data-st="abgelehnt" data-id="${r.id}">Ablehnen</button><button class="link-btn" data-rm="${r.id}">Löschen</button></div></div>`).join('') || '<div class="panel"><p class="muted">Noch keine Bewertungen.</p></div>') +
      '<p class="hint">Bitte keine Bewertungen erfinden oder schönen – das ist verboten (UWG). Kritik freundlich beantworten statt löschen.</p>';
    $$('[data-st]').forEach(b => b.onclick = e => busy(e.currentTarget, async () => { await api('/api/team/reviews/' + b.dataset.id, { method: 'PUT', body: { status: b.dataset.st, reply: $('#rr-' + b.dataset.id).value } }); toast('Gespeichert.'); T.refreshCounts(true); pReviews(); }));
    $$('[data-rm]').forEach(b => b.onclick = e => busy(e.currentTarget, async () => { if (!confirm('Bewertung löschen?')) return; await api('/api/team/reviews/' + b.dataset.rm, { method: 'DELETE' }); pReviews(); }));
  }

  /* ---------------- Retouren ---------------- */
  async function pReturns() {
    const list = await api('/api/team/returns');
    const ST = ['angemeldet', 'genehmigt', 'erhalten', 'erstattet', 'abgelehnt'];
    main.innerHTML = head('Retouren', 'Kunden melden Retouren auf ihrer Bestellseite an.') + (list.map(r => `<div class="panel"><h2>${esc(r.orderNumber)} · ${esc(r.name)} ${pill(r.status, r.status === 'angemeldet' ? 'warn' : r.status === 'erstattet' ? 'ok' : '')}</h2>
      <p class="small muted">${dt(r.at)} · <a href="mailto:${esc(r.email)}?subject=${encodeURIComponent('Deine Retoure ' + r.orderNumber)}">${esc(r.email)}</a></p>
      <p class="u-d43169">${r.items.map(i => `${i.qty} × ${esc(i.name)}`).join('<br>')}</p><p class="u-d43169"><b>Grund:</b> ${esc(r.reason)}${r.text ? ' – ' + esc(r.text) : ''}</p>
      <div class="u-5371db grid2"><div><label class="fl" for="rs-${r.id}">Status</label><select class="in" id="rs-${r.id}">${ST.map(s => `<option ${r.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div><div><label class="fl" for="rn-${r.id}">Notiz</label><input class="in" id="rn-${r.id}" value="${esc(r.teamNote || '')}"></div></div>
      <button class="u-5371db btn primary sm" data-sv="${r.id}">Speichern</button></div>`).join('') || '<div class="panel"><p class="muted">Keine Retouren.</p></div>') + '<p class="hint">Geld erstatten: in der Bestellung den Zahlungsstatus auf „Erstattet“ setzen und das Geld über Mollie bzw. per Überweisung zurückzahlen.</p>';
    $$('[data-sv]').forEach(b => b.onclick = e => busy(e.currentTarget, async () => { await api('/api/team/returns/' + b.dataset.sv, { method: 'PUT', body: { status: $('#rs-' + b.dataset.sv).value, teamNote: $('#rn-' + b.dataset.sv).value } }); toast('Gespeichert.'); T.refreshCounts(true); }));
  }

  /* ---------------- Garantie ---------------- */
  async function pWarranty() {
    const [list, sn] = await Promise.all([api('/api/team/warranty'), api('/api/team/warranty/serials')]);
    main.innerHTML = head('Garantie-Registrierungen', 'Seriennummern, die Kunden auf /garantie eintragen.') + `<div class="panel tw"><table class="t"><thead><tr><th>Seriennummer</th><th>Kunde</th><th>Bestellung</th><th>Kaufdatum</th><th>Status</th></tr></thead><tbody>
      ${list.map(w => `<tr><td class="mono"><b>${esc(w.serial)}</b><div class="small muted">${dt(w.at)}</div></td><td>${esc(w.name)}<div class="small"><a href="mailto:${esc(w.email)}">${esc(w.email)}</a></div></td><td>${esc(w.orderNumber || '–')}</td><td>${d10(w.bought)}</td>
        <td><select class="in" data-w="${w.id}" aria-label="Status">${[['neu', 'Neu'], ['geprueft', 'Geprüft'], ['abgelehnt', 'Abgelehnt']].map(([k, l]) => `<option value="${k}" ${w.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select></td></tr>`).join('') || '<tr><td colspan="5" class="muted">Noch keine Registrierungen.</td></tr>'}</tbody></table></div>
      <div class="panel"><h2>Gültige Seriennummern <span class="muted">(${sn.serials.length})</span></h2><p class="small muted">Nur diese Nummern können Kunden registrieren. Eine pro Zeile. Leer = Registrierung ist geschlossen.</p>
        <label class="sr" for="snList">Gültige Seriennummern</label><textarea class="in" id="snList" rows="8" spellcheck="false" placeholder="AY-XXXX-XXXX">${esc(sn.serials.join('\n'))}</textarea>
        <div class="u-553a64 row"><button class="btn primary" id="snSave">Speichern</button></div></div>`;
    $('#snSave').onclick = e => busy(e.currentTarget, async () => { const r = await api('/api/team/warranty/serials', { method: 'PUT', body: { serials: $('#snList').value.split(/[\s,;]+/).filter(Boolean) } }); toast(`${r.serials.length} Seriennummern gespeichert.`); pWarranty(); });
    $$('[data-w]').forEach(s => s.onchange = async () => { try { await api('/api/team/warranty/' + s.dataset.w, { method: 'PUT', body: { status: s.value } }); toast('Gespeichert.'); } catch (e) { toast(e.message, true); } });
  }

  /* ---------------- Benachrichtige mich ---------------- */
  async function pNotify() {
    const list = await api('/api/team/notify');
    const open = list.filter(n => !n.done); const by = {}; open.forEach(n => { (by[n.product] = by[n.product] || []).push(n); });
    main.innerHTML = head('Benachrichtigen', 'Kunden, die informiert werden wollen, sobald ein Produkt (wieder) da ist.') + (Object.entries(by).map(([prod, l]) => `<div class="panel"><h2>${esc(prod)} <span class="muted">(${l.length})</span></h2>
      <p class="u-bb1a72 small">${l.map(n => esc(n.email)).join(', ')}</p>
      <div class="u-5371db row"><a class="btn primary sm" href="mailto:?bcc=${encodeURIComponent(l.map(n => n.email).join(','))}&subject=${encodeURIComponent(prod + ' ist jetzt verfügbar')}&body=${encodeURIComponent('Hallo,\n\n' + prod + ' ist jetzt im AYVO Store verfügbar.\n\nViele Grüße\nDein AYVO Team')}">E-Mail an alle (BCC)</a>
      <button class="btn ghost sm" data-done="${l.map(n => n.id).join(',')}">Als erledigt markieren</button></div></div>`).join('') || '<div class="panel"><p class="muted">Keine offenen Anfragen.</p></div>') + '<p class="hint">Die Adressen stehen im BCC – so sieht kein Kunde die anderen.</p>';
    $$('[data-done]').forEach(b => b.onclick = e => busy(e.currentTarget, async () => { for (const id of b.dataset.done.split(',')) await api('/api/team/notify/' + id, { method: 'PUT', body: { done: true } }); pNotify(); }));
  }

  /* ---------------- Diagramm (einfach, barrierearm) ---------------- */
  function bars(rows, key, label, fmt) {
    if (!rows.length) return '<p class="muted">Noch keine Daten.</p>';
    const max = Math.max(...rows.map(r => r[key]), 1);
    return `<div class="bars" role="img" aria-label="${esc(label)}">${rows.map(r => `<div class="bar" title="${esc(d10(r.day))}: ${esc(fmt(r[key]))}"><i data-style="--h:${(r[key] / max * 100).toFixed(1)}%"></i><span>${r.day.slice(8, 10)}.${r.day.slice(5, 7)}</span></div>`).join('')}</div>
      <details class="small"><summary>Als Tabelle</summary><table class="t">${rows.map(r => `<tr><td>${d10(r.day)}</td><td>${esc(fmt(r[key]))}</td></tr>`).join('')}</table></details>`;
  }
  async function pSales() {
    const s = await api('/api/team/sales');
    const k = s.totals;
    main.innerHTML = head('Umsatz', 'Alle Bestellungen außer stornierten. Anfragen zählen mit 0 €-Zahlung, aber mit Bestellwert.') + `
      <div class="kpis">${[[eur(k.d7), 'letzte 7 Tage'], [eur(k.d30), 'letzte 30 Tage'], [eur(k.all), 'gesamt'], [eur(k.paid), 'davon bezahlt'], [String(k.orders), 'Bestellungen'], [eur(k.avg), 'Ø Warenkorb'], [eur(k.discounts), 'Rabatte gegeben']].map(([v, l]) => `<div class="kpi"><b>${v}</b><span>${l}</span></div>`).join('')}</div>
      <div class="panel"><h2>Umsatz pro Tag</h2>${bars(s.days, 'total', 'Umsatz pro Tag', eur)}</div>
      <div class="grid2"><div class="panel"><h2>Top-Produkte</h2>${s.products.length ? `<table class="t">${s.products.map(p => `<tr><td>${esc(p.name)}</td><td>${p.qty}×</td><td>${eur(p.total)}</td></tr>`).join('')}</table>` : '<p class="muted">Noch keine Daten.</p>'}</div>
      <div class="panel"><h2>Lagerbestand</h2>${s.stock.length ? s.stock.map(x => `<p class="${x.stock <= 0 ? 'bad' : ''}"><a href="#/produkt/${x.id}">${esc(x.name)}</a> – ${x.stock <= 0 ? '<b>ausverkauft</b>' : `noch <b>${x.stock}</b>`}</p>`).join('') : '<p class="muted">Alles im grünen Bereich (Grenze unter Shop-Status).</p>'}</div></div>
      ${window.AYVO_DEMO ? '<p class="hint"><b>Netlify-Version:</b> Hier stehen nur Bestellungen aus diesem Browser. Den echten Überblick hast du in Mollie und in deinem E-Mail-Postfach (BCC).</p>' : ''}`;
  }
  async function pStats() {
    const s = await api('/api/team/stats');
    const sum = s.days.slice(-30).reduce((a, d) => a + d.views, 0);
    main.innerHTML = head('Besucher', 'Seitenaufrufe ohne Cookies, ohne IP-Adresse, ohne Wiedererkennung. Wer „Nur Nötiges“ wählt oder „Do Not Track“ an hat, wird nicht gezählt.') + `
      <div class="kpis"><div class="kpi"><b>${sum}</b><span>Aufrufe, 30 Tage</span></div><div class="kpi"><b>${s.days.length ? s.days[s.days.length - 1].views : 0}</b><span>heute bzw. letzter Tag</span></div></div>
      <div class="panel"><h2>Aufrufe pro Tag</h2>${bars(s.days, 'views', 'Aufrufe pro Tag', String)}</div>
      <div class="panel"><h2>Beliebteste Seiten (30 Tage)</h2>${s.top.length ? `<table class="t">${s.top.map(([p, n]) => `<tr><td class="mono">${esc(p)}</td><td>${n}</td></tr>`).join('')}</table>` : '<p class="muted">Noch keine Daten.</p>'}</div>
      ${window.AYVO_DEMO ? '<p class="hint"><b>Netlify-Version:</b> Ohne Server zählt jeder Browser nur für sich – hier siehst du nur deine eigenen Aufrufe. Für echte Zahlen: Node-Server oder „Netlify Analytics“ (kostenpflichtig, auch ohne Cookies).</p>' : ''}`;
  }

  /* ---------------- Mitarbeiter & Rollen ---------------- */
  async function pUsers() {
    const r = await api('/api/team/users');
    const me = T.me() || {};
    const DESC = { owner: 'Alles', admin: 'Alles, auch Mitarbeiter verwalten', support: 'Bestellungen, Nachrichten, Retouren, Garantie, Bewertungen. Shop-Inhalte nur ansehen.', redaktion: 'Produkte, Kategorien, Bilder, Startseite, Bewertungen. Keine Kundendaten.' };
    main.innerHTML = head('Mitarbeiter', 'Jeder bekommt einen eigenen Zugang mit passender Rolle.') + `<div class="panel tw"><table class="t"><thead><tr><th>Benutzer</th><th>Rolle</th><th>Darf</th><th></th></tr></thead><tbody>
      ${r.users.map(u => `<tr><td><b>${esc(u.username)}</b>${u.username === me.username ? ' <span class="muted small">(du)</span>' : ''}</td><td>${u.role === 'owner' ? esc(r.roles.owner) : `<select class="in" data-role="${u.id}" aria-label="Rolle">${Object.entries(r.roles).filter(([k]) => k !== 'owner').map(([k, v]) => `<option value="${k}" ${u.role === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>`}</td><td class="small">${esc(DESC[u.role] || '')}</td><td>${u.role === 'owner' ? '' : `<button class="link-btn" data-del="${u.id}">Löschen</button>`}</td></tr>`).join('')}</tbody></table></div>
      <section class="panel"><h2>Neuer Mitarbeiter</h2><div class="grid3"><div><label class="fl" for="nu">Benutzername</label><input class="in" id="nu" autocapitalize="none" placeholder="z. B. lisa"></div><div><label class="fl" for="nr">Rolle</label><select class="in" id="nr">${Object.entries(r.roles).filter(([k]) => k !== 'owner').map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select></div><div><label class="fl" for="np">Start-Passwort</label><input class="in" id="np" type="text" autocomplete="off"></div></div>
        <p class="hint">${window.AYVO_DEMO ? 'Netlify-Version: Zugänge gelten erst für alle, wenn du „Veröffentlichen“ machst. Der Mitarbeiter meldet sich mit Benutzername + Passwort an.' : 'Mindestens 10 Zeichen, 3 von 4 Zeichenarten. Beim ersten Login muss das Passwort geändert werden.'}</p>
        <button class="btn primary sm" id="nSave">Anlegen</button></section>`;
    $('#nSave').onclick = e => busy(e.currentTarget, async () => { await api('/api/team/users', { method: 'POST', body: { username: $('#nu').value, role: $('#nr').value, password: $('#np').value } }); toast('Angelegt.'); pUsers(); });
    $$('[data-role]').forEach(s => s.onchange = async () => { try { await api('/api/team/users/' + s.dataset.role, { method: 'PUT', body: { role: s.value } }); toast('Rolle geändert.'); } catch (err) { toast(err.message, true); } });
    $$('[data-del]').forEach(b => b.onclick = e => busy(e.currentTarget, async () => { if (!confirm('Zugang löschen?')) return; await api('/api/team/users/' + b.dataset.del, { method: 'DELETE' }); pUsers(); }));
  }

  /* ---------------- Veröffentlichen (nur Netlify-Version) ---------------- */
  async function pPublish() {
    main.innerHTML = head('Veröffentlichen', 'So sehen alle Besucher deine Änderungen aus dem Team-Panel.') + `
      <div class="panel"><h2>Warum?</h2><p>Netlify hat keinen Server. Was du hier im Team-Panel änderst (Produkte, Preise, Rabattcodes, Shop-Status, Zahlung …), liegt erst einmal <b>nur in diesem Browser</b>. Mit diesen 3 Schritten kommt es zu allen:</p>
      <ol class="steps-n"><li><button class="btn primary" id="pubDl">shop-daten.json herunterladen</button></li><li>Die Datei in deinen Netlify-Ordner legen und die alte <b>shop-daten.json</b> ersetzen (gleicher Ordner wie <i>index.html</i>).</li><li>Den Ordner wieder auf <b>Netlify → Deploys</b> ziehen. Fertig – nach 1 Minute sehen alle die neuen Daten.</li></ol>
      <p class="hint">Nicht dabei (bleibt privat): Bestellungen, Kundendaten, Nachrichten, Retouren, Garantie, Statistik, geheime Schlüssel. Bilder, die du hier hochlädst, kommen <b>nicht</b> mit – lege sie als Datei in den Ordner <i>uploads</i> und trage sie im Projekt ein (siehe README).</p></div>
      <div class="panel calm"><p class="small"><b>Ehrlich zur Sicherheit:</b> Auf Netlify steckt das Team-Passwort im Website-Code (als Hash). Gegen normale Besucher reicht das, aber wer sich auskennt, kann es knacken oder das Team-Panel im eigenen Browser verändern – das betrifft dann nur seinen Browser, nicht deinen Shop. Echte Sicherheit (geheimes Passwort, gemeinsame Bestellungen, sichere Rabatt-Grenzen) gibt es nur mit dem Node-Server.</p></div>`;
    $('#pubDl').onclick = e => busy(e.currentTarget, async () => {
      const data = await api('/api/team/export');
      const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'shop-daten.json'; document.body.appendChild(a); a.click(); a.remove();
      toast('Heruntergeladen. Jetzt in den Netlify-Ordner legen und hochladen.');
    });
  }

  /* ---------------- Bestellung: Notizen, Sendungsnummer, Label, Gutscheine, Versand-Mail ---------------- */
  async function order(o, reload) {
    const host = $('.panel h2 + label[for="ost"]')?.closest('.panel'); if (!host) return;
    // alte Einzel-Notiz ausblenden – jetzt mehrere Notizen mit Zeit + Name
    const old = $('#onote'); if (old) { old.previousElementSibling.hidden = true; old.hidden = true; }
    const CAR = ['DHL', 'DPD', 'Hermes', 'GLS', 'UPS', 'Deutsche Post', 'Andere'];
    const redu = (o.reductions || []).map(r => `<p class="small">${esc(r.label)}: −${eur(r.amount)}</p>`).join('') + (o.giftUsed ? `<p class="small">Gutscheinkarte ${esc(o.giftUsed.code)}: −${eur(o.giftUsed.amount)}</p>` : '');
    host.insertAdjacentHTML('afterend', `<div class="panel" id="v6order"><h2>Versand &amp; Notizen</h2>
      ${redu ? `<div class="u-a7409f calm"><p class="fl">Rabatte in dieser Bestellung</p>${redu}</div>` : ''}
      ${o.mollie ? `<p class="small">Mollie: <code>${esc(o.mollie.id || '–')}</code> · Status: <b>${esc(o.mollie.status || '–')}</b></p>` : ''}
      <div class="grid2"><div><label class="fl" for="tCar">Versanddienst</label><select class="in" id="tCar">${CAR.map(c => `<option ${o.tracking?.carrier === c ? 'selected' : ''}>${c}</option>`).join('')}</select></div><div><label class="fl" for="tNr">Sendungsnummer</label><input class="in mono" id="tNr" value="${esc(o.tracking?.number || '')}"></div></div>
      <div class="u-5371db row"><button class="btn ghost sm" id="tSave">Sendungsnummer speichern</button><button class="btn ghost sm" id="lblPrint">Versandlabel drucken</button><button class="btn ghost sm" id="stLink">Status-Link für Kunden kopieren</button><button class="btn ghost sm" id="shipMail">Versand-Mail schreiben</button>${o.items.some(i => /gutschein/i.test(i.name)) ? '<button class="btn ghost sm" id="gcAct">Gutscheinkarten aktivieren</button>' : ''}</div>
      <p class="hint">Der Kunde sieht die Sendungsnummer mit „Paket verfolgen“ auf seiner Bestellseite.</p>
      <h3 class="u-b0043e">Interne Notizen</h3><ul class="notes">${(o.notes || []).map(n => `<li><span class="small muted">${dt(n.at)} · ${esc(n.by)}</span><br>${esc(n.text)}</li>`).join('') || '<li class="muted small">Noch keine Notizen.</li>'}</ul>
      <div class="code-row"><label class="sr" for="nTxt">Neue Notiz</label><input class="in" id="nTxt" maxlength="1000" placeholder="z. B. Kunde hat angerufen, Lieferung Freitag"><button class="btn primary sm" id="nAdd">Notiz speichern</button></div></div>`);
    $('#stLink').onclick = async () => {
      // Link zur Bestellseite des Kunden (Status, Bezahlen, Sendungsverfolgung). Mit eigener Domain: Shop-Status -> SEO -> Website-Adresse.
      let base = location.origin; try { const s = await api('/api/team/shop'); if (s.seo && s.seo.siteUrl) base = s.seo.siteUrl; } catch { }
      if (!o.viewToken) return toast('Für diese Bestellung gibt es keinen Link.', true);
      const url = `${base}/bestellung/${encodeURIComponent(o.number)}?t=${encodeURIComponent(o.viewToken)}`;
      try { await navigator.clipboard.writeText(url); toast('Link kopiert – z. B. per WhatsApp oder Mail an den Kunden schicken.'); } catch { prompt('Link für den Kunden:', url); }
    };
    $('#tSave').onclick = e => busy(e.currentTarget, async () => { await api(`/api/team/orders/${o.id}/tracking`, { method: 'POST', body: { carrier: $('#tCar').value, number: $('#tNr').value } }); toast('Sendungsnummer gespeichert.'); reload(); });
    $('#nAdd').onclick = e => busy(e.currentTarget, async () => { if (!$('#nTxt').value.trim()) return; await api(`/api/team/orders/${o.id}/notes`, { method: 'POST', body: { text: $('#nTxt').value } }); reload(); });
    $('#gcAct')?.addEventListener('click', e => busy(e.currentTarget, async () => { await api(`/api/team/orders/${o.id}/giftcards`, { method: 'POST', body: {} }); toast('Gutscheinkarten aktiviert.'); reload(); }));
    $('#lblPrint').onclick = async () => {
      const s = await api('/api/team/settings').catch(() => ({ contact: {} }));
      const a = o.shippingAddress || o.billing; const from = (s.contact && !/^\[/.test(s.contact.address || '') ? s.contact.address : 'Absender bitte unter Versand & Texte eintragen');
      const w = window.open('', '_blank', 'width=520,height=760'); if (!w) return toast('Bitte Pop-ups für das Team-Panel erlauben.', true);
      w.document.write(`<!doctype html><meta charset="utf-8"><title>Versandlabel ${esc(o.number)}</title><link rel="stylesheet" href="${new URL('/team/label.css', location.href).href}">
        <div class="from"><b>Absender</b>\n${esc(from)}</div><div>An</div><div class="to">${esc(o.customer.firstName + ' ' + o.customer.lastName)}<br>${a.company ? esc(a.company) + '<br>' : ''}${esc(a.street)}<br>${esc(a.zip)} ${esc(a.city)}<br>${esc(a.country || 'Deutschland')}</div>
        <div class="meta"><span>Bestellung<br><span class="nr">${esc(o.number)}</span></span><span>${o.items.reduce((n, i) => n + i.qty, 0)} Artikel${o.gift ? '<br><b>Geschenk</b>' : ''}</span></div>
        <p class="note">Das ist ein Adress-Etikett. Das Porto-Label kaufst du beim Versanddienst (z. B. DHL Online-Frankierung) und klebst es daneben.</p>`);
      w.document.close();
      /* Kein Inline-Skript im Etikett (CSP): Drucken startet von hier, sobald das Layout steht */
      setTimeout(() => { try { w.focus(); w.print(); } catch (e) { /* Fenster schon zu */ } }, 450);
    };
    $('#shipMail').onclick = async () => {
      const s = await api('/api/team/shop').catch(() => ({ mailTexts: {} }));
      const site = (s.seo && s.seo.siteUrl) || location.origin;
      const body = `Hallo ${o.customer.firstName},\n\n${s.mailTexts.versand || 'deine Bestellung ist unterwegs!'}\n\nBestellung: ${o.number}${o.tracking?.number ? `\nSendungsnummer (${o.tracking.carrier}): ${o.tracking.number}` : ''}\nStatus ansehen: ${site}/bestellstatus\n\nViele Grüße\nDein AYVO Team`;
      location.href = `mailto:${encodeURIComponent(o.customer.email)}?subject=${encodeURIComponent('Deine AYVO Bestellung ' + o.number + ' ist unterwegs')}&body=${encodeURIComponent(body)}`;
    };
  }

  /* ---------------- Übersicht: Shop-Status oben ---------------- */
  async function after(a) {
    markNav();
    if (a) return;
    try {
      const s = await api('/api/team/shop');
      const h = $('#main .head'); if (!h || $('#statusStrip')) return;
      h.insertAdjacentHTML('afterend', `<a class="panel status-strip ${s.ordersOpen ? 'on' : 'off'}" id="statusStrip" href="#/shop"><b>${s.ordersOpen ? '● Bestellungen freigeschaltet' : '● Bestellungen gesperrt'}</b><span>${s.ordersOpen ? 'Kunden können bestellen.' : 'Niemand kann bestellen – zum Freischalten hier klicken.'}</span></a>`);
    } catch { /* Rolle darf das nicht sehen */ }
  }

  /* ---------------- Events (6.1): Black Week, Eröffnung, Sale … ---------------- */
  const KINDS = { blackweek: 'Black Week', eroeffnung: 'Eröffnung', sale: 'Sale', launch: 'Verkaufsstart', sonstiges: 'Eigenes Event' };
  const PRESETS = {
    blackweek: { title: 'Black Week', text: 'Eine Woche lang günstiger: Code an der Kasse eingeben.', linkText: 'Zum Store', link: '/store', days: 7 },
    eroeffnung: { title: 'Große Eröffnung', text: 'Der AYVO Store ist offen! Feier mit uns.', linkText: 'Jetzt ansehen', link: '/store', days: 3 },
    sale: { title: 'Sale', text: 'Ausgewählte Produkte günstiger – nur für kurze Zeit.', linkText: 'Zum Sale', link: '/store', days: 5 },
    launch: { title: 'Verkaufsstart', text: 'Ab dann kannst du AYVO bestellen.', linkText: 'Auf die Warteliste', link: '/#warteliste', days: 0 },
  };
  const toLocal = iso => { if (!iso) return ''; const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); };
  const fromLocal = v => v ? new Date(v).toISOString() : '';
  const dtShow = iso => iso ? new Date(iso).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '–';
  async function pEvents(editId) {
    const [list, codes] = await Promise.all([api('/api/team/events'), api('/api/team/discounts').catch(() => [])]);
    const ed = list.find(e => e.id === editId) || null;
    const now = Date.now();
    const state = e => !e.active ? ['Aus', ''] : e.endsAt && Date.parse(e.endsAt) <= now ? ['Vorbei', ''] : e.startsAt && Date.parse(e.startsAt) > now ? ['Geplant', 'warn'] : ['Läuft', 'ok'];
    main.innerHTML = head('Events', 'Black Week, Eröffnung, Sale … ankündigen: Leiste oben, Karte auf der Startseite, Countdown.') + `
      <div class="panel"><h2>${ed ? 'Event bearbeiten' : 'Neues Event'}</h2>
        ${ed ? '' : `<p class="small muted">Schnellstart: ${Object.keys(PRESETS).map(k => `<button type="button" class="btn ghost sm" data-preset="${k}">${KINDS[k]}</button>`).join(' ')}</p>`}
        <div class="u-002535 grid2">
          <div><label class="fl" for="eKind">Art</label><select class="in" id="eKind">${Object.entries(KINDS).map(([k, v]) => `<option value="${k}" ${ed && ed.kind === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
          <div><label class="fl" for="eTitle">Titel *</label><input class="in" id="eTitle" maxlength="80" value="${esc(ed ? ed.title : '')}" placeholder="z. B. Black Week"></div>
          <div class="full"><label class="fl" for="eText">Text</label><input class="in" id="eText" maxlength="300" value="${esc(ed ? ed.text : '')}" placeholder="z. B. 20 % auf alles mit Code BLACK20"></div>
          <div><label class="fl" for="eStart">Start</label><input class="in" type="datetime-local" id="eStart" value="${toLocal(ed && ed.startsAt)}"><p class="hint">Leer = sofort</p></div>
          <div><label class="fl" for="eEnd">Ende</label><input class="in" type="datetime-local" id="eEnd" value="${toLocal(ed && ed.endsAt)}"><p class="hint">Danach verschwindet das Event von selbst.</p></div>
          <div><label class="fl" for="eCode">Rabattcode (optional)</label><input class="in mono" id="eCode" list="eCodes" value="${esc(ed ? ed.code : '')}" placeholder="z. B. BLACK20"><datalist id="eCodes">${codes.map(c => `<option value="${esc(c.code)}">`).join('')}</datalist>
            <p class="hint" id="eCodeHint"></p></div>
          <div><label class="fl" for="eLink">Link (optional)</label><input class="in" id="eLink" value="${esc(ed ? ed.link : '')}" placeholder="/store oder https://…"></div>
          <div><label class="fl" for="eLinkT">Knopf-Text</label><input class="in" id="eLinkT" maxlength="40" value="${esc(ed ? ed.linkText : '')}" placeholder="z. B. Zum Store"></div>
          <div class="u-366400 full">
            <label class="check"><input type="checkbox" id="eBar" ${!ed || ed.showBar ? 'checked' : ''}> Leiste oben im Shop</label>
            <label class="check"><input type="checkbox" id="eHome" ${!ed || ed.showHome ? 'checked' : ''}> Karte auf der Startseite</label>
            <label class="check"><input type="checkbox" id="eCd" ${!ed || ed.showCountdown ? 'checked' : ''}> Countdown</label>
            <label class="check"><input type="checkbox" id="eOn" ${!ed || ed.active ? 'checked' : ''}> Aktiv</label></div>
        </div>
        <div class="u-553a64 row"><button class="btn primary" id="eSave">${ed ? 'Änderungen speichern' : 'Event anlegen'}</button>${ed ? '<a class="btn ghost" href="#/events">Abbrechen</a>' : ''}</div></div>
      <div class="panel"><h2>Alle Events</h2>${list.length ? `<table class="t"><thead><tr><th>Event</th><th>Zeitraum</th><th>Code</th><th>Status</th><th></th></tr></thead><tbody>${list.map(e => { const [l, c] = state(e); return `<tr><td><b>${esc(e.title)}</b><br><span class="small muted">${esc(KINDS[e.kind] || '')}</span></td><td class="small">${dtShow(e.startsAt)} – ${dtShow(e.endsAt)}</td><td class="mono">${esc(e.code || '–')}</td><td>${pill(l, c)}</td><td class="u-4ddbe9"><a class="btn ghost sm" href="#/events/${e.id}">Bearbeiten</a> <button class="btn ghost sm" data-evdel="${e.id}">Löschen</button></td></tr>`; }).join('')}</tbody></table>` : '<p class="muted">Noch keine Events. Leg oben eins an – z. B. mit „Black Week“.</p>'}
        <p class="hint">Der Shop zeigt laufende und kommende Events. Rabatt gibt es nur, wenn der Code unter <a href="#/rabatte">Rabattcodes</a> existiert und aktiv ist.${window.AYVO_DEMO ? ' Für alle Besucher: danach „Veröffentlichen“.' : ''}</p></div>`;
    const codeHint = () => { const v = $('#eCode').value.trim().toUpperCase(); const c = codes.find(x => x.code === v); $('#eCodeHint').innerHTML = !v ? '' : c ? (c.active ? '<svg class="ic-i" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>Code existiert und ist aktiv' : '<svg class="ic-i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4 2.5 20h19z"/><path d="M12 10v4.5M12 17.5v.01"/></svg>Code existiert, ist aber AUS') : '<svg class="ic-i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4 2.5 20h19z"/><path d="M12 10v4.5M12 17.5v.01"/></svg>Diesen Code gibt es noch nicht – <a href="#/rabatte">jetzt anlegen</a>'; $('#eCodeHint').className = 'hint ' + (!v ? '' : c && c.active ? 'good' : 'bad'); };
    $('#eCode').oninput = codeHint; codeHint();
    $$('[data-preset]').forEach(b => b.onclick = () => {
      const p = PRESETS[b.dataset.preset]; $('#eKind').value = b.dataset.preset; $('#eTitle').value = p.title; $('#eText').value = p.text; $('#eLink').value = p.link; $('#eLinkT').value = p.linkText;
      const st = new Date(); st.setDate(st.getDate() + 1); st.setHours(0, 0, 0, 0); $('#eStart').value = toLocal(st.toISOString());
      if (p.days) { const en = new Date(st); en.setDate(en.getDate() + p.days); en.setMinutes(-1); $('#eEnd').value = toLocal(en.toISOString()); } else $('#eEnd').value = '';
      if (b.dataset.preset === 'blackweek' && !$('#eCode').value) $('#eCode').value = 'BLACK20';
      codeHint(); $('#eTitle').focus();
    });
    $('#eSave').onclick = e => busy(e.currentTarget, async () => {
      const body = { kind: $('#eKind').value, title: $('#eTitle').value, text: $('#eText').value, startsAt: fromLocal($('#eStart').value), endsAt: fromLocal($('#eEnd').value), code: $('#eCode').value.trim(), link: $('#eLink').value.trim(), linkText: $('#eLinkT').value, showBar: $('#eBar').checked, showHome: $('#eHome').checked, showCountdown: $('#eCd').checked, active: $('#eOn').checked };
      if (ed) await api('/api/team/events/' + ed.id, { method: 'PUT', body }); else await api('/api/team/events', { method: 'POST', body });
      toast(ed ? 'Event gespeichert.' : 'Event angelegt.'); if (ed) location.hash = '#/events'; else pEvents();
    });
    $$('[data-evdel]').forEach(b => b.onclick = e => busy(e.currentTarget, async () => { if (!confirm('Event löschen?')) return; await api('/api/team/events/' + b.dataset.evdel, { method: 'DELETE' }); toast('Gelöscht.'); pEvents(); }));
  }

  /* ---------------- Daten & Sicherung (6.1) ---------------- */
  const dl = (obj, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 1)], { type: 'application/json' })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
  const backupName = () => `ayvo-sicherung-${new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-')}.json`;
  async function pData() {
    const me = (T.me && T.me()) || {};
    const WHAT = [['orders', 'Bestellungen & Einnahmen', 'Alle Bestellungen. Umsatz und Dashboard stehen danach auf 0.'], ['messages', 'Nachrichten', 'Kontaktformular und Warteliste'], ['stats', 'Besucher-Statistik', ''], ['customers', 'Kundenkonten', 'Logins und gespeicherte Adressen'], ['reviews', 'Bewertungen', ''], ['returns', 'Retouren', ''], ['warranty', 'Garantie-Registrierungen', ''], ['notify', 'Benachrichtigen-Liste', ''], ['giftcards', 'Gutscheinkarten', 'Auch schon verkaufte Karten!'], ['audit', 'Protokoll', '']];
    main.innerHTML = head('Daten & Sicherung', 'Sicherung herunterladen, Testdaten löschen, Sicherung wieder einspielen.') + `
      <div class="grid2">
      <section class="panel"><h2>1. Sicherung herunterladen</h2><p>Eine Datei mit allem: Produkte, Bestellungen, Kunden, Einstellungen. Geheime Schlüssel (z. B. Mollie) und Team-Zugänge sind <b>nicht</b> drin.</p>
        <button class="btn primary" id="bkDl">Sicherung herunterladen</button><p class="hint">Gut aufheben – nicht öffentlich teilen (Kundendaten!).</p></section>
      <section class="panel"><h2>Sicherung einspielen</h2><p>Ersetzt <b>alle</b> aktuellen Daten durch die Sicherung. Du bleibst angemeldet.</p>
        ${me.role === 'owner' || !me.role ? `<label class="fl" for="bkFile">Sicherungs-Datei (.json)</label><input class="in" type="file" id="bkFile" accept="application/json,.json"><button class="u-5371db btn ghost" id="bkUp" disabled>Einspielen</button>` : '<p class="muted small">Nur der Inhaber darf eine Sicherung einspielen.</p>'}</section>
      </div>
      <section class="panel danger-zone"><h2>2. Daten zurücksetzen</h2><p>Zum Beispiel nach dem Testen, bevor der Shop richtig startet. Produkte, Texte, Rabattcodes, Events und Einstellungen bleiben.</p>
        <div class="reset-list">${WHAT.map(([k, l, h], i) => `<label class="check"><input type="checkbox" data-rs="${k}" ${i < 3 ? 'checked' : ''}> <span><b>${l}</b>${h ? `<br><span class="small muted">${h}</span>` : ''}</span></label>`).join('')}</div>
        <label class="u-5371db check"><input type="checkbox" id="rsNum" checked> Bestellnummern wieder bei AY-…-00001 beginnen</label>
        <label class="check"><input type="checkbox" id="rsBk" checked> Vorher automatisch Sicherung herunterladen</label>
        <label class="u-002535 fl" for="rsOk">Zur Sicherheit <b>LÖSCHEN</b> eintippen</label><input class="u-dd76ed in" id="rsOk" autocomplete="off">
        <div class="u-002535 row"><button class="btn danger" id="rsGo" disabled>Ausgewählte Daten löschen</button></div>
        ${window.AYVO_DEMO ? '<p class="hint"><b>Netlify-Version:</b> Das löscht nur die Daten in <i>diesem</i> Browser. Bestellungen deiner Kunden liegen in deren Browsern, in Mollie und in deinem Postfach.</p>' : ''}</section>`;
    $('#bkDl').onclick = e => busy(e.currentTarget, async () => { dl(await api('/api/team/backup'), backupName()); toast('Sicherung heruntergeladen.'); });
    const f = $('#bkFile');
    if (f) {
      f.onchange = () => { $('#bkUp').disabled = !f.files[0]; };
      $('#bkUp').onclick = e => busy(e.currentTarget, async () => {
        let data; try { data = JSON.parse(await f.files[0].text()); } catch { throw new Error('Die Datei ist keine gültige Sicherung.'); }
        if (!confirm(`Sicherung vom ${String(data.backupAt || '?').slice(0, 10)} einspielen? Alle aktuellen Daten werden ersetzt.`)) return;
        await api('/api/team/restore', { method: 'POST', body: { data } }); toast('Sicherung eingespielt.'); T.refreshCounts && T.refreshCounts(); pData();
      });
    }
    const chk = () => { $('#rsGo').disabled = $('#rsOk').value.trim().toUpperCase() !== 'LÖSCHEN' || !$$('[data-rs]:checked').length; };
    $('#rsOk').oninput = chk; $$('[data-rs]').forEach(x => x.onchange = chk);
    $('#rsGo').onclick = e => busy(e.currentTarget, async () => {
      const what = $$('[data-rs]:checked').map(x => x.dataset.rs);
      if (!confirm('Wirklich löschen? Das geht nicht rückgängig (außer mit der Sicherung).')) return;
      if ($('#rsBk').checked) dl(await api('/api/team/backup'), backupName());
      const r = await api('/api/team/reset', { method: 'POST', body: { what, confirm: $('#rsOk').value, resetNumbers: $('#rsNum').checked } });
      toast('Gelöscht: ' + Object.entries(r.deleted).map(([k, n]) => `${(WHAT.find(w => w[0] === k) || [k, k])[1]} (${n})`).join(', '));
      T.refreshCounts && T.refreshCounts(); pData();
    });
  }

  /* ---------------- Rechtliches (6.1): Firmendaten einmal eintragen, Vorlagen füllen sich ---------------- */
  async function pLegal() {
    const [s, pub, tpl] = await Promise.all([api('/api/team/shop'), api('/api/team/legal-view'), api('/api/team/legal-templates')]);
    const F = [['firma', 'Firma / Name mit Rechtsform *', 'z. B. Max Muster oder Muster GmbH'], ['strasse', 'Straße und Hausnummer *', ''], ['ort', 'PLZ und Ort *', ''], ['telefon', 'Telefon *', ''], ['email', 'E-Mail *', ''], ['register', 'Handelsregister', 'nur falls vorhanden'], ['ustid', 'USt-ID', 'nur falls vorhanden'], ['verantwortlich', 'Verantwortlich für den Inhalt', 'leer = Firma + Adresse'], ['hoster', 'Hoster', 'z. B. Netlify, Inc., USA']];
    const NAMES = { impressum: 'Impressum', datenschutz: 'Datenschutz', agb: 'AGB', widerruf: 'Widerruf', versand: 'Versand', zahlung: 'Zahlung' };
    const open = t => (String(t || '').match(/\[Bitte eintragen:|\[Platzhalter/g) || []).length;
    const c = s.company || {};
    main.innerHTML = head('Rechtliches', 'Impressum, AGB, Widerruf, Datenschutz – Pflicht, bevor du verkaufst.') + `
      <div class="panel calm"><p class="small"><b>Ehrlich:</b> Das sind <b>Vorlagen</b>, keine Rechtsberatung. Trag deine Daten ein, ergänze alles in [eckigen Klammern] und lass die Texte prüfen (z. B. Händlerbund, IT-Recht-Kanzlei oder Anwalt). Erfundene Angaben gibt es hier keine.</p></div>
      <div class="panel"><h2>Deine Firmendaten</h2><p class="small muted">Einmal eintragen – sie erscheinen automatisch überall, wo in den Texten <code>{{firma|…}}</code> usw. steht.</p>
        <div class="u-002535 grid2">${F.map(([k, l, ph]) => `<div><label class="fl" for="c-${k}">${l}</label><input class="in" id="c-${k}" value="${esc(c[k] || '')}" placeholder="${esc(ph)}"></div>`).join('')}</div>
        <div class="u-553a64 row"><button class="btn primary" id="cSave">Firmendaten speichern</button></div></div>
      <div class="panel"><h2>Texte</h2><table class="t"><thead><tr><th>Seite</th><th>Stand</th><th></th></tr></thead><tbody>${Object.keys(NAMES).map(k => { const t = (pub || {})[k] || ''; const n = open(t); const empty = !t.trim();
        return `<tr><td><b>${NAMES[k]}</b></td><td>${empty ? pill('Leer', 'warn') : n ? pill(`${n} Platzhalter offen`, 'warn') : pill('Ausgefüllt', 'ok')}</td><td class="u-4ddbe9">${tpl[k] ? `<button class="btn ghost sm" data-tpl="${k}">Vorlage einfügen</button> ` : ''}<a class="btn ghost sm" href="/rechtliches/${k}" target="_blank" rel="noopener">Ansehen ↗</a> <a class="btn ghost sm" href="#/einstellungen">Bearbeiten</a></td></tr>`; }).join('')}</tbody></table>
        <p class="hint">Bearbeiten: unter „Versand &amp; Texte“ → Rechtstexte. Solange Platzhalter offen sind, sehen Besucher dort einen Hinweis „Vorlage“.</p></div>`;
    $('#cSave').onclick = e => busy(e.currentTarget, async () => {
      const company = Object.fromEntries(F.map(([k]) => [k, $('#c-' + k).value.trim()]));
      await api('/api/team/shop', { method: 'PUT', body: { ...s, company } }); toast('Firmendaten gespeichert.' + (window.AYVO_DEMO ? ' Für alle: „Veröffentlichen“.' : '')); pLegal();
    });
    $$('[data-tpl]').forEach(b => b.onclick = e => busy(e.currentTarget, async () => {
      const k = b.dataset.tpl; const cur = ((await api('/api/team/settings')).legal || {})[k] || '';
      const force = cur.trim() && !/^\[Platzhalter/.test(cur) ? confirm(`${NAMES[k]} hat schon Text. Mit der Vorlage überschreiben?`) : true;
      if (!force) return;
      await api('/api/team/legal-template', { method: 'POST', body: { key: k, force: true } }); toast(`Vorlage für ${NAMES[k]} eingefügt.`); pLegal();
    }));
  }

  const pages = { events: pEvents, daten: pData, rechtliches: pLegal, shop: pShop, rabatte: pDiscounts, gutscheine: pGift, sets: pSets, bewertungen: pReviews, retouren: pReturns, garantie: pWarranty, benachrichtigen: pNotify, umsatz: pSales, statistik: pStats, mitarbeiter: pUsers, veroeffentlichen: pPublish };
  window.AyvoTeamExtras = { pages, order, after,
    boot(me) {
      // Rolle: Menüpunkte ausblenden, die die Rolle nicht darf (der Server prüft trotzdem)
      const role = me.role || 'owner'; if (['owner', 'admin'].includes(role)) return;
      const hide = role === 'support' ? ['daten', 'rechtliches', 'events', 'shop', 'rabatte', 'sets', 'mitarbeiter', 'statistik', 'veroeffentlichen', 'produkt/neu', 'startseite', 'konfigurator', 'einstellungen', 'zahlung', 'kategorien', 'medien', 'neu']
        : ['daten', 'rechtliches', 'shop', 'rabatte', 'gutscheine', 'sets', 'retouren', 'garantie', 'benachrichtigen', 'umsatz', 'mitarbeiter', 'veroeffentlichen', 'bestellungen', 'nachrichten', 'zahlung', 'einstellungen'];
      $$('#sideNav a').forEach(x => { if (hide.includes(x.dataset.nav)) x.hidden = true; });
      $$('#sideNav .ng').forEach(g => { g.hidden = !$$('a[data-nav]:not([hidden])', g).length; });
      const b = $('.side .brand'); if (b && !$('#roleTag')) b.insertAdjacentHTML('beforeend', ` <span class="pill" id="roleTag">${esc(me.roleLabel || role)}</span>`);
    } };
})();
