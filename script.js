'use strict';

/* ============================================================
   Property Tycoon — lobby (profile / pawn / dice) + game engine
   ============================================================ */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => (n < 0 ? '-$' : '$') + Math.abs(Math.round(n));
const rnd = n => Math.floor(Math.random() * n);
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

const QS = new URLSearchParams(location.search);
const SPEED = QS.has('fast') ? 0.02 : 1;   // ?fast speeds animations up
const AUTO = QS.has('auto');               // ?auto lets a bot play your seat
let GEN = 0;                               // bumped when a game is abandoned
const sleep = ms => { const g = GEN; return new Promise(r => setTimeout(() => { if (g === GEN) r(); }, ms * SPEED)); };

/* ---------------- cosmetics ---------------- */

const COLORS = ['#ff5a36', '#2f5bff', '#19c2a8', '#ffc928', '#ff8fc7', '#8b5cf6', '#7bd424', '#ff9f1c'];

const PAWNS = [
  { id: 'crown', name: 'The Crown', d: 'M4 19 3 7l5 4 4-7 4 7 5-4-1 12z' },
  { id: 'rocket', name: 'The Rocket', d: 'M12 2c4 3 5 8 4 13H8C7 10 8 5 12 2zM8 15l-3 4 4-1zM16 15l3 4-4-1zM10.5 18h3L12 22z' },
  { id: 'cat', name: 'The Alley Cat', d: 'M4 3l4 5h8l4-5v10a8 8 0 0 1-16 0z' },
  { id: 'gem', name: 'The Gem', d: 'M6 4h12l4 6-10 11L2 10z' },
  { id: 'bolt', name: 'The Bolt', d: 'M13 2 4 14h6l-1 8 9-12h-6z' },
  { id: 'tower', name: 'The Tower', d: 'M7 22V8l5-5 5 5v14zM10 11h4M10 15h4' },
  { id: 'balloon', name: 'The Balloon', d: 'M12 2a7 8 0 0 1 0 16 7 8 0 0 1 0-16zM10.5 18h3l1 2.5h-5z' },
  { id: 'star', name: 'The Star', d: 'M12 2l3 7 7.5.6-5.7 5 1.8 7.4L12 18l-6.6 4 1.8-7.4-5.7-5L9 9z' },
  { id: 'ghost', name: 'The Ghost', d: 'M5 21V10a7 7 0 0 1 14 0v11l-2.8-2-2.1 2-2.1-2-2.1 2-2.1-2z' },
  { id: 'heart', name: 'The Heart', d: 'M12 21C5 15 2 11 2 7.5A4.5 4.5 0 0 1 12 6a4.5 4.5 0 0 1 10 1.5C22 11 19 15 12 21z' }
];
const pawnSVG = (id, color) => {
  const p = PAWNS.find(x => x.id === id) || PAWNS[0];
  return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${p.d}" fill="${color}" stroke="#17130f" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
};

// avatar = [head, eyes, mouth]
const AVATARS = [[0, 0, 0], [1, 1, 1], [2, 2, 2], [0, 3, 3], [1, 0, 2], [2, 1, 0], [0, 2, 1], [1, 3, 0]];
function avatarSVG(i, color) {
  const [h, e, m] = AVATARS[i % AVATARS.length];
  const head = [
    '<circle cx="32" cy="32" r="26"/>',
    '<rect x="6" y="6" width="52" height="52" rx="15"/>',
    '<path d="M32 4l25 14v28L32 60 7 46V18z"/>'
  ][h];
  const eyes = [
    '<circle cx="23" cy="27" r="3.4"/><circle cx="41" cy="27" r="3.4"/>',
    '<rect x="13" y="21" width="38" height="11" rx="4"/><rect x="29" y="23" width="6" height="3" fill="#fff"/>',
    '<circle cx="23" cy="27" r="3.4"/><path d="M36 27h10" stroke="#17130f" stroke-width="3" stroke-linecap="round" fill="none"/>',
    '<circle cx="23" cy="27" r="6.5" fill="#fff" stroke="#17130f" stroke-width="2"/><circle cx="41" cy="27" r="6.5" fill="#fff" stroke="#17130f" stroke-width="2"/><circle cx="24" cy="28" r="2.6"/><circle cx="42" cy="28" r="2.6"/>'
  ][e];
  const mouth = [
    '<path d="M22 40q10 9 20 0" fill="none" stroke="#17130f" stroke-width="3" stroke-linecap="round"/>',
    '<path d="M24 43h16" fill="none" stroke="#17130f" stroke-width="3" stroke-linecap="round"/>',
    '<path d="M21 39h22a11 11 0 0 1-22 0z" fill="#fff" stroke="#17130f" stroke-width="2.5" stroke-linejoin="round"/>',
    '<circle cx="32" cy="43" r="4.5"/>'
  ][m];
  return `<svg viewBox="0 0 64 64" aria-hidden="true"><g fill="${color}" stroke="#17130f" stroke-width="3" stroke-linejoin="round">${head}</g><g fill="#17130f">${eyes}${mouth}</g></svg>`;
}

