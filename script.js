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
function saveSetup() {
  // a guest's table settings belong to the host, so keep the guest's own saved ones
  const data = Net.guest ? Object.assign({}, P, JSON.parse(Net.backup)) : P;
  try { localStorage.setItem('pt-setup-v2', JSON.stringify(data)); } catch (e) { /* private mode */ }
}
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

  $('#setup').classList.toggle('guest', Net.guest);
  $('#okBtn').disabled = Net.guest;
  $('#okBtn').innerHTML = Net.guest ? 'Waiting for the host to start…' : 'OK — start the game <span>→</span>';
  renderOnlineBar();

  // re-rendering must not interrupt someone typing a name
  const typing = document.activeElement && document.activeElement.dataset.name !== undefined ? document.activeElement : null;
  const caret = typing && { i: typing.dataset.name, at: typing.selectionStart, value: typing.value };

  const usedColors = seats().map(s => s.color);
  $('#seatGrid').innerHTML = seats().map((s, i) => {
    const net = Net.seats[i], you = Net.guest ? i === Net.seat : i === 0, lock = Net.guest && !you ? ' disabled' : '';
    const kind = net ? 'net' : s.bot ? '1' : '0';
    const seg = (v, label) => `<button type="button" class="${kind === v ? 'on' : ''}" data-bot="${v}" data-seat="${i}">${label}</button>`;
    return `
    <article class="seat" style="--c:${s.color}">
      <header><span class="seat-no">P${i + 1}</span>
        ${you ? '<span class="seat-you">You</span>'
          : Net.guest ? `<span class="seat-you">${net ? 'Online' : s.bot ? 'CPU' : 'Human'}</span>`
          : `<div class="seg seg-small">${seg('1', 'CPU')}${seg('0', 'Human')}${Net.host ? seg('net', 'Online') : ''}</div>`}
      </header>
      ${net && !you ? `<p class="seat-net${net === 'open' ? '' : ' on'}">${net === 'open' ? 'Waiting for a player to join…' : 'Connected'}</p>` : ''}
      <div class="turntable">
        <button type="button" class="arrow" data-dir="-1" data-seat="${i}" aria-label="Previous piece"${lock}>←</button>
        <canvas class="pv" data-pv="${i}"></canvas>
        <button type="button" class="arrow" data-dir="1" data-seat="${i}" aria-label="Next piece"${lock}>→</button>
      </div>
      <p class="piece-name">${PAWNS.find(p => p.id === s.pawn).name}</p>
      <div class="turntable dice-pick">
        <button type="button" class="arrow" data-dice="-1" data-seat="${i}" aria-label="Previous dice"${lock}>←</button>
        <canvas class="pv" data-dpv="${i}" title="Click to test roll"></canvas>
        <button type="button" class="arrow" data-dice="1" data-seat="${i}" aria-label="Next dice"${lock}>→</button>
      </div>
      <p class="dice-name">${SKINS.find(k => k.id === s.dice).name} dice</p>
      <input type="text" maxlength="16" value="${esc(caret && caret.i === String(i) ? caret.value : s.name)}" data-name="${i}" aria-label="Player ${i + 1} name" placeholder="Name"${lock ? ' readonly' : ''}>
      <div class="swatches">${COLORS.map(c => `<button type="button" class="swatch${c === s.color ? ' on' : ''}" style="background:${c}" data-color="${c}" data-seat="${i}"${lock || (c !== s.color && usedColors.includes(c)) ? ' disabled' : ''} aria-label="Colour"></button>`).join('')}</div>
    </article>`; }).join('');
  if (caret) { const el = $(`#seatGrid input[data-name="${caret.i}"]`); if (el) { el.focus(); el.setSelectionRange(caret.at, caret.at); } }
  if (Net.host) Net.lobbyCast();
  $$('#seatGrid canvas[data-pv]').forEach(c => setPawnPreview(c, P.seats[+c.dataset.pv].pawn, P.seats[+c.dataset.pv].color));
  $$('#seatGrid canvas[data-dpv]').forEach(c => setDicePreview(c, P.seats[+c.dataset.dpv].dice, P.pips));
}

let barHtml = '';
function renderOnlineBar() {
  let h;
  if (typeof Peer === 'undefined') h = '';
  else if (Net.host) h = Net.ready
    ? `<span>Room code <b class="room-code">${Net.code}</b></span><span class="room-count">${Net.conns.size} joined</span>
       <button class="btn btn-small" id="copyBtn" type="button">Copy invite link</button><button class="btn btn-small" id="closeRoomBtn" type="button">Close room</button>
       <small>Friends open the link — or type the code — on their own device. Set a seat to “Online” for each of them.</small>`
    : `<span>${esc(Net.status)}</span><button class="btn btn-small" id="closeRoomBtn" type="button">Cancel</button>`;
  else if (Net.guest) h = `<span>${Net.joined ? `In room <b class="room-code">${Net.code}</b> — pick your piece. The host starts the game.` : esc(Net.status)}</span>
       <button class="btn btn-small" id="closeRoomBtn" type="button">Leave room</button>`;
  else h = `<button class="btn btn-small btn-go" id="hostBtn" type="button">Host an online game</button><span>or join one</span>
       <input type="text" id="joinCode" maxlength="5" placeholder="CODE" aria-label="Room code" autocomplete="off"><button class="btn btn-small" id="joinBtn" type="button">Join</button>`;
  if (h !== barHtml) { barHtml = h; $('#onlineBar').innerHTML = h; }
}

// One change to the table settings. Guests send theirs to the host, who runs it through here too.
function applySetup(d) {
    const s = d.seat !== undefined ? P.seats[+d.seat] : null;
    if (d.seat !== undefined && !s) return false;
    if (d.count) { P.count = Math.min(4, Math.max(2, +d.count)); for (let i = P.count; i < 4; i++) Net.kick(i); }
    else if (d.cash) P.cash = +d.cash;
    else if (d.pips) P.pips = d.pips === 'nums' ? 'nums' : 'dots';
    else if (d.bot !== undefined && +d.seat > 0) {
      if (d.bot === 'net') { if (!Net.host) return false; if (!Net.seats[+d.seat]) Net.seats[+d.seat] = 'open'; }
      else { Net.kick(+d.seat); s.bot = d.bot === '1'; }
    }
    else if (d.color && s) s.color = d.color;
    else if (d.dir && s) {                       // cycle to the next piece nobody else holds
      const taken = new Set(seats().filter(o => o !== s).map(o => o.pawn));
      let k = PAWNS.findIndex(p => p.id === s.pawn);
      do { k = (k + +d.dir + PAWNS.length) % PAWNS.length; } while (taken.has(PAWNS[k].id));
      s.pawn = PAWNS[k].id;
    } else if (d.dice && s) {
      const k = SKINS.findIndex(x => x.id === s.dice);
      s.dice = SKINS[(k + +d.dice + SKINS.length) % SKINS.length].id;
    }
    else return false;
    return true;
}

