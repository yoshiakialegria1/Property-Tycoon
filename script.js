'use strict';

/* ============================================================
   Property Tycoon — landing, piece setup and game engine.
   3D rendering lives in scene3d.js.
   ============================================================ */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => (n < 0 ? '-$' : '$') + Math.abs(Math.round(n));
const rnd = n => Math.floor(Math.random() * n);
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

const QS = new URLSearchParams(location.search);
const SPEED = QS.has('fast') ? 0.02 : 1;   // ?fast speeds animations up
const AUTO = QS.has('auto');               // ?auto lets bots play every seat
let GEN = 0;                               // bumped when a game is abandoned
const sleep = ms => { const g = GEN; return new Promise(r => setTimeout(() => { if (g === GEN) r(); }, ms * SPEED)); };

const COLORS = ['#ff5a36', '#2f5bff', '#19c2a8', '#ffc928', '#ff8fc7', '#8b5cf6', '#7bd424', '#ff9f1c'];
const DEFAULT_NAMES = ['Player One', 'Baroness Byte', 'Sir Loin', 'Madame Mortgage'];

/* ---------------- sound effects (synthesised, no audio files) ---------------- */

const Sfx = {
  ctx: null, noiseBuf: null,
  ac() { return P.sound && SPEED >= 1 ? this.audio() : null; },
  audio() {                                  // shared audio context (also used by the music)
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    if (!this.ctx) {
      this.ctx = new C();
      this.noiseBuf = this.ctx.createBuffer(1, this.ctx.sampleRate * 0.25, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  },
  env(t, dur, vol) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    g.connect(this.ctx.destination);
    return g;
  },
  noise(t, dur, freq, vol) {
    const src = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter();
    src.buffer = this.noiseBuf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 1.2;
    src.connect(f); f.connect(this.env(t, dur, vol));
    src.start(t, Math.random() * 0.1, dur + 0.02);
  },
  tone(t, f0, f1, dur, vol, type) {
    const o = this.ctx.createOscillator();
    o.type = type || 'triangle';
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    o.connect(this.env(t, dur, vol));
    o.start(t); o.stop(t + dur + 0.02);
  },
  // dice rattling across the table, then settling with a thud (matches the 1s roll animation)
  dice() {
    const c = this.ac(); if (!c) return;
    let at = c.currentTime;
    for (let i = 0; i < 8; i++) {
      this.noise(at, 0.05, 1800 + Math.random() * 2400, 0.32 * (1 - i / 12));
      this.tone(at, 300 + Math.random() * 140, 130, 0.05, 0.1);
      at += 0.05 + i * 0.012 + Math.random() * 0.03;
    }
    const end = c.currentTime + 0.95;
    this.tone(end, 190, 70, 0.14, 0.3, 'sine'); this.noise(end, 0.07, 900, 0.28);
  },
  // a piece hopping onto a tile; the pitch climbs a little with each step
  step(n) {
    const c = this.ac(); if (!c) return;
    const t = c.currentTime, f = 380 + (n % 12) * 22;
    this.tone(t, f, f * 1.5, 0.09, 0.16);
    this.noise(t + 0.07, 0.04, 700, 0.14);
  }
};

/* ---------------- background music (an original loop, synthesised) ---------------- */

const midi = n => 440 * 2 ** ((n - 69) / 12);
const Music = {
  playing: false, out: null, timer: null, next: 0, pos: 0,
  STEP: 60 / 86 / 4,                         // sixteenth notes at 86 bpm
  // one chord per bar: [bass note, chord notes]
  BARS: [[45, [57, 60, 64, 67]], [41, [53, 57, 60, 64]], [48, [55, 59, 60, 64]], [43, [55, 59, 62, 64]]],
  ARP: [0, 1, 2, 3, 2, 1, 2, 3],
  voice(t, freq, dur, vol, type, attack) {
    const c = Sfx.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.out);
    o.start(t); o.stop(t + dur + 0.05);
  },
  hat(t, vol) {
    const c = Sfx.ctx, src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    src.buffer = Sfx.noiseBuf; f.type = 'highpass'; f.frequency.value = 6500;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    src.connect(f); f.connect(g); g.connect(this.out);
    src.start(t, 0, 0.08);
  },
  schedule(t, pos) {
    const step = pos % 16, [bass, chord] = this.BARS[Math.floor(pos / 16) % 4], bar = this.STEP * 16;
    if (step === 0) chord.forEach(n => this.voice(t, midi(n), bar * 1.05, 0.045, 'sine', 0.5));          // soft pad
    if (step === 0 || step === 6 || step === 10) this.voice(t, midi(bass), 0.42, 0.2, 'sine', 0.02);       // bass
    if (step % 2 === 0) this.voice(t, midi(chord[this.ARP[step / 2]] + 12), 0.3, 0.055, 'triangle', 0.01); // plucked melody
    if (step === 0 || step === 8) {                                                                        // soft kick
      const c = Sfx.ctx, o = c.createOscillator(), g = c.createGain();
      o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.14);
      g.gain.setValueAtTime(0.22, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      o.connect(g); g.connect(this.out); o.start(t); o.stop(t + 0.2);
    }
    if (step === 4 || step === 12) this.hat(t, 0.05);
    if (step % 4 === 2) this.hat(t, 0.02);
  },
  start() {
    if (this.playing || !P.music || SPEED < 1 || document.hidden) return;
    const c = Sfx.audio(); if (!c) return;
    this.playing = true;
    this.out = c.createGain();
    this.out.gain.setValueAtTime(0.0001, c.currentTime);
    this.out.gain.linearRampToValueAtTime(0.55, c.currentTime + 1.5);      // fade in
    this.out.connect(c.destination);
    this.next = c.currentTime + 0.1; this.pos = 0;
    const pump = () => { while (this.next < c.currentTime + 0.35) { this.schedule(this.next, this.pos++); this.next += this.STEP; } };
    pump(); this.timer = setInterval(pump, 100);
  },
  stop() {
    if (!this.playing) return;
    this.playing = false; clearInterval(this.timer);
    const c = Sfx.ctx, out = this.out;
    out.gain.cancelScheduledValues(c.currentTime);
    out.gain.setValueAtTime(out.gain.value, c.currentTime);
    out.gain.linearRampToValueAtTime(0.0001, c.currentTime + 0.4);       // fade out
    setTimeout(() => out.disconnect(), 700);
  }
};
// browsers only allow audio after a click or key press, so the music starts on the first one
['pointerdown', 'keydown'].forEach(ev => document.addEventListener(ev, () => Music.start()));
document.addEventListener('visibilitychange', () => { document.hidden ? Music.stop() : Music.start(); });

/* ---------------- screens ---------------- */

function show(screen) {
  ['landing', 'setup', 'game'].forEach(id => $('#' + id).classList.toggle('hidden', id !== screen));
  $('#quitBtn').classList.toggle('hidden', screen !== 'game');
  window.scrollTo(0, 0);
}

/* ---------------- setup state (saved in the browser) ---------------- */