const SKINS = [
  { id: 'ivory', name: 'Ivory' }, { id: 'ink', name: 'Ink' }, { id: 'neon', name: 'Neon' },
  { id: 'bubblegum', name: 'Bubblegum' }, { id: 'gold', name: 'Gold bar' }, { id: 'glass', name: 'Sea glass' }
];
const TITLES = ['Rookie Landlord', 'Deed Collector', 'Rent Whisperer', 'Mortgage Magician', 'Corner-Lot Royalty', 'Skyline Baron', 'Brick Billionaire'];
const RIVAL_NAMES = ['Baroness Byte', 'Sir Loin', 'Madame Mortgage'];

/* ---------------- dice ---------------- */

const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const ROT = { 1: [0, 0], 2: [0, -90], 3: [-90, 0], 4: [90, 0], 5: [0, 90], 6: [0, 180] };
function makeDie() {
  const w = document.createElement('div');
  w.className = 'die-wrap';
  w.innerHTML = '<div class="die">' + [1, 2, 3, 4, 5, 6].map(n =>
    `<div class="face f${n}"><span class="pips">${Array.from({ length: 9 }, (_, i) => `<i${PIPS[n].includes(i) ? ' class="on"' : ''}></i>`).join('')}</span><span class="num">${n}</span></div>`
  ).join('') + '</div>';
  w._k = 0;
  setDie(w, 1, false);
  return w;
}
function setDie(w, v, spin) {
  if (spin) w._k += 2;
  const [x, y] = ROT[v];
  w.firstChild.style.transform = `rotateX(${x + 360 * w._k}deg) rotateY(${y - 360 * w._k}deg)`;
}

/* ---------------- lobby state ---------------- */

const DEFAULT_PROFILE = {
  name: 'Player One', title: 0, avatar: 0, color: COLORS[0], pawn: 'crown', dice: 'ivory', pips: 'dots', theme: 'day',
  rivals: 2, cash: 1500,
  rivalCfg: RIVAL_NAMES.map(n => ({ name: n, bot: true, pawn: null }))
};
let P = loadProfile();
function loadProfile() {
  try {
    const s = JSON.parse(localStorage.getItem('pt-profile') || 'null');
    if (s && typeof s === 'object') {
      const p = Object.assign({}, DEFAULT_PROFILE, s);
      if (!Array.isArray(p.rivalCfg) || p.rivalCfg.length !== 3) p.rivalCfg = DEFAULT_PROFILE.rivalCfg;
      return p;
    }
  } catch (e) { /* ignore broken storage */ }
  return JSON.parse(JSON.stringify(DEFAULT_PROFILE));
}
function saveProfile() { try { localStorage.setItem('pt-profile', JSON.stringify(P)); } catch (e) { /* private mode */ } }

const lobbyDice = [makeDie(), makeDie()];

// rivals get the first colours / pawns the player isn't using
function rivalLook() {
  const colors = COLORS.filter(c => c !== P.color);
  const used = new Set([P.pawn]);
  return P.rivalCfg.map((r, i) => {
    let pawn = r.pawn && !used.has(r.pawn) ? r.pawn : PAWNS.find(p => !used.has(p.id)).id;
    used.add(pawn);
    r.pawn = pawn;
    return { color: colors[i], pawn };
  });
}

