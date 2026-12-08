'use strict';

/* ============================================================
   3D layer (three.js): piece models, dice, previews, game board
   Reads TILES / GROUPS / tilePos / tileSide / SPEED from script.js at run time.
   ============================================================ */

const INK = 0x17130f;
const stdMat = (color, o) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.5, metalness: 0.05 }, o));
function part(geo, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}
function extrude(points, depth) {
  const shape = points instanceof THREE.Shape ? points : new THREE.Shape(points.map(p => new THREE.Vector2(p[0], p[1])));
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: depth * 0.18, bevelSize: depth * 0.18, bevelSegments: 2 });
  g.center();
  return g;
}
const lathe = pts => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), 28);

/* ---------------- piece models ---------------- */

const PAWNS = [
  { id: 'crown', name: 'The Crown' }, { id: 'rocket', name: 'The Rocket' }, { id: 'cat', name: 'The Alley Cat' },
  { id: 'gem', name: 'The Gem' }, { id: 'bolt', name: 'The Bolt' }, { id: 'tower', name: 'The Tower' },
  { id: 'balloon', name: 'The Balloon' }, { id: 'star', name: 'The Star' }, { id: 'ghost', name: 'The Ghost' },
  { id: 'heart', name: 'The Heart' }
];

const PAWN_BUILDERS = {
  crown(g, m, dark, white) {
    g.add(part(new THREE.CylinderGeometry(0.38, 0.3, 0.36, 28), m, 0, 0.46));
    g.add(part(new THREE.TorusGeometry(0.33, 0.05, 10, 28).rotateX(Math.PI / 2), dark, 0, 0.34));
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * Math.PI * 2, x = Math.sin(a) * 0.3, z = Math.cos(a) * 0.3;
      g.add(part(new THREE.ConeGeometry(0.11, 0.4, 14), m, x, 0.82, z));
      g.add(part(new THREE.SphereGeometry(0.075, 14, 10), white, x, 1.05, z));
    }
    g.add(part(new THREE.SphereGeometry(0.24, 20, 14), dark, 0, 0.66));
  },
  rocket(g, m, dark, white) {
    g.add(part(new THREE.CylinderGeometry(0.14, 0.22, 0.16, 20), dark, 0, 0.36));
    g.add(part(lathe([[0, 0], [0.2, 0], [0.29, 0.3], [0.29, 0.7], [0.19, 1.0], [0, 1.22]]), m, 0, 0.42));
    for (let i = 0; i < 3; i++) {
      const fin = part(new THREE.BoxGeometry(0.05, 0.36, 0.26), dark, 0, 0.56, 0);
      fin.position.x = Math.sin(i * 2.094) * 0.33; fin.position.z = Math.cos(i * 2.094) * 0.33;
      fin.rotation.y = i * 2.094 + Math.PI / 2 - Math.PI / 2;
      fin.lookAt(0, 0.56, 0);
      g.add(fin);
    }
    g.add(part(new THREE.SphereGeometry(0.1, 16, 12), white, 0, 1.12, 0.24));
  },
  cat(g, m, dark, white) {
    const body = part(new THREE.SphereGeometry(0.33, 24, 16), m, 0, 0.58); body.scale.y = 1.1; g.add(body);
    g.add(part(new THREE.SphereGeometry(0.3, 24, 16), m, 0, 1.08));
    [-1, 1].forEach(s => {
      g.add(part(new THREE.ConeGeometry(0.12, 0.26, 4), m, s * 0.17, 1.4, 0));
      g.add(part(new THREE.SphereGeometry(0.05, 12, 8), dark, s * 0.11, 1.13, 0.27));
    });
    g.add(part(new THREE.SphereGeometry(0.04, 10, 8), white, 0, 1.04, 0.3));
    const tail = part(new THREE.TorusGeometry(0.2, 0.05, 8, 16, Math.PI), m, 0, 0.5, -0.32); tail.rotation.y = Math.PI / 2; g.add(tail);
  },
  gem(g, m, dark) {
    g.add(part(new THREE.CylinderGeometry(0.07, 0.12, 0.3, 12), dark, 0, 0.4));
    const gem = part(new THREE.OctahedronGeometry(0.44), stdMat(m.color, { flatShading: true, roughness: 0.15, metalness: 0.3 }), 0, 1.0);
    gem.scale.y = 1.25; g.add(gem);
  },
  bolt(g, m) {
    const pts = [[13, 2], [4, 14], [10, 14], [9, 22], [18, 10], [12, 10]].map(p => [(p[0] - 11) / 20 * 1.15, (22 - p[1]) / 20 * 1.2]);
    g.add(part(extrude(pts, 0.2), m, 0, 0.92));
  },
  tower(g, m, dark, white) {
    g.add(part(new THREE.BoxGeometry(0.52, 0.5, 0.52), m, 0, 0.51));
    g.add(part(new THREE.BoxGeometry(0.4, 0.4, 0.4), white, 0, 0.96));
    g.add(part(new THREE.BoxGeometry(0.3, 0.32, 0.3), m, 0, 1.32));
    const roof = part(new THREE.ConeGeometry(0.26, 0.32, 4), dark, 0, 1.64); roof.rotation.y = Math.PI / 4; g.add(roof);
    for (let i = 0; i < 4; i++) {
      const w = part(new THREE.BoxGeometry(0.1, 0.14, 0.02), dark, 0, 0.56, 0);
      w.position.x = Math.sin(i * Math.PI / 2) * 0.265; w.position.z = Math.cos(i * Math.PI / 2) * 0.265; w.rotation.y = i * Math.PI / 2; g.add(w);
    }
  },
  balloon(g, m, dark, white) {
    g.add(part(new THREE.BoxGeometry(0.2, 0.16, 0.2), dark, 0, 0.36));
    const knot = part(new THREE.ConeGeometry(0.16, 0.22, 14), white, 0, 0.62); knot.rotation.x = Math.PI; g.add(knot);
    const b = part(new THREE.SphereGeometry(0.42, 26, 18), m, 0, 1.15); b.scale.y = 1.15; g.add(b);
    g.add(part(new THREE.TorusGeometry(0.42, 0.03, 8, 28).rotateX(Math.PI / 2), white, 0, 1.15));
  },
  star(g, m, dark) {
    g.add(part(new THREE.CylinderGeometry(0.07, 0.12, 0.26, 12), dark, 0, 0.38));
    const pts = [];
    for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.22 : 0.52, a = i / 10 * Math.PI * 2; pts.push([Math.sin(a) * r, Math.cos(a) * r]); }
    g.add(part(extrude(pts, 0.2), m, 0, 0.98));
  },
  ghost(g, m, dark, white) {
    g.add(part(lathe([[0.3, 0], [0.37, 0.08], [0.37, 0.55], [0.31, 0.8], [0.18, 0.95], [0, 1.0]]), m, 0, 0.28));
    [-1, 1].forEach(s => {
      g.add(part(new THREE.SphereGeometry(0.09, 14, 10), white, s * 0.13, 0.98, 0.29));
      g.add(part(new THREE.SphereGeometry(0.045, 10, 8), dark, s * 0.13, 0.98, 0.37));
    });
  },
  heart(g, m, dark) {
    g.add(part(new THREE.CylinderGeometry(0.07, 0.12, 0.22, 12), dark, 0, 0.36));
    const s = new THREE.Shape();
    s.moveTo(5, 5); s.bezierCurveTo(5, 5, 4, 0, 0, 0); s.bezierCurveTo(-6, 0, -6, 7, -6, 7);
    s.bezierCurveTo(-6, 11, -3, 15.4, 5, 19); s.bezierCurveTo(12, 15.4, 16, 11, 16, 7);
    s.bezierCurveTo(16, 7, 16, 0, 10, 0); s.bezierCurveTo(7, 0, 5, 5, 5, 5);
    const geo = extrude(s, 5); geo.rotateZ(Math.PI); geo.scale(0.042, 0.042, 0.042);
    g.add(part(geo, m, 0, 0.92));
  }
};