const DEFAULT_SETUP = {
  theme: 'night', sound: true, music: true, pips: 'dots', cash: 1500, count: 3,
  seats: DEFAULT_NAMES.map((name, i) => ({ name, bot: i > 0, pawn: PAWNS[i].id, color: COLORS[i], dice: SKINS[i].id }))
};
let P = loadSetup();
function loadSetup() {
  try {
    const s = JSON.parse(localStorage.getItem('pt-setup-v2') || 'null');
    if (s && Array.isArray(s.seats) && s.seats.length === 4) return Object.assign({}, DEFAULT_SETUP, s);
  } catch (e) { /* ignore broken storage */ }
  return JSON.parse(JSON.stringify(DEFAULT_SETUP));
}
function saveSetup() { try { localStorage.setItem('pt-setup-v2', JSON.stringify(P)); } catch (e) { /* private mode */ } }
const seats = () => P.seats.slice(0, P.count);

// every seat at the table needs its own piece and colour
function fixClashes() {
  const pawns = new Set(), colors = new Set();
  seats().forEach(s => {
    if (!PAWNS.some(p => p.id === s.pawn) || pawns.has(s.pawn)) s.pawn = PAWNS.find(p => !pawns.has(p.id)).id;
    if (!COLORS.includes(s.color) || colors.has(s.color)) s.color = COLORS.find(c => !colors.has(c));
    pawns.add(s.pawn); colors.add(s.color);
  });
  P.seats.forEach((s, i) => { if (!SKINS.some(k => k.id === s.dice)) s.dice = SKINS[i % SKINS.length].id; });   // dice may be shared
}

function renderSetup() {
  fixClashes();
  document.body.dataset.theme = P.theme;
  $('#themeBtn').textContent = P.theme === 'day' ? 'Night shift' : 'Day shift';
  $$('#countPick button').forEach(b => b.classList.toggle('on', +b.dataset.count === P.count));
  $$('#cashPick button').forEach(b => b.classList.toggle('on', +b.dataset.cash === P.cash));
  $$('#pipPick button').forEach(b => b.classList.toggle('on', b.dataset.pips === P.pips));

  const usedColors = seats().map(s => s.color);
  $('#seatGrid').innerHTML = seats().map((s, i) => `
    <article class="seat" style="--c:${s.color}">
      <header><span class="seat-no">P${i + 1}</span>
        ${i === 0 ? '<span class="seat-you">You</span>' : `<div class="seg seg-small">
          <button type="button" class="${s.bot ? 'on' : ''}" data-bot="1" data-seat="${i}">CPU</button>
          <button type="button" class="${s.bot ? '' : 'on'}" data-bot="0" data-seat="${i}">Human</button></div>`}
      </header>
      <div class="turntable">
        <button type="button" class="arrow" data-dir="-1" data-seat="${i}" aria-label="Previous piece">←</button>
        <canvas class="pv" data-pv="${i}"></canvas>
        <button type="button" class="arrow" data-dir="1" data-seat="${i}" aria-label="Next piece">→</button>
      </div>
      <p class="piece-name">${PAWNS.find(p => p.id === s.pawn).name}</p>
      <div class="turntable dice-pick">
        <button type="button" class="arrow" data-dice="-1" data-seat="${i}" aria-label="Previous dice">←</button>
        <canvas class="pv" data-dpv="${i}" title="Click to test roll"></canvas>
        <button type="button" class="arrow" data-dice="1" data-seat="${i}" aria-label="Next dice">→</button>
      </div>
      <p class="dice-name">${SKINS.find(k => k.id === s.dice).name} dice</p>
      <input type="text" maxlength="16" value="${esc(s.name)}" data-name="${i}" aria-label="Player ${i + 1} name" placeholder="Name">
      <div class="swatches">${COLORS.map(c => `<button type="button" class="swatch${c === s.color ? ' on' : ''}" style="background:${c}" data-color="${c}" data-seat="${i}"${c !== s.color && usedColors.includes(c) ? ' disabled' : ''} aria-label="Colour"></button>`).join('')}</div>
    </article>`).join('');
  $$('#seatGrid canvas[data-pv]').forEach(c => setPawnPreview(c, P.seats[+c.dataset.pv].pawn, P.seats[+c.dataset.pv].color));
  $$('#seatGrid canvas[data-dpv]').forEach(c => setDicePreview(c, P.seats[+c.dataset.dpv].dice, P.pips));
}

function initSetup() {
  $('#setup').addEventListener('click', e => {
    const dc = e.target.closest('canvas[data-dpv]');
    if (dc && dc._pv) { Sfx.dice(); return dc._pv.dice.roll([1 + rnd(6), 1 + rnd(6)], 1); }      // click the dice to test roll
    const b = e.target.closest('button'); if (!b) return;
    const d = b.dataset, s = d.seat !== undefined ? P.seats[+d.seat] : null;
    if (d.count) P.count = +d.count;
    else if (d.cash) P.cash = +d.cash;
    else if (d.pips) P.pips = d.pips;
    else if (d.bot !== undefined) s.bot = d.bot === '1';
    else if (d.color) s.color = d.color;
    else if (d.dir && s) {                       // cycle to the next piece nobody else holds
      const taken = new Set(seats().filter(o => o !== s).map(o => o.pawn));
      let k = PAWNS.findIndex(p => p.id === s.pawn);
      do { k = (k + +d.dir + PAWNS.length) % PAWNS.length; } while (taken.has(PAWNS[k].id));
      s.pawn = PAWNS[k].id;
    } else if (d.dice && s) {
      const k = SKINS.findIndex(x => x.id === s.dice);
      s.dice = SKINS[(k + +d.dice + SKINS.length) % SKINS.length].id;
    }
    else if (b.id === 'backBtn') return show('landing');
    else if (b.id === 'okBtn') return startGame();
    else return;
    saveSetup(); renderSetup();
  });
  $('#setup').addEventListener('input', e => {
    const i = e.target.dataset.name;
    if (i !== undefined) { P.seats[+i].name = e.target.value; saveSetup(); }
  });
}

function initLanding() {
  document.body.dataset.theme = P.theme;
  $('#themeBtn').textContent = P.theme === 'day' ? 'Night shift' : 'Day shift';
  $$('[data-start]').forEach(b => b.addEventListener('click', () => { show('setup'); renderSetup(); }));
  // the hero shows the pieces one after another
  let k = 0;
  const hero = $('#heroPiece');
  const next = () => { if (hero.offsetParent !== null || !hero._pv) setPawnPreview(hero, PAWNS[k % PAWNS.length].id, COLORS[k % COLORS.length]); k++; };
  next(); setInterval(next, 2200);
}

/* ---------------- board data ---------------- */