function initSetup() {
  $('#setup').addEventListener('click', e => {
    const dc = e.target.closest('canvas[data-dpv]');
    if (dc && dc._pv) { Sfx.dice(); return dc._pv.dice.roll([1 + rnd(6), 1 + rnd(6)], 1); }      // click the dice to test roll
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'backBtn') { Net.leave(); return show('landing'); }
    if (b.id === 'okBtn') return Net.guest ? null : startGame();
    if (b.id === 'hostBtn') return Net.startHost();
    if (b.id === 'joinBtn') return Net.join($('#joinCode').value);
    if (b.id === 'closeRoomBtn') { Net.leave(); return renderSetup(); }
    if (b.id === 'copyBtn') {
      const link = Net.link();
      const done = () => toast('Invite link copied.');
      if (navigator.clipboard) navigator.clipboard.writeText(link).then(done, () => prompt('Copy this invite link:', link));
      else prompt('Copy this invite link:', link);
      return;
    }
    const d = Object.assign({}, b.dataset);
    if (Net.guest) { if (+d.seat === Net.seat && (d.dir || d.dice || d.color)) Net.send({ t: 'setup', d }); return; }
    if (!applySetup(d)) return;
    saveSetup(); renderSetup();
  });
  $('#setup').addEventListener('input', e => {
    const i = e.target.dataset.name;
    if (i === undefined) return;
    if (Net.guest) return Net.send({ t: 'setup', d: { name: i }, value: e.target.value });
    P.seats[+i].name = e.target.value; saveSetup();
    if (Net.host) Net.lobbyCast();
  });
  $('#setup').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'joinCode') Net.join(e.target.value); });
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

// Is this player controlled from this device? (Online, each device only controls its own seats.)
const mine = p => !!p && !p.bot && (Net.guest ? p.id === Net.seat : !p.net);
// Whoever the game is waiting on: the player answering a question, otherwise the player whose turn it is.
const manager = () => G.prompt ? byId(G.prompt.who) : cur();
function focus(i) { G.sel = i; G.focusN++; }      // point every screen's deed panel at tile i

function renderLog() { $('#log').innerHTML = G.log.map(l => `<div class="log-item">${l}</div>`).join(''); }
function log(html) {
  G.log.unshift(html);
  if (G.log.length > 60) G.log.pop();
  renderLog();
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
    gid: Date.now() + '-' + rnd(1e6), pips: P.pips,
    players: seats().map((s, id) => {
      // an online seat nobody joined is played by the CPU
      const net = Net.host && Net.conns.has(Net.seats[id]) ? Net.seats[id] : null, open = Net.host && Net.seats[id] === 'open';
      return {
        id, name: s.name.trim() || DEFAULT_NAMES[id], bot: AUTO || (net ? false : open || s.bot), net, color: s.color, pawn: s.pawn, dice: s.dice,
        thumb: pawnThumb(s.pawn, s.color), cash: P.cash, pos: 0, audit: 0, waivers: 0, out: false
      };
    }),
    own: TILES.map(() => ({ owner: null, level: 0, mort: false })),
    turn: 0, phase: 'roll', doubles: 0, pot: 0, dice: [1, 1], log: [], sel: 0, focusN: 0,
    prompt: null, promptNo: 0, rollNo: 0, rolling: false, rolled: null, auction: null, offer: null,
    busy: false, over: false, winner: null,
    decks: { fortune: [], headline: [] }
  };
  enterGame();
  log('The table is set. Everyone starts with <b>' + money(P.cash) + '</b>.');
  startTurn();
}

// Show the board for the game in G (hosts and guests both come through here).
function enterGame() {
  manualModal = null; hiddenKey = null; diceKey = ''; autoKey = null; autoDone = null;
  show('game');
  Board3D.init($('#stage'));
  Board3D.onTile = i => { if (G) { G.sel = i; render(); } };
  Board3D.build(G.players, G.players[0].dice, G.pips);
  Board3D.resize();
  $('#cardPop').classList.add('hidden'); $('#tilePop').classList.add('hidden');
}

function toLobby() {
  GEN++; G = null; manualModal = null;
  paintModal();
  if (Net.host) { show('setup'); renderSetup(); }      // the room stays open for another game
  else { Net.leave(); show('landing'); }
}

/* ---------------- rendering ---------------- */

function render() {
  if (!G) return;
  const p = cur();
  if (diceKey !== p.dice + G.pips) { diceKey = p.dice + G.pips; Board3D.dice.reskin(p.dice, G.pips); }
  Board3D.sync(G);
  $('#pot').textContent = money(G.pot);

  const top = Math.max(1, ...G.players.map(worth));
  $('#players').innerHTML = G.players.map(q => `
    <div class="pl${q === p && !G.over ? ' current' : ''}${q.out ? ' out' : ''}" style="--c:${q.color}">
      <img class="pl-av" src="${q.thumb}" alt="">
      <div class="pl-main">
        <div class="pl-name">${esc(q.name)}${q.bot ? ' <span class="badge">CPU</span>' : Net.mode ? ` <span class="badge">${mine(q) ? 'You' : 'Online'}</span>` : ''}</div>
        <div class="pl-meta">${q.out ? 'Bankrupt' : `${ownedBy(q.id).length} deeds · worth ${money(worth(q))}${q.audit ? ' · in audit' : ''}${q.waivers ? ' · waiver ×' + q.waivers : ''}`}</div>
        <div class="pl-bar"><i style="width:${q.out ? 0 : Math.round(worth(q) / top * 100)}%"></i></div>
        <div class="pl-dots">${ownedBy(q.id).map(i => `<i style="background:${TILES[i].group ? GROUPS[TILES[i].group].color : 'var(--ink)'}"${G.own[i].mort ? ' class="m"' : ''}></i>`).join('')}</div>
      </div>
      <div class="pl-cash">${q.out ? '—' : money(q.cash)}</div>
    </div>`).join('');

  const btn = $('#mainBtn');
  btn.textContent = G.over ? 'Game over' : G.phase === 'end' ? 'End turn' : G.doubles && G.phase === 'roll' ? 'Roll again' : 'Roll';
  btn.disabled = !mine(p) || G.over || G.busy || !!G.prompt || !!G.offer;
  $('#centerMsg').innerHTML = G.over ? '' : `${tag(p)}${!mine(p) ? ' is playing…' : G.phase === 'end' ? ', wrap up your turn.' : ', your roll.'}`;

  renderLog();
  renderActions();
  renderDeed();
  paintModal();
  if (Net.host) Net.sync();
}
let diceKey = '';