function makePawn(id, color) {
  const g = new THREE.Group(), m = stdMat(color), dark = stdMat(INK), white = stdMat(0xfffaf0);
  g.add(part(new THREE.CylinderGeometry(0.5, 0.56, 0.16, 32), dark, 0, 0.08));
  g.add(part(new THREE.CylinderGeometry(0.42, 0.48, 0.1, 32), m, 0, 0.21));
  (PAWN_BUILDERS[id] || PAWN_BUILDERS.crown)(g, m, dark, white);
  return g;
}

/* ---------------- dice ---------------- */

const SKINS = [
  { id: 'ivory', name: 'Ivory', bg: ['#fffdf5', '#f1e8d2'], pip: '#17130f', edge: '#17130f' },
  { id: 'ink', name: 'Ink', bg: ['#2b2620', '#131110'], pip: '#fffdf5', edge: '#000' },
  { id: 'neon', name: 'Neon', bg: ['#1a1530', '#0d0a18'], pip: '#c6f432', edge: '#c6f432', glow: 0.9 },
  { id: 'bubblegum', name: 'Bubblegum', bg: ['#ffa6d3', '#ff7dbd'], pip: '#ffffff', edge: '#8a1f55' },
  { id: 'gold', name: 'Gold bar', bg: ['#ffe58a', '#e0a21b'], pip: '#4a3200', edge: '#4a3200', metal: 0.6 },
  { id: 'glass', name: 'Sea glass', bg: ['#b5f1ee', '#6fd3d0'], pip: '#0b4a5c', edge: '#0b4a5c', alpha: 0.82 },
  { id: 'lava', name: 'Lava', bg: ['#ff8a3d', '#c81d25'], pip: '#fff3b0', edge: '#5a0b0b', glow: 0.45 },
  { id: 'midnight', name: 'Midnight', bg: ['#27306b', '#0d1233'], pip: '#ffc857', edge: '#ffc857', metal: 0.3 }
];
const PIP_CELLS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const DIE_FACES = [2, 5, 1, 6, 3, 4];           // BoxGeometry order: +x -x +y -y +z -z
const dieMatCache = {};
function dieMaterials(skinId, pips) {
  const key = skinId + pips;
  if (dieMatCache[key]) return dieMatCache[key];
  const s = SKINS.find(k => k.id === skinId) || SKINS[0];
  return dieMatCache[key] = DIE_FACES.map(n => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d');
    const grad = x.createLinearGradient(0, 0, 128, 128); grad.addColorStop(0, s.bg[0]); grad.addColorStop(1, s.bg[1]);
    x.fillStyle = grad; x.fillRect(0, 0, 128, 128);
    x.strokeStyle = s.edge; x.lineWidth = 10; x.strokeRect(5, 5, 118, 118);
    x.fillStyle = s.pip;
    if (pips === 'nums') { x.font = '700 84px "JetBrains Mono", ui-monospace, monospace'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(n, 64, 70); }
    else PIP_CELLS[n].forEach(i => { x.beginPath(); x.arc(32 + (i % 3) * 32, 32 + Math.floor(i / 3) * 32, 12, 0, 7); x.fill(); });
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshStandardMaterial({ map: tex, roughness: s.metal ? 0.25 : 0.4, metalness: s.metal || 0, transparent: !!s.alpha, opacity: s.alpha || 1, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: s.glow || 0.12 });
  });
}
const FACE_ROT = { 1: [0, 0], 6: [Math.PI, 0], 2: [0, Math.PI / 2], 5: [0, -Math.PI / 2], 3: [-Math.PI / 2, 0], 4: [Math.PI / 2, 0] };   // [rotX, rotZ] bringing the face up
function faceQuat(v) {
  const [rx, rz] = FACE_ROT[v];
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, rz));
  return new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.floor(Math.random() * 4) * Math.PI / 2).multiply(q);
}
function createDice(scene, positions, size, skin, pips) {
  const group = new THREE.Group(); scene.add(group);
  const geo = new THREE.BoxGeometry(size, size, size);
  const dice = positions.map((p, i) => {
    const m = new THREE.Mesh(geo, dieMaterials(skin, pips));
    m.position.set(p[0], p[1], p[2]); m.castShadow = true; group.add(m);
    const d = { m, home: p, q: faceQuat(i ? 3 : 5), t: 1, dur: 1, spin: 0, axis: new THREE.Vector3(1, 0, 0) };
    m.quaternion.copy(d.q);
    return d;
  });
  const tmp = new THREE.Quaternion();
  return {
    group,
    reskin(sk, pp) { dice.forEach(d => { d.m.material = dieMaterials(sk, pp); }); },
    roll(vals, dur) {
      dice.forEach((d, i) => {
        d.q = faceQuat(vals[i]); d.t = 0; d.dur = Math.max(0.01, dur);
        d.axis.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
        d.spin = 16 + Math.random() * 8;
      });
    },
    tick(dt) {
      dice.forEach(d => {
        if (d.t >= 1) return;
        d.t = Math.min(1, d.t + dt / d.dur);
        const k = 1 - d.t;
        d.m.quaternion.copy(d.q).multiply(tmp.setFromAxisAngle(d.axis, k * k * d.spin));
        d.m.position.y = d.home[1] + Math.abs(Math.sin(d.t * Math.PI * 3)) * k * size * 1.8;
      });
    }
  };
}

