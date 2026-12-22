/* =====================================================================
   AYVO Store – Version 6: Zusatz-Funktionen im Shop
   Aktionsleiste, Demo-Hinweis, Cookie-Hinweis, Warenkorb-Erinnerung,
   „Passt dazu“ an Warenkorb/Kasse, Sets, Vorbestell-Bonus,
   „Benachrichtige mich“, Bewertungen, Produktvideo, Teilen,
   Kundenkonto, Bestellstatus, Garantie, Kompatibilitäts-Check,
   Datenschutz-FAQ, „Frag Ayvo“-Chat, Deutsch/Englisch,
   Besucher-Statistik (ohne Cookies), Barrierefreiheit, SEO-Daten.
   Braucht assets/store.js (window.AyvoStore).
   ===================================================================== */
(() => {
  'use strict';
  const S0 = window.AyvoStore; if (!S0) return;
  const { api, state, esc, eur, $, $$, toast, go, cart } = S0;
  const LS = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { } } };
  const lang = () => LS.get('ayvo.lang') === 'en' ? 'en' : 'de';
  const stars = n => `<span class="stars" aria-label="${n} von 5 Sternen">${'★★★★★'.slice(0, Math.round(n))}<span class="off">${'★★★★★'.slice(Math.round(n))}</span></span>`;
  const set = () => state.settings || {};
  const html = (el, where, h) => el && el.insertAdjacentHTML(where, h);

  /* ---------------- Kopf: Konto + Sprache ---------------- */
  const icons = $('.nav .icons');
  if (icons && !$('#accBtn')) {
    html($('#searchBtn'), 'afterend', `<a class="icon" id="accBtn" href="/konto" data-link aria-label="Mein Konto"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg></a>`);
    html($('#soundBtn'), 'beforebegin', `<button class="icon lang-btn" id="langBtn" type="button" aria-label="Sprache: Deutsch. Auf Englisch umschalten">DE</button>`);
  }
  // Fußbereich: neue Seiten + Barrierefreiheit
  const fc = $('.foot-cols');
  if (fc && !$('#footV6')) {
    html(fc, 'beforeend', `<div id="footV6"><h2>Kundenservice</h2><a href="/konto" data-link>Mein Konto</a><a href="/bestellstatus" data-link>Bestellstatus</a><a href="/garantie" data-link>Garantie registrieren</a><a href="/kompatibel" data-link>Passt AYVO zu mir?</a><a href="/datenschutz-faq" data-link>Datenschutz-FAQ</a></div>`);
    html($('.foot-bottom'), 'beforebegin', `<div class="a11y-row" role="group" aria-label="Darstellung"><button type="button" class="link-btn" id="a11yFont" aria-pressed="false">Größere Schrift</button><button type="button" class="link-btn" id="a11yContrast" aria-pressed="false">Mehr Kontrast</button><button type="button" class="link-btn" id="cookieOpen">Cookie- und Speicher-Hinweis</button></div>`);
  }
  /* ---------------- Barrierefreiheit (#39) ---------------- */
  const root = document.documentElement;
  const a11y = (k, cls, btn) => { const on = LS.get(k) === '1'; root.classList.toggle(cls, on); const b = $(btn); if (b) b.setAttribute('aria-pressed', String(on)); };
  const a11yAll = () => { a11y('ayvo.bigfont', 'big-font', '#a11yFont'); a11y('ayvo.contrast', 'hi-contrast', '#a11yContrast'); };
  a11yAll();
  $('#a11yFont')?.addEventListener('click', () => { LS.set('ayvo.bigfont', LS.get('ayvo.bigfont') === '1' ? '0' : '1'); a11yAll(); });
  $('#a11yContrast')?.addEventListener('click', () => { LS.set('ayvo.contrast', LS.get('ayvo.contrast') === '1' ? '0' : '1'); a11yAll(); });

  /* ---------------- Aktionsleiste (#28) + Demo-Hinweis ---------------- */
  function topBars() {
    const s = set();
    let bar = $('#announce');
    if (s.announce && s.announce.enabled && s.announce.text) {
      if (!bar) { bar = document.createElement('div'); bar.id = 'announce'; bar.className = 'announce'; document.body.insertBefore(bar, $('#nav')); }
      const closed = sessionStorage.getItem('ayvo.announce') === s.announce.text;
      bar.hidden = closed;
      bar.innerHTML = `<p>${s.announce.link ? `<a href="${esc(s.announce.link)}" ${s.announce.link.startsWith('/') ? 'data-link' : 'target="_blank" rel="noopener"'}>${esc(s.announce.text)} →</a>` : esc(s.announce.text)}</p><button type="button" class="ann-x" aria-label="Aktionsleiste schließen">×</button>`;
      $('.ann-x', bar).onclick = () => { bar.hidden = true; sessionStorage.setItem('ayvo.announce', s.announce.text); };
    } else if (bar) bar.remove();
    // Hinweis: Bilder sind Demos
    const fb = $('.foot-bottom > span:last-child');
    if (fb && s.demoNotice && s.demoNotice.enabled) fb.textContent = s.demoNotice.text;
  }
  function demoNote(where) {
    const s = set(); if (!(s.demoNotice && s.demoNotice.enabled && s.demoNotice.text)) return;
    $$(where).forEach(el => { if (!el.querySelector('.demo-note') && !el.nextElementSibling?.classList.contains('demo-note')) html(el, 'afterend', `<p class="demo-note"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8h.01M11 12h1v5h1"/></svg>${esc(s.demoNotice.text)}</p>`); });
  }

  /* ---------------- Cookie-/Speicher-Hinweis (#42) ---------------- */
  function cookieBanner(force) {
    if (!force && (LS.get('ayvo.cookie') || set().cookieBanner === false)) return;
    if ($('#cookieBox')) return;
    const d = document.createElement('div'); d.id = 'cookieBox'; d.className = 'cookie-box'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Hinweis zu Cookies und Speicher');
    d.innerHTML = `<p><b>Keine Tracking-Cookies.</b> Dein Browser speichert nur Warenkorb, Hell/Dunkel und Sprache. Die Statistik zählt ohne Cookies. <a href="/rechtliches/datenschutz" data-link>Mehr erfahren</a></p>
      <div class="row"><button type="button" class="btn primary sm" id="cookieOk">Verstanden</button><button type="button" class="btn ghost sm" id="cookieMin">Ohne Statistik</button></div>`;
    document.body.appendChild(d);
    $('#cookieOk').onclick = () => { LS.set('ayvo.cookie', 'ok'); LS.set('ayvo.nostats', '0'); d.remove(); };
    $('#cookieMin').onclick = () => { LS.set('ayvo.cookie', 'min'); LS.set('ayvo.nostats', '1'); d.remove(); };
  }
  $('#cookieOpen')?.addEventListener('click', () => cookieBanner(true));

  /* ---------------- Warenkorb-Erinnerung (#2) ---------------- */
  function cartReminder(path) {
    if (/^\/(warenkorb|kasse|bestellung)/.test(path)) return;
    if (sessionStorage.getItem('ayvo.reminded')) return;
    const items = cart.get(); if (!items.length) return;
    const last = +LS.get('ayvo.lastVisit') || 0;
    sessionStorage.setItem('ayvo.reminded', '1');
    if (Date.now() - last < 30 * 60e3) return;   // nur bei einem neuen Besuch
    const n = items.reduce((s, i) => s + i.qty, 0);
    setTimeout(() => toast(`<b>Dein Warenkorb wartet.</b> ${n} Artikel sind noch drin. <a href="/warenkorb" data-link>Ansehen</a>`, 7000), 1500);
  }
  addEventListener('pagehide', () => LS.set('ayvo.lastVisit', String(Date.now())));

  /* ---------------- „Passt dazu“ (#3) + Sets (#1) ---------------- */
  function upsellHtml(limit = 3) {
    const items = cart.get(); const inCart = new Set(items.map(i => i.productId));
    const rel = new Set(); items.forEach(i => (S0.byId(i.productId)?.related || []).forEach(id => rel.add(id)));
    const list = [...rel].map(S0.byId).filter(p => p && !inCart.has(p.id) && S0.buyable(p) && !p.giftCard).slice(0, limit);
    const bundles = (set().bundles || []).filter(b => b.productIds.some(id => inCart.has(id)) && b.productIds.some(id => !inCart.has(id)));
    if (!list.length && !bundles.length) return '';
    return `<div class="upsell"><h3>Passt dazu</h3>
      ${bundles.map(b => `<p class="bundle-hint"><svg class="ic-i" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="8" width="17" height="4" rx="1"/><path d="M5.5 12v8h13v-8M12 8v12M12 8C10.5 4.5 7 4.5 7 6.5S12 8 12 8s5-.5 5-1.5S13.5 4.5 12 8"/></svg><b>Set „${esc(b.name)}“:</b> ${b.productIds.map(S0.byId).filter(Boolean).map(p => esc(p.name)).join(' + ')} zusammen <b>−${b.percent} %</b>. <button type="button" class="link-btn" data-bundle="${esc(b.id)}">Fehlendes hinzufügen</button></p>`).join('')}
      ${list.map(p => `<div class="up-item"><span>${esc(p.name)}<small class="muted">${eur(p.price)}</small></span><button type="button" class="btn ghost sm" data-up="${esc(p.id)}">+ Hinzufügen</button></div>`).join('')}</div>`;
  }
  const addDefault = id => { const p = S0.byId(id); if (p) cart.add(p.id, window.AyvoPricing.defaultSelection(p), 1); };
  function wireUpsell(box, after) {
    if (!box) return;
    box.innerHTML = upsellHtml();
    $$('[data-up]', box).forEach(b => b.addEventListener('click', () => { addDefault(b.dataset.up); toast('Hinzugefügt.'); after(); }));
    $$('[data-bundle]', box).forEach(b => b.addEventListener('click', () => { const bd = set().bundles.find(x => x.id === b.dataset.bundle); const inCart = new Set(cart.get().map(i => i.productId)); bd.productIds.filter(id => !inCart.has(id)).forEach(addDefault); toast('Set vervollständigt – der Rabatt wird automatisch abgezogen.'); after(); }));
  }

  /* ---------------- Produktseite ---------------- */
  async function productPage(slug) {
    const p = S0.bySlug(slug); if (!p) return;
    const s = set();
    demoNote('.pd .gallery .stage');
    const buy = $('.buy'); if (!buy) return;
    const rs = (s.reviewStats || {})[p.id];
    if (rs) html($('.buy h1'), 'afterend', `<a class="rating-line" href="#bewertungen">${stars(rs.avg)} <span>${String(rs.avg).replace('.', ',')} · ${rs.n} ${rs.n === 1 ? 'Bewertung' : 'Bewertungen'}</span></a>`);
    // Vorbestell-Bonus (#7)
    if (p.availability === 'preorder' && s.preorderBonus && (s.preorderBonus.left == null || s.preorderBonus.left > 0)) html($('.buy .price-line'), 'afterend', `<p class="bonus-pill"><svg class="ic-i" viewBox="0 0 24 24" aria-hidden="true"><path d="M13 3 5 14h6l-1 7 8-11h-6z"/></svg>${esc(s.preorderBonus.label)}: <b>−${s.preorderBonus.percent} %</b>${s.preorderBonus.left != null ? ` · noch ${s.preorderBonus.left} Plätze` : ''}</p>`);
    // Sets (#1)
    const bs = (s.bundles || []).filter(b => b.productIds.includes(p.id));
    if (bs.length) html($('#cfgErr'), 'afterend', bs.map(b => `<div class="set-card"><b>Im Set günstiger: −${b.percent} %</b><p class="small">${b.productIds.map(S0.byId).filter(Boolean).map(x => esc(x.name)).join(' + ')}${b.text ? ' – ' + esc(b.text) : ''}</p><button type="button" class="btn ghost sm" data-setadd="${esc(b.id)}">Ganzes Set in den Warenkorb</button></div>`).join(''));
    $$('[data-setadd]').forEach(btn => btn.addEventListener('click', () => { const b = s.bundles.find(x => x.id === btn.dataset.setadd); const inCart = new Set(cart.get().map(i => i.productId)); b.productIds.filter(id => !inCart.has(id)).forEach(addDefault); toast('Set im Warenkorb – der Rabatt wird automatisch abgezogen. <a href="/warenkorb" data-link>Zum Warenkorb</a>'); }));
    // Benachrichtige mich (#19)
    if (!S0.buyable(p)) html($('#cfgErr'), 'afterend', `<form class="notify" id="notifyForm" novalidate><b>Benachrichtige mich</b><p class="small muted">Wir schreiben dir einmal, sobald ${esc(p.name)} wieder da ist.</p><div class="code-row"><label class="sr" for="nfMail">E-Mail</label><input class="in" id="nfMail" type="email" autocomplete="email" placeholder="deine@email.de" required><input type="text" name="website" class="hp" tabindex="-1" autocomplete="off" aria-hidden="true"><button class="btn primary sm">Eintragen</button></div><p class="small code-msg" id="nfMsg" role="status"></p></form>`);
    $('#notifyForm')?.addEventListener('submit', async e => { e.preventDefault(); const m = $('#nfMsg'); try { await api('/api/notify', { method: 'POST', body: JSON.stringify({ productId: p.id, email: $('#nfMail').value, website: e.target.website.value }) }); m.className = 'small code-msg ok'; m.textContent = '✓ Eingetragen. Wir melden uns.'; } catch (err) { m.className = 'small code-msg bad'; m.textContent = err.message; } });
    // Video (#33) – lädt erst beim Klick (Datenschutz)
    if (p.video) {
      html($('.gallery'), 'beforeend', `<button type="button" class="btn ghost sm video-btn" id="vidBtn"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg> Produktvideo ansehen</button>`);
      $('#vidBtn').onclick = () => openVideo(p.video, p.name);
    }
    // Teilen (#48)
    html($('.buy .add-row'), 'afterend', `<p class="share-row"><button type="button" class="link-btn" id="shareBtn">Teilen</button></p>`);
    $('#shareBtn').onclick = async () => { const url = location.origin + '/produkt/' + p.slug; try { if (navigator.share) await navigator.share({ title: p.name, text: p.short, url }); else { await navigator.clipboard.writeText(url); toast('Link kopiert.'); } } catch { } };
    // Bewertungen (#15)
    let reviews = []; try { reviews = await api('/api/reviews?product=' + encodeURIComponent(p.id)); } catch { }
    html($('.wrap.details'), 'afterend', `<section class="wrap reviews" id="bewertungen"><h2 class="u-9628ac title">Bewertungen</h2>
      ${reviews.length ? `<p class="muted">${stars(rs?.avg || 0)} ${String(rs?.avg || 0).replace('.', ',')} von 5 · nur von Kunden, die wirklich gekauft haben</p><div class="rv-list">${reviews.map(r => `<article class="review-card"><header>${stars(r.rating)} <b>${esc(r.title || '')}</b></header><p>${esc(r.text)}</p><footer class="small muted">${esc(r.name)} · ${new Date(r.at).toLocaleDateString('de-DE')} · ✓ Verifizierter Kauf</footer>${r.reply ? `<p class="rv-reply"><b>Antwort von AYVO:</b> ${esc(r.reply)}</p>` : ''}</article>`).join('')}</div>`
        : '<p class="muted">Noch keine Bewertungen. Bewerten kann nur, wer gekauft hat – über den Link auf der Bestellseite, sobald das Paket unterwegs ist.</p>'}</section>`);
    // SEO: strukturierte Daten
    jsonLd({ '@context': 'https://schema.org', '@type': 'Product', name: p.name, description: p.short || p.description, brand: { '@type': 'Brand', name: 'AYVO' }, ...(rs ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: rs.avg, reviewCount: rs.n } } : {}), offers: { '@type': 'Offer', priceCurrency: 'EUR', price: p.price, availability: p.availability === 'preorder' ? 'https://schema.org/PreOrder' : S0.buyable(p) ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock', url: location.origin + '/produkt/' + p.slug } });
  }
  function jsonLd(obj) { $('#ldjson')?.remove(); if (!obj) return; const sc = document.createElement('script'); sc.type = 'application/ld+json'; sc.id = 'ldjson'; sc.textContent = JSON.stringify(obj); document.head.appendChild(sc); }
  function openVideo(url, name) {
    let src = '', kind = 'video';
    const yt = url.match(/(?:v=|youtu\.be\/)([\w-]{6,})/); const vm = url.match(/vimeo\.com\/(\d+)/);
    if (yt) { kind = 'frame'; src = `https://www.youtube-nocookie.com/embed/${yt[1]}?autoplay=1&rel=0`; } else if (vm) { kind = 'frame'; src = `https://player.vimeo.com/video/${vm[1]}?autoplay=1&dnt=1`; } else src = url;
    const d = document.createElement('dialog'); d.className = 'vid-dlg';
    d.innerHTML = `<div class="vid-wrap">${kind === 'frame' ? `<iframe src="${esc(src)}" title="Video: ${esc(name)}" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe>` : `<video src="${esc(src)}" controls autoplay playsinline></video>`}</div><button type="button" class="btn primary sm" id="vidClose">Schließen</button>`;
    document.body.appendChild(d); d.showModal(); const close = () => { d.close(); d.remove(); };
    $('#vidClose', d).onclick = close; d.addEventListener('cancel', close);
  }

  /* ---------------- Bestellseite: bewerten (#15) + Retoure (#16) ---------------- */
  S0.orderPage = null;
  function orderPage(o, { number, t, shipped }) {
    const box = $('#afterSale'); if (!box || !shipped) return;
    const toRate = [...new Set(o.itemIds || [])].filter(id => !(o.reviewed || []).includes(id));
    box.innerHTML = `${toRate.length ? `<div class="panel-ish"><h2>Wie gefällt es dir?</h2><p class="muted small">Deine Bewertung erscheint nach kurzer Prüfung mit „Verifizierter Kauf“.</p>
      ${toRate.map(id => { const it = o.items.find(i => i.productId === id); return `<form class="rv-form" data-pid="${esc(id)}"><b>${esc(it?.name || 'Produkt')}</b>
        <div class="star-pick" role="radiogroup" aria-label="Sterne">${[1, 2, 3, 4, 5].map(n => `<label><input type="radio" name="r" value="${n}" ${n === 5 ? 'checked' : ''}><span aria-hidden="true">★</span><span class="sr">${n} Sterne</span></label>`).join('')}</div>
        <input class="in" name="title" maxlength="80" placeholder="Überschrift (optional)"><textarea class="in" name="text" maxlength="2000" rows="3" placeholder="Was gefällt dir, was nicht?" required></textarea>
        <button class="btn primary sm">Bewertung senden</button><p class="small code-msg" role="status"></p></form>`; }).join('')}</div>` : '<p class="muted">Danke für deine Bewertung!</p>'}
      ${o.returnState ? `<p class="u-3ae1f6 warnbox">Retoure: <b>${esc(o.returnState)}</b>. Wir melden uns per E-Mail.</p>` : `<details class="ret-box"><summary>Etwas zurückschicken? Retoure anmelden</summary>
        <form id="retForm"><p class="small muted">Wähle die Artikel. Du bekommst danach per E-Mail die Infos zur Rücksendung.</p>
        ${o.items.map((i, k) => `<label class="check"><input type="checkbox" name="it" value="${k}"> ${i.qty} × ${esc(i.name)}</label>`).join('')}
        <label class="fl" for="retReason">Grund</label><select class="in" id="retReason"><option>Gefällt mir nicht</option><option>Passt nicht zu meinem Zuhause</option><option>Defekt / beschädigt</option><option>Falscher Artikel</option><option>Anderer Grund</option></select>
        <label class="fl" for="retText">Beschreibung <small class="muted">optional</small></label><textarea class="in" id="retText" rows="2" maxlength="1000"></textarea>
        <button class="u-5371db btn primary sm">Retoure anmelden</button><p class="small code-msg" id="retMsg" role="status"></p></form></details>`}`;
    $$('.rv-form', box).forEach(f => f.addEventListener('submit', async e => { e.preventDefault(); const m = $('.code-msg', f);
      try { await api('/api/reviews', { method: 'POST', body: JSON.stringify({ number, t, productId: f.dataset.pid, rating: +f.r.value, title: f.title.value, text: f.text.value }) }); f.innerHTML = '<p class="code-msg ok">✓ Danke! Deine Bewertung wird kurz geprüft und dann veröffentlicht.</p>'; }
      catch (err) { m.className = 'small code-msg bad'; m.textContent = err.message; } }));
    $('#retForm')?.addEventListener('submit', async e => { e.preventDefault(); const m = $('#retMsg');
      try { const items = $$('input[name=it]:checked', e.target).map(x => ({ index: +x.value, qty: o.items[+x.value].qty })); await api(`/api/orders/${encodeURIComponent(number)}/return`, { method: 'POST', body: JSON.stringify({ t, items, reason: $('#retReason').value, text: $('#retText').value }) }); S0.route(); }
      catch (err) { m.className = 'small code-msg bad'; m.textContent = err.message; } });
  }

  /* ---------------- Seiten ---------------- */
  const pageHead = (h, sub = '') => `<div class="wrap page-head"><h1 class="u-bf15a6 display">${h}</h1>${sub ? `<p class="u-5371db lead">${sub}</p>` : ''}</div>`;
  const STATUS = { neu: 'Eingegangen', bestaetigt: 'Bestätigt', in_bearbeitung: 'In Bearbeitung', versandbereit: 'Versandbereit', versendet: 'Unterwegs', abgeschlossen: 'Zugestellt', storniert: 'Storniert' };

  // Kundenkonto (#11) + mehrere Adressen (#20)
  S0.addRoute(/^\/konto$/, async () => {
    S0.title('Mein Konto');
    const me = await api('/api/account').catch(() => ({ loggedIn: false }));
    const next = new URLSearchParams(location.search).get('weiter');
    if (!me.loggedIn) {
      S0.app.innerHTML = pageHead('Mein Konto', 'Bestellungen gesammelt ansehen, Adressen speichern, schneller bestellen.') + `<div class="wrap acc-grid">
        <form class="panel-ish" id="loginF" novalidate><h2>Anmelden</h2><label class="fl" for="lMail">E-Mail</label><input class="in" id="lMail" type="email" autocomplete="email"><label class="fl" for="lPw">Passwort</label><input class="in" id="lPw" type="password" autocomplete="current-password"><p class="err-box" id="lErr" role="alert"></p><button class="u-6d5673 btn primary">Anmelden</button></form>
        <form class="panel-ish" id="regF" novalidate><h2>Neues Konto</h2><label class="fl" for="rName">Name</label><input class="in" id="rName" autocomplete="name"><label class="fl" for="rMail">E-Mail</label><input class="in" id="rMail" type="email" autocomplete="email"><label class="fl" for="rPw">Passwort <small class="muted">mind. 8 Zeichen</small></label><input class="in" id="rPw" type="password" autocomplete="new-password"><p class="err-box" id="rErr" role="alert"></p><button class="u-6d5673 btn ghost">Konto anlegen</button>
          ${window.AYVO_DEMO ? '<p class="u-5371db small muted">Hinweis: In dieser Website-Version wird das Konto nur in diesem Browser gespeichert.</p>' : ''}</form></div>
        <p class="u-8b2e71 wrap muted">Ohne Konto bestellt? <a href="/bestellstatus" data-link>Bestellung mit Nummer und E-Mail finden</a>.</p>`;
      const after = () => { if (next && next.startsWith('/')) go(next); else S0.route(); };
      $('#loginF').onsubmit = async e => { e.preventDefault(); try { await api('/api/account/login', { method: 'POST', body: JSON.stringify({ email: $('#lMail').value, password: $('#lPw').value }) }); after(); } catch (err) { $('#lErr').textContent = err.message; } };
      $('#regF').onsubmit = async e => { e.preventDefault(); try { await api('/api/account/register', { method: 'POST', body: JSON.stringify({ name: $('#rName').value, email: $('#rMail').value, password: $('#rPw').value }) }); toast('Willkommen bei AYVO!'); after(); } catch (err) { $('#rErr').textContent = err.message; } };
      return;
    }
    let addrs = me.addresses.map(a => ({ ...a }));
    S0.app.innerHTML = pageHead(`Hallo, ${esc(me.name.split(' ')[0])}!`, `Angemeldet als ${esc(me.email)}`) + `<div class="wrap acc-grid">
      <section class="panel-ish"><h2>Meine Bestellungen</h2>${me.orders.length ? `<ul class="acc-orders">${me.orders.map(o => `<li><a href="/bestellung/${esc(o.number)}?t=${esc(o.t)}" data-link><b>${esc(o.number)}</b></a><span class="muted small">${new Date(o.createdAt).toLocaleDateString('de-DE')} · ${o.items.map(i => i.qty + '× ' + esc(i.name)).join(', ')}</span><span><b>${eur(o.total)}</b> · <span class="pill-s">${STATUS[o.status] || o.status}</span></span></li>`).join('')}</ul>` : '<p class="muted">Noch keine Bestellungen mit diesem Konto.</p>'}</section>
      <section class="panel-ish"><h2>Meine Adressen</h2><div id="addrList"></div><button type="button" class="btn ghost sm" id="addAddr">+ Adresse hinzufügen</button> <button type="button" class="btn primary sm" id="saveAddr">Adressen speichern</button><p class="small code-msg" id="aMsg" role="status"></p></section></div>
      <div class="u-47a9fb wrap row"><button class="btn ghost sm" id="logoutC">Abmelden</button><button class="link-btn" id="delC">Konto löschen</button></div>`;
    const drawA = () => { $('#addrList').innerHTML = addrs.map((a, i) => `<fieldset class="addr-ed"><legend><input class="in" data-a="${i}" data-k="label" value="${esc(a.label)}" aria-label="Name der Adresse" placeholder="z. B. Zuhause"></legend>
      <input class="in" data-a="${i}" data-k="street" value="${esc(a.street)}" placeholder="Straße und Hausnummer" aria-label="Straße"><div class="grid2"><input class="in" data-a="${i}" data-k="zip" value="${esc(a.zip)}" placeholder="PLZ" aria-label="PLZ"><input class="in" data-a="${i}" data-k="city" value="${esc(a.city)}" placeholder="Ort" aria-label="Ort"></div>
      <button type="button" class="link-btn" data-del="${i}">Entfernen</button></fieldset>`).join('') || '<p class="muted small">Noch keine Adresse gespeichert.</p>';
      $$('[data-a]').forEach(inp => inp.oninput = () => { addrs[+inp.dataset.a][inp.dataset.k] = inp.value; });
      $$('[data-del]').forEach(b => b.onclick = () => { addrs.splice(+b.dataset.del, 1); drawA(); }); };
    drawA();
    $('#addAddr').onclick = () => { if (addrs.length >= 10) return; addrs.push({ label: addrs.length ? 'Büro' : 'Zuhause', street: '', zip: '', city: '', country: 'Deutschland' }); drawA(); };
    $('#saveAddr').onclick = async () => { const m = $('#aMsg'); try { const r = await api('/api/account/addresses', { method: 'PUT', body: JSON.stringify({ addresses: addrs }) }); addrs = r.addresses; m.className = 'small code-msg ok'; m.textContent = '✓ Gespeichert'; } catch (err) { m.className = 'small code-msg bad'; m.textContent = err.message; } };
    $('#logoutC').onclick = async () => { await api('/api/account/logout', { method: 'POST', body: '{}' }); toast('Abgemeldet.'); S0.route(); };
    $('#delC').onclick = async () => { if (!confirm('Konto wirklich löschen? Deine Bestellungen bleiben bei uns gespeichert (Pflicht), aber nicht mehr mit dem Konto verbunden.')) return; await api('/api/account', { method: 'DELETE' }); toast('Konto gelöscht.'); go('/'); };
  });

  // Bestellstatus (#12)
  S0.addRoute(/^\/bestellstatus$/, () => {
    S0.title('Bestellstatus');
    S0.app.innerHTML = pageHead('Wo ist meine Bestellung?', 'Gib deine Bestellnummer und deine E-Mail-Adresse ein.') + `<div class="u-5c424b wrap"><form class="panel-ish narrow" id="lookF" novalidate>
      <label class="fl" for="lkNr">Bestellnummer</label><input class="in" id="lkNr" placeholder="AY-2026-00001" autocapitalize="characters"><label class="fl" for="lkMail">E-Mail</label><input class="in" id="lkMail" type="email" autocomplete="email">
      <p class="err-box" id="lkErr" role="alert"></p><button class="u-6d5673 btn primary">Status anzeigen</button></form></div>`;
    $('#lookF').onsubmit = async e => { e.preventDefault(); try { const r = await api('/api/orders/lookup', { method: 'POST', body: JSON.stringify({ number: $('#lkNr').value.trim(), email: $('#lkMail').value.trim() }) }); go(`/bestellung/${encodeURIComponent(r.number)}?t=${encodeURIComponent(r.t)}`); } catch (err) { $('#lkErr').textContent = err.message; } };
  });

  // Garantie / Seriennummer (#43)
  S0.addRoute(/^\/garantie$/, () => {
    S0.title('Garantie registrieren');
    S0.app.innerHTML = pageHead('Garantie registrieren', 'Trag die Seriennummer deines AYVO Geräts ein. Sie steht auf der Rückseite und auf der Verpackung.') + `<div class="u-5c424b wrap"><form class="panel-ish narrow" id="wF" novalidate>
      <label class="fl" for="wSer">Seriennummer</label><input class="in" id="wSer" autocapitalize="characters" placeholder="z. B. AY-XXXX-XXXX">
      <label class="fl" for="wName">Name</label><input class="in" id="wName" autocomplete="name"><label class="fl" for="wMail">E-Mail</label><input class="in" id="wMail" type="email" autocomplete="email">
      <div class="grid2"><div><label class="fl" for="wNr">Bestellnummer <small class="muted">optional</small></label><input class="in" id="wNr" placeholder="AY-…"></div><div><label class="fl" for="wDate">Kaufdatum <small class="muted">optional</small></label><input class="in" id="wDate" type="date"></div></div>
      <input type="text" name="website" class="hp" tabindex="-1" autocomplete="off" aria-hidden="true">
      <p class="err-box" id="wErr" role="alert"></p><button class="u-6d5673 btn primary">Registrieren</button>
      <p class="u-5371db small muted">Die Garantiebedingungen stehen in den <a href="/rechtliches/agb" data-link>AGB</a>.</p></form></div>`;
    $('#wF').onsubmit = async e => { e.preventDefault(); try { await api('/api/warranty', { method: 'POST', body: JSON.stringify({ serial: $('#wSer').value, name: $('#wName').value, email: $('#wMail').value, orderNumber: $('#wNr').value, bought: $('#wDate').value, website: e.target.website.value }) }); e.target.innerHTML = '<h2>Danke!</h2><p>Dein Gerät ist registriert. Wir melden uns, falls wir noch etwas brauchen.</p>'; } catch (err) { $('#wErr').textContent = err.message; } };
  });

  // Kompatibilitäts-Check (#36) – nur Einträge aus dem Team-Panel, nichts erfunden
  S0.addRoute(/^\/kompatibel$/, () => {
    S0.title('Passt AYVO zu mir?');
    const list = set().compat || [];
    const L = { ja: ['Passt', 'ok'], geplant: ['Geplant', 'soon'], nein: ['Nicht unterstützt', 'no'], unklar: ['Wird noch geprüft', 'soon'] };
    S0.app.innerHTML = pageHead('Passt AYVO zu dir?', 'Hake an, was du zu Hause schon hast. Du siehst sofort, was AYVO davon kann.') + `<div class="u-5c424b wrap">
      ${list.length ? `<div class="compat-pick">${list.map((c, i) => `<label class="chip-ck"><input type="checkbox" value="${i}"><span>${esc(c.name)}</span></label>`).join('')}</div><div id="compatRes" aria-live="polite"></div>` : '<p class="muted">Die Liste wird gerade erstellt.</p>'}
      <p class="u-062d4a small muted">Dein System fehlt? <a href="/kontakt" data-link>Frag uns</a> – wir ergänzen die Liste.</p></div>`;
    const draw = () => { const sel = $$('.compat-pick input:checked').map(x => list[+x.value]); $('#compatRes').innerHTML = sel.length ? `<ul class="compat-res">${sel.map(c => `<li class="${L[c.status][1]}"><b>${esc(c.name)}</b><span class="pill-s">${L[c.status][0]}</span>${c.note ? `<small>${esc(c.note)}</small>` : ''}</li>`).join('')}</ul>
      <p class="u-b0043e lead">${sel.every(c => c.status === 'ja') ? '✓ Alles, was du hast, passt zu AYVO.' : sel.some(c => c.status === 'ja') ? 'Ein Teil passt schon – der Rest ist geplant oder wird geprüft.' : 'Dafür haben wir noch keine Zusage. Schreib uns gern.'}</p>` : ''; };
    $$('.compat-pick input').forEach(x => x.onchange = draw);
  });

  // Datenschutz-FAQ (#45)
  const privacyHtml = () => (set().privacyFaq || []).map(f => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('');
  S0.addRoute(/^\/datenschutz-faq$/, () => {
    S0.title('Datenschutz-FAQ');
    S0.app.innerHTML = pageHead('Deine Daten. <span>Dein Zuhause.</span>', 'Die wichtigsten Fragen zu Datenschutz und lokalem Betrieb.') + `<div class="wrap"><div class="u-12a8d0 faq">${privacyHtml()}</div><p class="u-5c424b">Alles Rechtliche steht in der <a href="/rechtliches/datenschutz" data-link>Datenschutzerklärung</a>.</p></div>`;
  });

  /* ---------------- „Frag Ayvo“-Chat (#35) ---------------- */
  function chatAnswer(qRaw) {
    const q = qRaw.toLowerCase(); const s = set();
    const ship = (s.shippingMethods || [])[0];
    if (/bestell(ung)?s?(status|nummer)|wo ist (meine|mein)|paket|sendung/.test(q)) return 'Deinen Bestellstatus findest du hier: <a href="/bestellstatus" data-link>Bestellstatus</a>. Du brauchst Bestellnummer und E-Mail.';
    if (/versand|liefer|porto|abhol/.test(q) && ship) return `Wir liefern nur per Versand (${esc(ship.label)}): ${ship.price ? eur(ship.price) : 'kostenlos'}${ship.freeFrom != null ? `, ab ${eur(ship.freeFrom)} kostenlos` : ''}. Abholen ist nicht möglich.`;
    if (/zahl|paypal|karte|klarna|mollie|überweis/.test(q)) return 'So kannst du bezahlen: ' + (s.paymentMethods || []).map(m => esc(m.label) + (m.mollie?.methods ? ` (${esc(m.mollie.methods)})` : '')).join(', ') + '.';
    if (/gutschein|rabatt|code/.test(q)) return 'Rabattcodes und Gutscheinkarten gibst du an der Kasse ein (unten in der Zusammenfassung).';
    if (/retour|zurück|widerruf|umtausch/.test(q)) return 'Eine Retoure meldest du auf deiner Bestellseite an. Alles Rechtliche: <a href="/rechtliches/widerruf" data-link>Widerruf</a>.';
    if (/garantie|seriennummer/.test(q)) return 'Registriere dein Gerät hier: <a href="/garantie" data-link>Garantie registrieren</a>.';
    if (/kompatib|passt|hue|zigbee|matter|home assistant|alexa|google/.test(q)) return 'Schau beim <a href="/kompatibel" data-link>Kompatibilitäts-Check</a> nach – dort steht, was AYVO kann.';
    if (/datenschutz|lokal|cloud|daten/.test(q)) return 'Antworten zum Datenschutz: <a href="/datenschutz-faq" data-link>Datenschutz-FAQ</a>.';
    if (/konto|login|anmeld/.test(q)) return 'Hier geht es zu <a href="/konto" data-link>deinem Konto</a>.';
    const all = S0.faqItems().concat((s.privacyFaq || []).map(f => [f.q, f.a])).concat(state.products.flatMap(p => (p.faq || []).map(f => [f.q, f.a])));
    const words = q.match(/[a-zäöüß]{4,}/g) || [];
    let best = null, score = 0;
    all.forEach(([qq, a]) => { const hay = (qq + ' ' + a).toLowerCase(); const sc = words.filter(w => hay.includes(w)).length; if (sc > score) { score = sc; best = a; } });
    const prod = state.products.find(p => words.some(w => p.name.toLowerCase().includes(w)));
    if (prod && score < 2) return `${esc(prod.name)}: ${esc(prod.short)} – ab ${eur(prod.price)}. <a href="/produkt/${esc(prod.slug)}" data-link>Ansehen</a>`;
    if (best) return esc(best).replace(/\n/g, '<br>');
    return 'Das weiß ich leider noch nicht. Schreib dem Team über die <a href="/kontakt" data-link>Kontaktseite</a> – ein Mensch antwortet dir.';
  }
  function chatWidget() {
    if ($('#askAyvo')) return;
    html(document.body, 'beforeend', `<button type="button" class="ask-fab" id="askAyvo" aria-expanded="false" aria-controls="askBox"><svg class="ask-geist" viewBox="40 90 930 830" aria-hidden="true" focusable="false"><path class="g-b" d="M148 520 C113 297 277 103 478 103 C672 103 829 268 813 479 C811 510 795 543 816 561 C841 583 864 556 883 545 C922 523 961 554 951 598 C931 687 847 755 759 765 C722 769 710 776 686 809 C636 879 581 901 522 901 C398 901 396 772 284 811 C192 843 88 788 67 704 C49 633 79 563 148 520Z"/><rect class="g-e" x="348" y="350" width="91" height="224" rx="45.5"/><rect class="g-e" x="530" y="350" width="91" height="224" rx="45.5"/></svg><span>Frag Ayvo</span></button>
      <section class="ask-box" id="askBox" hidden aria-label="Frag Ayvo – Chat"><header><b>Frag Ayvo</b><button type="button" class="ann-x" id="askX" aria-label="Chat schließen">×</button></header>
      <div class="ask-log" id="askLog" aria-live="polite"><p class="msg bot">Hallo! Ich bin der Ayvo-Assistent für den Shop. Frag mich zu Versand, Zahlung, Bestellung, Datenschutz oder Produkten.</p></div>
      <div class="ask-chips">${['Wie lange dauert der Versand?', 'Wie kann ich bezahlen?', 'Wo ist meine Bestellung?', 'Läuft AYVO lokal?'].map(x => `<button type="button" class="chip" data-ask="${esc(x)}">${esc(x)}</button>`).join('')}</div>
      <form id="askF"><label class="sr" for="askIn">Deine Frage</label><input class="in" id="askIn" placeholder="Deine Frage …" autocomplete="off"><button class="btn primary sm">Senden</button></form>
      <p class="small muted ask-note">Automatische Antworten aus den Shop-Infos. Kein Mensch, keine KI im Hintergrund.</p></section>`);
    const box = $('#askBox'), fab = $('#askAyvo'), log = $('#askLog');
    const toggle = o => { box.hidden = !o; fab.setAttribute('aria-expanded', String(o)); if (o) $('#askIn').focus(); };
    fab.onclick = () => toggle(box.hidden); $('#askX').onclick = () => { toggle(false); fab.focus(); };
    const ask = qq => { log.insertAdjacentHTML('beforeend', `<p class="msg me">${esc(qq)}</p>`); setTimeout(() => { log.insertAdjacentHTML('beforeend', `<p class="msg bot">${chatAnswer(qq)}</p>`); log.scrollTop = log.scrollHeight; }, S0.reduceMotion ? 0 : 300); };
    $$('[data-ask]', box).forEach(b => b.onclick = () => ask(b.dataset.ask));
    $('#askF').onsubmit = e => { e.preventDefault(); const v = $('#askIn').value.trim(); if (v) ask(v); $('#askIn').value = ''; };
    box.addEventListener('keydown', e => { if (e.key === 'Escape') { toggle(false); fab.focus(); } });
  }

  /* ---------------- Deutsch / Englisch (#32) ----------------
     Feste Shop-Texte werden übersetzt. Produkttexte auf Englisch trägt das Team im Team-Panel ein
     (Produkt → „Englisch“). Fehlt dort etwas, bleibt der deutsche Text stehen. */
  const EN = window.AYVO_EN || {};
  let enOn = lang() === 'en';
  const orig = new WeakMap();
  function trText(node) {
    const t = node.nodeValue; const k = t.trim(); if (!k) return;
    if (enOn) { const e = EN[k]; if (e) { if (!orig.has(node)) orig.set(node, t); node.nodeValue = t.replace(k, e); } }
    else if (orig.has(node)) { node.nodeValue = orig.get(node); orig.delete(node); }
  }
  function translate(rootEl) {
    if (!enOn && !rootEl.__tr) return;
    const w = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentElement && !/^(SCRIPT|STYLE|TEXTAREA|CODE)$/.test(n.parentElement.tagName) ? 1 : 2 });
    let n; while ((n = w.nextNode())) trText(n);
    $$('[placeholder],[aria-label],[title]', rootEl.nodeType === 1 ? rootEl : document.body).forEach(el => ['placeholder', 'aria-label', 'title'].forEach(a => { const v = el.getAttribute(a); if (!v) return; const key = 'data-de-' + a; if (enOn && EN[v.trim()]) { if (!el.hasAttribute(key)) el.setAttribute(key, v); el.setAttribute(a, EN[v.trim()]); } else if (!enOn && el.hasAttribute(key)) { el.setAttribute(a, el.getAttribute(key)); el.removeAttribute(key); } }));
  }
  const mo = new MutationObserver(list => { if (!enOn) return; for (const m of list) for (const n of m.addedNodes) { if (n.nodeType === 3) trText(n); else if (n.nodeType === 1) translate(n); } });
  function setLang(en) {
    enOn = en; LS.set('ayvo.lang', en ? 'en' : 'de'); root.lang = en ? 'en' : 'de';
    const b = $('#langBtn'); if (b) { b.textContent = en ? 'EN' : 'DE'; b.setAttribute('aria-label', en ? 'Language: English. Switch to German' : 'Sprache: Deutsch. Auf Englisch umschalten'); }
    document.body.__tr = true; translate(document.body);
    if (en) mo.observe(document.body, { childList: true, subtree: true, characterData: false }); else mo.disconnect();
  }
  $('#langBtn')?.addEventListener('click', async () => { setLang(!enOn); await S0.load(true); S0.route(); });

  /* ---------------- Statistik (#29): ohne Cookies, ohne IP ---------------- */
  let lastHit = '';
  function statHit(path) { if (LS.get('ayvo.nostats') === '1' || path === lastHit || navigator.doNotTrack === '1') return; lastHit = path; api('/api/hit', { method: 'POST', body: JSON.stringify({ path }) }).catch(() => { }); }

  /* ---------------- Events: Black Week, Eröffnung … (6.1) ---------------- */
  const pad = n => String(n).padStart(2, '0');
  function left(ms) {
    if (ms <= 0) return '0 Sek.';
    const d = Math.floor(ms / 864e5), h = Math.floor(ms / 36e5) % 24, m = Math.floor(ms / 6e4) % 60, sec = Math.floor(ms / 1e3) % 60;
    return (d ? `${d} T ` : '') + `${pad(h)}:${pad(m)}:${pad(sec)}`;
  }
  const evState = e => { const now = Date.now(); const st = e.startsAt ? Date.parse(e.startsAt) : 0; return now < st ? { soon: true, at: st } : { soon: false, at: e.endsAt ? Date.parse(e.endsAt) : 0 }; };
  const evLine = e => { const x = evState(e); return x.soon ? `${esc(e.title)} startet in <b data-cd="${x.at}">${left(x.at - Date.now())}</b>` : `${esc(e.title)} läuft${e.code ? ` – Code <b>${esc(e.code)}</b>` : ''}${x.at && e.showCountdown ? ` · noch <b data-cd="${x.at}">${left(x.at - Date.now())}</b>` : ''}`; };
  let cdTimer = null;
  function tickCountdowns() {
    const els = $$('[data-cd]'); if (!els.length) { clearInterval(cdTimer); cdTimer = null; return; }
    let over = false;
    els.forEach(el => { const ms = +el.dataset.cd - Date.now(); if (ms <= 0) over = true; el.textContent = left(ms); });
    if (over) { clearInterval(cdTimer); cdTimer = null; S0.load(true).then(() => S0.route()); }   // Event startet/endet gerade
  }
  function startCountdowns() { if (!cdTimer && $('[data-cd]')) cdTimer = setInterval(tickCountdowns, 1000); }
  function eventBar() {
    const ev = (set().events || []).find(e => e.showBar);
    let bar = $('#eventBar');
    if (!ev || sessionStorage.getItem('ayvo.ev') === ev.id) { if (bar) bar.remove(); return; }
    if (!bar) { bar = document.createElement('div'); bar.id = 'eventBar'; document.body.insertBefore(bar, $('#announce') || $('#nav')); }
    bar.className = 'announce event-bar ev-' + esc(ev.kind);
    const inner = `<span class="ev-tag">${esc(ev.kindLabel)}</span> ${evLine(ev)}`;
    bar.innerHTML = `<p>${ev.link ? `<a href="${esc(ev.link)}" ${ev.link.startsWith('/') ? 'data-link' : 'target="_blank" rel="noopener"'}>${inner} →</a>` : inner}</p><button type="button" class="ann-x" aria-label="Event-Leiste schließen">×</button>`;
    $('.ann-x', bar).onclick = () => { bar.remove(); sessionStorage.setItem('ayvo.ev', ev.id); };
  }
  function eventCards() {
    const list = (set().events || []).filter(e => e.showHome); if (!list.length) return;
    const hero = $('#app .a7-hero') || $('#app > section, #app > div'); if (!hero || $('#evCards')) return;
    const fmt = t => new Date(t).toLocaleString(lang() === 'en' ? 'en-GB' : 'de-DE', { weekday: 'short', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
    html(hero, 'afterend', `<section class="wrap ev-cards" id="evCards" aria-label="Aktionen und Events">${list.slice(0, 2).map(e => { const x = evState(e); return `
      <article class="ev-card ev-${esc(e.kind)}"><div class="ev-main"><span class="ev-tag">${esc(e.kindLabel)}${x.soon ? ' · bald' : ' · jetzt'}</span>
        <h2>${esc(e.title)}</h2>${e.text ? `<p>${esc(e.text)}</p>` : ''}
        <p class="small muted">${x.soon ? `Start: ${fmt(e.startsAt)}` : e.endsAt ? `Bis ${fmt(e.endsAt)}` : ''}</p>
        <div class="row">${e.code && !x.soon ? `<button type="button" class="btn ghost sm" data-copycode="${esc(e.code)}">Code ${esc(e.code)} kopieren</button>` : ''}${e.link ? `<a class="btn primary sm" href="${esc(e.link)}" ${e.link.startsWith('/') ? 'data-link' : 'target="_blank" rel="noopener"'}>${esc(e.linkText || (x.soon ? 'Erinnere mich' : 'Jetzt ansehen'))} →</a>` : ''}</div></div>
        ${e.showCountdown && (x.soon || x.at) ? `<div class="ev-cd" aria-label="${x.soon ? 'Startet in' : 'Endet in'}"><span>${x.soon ? 'Startet in' : 'Endet in'}</span><b data-cd="${x.at}">${left(x.at - Date.now())}</b></div>` : ''}</article>`; }).join('')}</section>`);
    $$('[data-copycode]').forEach(b => b.onclick = async () => { try { await navigator.clipboard.writeText(b.dataset.copycode); toast('Code kopiert – an der Kasse einfügen.'); } catch { toast('Code: ' + esc(b.dataset.copycode)); } sessionStorage.setItem('ayvo.code', b.dataset.copycode); });
  }

  /* ---------------- Wartungsmodus (6.1) ---------------- */
  // Vorschau fürs Team: Shop-Adresse mit ?vorschau=1 öffnen (gilt bis der Tab zu ist). Bestellen sperrt der Server trotzdem.
  if (new URLSearchParams(location.search).get('vorschau') === '1') sessionStorage.setItem('ayvo.preview', '1');
  const GEIST = 'M148 520 C113 297 277 103 478 103 C672 103 829 268 813 479 C811 510 795 543 816 561 C841 583 864 556 883 545 C922 523 961 554 951 598 C931 687 847 755 759 765 C722 769 710 776 686 809 C636 879 581 901 522 901 C398 901 396 772 284 811 C192 843 88 788 67 704 C49 633 79 563 148 520Z';
  let maintTimer = null;
  function maintenance(path) {
    const m = set().maintenance;
    clearInterval(maintTimer); maintTimer = null;
    // 8.8: angemeldetes Team sieht den Shop trotz Wartung (mit Hinweis-Leiste)
    const bar = $('#teamMaintBar');
    if (m && set().teamView) {
      document.body.classList.remove('is-maint');
      if (!bar) html(document.body, 'afterbegin', `<div class="tm-bar" id="teamMaintBar" role="status"><span><b>Wartungsmodus ist an.</b> Nur ihr als Team seht den Shop, Kunden sehen die Wartungsseite.</span><a href="/team/">Team-Panel</a></div>`);
      return false;
    }
    if (bar) bar.remove();
    document.body.classList.toggle('is-maint', !!m);
    if (!m || sessionStorage.getItem('ayvo.preview') === '1' || /^\/rechtliches\//.test(path)) return false;
    const until = /^\d{2}:\d{2}$/.test(m.until || '') ? m.until : '';
    S0.title(until ? `Wartungsarbeiten bis ${until} Uhr` : 'Wartungsarbeiten');
    const dc = (set().community || {}).discordUrl || '';
    S0.app.innerHTML = `<section class="mt9" aria-labelledby="mt9h">
      <div class="mt9-top"><svg viewBox="40 90 930 830" aria-hidden="true" focusable="false"><path d="${GEIST}"/><rect class="e" x="348" y="350" width="91" height="224" rx="45.5"/><rect class="e" x="530" y="350" width="91" height="224" rx="45.5"/></svg><b>Ayvo</b></div>
      <div class="mt9-txt"><h1 id="mt9h">Wartungs-<br>arbeiten${until ? `<br>bis ${esc(until)} Uhr` : ''}</h1>
        ${m.label ? `<p class="mt9-l">${esc(m.label)}</p>` : ''}${m.text ? `<p class="mt9-p">${esc(m.text)}</p>` : ''}
        <div class="mt9-b"><button type="button" class="mt9-btn" id="mt9Retry">Erneut prüfen</button>${/^https:\/\//.test(dc) ? `<a class="mt9-btn alt" href="${esc(dc)}" target="_blank" rel="noopener">Community auf Discord</a>` : ''}</div>
        <p class="mt9-legal"><a class="mt9-team" href="/team/?weiter=${encodeURIComponent(path === '/' ? '/' : path)}"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>Team-Login</a><span><a href="/rechtliches/impressum" data-link>Impressum</a> · <a href="/rechtliches/datenschutz" data-link>Datenschutz</a></span></p></div>
      <svg class="mt9-geist" viewBox="40 -60 930 980" aria-hidden="true" focusable="false"><path class="b" d="${GEIST}"/><rect class="e" x="348" y="350" width="91" height="224" rx="45.5"/><rect class="e" x="530" y="350" width="91" height="224" rx="45.5"/>
        <path class="h" d="M250 270 A230 230 0 0 1 710 270 Z"/><rect class="h" x="440" y="20" width="80" height="190" rx="22"/><rect class="h" x="195" y="240" width="570" height="62" rx="31"/></svg>
    </section>`;
    const check = async manual => {
      try { const st = await api('/api/shop/start'); if (!st.maintenance) { location.reload(); return; } } catch { }
      if (manual) toast('Noch in Wartung. Wir prüfen jede Minute von selbst.');
    };
    $('#mt9Retry').onclick = () => check(true);
    maintTimer = setInterval(() => check(false), 60000);
    return true;
  }

  /* ---------------- Rechtstexte: ehrlicher Hinweis, solange Platzhalter offen sind ---------------- */
  function legalHint(path) {
    if (!/^\/rechtliches\//.test(path) || $('#legalHint')) return;
    const box = $('#app .prose') || $$('#app .wrap').find(w => /\[Bitte eintragen|\[Platzhalter/.test(w.textContent)); if (!box || !/\[Bitte eintragen|\[Platzhalter/.test(box.textContent)) return;
    html(box, 'afterbegin', `<p class="warnbox" id="legalHint"><b>Vorlage:</b> Dieser Text ist noch nicht vollständig ausgefüllt. Angaben in [eckigen Klammern] fehlen noch.</p>`);
  }

  /* ---------------- Hooks aus store.js ---------------- */
  window.AyvoExtras = {
    onLoad(st) {
      // Produkttexte auf Englisch (falls im Team-Panel eingetragen)
      if (lang() === 'en') for (const p of st.products) { if (!p.en) continue; if (!p.__de) p.__de = { name: p.name, short: p.short, description: p.description }; if (p.en.name) p.name = p.en.name; if (p.en.short) p.short = p.en.short; if (p.en.description) p.description = p.en.description; }
      else for (const p of st.products) if (p.__de) { Object.assign(p, p.__de); delete p.__de; }
    },
    block: maintenance,
    async after(path) {
      topBars(); eventBar();
      if (path === '/') eventCards();
      legalHint(path); startCountdowns();
      if (path === '/') { demoNote('#heroStage .hx-stage, .nv-hero-media'); jsonLd({ '@context': 'https://schema.org', '@type': 'Organization', name: 'AYVO', url: location.origin, logo: location.origin + '/assets/og.png' }); }
      else jsonLd(null);
      const pm = path.match(/^\/produkt\/([\w-]+)$/); if (pm) await productPage(pm[1]);
      if (/^\/store/.test(path)) demoNote('.grid');
      if (path === '/warenkorb') { const box = $('#cartUpsell'); wireUpsell(box, () => S0.route()); }
      if (path === '/hilfe' && (set().privacyFaq || []).length && !$('#privHelp')) html($('.faq'), 'afterend', `<h2 class="u-a01d35 title" id="privHelp">Datenschutz</h2><div class="u-12a8d0 faq">${privacyHtml()}</div>`);
      // Beschreibung für Suchmaschinen (Seite wechselt im Browser)
      const md = $('meta[name=description]') || Object.assign(document.head.appendChild(document.createElement('meta')), { name: 'description' });
      const p = pm && S0.bySlug(pm[1]); md.setAttribute('content', p ? (p.seoDescription || p.short || '') : ((set().seo || {}).description || ''));
      cartReminder(path); statHit(path);
      if (enOn) translate(document.body);
    },
    checkout({ q }) { wireUpsell($('#coUpsell'), () => S0.route()); },
    orderPage,
  };
  chatWidget();
  setLang(enOn);
  setTimeout(() => cookieBanner(false), 1200);
})();