function renderLobby() {
  document.body.dataset.theme = P.theme;
  document.body.dataset.dice = P.dice;
  document.body.dataset.pips = P.pips;
  $('#themeBtn').textContent = P.theme === 'day' ? 'Night shift' : 'Day shift';

  $('#avatarPick').innerHTML = AVATARS.map((_, i) =>
    `<button type="button" class="pick${i === P.avatar ? ' on' : ''}" data-avatar="${i}" aria-label="Face ${i + 1}">${avatarSVG(i, P.color)}</button>`).join('');
  $('#colorPick').innerHTML = COLORS.map(c =>
    `<button type="button" class="pick swatch${c === P.color ? ' on' : ''}" data-color="${c}" style="background:${c}" aria-label="Colour ${c}"></button>`).join('');
  $('#pawnPick').innerHTML = PAWNS.map(p =>
    `<button type="button" class="pick${p.id === P.pawn ? ' on' : ''}" data-pawn="${p.id}" title="${p.name}">${pawnSVG(p.id, P.color)}</button>`).join('');
  $('#skinPick').innerHTML = SKINS.map(s =>
    `<button type="button" class="pick skin skin-${s.id}${s.id === P.dice ? ' on' : ''}" data-skin="${s.id}"><i></i>${s.name}</button>`).join('');
  $$('#pipPick button').forEach(b => b.classList.toggle('on', b.dataset.pips === P.pips));
  $$('#rivalCount button').forEach(b => b.classList.toggle('on', +b.dataset.n === P.rivals));
  $$('#cashPick button').forEach(b => b.classList.toggle('on', +b.dataset.cash === P.cash));

  $('#pawnBig').innerHTML = pawnSVG(P.pawn, P.color);
  $('#pawnName').textContent = PAWNS.find(p => p.id === P.pawn).name;

  const look = rivalLook();
  $('#rivalList').innerHTML = P.rivalCfg.slice(0, P.rivals).map((r, i) => `
    <div class="rival">
      <button type="button" class="rival-pawn" data-rpawn="${i}" title="Swap pawn">${pawnSVG(look[i].pawn, look[i].color)}</button>
      <input type="text" maxlength="16" value="${esc(r.name)}" data-rname="${i}" aria-label="Rival ${i + 1} name">
      <div class="seg seg-small">
        <button type="button" class="${r.bot ? 'on' : ''}" data-rbot="${i}" data-v="1">CPU</button>
        <button type="button" class="${r.bot ? '' : 'on'}" data-rbot="${i}" data-v="0">Human</button>
      </div>
    </div>`).join('');
  renderLicense();
}

function renderLicense() {
  const name = P.name.trim() || 'Player One';
  let h = 0; for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 9000;
  $('#licNo').textContent = '№ ' + String(h + 1000);
  $('#licName').textContent = name;
  $('#licTitle').textContent = TITLES[P.title];
  $('#licAvatar').innerHTML = avatarSVG(P.avatar, P.color);
  $('#licPawn').innerHTML = pawnSVG(P.pawn, P.color);
  $('#licPawnName').textContent = PAWNS.find(p => p.id === P.pawn).name;
  $('#licDiceName').textContent = SKINS.find(s => s.id === P.dice).name + ' dice';
  $('#license').style.setProperty('--me', P.color);
}