function addLights(scene, shadows) {
  scene.add(new THREE.HemisphereLight(0xffffff, 0xcfc4ae, 1.5));
  const sun = new THREE.DirectionalLight(0xffffff, 2.1);
  sun.position.set(6, 14, 8);
  if (shadows) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 40 });
    sun.shadow.bias = -0.0006;
  }
  scene.add(sun);
  return sun;
}

/* ---------------- small previews (setup screen, landing hero, thumbnails) ----------------
   One shared WebGL renderer draws each preview and the result is copied to a 2D canvas. */

const PV = { renderer: null, list: new Set(), size: 320, thumbs: {} };
function pvRenderer() {
  if (!PV.renderer) {
    PV.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    PV.renderer.setPixelRatio(1);
    PV.renderer.setSize(PV.size, PV.size, false);
  }
  return PV.renderer;
}
function pvScene(canvas, camPos, lookY) {
  const scene = new THREE.Scene();
  addLights(scene, false);
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
  camera.position.set(camPos[0], camPos[1], camPos[2]); camera.lookAt(0, lookY, 0);
  if (canvas) { canvas.width = canvas.height = PV.size; canvas._pv = { scene, camera }; PV.list.add(canvas); }
  return { scene, camera };
}
function setPawnPreview(canvas, id, color) {
  const pv = canvas._pv || (pvScene(canvas, [0, 1.9, 4.6], 0.85), canvas._pv);
  if (pv.key === id + color) return;
  if (pv.obj) pv.scene.remove(pv.obj);
  pv.obj = makePawn(id, color); pv.scene.add(pv.obj); pv.key = id + color;
}
function setDicePreview(canvas, skin, pips) {
  if (!canvas._pv) {
    pvScene(canvas, [0, 2.6, 4.4], 0.55);
    canvas._pv.dice = createDice(canvas._pv.scene, [[-0.75, 0.5, 0], [0.75, 0.5, 0]], 1, skin, pips);
  } else canvas._pv.dice.reskin(skin, pips);
  return canvas._pv.dice;
}
function tickPreviews(time, dt) {
  if (!PV.list.size) return;
  const r = pvRenderer();
  PV.list.forEach(c => {
    if (!c.isConnected) { PV.list.delete(c); return; }
    if (c.offsetParent === null) return;
    const pv = c._pv;
    if (pv.obj) pv.obj.rotation.y = time * 0.9;
    if (pv.dice) { pv.dice.tick(dt); pv.dice.group.rotation.y = Math.sin(time * 0.6) * 0.5; }
    r.render(pv.scene, pv.camera);
    const x = c.getContext('2d');
    x.clearRect(0, 0, PV.size, PV.size);
    x.drawImage(r.domElement, 0, 0);
  });
}
function pawnThumb(id, color) {
  const key = id + color;
  if (PV.thumbs[key]) return PV.thumbs[key];
  const { scene, camera } = pvScene(null, [0, 1.9, 4.6], 0.85);
  const obj = makePawn(id, color); obj.rotation.y = 0.5; scene.add(obj);
  const r = pvRenderer(); r.render(scene, camera);
  return PV.thumbs[key] = r.domElement.toDataURL('image/png');
}