// Can player `a` build, mortgage or trade right now?
const canManage = (a = manager()) => !!G && !G.over && !G.offer && !a.bot && a === manager() &&
  (G.prompt ? G.prompt.type !== 'auction' : !G.busy);

function renderActions() {
  const p = cur(), box = $('#actions'), v = promptView();
  if (G.over) box.innerHTML = '<p>The game has ended.</p><button class="btn btn-small" data-act="lobby">Back to lobby</button>';
  else if (v) box.innerHTML = v.side || v.body;
  else if (!mine(p)) box.innerHTML = `<p>${tag(p)} is making moves…</p>`;
  else box.innerHTML = `<p>${G.busy ? 'On the move…' : 'Build, trade or mortgage — then end your turn.'}</p>
      <div class="btn-row"><button class="btn btn-small" data-act="trade"${canManage() ? '' : ' disabled'}>Propose trade</button></div>`;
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
    if (owner && mine(owner) && canManage(owner)) h += manageButtons(i);
  }
  box.innerHTML = h + '</div>';
}
// Floor and mortgage buttons for tile i, for its owner.
function manageButtons(i) {
  const t = TILES[i], o = G.own[i], owner = byId(o.owner);
  let h = '<div class="btn-row">';
  if (t.type === 'prop') {
    h += `<button class="btn btn-small" data-act="build" data-i="${i}"${canBuild(i, owner) ? '' : ' disabled'}>+ Floor (${money(buildCost(i))})</button>`;
    h += `<button class="btn btn-small" data-act="sell" data-i="${i}"${canSell(i) ? '' : ' disabled'}>− Floor (+${money(buildCost(i) / 2)})</button>`;
  }
  h += o.mort
    ? `<button class="btn btn-small" data-act="redeem" data-i="${i}"${owner.cash >= redeemCost(i) ? '' : ' disabled'}>Redeem (${money(redeemCost(i))})</button>`
    : `<button class="btn btn-small" data-act="mortgage" data-i="${i}"${canMortgage(i) ? '' : ' disabled'}>Mortgage (+${money(t.price / 2)})</button>`;
  return h + '</div>';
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
    // prompt.who is the player who must answer; prompt.n tells one question from the next
    G.prompt = Object.assign(prompt, { n: ++G.promptNo, resolve: v => { G.prompt = null; res(v); render(); } });
    render();
  });
}