const GROUPS = {
  A: { name: 'Old Town', color: '#a9714b' },
  B: { name: 'Harbour', color: '#35c4d6' },
  C: { name: 'Garden Quarter', color: '#ff7fb5' },
  D: { name: 'Foundry', color: '#ff8a3d' },
  E: { name: 'Theatre Row', color: '#e5383b' },
  F: { name: 'Observatory', color: '#f7c62f' },
  G: { name: 'Crown Heights', color: '#2fa866' }
};
const prop = (name, group, price) => ({ type: 'prop', name, group, price });
const metro = name => ({ type: 'transit', name, price: 200 });
const TILES = [
  { type: 'start', name: 'Payday Plaza' },
  prop('Tinker Lane', 'A', 60), { type: 'card', deck: 'fortune', name: 'Fortune' }, prop('Cobbler Row', 'A', 70),
  metro('Metro North'), prop('Lantern Quay', 'B', 100), { type: 'tax', name: 'Skyline Levy', amount: 150 },
  prop('Heron Wharf', 'B', 110), prop('Saltmarket', 'B', 120),
  { type: 'audit', name: 'Audit Office' },
  prop('Juniper Court', 'C', 140), { type: 'utility', name: 'Volt Co.', price: 150 }, prop('Marigold Ave', 'C', 150),
  prop('Foxglove Sq', 'C', 160), metro('Metro East'), prop('Copper Arcade', 'D', 180),
  { type: 'card', deck: 'headline', name: 'Headline' }, prop('Bell Street', 'D', 200),
  { type: 'garden', name: 'Rooftop Garden' },
  prop('Kiln Yard', 'D', 210), prop('Opal Terrace', 'E', 220), { type: 'card', deck: 'fortune', name: 'Fortune' },
  prop('Velvet Row', 'E', 230), metro('Metro South'), prop('Garnet Hill', 'E', 250),
  { type: 'utility', name: 'Aqualine', price: 150 }, prop('Stargazer Way', 'F', 270),
  { type: 'summons', name: 'Summons' },
  prop('Meridian Walk', 'F', 280), prop('Sundial Park', 'F', 300), { type: 'card', deck: 'headline', name: 'Headline' },
  prop('Emerald Mews', 'G', 320), metro('Metro West'), prop('Regent Spire', 'G', 340),
  { type: 'tax', name: 'Luxury Duty', amount: 100 }, prop('Summit One', 'G', 400)
];
const N = TILES.length;           // 36 tiles on a 10x10 ring
const AUDIT_POS = 9, GARDEN_POS = 18, SALARY = 200, BAIL = 50;
const RENT_MULT = [1, 5, 14, 34, 42, 50];
const LEVEL_NAMES = ['Empty lot', '1 floor', '2 floors', '3 floors', '4 floors', 'Tower'];
const baseRent = t => Math.max(2, Math.round(t.price * 0.11 - 4));
const buildCost = i => 50 * (Math.floor(i / 9) + 1);
const ownable = t => t.type === 'prop' || t.type === 'transit' || t.type === 'utility';

function tilePos(i) {             // -> [row, col], clockwise from top-left
  if (i <= 9) return [0, i];
  if (i <= 18) return [i - 9, 9];
  if (i <= 27) return [9, 27 - i];
  return [36 - i, 0];
}
const tileSide = i => i % 9 === 0 ? 'corner' : ['top', 'right', 'bottom', 'left'][Math.floor(i / 9)];

/* ---------------- cards ---------------- */

const DECKS = {
  fortune: [
    { text: 'A food-truck festival sets up on your lot. Collect $120.', run: p => gain(p, 120) },
    { text: 'Your rooftop bees win a honey prize. Collect $60.', run: p => gain(p, 60) },
    { text: 'Plumbing disaster in the basement! Pay $90.', run: p => charge(p, 90, null) },
    { text: 'Ride the express — advance to Payday Plaza.', run: async p => { await moveTo(p, 0); } },
    { text: 'Wrong turn. Go back three spaces.', run: async p => { await moveBack(p, 3); await land(p); } },
    { text: 'An inspector finds “creative” paperwork. Go to the Audit Office.', run: p => toAudit(p) },
    { text: 'Audit waiver! Keep this to walk out of the Audit Office for free.', run: p => { p.waivers++; } },
    { text: 'Catch the next train — advance to the nearest Metro station.', run: async p => { let i = p.pos; do { i = (i + 1) % N; } while (TILES[i].type !== 'transit'); await moveTo(p, i); await land(p); } },
    { text: 'Renovation season: pay $30 for every floor you have built.', run: p => { const f = G.own.reduce((s, o) => s + (o.owner === p.id ? o.level : 0), 0); return f ? charge(p, 30 * f, null) : null; } }
  ],
  headline: [
    { text: 'TYCOON OF THE YEAR! Every rival chips in $25 for your trophy.', run: async p => { for (const o of alive()) if (o !== p && !p.out) await charge(o, 25, p); } },
    { text: 'MARKET DIP — pay $70 in losses.', run: p => charge(p, 70, null) },
    { text: 'VIRAL LISTING! Collect $150.', run: p => gain(p, 150) },
    { text: 'CHARITY GALA — you hand every rival $20.', run: async p => { for (const o of alive()) if (o !== p && !p.out) await charge(p, 20, o); } },
    { text: 'TAX REBATE — collect $80.', run: p => gain(p, 80) },
    { text: 'STREET FAIR at the Rooftop Garden — head there now.', run: async p => { await moveTo(p, GARDEN_POS); await land(p); } },
    { text: 'PARKING FINES pile up. Pay $40.', run: p => charge(p, 40, null) },
    { text: 'INHERITANCE from a distant aunt. Collect $200.', run: p => gain(p, 200) }
  ]
};

/* ---------------- game state ---------------- */

let G = null;
const cur = () => G.players[G.turn];
const alive = () => G.players.filter(p => !p.out);
const byId = id => G.players[id];
const groupTiles = g => TILES.map((t, i) => t.group === g ? i : -1).filter(i => i >= 0);
const ownsGroup = (pid, g) => groupTiles(g).every(i => G.own[i].owner === pid);
const ownedBy = pid => G.own.map((o, i) => o.owner === pid ? i : -1).filter(i => i >= 0);
const countType = (pid, type) => ownedBy(pid).filter(i => TILES[i].type === type).length;
const worth = p => p.cash + ownedBy(p.id).reduce((s, i) => s + (G.own[i].mort ? 0 : TILES[i].price / 2) + G.own[i].level * buildCost(i) / 2, 0);

function log(html) {
  G.log.unshift(html);
  if (G.log.length > 60) G.log.pop();
  $('#log').innerHTML = G.log.map(l => `<div class="log-item">${l}</div>`).join('');
}
const tag = p => `<b style="--c:${p.color}" class="nm">${esc(p.name)}</b>`;
let toastTimer;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}

function startGame() {
  fixClashes();
  GEN++;
  G = {
    players: seats().map((s, id) => ({
      id, name: s.name.trim() || DEFAULT_NAMES[id], bot: AUTO || s.bot, color: s.color, pawn: s.pawn, dice: s.dice,
      thumb: pawnThumb(s.pawn, s.color), cash: P.cash, pos: 0, audit: 0, waivers: 0, out: false
    })),
    own: TILES.map(() => ({ owner: null, level: 0, mort: false })),
    turn: 0, phase: 'roll', doubles: 0, pot: 0, dice: [1, 1], log: [], sel: 0,
    prompt: null, busy: false, over: false,
    decks: { fortune: [], headline: [] }
  };
  show('game');
  Board3D.init($('#stage'));
  Board3D.onTile = i => { if (G) { G.sel = i; render(); } };
  Board3D.build(G.players, G.players[0].dice, P.pips);
  Board3D.resize();
  $('#cardPop').classList.add('hidden'); $('#tilePop').classList.add('hidden');
  log('The table is set. Everyone starts with <b>' + money(P.cash) + '</b>.');
  startTurn();
}