/* ---------------- board texture ---------------- */

function boardTexture() {
  const S = 2048, T = S / 10, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d');
  const DISPLAY = "'Bricolage Grotesque','Space Grotesk',system-ui,sans-serif", MONO = "'JetBrains Mono',ui-monospace,monospace";
  x.fillStyle = '#17130f'; x.fillRect(0, 0, S, S);
  x.fillStyle = '#f3ecdc'; x.fillRect(T + 4, T + 4, 8 * T - 8, 8 * T - 8);
  x.fillStyle = '#17130f1c';
  for (let a = T + 30; a < 9 * T; a += 36) for (let b = T + 30; b < 9 * T; b += 36) { x.beginPath(); x.arc(a, b, 3, 0, 7); x.fill(); }
  // logo
  x.save(); x.translate(S / 2, S / 2 - 190); x.rotate(-0.07); x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillStyle = '#17130f'; x.font = `800 190px ${DISPLAY}`; x.fillText('PROPERTY', 0, -110);
  x.fillRect(-386, 3, 800, 215); x.fillStyle = '#ff5a36'; x.fillRect(-405, -15, 800, 215);
  x.lineWidth = 12; x.strokeStyle = '#17130f'; x.strokeRect(-405, -15, 800, 215);
  x.fillStyle = '#17130f'; x.fillText('TYCOON', -5, 97); x.restore();

  const BG = { start: '#ffc928', audit: '#b9b2ff', garden: '#9be3a8', summons: '#ff5a36' };
  const wrap = (text, max) => {
    const out = []; let line = '';
    text.split(' ').forEach(w => { const t = line ? line + ' ' + w : w; if (line && x.measureText(t).width > max) { out.push(line); line = w; } else line = t; });
    out.push(line); return out;
  };
  TILES.forEach((t, i) => {
    const [r, cl] = tilePos(i), X = cl * T, Y = r * T, side = tileSide(i), B = T * 0.2;
    x.fillStyle = BG[t.type] || '#fffaf0'; x.fillRect(X + 4, Y + 4, T - 8, T - 8);
    let ax = X, ay = Y, aw = T, ah = T;
    if (t.group) {
      x.fillStyle = GROUPS[t.group].color;
      if (side === 'top') { x.fillRect(X + 4, Y + T - B, T - 8, B - 4); ah -= B; }
      else if (side === 'bottom') { x.fillRect(X + 4, Y + 4, T - 8, B - 4); ay += B; ah -= B; }
      else if (side === 'left') { x.fillRect(X + T - B, Y + 4, B - 4, T - 8); aw -= B; }
      else { x.fillRect(X + 4, Y + 4, B - 4, T - 8); ax += B; aw -= B; }
    }
    const cx = ax + aw / 2;
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = `700 25px ${DISPLAY}`;
    const lines = wrap(t.name.toUpperCase(), aw - 22);
    const sub = t.price ? '$' + t.price : t.amount ? 'PAY $' + t.amount : t.type === 'start' ? '+$' + SALARY : '';
    const glyph = { start: 'GO', card: t.deck === 'fortune' ? '?' : '!', transit: 'M', utility: t.name === 'Aqualine' ? 'H2O' : 'PWR', tax: '%', audit: 'AUDIT', garden: 'REST', summons: 'SUMMONED' }[t.type];
    let y = ay + ah / 2 - ((glyph ? 66 : 0) + lines.length * 28 + (sub ? 32 : 0)) / 2;
    if (glyph) {
      const gy = y + 30;
      if (t.type === 'card' || t.type === 'transit') {
        x.beginPath(); x.arc(cx, gy, 28, 0, 7);
        x.fillStyle = t.type === 'transit' ? '#17130f' : t.deck === 'fortune' ? '#ff8fc7' : '#ffc928'; x.fill();
        x.lineWidth = 5; x.strokeStyle = '#17130f'; x.stroke();
        x.fillStyle = t.type === 'transit' ? '#fffaf0' : '#17130f'; x.font = `800 36px ${DISPLAY}`; x.fillText(glyph, cx, gy + 2);
      } else if (t.type === 'tax') {
        x.fillStyle = '#ff5a36'; x.font = `800 62px ${DISPLAY}`; x.fillText(glyph, cx, gy + 2);
      } else {
        x.font = `800 26px ${DISPLAY}`;
        const w = x.measureText(glyph).width + 26;
        x.fillStyle = t.type === 'utility' ? '#c6f432' : '#17130f'; x.fillRect(cx - w / 2, gy - 22, w, 44);
        x.lineWidth = 5; x.strokeStyle = '#17130f'; x.strokeRect(cx - w / 2, gy - 22, w, 44);
        x.fillStyle = t.type === 'utility' ? '#17130f' : '#fffaf0'; x.fillText(glyph, cx, gy + 2);
      }
      y += 66;
    }
    x.fillStyle = '#17130f'; x.font = `700 25px ${DISPLAY}`;
    lines.forEach(l => { x.fillText(l, cx, y + 14); y += 28; });
    if (sub) { x.font = `700 23px ${MONO}`; x.fillStyle = side === 'corner' ? '#17130f' : '#6b6257'; x.fillText(sub, cx, y + 18); }
  });
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return tex;
}