// Take `amount` from p. `to` is a player, or null for the bank (goes to the Garden fund).
// Returns false if p went bankrupt.
async function charge(p, amount, to) {
  if (p.out) return false;
  if (p.cash < amount) {
    if (p.bot) botRaise(p, amount);
    else if (await ask({ type: 'debt', who: p.id, amount, to: to ? to.id : null }) === 'bankrupt') { bankrupt(p, to); return false; }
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
  G.over = true; G.prompt = null; G.auction = null; G.offer = null; G.winner = w.id;
  log(`🏆 ${tag(w)} owns the skyline!`);
  render();
}

/* ---------------- movement ---------------- */

let hops = 0;
async function step(p, dir) {
  fx('step', hops++);
  p.pos = (p.pos + dir + N) % N;
  if (p.pos === 0 && dir > 0) { p.cash += SALARY; log(`${tag(p)} reaches Payday Plaza: <b>+${money(SALARY)}</b>.`); }
  Board3D.sync(G);
  if (Net.host) Net.sync();
  await sleep(170);
}
async function moveBy(p, n) { hops = 0; for (let k = 0; k < n; k++) await step(p, 1); }
async function moveTo(p, idx) { while (p.pos !== idx) await step(p, 1); focus(p.pos); render(); }
async function moveBack(p, n) { for (let k = 0; k < n; k++) await step(p, -1); }
function toAudit(p) {
  p.pos = AUDIT_POS; p.audit = 3; focus(AUDIT_POS);
  log(`${tag(p)} is hauled into the <b>Audit Office</b>.`);
  render();
}

// Things that are shown or heard but are not part of the game state. The host plays them
// locally and sends them to every guest so all screens see the same thing.
let popTimer, cardTimer;
const FX = {
  dice(vals) {
    Board3D.roll(vals, 1 * SPEED); Sfx.dice();
    const cv = $('#modalDiceCv');
    if (cv._pv) cv._pv.dice.roll(vals, 1 * SPEED);
  },
  step(n) { Sfx.step(n); },
  announce(kicker, title, body, color, ms) {
    const el = $('#tilePop');
    el.style.setProperty('--c', color || 'var(--gold)');
    el.innerHTML = `<small>${kicker}</small><b>${title}</b>${body ? `<p>${body}</p>` : ''}`;
    el.classList.remove('hidden');
    el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
    clearTimeout(popTimer); popTimer = setTimeout(() => el.classList.add('hidden'), ms * SPEED);
  },
  card(deck, text, ms) {
    const el = $('#cardPop');
    el.className = 'card-pop ' + deck;
    el.innerHTML = `<small>${deck === 'fortune' ? 'Fortune' : 'Headline'}</small><p>${esc(text)}</p>`;
    clearTimeout(cardTimer); cardTimer = setTimeout(() => el.classList.add('hidden'), ms * SPEED);
  },
  toast(msg) { toast(msg); }
};
function fx(name, ...args) {
  FX[name](...args);
  if (Net.host) Net.cast({ t: 'fx', name, args });
}
// A toast for one player, wherever they are sitting.
function tell(p, msg) {
  if (mine(p)) toast(msg);
  else if (p.net) Net.sendTo(p.net, { t: 'fx', name: 'toast', args: [msg] });
}

// Short pop-up over the board for tiles that need no decision.
async function announce(kicker, title, body, color, ms = 1500) {
  fx('announce', kicker, title, body, color, ms);
  await sleep(ms);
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
  fx('card', deck, text, 2100);
  await sleep(2100);
}

async function land(p) {
  const i = p.pos, t = TILES[i], o = G.own[i];
  focus(i); render();
  const msg = tileMessage(p, i);
  // a person landing on a property gets a pop-up to answer instead of the passing note
  if (msg && (p.bot || !ownable(t))) await announce(...msg);
  if (ownable(t)) {
    if (o.owner === null) {
      const want = p.bot ? botWantsBuy(p, i) : (await ask({ type: 'buy', who: p.id, i })) === 'buy';
      if (want && p.cash >= t.price) {
        p.cash -= t.price; o.owner = p.id;
        log(`${tag(p)} buys <b>${t.name}</b> for ${money(t.price)}.`);
      } else {
        log(`${tag(p)} sends <b>${t.name}</b> to auction.`);
        await auction(i, p);
      }
    } else if (o.owner === p.id) {
      if (!p.bot) await ask({ type: 'home', who: p.id, i });
    } else if (o.mort) {
      log(`${tag(p)} lands on mortgaged <b>${t.name}</b> — no rent.`);
      if (!p.bot) await ask({ type: 'norent', who: p.id, i });
    } else {
      log(`${tag(p)} lands on <b>${t.name}</b>.`);
      const rent = calcRent(i, G.dice[0] + G.dice[1]);
      if (!p.bot) await ask({ type: 'rent', who: p.id, i, amount: rent });
      await charge(p, rent, byId(o.owner));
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

/* ---------------- pop-ups ---------------- */

const tileHead = i => {
  const t = TILES[i];
  return `<p class="kicker" style="color:${t.group ? GROUPS[t.group].color : 'var(--muted)'}">${t.group ? GROUPS[t.group].name : t.type === 'transit' ? 'Metro line' : 'Utility'}</p><h2>${t.name}</h2>`;
};
const waiting = p => `<p class="hint">Waiting for ${esc(p.name)}…</p>`;
const tradeSide = (t, c) => [t !== null ? TILES[t].name : '', c ? money(c) : ''].filter(Boolean).join(' + ') || 'nothing';

// The pop-up the game is showing right now, worked out from the game state alone so that every
// device draws the same one. Only the player it is addressed to gets the buttons.
//   key  – identifies it, so a closed pop-up stays closed     lock – cannot be closed
//   dice – show dice with this skin                           side – text for the side panel instead of body
//   auto – a notice that closes itself after a moment
function promptView() {
  if (!G) return null;
  if (G.over) {
    const w = byId(G.winner);
    return { key: 'win', lock: true, head: '', body: `<div class="win"><img class="win-av" src="${w.thumb}" alt="">
      <h2>${esc(w.name)} wins!</h2><p>Final worth ${money(worth(w))} with ${ownedBy(w.id).length} deeds.</p>
      <div class="btn-row">${Net.guest ? '' : '<button class="btn btn-go" data-act="rematch">Rematch</button>'}<button class="btn" data-act="lobby">${Net.guest ? 'Leave' : 'Back to lobby'}</button></div></div>` };
  }
  if (G.offer) {
    const o = G.offer, from = byId(o.from), to = byId(o.to);
    return { key: 'p' + o.n, lock: mine(to), head: `<h2>${esc(to.name)}, deal?</h2>`,
      body: `<p>${tag(from)} offers <b>${tradeSide(o.give, o.giveCash)}</b> in exchange for <b>${tradeSide(o.get, o.getCash)}</b>.</p>` +
        (mine(to) ? '<div class="btn-row"><button class="btn btn-go" data-act="trade-yes">Accept</button><button class="btn" data-act="trade-no">Decline</button></div>'
          : waiting(to) + (mine(from) ? '<div class="btn-row"><button class="btn btn-small" data-act="trade-cancel">Withdraw offer</button></div>' : '')) };
  }
  const pr = G.prompt, A = G.auction;
  if (A) {
    const b = byId(A.bidder), t = TILES[A.i], me = !!pr && pr.type === 'auction' && mine(b);
    const bidBtn = n => `<button class="btn btn-go btn-small" data-act="answer" data-v="${n}"${b.cash < A.high + n ? ' disabled' : ''}>Bid ${money(A.high + n)}</button>`;
    return { key: 'p' + A.n, lock: me, head: tileHead(A.i),
      body: `<p>Auction · list price ${money(t.price)}</p>
        <p class="auction-high">${A.leader !== null ? `High bid <b>${money(A.high)}</b> by ${tag(byId(A.leader))}` : 'No bids yet'}</p>
        ${me ? `<p>${tag(b)}, your bid? You have <b>${money(b.cash)}</b>.</p>
          <div class="btn-row">${bidBtn(10)}${bidBtn(50)}${bidBtn(100)}<button class="btn btn-small btn-danger" data-act="answer" data-v="out">Drop out</button></div>`
          : `<p>${tag(b)} is thinking…</p>`}` };
  }
  if (pr) {
    const p = byId(pr.who), me = mine(p), key = 'p' + pr.n, t = TILES[pr.i];
    const ok = label => me ? `<div class="btn-row"><button class="btn btn-go" data-act="answer" data-v="ok">${label}</button></div>` : waiting(p);
    if (pr.type === 'buy') {
      const short = p.cash < t.price;
      return { key, head: tileHead(pr.i), body: `<p>${tag(p)}, this one is unowned. Buy it for <b>${money(t.price)}</b>, or put it up for auction? You have <b>${money(p.cash)}</b>.</p>` +
        (me ? `${short ? '<p class="hint">Short on cash — close this box, mortgage a deed, then buy from the “Your move” panel.</p>' : ''}
          <div class="btn-row"><button class="btn btn-go" data-act="answer" data-v="buy"${short ? ' disabled' : ''}>Buy for ${money(t.price)}</button>
          <button class="btn" data-act="answer" data-v="auction">Auction it</button></div>` : waiting(p)) };
    }
    if (pr.type === 'home') return { key, head: tileHead(pr.i), body: `<p>${tag(p)} owns this one — nothing to pay. ${LEVEL_NAMES[G.own[pr.i].level]}${G.own[pr.i].mort ? ', mortgaged' : ''}.</p>
      ${me ? manageButtons(pr.i) : ''}${ok('Continue')}` };
    if (pr.type === 'norent') return { key, head: tileHead(pr.i), body: `<p>Owned by ${tag(byId(G.own[pr.i].owner))}, but it is mortgaged — no rent is due.</p>${ok('Continue')}` };
    if (pr.type === 'rent') return { key, head: tileHead(pr.i), body: `<p>${tag(p)} landed on a lot owned by ${tag(byId(G.own[pr.i].owner))}.</p>
      <p class="auction-high">Rent due <b>${money(pr.amount)}</b> · you have ${money(p.cash)}</p>${ok('Pay ' + money(pr.amount))}` };
    if (pr.type === 'debt') return { key, head: '<h2>Payment due</h2>', body: `<p class="warn">${esc(p.name)} owes <b>${money(pr.amount)}</b> to ${pr.to !== null ? tag(byId(pr.to)) : 'the bank'} but only holds ${money(p.cash)}.</p>` +
      (me ? `<p class="hint">Close this box and click your tiles to sell floors or mortgage deeds, then settle up from the “Your move” panel.</p>
        <div class="btn-row"><button class="btn btn-go btn-small" data-act="answer" data-v="pay"${p.cash < pr.amount ? ' disabled' : ''}>Pay ${money(pr.amount)}</button>
        <button class="btn btn-small btn-danger" data-act="answer" data-v="bankrupt">Go bankrupt</button></div>` : waiting(p)) };
    if (pr.type === 'audit') return { key, head: '<h2>Audit Office</h2>', body: `<p>${tag(p)} is stuck in the <b>Audit Office</b> — ${p.audit} roll${p.audit > 1 ? 's' : ''} left to throw doubles.</p>` +
      (me ? `<div class="btn-row"><button class="btn btn-small" data-act="answer" data-v="pay"${p.cash < BAIL ? ' disabled' : ''}>Pay ${money(BAIL)}</button>
        ${p.waivers ? '<button class="btn btn-small" data-act="answer" data-v="waiver">Use waiver</button>' : ''}
        <button class="btn btn-go btn-small" data-act="answer" data-v="roll">Roll for doubles</button></div>` : waiting(p)) };
  }
  if (G.phase === 'roll' && (!G.busy || G.rolling)) {
    const p = cur(), me = mine(p), r = G.rolled;
    const label = G.doubles ? 'Doubles — roll again' : p.bot ? 'CPU turn' : me ? 'Your turn' : 'Next up';
    return { key: 'turn' + G.rollNo, dice: p.dice, auto: me && !G.rolling,
      head: `<div class="turn-head" style="--c:${p.color}"><img src="${p.thumb}" alt=""><div><small>${label}</small><h2>${esc(p.name)}</h2></div></div>`,
      body: G.rolling ? `<p class="rolled">${r ? `Rolled <b>${r[0]}</b> + <b>${r[1]}</b> = <b>${r[0] + r[1]}</b>${r[0] === r[1] ? ' — doubles!' : ''}` : 'Rolling…'}</p>`
        : (p.audit ? `<p>Stuck in the Audit Office — ${p.audit} roll${p.audit > 1 ? 's' : ''} left to throw doubles.</p>` : '') +
          (me ? '<p class="rolled">It\'s your turn — roll the dice!</p>' : `<p class="hint">${p.bot ? 'Rolling…' : `Waiting for ${esc(p.name)} to roll…`}</p>`),
      side: G.rolling ? '<p>Rolling…</p>' : me ? `<p>Roll the dice, or manage your deeds first.</p>
        <div class="btn-row"><button class="btn btn-small" data-act="trade">Propose trade</button></div>` : `<p>${tag(p)} is making moves…</p>` };
  }
  return null;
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
  const limit = new Map();
  const step = Math.max(10, Math.round(t.price / 100) * 10);
  const A = g.auction = { n: ++g.promptNo, i, bidder: starter.id, high: 0, leader: null };
  let k = 0;

  while (active.length && !(active.length === 1 && active[0].id === A.leader)) {
    if (G !== g || g.over) return;
    const b = active[k % active.length];
    const watched = active.some(q => !q.bot);
    let bid = 0;
    A.bidder = b.id;
    if (b.bot) {
      if (watched) { render(); await sleep(650); }
      if (!limit.has(b)) limit.set(b, botMaxBid(b, i));
      bid = Math.min(limit.get(b), A.high + step);
      if (bid < A.high + 10) bid = 0;
    } else if (b.cash >= A.high + 10) {
      const n = +(await ask({ type: 'auction', who: b.id, i }));
      if ([10, 50, 100].includes(n) && b.cash >= A.high + n) bid = A.high + n;
    }
    if (G !== g || g.over) return;
    if (bid) { A.high = bid; A.leader = b.id; k++; }
    else active.splice(k % active.length, 1);
  }
  const leader = A.leader === null ? null : byId(A.leader), high = A.high;
  g.auction = null;
  if (leader) {
    leader.cash -= high; g.own[i].owner = leader.id;
    log(`🔨 ${tag(leader)} wins the auction for <b>${t.name}</b> at ${money(high)}.`);
    fx('toast', `${leader.name} wins ${t.name} for ${money(high)}`);
  } else log(`No one bids on <b>${t.name}</b> — it stays unowned.`);
  render();
}

/* ---------------- turn engine ---------------- */

async function startTurn() {
  const p = cur();
  G.phase = 'roll'; G.doubles = 0; G.busy = false; G.rollNo++;      // a new rollNo pops the "your turn" box up
  render();
  if (p.bot) { await sleep(1100); doRoll(); }
}

async function rollDice() {
  const a = 1 + rnd(6), b = 1 + rnd(6);
  G.dice = [a, b];
  G.rolling = true; G.rolled = null; render();
  fx('dice', [a, b]);
  await sleep(1100);
  G.rolled = [a, b]; render();
  await sleep(800);
  G.rolling = false; render();
  return [a, b];
}

async function doRoll() {
  if (!G || G.phase !== 'roll' || G.busy || G.over) return;
  const p = cur();
  G.busy = true; render();

  if (p.audit > 0) {
    const choice = p.bot
      ? (p.waivers ? 'waiver' : p.cash > 500 && G.own.filter((o, i) => ownable(TILES[i]) && o.owner === null).length > 8 ? 'pay' : 'roll')
      : await ask({ type: 'audit', who: p.id });
    if (choice === 'waiver' && p.waivers > 0) { p.waivers--; p.audit = 0; log(`${tag(p)} plays an audit waiver and walks free.`); }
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
  if (again) G.rollNo++;
  render();
  if (p.bot) {
    await sleep(again ? 1100 : 600);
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
  const me = manager(), others = alive().filter(p => p !== me);
  if (!mine(me) || !canManage(me)) return;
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
  if (!$('#trWho')) return null;
  const val = id => $(id).value === '' ? null : +$(id).value;
  return { them: +$('#trWho').value, give: val('#trGive'), get: val('#trGet'), giveCash: +$('#trGiveCash').value, getCash: +$('#trGetCash').value };
}
// Player `a` proposes the deal `d`. `conn` is set when the offer came from another device.
function offerTrade(a, d, conn) {
  const reply = (ok, msg) => conn ? Net.sendTo(conn.peer, { t: 'trade', ok, msg }) : onTradeReply(ok, msg);
  const cash = x => Math.max(0, Math.floor(+x || 0)), deed = x => x === null || x === undefined ? null : +x;
  d = d || {};
  const them = G.players[+d.them];
  if (!them || them === a || them.out) return reply(false, 'Pick someone to trade with.');
  const o = { n: ++G.promptNo, from: a.id, to: them.id, give: deed(d.give), get: deed(d.get), giveCash: cash(d.giveCash), getCash: cash(d.getCash) };
  if (o.give === null && o.get === null && !o.giveCash && !o.getCash) return reply(false, 'Offer something first.');
  if ((o.give !== null && !tradable(a.id).includes(o.give)) || (o.get !== null && !tradable(them.id).includes(o.get))) return reply(false, 'That deed cannot be traded right now.');
  if (o.giveCash > a.cash) return reply(false, "You don't have that much cash.");
  if (o.getCash > them.cash) return reply(false, `${them.name} doesn't have that much cash.`);
  if (them.bot) {
    const gets = (o.give !== null ? tileValue(o.give, them.id, a.id) : 0) + o.giveCash;
    const gives = (o.get !== null ? tileValue(o.get, them.id, a.id) : 0) + o.getCash;
    if (gets < gives * 1.1) return reply(false, `${them.name} says: “Not good enough. Sweeten the deal.”`);
    reply(true, `${them.name} accepts!`);
    return doTrade(o);
  }
  reply(true, '');
  G.offer = o; render();                    // the other player now gets a pop-up to accept or decline
}
function onTradeReply(ok, msg) {
  const box = $('#trResult');
  if (ok) { if (box) { manualModal = null; paintModal(); } if (msg) toast(msg); }
  else if (box) box.innerHTML = `<p class="warn">${esc(msg)}</p>`;
  else toast(msg);
}
function doTrade(o) {
  const me = byId(o.from), them = byId(o.to);
  if (o.give !== null) G.own[o.give].owner = them.id;
  if (o.get !== null) G.own[o.get].owner = me.id;
  me.cash += o.getCash - o.giveCash; them.cash += o.giveCash - o.getCash;
  const side = (t, c) => [t !== null ? `<b>${TILES[t].name}</b>` : '', c ? money(c) : ''].filter(Boolean).join(' + ') || 'nothing';
  log(`🤝 ${tag(me)} trades ${side(o.give, o.giveCash)} to ${tag(them)} for ${side(o.get, o.getCash)}.`);
  G.offer = null; render();
}

/* ---------------- modal ---------------- */

// The modal shows either something this device opened itself (rules, trade form, leave?) or the
// game's current pop-up from promptView().
let manualModal = null, hiddenKey = null, shownHtml = null, autoKey = null, autoDone = null;
function paintModal() {
  let v = manualModal !== null ? { head: '', body: manualModal } : promptView();
  if (v && v.key && v.key === hiddenKey && !v.lock) v = null;
  if (v && v.auto) {
    if (autoDone === v.key) v = null;
    else if (autoKey !== v.key) {
      const key = autoKey = v.key;
      setTimeout(() => { autoDone = key; paintModal(); }, Math.max(300, 2000 * SPEED));
    }
  }
  const m = $('#modal');
  m.classList.toggle('hidden', !v);
  if (!v) { shownHtml = null; return; }
  m.classList.toggle('locked', !!v.lock);
  const html = v.head + '\u0000' + v.body;
  if (html !== shownHtml) { $('#modalHead').innerHTML = v.head; $('#modalBody').innerHTML = v.body; shownHtml = html; }
  $('#modalDice').classList.toggle('hidden', !v.dice);
  if (v.dice) setDicePreview($('#modalDiceCv'), v.dice, G.pips);
}
function openModal(html) { manualModal = html; shownHtml = null; paintModal(); }
function closeModal() {
  if (manualModal !== null) manualModal = null;
  else { const v = promptView(); if (v && v.key && !v.lock) hiddenKey = v.key; }
  paintModal();
}

/* ---------------- playing online ---------------- */

// One device hosts and runs the whole game. Guests connect to it browser-to-browser (WebRTC, via
// PeerJS and its free public matchmaking server), draw the state the host sends and send back
// their clicks. Add ?peer=host:port to the address to use your own PeerServer.
const ROOM_PREFIX = 'property-tycoon-room-';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const Net = {
  mode: null, peer: null, code: '', ready: false, joined: false, status: '', backup: '{}',
  conns: new Map(),                 // host: peer id -> connection
  seats: [null, null, null, null],  // per seat: null (local), 'open' (waiting) or the guest's peer id
  hostConn: null, seat: 0, seen: 0, fail: null,   // guest: connection to the host, and which seat is ours
  last: '',
  get host() { return this.mode === 'host'; },
  get guest() { return this.mode === 'guest'; },
  link() { return location.href.split(/[?#]/)[0] + '?room=' + this.code; },
  opts() {
    const o = QS.get('peer'); if (!o) return {};
    const [host, port] = o.split(':');
    return { host, port: +port || 9000, path: '/', secure: location.protocol === 'https:' };
  },
  errorText(e) {
    return { 'peer-unavailable': 'No open room has that code.', 'browser-incompatible': 'This browser cannot play online.' }[e && e.type]
      || 'Could not reach the online service. Check your connection and try again.';
  },

  /* ----- hosting ----- */
  startHost() {
    this.leave();
    this.mode = 'host'; this.status = 'Opening a room…';
    this.code = Array.from({ length: 5 }, () => CODE_CHARS[rnd(CODE_CHARS.length)]).join('');
    const peer = this.peer = new Peer(ROOM_PREFIX + this.code, this.opts());
    peer.on('open', () => { this.ready = true; renderSetup(); });
    peer.on('connection', c => {
      c.on('data', m => { if (this.peer === peer) this.fromGuest(c, m || {}); });
      c.on('close', () => { if (this.peer === peer) this.drop(c); });
      c.on('error', () => { if (this.peer === peer) this.drop(c); });
    });
    peer.on('disconnected', () => { if (this.peer === peer && !peer.destroyed) peer.reconnect(); });
    peer.on('error', e => {
      if (this.peer !== peer) return;
      if (e.type === 'unavailable-id' && !this.ready) return this.startHost();      // code already in use: pick another
      if (!this.ready) { this.leave(); renderSetup(); toast(this.errorText(e)); }
    });
    if (!this.seats.slice(1, P.count).includes('open')) this.seats[1] = 'open';
    renderSetup();
  },
  fromGuest(c, m) {
    c.seen = Date.now();
    if (m.t === 'bye') return this.drop(c);
    if (m.t === 'hello') {
      if (this.conns.has(c.peer)) return;
      const refuse = msg => { this.say(c, { t: 'bye', msg }); setTimeout(() => c.close(), 500); };
      if (G && !$('#game').classList.contains('hidden')) {        // mid-game: only a seat someone dropped out of
        const p = G.over ? null : G.players.find(q => q.left);
        if (!p) return refuse('That game has already started.');
        p.left = false; p.bot = false; p.net = c.peer;
        this.conns.set(c.peer, c); this.seats[p.id] = c.peer; this.last = '';
        log(`${tag(p)} is back at the table.`);
        return render();
      }
      let i = this.seats.findIndex((x, k) => k > 0 && k < P.count && x === 'open');
      if (i < 0) i = P.seats.findIndex((s, k) => k > 0 && k < P.count && s.bot && !this.seats[k]);
      if (i < 0 && P.count < 4) i = P.count++;
      if (i < 0) return refuse('That table is full.');
      this.conns.set(c.peer, c); this.seats[i] = c.peer;
      const s = P.seats[i]; s.bot = false;
      const name = typeof m.name === 'string' ? m.name.trim().slice(0, 16) : '';
      if (name && !seats().some(o => o !== s && o.name.trim() === name)) s.name = name;      // no two players with one name
      if (PAWNS.some(p => p.id === m.pawn)) s.pawn = m.pawn;
      if (COLORS.includes(m.color)) s.color = m.color;
      if (SKINS.some(k => k.id === m.dice)) s.dice = m.dice;
      toast(`${s.name} joined.`);
      return renderSetup();
    }
    const i = this.seats.indexOf(c.peer);
    if (i < 0) return;
    if (m.t === 'setup' && $('#game').classList.contains('hidden')) {
      const d = m.d || {};
      if (d.name !== undefined) P.seats[i].name = String(m.value || '').slice(0, 16);
      else if (!(d.dir || d.dice || d.color) || !applySetup({ seat: String(i), dir: d.dir, dice: d.dice, color: COLORS.includes(d.color) ? d.color : undefined })) return;
      renderSetup();
    } else if (m.t === 'act' && G) {
      const a = actorFor(m.act);
      if (a && a.net === c.peer) doAct(a, m.act, m.v, m.sel, m.d, c);
    }
  },
  drop(c) {
    if (this.conns.get(c.peer) !== c) return;
    this.conns.delete(c.peer);
    const i = this.seats.indexOf(c.peer);
    const p = G && G.players.find(q => q.net === c.peer);
    if (p && !$('#game').classList.contains('hidden')) { if (i >= 0) this.seats[i] = 'open'; return takeOver(p); }
    if (i >= 0) { this.seats[i] = 'open'; renderSetup(); }
  },
  kick(i) {
    const id = this.seats[i], c = this.conns.get(id);
    this.seats[i] = null;
    if (!c) return;
    this.conns.delete(id);
    this.say(c, { t: 'bye', msg: 'The host gave your seat to someone else.' });
    setTimeout(() => c.close(), 500);
  },
  say(c, m) { try { if (c && c.open) c.send(m); } catch (e) { /* connection is going away */ } },
  sendTo(id, m) { this.say(this.conns.get(id), m); },
  cast(m) { this.conns.forEach(c => this.say(c, m)); },
  lobbyCast() {
    const net = this.seats.map(x => x && x !== 'open' ? 'taken' : x);
    this.conns.forEach((c, id) => this.say(c, { t: 'lobby', you: this.seats.indexOf(id), net, P: { count: P.count, cash: P.cash, pips: P.pips, seats: P.seats } }));
  },
  // send the game to every guest whenever it has changed
  sync() {
    if (!G || !this.conns.size) return;
    const s = JSON.stringify(G, (k, v) => k === 'thumb' || k === 'decks' ? undefined : k === 'net' ? !!v : v);
    if (s === this.last) return;
    this.last = s;
    this.conns.forEach((c, id) => { const p = G.players.find(q => q.net === id); this.say(c, { t: 'state', you: p ? p.id : -1, G: s }); });
  },

  /* ----- joining ----- */
  join(code) {
    code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length !== 5) return toast('Type the 5-character room code.');
    this.leave();
    this.mode = 'guest'; this.code = code; this.status = 'Connecting to room ' + code + '…';
    this.backup = JSON.stringify({ count: P.count, cash: P.cash, pips: P.pips, seats: P.seats });
    const mySeat = P.seats[0];
    const peer = this.peer = new Peer(this.opts());
    const fail = this.fail = msg => { if (this.peer !== peer) return; this.leave(); G = null; GEN++; show('setup'); renderSetup(); paintModal(); openModal(`<h2>Not connected</h2><p>${esc(msg)}</p>`); };
    peer.on('open', () => {
      const c = this.hostConn = peer.connect(ROOM_PREFIX + code, { reliable: true });
      c.on('open', () => this.say(c, { t: 'hello', name: mySeat.name, pawn: mySeat.pawn, color: mySeat.color, dice: mySeat.dice }));
      c.on('data', m => { if (this.peer === peer) { this.seen = Date.now(); this.fromHost(m || {}, fail); } });
      c.on('close', () => fail('The connection to the host was lost.'));
    });
    peer.on('error', e => fail(this.errorText(e)));
    setTimeout(() => { if (this.peer === peer && !this.joined) fail('The room did not answer. Check the code and try again.'); }, 20000);
    renderSetup();
  },
  fromHost(m, fail) {
    if (m.t === 'bye') return fail(m.msg || 'The host closed the room.');
    if (m.t === 'lobby') {
      this.joined = true; this.seat = m.you; this.seats = m.net;
      Object.assign(P, m.P);
      if (G) { G = null; GEN++; manualModal = null; paintModal(); }
      if ($('#setup').classList.contains('hidden')) show('setup');
      renderSetup();
    } else if (m.t === 'state') {
      const g = JSON.parse(m.G);
      g.players.forEach(p => { p.thumb = pawnThumb(p.pawn, p.color); });
      const fresh = !G || G.gid !== g.gid;
      if (!fresh && g.focusN === G.focusN) g.sel = G.sel;      // keep the tile this player is looking at
      this.joined = true; this.seat = m.you; G = g;
      if (fresh) enterGame();
      render();
    } else if (m.t === 'fx' && G && FX[m.name]) FX[m.name](...m.args);
    else if (m.t === 'trade') onTradeReply(m.ok, m.msg);
  },
  send(m) { this.say(this.hostConn, m); },

  leave() {
    if (this.host) this.cast({ t: 'bye', msg: 'The host closed the room.' });
    if (this.guest) { this.send({ t: 'bye' }); Object.assign(P, JSON.parse(this.backup)); }
    const peer = this.peer;
    this.mode = null; this.peer = null; this.hostConn = null; this.ready = false; this.joined = false; this.status = ''; this.last = '';
    this.conns = new Map(); this.seats = [null, null, null, null]; this.seat = 0;
    if (peer) setTimeout(() => peer.destroy(), 300);      // give the goodbye a moment to leave
  }
};
window.addEventListener('pagehide', () => Net.leave());
// Heartbeat: a device that goes silent for 25 seconds is treated as gone.
setInterval(() => {
  const now = Date.now();
  if (Net.host) {
    Net.cast({ t: 'ping' });
    [...Net.conns.values()].forEach(c => { if (now - (c.seen || now) > 25000) { Net.drop(c); try { c.close(); } catch (e) { /* already closed */ } } });
  } else if (Net.guest && Net.joined) {
    Net.send({ t: 'ping' });
    if (now - Net.seen > 25000) Net.fail('The connection to the host was lost.');
  }
}, 4000);

// A guest dropped out mid-game: the CPU plays their seat (they can rejoin with the same code).
function takeOver(p) {
  p.bot = true; p.left = true; p.net = null;
  log(`${tag(p)} lost connection — the CPU takes over.`);
  if (G.over) return render();
  if (G.offer && (G.offer.from === p.id || G.offer.to === p.id)) G.offer = null;
  const pr = G.prompt;
  if (pr && pr.who === p.id) {
    if (pr.type === 'debt') botRaise(p, pr.amount);
    pr.resolve({ buy: botWantsBuy(p, p.pos) ? 'buy' : 'auction', auction: 'out', audit: 'roll', debt: p.cash >= pr.amount ? 'pay' : 'bankrupt' }[pr.type] || 'ok');
  } else if (cur() === p && !G.busy && !pr) {
    if (G.phase === 'roll') doRoll(); else { botManage(p); nextTurn(); }
  }
  render();
}

/* ---------------- global events ---------------- */

const RULES = `<h2>How to play</h2>
<ul>
<li><b>Roll</b> and move clockwise. Passing <b>Payday Plaza</b> pays $${SALARY}.</li>
<li>Land on an unowned lot, Metro line or utility to <b>buy</b> it — or send it to <b>auction</b>, where every player can bid. Land on a rival's and you pay <b>rent</b>.</li>
<li>Own every lot in a colour set to double its rent and start adding <b>floors</b> — four floors, then a <b>Tower</b>. Build evenly across the set.</li>
<li><b>Fortune</b> and <b>Headline</b> cards shake things up. Taxes feed the <b>Garden fund</b>; land on the Rooftop Garden to scoop it.</li>
<li>A <b>Summons</b> (or three doubles in a row) sends you to the <b>Audit Office</b>. Throw doubles, pay $${BAIL} or use a waiver to leave.</li>
<li>Short on cash? Sell floors, <b>mortgage</b> deeds or <b>trade</b> with rivals. If you still can't pay, you're bankrupt.</li>
<li>Last tycoon standing wins.</li>
<li><b>Online:</b> on the piece-picking screen, one player hosts a room and shares the invite link or code. Everyone else joins on their own device. Keep the host's page open — it runs the game.</li>
</ul>`;

// Which player does this action belong to?
function actorFor(act) {
  if (!G) return null;
  if (act === 'answer') return G.prompt ? byId(G.prompt.who) : null;
  if (act === 'trade-yes' || act === 'trade-no') return G.offer ? byId(G.offer.to) : null;
  if (act === 'trade-cancel') return G.offer ? byId(G.offer.from) : null;
  return manager();
}
// Carry out an action for player `a`. Runs on the host (or the only device when playing offline).
function doAct(a, act, v, i, d, conn) {
  if (!G || G.over) return;
  if (act === 'answer') return G.prompt.resolve(v);
  if (act === 'trade-yes') return doTrade(G.offer);
  if (act === 'trade-no' || act === 'trade-cancel') {
    if (act === 'trade-no') tell(byId(G.offer.from), 'Offer declined.');
    G.offer = null; return render();
  }
  if (G.offer) return;
  if (act === 'main') {
    if (a !== cur() || G.busy || G.prompt) return;
    return G.phase === 'roll' ? doRoll() : G.phase === 'end' ? nextTurn() : null;
  }
  if (!canManage(a)) return;
  if (act === 'trade-offer') return offerTrade(a, d, conn);
  i = Math.floor(+i);
  if (!(i >= 0 && i < N) || G.own[i].owner !== a.id) return;
  if (act === 'build' && canBuild(i, a)) build(i, a);
  else if (act === 'sell' && canSell(i)) sellFloor(i, a);
  else if (act === 'mortgage' && canMortgage(i)) mortgage(i, a);
  else if (act === 'redeem' && G.own[i].mort && a.cash >= redeemCost(i)) redeem(i, a);
  render();
}
// A click on this device: guests pass it to the host, everyone else acts on it directly.
function submit(act, v, i, d) {
  if (!G) return;
  if (Net.guest) return Net.send({ t: 'act', act, v, sel: i, d });
  const a = actorFor(act);
  if (mine(a)) doAct(a, act, v, i, d);
}

document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const act = b.dataset.act;
  if (act === 'lobby') return toLobby();
  if (act === 'rematch') return Net.guest ? null : startGame();
  if (!G) return;
  if (act === 'trade') return openTrade();
  if (act === 'trade-send') { const d = readTrade(); return d ? submit('trade-offer', null, null, d) : null; }
  submit(act, b.dataset.v, b.dataset.i !== undefined ? +b.dataset.i : G.sel);
});

$('#mainBtn').addEventListener('click', () => submit('main'));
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
  openModal(`<h2>Leave the table?</h2><p>${Net.host ? 'The game ends for everyone and you go back to the room.' : Net.guest ? 'The CPU will play your seat.' : 'The current game will be lost.'}</p><div class="btn-row"><button class="btn btn-danger" data-act="lobby">Leave</button></div>`);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeModal();
  if (e.code === 'Space' && G && !/INPUT|SELECT|BUTTON|TEXTAREA/.test(e.target.tagName)) { e.preventDefault(); $('#mainBtn').click(); }
});

initLanding();
initSetup();
// an invite link (?room=CODE) goes straight to the table
if (QS.get('room') && typeof Peer !== 'undefined') { show('setup'); renderSetup(); Net.join(QS.get('room')); }