function initLobby() {
  $('#pTitle').innerHTML = TITLES.map((t, i) => `<option value="${i}">${t}</option>`).join('');
  $('#pTitle').value = P.title;
  $('#pName').value = P.name;
  $('#lobbyDice').append(...lobbyDice);
  setDie(lobbyDice[0], 5, false); setDie(lobbyDice[1], 3, false);

  $('#pName').addEventListener('input', e => { P.name = e.target.value; saveProfile(); renderLicense(); });
  $('#pTitle').addEventListener('change', e => { P.title = +e.target.value; saveProfile(); renderLicense(); });
  $('#testRoll').addEventListener('click', () => lobbyDice.forEach(d => setDie(d, 1 + rnd(6), true)));
  $('#startBtn').addEventListener('click', startGame);

  $('#lobby').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const d = b.dataset;
    if (d.avatar !== undefined) P.avatar = +d.avatar;
    else if (d.color) P.color = d.color;
    else if (d.pawn) P.pawn = d.pawn;
    else if (d.skin) P.dice = d.skin;
    else if (d.pips) P.pips = d.pips;
    else if (d.n) P.rivals = +d.n;
    else if (d.cash) P.cash = +d.cash;
    else if (d.rbot !== undefined) P.rivalCfg[+d.rbot].bot = d.v === '1';
    else if (d.rpawn !== undefined) {
      const taken = new Set([P.pawn, ...P.rivalCfg.slice(0, P.rivals).map(r => r.pawn)]);
      const r = P.rivalCfg[+d.rpawn];
      let k = PAWNS.findIndex(p => p.id === r.pawn);
      do { k = (k + 1) % PAWNS.length; } while (taken.has(PAWNS[k].id));
      r.pawn = PAWNS[k].id;
    } else return;
    saveProfile(); renderLobby();
  });
  $('#lobby').addEventListener('input', e => {
    const i = e.target.dataset.rname;
    if (i !== undefined) { P.rivalCfg[+i].name = e.target.value; saveProfile(); }
  });
  renderLobby();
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
  const look = rivalLook();
  const players = [{ name: P.name.trim() || 'Player One', bot: AUTO, color: P.color, pawn: P.pawn, avatar: P.avatar }];
  P.rivalCfg.slice(0, P.rivals).forEach((r, i) => players.push({
    name: r.name.trim() || RIVAL_NAMES[i], bot: r.bot, color: look[i].color, pawn: look[i].pawn, avatar: (P.avatar + i + 1) % AVATARS.length
  }));
  GEN++;
  G = {
    players: players.map((p, id) => Object.assign(p, { id, cash: P.cash, pos: 0, audit: 0, waivers: 0, out: false })),
    own: TILES.map(() => ({ owner: null, level: 0, mort: false })),
    turn: 0, phase: 'roll', doubles: 0, pot: 0, dice: [1, 1], log: [], sel: 0,
    prompt: null, busy: false, over: false,
    decks: { fortune: [], headline: [] }
  };
  $('#lobby').classList.add('hidden');
  $('#game').classList.remove('hidden');
  $('#quitBtn').classList.remove('hidden');
  buildBoard();
  log('The table is set. Everyone starts with <b>' + money(P.cash) + '</b>.');
  window.scrollTo(0, 0);
  startTurn();
}

function toLobby() {
  GEN++; G = null;
  closeModal();
  $('#game').classList.add('hidden');
  $('#lobby').classList.remove('hidden');
  $('#quitBtn').classList.add('hidden');
  renderLobby();
}

/* ---------------- board rendering ---------------- */

const gameDice = [makeDie(), makeDie()];

function buildBoard() {
  const board = $('#board');
  $$('.tile', board).forEach(t => t.remove());
  TILES.forEach((t, i) => {
    const [r, c] = tilePos(i);
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `tile t-${t.type} side-${tileSide(i)}`;
    b.dataset.i = i;
    b.style.gridRow = r + 1; b.style.gridColumn = c + 1;
    if (t.group) b.style.setProperty('--g', GROUPS[t.group].color);
    const glyph = { start: 'GO →', card: t.deck === 'fortune' ? '?' : '!', transit: 'M', utility: t.name === 'Volt Co.' ? 'PWR' : 'H₂O', tax: '%', audit: 'AUDIT', garden: 'REST', summons: 'GO TO AUDIT' }[t.type];
    b.innerHTML = (t.group ? '<span class="band"></span>' : '') +
      (glyph ? `<span class="glyph">${glyph}</span>` : '') +
      `<span class="t-name">${t.name}</span>` +
      (t.price ? `<span class="t-sub">$${t.price}</span>` : t.amount ? `<span class="t-sub">pay $${t.amount}</span>` : t.type === 'start' ? `<span class="t-sub">+$${SALARY}</span>` : '') +
      '<span class="t-own"></span>';
    board.insertBefore(b, board.firstChild);
  });
  $('#diceTray').replaceChildren(...gameDice);
  $('#pawnLayer').innerHTML = G.players.map(p => `<div class="pawn" data-p="${p.id}" title="${esc(p.name)}">${pawnSVG(p.pawn, p.color)}</div>`).join('');
  $('#cardPop').classList.add('hidden');
  render();
}