/* ---------------- the game board ---------------- */

const TOP = 0.151;                               // y of the board surface
const tileXZ = i => { const [r, c] = tilePos(i); return [c - 4.5, r - 4.5]; };
const OUTWARD = { top: [0, -1], right: [1, 0], bottom: [0, 1], left: [-1, 0], corner: [0, 0] };

const Board3D = {
  ready: false, onTile: null, active: -1, az: 0, pol: 0.5, rad: 19,

  init(stage) {
    if (this.ready) return;
    this.ready = true; this.stage = stage;
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    stage.prepend(r.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
    addLights(this.scene, true);

    this.scene.add(part(new THREE.BoxGeometry(10.5, 0.3, 10.5), stdMat(INK)));
    this.top = new THREE.Mesh(new THREE.PlaneGeometry(10, 10).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ roughness: 0.8 }));
    this.top.position.y = TOP; this.top.receiveShadow = true; this.scene.add(this.top);
    // a second slab underneath gives the board a coloured "shadow" edge
    this.scene.add(part(new THREE.BoxGeometry(10.9, 0.2, 10.9), stdMat(0xffb84d, { metalness: 0.35, roughness: 0.3 }), 0, -0.25, 0));

    this.sel = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 0.98).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x2f5bff, transparent: true, opacity: 0.3 }));
    this.sel.position.y = TOP + 0.004; this.scene.add(this.sel);
    this.fx = new THREE.Group(); this.scene.add(this.fx);
    this.pawnGroup = new THREE.Group(); this.scene.add(this.pawnGroup);

    // orbit + click
    const el = r.domElement; let down = null, moved = 0;
    el.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; moved = 0; el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointermove', e => {
      if (!down) return;
      const dx = e.clientX - down[0], dy = e.clientY - down[1];
      moved += Math.abs(dx) + Math.abs(dy); down = [e.clientX, e.clientY];
      this.az -= dx * 0.006; this.pol = Math.min(1.25, Math.max(0.15, this.pol - dy * 0.005));
    });
    el.addEventListener('pointerup', e => {
      if (down && moved < 7) this.pick(e);
      down = null;
    });
    el.addEventListener('pointercancel', () => { down = null; });
    el.addEventListener('wheel', e => { e.preventDefault(); this.rad = Math.min(28, Math.max(8, this.rad + e.deltaY * 0.01)); }, { passive: false });
    new ResizeObserver(() => this.resize()).observe(stage);
    this.resize();
  },

  resize() {
    const w = this.stage.clientWidth, h = this.stage.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  },

  pick(e) {
    const b = this.renderer.domElement.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((e.clientX - b.left) / b.width * 2 - 1, -(e.clientY - b.top) / b.height * 2 + 1), this.camera);
    const p = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -TOP), new THREE.Vector3());
    if (!p) return;
    const col = Math.floor(p.x + 5), row = Math.floor(p.z + 5);
    const i = TILES.findIndex((_, k) => { const [r, c] = tilePos(k); return r === row && c === col; });
    if (i >= 0 && this.onTile) this.onTile(i);
  },

  build(players, skin, pips) {
    this.top.material.map = boardTexture(); this.top.material.needsUpdate = true;
    this.fx.clear(); this.pawnGroup.clear();
    this.tileKeys = TILES.map(() => ''); this.tileFx = TILES.map(() => null);
    this.pawns = players.map(p => {
      const o = makePawn(p.pawn, p.color); o.scale.setScalar(0.36);
      const [x, z] = tileXZ(0); o.position.set(x, TOP, z);
      o.userData = { from: o.position.clone(), to: o.position.clone(), t: 1 };
      this.pawnGroup.add(o); return o;
    });
    if (this.dice) this.scene.remove(this.dice.group);
    this.dice = createDice(this.scene, [[-0.7, TOP + 0.36, 2.1], [0.7, TOP + 0.36, 2.1]], 0.72, skin, pips);
    this.az = 0; this.pol = 0.5; this.rad = 19;
  },

  roll(vals, dur) { this.dice.roll(vals, dur); },

  sync(G) {
    if (!this.ready) return;
    // ownership markers, buildings, mortgage shading
    G.own.forEach((o, i) => {
      const key = o.owner === null ? '' : `${o.owner}|${o.level}|${o.mort}`;
      if (key === this.tileKeys[i]) return;
      this.tileKeys[i] = key;
      if (this.tileFx[i]) this.fx.remove(this.tileFx[i]);
      this.tileFx[i] = null;
      if (o.owner === null) return;
      const g = new THREE.Group(), [x, z] = tileXZ(i), d = OUTWARD[tileSide(i)], alongX = d[0] === 0;
      const color = G.players[o.owner].color, m = stdMat(o.mort ? 0x8d857a : color);
      const strip = part(new THREE.BoxGeometry(alongX ? 0.92 : 0.1, 0.05, alongX ? 0.1 : 0.92), m, x + d[0] * 0.43, TOP + 0.025, z + d[1] * 0.43);
      g.add(strip);
      const flag = part(new THREE.CylinderGeometry(0.02, 0.02, 0.42, 6), stdMat(INK), x + d[0] * 0.43 + (alongX ? 0.38 : 0), TOP + 0.21, z + d[1] * 0.43 + (alongX ? 0 : 0.38));
      g.add(flag, part(new THREE.BoxGeometry(alongX ? 0.2 : 0.02, 0.13, alongX ? 0.02 : 0.2), m, flag.position.x - (alongX ? 0.1 : 0), TOP + 0.36, flag.position.z - (alongX ? 0 : 0.1)));
      if (o.mort) {
        const shade = new THREE.Mesh(new THREE.PlaneGeometry(0.97, 0.97).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: INK, transparent: true, opacity: 0.45 }));
        shade.position.set(x, TOP + 0.003, z); g.add(shade);
      }
      const bx = x - d[0] * 0.39, bz = z - d[1] * 0.39, w = alongX ? 0.4 : 0.17, dp = alongX ? 0.17 : 0.4;
      if (o.level === 5) {
        g.add(part(new THREE.BoxGeometry(w, 1.0, dp), m, bx, TOP + 0.5, bz));
        for (let k = 0; k < 4; k++) g.add(part(new THREE.BoxGeometry(w + 0.02, 0.03, dp + 0.02), stdMat(0xfffaf0), bx, TOP + 0.2 + k * 0.2, bz));
        const roof = part(new THREE.ConeGeometry(0.16, 0.26, 4), stdMat(INK), bx, TOP + 1.13, bz); roof.rotation.y = Math.PI / 4; g.add(roof);
      } else for (let k = 0; k < o.level; k++) {
        g.add(part(new THREE.BoxGeometry(w, 0.13, dp), k % 2 ? stdMat(0xfffaf0) : m, bx, TOP + 0.075 + k * 0.15, bz));
      }
      this.fx.add(g); this.tileFx[i] = g;
    });
    // pawns
    const at = {};
    G.players.forEach(p => { if (!p.out) (at[p.pos] = at[p.pos] || []).push(p.id); });
    const OFF = { 1: [[0, 0]], 2: [[-1, 0], [1, 0]], 3: [[-1, -1], [1, -1], [0, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]] };
    G.players.forEach(p => {
      const o = this.pawns[p.id];
      o.visible = !p.out; if (p.out) return;
      const list = at[p.pos], off = OFF[list.length][list.indexOf(p.id)], [x, z] = tileXZ(p.pos);
      const tx = x + off[0] * 0.21, tz = z + off[1] * 0.21, u = o.userData;
      if (Math.abs(u.to.x - tx) > 1e-4 || Math.abs(u.to.z - tz) > 1e-4) { u.from.copy(o.position); u.from.y = TOP; u.to.set(tx, TOP, tz); u.t = 0; }
    });
    this.active = G.over ? -1 : G.turn;
    const [sx, sz] = tileXZ(G.sel); this.sel.position.x = sx; this.sel.position.z = sz;
  },

  tick(time, dt) {
    if (!this.ready || this.stage.offsetParent === null || !this.pawns) return;
    const fit = Math.max(1, 1.05 / this.camera.aspect), R = this.rad * fit, sp = Math.sin(this.pol);
    this.camera.position.set(R * sp * Math.sin(this.az), R * Math.cos(this.pol), R * sp * Math.cos(this.az));
    this.camera.lookAt(0, 0, 1.15);
    this.pawns.forEach((o, id) => {
      const u = o.userData;
      if (u.t < 1) {
        u.t = Math.min(1, u.t + dt / Math.max(0.005, 0.15 * SPEED));
        o.position.lerpVectors(u.from, u.to, u.t);
        o.position.y = TOP + Math.sin(u.t * Math.PI) * 0.4;
      } else {
        o.position.y = TOP + (id === this.active ? Math.abs(Math.sin(time * 4)) * 0.12 : 0);
        if (id === this.active) o.rotation.y = time * 1.2;
      }
    });
    this.dice.tick(dt);
    this.renderer.render(this.scene, this.camera);
  }
};

let lastFrame = 0;
function frame(ms) {
  const time = ms / 1000, dt = Math.min(0.1, time - lastFrame); lastFrame = time;
  tickPreviews(time, dt);
  Board3D.tick(time, dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
