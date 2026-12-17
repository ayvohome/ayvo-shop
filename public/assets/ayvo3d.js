/* =====================================================================
   AYVO 3D – Konzept-Visualisierungen
   Seit v8 kommen Gerät, Standfuß und Wandhalterung aus Davids Blender-Modellen
   (public/assets/models/*.glb). Wohnräume und Licht werden live im Browser
   gerechnet (three.js). Es sind KONZEPTBILDER, keine
   Produktfotos. Echte Fotos lädt das Team im Team-Panel hoch, sie
   ersetzen diese Ansichten automatisch.
   ===================================================================== */
window.AyvoVisual = (() => {
  'use strict';
  if (!window.KIT) return { supported: () => false };
  const { THREE, RoomEnvironment, RoundedBoxGeometry, OrbitControls, GLTFLoader } = window.KIT;
  const col = c => new THREE.Color(c);
  const isLight = hex => { const c = col(hex); return (c.r * .3 + c.g * .59 + c.b * .11) > .5; };

  function canvasTex(w, h, draw, srgb = true) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    return t;
  }
  const rr = (g, x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  const FONT = '-apple-system, "Segoe UI", Helvetica, Arial, sans-serif';

  /* ---------- Bildschirm-Inhalt: AYVO Oberfläche (nach dem echten Gerät, 15.12.) ----------
     Dunkles Nachtblau, Uhr oben links, leuchtender Ayvo-Geist in der Mitte,
     Status-Karte rechts und drei Kacheln unten. */
  const BLUE = '#4d8dff';
  /* Ayvo-Geist (neues Logo seit v8): heller Körper mit sanftem Verlauf, blauer Glow,
     zwei dunkle Augen. cx/cy = Mitte, h = Höhe des Geists in Pixeln. */
  const GEIST_KOERPER = 'M148 520 C113 297 277 103 478 103 C672 103 829 268 813 479 C811 510 795 543 816 561 C841 583 864 556 883 545 C922 523 961 554 951 598 C931 687 847 755 759 765 C722 769 710 776 686 809 C636 879 581 901 522 901 C398 901 396 772 284 811 C192 843 88 788 67 704 C49 633 79 563 148 520Z';
  let GEIST_PFAD = null;
  function logoGeist(g, cx, cy, h, glow = true) {
    // Umriss des Körpers im 1024er-Raster: x 67..951, y 103..901
    const s = h / 798, ox = cx - 509 * s, oy = cy - 502 * s;
    GEIST_PFAD ||= new Path2D(GEIST_KOERPER);
    g.save();
    g.translate(ox, oy); g.scale(s, s);
    if (glow) { g.shadowColor = 'rgba(70,140,255,.9)'; g.shadowBlur = h * .5; }
    const grd = g.createLinearGradient(0, 103, 0, 901); grd.addColorStop(0, '#f2f7ff'); grd.addColorStop(1, '#a9c8ff');
    g.fillStyle = grd; g.fill(GEIST_PFAD);
    g.shadowBlur = 0; g.shadowColor = 'transparent';
    // Augen: zwei abgerundete Rechtecke
    g.fillStyle = '#0a1328';
    [348, 530].forEach(x => { rr(g, x, 350, 91, 224, 45.5); g.fill(); });
    g.restore();
  }
  // Zustand der Bildschirm-Oberfläche (Uhr live, Kacheln antippbar)
  const SCR = { time: '21:37', date: 'Mo., 15. Dez.', lights: false, music: false, temp: 22, led: '#4d8dff', voice: '' };
  function screenTexture() {
    return canvasTex(2048, 1280, drawScreen);
  }
  function drawScreen(g, W, H) {
    {
      const bg = g.createRadialGradient(W * .5, H * .42, 0, W * .5, H * .42, W * .75); bg.addColorStop(0, '#13244a'); bg.addColorStop(.55, '#0a1328'); bg.addColorStop(1, '#04070f');
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      // weiche Spiegelung
      const sh = g.createLinearGradient(0, 0, W, H); sh.addColorStop(0, 'rgba(255,255,255,.05)'); sh.addColorStop(.45, 'rgba(255,255,255,0)'); g.fillStyle = sh; g.fillRect(0, 0, W, H);
      const card = (x, y, w, h, r) => { rr(g, x, y, w, h, r); g.fillStyle = 'rgba(120,150,210,.12)'; g.fill(); g.strokeStyle = 'rgba(160,190,255,.16)'; g.lineWidth = 2; g.stroke(); };
      const ic = () => { g.strokeStyle = '#dfe8ff'; g.lineWidth = 7; g.lineCap = 'round'; g.lineJoin = 'round'; };
      const house = (x, y, s) => { ic(); g.lineWidth = s * .1; g.beginPath(); g.moveTo(x - s / 2, y); g.lineTo(x, y - s / 2); g.lineTo(x + s / 2, y); g.moveTo(x - s * .36, y - s * .1); g.lineTo(x - s * .36, y + s * .45); g.lineTo(x + s * .36, y + s * .45); g.lineTo(x + s * .36, y - s * .1); g.moveTo(x - s * .1, y + s * .45); g.lineTo(x - s * .1, y + s * .15); g.lineTo(x + s * .1, y + s * .15); g.lineTo(x + s * .1, y + s * .45); g.stroke(); };
      // Uhr + Datum
      g.fillStyle = '#f4f7ff'; g.font = `italic 300 150px ${FONT}`; g.fillText(SCR.time, 120, 230);
      g.fillStyle = 'rgba(220,230,255,.78)'; g.font = `italic 400 46px ${FONT}`; g.fillText(SCR.date, 126, 300);
      // WLAN + Haus oben rechts
      ic(); g.lineWidth = 8; const wx = W - 300, wy = 170;
      [56, 36, 16].forEach(r => { g.beginPath(); g.arc(wx, wy, r, Math.PI * 1.22, Math.PI * 1.78); g.stroke(); });
      g.fillStyle = '#dfe8ff'; g.beginPath(); g.arc(wx, wy - 2, 6, 0, 7); g.fill();
      house(W - 170, 140, 64);
      // Ayvo-Zeichen (Geist)
      logoGeist(g, W * .45, H * .4, 270);
      g.save(); g.shadowColor = 'rgba(70,140,255,.8)'; g.shadowBlur = 30; g.fillStyle = '#e8f0ff'; g.font = `italic 400 82px ${FONT}`; g.textAlign = 'center'; g.fillText('Ayvo', W * .45, H * .4 + 220); g.restore();
      // Status-Karte
      const sx = W - 600, sy = 360, sw = 470, sh2 = 400;
      card(sx, sy, sw, sh2, 44); house(sx + sw / 2, sy + 120, 90);
      g.fillStyle = '#eef3ff'; g.font = `italic 400 46px ${FONT}`; g.textAlign = 'center';
      g.fillText('Alle Geräte', sx + sw / 2, sy + 260); g.fillText('sind verbunden', sx + sw / 2 - 18, sy + 322);
      g.fillStyle = '#34d27a'; g.beginPath(); g.arc(sx + sw / 2 + 178, sy + 306, 12, 0, 7); g.fill(); g.textAlign = 'left';
      // Kacheln unten
      const tiles = [['home', 'Smart Home', SCR.lights ? 'Licht an' : 'Steuerung', SCR.lights], ['note', 'Musik', SCR.music ? 'Spielt gerade' : 'Spielen', SCR.music], ['sun', `${SCR.temp}°C`, 'Innen', false]];
      if (SCR.voice) { g.save(); rr(g, W * .2, 470 + 230, W * .5, 90, 45); g.fillStyle = 'rgba(77,141,255,.25)'; g.fill(); g.fillStyle = '#eaf1ff'; g.font = `italic 400 44px ${FONT}`; g.textAlign = 'center'; g.fillText('„' + SCR.voice + '“', W * .45, 470 + 290); g.restore(); }
      const ty = H - 330, th = 210, tx0 = 110, gap = 30, tw = (W - 2 * tx0 - 2 * gap) / 3;
      tiles.forEach(([k, a, b, on], i) => {
        const x = tx0 + i * (tw + gap); card(x, ty, tw, th, 40);
        if (on) { rr(g, x, ty, tw, th, 40); g.fillStyle = 'rgba(77,141,255,.32)'; g.fill(); g.strokeStyle = 'rgba(150,190,255,.7)'; g.lineWidth = 3; g.stroke(); }
        const icx = x + 100, icy = ty + th / 2;
        if (k === 'home') { g.fillStyle = '#dfe8ff'; g.beginPath(); g.moveTo(icx - 46, icy); g.lineTo(icx, icy - 44); g.lineTo(icx + 46, icy); g.lineTo(icx + 34, icy); g.lineTo(icx + 34, icy + 44); g.lineTo(icx - 34, icy + 44); g.lineTo(icx - 34, icy); g.closePath(); g.fill(); }
        if (k === 'note') { ic(); g.lineWidth = 9; g.beginPath(); g.moveTo(icx - 20, icy + 34); g.lineTo(icx - 20, icy - 40); g.lineTo(icx + 34, icy - 52); g.lineTo(icx + 34, icy + 22); g.stroke(); g.fillStyle = '#dfe8ff'; [[icx - 34, icy + 36], [icx + 20, icy + 24]].forEach(([a1, b1]) => { g.beginPath(); g.ellipse(a1, b1, 20, 15, -.3, 0, 7); g.fill(); }); }
        if (k === 'sun') { ic(); g.lineWidth = 8; g.beginPath(); g.arc(icx, icy, 24, 0, 7); g.stroke(); for (let n = 0; n < 8; n++) { const an = n / 8 * Math.PI * 2; g.beginPath(); g.moveTo(icx + Math.cos(an) * 38, icy + Math.sin(an) * 38); g.lineTo(icx + Math.cos(an) * 52, icy + Math.sin(an) * 52); g.stroke(); } }
        g.fillStyle = '#f2f6ff'; g.font = `italic 500 46px ${FONT}`; g.fillText(a, x + 180, icy - 8);
        g.fillStyle = 'rgba(220,230,255,.7)'; g.font = `italic 400 40px ${FONT}`; g.fillText(b, x + 180, icy + 46);
        ic(); g.lineWidth = 7; g.beginPath(); g.moveTo(x + tw - 74, icy - 20); g.lineTo(x + tw - 54, icy); g.lineTo(x + tw - 74, icy + 20); g.stroke();
      });
    }
  }
  let SCREEN = null;
  const screenTex = () => (SCREEN ||= screenTexture());
  // Gleiche Zeichenfläche für Davids GLB-Modelle (glTF zählt die Bildzeilen von oben, daher flipY aus)
  let SCREEN_G = null;
  const screenTexG = () => {
    if (!SCREEN_G) { SCREEN_G = new THREE.CanvasTexture(screenTex().image); SCREEN_G.flipY = false; SCREEN_G.colorSpace = THREE.SRGBColorSpace; SCREEN_G.anisotropy = 8; }
    return SCREEN_G;
  };
  function setScreen(patch) {
    Object.assign(SCR, patch);
    if (!SCREEN) return;
    const c = SCREEN.image, g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.textAlign = 'left'; g.shadowBlur = 0; g.clearRect(0, 0, c.width, c.height);
    drawScreen(g, c.width, c.height); SCREEN.needsUpdate = true; if (SCREEN_G) SCREEN_G.needsUpdate = true;
  }
  // Wo auf dem Bildschirm wurde getippt? (Kachel-Bereiche der Oberfläche)
  function screenHit(uv) {
    const x = uv.x * 2048, y = (1 - uv.y) * 1280, tw = (2048 - 220 - 60) / 3;
    if (y > 1280 - 330 && y < 1280 - 120) { const i = Math.floor((x - 110) / (tw + 30)); return ['lights', 'music', 'temp'][i] || null; }
    if (x > 2048 - 600 && x < 2048 - 130 && y > 360 && y < 760) return 'status';
    if (x > 2048 * .3 && x < 2048 * .6 && y > 300 && y < 800) return 'logo';
    return null;
  }

  function blobTex() {
    return canvasTex(256, 256, (g, w) => {
      const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
      r.addColorStop(0, 'rgba(0,0,0,.5)'); r.addColorStop(.5, 'rgba(0,0,0,.18)'); r.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = r; g.fillRect(0, 0, w, w);
    });
  }
  let BLOB = null;
  function blob(sx, sz, o = 1, y = .002) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz), new THREE.MeshBasicMaterial({ map: (BLOB ||= blobTex()), transparent: true, opacity: o, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.y = y; m.renderOrder = -1; m.userData.noFit = true; return m;
  }

  /* Materialien */
  const housing = c => new THREE.MeshPhysicalMaterial({ color: col(c), roughness: isLight(c) ? .42 : .38, metalness: 0, clearcoat: .55, clearcoatRoughness: .3, sheen: .25, sheenRoughness: .8 });
  const metal = (c, r = .32) => new THREE.MeshPhysicalMaterial({ color: col(c), roughness: r, metalness: 1 });
  const matte = (c, r = .8) => new THREE.MeshStandardMaterial({ color: col(c), roughness: r });

  /* ---------- Modelle (Einheit ≈ 10 cm) – Version 3 nach dem echten AYVO-Gerät ----------
     Weiche „Kissen“-Form statt Kiste, durchgehende Glasfront mit Spiegelung,
     echtes Leuchten (weiche Licht-Wolken) an den Lichtleisten. */
  function rrShape(w, h, r) {
    const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
    s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s;
  }
  // Punkte auf einem abgerundeten Rechteck (gleichmäßig verteilt) – für weiche Übergänge (Loft)
  function rrPoints(w, h, r, n) {
    const pts = rrShape(w, h, Math.min(r, w / 2 - .001, h / 2 - .001)).getSpacedPoints(n); pts.pop(); return pts;
  }
  // Fläche zwischen mehreren Querschnitten aufspannen (wie ein gegossenes Teil)
  function loft(sections, n = 96, capBottom = true, capTop = true) {
    const pos = [], idx = [];
    sections.forEach(({ w, d, r, y, z = 0 }) => rrPoints(w, d, r, n).forEach(p => pos.push(p.x, y, p.y + z)));
    for (let s = 0; s < sections.length - 1; s++) for (let i = 0; i < n; i++) {
      const a = s * n + i, b = s * n + (i + 1) % n, c = a + n, e = b + n; idx.push(a, c, b, b, c, e);
    }
    const cap = (s, flip) => { const ci = pos.length / 3; const sec = sections[s]; pos.push(0, sec.y, sec.z || 0); for (let i = 0; i < n; i++) { const a = s * n + i, b = s * n + (i + 1) % n; flip ? idx.push(ci, b, a) : idx.push(ci, a, b); } };
    if (capBottom) cap(0, false); if (capTop) cap(sections.length - 1, true);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
  }
  let GLOW = null;
  function glowTex() {
    return GLOW ||= canvasTex(256, 256, (g, w) => {
      const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
      r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.25, 'rgba(255,255,255,.55)'); r.addColorStop(.6, 'rgba(255,255,255,.12)'); r.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = r; g.fillRect(0, 0, w, w);
    });
  }
  // Weiche Licht-Wolke (funktioniert auch auf durchsichtigem Hintergrund)
  function glow(w, h, opacity = .8, color = '#4d8dff') {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: glowTex(), color: col(color), transparent: true, opacity, depthWrite: false, toneMapped: false })); m.material.userData.led = 'glow';
    m.userData.noFit = true; m.renderOrder = 2; return m;
  }
  let SHEEN = null;
  function sheenTex() {
    return SHEEN ||= canvasTex(512, 512, (g, w, h) => {
      const l = g.createLinearGradient(0, 0, w, h);
      l.addColorStop(0, 'rgba(255,255,255,.16)'); l.addColorStop(.3, 'rgba(255,255,255,.04)'); l.addColorStop(.42, 'rgba(255,255,255,0)'); l.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = l; g.fillRect(0, 0, w, h);
    });
  }
  const LEDMAT = () => { const m = new THREE.MeshBasicMaterial({ color: col('#9cc2ff'), toneMapped: false }); m.userData.led = 'core'; return m; };
  /* v7: Gehäuse wie eloxiertes Aluminium (dunkel) bzw. matte Keramik (hell).
     Dunkle Farben bekommen etwas Metall-Anteil, damit die Rundungen Licht fangen
     und die Form auch auf schwarzem Hintergrund lesbar bleibt. */
  const softTouch = c => isLight(c)
    ? new THREE.MeshPhysicalMaterial({ color: col(c), roughness: .46, metalness: 0, clearcoat: .35, clearcoatRoughness: .25 })
    : new THREE.MeshPhysicalMaterial({ color: col(c).lerp(col('#2a2d33'), .35), roughness: .34, metalness: .62, clearcoat: .7, clearcoatRoughness: .14, envMapIntensity: 1.25 });
  // Polierte Fase am Glasrand (die feine helle Kante, die das Gerät hochwertig wirken lässt)
  function edgeRing(w, h, r, t, c) {
    const s = rrShape(w, h, r); s.holes.push(new THREE.Path(rrShape(w - t * 2, h - t * 2, Math.max(.01, r - t)).getPoints(64).reverse()));
    return new THREE.Mesh(new THREE.ShapeGeometry(s, 32), new THREE.MeshPhysicalMaterial({ color: col(c), metalness: 1, roughness: .18, envMapIntensity: 1.6 }));
  }

  function displayModel(o) {
    const g = new THREE.Group();
    const W = 3.2, H = 2.05, R = .3, depth = .2, bev = .17;
    // Gehäuse: Kissen-Form (große, weiche Fase rundherum)
    const geo = new THREE.ExtrudeGeometry(rrShape(W - 2 * bev, H - 2 * bev, R - bev * .6), { depth, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 16, curveSegments: 24 });
    geo.translate(0, 0, -depth / 2 - .06);
    const body = new THREE.Mesh(geo, softTouch(o.body)); body.userData.ex = -1.1; g.add(body);
    const front = depth / 2 - .06 + bev; // vorderste Kante
    // Glasfront: eine durchgehende, glänzende Fläche
    const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x020305, roughness: .05, metalness: 0, clearcoat: 1, clearcoatRoughness: .02, envMapIntensity: 1.4 });
    const glass = new THREE.Mesh(new THREE.ShapeGeometry(rrShape(W - .2, H - .2, R - .08), 24), glassMat); glass.position.z = front + .003; glass.userData.ex = .35; g.add(glass);
    const rim = edgeRing(W - .19, H - .19, R - .075, .022, isLight(o.body) ? '#c9ccd2' : '#7d838e'); rim.position.z = front + .0045; rim.userData.ex = .35; rim.userData.noFit = true; g.add(rim);
    // Innenleben (nur in der Explosionsansicht sichtbar, schematisch)
    const pcb = new THREE.Mesh(new RoundedBoxGeometry(W - .9, H - .8, .04, 2, .01), new THREE.MeshStandardMaterial({ color: col('#1d5c3a'), roughness: .5, metalness: .2 })); pcb.position.z = 0; pcb.userData.ex = -.35; pcb.userData.inner = true; g.add(pcb);
    for (let i = 0; i < 6; i++) { const chip = new THREE.Mesh(new RoundedBoxGeometry(.28, .2, .04, 2, .01), matte('#0c0d10', .4)); chip.position.set(-.9 + (i % 3) * .55, -.25 + Math.floor(i / 3) * .45, .04); chip.userData.ex = -.35; chip.userData.inner = true; g.add(chip); }
    [-1, 1].forEach(s => { const sp = new THREE.Mesh(new THREE.CylinderGeometry(.26, .26, .1, 40), metal('#3a3f4a', .5)); sp.rotation.x = Math.PI / 2; sp.position.set(s * 1.05, -.35, -.12); sp.userData.ex = -.7; sp.userData.inner = true; g.add(sp); });
    // Bildschirm (leicht nach oben versetzt, unten breiterer Rand)
    const sw = W - .58, shh = sw * 1280 / 2048;
    const screen = new THREE.Mesh(new THREE.ShapeGeometry(rrShape(sw, shh, .06), 8), new THREE.MeshBasicMaterial({ map: screenTex(), toneMapped: false }));
    const uv = screen.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / sw + .5, uv.getY(i) / shh + .5);
    screen.position.set(0, .07, front + .007); screen.userData.ex = .2; screen.userData.screen = true; g.add(screen);
    const sheen = new THREE.Mesh(new THREE.ShapeGeometry(rrShape(W - .3, H - .3, R - .12), 24), new THREE.MeshBasicMaterial({ map: sheenTex(), transparent: true, depthWrite: false }));
    const su = sheen.geometry.attributes.uv; for (let i = 0; i < su.count; i++) su.setXY(i, su.getX(i) / (W - .3) + .5, su.getY(i) / (H - .3) + .5);
    sheen.position.z = front + .011; sheen.userData.noFit = true; sheen.userData.ex = .35; g.add(sheen);
    // Lichtleisten + Leuchten
    const led1 = new THREE.Mesh(new RoundedBoxGeometry(.5, .028, .01, 3, .006), LEDMAT()); led1.position.set(0, -H / 2 + .2, front + .009); led1.userData.ex = .35; g.add(led1);
    const g1 = glow(1.4, .34, .85); g1.position.set(0, -H / 2 + .2, front + .013); g1.userData.ex = .35; g.add(g1);
    const led2 = new THREE.Mesh(new RoundedBoxGeometry(.012, .56, .05, 3, .005), LEDMAT()); led2.position.set(W / 2 - .005, .14, -.04); led2.userData.ex = -1.1; g.add(led2);
    const g2 = glow(.5, 1.5, .7); g2.position.set(W / 2 + .02, .14, -.04); g2.rotation.y = Math.PI / 2; g2.userData.ex = -1.1; g.add(g2);
    // Leichter Schein des Bildschirms nach vorn
    const halo = glow(W * 1.25, H * 1.15, .16); halo.position.set(0, 0, -.45); halo.userData.ex = -1.1; g.add(halo);
    return { group: g, w: W, h: H, d: front + .45 };
  }

  /* Tischständer (wie auf dem Foto): flacher, weicher Fuß + nach unten breiter werdender Hals */
  function standBase(o) {
    // v7: flache, ovale Bodenplatte + schlanker Arm, der leicht nach hinten geneigt ist
    const g = new THREE.Group(); const mat = softTouch(o.body);
    const foot = new THREE.Mesh(new THREE.ExtrudeGeometry(rrShape(1.75, 1.0, .5), { depth: .03, bevelEnabled: true, bevelThickness: .04, bevelSize: .045, bevelSegments: 12, curveSegments: 40 }), mat);
    foot.rotation.x = -Math.PI / 2; foot.position.y = .045; g.add(foot);
    const pad = new THREE.Mesh(new THREE.ExtrudeGeometry(rrShape(1.5, .78, .38), { depth: .004, bevelEnabled: false, curveSegments: 40 }), matte('#050506', .9));
    pad.rotation.x = -Math.PI / 2; pad.position.y = .004; g.add(pad);
    const secs = []; const N = 16;
    for (let k = 0; k <= N; k++) { const t = k / N, e = 1 - Math.pow(1 - t, 2); secs.push({ w: .98 - .36 * e, d: .3 - .14 * e, r: .14 - .07 * e, y: .1 + t * .8, z: -.06 - t * .2 }); }
    const neck = new THREE.Mesh(loft(secs, 96), mat); g.add(neck);
    return g;
  }
  function standModel(o, withDisplay) {
    const real = glbModel('tischstaender', o, { device: withDisplay });
    if (real) {
      const g = new THREE.Group(); g.add(real);
      if (withDisplay) { const pool = glow(3.2, 1.6, .35); pool.rotation.x = -Math.PI / 2; pool.position.set(0, .012, .6); g.add(pool); }
      g.add(blob(withDisplay ? 4 : 3, 2.1, .7)); return g;
    }
    const g = new THREE.Group(); g.add(standBase(o));
    if (withDisplay) { const d = displayModel(o).group; d.position.set(0, 1.5, .08); d.rotation.x = -.12; g.add(d); const pool = glow(3.2, 1.6, .35); pool.rotation.x = -Math.PI / 2; pool.position.set(0, .012, .5); g.add(pool); }
    g.add(blob(withDisplay ? 4 : 3, 2.1, .7));
    return g;
  }

  /* Wandhalterung: flache Wandplatte + weicher Halteblock */
  function wallBracket(o) {
    const g = new THREE.Group(); const mat = softTouch(o.body);
    const plate = new THREE.Mesh(new THREE.ExtrudeGeometry(rrShape(1.0, 1.3, .2), { depth: .04, bevelEnabled: true, bevelThickness: .03, bevelSize: .03, bevelSegments: 6, curveSegments: 24 }), mat); g.add(plate);
    const block = new THREE.Mesh(new THREE.ExtrudeGeometry(rrShape(.56, .82, .16), { depth: .16, bevelEnabled: true, bevelThickness: .08, bevelSize: .08, bevelSegments: 10, curveSegments: 24 }), mat); block.position.z = .1; g.add(block);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.07, .012, 12, 48), new THREE.MeshPhysicalMaterial({ color: col(isLight(o.body) ? '#b9bcc4' : '#6a7080'), metalness: 1, roughness: .25 })); ring.position.set(0, .1, .345); g.add(ring);
    return g;
  }
  function wallmountModel(o) {
    const real = glbModel('wandhalterung', o, { device: false });
    if (real) { const out = new THREE.Group(); real.rotation.y = -.55; real.position.y = 1.05; out.add(real); out.add(blob(2.2, 1.4, .5)); return out; }
    const out = new THREE.Group(); const g = wallBracket(o); g.rotation.y = -.55; g.position.y = 1.05; out.add(g); out.add(blob(2.2, 1.4, .5));
    return out;
  }


  /* ---------- v8: Davids echte 3D-Modelle (aus Blender, GLB) ----------
     Drei Varianten: standard (Klappfuß + Kabel), tischstaender und wandhalterung.
     Sie werden einmal geladen und für jede Ansicht geklont. Bis sie da sind (oder
     falls sie fehlen), zeigen wir die gerechneten Modelle von oben.
     Aufbereitung: Draco entpackt, Punkte quantisiert, Texturen ausgelagert –
     so braucht es keinen Draco-Decoder von fremden Servern (CSP bleibt streng). */
  const GLB = {}; const GLB_S = 3.2 / .212; // 21,2 cm Gerätebreite = 3,2 Einheiten der Szene
  let GRAIN = null, glbOk = false;
  const b64buf = s => Uint8Array.from(atob(s), ch => ch.charCodeAt(0)).buffer;
  const glbReady = (() => {
    if (!GLTFLoader) return Promise.resolve(false);
    const data = window.AYVO_GLB_DATA; // nur in der Einzel-HTML-Datei eingebettet
    const loader = new GLTFLoader();
    const one = v => data?.[v]
      ? new Promise((res, rej) => loader.parse(b64buf(data[v]), '', res, rej))
      : loader.loadAsync('/assets/models/ayvo-' + v + '.glb');
    const grain = new Promise(res => new THREE.TextureLoader().load(data?.grain || '/assets/models/ayvo-grain-normal.webp',
      t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.flipY = false; t.anisotropy = 4; GRAIN = t; res(); }, undefined, () => res()));
    return Promise.all(['standard', 'tischstaender', 'wandhalterung'].map(v => one(v).then(g => {
      g.scene.traverse(n => { if (n.isMesh) [].concat(n.material).forEach(m => { m.userData.shared = true; }); });
      GLB[v] = g.scene;
    }))).then(() => grain).then(() => (glbOk = true), () => false);
  })();
  // Ein Modell klonen und an Farbe/LED/Bildschirm des Shops anpassen.
  // device: Gerät zeigen, holder: Fuß/Halterung zeigen
  function glbModel(v, o, { device = true, holder = true } = {}) {
    const src = GLB[v]; if (!src) return null;
    const root = src.clone(true); const model = root.children[0];
    model.children.slice().forEach(n => {
      const isDev = n.name === 'Ayvo_Device', isCable = /^Ayvo_(Cable|Plug|Port)/.test(n.name);
      if ((!device && (isDev || isCable)) || (!holder && !isDev)) model.remove(n);
    });
    const light = isLight(o.body), S = 1 / GLB_S;
    root.traverse(n => {
      if (!n.isMesh) return;
      n.userData.glb = true;
      if (/^Ayvo_(Cable|Plug)/.test(n.name)) n.userData.skipFit = true; // Kabel liegt weit hinten: nicht für den Bildausschnitt zählen
      const name = n.material.name || '';
      if (name.startsWith('M_Gehaeuse')) {
        const m = n.material.clone(); m.userData = {};
        m.color = col(o.body);
        // Davids Werte: dunkel = leicht metallisch mit Klarlack, hell = matte Keramik
        if (light) Object.assign(m, { metalness: 0, roughness: .5, clearcoat: .15, clearcoatRoughness: .3 });
        else Object.assign(m, { metalness: .35, roughness: .4, clearcoat: .1, envMapIntensity: 1.2 });
        if (GRAIN) { m.normalMap = GRAIN; m.normalScale = new THREE.Vector2(.22, -.22); }
        n.material = m;
      } else if (name === 'M_Display') {
        n.material = new THREE.MeshBasicMaterial({ map: screenTexG(), toneMapped: false });
        n.userData.screen = true; n.userData.flipUV = true;
      } else if (name === 'M_LED') n.material = LEDMAT();
      // Explosionsansicht (Werte wie beim gerechneten Modell, in Metern)
      const ex = { Ayvo_Body: -1.1, Ayvo_Glass: .35, Ayvo_Display: .5, Ayvo_LED_Front: .35, Ayvo_LED_Side: -1.1, Ayvo_Dock: -1.1, Ayvo_Dock_Pins: -1.1 }[n.name];
      if (ex != null) n.userData.ex = ex * S;
    });
    const dev = model.children.find(n => n.name === 'Ayvo_Device');
    if (dev) {
      // Leuchten an den Lichtleisten + leichter Schein (wie beim echten Gerät)
      const add = (m, x, y, z, ex, ry = 0) => { m.scale.setScalar(S); m.position.set(x, y, z); m.rotation.y = ry; m.userData.ex = ex * S; dev.add(m); };
      add(glow(1.4, .34, .85), 0, -.066, .003, .35);
      add(glow(.5, 1.5, .7), .108, 0, -.013, -1.1, Math.PI / 2);
      add(glow(3.2 * 1.25, 2.05 * 1.15, .16), 0, 0, -.03, -1.1);
      // Innenleben (schematisch, nur in der Explosionsansicht zu sehen)
      const inner = new THREE.Group(); inner.scale.setScalar(S); inner.position.z = -.013; dev.add(inner);
      const pcb = new THREE.Mesh(new RoundedBoxGeometry(2.3, 1.25, .04, 2, .01), new THREE.MeshStandardMaterial({ color: col('#1d5c3a'), roughness: .5, metalness: .2 })); pcb.userData.ex = -.35; pcb.userData.inner = true; inner.add(pcb);
      for (let i = 0; i < 6; i++) { const chip = new THREE.Mesh(new RoundedBoxGeometry(.28, .2, .04, 2, .01), matte('#0c0d10', .4)); chip.position.set(-.9 + (i % 3) * .55, -.25 + Math.floor(i / 3) * .45, .04); chip.userData.ex = -.35; chip.userData.inner = true; inner.add(chip); }
      [-1, 1].forEach(s => { const sp = new THREE.Mesh(new THREE.CylinderGeometry(.26, .26, .1, 40), metal('#3a3f4a', .5)); sp.rotation.x = Math.PI / 2; sp.position.set(s * 1.05, -.35, -.08); sp.userData.ex = -.7; sp.userData.inner = true; inner.add(sp); });
    }
    root.scale.setScalar(GLB_S);
    const out = new THREE.Group(); out.add(root); return out;
  }
  // Gerät an der Wand (Wandhalterung), Wand liegt bei z = 0 des Ergebnisses
  function wallDevice(o) {
    const g = glbModel('wandhalterung', o); if (g) return g;
    const d = displayModel(o).group; const out = new THREE.Group(); d.position.z = .75; out.add(d);
    const wm = wallBracket(o); wm.scale.setScalar(.9); wm.position.z = .02; out.add(wm); return out;
  }

  /* Produktansichten */
  const MODELS = {
    display(o) {
      if (o.mount === 'stand') return standModel(o, true);
      const out = new THREE.Group();
      const real = o.mount === 'wall' ? glbModel('wandhalterung', o) : glbModel('standard', o);
      if (real) {
        if (o.mount === 'wall') real.position.y = 1.25;
        real.rotation.y = -.18; out.add(real); out.add(blob(3.8, 1.4, .5)); return out;
      }
      const d = displayModel(o).group;
      if (o.mount === 'wall') { const b = wallBracket(o); b.position.z = -.75; b.scale.setScalar(.9); d.add(b); }
      d.position.y = 1.25; d.rotation.y = -.18; out.add(d); out.add(blob(3.8, 1.4, .5));
      return out;
    },
    // Mini: gleiche Form, kleiner (für den Vergleich und ein späteres Produkt)
    mini(o) { const out = new THREE.Group(); const s = standModel(o, true); s.scale.setScalar(.72); out.add(s); const ghost = new THREE.Mesh(new THREE.BoxGeometry(3.3, 3.2, 1.2), new THREE.MeshBasicMaterial({ visible: false })); ghost.position.y = 1.6; out.add(ghost); return out; }, // unsichtbarer Rahmen = gleicher Bildausschnitt wie das große Display
    stand: o => standModel(o, false),
    wallmount: o => wallmountModel(o),
    bundle(o) {
      const out = new THREE.Group();
      const s = standModel(o, true); s.position.set(-.3, 0, 0); out.add(s);
      const w = wallmountModel(o); w.scale.setScalar(.8); w.position.set(2.4, 0, -.6); out.add(w);
      return out;
    },
  };

  /* ---------- Wohnräume (Lifestyle) ---------- */
  function woodTex(base = '#caa27a') {
    return canvasTex(1024, 1024, (g, w, h) => {
      g.fillStyle = base; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 16; i++) { g.fillStyle = `rgba(${i % 2 ? '120,80,40' : '255,230,200'},${.04 + (i % 3) * .015})`; g.fillRect(0, i * 64, w, 64); }
      for (let i = 0; i < 400; i++) { g.strokeStyle = `rgba(90,60,30,${Math.random() * .06})`; g.lineWidth = 1 + Math.random() * 2; const y = Math.random() * h; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(w * .3, y + 6, w * .6, y - 6, w, y + 2); g.stroke(); }
      g.strokeStyle = 'rgba(80,50,20,.18)'; g.lineWidth = 2; for (let i = 1; i < 16; i++) { g.beginPath(); g.moveTo(0, i * 64); g.lineTo(w, i * 64); g.stroke(); }
    });
  }
  function plant() {
    const g = new THREE.Group();
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(.42, .34, .8, 40), new THREE.MeshPhysicalMaterial({ color: col('#e9e4dc'), roughness: .7 })); pot.position.y = .4; g.add(pot);
    const leafMat = new THREE.MeshStandardMaterial({ color: col('#4f6b45'), roughness: .6, side: THREE.DoubleSide });
    for (let i = 0; i < 14; i++) {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(.28, 16, 10), leafMat);
      leaf.scale.set(.45, 1.3, .12);
      const a = i / 14 * Math.PI * 2, r = .15 + (i % 3) * .08;
      leaf.position.set(Math.cos(a) * r, 1.15 + (i % 4) * .22, Math.sin(a) * r);
      leaf.rotation.set(Math.cos(a) * .7, a, Math.sin(a) * .7);
      g.add(leaf);
    }
    return g;
  }
  function roomWall(o) {
    const g = new THREE.Group();
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(30, 14), matte('#eeeae3', .95)); wall.position.set(0, 7, -1.2); wall.receiveShadow = true; g.add(wall);
    const floorTex = woodTex(); floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping; floorTex.repeat.set(3, 3);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 20), new THREE.MeshStandardMaterial({ map: floorTex, roughness: .55 })); floor.rotation.x = -Math.PI / 2; floor.position.z = 6; floor.receiveShadow = true; g.add(floor);
    // Sideboard
    const sbTex = woodTex('#b98d62');
    const sb = new THREE.Mesh(new RoundedBoxGeometry(6.4, 1.5, 1.4, 4, .05), new THREE.MeshStandardMaterial({ map: sbTex, roughness: .5 })); sb.position.set(0, 1.25, -.45); g.add(sb);
    [-2.9, 2.9].forEach(x => [-.95, .05].forEach(z => { const leg = new THREE.Mesh(new THREE.CylinderGeometry(.05, .04, .5, 12), metal('#2b2b2b', .4)); leg.position.set(x, .25, z); g.add(leg); }));
    for (let i = -1; i <= 1; i++) { const line = new THREE.Mesh(new THREE.BoxGeometry(.01, 1.3, .01), matte('#7a5a3a')); line.position.set(i * 2.13 + 1.065 * Math.sign(i || 1) * 0, 1.25, .26); if (i !== 0) g.add(line); }
    // Deko
    const vase = new THREE.Mesh(new THREE.LatheGeometry([[.001, 0], [.25, 0], [.32, .3], [.22, .75], [.12, .95], [.14, 1.05], [.001, 1.05]].map(p => new THREE.Vector2(p[0], p[1])), 40), new THREE.MeshPhysicalMaterial({ color: col('#1f1f22'), roughness: .3, clearcoat: .6 }));
    vase.position.set(2.3, 2.0, -.5); g.add(vase);
    const books = new THREE.Group(); ['#d9d2c5', '#8b7d6b', '#efe9df'].forEach((c, i) => { const b = new THREE.Mesh(new RoundedBoxGeometry(1.0, .14, .7, 2, .02), matte(c, .9)); b.position.set(-2.2, 2.07 + i * .14, -.45); b.rotation.y = i * .12; books.add(b); }); g.add(books);
    const p = plant(); p.position.set(-4.4, 0, .3); p.scale.setScalar(1.6); g.add(p);
    // Display an der Wand
    const d = wallDevice(o); d.position.set(0, 4.15, -1.2); g.add(d);
    return { group: g, cam: { pos: [2.2, 3.5, 8.6], target: [0, 3.1, -1] }, sun: [-7, 9, 6] };
  }
  /* Studio: nahtloser Hintergrund + Fensterlicht (wie ein Fotostudio) */
  function cyclorama(color = '#ecebe8') {
    const R = 3, xs = [-30, 30], path = [];
    for (let z = 14; z > 0; z -= 1) path.push([0, z]);
    for (let k = 0; k <= 24; k++) { const a = k / 24 * Math.PI / 2; path.push([R - Math.cos(a) * R, -Math.sin(a) * R]); }
    for (let y = R + 1; y <= 22; y += 1) path.push([y, -R]);
    const pos = [], idx = [];
    path.forEach(([y, z]) => xs.forEach(x => pos.push(x, y, z)));
    for (let k = 0; k < path.length - 1; k++) { const a = k * 2, b = a + 1, c = a + 2, d = a + 3; idx.push(a, b, c, b, d, c); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: col(color), roughness: .92, side: THREE.DoubleSide }));
    m.receiveShadow = true; m.userData.noFit = true; m.userData.backdrop = true;
    return m;
  }
  let GOBO = null;
  function goboTex() {
    return GOBO ||= canvasTex(1024, 1024, (g, w, h) => {
      g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
      g.filter = 'blur(12px)'; g.fillStyle = '#fff';
      const pw = 300, ph = 380;
      [[170, 110], [510, 110], [170, 530], [510, 530]].forEach(([x, y]) => g.fillRect(x, y, pw, ph));
      g.filter = 'none';
    }, false);
  }
  function studioLights(scene, cfg) {
    const spot = new THREE.SpotLight(cfg.warm ?? 0xfff6ea, cfg.spot ?? 9, 0, .5, .55, 0);
    spot.position.set(...(cfg.from || [-10, 9, 7])); spot.target.position.set(...(cfg.to || [1.5, 2.5, -3]));
    spot.map = goboTex(); spot.castShadow = true; spot.shadow.mapSize.set(2048, 2048); spot.shadow.bias = -.0003; spot.shadow.normalBias = .02; spot.shadow.radius = 6;
    Object.assign(spot.shadow.camera, { near: 4, far: 40 });
    scene.add(spot, spot.target);
    const fill = new THREE.DirectionalLight(0xffffff, cfg.fill ?? .55); fill.position.set(-1, 11, 7); scene.add(fill);
    scene.add(new THREE.HemisphereLight(0xc9d6ff, 0x1a1f2a, cfg.hemi ?? .55));
    scene.environmentIntensity = cfg.env ?? .45;
  }
  /* Nachtlicht wie auf dem Produktfoto: dunkles Blau, kühles Licht, blauer Schein hinter dem Gerät */
  function blueGlow(g, x, y, z, i = 6, d = 7) { const l = new THREE.PointLight(0x4d8dff, i, d, 1.6); l.position.set(x, y, z); g.add(l); return l; }
  const NIGHT = { from: [-9, 10, 8], to: [1, 2.5, -2], spot: 4.2, fill: .22, hemi: .28, env: .32, warm: 0xdfe6ff };
  function studioStand(o) {
    const g = new THREE.Group();
    g.add(cyclorama('#1a2130'));
    const s = standModel(o, true); s.rotation.y = -.12; g.add(s);
    blueGlow(g, 1.9, 1.6, -1.2, 9, 6); blueGlow(g, -1.6, .4, .8, 2.5, 4);
    return { group: g, cam: { pos: [0, 2.1, 16], target: [0, 1.4, 0] }, fov: 15, studio: NIGHT };
  }
  function studioWall(o) {
    const g = new THREE.Group();
    const wall = cyclorama('#1c2332'); g.add(wall);
    const d = wallDevice(o); d.position.set(.4, 3.9, -3); g.add(d);
    const shelf = new THREE.Mesh(new RoundedBoxGeometry(5.6, .16, 1.0, 4, .04), new THREE.MeshStandardMaterial({ map: woodTex('#5a4434'), roughness: .5 })); shelf.position.set(-.2, 1.7, -2.45); g.add(shelf);
    const vase = new THREE.Mesh(new THREE.LatheGeometry([[.001, 0], [.22, 0], [.28, .26], [.2, .66], [.1, .84], [.12, .92], [.001, .92]].map(p => new THREE.Vector2(p[0], p[1])), 48), new THREE.MeshPhysicalMaterial({ color: col('#11141a'), roughness: .3, clearcoat: .6 }));
    vase.position.set(-2.1, 1.78, -2.45); g.add(vase);
    const p = plant(); p.position.set(5.2, 0, -1.6); p.scale.setScalar(1.7); g.add(p);
    blueGlow(g, 2.3, 4.0, -2.6, 10, 5); blueGlow(g, .4, 2.6, -2.4, 4, 3.5);
    return { group: g, cam: { pos: [1, 3.7, 10.5], target: [.3, 3.3, -2.5] }, fov: 26, studio: { ...NIGHT, from: [-12, 11, 6], to: [1, 3.5, -3] } };
  }
  /* Wohnzimmer am Abend (ersetzt die helle Küche): Sideboard aus dunklem Holz, Pflanze, Fenster */
  function roomKitchen(o) {
    const g = new THREE.Group();
    g.add(cyclorama('#1b2231'));
    const top = new THREE.Mesh(new RoundedBoxGeometry(12, .22, 2.6, 4, .05), new THREE.MeshStandardMaterial({ map: woodTex('#4a3628'), roughness: .38 })); top.position.set(0, 2.4, -.6); g.add(top);
    const body = new THREE.Mesh(new THREE.BoxGeometry(11.8, 2.3, 2.4), matte('#141821', .7)); body.position.set(0, 1.15, -.6); g.add(body);
    const s = standModel(o, true); s.position.set(.6, 2.51, -.5); s.rotation.y = -.3; s.children.filter(c => c.userData.noFit).forEach(c => s.remove(c)); g.add(s);
    const p = plant(); p.position.set(-3.6, 2.51, -1.1); p.scale.setScalar(1.15); p.children[0].material = new THREE.MeshPhysicalMaterial({ color: col('#2a2f3a'), roughness: .6 }); g.add(p);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(2.2, 3.2, .12), matte('#0b0d12', .6)); frame.position.set(5.2, 5.6, -2.85); g.add(frame);
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 2.9), new THREE.MeshStandardMaterial({ color: 0x0f1a2e, emissive: col('#22314f'), emissiveIntensity: .6 })); pane.position.set(5.2, 5.6, -2.78); g.add(pane);
    blueGlow(g, 2.4, 3.4, -1.6, 12, 6); blueGlow(g, .6, 2.7, .6, 3, 3);
    return { group: g, cam: { pos: [1.4, 4.9, 9.4], target: [.2, 3.5, -.6] }, fov: 30, studio: { ...NIGHT, from: [-10, 11, 8], to: [0, 2.6, -1], spot: 3.6 } };
  }
  const ROOMS = { wall: roomWall, kitchen: roomKitchen, studio: studioStand, studiowall: studioWall };

  /* ---------- Bühne ---------- */
  // v6.3 (schneller): Live-Ansichten rechnen mit höchstens 1,5-facher Pixeldichte (statt 2) –
  // sieht gleich scharf aus, braucht aber fast die Hälfte an Rechenarbeit.
  const LIVE_DPR = Math.min(window.devicePixelRatio || 1, 1.5);
  function newRenderer(canvas, w, h, preserve) {
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: !!preserve, powerPreference: 'high-performance' });
    r.setPixelRatio(LIVE_DPR); r.setSize(w, h, false);
    r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    return r;
  }
  // Umgebungslicht nur EINMAL pro Zeichenfläche rechnen (war vorher bei jedem Bild neu = langsam)
  const ENV = new WeakMap();
  function envFor(renderer) {
    let t = ENV.get(renderer);
    if (!t) { const pm = new THREE.PMREMGenerator(renderer); t = pm.fromScene(new RoomEnvironment(), .04).texture; pm.dispose(); ENV.set(renderer, t); }
    return t;
  }
  function makeScene(renderer, sun = [4, 9, 5], room = false, studio = null) {
    const scene = new THREE.Scene();
    scene.environment = envFor(renderer);
    if (studio) { studioLights(scene, studio); return scene; }
    scene.environmentIntensity = room ? .7 : .85;
    const key = new THREE.DirectionalLight(room ? 0xfff1e0 : 0xffffff, room ? 1.8 : 1.5); key.position.set(...sun); key.castShadow = true;
    key.shadow.mapSize.set(renderer.userData?.live ? 1024 : 2048, renderer.userData?.live ? 1024 : 2048); key.shadow.bias = -.0004; key.shadow.normalBias = .02;
    Object.assign(key.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 40 });
    scene.add(key);
    if (!room) {
      const rim = new THREE.DirectionalLight(0x8fb4ff, 1.2); rim.position.set(-6, 5, -5); scene.add(rim); const rim2 = new THREE.DirectionalLight(0x4d8dff, 1.2); rim2.position.set(6, 2.5, -4); scene.add(rim2); const top = new THREE.DirectionalLight(0xffffff, .8); top.position.set(0, 10, 1); scene.add(top);
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: .1 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
    } else {
      const fill = new THREE.HemisphereLight(0xfff8ef, 0xcab89f, .5); scene.add(fill);
    }
    return scene;
  }
  const shadowsOn = g => g.traverse(o => { if (o.isMesh && o.userData.backdrop) o.receiveShadow = true; else if (o.isMesh && !o.userData.noFit && !o.material.transparent) { o.castShadow = true; o.receiveShadow = true; } });
  function dispose(g) { g.traverse(o => { if (o.isMesh) { if (!o.userData.glb) o.geometry.dispose(); [].concat(o.material).forEach(m => { if (m.userData.shared) return; if (m.map && ![SCREEN, SCREEN_G, BLOB, GOBO, GLOW, SHEEN].includes(m.map)) m.map.dispose(); m.dispose(); }); } }); }

  const DIRS = [[.55, .3, .85], [-.85, .25, .5], [.05, .12, 1], [.9, .2, -.2]];
  function fit(cam, group, dirIdx = 0, fill = .8) {
    const box = new THREE.Box3(); group.updateMatrixWorld(true);
    group.traverse(o => { if (o.isMesh && !o.userData.noFit && !o.userData.skipFit) box.expandByObject(o); });
    const sph = box.getBoundingSphere(new THREE.Sphere());
    const dir = new THREE.Vector3(...DIRS[dirIdx % DIRS.length]).normalize();
    const fov = THREE.MathUtils.degToRad(cam.fov);
    const fitH = sph.radius / Math.sin(fov / 2);
    const fitW = sph.radius / Math.sin(Math.atan(Math.tan(fov / 2) * cam.aspect));
    const d = Math.max(fitH, fitW) / fill;
    cam.position.copy(sph.center).addScaledVector(dir, d); cam.lookAt(sph.center);
    return { target: sph.center.clone(), dist: d };
  }

  /* ---------- Standbilder ---------- */
  let shot = null; const cache = new Map();
  function render(kind, look, w = 1200, h = 900, view = 0) {
    const key = JSON.stringify([kind, look, w, h, view]);
    if (cache.has(key)) return cache.get(key);
    const isRoom = kind.startsWith('room:');
    if (!shot) { const c = document.createElement('canvas'); shot = { c, r: newRenderer(c, w, h, true) }; shot.r.setPixelRatio(1); }
    shot.r.setSize(w, h, false);
    const room = isRoom ? ROOMS[kind.slice(5)](look) : null;
    const scene = makeScene(shot.r, room?.sun, isRoom, room?.studio);
    const cam = new THREE.PerspectiveCamera(room?.fov || (isRoom ? 32 : 28), w / h, .1, 200);
    const group = room ? room.group : (MODELS[kind] || MODELS.display)(look);
    shadowsOn(group); scene.add(group);
    if (room) { cam.position.set(...room.cam.pos); cam.lookAt(new THREE.Vector3(...room.cam.target)); }
    else fit(cam, group, view, .95);
    shot.r.render(scene, cam);
    const url = isRoom ? shot.c.toDataURL('image/jpeg', .9) : shot.c.toDataURL('image/png');
    scene.remove(group); dispose(group);
    cache.set(key, url); if (glbOk) keep(key, url); // Ersatz-Bilder (ohne Davids Modelle) nicht dauerhaft merken
    return url;
  }
  const cached = (kind, look, w = 1200, h = 900, view = 0) => cache.get(JSON.stringify([kind, look, w, h, view]));

  /* v6.3: Fertige Bilder im Browser merken (IndexedDB). Beim nächsten Besuch sind sie sofort da,
     statt neu gerechnet zu werden. Ändert sich das 3D-Modell, VERSION erhöhen. */
  const VERSION = 'ayvo3d-v9';
  let idbP = null;
  function idb() {
    if (!idbP) idbP = new Promise(res => {
      try { const r = indexedDB.open('ayvo-3d-bilder', 1); r.onupgradeneeded = () => r.result.createObjectStore('img'); r.onsuccess = () => res(r.result); r.onerror = () => res(null); r.onblocked = () => res(null); }
      catch { res(null); }
    });
    return idbP;
  }
  function keep(key, url) {
    idb().then(d => { if (!d) return; try { d.transaction('img', 'readwrite').objectStore('img').put(url, VERSION + key); } catch { } });
  }
  // Alle gemerkten Bilder einmal laden (höchstens ~1 s warten, sonst ohne weitermachen)
  const warmIdb = new Promise(done => {
    setTimeout(done, 1000);
    idb().then(d => {
      if (!d) return done();
      try {
        const rq = d.transaction('img', 'readonly').objectStore('img').openCursor(); const old = [];
        rq.onsuccess = () => { const c = rq.result; if (!c) { done(); if (old.length) try { const st = d.transaction('img', 'readwrite').objectStore('img'); old.forEach(k => st.delete(k)); } catch { } return; }
          if (String(c.key).startsWith(VERSION)) cache.set(String(c.key).slice(VERSION.length), c.value); else old.push(c.key); c.continue(); };
        rq.onerror = () => done();
      } catch { done(); }
    });
  });
  // Erst rechnen, wenn Davids Modelle da sind (höchstens 8 s warten, dann Ersatz-Modelle)
  const warm = Promise.all([warmIdb, Promise.race([glbReady, new Promise(r => setTimeout(r, 8000))])]);

  /* ---------- Live-Ansicht (drehbar) ---------- */
  function viewer(container, { interactive = true, autoSpin = true } = {}) {
    const canvas = document.createElement('canvas'); canvas.className = 'v3d';
    canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', 'Drehbare 3D-Ansicht (Konzept-Visualisierung)');
    container.appendChild(canvas);
    const size = () => [container.clientWidth || 800, container.clientHeight || 600];
    let [w, h] = size();
    const r = newRenderer(canvas, w, h); r.userData = { live: true };
    let scene = null, current = null, kindNow = null, fitInfo = null, camGoal = null, targetGoal = null, running = false, raf = 0, room = null;
    const cam = new THREE.PerspectiveCamera(28, w / h, .1, 200);
    let controls = null;
    if (interactive) {
      controls = new OrbitControls(cam, canvas);
      Object.assign(controls, { enableDamping: true, dampingFactor: .08, enablePan: false, enableZoom: false, autoRotate: autoSpin, autoRotateSpeed: .9, maxPolarAngle: Math.PI / 2 - .04 });
      controls.addEventListener('start', () => { controls.autoRotate = false; camGoal = null; orbitGoal = null; });
    }
    // Antippen des Bildschirms erkennen (kein Ziehen)
    let tapCb = null, down = null; const ray = new THREE.Raycaster();
    canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
    canvas.addEventListener('pointerup', e => {
      if (!down || !tapCb || !current) return; const moved = Math.hypot(e.clientX - down[0], e.clientY - down[1]); down = null; if (moved > 6) return;
      const rc = canvas.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((e.clientX - rc.left) / rc.width * 2 - 1, -((e.clientY - rc.top) / rc.height) * 2 + 1), cam);
      const hit = ray.intersectObject(current, true).find(h => h.object.userData.screen);
      if (hit && hit.uv) { const uv = hit.object.userData.flipUV ? new THREE.Vector2(hit.uv.x, 1 - hit.uv.y) : hit.uv; tapCb(screenHit(uv), uv); }
    });
    // Zustände, die nach einem Modellwechsel erhalten bleiben
    let exT = 0, ledNow = '#4d8dff', moodT = null, orbitGoal = null, rgb = false, moodLights = null;
    function applyExplode() {
      if (!current) return;
      current.traverse(o => { if (o.userData.ex == null) return; if (o.userData.z0 == null) o.userData.z0 = o.position.z; o.position.z = o.userData.z0 + o.userData.ex * exT; });
    }
    function applyLed(c) {
      if (!current) return; const cc = col(c);
      current.traverse(o => { if (!o.isMesh || !o.material.userData.led) return; if (o.material.userData.led === 'glow') o.material.color.copy(cc); else o.material.color.copy(cc.clone().lerp(new THREE.Color(1, 1, 1), .45)); });
    }
    function applyMood() {
      if (moodT == null || !scene) return;
      if (!moodLights || moodLights.scene !== scene) {
        const key = new THREE.DirectionalLight(0xffd6a0, 0); key.position.set(4, 7, 6);
        const hemi = new THREE.HemisphereLight(0xfff1dc, 0x3a3226, 0); scene.add(key, hemi); moodLights = { scene, key, hemi };
      }
      const day = 1 - moodT; moodLights.key.intensity = day * 2.4; moodLights.hemi.intensity = day * 1.1;
      r.toneMappingExposure = .95 + day * .25;
    }
    let lastSet = null;
    function set(kind, look) {
      lastSet = { kind, look, real: glbOk };
      const isRoom = kind.startsWith('room:');
      if (!scene || (isRoom !== !!room) || (isRoom && kind !== kindNow)) { const rr0 = isRoom ? ROOMS[kind.slice(5)](look) : null; scene = makeScene(r, rr0?.sun, isRoom, rr0?.studio); }
      if (current) { scene.remove(current); dispose(current); }
      room = isRoom ? ROOMS[kind.slice(5)](look) : null;
      current = room ? room.group : (MODELS[kind] || MODELS.display)(look);
      shadowsOn(current); scene.add(current); applyExplode(); applyLed(ledNow); applyMood();
      cam.fov = room?.fov || (isRoom ? 32 : 28); cam.updateProjectionMatrix();
      if (kind !== kindNow) {
        kindNow = kind;
        if (room) { cam.position.set(...room.cam.pos); fitInfo = { target: new THREE.Vector3(...room.cam.target), dist: cam.position.distanceTo(new THREE.Vector3(...room.cam.target)) }; cam.lookAt(fitInfo.target); }
        else fitInfo = fit(cam, current, 0, .86);
        if (controls) { controls.target.copy(fitInfo.target); controls.autoRotate = autoSpin && !room; controls.minAzimuthAngle = room ? -.5 : -Infinity; controls.maxAzimuthAngle = room ? .5 : Infinity; controls.update(); }
      }
    }
    function view(i) {
      if (!fitInfo || room) return;
      const dir = new THREE.Vector3(...DIRS[i % DIRS.length]).normalize();
      camGoal = fitInfo.target.clone().addScaledVector(dir, fitInfo.dist);
      if (controls) controls.autoRotate = false;
    }
    function loop() {
      if (!running) return;
      raf = requestAnimationFrame(loop);
      const [nw, nh] = size();
      if (nw !== w || nh !== h) { w = nw; h = nh; r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); if (fitInfo && !room && current) fitInfo = fit(cam, current, 0, .86); }
      if (camGoal) { cam.position.lerp(camGoal, .08); if (cam.position.distanceTo(camGoal) < .01) camGoal = null; }
      if (orbitGoal && fitInfo) { const s = new THREE.Spherical().setFromVector3(cam.position.clone().sub(fitInfo.target)); let d = orbitGoal.az - s.theta; d = Math.atan2(Math.sin(d), Math.cos(d)); s.theta += d * .12; s.phi += (orbitGoal.el - s.phi) * .12; s.radius += (fitInfo.dist * orbitGoal.zoom - s.radius) * .12; cam.position.copy(fitInfo.target).add(new THREE.Vector3().setFromSpherical(s)); cam.lookAt(fitInfo.target); }
      if (rgb) { ledNow = '#' + new THREE.Color().setHSL((performance.now() / 4000) % 1, .85, .6).getHexString(); applyLed(ledNow); }
      if (room && !controls) { const t = performance.now() / 9000; cam.position.x = room.cam.pos[0] + Math.sin(t) * .8; cam.lookAt(fitInfo.target); }
      if (controls) controls.update();
      if (scene) r.render(scene, cam);
    }
    // Sobald Davids Modelle geladen sind, die Ansicht einmal neu aufbauen
    glbReady.then(ok => { if (ok && lastSet && !lastSet.real && scene) set(lastSet.kind, lastSet.look); });
    return { set, view,
      onTap(cb) { tapCb = cb; },
      explode(v) { exT = v; applyExplode(); },
      led(c) { rgb = c === 'rgb'; if (!rgb) { ledNow = c; applyLed(c); } },
      mood(v) { moodT = v; applyMood(); },
      // Kamera um das Gerät fahren: az = Drehung (Bogenmaß), el = Höhe (0 = von oben, π/2 = seitlich), zoom = Abstand
      orbit(az, el = 1.35, zoom = 1) { orbitGoal = { az, el, zoom }; if (controls) controls.autoRotate = false; },
      spin(on) { if (controls) controls.autoRotate = !!on; },
      start() { if (!running) { running = true; loop(); } }, stop() { running = false; cancelAnimationFrame(raf); },
      // Version 4: WebGL-Kontext wieder freigeben, wenn die Seite gewechselt wird (sonst sammeln sich Kontexte an)
      destroy() { running = false; cancelAnimationFrame(raf); if (current) { dispose(current); current = null; } controls?.dispose?.(); r.dispose(); r.forceContextLoss?.(); canvas.remove(); } };
  }

  function supported() { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; } }
  return { render, cached, viewer, supported, setScreen, warm, ready: glbReady, screenState: () => ({ ...SCR }) };
})();