function toLobby() {
  GEN++; G = null; modalPending = null;
  closeModal();
  show('landing');
}

/* ---------------- rendering ---------------- */

function render() {
  if (!G) return;
  const p = cur();
  Board3D.sync(G);
  $('#pot').textContent = money(G.pot);

  const top = Math.max(1, ...G.players.map(worth));
  $('#players').innerHTML = G.players.map(q => `
    <div class="pl${q === p && !G.over ? ' current' : ''}${q.out ? ' out' : ''}" style="--c:${q.color}">
      <img class="pl-av" src="${q.thumb}" alt="">
      <div class="pl-main">
        <div class="pl-name">${esc(q.name)}${q.bot ? ' <span class="badge">CPU</span>' : ''}</div>
        <div class="pl-meta">${q.out ? 'Bankrupt' : `${ownedBy(q.id).length} deeds · worth ${money(worth(q))}${q.audit ? ' · in audit' : ''}${q.waivers ? ' · waiver ×' + q.waivers : ''}`}</div>
        <div class="pl-bar"><i style="width:${q.out ? 0 : Math.round(worth(q) / top * 100)}%"></i></div>
        <div class="pl-dots">${ownedBy(q.id).map(i => `<i style="background:${TILES[i].group ? GROUPS[TILES[i].group].color : 'var(--ink)'}"${G.own[i].mort ? ' class="m"' : ''}></i>`).join('')}</div>
      </div>
      <div class="pl-cash">${q.out ? '—' : money(q.cash)}</div>
    </div>`).join('');

  const btn = $('#mainBtn');
  btn.textContent = G.over ? 'Game over' : G.phase === 'end' ? 'End turn' : G.doubles && G.phase === 'roll' ? 'Roll again' : 'Roll';
  btn.disabled = p.bot || G.over || G.busy || !!G.prompt;
  $('#centerMsg').innerHTML = G.over ? '' : `${tag(p)}${p.bot ? ' is playing…' : G.phase === 'end' ? ', wrap up your turn.' : ', your roll.'}`;

  renderActions();
  renderDeed();
}

const canManage = () => G && !G.over && !cur().bot && (!!G.prompt || !G.busy);

function renderActions() {
  const p = cur(), pr = G.prompt, box = $('#actions');
  if (G.over) { box.innerHTML = '<p>The game has ended.</p><button class="btn btn-small" data-act="lobby">Back to lobby</button>'; return; }
  if (pr && pr.type === 'buy') {
    const t = TILES[pr.i];
    box.innerHTML = `<p><b>${t.name}</b> is for sale at <b>${money(t.price)}</b>. You have ${money(p.cash)}.</p>
      <div class="btn-row"><button class="btn btn-go btn-small" data-act="answer" data-v="buy"${p.cash < t.price ? ' disabled' : ''}>Buy it</button>
      <button class="btn btn-small" data-act="answer" data-v="auction">Auction</button></div>
      ${p.cash < t.price ? '<p class="hint">Short on cash — mortgage a deed to afford it.</p>' : ''}`;
  } else if (pr && pr.type === 'auction') {
    box.innerHTML = `<p><b>${TILES[pr.i].name}</b> is up for auction — ${tag(pr.bidder)} to bid.</p>`;
  } else if (pr && pr.type === 'debt') {
    box.innerHTML = `<p class="warn">You owe <b>${money(pr.amount)}</b> to ${pr.to ? tag(pr.to) : 'the bank'} but only hold ${money(p.cash)}.</p>
      <p class="hint">Click your tiles to sell floors or mortgage deeds, then settle up.</p>
      <div class="btn-row"><button class="btn btn-go btn-small" data-act="answer" data-v="pay"${p.cash < pr.amount ? ' disabled' : ''}>Pay ${money(pr.amount)}</button>
      <button class="btn btn-small btn-danger" data-act="answer" data-v="bankrupt">Go bankrupt</button></div>`;
  } else if (pr && pr.type === 'audit') {
    box.innerHTML = `<p>You're stuck in the <b>Audit Office</b> — ${p.audit} roll${p.audit > 1 ? 's' : ''} left to throw doubles.</p>
      <div class="btn-row"><button class="btn btn-small" data-act="answer" data-v="pay"${p.cash < BAIL ? ' disabled' : ''}>Pay ${money(BAIL)}</button>
      ${p.waivers ? '<button class="btn btn-small" data-act="answer" data-v="waiver">Use waiver</button>' : ''}
      <button class="btn btn-go btn-small" data-act="answer" data-v="roll">Roll for doubles</button></div>`;
  } else if (p.bot) {
    box.innerHTML = `<p>${tag(p)} is making moves…</p>`;
  } else {
    box.innerHTML = `<p>${G.phase === 'end' ? 'Build, trade or mortgage — then end your turn.' : 'Roll the dice, or manage your deeds first.'}</p>
      <div class="btn-row"><button class="btn btn-small" data-act="trade"${G.busy ? ' disabled' : ''}>Propose trade</button></div>`;
  }
}

function calcRent(i, dice) {
  const t = TILES[i], o = G.own[i];
  if (t.type === 'prop') return baseRent(t) * RENT_MULT[o.level] * (o.level === 0 && ownsGroup(o.owner, t.group) ? 2 : 1);
  if (t.type === 'transit') return 25 * 2 ** (countType(o.owner, 'transit') - 1);
  return dice * (countType(o.owner, 'utility') === 2 ? 10 : 4);
}

