/* =====================================================================
   AYVO 3D – Konzept-Visualisierungen
   Das AYVO Smart-Home-Display, Halterung, Standfuß und Wohnräume werden
   live im Browser gerechnet (three.js). Es sind KONZEPTBILDER, keine
   Produktfotos. Echte Fotos lädt das Team im Team-Panel hoch, sie
   ersetzen diese Ansichten automatisch.
   ===================================================================== */
window.AyvoVisual = (() => {
  'use strict';
  if (!window.KIT) return { supported: () => false };
  const { THREE, RoomEnvironment, RoundedBoxGeometry, OrbitControls } = window.KIT;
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

  /* ---------- Bildschirm-Inhalt: AYVO Oberfläche (Konzept, Abendmodus) ---------- */
  function screenTexture() {
    return canvasTex(2048, 1344, (g, W, H) => {
      // Hintergrund: tiefes Blau-Schwarz mit weichen Farbflächen
      const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#1a222c'); bg.addColorStop(1, '#0c0f13');
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      const glow = (x, y, r, c) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, c); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, W, H); };
      glow(W * .18, H * .15, 900, 'rgba(255,170,90,.22)');
      glow(W * .92, H * .95, 1000, 'rgba(90,150,130,.20)');
      const glass = (x, y, w, h, r, a = .09) => { rr(g, x, y, w, h, r); g.fillStyle = `rgba(255,255,255,${a})`; g.fill(); g.strokeStyle = 'rgba(255,255,255,.14)'; g.lineWidth = 2; g.stroke(); };
      // Kopf
      g.fillStyle = '#fff'; g.font = `600 70px ${FONT}`; g.fillText('Guten Abend', 110, 170);
      g.fillStyle = 'rgba(255,255,255,.6)'; g.font = `400 36px ${FONT}`; g.fillText('Wohnzimmer · 3 Lichter an · 21,5 °C', 112, 228);
      g.fillStyle = '#fff'; g.font = `200 150px ${FONT}`; g.textAlign = 'right'; g.fillText('19:42', W - 110, 196); g.textAlign = 'left';
      // Szenen
      let x = 110;
      ['Morgen', 'Abend', 'Kino', 'Alles aus'].forEach((t, i) => {
        g.font = `500 36px ${FONT}`; const w = g.measureText(t).width + 84;
        if (i === 1) { rr(g, x, 296, w, 84, 42); g.fillStyle = '#fff'; g.fill(); } else glass(x, 296, w, 84, 42, .1);
        g.fillStyle = i === 1 ? '#111' : '#fff'; g.fillText(t, x + 42, 351); x += w + 22;
      });
      // Große Licht-Karte (warm)
      const cx = 110, cy = 440, cw = 860, ch = 800;
      rr(g, cx, cy, cw, ch, 56); const wg = g.createLinearGradient(cx, cy, cx + cw, cy + ch); wg.addColorStop(0, '#ffcf8a'); wg.addColorStop(.55, '#f39a5b'); wg.addColorStop(1, '#b85a3c'); g.fillStyle = wg; g.fill();
      g.save(); rr(g, cx, cy, cw, ch, 56); g.clip(); const lg = g.createRadialGradient(cx + cw * .3, cy + ch * .25, 0, cx + cw * .3, cy + ch * .25, 600); lg.addColorStop(0, 'rgba(255,255,240,.65)'); lg.addColorStop(1, 'rgba(255,255,240,0)'); g.fillStyle = lg; g.fillRect(cx, cy, cw, ch); g.restore();
      g.fillStyle = 'rgba(40,20,10,.75)'; g.font = `500 40px ${FONT}`; g.fillText('Licht · Wohnzimmer', cx + 60, cy + 100);
      g.fillStyle = '#2a140a'; g.font = `600 150px ${FONT}`; g.fillText('60 %', cx + 54, cy + ch - 150);
      g.fillStyle = 'rgba(40,20,10,.7)'; g.font = `400 38px ${FONT}`; g.fillText('Szene „Abend“ aktiv', cx + 60, cy + ch - 80);
      rr(g, cx + 60, cy + ch - 300, cw - 120, 20, 10); g.fillStyle = 'rgba(255,255,255,.35)'; g.fill();
      rr(g, cx + 60, cy + ch - 300, (cw - 120) * .6, 20, 10); g.fillStyle = '#fff'; g.fill();
      // Kleine Glas-Kacheln
      const tiles = [['Raumklima', '21,5 °C', 'Ziel 22 °C'], ['Beschattung', '40 %', 'Wohnzimmer'], ['Sicherheit', 'Alles zu', '4 Fenster, 2 Türen'], ['Küche', 'Aus', 'Licht']];
      const tx0 = cx + cw + 40, tw = (W - 110 - tx0 - 40) / 2, th = (ch - 40) / 2;
      tiles.forEach((t, k) => {
        const tx = tx0 + (k % 2) * (tw + 40), ty = cy + Math.floor(k / 2) * (th + 40);
        glass(tx, ty, tw, th, 48);
        g.fillStyle = 'rgba(255,255,255,.62)'; g.font = `500 36px ${FONT}`; g.fillText(t[0], tx + 50, ty + 90);
        g.fillStyle = '#fff'; g.font = `600 76px ${FONT}`; g.fillText(t[1], tx + 48, ty + th - 100);
        g.fillStyle = 'rgba(255,255,255,.5)'; g.font = `400 32px ${FONT}`; g.fillText(t[2], tx + 50, ty + th - 48);
      });
      g.fillStyle = 'rgba(255,255,255,.28)'; g.font = `400 24px ${FONT}`; g.textAlign = 'right'; g.fillText('Konzept-Oberfläche', W - 110, H - 36);
    });
  }
  let SCREEN = null;
  const screenTex = () => (SCREEN ||= screenTexture());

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

  /* ---------- Modelle (Einheit ≈ 10 cm) ---------- */
  function displayModel(o) {
    const g = new THREE.Group();
    const W = 3.2, H = 2.1, D = .16;
    const body = new THREE.Mesh(new RoundedBoxGeometry(W, H, D, 10, .075), housing(o.body)); g.add(body);
    const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x050506, roughness: .08, clearcoat: 1, clearcoatRoughness: .03 });
    const bezel = new THREE.Mesh(new RoundedBoxGeometry(W - .09, H - .09, .02, 8, .009), glassMat);
    bezel.position.z = D / 2 + .002; g.add(bezel);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(W - .27, (W - .27) * 1344 / 2048), new THREE.MeshPhysicalMaterial({
      color: 0x161616, map: screenTex(), emissiveMap: screenTex(), emissive: 0xffffff, emissiveIntensity: 1.05, roughness: .3, metalness: 0, clearcoat: .3, clearcoatRoughness: .06, envMapIntensity: .25,
    }));
    screen.position.z = D / 2 + .014; g.add(screen);
    const camDot = new THREE.Mesh(new THREE.CircleGeometry(.022, 24), new THREE.MeshPhysicalMaterial({ color: 0x15181c, roughness: .1, clearcoat: 1 }));
    camDot.position.set(0, H / 2 - .07, D / 2 + .013); g.add(camDot);
    return { group: g, w: W, h: H, d: D };
  }

  /* Strick-Stoff für den Standfuß */
  function knitTex(c) {
    return canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = c; g.fillRect(0, 0, w, h);
      const light = isLight(c);
      for (let y = 0; y < h; y += 8) for (let x = (y / 8) % 2 ? 4 : 0; x < w; x += 8) {
        g.fillStyle = light ? 'rgba(0,0,0,.10)' : 'rgba(255,255,255,.07)'; g.beginPath(); g.ellipse(x + 3, y + 4, 2.6, 3.4, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = light ? 'rgba(255,255,255,.35)' : 'rgba(255,255,255,.05)'; g.beginPath(); g.ellipse(x + 2.4, y + 3, 1.2, 1.6, 0, 0, Math.PI * 2); g.fill();
      }
    });
  }

  function standModel(o, withDisplay) {
    const g = new THREE.Group();
    const fab = knitTex(o.body); fab.wrapS = fab.wrapT = THREE.RepeatWrapping; fab.repeat.set(26, 3);
    const fabric = new THREE.MeshStandardMaterial({ color: col(o.body).multiplyScalar(isLight(o.body) ? .93 : 1.1), map: fab, bumpMap: fab, bumpScale: 3, roughness: .95 });
    const pts = []; const Hh = .5, R = .74;
    for (let k = 0; k <= 12; k++) { const a = k / 12 * Math.PI / 2; pts.push(new THREE.Vector2(R - .06 + Math.sin(a) * .06, .06 - Math.cos(a) * .06 + .0)); }
    pts.push(new THREE.Vector2(R, Hh - .08));
    for (let k = 0; k <= 12; k++) { const a = k / 12 * Math.PI / 2; pts.push(new THREE.Vector2(R - .08 + Math.cos(a) * .08, Hh - .08 + Math.sin(a) * .08)); }
    pts.unshift(new THREE.Vector2(0, 0)); pts.push(new THREE.Vector2(0, Hh));
    const ped = new THREE.Mesh(new THREE.LatheGeometry(pts, 96), fabric); ped.scale.set(1.3, 1, .9); g.add(ped);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(R * .98, R * .98, .03, 96), housing(o.body)); top.scale.set(1.3, 1, .9); top.position.y = Hh + .005; g.add(top);
    const neck = new THREE.Mesh(new RoundedBoxGeometry(.9, .5, .12, 6, .05), housing(o.body)); neck.position.set(0, Hh + .2, -.05); neck.rotation.x = -.12; g.add(neck);
    if (withDisplay) {
      const d = displayModel(o).group; d.position.set(0, Hh + 1.12, .02); d.rotation.x = -.1; g.add(d);
    }
    g.add(blob(withDisplay ? 4.4 : 3.2, 2.4, .75));
    return g;
  }

  function wallmountModel(o) {
    const g = new THREE.Group();
    const plate = new THREE.Mesh(new RoundedBoxGeometry(2.0, 1.2, .08, 6, .04), housing(o.body)); g.add(plate);
    const railMat = metal(isLight(o.body) ? '#bdbdc2' : '#3a3a3e', .35);
    [-.32, .32].forEach(y => { const r = new THREE.Mesh(new RoundedBoxGeometry(1.6, .1, .1, 4, .04), railMat); r.position.set(0, y, .08); g.add(r); });
    [-.75, .75].forEach(x => [-.42, .42].forEach(y => { const s = new THREE.Mesh(new THREE.CylinderGeometry(.045, .045, .03, 20), matte('#555', .5)); s.rotation.x = Math.PI / 2; s.position.set(x, y, .045); g.add(s); }));
    g.rotation.y = -.35; g.position.y = 1.2;
    const out = new THREE.Group(); out.add(g); out.add(blob(2.8, 1.6, .55));
    return out;
  }

  /* Produktansichten */
  const MODELS = {
    display(o) {
      if (o.mount === 'stand') return standModel(o, true);
      const out = new THREE.Group();
      const d = displayModel(o).group;
      if (o.mount === 'wall') {
        const wm = new THREE.Mesh(new RoundedBoxGeometry(1.6, .9, .06, 4, .03), housing(o.body)); wm.position.z = -.12; d.add(wm);
      }
      d.position.y = 1.25; d.rotation.y = -.18; out.add(d); out.add(blob(3.8, 1.4, .5));
      return out;
    },
    stand: o => standModel(o, false),
    wallmount: o => wallmountModel(o),
    bundle(o) {
      const out = new THREE.Group();
      const s = standModel(o, true); s.position.set(-.3, 0, 0); out.add(s);
      const w = wallmountModel(o); w.scale.setScalar(.7); w.position.set(2.2, 0, -.6); out.add(w);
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
    const d = displayModel(o).group; d.position.set(0, 4.15, -1.1); g.add(d);
    return { group: g, cam: { pos: [2.2, 3.5, 8.6], target: [0, 3.1, -1] }, sun: [-7, 9, 6] };
  }
  function roomKitchen(o) {
    const g = new THREE.Group();
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(30, 14), matte('#f1eee9', .95)); wall.position.set(0, 7, -1.6); g.add(wall);
    // Fliesenspiegel
    const tiles = canvasTex(1024, 512, (c, w, h) => { c.fillStyle = '#f7f5f2'; c.fillRect(0, 0, w, h); c.strokeStyle = 'rgba(0,0,0,.07)'; c.lineWidth = 3; for (let x = 0; x < w; x += 64) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); } for (let y = 0; y < h; y += 32) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); } });
    const back = new THREE.Mesh(new THREE.PlaneGeometry(16, 3.2), new THREE.MeshStandardMaterial({ map: tiles, roughness: .3 })); back.position.set(0, 4.3, -1.58); g.add(back);
    const counter = new THREE.Mesh(new RoundedBoxGeometry(16, .22, 3.2, 3, .04), new THREE.MeshPhysicalMaterial({ color: col('#e8e6e1'), roughness: .25, clearcoat: .6 })); counter.position.set(0, 2.6, 0); g.add(counter);
    const fronts = new THREE.Mesh(new THREE.BoxGeometry(16, 2.5, 3), matte('#55604f', .6)); fronts.position.set(0, 1.25, .05); g.add(fronts);
    for (let i = -3; i <= 3; i++) { const h = new THREE.Mesh(new THREE.BoxGeometry(.9, .04, .04), metal('#c8c8c8', .3)); h.position.set(i * 2.2, 2.2, 1.57); g.add(h); }
    const floorTex = woodTex(); floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping; floorTex.repeat.set(3, 3);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 20), new THREE.MeshStandardMaterial({ map: floorTex, roughness: .55 })); floor.rotation.x = -Math.PI / 2; floor.position.z = 6; g.add(floor);
    const s = standModel(o, true); s.position.set(-.6, 2.71, -.3); s.rotation.y = .25; s.children.filter(c => c.userData.noFit).forEach(c => s.remove(c)); g.add(s);
    const bowl = new THREE.Mesh(new THREE.SphereGeometry(.7, 40, 20, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: col('#efe8de'), roughness: .5, side: THREE.DoubleSide })); bowl.position.set(2.6, 3.4, 0); g.add(bowl);
    ['#e3a84a', '#d9822b', '#9bb35a'].forEach((c, i) => { const f = new THREE.Mesh(new THREE.SphereGeometry(.26, 24, 16), new THREE.MeshStandardMaterial({ color: col(c), roughness: .5 })); f.position.set(2.45 + i * .2, 3.05 + (i % 2) * .12, (i - 1) * .2); g.add(f); });
    const p = plant(); p.position.set(-4.2, 2.71, -.5); p.scale.setScalar(.9); g.add(p);
    return { group: g, cam: { pos: [2.4, 4.9, 7.6], target: [-.4, 3.75, -.4] }, sun: [-6, 10, 7] };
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
    const spot = new THREE.SpotLight(0xfff6ea, cfg.spot ?? 9, 0, .5, .55, 0);
    spot.position.set(...(cfg.from || [-10, 9, 7])); spot.target.position.set(...(cfg.to || [1.5, 2.5, -3]));
    spot.map = goboTex(); spot.castShadow = true; spot.shadow.mapSize.set(2048, 2048); spot.shadow.bias = -.0003; spot.shadow.normalBias = .02; spot.shadow.radius = 6;
    Object.assign(spot.shadow.camera, { near: 4, far: 40 });
    scene.add(spot, spot.target);
    const fill = new THREE.DirectionalLight(0xffffff, cfg.fill ?? .55); fill.position.set(-1, 11, 7); scene.add(fill);
    scene.add(new THREE.HemisphereLight(0xffffff, 0xd8d4ce, cfg.hemi ?? .55));
    scene.environmentIntensity = cfg.env ?? .45;
  }
  function studioStand(o) {
    const g = new THREE.Group();
    g.add(cyclorama());
    const s = standModel(o, true); s.rotation.y = -.12; g.add(s);
    return { group: g, cam: { pos: [0, 2.1, 16], target: [0, 1.4, 0] }, fov: 15, studio: { from: [-11, 10, 8], to: [2, 3, -3] } };
  }
  function studioWall(o) {
    const g = new THREE.Group();
    const wall = cyclorama('#ebe9e5'); g.add(wall);
    const d = displayModel(o).group; d.position.set(.4, 3.9, -2.9); g.add(d);
    const shelf = new THREE.Mesh(new RoundedBoxGeometry(5.6, .16, 1.0, 4, .04), new THREE.MeshStandardMaterial({ map: woodTex('#b98d62'), roughness: .5 })); shelf.position.set(-.2, 1.7, -2.45); g.add(shelf);
    const vase = new THREE.Mesh(new THREE.LatheGeometry([[.001, 0], [.22, 0], [.28, .26], [.2, .66], [.1, .84], [.12, .92], [.001, .92]].map(p => new THREE.Vector2(p[0], p[1])), 48), new THREE.MeshPhysicalMaterial({ color: col('#1f1f22'), roughness: .3, clearcoat: .6 }));
    vase.position.set(-2.1, 1.78, -2.45); g.add(vase);
    const p = plant(); p.position.set(5.2, 0, -1.6); p.scale.setScalar(1.7); g.add(p);
    return { group: g, cam: { pos: [1, 3.7, 10.5], target: [.3, 3.3, -2.5] }, fov: 26, studio: { from: [-12, 11, 6], to: [1, 3.5, -3], spot: 8 } };
  }
  const ROOMS = { wall: roomWall, kitchen: roomKitchen, studio: studioStand, studiowall: studioWall };

  /* ---------- Bühne ---------- */
  function newRenderer(canvas, w, h, preserve) {
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: !!preserve });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); r.setSize(w, h, false);
    r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    return r;
  }
  function makeScene(renderer, sun = [4, 9, 5], room = false, studio = null) {
    const scene = new THREE.Scene();
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture;
    if (studio) { studioLights(scene, studio); return scene; }
    scene.environmentIntensity = room ? .7 : .85;
    const key = new THREE.DirectionalLight(room ? 0xfff1e0 : 0xffffff, room ? 1.8 : 1.5); key.position.set(...sun); key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -.0004; key.shadow.normalBias = .02;
    Object.assign(key.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 40 });
    scene.add(key);
    if (!room) {
      const rim = new THREE.DirectionalLight(0xdfe8ff, .7); rim.position.set(-6, 4, -5); scene.add(rim);
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: .1 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
    } else {
      const fill = new THREE.HemisphereLight(0xfff8ef, 0xcab89f, .5); scene.add(fill);
    }
    return scene;
  }
  const shadowsOn = g => g.traverse(o => { if (o.isMesh && o.userData.backdrop) o.receiveShadow = true; else if (o.isMesh && !o.userData.noFit && !o.material.transparent) { o.castShadow = true; o.receiveShadow = true; } });
  function dispose(g) { g.traverse(o => { if (o.isMesh) { o.geometry.dispose(); [].concat(o.material).forEach(m => { if (m.map && m.map !== SCREEN && m.map !== BLOB && m.map !== GOBO) m.map.dispose(); m.dispose(); }); } }); }

  const DIRS = [[.55, .3, .85], [-.85, .25, .5], [.05, .12, 1], [.9, .2, -.2]];
  function fit(cam, group, dirIdx = 0, fill = .8) {
    const box = new THREE.Box3(); group.updateMatrixWorld(true);
    group.traverse(o => { if (o.isMesh && !o.userData.noFit) box.expandByObject(o); });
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
    scene.remove(group); dispose(group); scene.environment.dispose();
    cache.set(key, url);
    return url;
  }
  const cached = (kind, look, w = 1200, h = 900, view = 0) => cache.get(JSON.stringify([kind, look, w, h, view]));

  /* ---------- Live-Ansicht (drehbar) ---------- */
  function viewer(container, { interactive = true, autoSpin = true } = {}) {
    const canvas = document.createElement('canvas'); canvas.className = 'v3d';
    canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', 'Drehbare 3D-Ansicht (Konzept-Visualisierung)');
    container.appendChild(canvas);
    const size = () => [container.clientWidth || 800, container.clientHeight || 600];
    let [w, h] = size();
    const r = newRenderer(canvas, w, h);
    let scene = null, current = null, kindNow = null, fitInfo = null, camGoal = null, targetGoal = null, running = false, raf = 0, room = null;
    const cam = new THREE.PerspectiveCamera(28, w / h, .1, 200);
    let controls = null;
    if (interactive) {
      controls = new OrbitControls(cam, canvas);
      Object.assign(controls, { enableDamping: true, dampingFactor: .08, enablePan: false, enableZoom: false, autoRotate: autoSpin, autoRotateSpeed: .9, maxPolarAngle: Math.PI / 2 - .04 });
      controls.addEventListener('start', () => { controls.autoRotate = false; camGoal = null; });
    }
    function set(kind, look) {
      const isRoom = kind.startsWith('room:');
      if (!scene || (isRoom !== !!room) || (isRoom && kind !== kindNow)) { const rr0 = isRoom ? ROOMS[kind.slice(5)](look) : null; scene = makeScene(r, rr0?.sun, isRoom, rr0?.studio); }
      if (current) { scene.remove(current); dispose(current); }
      room = isRoom ? ROOMS[kind.slice(5)](look) : null;
      current = room ? room.group : (MODELS[kind] || MODELS.display)(look);
      shadowsOn(current); scene.add(current);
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
      if (room && !controls) { const t = performance.now() / 9000; cam.position.x = room.cam.pos[0] + Math.sin(t) * .8; cam.lookAt(fitInfo.target); }
      if (controls) controls.update();
      if (scene) r.render(scene, cam);
    }
    return { set, view, start() { if (!running) { running = true; loop(); } }, stop() { running = false; cancelAnimationFrame(raf); } };
  }

  function supported() { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; } }
  return { render, cached, viewer, supported };
})();