function placePawns() {
  const groups = {};
  G.players.forEach(p => { if (!p.out) (groups[p.pos] = groups[p.pos] || []).push(p); });
  const OFF = { 1: [[0, 0]], 2: [[-1, 0], [1, 0]], 3: [[-1, -1], [1, -1], [0, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]] };
  G.players.forEach(p => {
    const el = $(`.pawn[data-p="${p.id}"]`);
    if (p.out) { el.classList.add('gone'); return; }
    const [r, c] = tilePos(p.pos);
    const g = groups[p.pos], o = OFF[g.length][g.indexOf(p)];
    el.style.left = (c + 0.5) * 10 + o[0] * 2.1 + '%';
    el.style.top = (r + 0.5) * 10 + o[1] * 2.1 + '%';
    el.classList.toggle('active', p === cur() && !G.over);
  });
}

function render() {
  if (!G) return;
  const p = cur();
  // tiles
  $$('#board .tile').forEach(el => {
    const i = +el.dataset.i, o = G.own[i];
    el.classList.toggle('owned', o.owner !== null);
    el.classList.toggle('mort', o.mort);
    el.classList.toggle('sel', G.sel === i);
    if (o.owner !== null) el.style.setProperty('--own', byId(o.owner).color);
    $('.t-own', el).textContent = o.owner === null ? '' : o.mort ? 'M' : o.level === 5 ? '★' : '▮'.repeat(o.level);
  });
  placePawns();
  $('#pot').textContent = money(G.pot);

  // players
  $('#players').innerHTML = G.players.map(q => `
    <div class="pl${q === p && !G.over ? ' current' : ''}${q.out ? ' out' : ''}" style="--c:${q.color}">
      <span class="pl-av">${avatarSVG(q.avatar, q.color)}</span>
      <div class="pl-main">
        <div class="pl-name">${esc(q.name)} <span class="pl-pawn">${pawnSVG(q.pawn, q.color)}</span>${q.bot ? '<span class="badge">CPU</span>' : ''}</div>
        <div class="pl-meta">${q.out ? 'Bankrupt' : `${ownedBy(q.id).length} deeds · worth ${money(worth(q))}${q.audit ? ' · in audit' : ''}${q.waivers ? ' · waiver ×' + q.waivers : ''}`}</div>
        <div class="pl-dots">${ownedBy(q.id).map(i => `<i style="background:${TILES[i].group ? GROUPS[TILES[i].group].color : 'var(--ink)'}"${G.own[i].mort ? ' class="m"' : ''}></i>`).join('')}</div>
      </div>
      <div class="pl-cash">${q.out ? '—' : money(q.cash)}</div>
    </div>`).join('');

  // main button + message
  const btn = $('#mainBtn');
  const mine = !p.bot && !G.over && !G.busy && !G.prompt;
  btn.textContent = G.over ? 'Game over' : G.phase === 'end' ? 'End turn' : G.doubles && G.phase === 'roll' ? 'Roll again' : 'Roll';
  btn.disabled = !mine;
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
      <button class="btn btn-small" data-act="answer" data-v="pass">Pass</button></div>
      ${p.cash < t.price ? '<p class="hint">Short on cash — mortgage a deed to afford it.</p>' : ''}`;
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
  let h = `<div class="deed" style="--g:${t.group ? GROUPS[t.group].color : 'var(--paper-2)'}"><div class="deed-head"><small>${t.group ? GROUPS[t.group].name : { transit: 'Metro line', utility: 'Utility', card: 'Card', tax: 'Tax', start: 'Corner', audit: 'Corner', garden: 'Corner', summons: 'Corner' }[t.type]}</small><b>${t.name}</b></div>`;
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
  openModal(`<div class="win"><div class="win-av">${avatarSVG(w.avatar, w.color)}</div>
    <h2>${esc(w.name)} wins!</h2><p>Final worth ${money(worth(w))} with ${ownedBy(w.id).length} deeds.</p>
    <div class="btn-row"><button class="btn btn-go" data-act="rematch">Rematch</button><button class="btn" data-act="lobby">Back to lobby</button></div></div>`);
}

/* ---------------- movement ---------------- */

async function step(p, dir) {
  p.pos = (p.pos + dir + N) % N;
  if (p.pos === 0 && dir > 0) { p.cash += SALARY; log(`${tag(p)} reaches Payday Plaza: <b>+${money(SALARY)}</b>.`); }
  placePawns();
  await sleep(170);
}
async function moveBy(p, n) { for (let k = 0; k < n; k++) await step(p, 1); }
async function moveTo(p, idx) { while (p.pos !== idx) await step(p, 1); G.sel = p.pos; render(); }
async function moveBack(p, n) { for (let k = 0; k < n; k++) await step(p, -1); }
function toAudit(p) {
  p.pos = AUDIT_POS; p.audit = 3; G.sel = AUDIT_POS;
  log(`${tag(p)} is hauled into the <b>Audit Office</b>.`);
  render();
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
  if (ownable(t)) {
    if (o.owner === null) {
      const want = p.bot ? botWantsBuy(p, i) : (await ask({ type: 'buy', i })) === 'buy';
      if (want && p.cash >= t.price) {
        p.cash -= t.price; o.owner = p.id;
        log(`${tag(p)} buys <b>${t.name}</b> for ${money(t.price)}.`);
      } else log(`${tag(p)} passes on <b>${t.name}</b>.`);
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

/* ---------------- turn engine ---------------- */

async function startTurn() {
  const p = cur();
  G.phase = 'roll'; G.doubles = 0; G.busy = false;
  render();
  if (p.bot) { await sleep(800); doRoll(); }
}

async function rollDice() {
  const a = 1 + rnd(6), b = 1 + rnd(6);
  G.dice = [a, b];
  setDie(gameDice[0], a, true); setDie(gameDice[1], b, true);
  $('#diceTray').classList.add('rolling');
  await sleep(1000);
  $('#diceTray').classList.remove('rolling');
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
function botManage(p) {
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
function closeModal() { $('#modal').classList.add('hidden'); }

const RULES = `<h2>How to play</h2>
<ul>
<li><b>Roll</b> and move clockwise. Passing <b>Payday Plaza</b> pays $${SALARY}.</li>
<li>Land on an unowned lot, Metro line or utility to <b>buy</b> it. Land on a rival's and you pay <b>rent</b>.</li>
<li>Own every lot in a colour set to double its rent and start adding <b>floors</b> — four floors, then a <b>Tower</b>. Build evenly across the set.</li>
<li><b>Fortune</b> and <b>Headline</b> cards shake things up. Taxes feed the <b>Garden fund</b>; land on the Rooftop Garden to scoop it.</li>
<li>A <b>Summons</b> (or three doubles in a row) sends you to the <b>Audit Office</b>. Throw doubles, pay $${BAIL} or use a waiver to leave.</li>
<li>Short on cash? Sell floors, <b>mortgage</b> deeds or <b>trade</b> with rivals. If you still can't pay, you're bankrupt.</li>
<li>Last tycoon standing wins.</li>
</ul>`;

document.addEventListener('click', e => {
  const tile = e.target.closest('.tile');
  if (tile && G) { G.sel = +tile.dataset.i; render(); return; }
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
$('#modalClose').addEventListener('click', closeModal);
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
$('#themeBtn').addEventListener('click', () => { P.theme = P.theme === 'day' ? 'night' : 'day'; saveProfile(); document.body.dataset.theme = P.theme; $('#themeBtn').textContent = P.theme === 'day' ? 'Night shift' : 'Day shift'; });
$('#quitBtn').addEventListener('click', () => {
  openModal('<h2>Leave the table?</h2><p>The current game will be lost.</p><div class="btn-row"><button class="btn btn-danger" data-act="lobby">Leave</button></div>');
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeModal();
  if (e.code === 'Space' && G && !/INPUT|SELECT|BUTTON|TEXTAREA/.test(e.target.tagName)) { e.preventDefault(); $('#mainBtn').click(); }
});

initLobby();