function renderDeed() {
  const i = G.sel, t = TILES[i], o = G.own[i], box = $('#deed');
  const owner = o.owner !== null ? byId(o.owner) : null;
  let h = `<div class="deed" style="--g:${t.group ? GROUPS[t.group].color : '#d9d3ff'}"><div class="deed-head"><small>${t.group ? GROUPS[t.group].name : { transit: 'Metro line', utility: 'Utility', card: 'Card', tax: 'Tax', start: 'Corner', audit: 'Corner', garden: 'Corner', summons: 'Corner' }[t.type]}</small><b>${t.name}</b></div>`;
  if (t.type === 'prop') {
    h += '<table class="rents">' + RENT_MULT.map((m, l) => `<tr class="${owner && o.level === l && !o.mort ? 'on' : ''}"><td>${LEVEL_NAMES[l]}</td><td>${money(baseRent(t) * m)}</td></tr>`).join('') + '</table>' +
      `<p class="hint">Rent doubles on empty lots when one player owns the whole ${GROUPS[t.group].name} set. Each floor costs ${money(buildCost(i))}.</p>`;
  } else if (t.type === 'transit') h += '<p class="hint">Rent $25 / $50 / $100 / $200 for 1–4 Metro lines owned.</p>';
  else if (t.type === 'utility') h += '<p class="hint">Rent is 4× the dice roll, or 10× if the owner holds both utilities.</p>';
  else h += `<p class="hint">${{
    start: `Collect ${money(SALARY)} every time you pass or land here.`,
    card: t.deck === 'fortune' ? 'Draw a Fortune card — luck, good or bad.' : 'Draw a Headline card — the city is talking.',
    tax: `Pay ${money(t.amount)} into the Garden fund.`,
    audit: `Just passing through — unless you were summoned. Throw doubles or pay ${money(BAIL)} to leave.`,
    garden: 'Put your feet up and collect everything in the Garden fund.',
    summons: 'Go straight to the Audit Office. No salary on the way.'
  }[t.type]}</p>`;
  if (ownable(t)) {
    h += `<p class="deed-owner">${owner ? `Owned by ${tag(owner)}${o.mort ? ' · mortgaged' : ''}` : `Unowned · ${money(t.price)}`}</p>`;
    if (owner && owner === cur() && canManage()) {
      h += '<div class="btn-row">';
      if (t.type === 'prop') {
        h += `<button class="btn btn-small" data-act="build"${canBuild(i) ? '' : ' disabled'}>+ Floor (${money(buildCost(i))})</button>`;
        h += `<button class="btn btn-small" data-act="sell"${canSell(i) ? '' : ' disabled'}>− Floor (+${money(buildCost(i) / 2)})</button>`;
      }
      h += o.mort
        ? `<button class="btn btn-small" data-act="redeem"${owner.cash >= redeemCost(i) ? '' : ' disabled'}>Redeem (${money(redeemCost(i))})</button>`
        : `<button class="btn btn-small" data-act="mortgage"${canMortgage(i) ? '' : ' disabled'}>Mortgage (+${money(t.price / 2)})</button>`;
      h += '</div>';
    }
  }
  box.innerHTML = h + '</div>';
}

/* ---------------- deed management ---------------- */

const redeemCost = i => Math.ceil(TILES[i].price * 0.55);
const groupLevels = i => TILES[i].group ? groupTiles(TILES[i].group).map(j => G.own[j].level) : [0];
function canBuild(i, p = cur()) {
  const t = TILES[i], o = G.own[i];
  return t.type === 'prop' && o.owner === p.id && ownsGroup(p.id, t.group) && o.level < 5 &&
    groupTiles(t.group).every(j => !G.own[j].mort) && o.level === Math.min(...groupLevels(i)) && p.cash >= buildCost(i);
}
const canSell = i => G.own[i].level > 0 && G.own[i].level === Math.max(...groupLevels(i));
const canMortgage = i => !G.own[i].mort && Math.max(...groupLevels(i)) === 0;
function build(i, p) { p.cash -= buildCost(i); G.own[i].level++; log(`${tag(p)} builds on <b>${TILES[i].name}</b> (${LEVEL_NAMES[G.own[i].level].toLowerCase()}).`); }
function sellFloor(i, p) { p.cash += buildCost(i) / 2; G.own[i].level--; log(`${tag(p)} sells a floor on <b>${TILES[i].name}</b>.`); }
function mortgage(i, p) { p.cash += TILES[i].price / 2; G.own[i].mort = true; log(`${tag(p)} mortgages <b>${TILES[i].name}</b>.`); }
function redeem(i, p) { p.cash -= redeemCost(i); G.own[i].mort = false; log(`${tag(p)} redeems <b>${TILES[i].name}</b>.`); }

/* ---------------- money ---------------- */

function gain(p, n) { p.cash += n; log(`${tag(p)} collects <b>${money(n)}</b>.`); }

function ask(prompt) {
  return new Promise(res => {
    G.prompt = Object.assign(prompt, { resolve: v => { G.prompt = null; res(v); render(); } });
    render();
  });
}

// Take `amount` from p. `to` is a player, or null for the bank (goes to the Garden fund).
// Returns false if p went bankrupt.
async function charge(p, amount, to) {
  if (p.out) return false;
  if (p.cash < amount) {
    if (p.bot) botRaise(p, amount);
    else if (await ask({ type: 'debt', amount, to }) === 'bankrupt') { bankrupt(p, to); return false; }
  }
  if (p.cash < amount) { bankrupt(p, to); return false; }
  p.cash -= amount;
  if (to) to.cash += amount; else G.pot += amount;
  log(`${tag(p)} pays <b>${money(amount)}</b> to ${to ? tag(to) : 'the Garden fund'}.`);
  render();
  return true;
}

function bankrupt(p, to) {
  p.out = true;
  ownedBy(p.id).forEach(i => {
    const o = G.own[i];
    o.level = 0;
    if (to) o.owner = to.id; else { o.owner = null; o.mort = false; }
  });
  if (to) to.cash += Math.max(0, p.cash);
  p.cash = 0;
  log(`💥 ${tag(p)} is <b>bankrupt</b>${to ? ` — everything goes to ${tag(to)}` : ''}.`);
  if (alive().length === 1) endGame(alive()[0]);
  render();
}

function endGame(w) {
  G.over = true; G.prompt = null;
  log(`🏆 ${tag(w)} owns the skyline!`);
  openModal(`<div class="win"><img class="win-av" src="${w.thumb}" alt="">
    <h2>${esc(w.name)} wins!</h2><p>Final worth ${money(worth(w))} with ${ownedBy(w.id).length} deeds.</p>
    <div class="btn-row"><button class="btn btn-go" data-act="rematch">Rematch</button><button class="btn" data-act="lobby">Back to lobby</button></div></div>`);
}

/* ---------------- movement ---------------- */

let hops = 0;
async function step(p, dir) {
  Sfx.step(hops++);
  p.pos = (p.pos + dir + N) % N;
  if (p.pos === 0 && dir > 0) { p.cash += SALARY; log(`${tag(p)} reaches Payday Plaza: <b>+${money(SALARY)}</b>.`); }
  Board3D.sync(G);
  await sleep(170);
}
async function moveBy(p, n) { hops = 0; for (let k = 0; k < n; k++) await step(p, 1); }
async function moveTo(p, idx) { while (p.pos !== idx) await step(p, 1); G.sel = p.pos; render(); }
async function moveBack(p, n) { for (let k = 0; k < n; k++) await step(p, -1); }
function toAudit(p) {
  p.pos = AUDIT_POS; p.audit = 3; G.sel = AUDIT_POS;
  log(`${tag(p)} is hauled into the <b>Audit Office</b>.`);
  render();
}

// Short pop-up over the board: used for "whose turn" and for every tile landed on.
async function announce(kicker, title, body, color, ms = 1500) {
  const el = $('#tilePop');
  el.style.setProperty('--c', color || 'var(--gold)');
  el.innerHTML = `<small>${kicker}</small><b>${title}</b>${body ? `<p>${body}</p>` : ''}`;
  el.classList.remove('hidden');
  el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
  await sleep(ms);
  el.classList.add('hidden');
}

function tileMessage(p, i) {
  const t = TILES[i], o = G.own[i], color = t.group ? GROUPS[t.group].color : null;
  if (ownable(t)) {
    const kind = t.group ? GROUPS[t.group].name : t.type === 'transit' ? 'Metro line' : 'Utility';
    if (o.owner === null) return ['For sale', t.name, `${kind} · ${money(t.price)}`, color || '#ffc857'];
    if (o.owner === p.id) return ['Home turf', t.name, `${esc(p.name)} owns this one. Nothing to pay.`, color || p.color];
    const owner = byId(o.owner);
    if (o.mort) return ['Mortgaged', t.name, `Owned by ${esc(owner.name)}, but no rent is due.`, color || owner.color];
    return ['Rent due', t.name, `Pay ${money(calcRent(i, G.dice[0] + G.dice[1]))} to ${esc(owner.name)}.`, color || owner.color];
  }
  return {
    start: ['Payday', t.name, `Salary collected: +${money(SALARY)}.`, '#ffc928'],
    tax: ['Tax', t.name, `Pay ${money(t.amount)} into the Garden fund.`, '#ff6b5e'],
    audit: ['Just visiting', t.name, 'Nobody is asking questions. Yet.', '#b9b2ff'],
    garden: ['Rest stop', t.name, G.pot > 0 ? `Collect the ${money(G.pot)} Garden fund!` : 'Put your feet up. The fund is empty.', '#9be3a8'],
    summons: ['Summons!', 'Go to the Audit Office', 'No salary on the way.', '#ff5a36'],
    card: null
  }[t.type];
}

async function showCard(deck, text) {
  const el = $('#cardPop');
  el.className = 'card-pop ' + deck;
  el.innerHTML = `<small>${deck === 'fortune' ? 'Fortune' : 'Headline'}</small><p>${esc(text)}</p>`;
  await sleep(2100);
  el.classList.add('hidden');
}

async function land(p) {
  const i = p.pos, t = TILES[i], o = G.own[i];
  G.sel = i; render();
  const msg = tileMessage(p, i);
  if (msg) await announce(...msg);
  if (ownable(t)) {
    if (o.owner === null) {
      let want;
      if (p.bot) want = botWantsBuy(p, i);
      else {
        openModal(buyPopup(p, i));
        want = (await ask({ type: 'buy', i })) === 'buy';
        closeModal();
      }
      if (want && p.cash >= t.price) {
        p.cash -= t.price; o.owner = p.id;
        log(`${tag(p)} buys <b>${t.name}</b> for ${money(t.price)}.`);
      } else {
        log(`${tag(p)} sends <b>${t.name}</b> to auction.`);
        await auction(i, p);
      }
    } else if (o.owner !== p.id) {
      if (o.mort) log(`${tag(p)} lands on mortgaged <b>${t.name}</b> — no rent.`);
      else {
        log(`${tag(p)} lands on <b>${t.name}</b>.`);
        await charge(p, calcRent(i, G.dice[0] + G.dice[1]), byId(o.owner));
      }
    }
  } else if (t.type === 'tax') {
    await charge(p, t.amount, null);
  } else if (t.type === 'card') {
    const deck = G.decks[t.deck];
    if (!deck.length) deck.push(...shuffle(DECKS[t.deck].slice()));
    const card = deck.pop();
    log(`${tag(p)} draws: <i>${esc(card.text)}</i>`);
    await showCard(t.deck, card.text);
    await card.run(p);
  } else if (t.type === 'garden') {
    if (G.pot > 0) { const n = G.pot; G.pot = 0; p.cash += n; log(`${tag(p)} relaxes in the Rooftop Garden and pockets the <b>${money(n)}</b> fund!`); }
  } else if (t.type === 'summons') {
    toAudit(p);
  }
  render();
}

/* ---------------- buy / auction pop-ups ---------------- */

const tileHead = i => {
  const t = TILES[i];
  return `<p class="kicker" style="color:${t.group ? GROUPS[t.group].color : 'var(--muted)'}">${t.group ? GROUPS[t.group].name || 'District' : 'For sale'}</p><h2>${t.name}</h2>`;
};

function buyPopup(p, i) {
  const t = TILES[i], short = p.cash < t.price;
  return `${tileHead(i)}
    <p>${tag(p)}, this one is unowned. Buy it for <b>${money(t.price)}</b>, or put it up for auction? You have <b>${money(p.cash)}</b>.</p>
    ${short ? '<p class="hint">Short on cash — close this box to mortgage a deed, then buy from the “Your move” panel.</p>' : ''}
    <div class="btn-row"><button class="btn btn-go" data-act="answer" data-v="buy"${short ? ' disabled' : ''}>Buy for ${money(t.price)}</button>
    <button class="btn" data-act="answer" data-v="auction">Auction it</button></div>`;
}

function auctionPopup(i, b, high, leader, human) {
  const next = n => high + n;
  const bidBtn = n => `<button class="btn btn-go btn-small" data-act="answer" data-v="${n}"${b.cash < next(n) ? ' disabled' : ''}>Bid ${money(next(n))}</button>`;
  return `${tileHead(i)}
    <p>Auction · list price ${money(TILES[i].price)}</p>
    <p class="auction-high">${leader ? `High bid <b>${money(high)}</b> by ${tag(leader)}` : 'No bids yet'}</p>
    ${human
      ? `<p>${tag(b)}, your bid? You have <b>${money(b.cash)}</b>.</p>
         <div class="btn-row">${bidBtn(10)}${bidBtn(50)}${bidBtn(100)}
         <button class="btn btn-small btn-danger" data-act="answer" data-v="out">Drop out</button></div>`
      : `<p>${tag(b)} is thinking…</p>`}`;
}

function botMaxBid(p, i) {
  const t = TILES[i];
  const completes = t.group && groupTiles(t.group).every(j => j === i || G.own[j].owner === p.id);
  return completes ? p.cash : Math.min(p.cash - 50, Math.round(t.price * (0.7 + Math.random() * 0.4)));
}

// Everyone still in the game bids in turn, starting with whoever landed here.
async function auction(i, starter) {
  const g = G, t = TILES[i];
  const from = g.players.indexOf(starter);
  const active = g.players.map((_, k) => g.players[(from + k) % g.players.length]).filter(q => !q.out && q.cash >= 10);
  const limit = new Map(active.filter(q => q.bot).map(q => [q, botMaxBid(q, i)]));
  const step = Math.max(10, Math.round(t.price / 100) * 10);
  let high = 0, leader = null, k = 0;

  while (active.length && !(active.length === 1 && active[0] === leader)) {
    if (G !== g) return;
    const b = active[k % active.length];
    const watched = active.some(q => !q.bot);
    let bid = 0;
    if (b.bot) {
      if (watched) { modalPending = () => openModal(auctionPopup(i, b, high, leader, false)); modalPending(); await sleep(650); }
      bid = Math.min(limit.get(b), high + step);
      if (bid < high + 10) bid = 0;
    } else if (b.cash >= high + 10) {
      modalPending = () => openModal(auctionPopup(i, b, high, leader, true));
      modalPending();
      const v = await ask({ type: 'auction', i, bidder: b });
      if (v !== 'out' && b.cash >= high + +v) bid = high + +v;
    }
    modalPending = null;
    if (G !== g) return;
    if (bid) { high = bid; leader = b; k++; }
    else { active.splice(k % active.length, 1); if (watched && !active.some(q => !q.bot)) closeModal(); }
  }
  modalPending = null; closeModal();
  if (leader) {
    leader.cash -= high; g.own[i].owner = leader.id;
    log(`🔨 ${tag(leader)} wins the auction for <b>${t.name}</b> at ${money(high)}.`);
    toast(`${leader.name} wins ${t.name} for ${money(high)}`);
  } else log(`No one bids on <b>${t.name}</b> — it stays unowned.`);
  render();
}

/* ---------------- turn engine ---------------- */

async function startTurn() {
  const p = cur();
  G.phase = 'roll'; G.doubles = 0; G.busy = true;
  Board3D.dice.reskin(p.dice, P.pips);
  render();
  await announce(p.bot ? 'CPU turn' : 'Your turn', `<img src="${p.thumb}" alt="">${esc(p.name)}`, p.audit ? 'Stuck in the Audit Office.' : p.bot ? '' : 'Roll the dice!', p.color, 1300);
  G.busy = false;
  render();
  if (p.bot) { await sleep(300); doRoll(); }
}

async function rollDice() {
  const a = 1 + rnd(6), b = 1 + rnd(6);
  G.dice = [a, b];
  Board3D.roll([a, b], 1 * SPEED);
  Sfx.dice();
  await sleep(1100);
  return [a, b];
}

async function doRoll() {
  if (!G || G.phase !== 'roll' || G.busy || G.over) return;
  const p = cur();
  G.busy = true; render();

  if (p.audit > 0) {
    const choice = p.bot
      ? (p.waivers ? 'waiver' : p.cash > 500 && G.own.filter((o, i) => ownable(TILES[i]) && o.owner === null).length > 8 ? 'pay' : 'roll')
      : await ask({ type: 'audit' });
    if (choice === 'waiver') { p.waivers--; p.audit = 0; log(`${tag(p)} plays an audit waiver and walks free.`); }
    else if (choice === 'pay') { if (await charge(p, BAIL, null)) p.audit = 0; }
    if (p.out) return finishRoll(false);
  }

  const [a, b] = await rollDice();
  const dbl = a === b;
  log(`${tag(p)} rolls <b>${a}</b> + <b>${b}</b>${dbl ? ' — doubles!' : ''}.`);

  if (p.audit > 0) {
    if (dbl) { p.audit = 0; log(`${tag(p)} talks their way out of the audit.`); }
    else if (--p.audit === 0) { log(`${tag(p)}'s audit is over — the fee is due.`); if (!(await charge(p, BAIL, null))) return finishRoll(false); }
    else { render(); return finishRoll(false); }
    await moveBy(p, a + b); await land(p);
    return finishRoll(false);
  }

  if (dbl && ++G.doubles === 3) {
    log(`Three doubles in a row looks suspicious…`);
    toAudit(p);
    return finishRoll(false);
  }
  await moveBy(p, a + b);
  await land(p);
  finishRoll(dbl && !p.out && p.audit === 0);
}

async function finishRoll(again) {
  if (!G || G.over) return;
  const p = cur();
  G.busy = false;
  if (p.out) return nextTurn();
  G.phase = again ? 'roll' : 'end';
  render();
  if (p.bot) {
    await sleep(600);
    if (again) return doRoll();
    botManage(p); render();
    await sleep(500);
    nextTurn();
  }
}

function nextTurn() {
  if (!G || G.over) return;
  do { G.turn = (G.turn + 1) % G.players.length; } while (cur().out);
  startTurn();
}

/* ---------------- bots ---------------- */

function botWantsBuy(p, i) {
  const t = TILES[i];
  if (p.cash < t.price) return false;
  const completes = t.group && groupTiles(t.group).every(j => j === i || G.own[j].owner === p.id);
  return completes || p.cash - t.price >= 80;
}
function botRaise(p, amount) {
  const mine = () => ownedBy(p.id);
  while (p.cash < amount) {
    const s = mine().filter(i => canSell(i)).sort((a, b) => G.own[b].level - G.own[a].level)[0];
    if (s === undefined) break;
    sellFloor(s, p);
  }
  while (p.cash < amount) {
    const m = mine().filter(i => canMortgage(i)).sort((a, b) => TILES[a].price - TILES[b].price)[0];
    if (m === undefined) break;
    mortgage(m, p);
  }
}
// A CPU one deed short of a district buys it from another CPU at double price,
// so CPU-heavy games still build up and finish.
function botDeal(p) {
  for (const g of Object.keys(GROUPS)) {
    const missing = groupTiles(g).filter(i => G.own[i].owner !== p.id);
    if (missing.length !== 1) continue;
    const i = missing[0], o = G.own[i], price = TILES[i].price * 2;
    if (o.owner === null || !byId(o.owner).bot || p.cash < price + 300) continue;
    const seller = byId(o.owner);
    p.cash -= price; seller.cash += price; o.owner = p.id;
    log(`🤝 ${tag(p)} buys <b>${TILES[i].name}</b> from ${tag(seller)} for ${money(price)}.`);
    return;
  }
}
function botManage(p) {
  botDeal(p);
  ownedBy(p.id).filter(i => G.own[i].mort).forEach(i => { if (p.cash > redeemCost(i) + 300) redeem(i, p); });
  for (let guard = 0; guard < 40; guard++) {
    const opts = ownedBy(p.id).filter(i => canBuild(i, p) && p.cash >= buildCost(i) + 250).sort((a, b) => TILES[b].price - TILES[a].price);
    if (!opts.length) break;
    build(opts[0], p);
  }
}

/* ---------------- trading ---------------- */

const tradable = pid => ownedBy(pid).filter(i => Math.max(...groupLevels(i)) === 0);
function tileValue(i, pid, otherPid) {
  const t = TILES[i];
  let v = t.price * (G.own[i].mort ? 0.5 : 1);
  if (t.type === 'prop') {
    const g = groupTiles(t.group).filter(j => j !== i);
    const have = id => g.filter(j => G.own[j].owner === id).length;
    if (have(pid) === g.length || have(otherPid) === g.length) v *= 2.3;      // completes a set for someone
    else if (have(pid) > 0) v *= 1.4;
  } else if (t.type === 'transit') v *= 1 + 0.25 * countType(pid, 'transit');
  return v;
}

function openTrade() {
  const me = cur(), others = alive().filter(p => p !== me);
  const opts = (pid) => '<option value="">Nothing</option>' + tradable(pid).map(i => `<option value="${i}">${TILES[i].name}${G.own[i].mort ? ' (mortgaged)' : ''}</option>`).join('');
  openModal(`<h2>Propose a trade</h2>
    <label>Trade with</label><select id="trWho">${others.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select>
    <div class="trade-cols">
      <div><h4>You give</h4><select id="trGive">${opts(me.id)}</select><label>Cash</label><input id="trGiveCash" type="number" min="0" max="${me.cash}" step="10" value="0"></div>
      <div><h4>You get</h4><select id="trGet"></select><label>Cash</label><input id="trGetCash" type="number" min="0" step="10" value="0"></div>
    </div>
    <p class="hint">Only deeds in sets without floors can be traded.</p>
    <div id="trResult"></div>
    <button class="btn btn-go" data-act="trade-send">Send offer</button>`);
  const fill = () => { $('#trGet').innerHTML = opts(+$('#trWho').value); };
  $('#trWho').addEventListener('change', fill); fill();
}

function readTrade() {
  const me = cur(), them = byId(+$('#trWho').value);
  const num = id => Math.max(0, Math.floor(+$(id).value || 0));
  const d = { me, them, give: $('#trGive').value === '' ? null : +$('#trGive').value, get: $('#trGet').value === '' ? null : +$('#trGet').value, giveCash: num('#trGiveCash'), getCash: num('#trGetCash') };
  if (d.give === null && d.get === null && !d.giveCash && !d.getCash) return toast('Offer something first.'), null;
  if (d.giveCash > me.cash) return toast("You don't have that much cash."), null;
  if (d.getCash > them.cash) return toast(`${them.name} doesn't have that much cash.`), null;
  return d;
}
function doTrade(d) {
  if (d.give !== null) G.own[d.give].owner = d.them.id;
  if (d.get !== null) G.own[d.get].owner = d.me.id;
  d.me.cash += d.getCash - d.giveCash; d.them.cash += d.giveCash - d.getCash;
  const side = (t, c) => [t !== null ? `<b>${TILES[t].name}</b>` : '', c ? money(c) : ''].filter(Boolean).join(' + ') || 'nothing';
  log(`🤝 ${tag(d.me)} trades ${side(d.give, d.giveCash)} to ${tag(d.them)} for ${side(d.get, d.getCash)}.`);
  closeModal(); render();
}
let pendingTrade = null;
function sendTrade() {
  const d = readTrade(); if (!d) return;
  if (d.them.bot) {
    const gets = (d.give !== null ? tileValue(d.give, d.them.id, d.me.id) : 0) + d.giveCash;
    const gives = (d.get !== null ? tileValue(d.get, d.them.id, d.me.id) : 0) + d.getCash;
    if (gets >= gives * 1.1) { toast(`${d.them.name} accepts!`); doTrade(d); }
    else $('#trResult').innerHTML = `<p class="warn">${esc(d.them.name)} says: “Not good enough. Sweeten the deal.”</p>`;
  } else {
    pendingTrade = d;
    const side = (t, c) => [t !== null ? TILES[t].name : '', c ? money(c) : ''].filter(Boolean).join(' + ') || 'nothing';
    $('#modalBody').innerHTML = `<h2>${esc(d.them.name)}, deal?</h2>
      <p>${esc(d.me.name)} offers <b>${side(d.give, d.giveCash)}</b> in exchange for <b>${side(d.get, d.getCash)}</b>.</p>
      <div class="btn-row"><button class="btn btn-go" data-act="trade-yes">Accept</button><button class="btn" data-act="trade-no">Decline</button></div>`;
  }
}

/* ---------------- modal + global events ---------------- */

function openModal(html) { $('#modalBody').innerHTML = html; $('#modal').classList.remove('hidden'); }
// While an auction is waiting on someone, closing any modal brings its pop-up back.
let modalPending = null;
function closeModal() { if (modalPending && G) return modalPending(); $('#modal').classList.add('hidden'); }

const RULES = `<h2>How to play</h2>
<ul>
<li><b>Roll</b> and move clockwise. Passing <b>Payday Plaza</b> pays $${SALARY}.</li>
<li>Land on an unowned lot, Metro line or utility to <b>buy</b> it — or send it to <b>auction</b>, where every player can bid. Land on a rival's and you pay <b>rent</b>.</li>
<li>Own every lot in a colour set to double its rent and start adding <b>floors</b> — four floors, then a <b>Tower</b>. Build evenly across the set.</li>
<li><b>Fortune</b> and <b>Headline</b> cards shake things up. Taxes feed the <b>Garden fund</b>; land on the Rooftop Garden to scoop it.</li>
<li>A <b>Summons</b> (or three doubles in a row) sends you to the <b>Audit Office</b>. Throw doubles, pay $${BAIL} or use a waiver to leave.</li>
<li>Short on cash? Sell floors, <b>mortgage</b> deeds or <b>trade</b> with rivals. If you still can't pay, you're bankrupt.</li>
<li>Last tycoon standing wins.</li>
</ul>`;

document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const act = b.dataset.act, p = G && cur(), i = G && G.sel;
  if (act === 'lobby') return toLobby();
  if (act === 'rematch') { closeModal(); return startGame(); }
  if (!G) return;
  if (act === 'answer' && G.prompt) return G.prompt.resolve(b.dataset.v);
  if (act === 'trade-yes' && pendingTrade) { doTrade(pendingTrade); pendingTrade = null; return; }
  if (act === 'trade-no') { pendingTrade = null; closeModal(); return toast('Offer declined.'); }
  if (!canManage()) return;
  if (act === 'trade') return openTrade();
  if (act === 'trade-send') return sendTrade();
  if (G.own[i].owner !== p.id) return;
  if (act === 'build' && canBuild(i)) build(i, p);
  else if (act === 'sell' && canSell(i)) sellFloor(i, p);
  else if (act === 'mortgage' && canMortgage(i)) mortgage(i, p);
  else if (act === 'redeem' && G.own[i].mort && p.cash >= redeemCost(i)) redeem(i, p);
  render();
});

$('#mainBtn').addEventListener('click', () => {
  if (!G || G.over || G.busy || G.prompt || cur().bot) return;
  if (G.phase === 'roll') doRoll();
  else if (G.phase === 'end') nextTurn();
});
$('#rulesBtn').addEventListener('click', () => openModal(RULES));
const soundLabel = () => { $('#soundBtn').textContent = P.sound ? 'Sound on' : 'Sound off'; };
$('#soundBtn').addEventListener('click', () => { P.sound = !P.sound; saveSetup(); soundLabel(); if (P.sound) Sfx.step(4); });
soundLabel();
const musicLabel = () => { $('#musicBtn').textContent = P.music ? 'Music on' : 'Music off'; };
$('#musicBtn').addEventListener('click', () => { P.music = !P.music; saveSetup(); musicLabel(); P.music ? Music.start() : Music.stop(); });
musicLabel();
$('#modalClose').addEventListener('click', closeModal);
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
$('#themeBtn').addEventListener('click', () => { P.theme = P.theme === 'day' ? 'night' : 'day'; saveSetup(); document.body.dataset.theme = P.theme; $('#themeBtn').textContent = P.theme === 'day' ? 'Night shift' : 'Day shift'; });
$('#quitBtn').addEventListener('click', () => {
  openModal('<h2>Leave the table?</h2><p>The current game will be lost.</p><div class="btn-row"><button class="btn btn-danger" data-act="lobby">Leave</button></div>');
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeModal();
  if (e.code === 'Space' && G && !/INPUT|SELECT|BUTTON|TEXTAREA/.test(e.target.tagName)) { e.preventDefault(); $('#mainBtn').click(); }
});

initLanding();
initSetup();
