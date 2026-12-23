import { kadrum } from './kadrum.min.js';
import { W, H, RAIL, SIDE, MOUTH, MALLET, DISC, TOKEN_R, GATE_HALF, GATE_OFFSET, paintRink, paintPlay } from './rink.js';

const k = kadrum({ id: 'rink-rivals', optional: ['storage'] });
const $ = (id) => document.getElementById(id);
const canvas = $('game');
const ctx = canvas.getContext('2d');
const table = canvas.parentElement;
const stage = table.parentElement;
const arena = stage.parentElement;
const overlay = $('overlay');
const action = $('action');
const alternate = $('alternate');
const stakes = $('stakes');
const pauseButton = $('pause');
const soundButton = $('sound');
const callout = $('callout');
const tip = $('tip');
const ladderEl = $('ladder');
const shopEl = $('shop');
const rivalNameEl = $('rival-name');
const announcement = $('announcement');

const MID = W / 2, CENTER = H / 2;
const TOP_POST = CENTER - MOUTH, BOTTOM_POST = CENTER + MOUTH;
const STEP = 1 / 240, WIN = 7;
const GIANT_RADIUS = 44, SHRINK_RADIUS = 19, EFFECT_DURATION = 7.5;
const GATE_DURATION = 8.5, CURVE_DURATION = 10;
const POWER_TYPES = ['split', 'wall', 'giant', 'curve', 'shrink'];
const POWER_LABELS = {
  split:  { text: 'TWIN PUCKS!', color: '#dca028' },
  wall:   { text: 'GOAL GATE!',  color: '#6ba7c9' },
  giant:  { text: 'BIG STRIKER!',color: '#8ab852' },
  curve:  { text: 'CURVE SHOT!', color: '#d46b8e' },
  shrink: { text: 'SHRINK RIVAL!', color: '#e66c45' },
};

// 5-Rival Tabletop Circuit — each rival has a distinct AI style AND signature table arena!
const RIVALS = [
  { id: 0, name: 'Rusty',   tag: 'Clean table · Classic',      color: '#167a6e', hi: '#d7efe7', speed: 305, homeX: 186, tokenGreed: 0.25, bankBias: 0.2,  aggro: 0.45, bumpers: false, fastTokens: false, slick: false, clutchAt: 10 },
  { id: 1, name: 'Brass',   tag: 'Twin Brass Bumpers',         color: '#2c5a7a', hi: '#d4e8f5', speed: 338, homeX: 118, tokenGreed: 0.15, bankBias: 0.35, aggro: 0.25, bumpers: true,  fastTokens: false, slick: false, clutchAt: 10 },
  { id: 2, name: 'Pinball', tag: 'Token Rain · Fast Chaos',    color: '#5a7a32', hi: '#dfecc6', speed: 372, homeX: 255, tokenGreed: 0.80, bankBias: 0.45, aggro: 0.85, bumpers: false, fastTokens: true,  slick: false, clutchAt: 10 },
  { id: 3, name: 'Velvet',  tag: 'Slick Ice · Heavy Spin',     color: '#7c2b50', hi: '#f4d4e3', speed: 392, homeX: 196, tokenGreed: 0.55, bankBias: 0.85, aggro: 0.62, bumpers: false, fastTokens: false, slick: true,  clutchAt: 9 },
  { id: 4, name: 'Duke',    tag: 'Bumpers + 8-Hit 2× Clutch',  color: '#3f2e24', hi: '#f2ddae', speed: 422, homeX: 205, tokenGreed: 0.65, bankBias: 0.72, aggro: 0.78, bumpers: true,  fastTokens: true,  slick: true,  clutchAt: 8 },
];

const clamp = (n, low, high) => Math.max(low, Math.min(high, n));

const players = [
  {
    name: 'Rusty',
    color: '#167a6e',
    hi: '#d7efe7',
    controls: ['KeyA', 'KeyD', 'KeyW', 'KeyS'],
    output: $('ice-score'),
    radius: MALLET,
    giantTimer: 0, giantMax: EFFECT_DURATION,
    shrinkTimer: 0, shrinkMax: EFFECT_DURATION,
    curveCharges: 0, curveTimer: 0,
    gate: null,
  },
  {
    name: 'Ember',
    color: '#c93e22',
    hi: '#fce4ce',
    controls: ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'],
    output: $('ember-score'),
    radius: MALLET,
    giantTimer: 0, giantMax: EFFECT_DURATION,
    shrinkTimer: 0, shrinkMax: EFFECT_DURATION,
    curveCharges: 0, curveTimer: 0,
    gate: null,
  },
];

let pucks = [];
let token = null;
let bumpers = [];
let tokenCooldown = 1.8;
let lastTokenType = '';
let tokenLaneFlip = 1;
const particles = [];
const rings = [];

const keys = new Set();
const movement = new Set(players.flatMap((p) => p.controls));
let mode = 'title', winner = null, active = false;
let solo = true, rally = 0, longest = 0, streak = 0;
let rivalIdx = 0;
let beaten = [false, false, false, false, false];
const records = { solo: 0, duel: 0, streak: 0 };
const RINK_UPGRADES = [
  {
    id: 'power', name: 'Lead Core', base: 20, rate: 1.55, tip: 'Weighted striker for heavier slapshots',
    svg: '<svg viewBox="0 0 26 20" aria-hidden="true"><path d="M9 5h8l3 12H6Z" fill="#d5a13d" stroke="#221712" stroke-width="1.8" stroke-linejoin="round"/><path d="M10 5a3 3 0 0 1 6 0" fill="none" stroke="#f3ebd7" stroke-width="1.8"/></svg>',
  },
  {
    id: 'size', name: 'Wide Felt', base: 25, rate: 1.58, tip: 'Wider custom-cut striker base',
    svg: '<svg viewBox="0 0 26 20" aria-hidden="true"><ellipse cx="13" cy="12" rx="10" ry="6" fill="#f3ebd7" stroke="#221712" stroke-width="1.8"/><ellipse cx="13" cy="10" rx="7" ry="4" fill="#c93e22" stroke="#221712" stroke-width="1.6"/><circle cx="13" cy="9" r="2.2" fill="#fce4ce"/></svg>',
  },
  {
    id: 'luck', name: 'Table Wax', base: 20, rate: 1.55, tip: 'Faster table tokens & longer buffs',
    svg: '<svg viewBox="0 0 26 20" aria-hidden="true"><rect x="4" y="6" width="18" height="10" rx="4" fill="#d5a13d" stroke="#221712" stroke-width="1.8"/><path d="M8 11h10M18 3l2-1M21 5l2 1" stroke="#f3ebd7" stroke-width="1.6" stroke-linecap="round"/></svg>',
  },
];
const rinkCost = (u, lv) => Math.round(u.base * (u.rate ** (lv - 1)));
const shop = { coins: 0, power: 1, size: 1, luck: 1 };
let matchCoins = 0;

function baseMallet(index) {
  return solo && index === 1 ? MALLET + Math.min(18, (shop.size - 1) * 2.2) : MALLET;
}
function effectDur(index) {
  return solo && index === 1 ? EFFECT_DURATION + Math.min(8, (shop.luck - 1) * 1.1) : EFFECT_DURATION;
}
function gateDur(index) {
  return solo && index === 1 ? GATE_DURATION + Math.min(8, (shop.luck - 1) * 1.1) : GATE_DURATION;
}

function loadProgress() {
  for (const key of Object.keys(records)) {
    try { records[key] = Number(localStorage.getItem(`rink-rivals.v2.${key}`)) || 0; } catch { /* Optional */ }
  }
  try {
    const b = JSON.parse(localStorage.getItem('rink-rivals.v3.beaten') || 'null');
    if (Array.isArray(b)) for (let i = 0; i < 5; i++) beaten[i] = !!b[i];
  } catch { /* Optional */ }
  try {
    const s = JSON.parse(localStorage.getItem('rink-rivals.v4.shop') || 'null');
    if (s && typeof s === 'object') {
      const cl = (v) => Number.isSafeInteger(v) && v >= 1 ? v : 1;
      shop.coins = Number.isSafeInteger(s.coins) && s.coins >= 0 ? s.coins : 0;
      shop.power = cl(s.power);
      shop.size = cl(s.size);
      shop.luck = cl(s.luck);
    }
  } catch { /* Optional */ }
  const firstUnbeaten = beaten.findIndex((v) => !v);
  rivalIdx = firstUnbeaten >= 0 ? firstUnbeaten : 4;
}
function saveProgress() {
  try {
    localStorage.setItem('rink-rivals.v3.beaten', JSON.stringify(beaten));
    localStorage.setItem('rink-rivals.v4.shop', JSON.stringify(shop));
    for (const key of Object.keys(records)) localStorage.setItem(`rink-rivals.v2.${key}`, String(records[key]));
  } catch { /* Optional */ }
}
loadProgress();

let thinkTime = 0, targetX = 0, targetY = 0;
const touchScreen = matchMedia('(pointer: coarse)');
let localPause = false, hostPause = false, hostMuted = false;
let soundOff = false;
try { soundOff = localStorage.getItem('rink-rivals.sound') === 'off'; } catch { /* Optional */ }
let serveTime = 0, serveSide = 1, serveAngle = 0, serveSpeed = 0, hitCooldown = 0;
let calloutTimer = 0, clutchAnnounced = false;
let hitStop = 0, shakeTime = 0, shakeMag = 0, goalFlash = 0, goalSide = 1;
let elapsed = 0;
let portrait = false, accumulator = 0;
let padCool = 0, padSelIdx = -1;
const padPrev = new Set();
const padAxes = [{ x: 0, y: 0 }, { x: 0, y: 0 }];
function connectedPads() {
  try { return [...(navigator.getGamepads?.() || [])].filter((p) => p?.connected); }
  catch { return []; }
}
function padEdge(p, idx) {
  const down = !!p.buttons[idx]?.pressed, was = padPrev.has(idx);
  if (down) padPrev.add(idx); else padPrev.delete(idx);
  return down && !was;
}
function setOverlaySel(idx) {
  for (const b of overlay.querySelectorAll('.pad-sel')) b.classList.remove('pad-sel');
  const btns = [...overlay.querySelectorAll('button:not([hidden]):not([disabled])')];
  if (!btns.length) { padSelIdx = -1; return null; }
  padSelIdx = ((idx % btns.length) + btns.length) % btns.length;
  const b = btns[padSelIdx];
  b.classList.add('pad-sel');
  b.focus({ preventScroll: true });
  return b;
}
function pollPads(dt) {
  const pads = connectedPads();
  if (!pads.length) {
    padAxes[0].x = padAxes[0].y = padAxes[1].x = padAxes[1].y = 0;
    padPrev.clear();
    return;
  }
  padCool = Math.max(0, padCool - dt);
  const p0 = pads[0];
  const dz = (v) => (Math.abs(v || 0) > 0.14 ? Math.sign(v) * (0.32 + 0.68 * Math.min(1, (Math.abs(v) - 0.14) / 0.86)) : 0);
  // Pad 0 steers Ember (players[1])
  padAxes[1].x = p0.buttons[14]?.pressed ? -1 : p0.buttons[15]?.pressed ? 1 : dz(p0.axes[0]);
  padAxes[1].y = p0.buttons[12]?.pressed ? -1 : p0.buttons[13]?.pressed ? 1 : dz(p0.axes[1]);
  // In 2P couch mode: Pad 1 steers Ice (players[0]), or Pad 0 Right Stick if only 1 controller is connected!
  if (pads[1]) {
    const p1 = pads[1];
    padAxes[0].x = p1.buttons[14]?.pressed ? -1 : p1.buttons[15]?.pressed ? 1 : dz(p1.axes[0]);
    padAxes[0].y = p1.buttons[12]?.pressed ? -1 : p1.buttons[13]?.pressed ? 1 : dz(p1.axes[1]);
  } else {
    padAxes[0].x = dz(p0.axes[2]);
    padAxes[0].y = dz(p0.axes[3]);
  }

  const aHit = padEdge(p0, 0);
  const bHit = padEdge(p0, 1);
  const startHit = padEdge(p0, 9);
  if (startHit && mode === 'match') { togglePause(); return; }
  if (active) {
    if (Math.hypot(padAxes[1].x, padAxes[1].y) > 0.14 && players[1].pointer?.id === 'hover') players[1].pointer = null;
    return;
  }
  if (!overlay.hidden) {
    const btns = [...overlay.querySelectorAll('button:not([hidden]):not([disabled])')];
    if (!overlay.querySelector('.pad-sel') && btns.length) {
      const def = btns.indexOf(action);
      setOverlaySel(padSelIdx >= 0 && padSelIdx < btns.length ? padSelIdx : (def >= 0 ? def : 0));
    }
    const dir = (padAxes[1].x > 0.42 || padAxes[1].y > 0.42) ? 1 : (padAxes[1].x < -0.42 || padAxes[1].y < -0.42) ? -1 : 0;
    if (dir && padCool <= 0 && btns.length) {
      const cur = btns.findIndex((b) => b.classList.contains('pad-sel'));
      setOverlaySel((cur < 0 ? 0 : cur) + dir);
      padCool = 0.17;
    }
    if (aHit) {
      const sel = overlay.querySelector('.pad-sel');
      if (sel && !sel.disabled) sel.click();
      else primary();
    } else if (bHit && localPause) {
      togglePause();
    }
  }
}
const background = document.createElement('canvas');

function applyRivalVisuals() {
  const rv = solo ? activeRival() : { name: 'Ice', color: '#167a6e', hi: '#d7efe7' };
  players[0].name = rv.name;
  players[0].color = rv.color;
  players[0].hi = rv.hi;
  rivalNameEl.textContent = rv.name;
}

function renderLadder() {
  if (!ladderEl) return;
  ladderEl.replaceChildren();
  RIVALS.forEach((rv, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'rival-pill' + (rivalIdx === i ? ' active' : '') + (beaten[i] ? ' beaten' : '');
    btn.innerHTML = `<i style="background:${rv.color}"></i><span>${rv.name}</span><b>${beaten[i] ? '★' : `#${i + 1}`}</b>`;
    btn.onclick = (e) => {
      e.stopPropagation();
      rivalIdx = i;
      solo = true;
      applyRivalVisuals();
      renderLadder();
      if (mode === 'title') $('message').textContent = `${rv.name} · ${rv.tag}.\n${controls()}`;
    };
    ladderEl.append(btn);
  });
}

function renderShop() {
  if (!shopEl) return;
  shopEl.replaceChildren();
  const bank = document.createElement('span');
  bank.className = 'shop-coins';
  bank.textContent = `${shop.coins} BRASS`;
  shopEl.append(bank);
  for (const u of RINK_UPGRADES) {
    const lv = shop[u.id];
    const cost = rinkCost(u, lv);
    const can = shop.coins >= cost;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'shop-btn' + (can ? ' can' : '');
    btn.title = u.tip;
    btn.disabled = !can;
    btn.innerHTML = `${u.svg}<span>${u.name}</span><span class="dots">Lv.${lv}</span><small>${cost}B</small>`;
    btn.onclick = (e) => {
      e.stopPropagation();
      if (!can) return;
      unlockAudio();
      shop.coins -= cost;
      shop[u.id] = lv + 1;
      players[1].radius = baseMallet(1);
      saveProgress();
      playPowerChime();
      renderShop();
    };
    shopEl.append(btn);
  }
}

function makePuck(x = MID, y = CENTER, vx = 0, vy = 0, extra = false, lastOwner = -1) {
  const trail = new Float32Array(26);
  for (let i = 0; i < trail.length; i += 2) { trail[i] = x; trail[i + 1] = y; }
  return {
    x, y, vx, vy, trail, head: 0, sample: 0,
    accent: lastOwner >= 0 ? players[lastOwner].color : '#d5a13d',
    lastOwner, extra, spin: 0, spinAngle: 0, stalled: 0,
  };
}

function clearPowerUps() {
  token = null;
  tokenCooldown = Math.max(0.8, 1.8 - (solo ? (shop.luck - 1) * 0.2 : 0));
  for (let i = 0; i < players.length; i++) {
    const p = players[i];
    p.radius = baseMallet(i);
    p.giantTimer = 0;
    p.shrinkTimer = 0;
    p.curveCharges = 0;
    p.curveTimer = 0;
    p.gate = null;
  }
}

function resetPositions() {
  for (let i = 0; i < players.length; i++) {
    const p = players[i];
    p.x = i ? W - 182 : 182;
    p.y = CENTER;
    p.vx = p.vy = 0;
    p.inContact = new WeakSet();
  }
  placePuck();
}

function placePuck() {
  pucks = [makePuck(MID, CENTER, 0, 0, false, -1)];
  thinkTime = 0;
  clutchAnnounced = false;
}

function showCallout(text, color = '#d5a13d', duration = 1.25) {
  callout.textContent = text;
  callout.style.setProperty('--accent', color);
  calloutTimer = duration;
  callout.hidden = !active;
}

function spawnRing(x, y, start, grow, color, life = 0.24, weight = 3) {
  rings.push({ x, y, start, grow, color, life, max: life, weight });
}

function spawnParticles(x, y, count, colors, speedMin = 60, speedMax = 240, shape = 'dot', sizeMin = 2.2, sizeMax = 4.6) {
  for (let i = 0; i < count; i++) {
    if (particles.length > 90) particles.shift();
    const a = Math.random() * Math.PI * 2;
    const spd = speedMin + Math.random() * (speedMax - speedMin);
    const life = 0.22 + Math.random() * 0.36;
    particles.push({
      x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, life, max: life,
      color: colors[i % colors.length], size: sizeMin + Math.random() * (sizeMax - sizeMin),
      shape, rot: Math.random() * Math.PI, vrot: (Math.random() - 0.5) * 12,
    });
  }
}

function addShake(mag, duration = 0.14) {
  shakeMag = Math.max(shakeMag, mag);
  shakeTime = Math.max(shakeTime, duration);
}

function controls() {
  const ember = portrait ? 'bottom' : 'right';
  const ice = portrait ? 'top' : 'left';
  if (touchScreen.matches) {
    return solo ? `Drag Ember on the ${ember} half.` : `Ember: ${ember} half · Ice: ${ice} half.`;
  }
  return solo ? `Drag or Arrows to steer Ember.` : `Ember: Arrows · Ice: WASD.`;
}

const RINK_TAUNTS = ['BET YOU CAN\'T.', 'STEP UP.', 'NO MERCY.', 'BRING IT.'];
const WIN_TAUNTS = ['LUCKY SHOT.', 'STILL STANDING?', 'NEXT CHALLENGER.', 'KEEP GOING.'];
const LOSE_TAUNTS = ['OWNED.', 'TOO SLOW.', 'WIDE OPEN.', 'TRY AGAIN.'];
let endlessBout = 0;

function activeRival() {
  if (!solo) return RIVALS[0];
  const base = RIVALS[rivalIdx];
  if (endlessBout <= 0) return base;
  // Infinite King-of-the-Table escalation past Duke (Bout 6, 7, 8... ∞)!
  return {
    ...base,
    name: `DUKE +${endlessBout}`,
    tag: `ENDLESS BOUT #${5 + endlessBout}`,
    speed: Math.min(540, base.speed + endlessBout * 18),
    bumpers: true,
    fastTokens: true,
    slick: true,
    clutchAt: Math.max(5, 8 - Math.floor(endlessBout / 2)),
  };
}
function isClutchRally() { return rally >= activeRival().clutchAt; }

function showStakes() {
  const final = mode === 'over';
  const clutch = mode === 'match' && isClutchRally();
  const matchPoint = !final && !clutch && players.some((p) => p.score >= WIN - 1);
  stakes.parentElement.classList.toggle('match-point', matchPoint);
  stakes.parentElement.classList.toggle('clutch', clutch);
  stakes.textContent = final ? 'FINAL' : clutch ? '2× CLUTCH!' : matchPoint ? 'MATCH POINT' : 'FIRST TO 7';
}

function clearInputs() {
  keys.clear();
  for (const p of players) p.pointer = null;
}

function refresh() {
  const playing = mode === 'match' && !localPause && !hostPause;
  if (playing !== active) {
    active = playing;
    accumulator = 0;
    if (active) {
      lastFrame = 0;
      frameId = requestAnimationFrame(frame);
      k.gameplayStart();
    } else {
      cancelAnimationFrame(frameId);
      clearInputs();
      k.gameplayStop();
    }
  }
  pauseButton.disabled = mode !== 'match' || hostPause;
  pauseButton.setAttribute('aria-label', localPause ? 'Resume match' : 'Pause match');
  pauseButton.classList.toggle('paused', localPause);
  updateVolume();
  overlay.hidden = playing;
  callout.hidden = !playing || (serveTime <= 0 && calloutTimer <= 0);
  if (playing) return;

  const end = mode === 'over';
  const title = mode === 'title';
  const emberWonSolo = end && solo && winner === players[1];
  const hasNextRival = emberWonSolo && rivalIdx < RIVALS.length - 1;
  const allBeaten = beaten.every(Boolean);

  $('stamp').toggleAttribute('hidden', !end);
  if (end) $('stamp').style.color = winner.color;
  ladderEl.hidden = !title && !end;
  shopEl.hidden = !title && !end;
  if (!ladderEl.hidden) renderLadder();
  if (!shopEl.hidden) renderShop();

  if (title) {
    const rv = activeRival();
    $('headline').textContent = allBeaten ? `STREAK ${streak || 0}` : 'RINK RIVALS';
    $('message').textContent = hostPause ? 'PAUSED' : RINK_TAUNTS[Math.floor(Math.random() * RINK_TAUNTS.length)];
    action.textContent = `VS ${rv.name.toUpperCase()}`;
    alternate.textContent = '2P';
  } else if (end) {
    const wonSolo = solo && winner === players[1];
    $('headline').textContent = wonSolo
      ? WIN_TAUNTS[Math.floor(Math.random() * WIN_TAUNTS.length)]
      : LOSE_TAUNTS[Math.floor(Math.random() * LOSE_TAUNTS.length)];
    $('message').textContent = solo
      ? `+${matchCoins} BRASS · STREAK ${streak} · BEST ${records.streak}`
      : `${winner.name.toUpperCase()} WINS · RALLY ${longest}`;
    action.textContent = wonSolo
      ? (rivalIdx < RIVALS.length - 1 ? `NEXT: ${RIVALS[rivalIdx + 1].name.toUpperCase()}` : `BOUT #${6 + endlessBout}`)
      : 'REMATCH';
    alternate.textContent = 'MENU';
  } else {
    $('headline').textContent = 'PAUSED';
    $('message').textContent = '';
    action.textContent = 'RESUME';
    alternate.textContent = 'MENU';
  }
  tip.hidden = true;
  alternate.disabled = action.disabled = hostPause;
}

function queueServe(side, delay, label, color = '#d5a13d', speed = 325) {
  placePuck();
  rally = 0;
  serveSide = side;
  serveTime = delay;
  serveAngle = (Math.random() < 0.5 ? -1 : 1) * (0.18 + Math.random() * 0.24);
  serveSpeed = speed;
  token = null;
  const luckCut = solo ? (shop.luck - 1) * 0.25 : 0;
  tokenCooldown = Math.max(0.75, (activeRival().fastTokens ? 1.2 : 1.8) - luckCut);
  showStakes();
  showCallout(label, color, delay + 0.15);
}

function newMatch(single, nextMode) {
  mode = nextMode;
  solo = single;
  matchCoins = 0;
  applyRivalVisuals();
  rally = longest = serveTime = calloutTimer = hitStop = shakeTime = goalFlash = 0;
  particles.length = 0;
  rings.length = 0;
  bumpers = activeRival().bumpers
    ? [{ x: MID, y: SIDE + 92, r: 22, hit: 0 }, { x: MID, y: H - SIDE - 92, r: 22, hit: 0 }]
    : [];
  clearPowerUps();
  for (const p of players) p.output.value = p.score = 0;
  resetPositions();
  showStakes();
}

function primary(single = solo) {
  if (hostPause) return;
  unlockAudio();
  localPause = false;
  if (mode === 'over' && solo && winner === players[1]) {
    if (rivalIdx < RIVALS.length - 1) rivalIdx++;
    else endlessBout++;
  } else if (mode === 'over' && solo && winner !== players[1]) {
    endlessBout = 0;
  }
  if (mode !== 'match') {
    newMatch(single, 'match');
    announcement.textContent = 'Match started. First to seven goals wins.';
    queueServe(solo || Math.random() < 0.5 ? 1 : -1, 1.0, solo ? `VS ${RIVALS[rivalIdx].name.toUpperCase()}` : 'PUCK DROP', '#d5a13d');
    playServeChime();
  }
  refresh();
}

function goal(index) {
  const p = players[index];
  const pts = isClutchRally() ? 2 : 1;
  p.score = Math.min(WIN, p.score + pts);
  p.output.value = p.score;
  let goalCoin = 0;
  if (solo && index === 1) {
    goalCoin = pts > 1 ? 12 : 5;
    matchCoins += goalCoin;
    shop.coins += goalCoin;
  }
  const gx = index === 1 ? RAIL + 10 : W - RAIL - 10;
  goalFlash = 1;
  goalSide = index;
  hitStop = 0.085;
  spawnParticles(gx, CENTER, pts > 1 ? 38 : 26, [p.color, '#d5a13d', '#f3ebd7', '#221712'], 90, 360, 'rect', 3.5, 6.8);
  spawnRing(gx, CENTER, 18, pts > 1 ? 160 : 130, pts > 1 ? '#d5a13d' : p.color, 0.38, 4.5);
  addShake(pts > 1 ? 8 : 6, 0.24);
  clearPowerUps();

  if (p.score >= WIN) {
    winner = p;
    const key = solo ? 'solo' : 'duel';
    if (longest > records[key]) records[key] = longest;
    if (solo) {
      if (index === 1) {
        const winBonus = 25 + (rivalIdx + endlessBout) * 6;
        matchCoins += winBonus;
        shop.coins += winBonus;
        beaten[rivalIdx] = true;
        streak++;
        if (streak > records.streak) records.streak = streak;
      } else {
        streak = 0;
      }
    }
    saveProgress();
    mode = 'over';
    showStakes();
    announcement.textContent = `${p.name} wins. ${players[0].name} ${players[0].score}, Ember ${players[1].score}.`;
    refresh();
    k.complete({ winner: p.name, score: p.score, ice: players[0].score, ember: players[1].score });
    playVictoryHorn();
    return;
  }
  if (goalCoin) saveProgress();
  announcement.textContent = `${p.name} scores${pts > 1 ? ' two clutch points' : ''}.`;
  playGoalHorn();
  const coinTag = goalCoin ? ` +${goalCoin}B` : '';
  const label = pts > 1 ? `2× CLUTCH · ${p.name.toUpperCase()}!${coinTag}` : `${p.name.toUpperCase()} SCORES${coinTag}`;
  queueServe(index === 0 ? 1 : -1, 1.05, label, pts > 1 ? '#d5a13d' : p.color);
}

function spawnToken() {
  const pool = POWER_TYPES.filter((t) => t !== lastTokenType && !(t === 'split' && pucks.length > 1));
  const type = pool[Math.floor(Math.random() * pool.length)];
  lastTokenType = type;

  tokenLaneFlip = -tokenLaneFlip;
  const xOffset = (Math.random() - 0.5) * 200;
  const yLane = CENTER + tokenLaneFlip * (70 + Math.random() * 90);
  const x = clamp(MID + xOffset, 270, W - 270);
  const y = clamp(yLane, SIDE + 68, H - SIDE - 68);

  token = { x, y, type, warmup: 0.65, ttl: 12.5 };
  tone(740, 0.06, 0.035, 920, 'triangle');
}

function claimToken(puck) {
  if (!token) return;
  const ownerIndex = puck.lastOwner >= 0 ? puck.lastOwner : (puck.vx >= 0 ? 0 : 1);
  const owner = players[ownerIndex];
  const rival = players[1 - ownerIndex];
  const { type, x, y } = token;
  token = null;
  const luckTrim = solo ? (shop.luck - 1) * 0.45 : 0;
  tokenCooldown = Math.max(1.8, (activeRival().fastTokens ? (3.2 + Math.random() * 1.4) : (6.0 + Math.random() * 2.0)) - luckTrim);

  const meta = POWER_LABELS[type];
  showCallout(`${owner.name.toUpperCase()}: ${meta.text}`, meta.color, 1.45);
  spawnRing(x, y, TOKEN_R, 76, meta.color, 0.34, 3.5);
  spawnParticles(x, y, 18, [meta.color, owner.color, '#f3ebd7', '#221712'], 80, 260, 'rect', 2.8, 5);
  addShake(3, 0.12);
  playPowerChime();

  if (type === 'split') {
    const speed = clamp(Math.hypot(puck.vx, puck.vy), 480, 820);
    const baseAngle = Math.atan2(puck.vy, puck.vx);
    const spread = 0.42;
    puck.vx = Math.cos(baseAngle - spread) * speed;
    puck.vy = Math.sin(baseAngle - spread) * speed;
    pucks.push(makePuck(
      puck.x + Math.cos(baseAngle + Math.PI / 2) * (DISC * 1.4),
      puck.y + Math.sin(baseAngle + Math.PI / 2) * (DISC * 1.4),
      Math.cos(baseAngle + spread) * speed,
      Math.sin(baseAngle + spread) * speed,
      true, ownerIndex
    ));
  } else if (type === 'wall') {
    const gd = gateDur(ownerIndex);
    owner.gate = { hp: 2, time: gd, max: gd };
  } else if (type === 'giant') {
    const ed = effectDur(ownerIndex);
    owner.shrinkTimer = 0;
    owner.giantTimer = ed;
    owner.giantMax = ed;
  } else if (type === 'shrink') {
    const ed = effectDur(ownerIndex);
    rival.giantTimer = 0;
    rival.shrinkTimer = ed;
    rival.shrinkMax = ed;
  } else if (type === 'curve') {
    owner.curveCharges = 3;
    owner.curveTimer = CURVE_DURATION + (solo && ownerIndex === 1 ? (shop.luck - 1) * 1.5 : 0);
  }
}

function planIntercept(p) {
  const rv = activeRival();
  thinkTime = clamp(0.18 - (rivalIdx + endlessBout * 0.4) * 0.015, 0.08, 0.18);
  let threat = pucks[0];
  let bestScore = -Infinity;
  for (const cand of pucks) {
    const score = (W - cand.x) + (cand.vx < 0 ? -cand.vx * 0.65 : -140);
    if (score > bestScore) { bestScore = score; threat = cand; }
  }
  if (!threat || serveTime > 0 || (threat.x > MID + 45 && threat.vx > 125)) {
    targetX = rv.homeX;
    targetY = CENTER + ((threat ? threat.y : CENTER) - CENTER) * (0.45 + rv.aggro * 0.25);
    return;
  }
  const margin = players[0].score - players[1].score;
  const cpuSpeed = clamp(rv.speed - margin * 9, rv.speed - 35, rv.speed + 26);
  const lead = clamp((threat.x - p.x - p.radius - DISC) / Math.max(120, cpuSpeed - threat.vx), 0, 0.22);
  targetX = clamp(threat.x + threat.vx * lead + 12 + rv.aggro * 16, RAIL + p.radius, MID - p.radius);

  let aimY = players[1].y < CENTER ? CENTER + 64 : CENTER - 64;
  let aimX = W;
  if (token && token.warmup <= 0 && token.x > threat.x + 35 && Math.random() < rv.tokenGreed) {
    aimX = token.x; aimY = token.y;
  } else if (Math.random() < rv.bankBias) {
    // Deliberate side-rail bank angle!
    aimY = threat.y < CENTER ? SIDE - 90 : H - SIDE + 90;
    aimX = W - 120;
  }
  const intercept = threat.y + threat.vy * lead;
  targetY = intercept + (intercept - aimY) * (p.radius + DISC) / Math.max(140, aimX - threat.x);
  if (threat.x < p.x && Math.abs(threat.y - CENTER) > MOUTH) {
    targetX = RAIL + p.radius;
    targetY = CENTER + Math.sign(threat.y - CENTER) * (MOUTH - p.radius);
  }
}

function moveMallet(p, index) {
  const baseR = baseMallet(index);
  const targetRadius = p.giantTimer > 0 ? Math.max(GIANT_RADIUS, baseR + 12) : p.shrinkTimer > 0 ? SHRINK_RADIUS : baseR;
  p.radius += (targetRadius - p.radius) * Math.min(1, STEP * 16);

  const [left, right, up, down] = p.controls;
  const x = p.x, y = p.y;
  let dx, dy;
  const cpu = solo && index === 0;
  if (cpu || p.pointer) {
    if (cpu) {
      thinkTime -= STEP;
      if (thinkTime <= 0) planIntercept(p);
    }
    const rv = activeRival();
    const margin = players[0].score - players[1].score;
    const cpuSpeed = clamp(rv.speed - margin * 9, rv.speed - 35, rv.speed + 26);
    dx = (cpu ? targetX : p.pointer.x) - x;
    dy = (cpu ? targetY : p.pointer.y) - y;
    const dist = Math.hypot(dx, dy);
    const rate = dist > 0.0001 ? Math.min(1, (cpu ? cpuSpeed : 1080) * STEP / dist) : 1;
    dx *= rate; dy *= rate;
    if (!cpu && p.pointer.released && rate === 1) p.pointer = null;
  } else {
    const keyX = Number(keys.has(right) || (solo && keys.has('KeyD'))) - Number(keys.has(left) || (solo && keys.has('KeyA')));
    const keyY = Number(keys.has(down) || (solo && keys.has('KeyS'))) - Number(keys.has(up) || (solo && keys.has('KeyW')));
    const across = keyX || padAxes[index].x;
    const below = keyY || padAxes[index].y;
    const mag = Math.hypot(across, below);
    const scale = mag > 1 ? 1 / mag : 1;
    const distance = 920 * STEP * scale;
    dx = (portrait ? below : across) * distance;
    dy = (portrait ? -across : below) * distance;
  }
  const separation = serveTime > 0 ? Math.max(140, p.radius) : p.radius;
  p.x = clamp(x + dx, index ? MID + separation : RAIL + p.radius, index ? W - RAIL - p.radius : MID - separation);
  p.y = clamp(y + dy, SIDE + p.radius, H - SIDE - p.radius);
  p.vx = (p.x - x) / STEP;
  p.vy = (p.y - y) / STEP;
  if (p.pointer?.released && !p.vx && !p.vy) p.pointer = null;
}

function hitCircle(puck, x, y, radius, vx, vy, mallet, ownerIndex = -1) {
  const dx = puck.x - x, dy = puck.y - y, reach = radius + DISC;
  const d2 = dx * dx + dy * dy;
  if (d2 >= reach * reach) {
    if (mallet && d2 > (reach + 1.5) ** 2) mallet.inContact.delete(puck);
    return;
  }
  const d = Math.sqrt(d2);
  const nx = d ? dx / d : 1, ny = d ? dy / d : 0;
  puck.x = x + nx * reach;
  puck.y = y + ny * reach;
  const closing = (puck.vx - vx) * nx + (puck.vy - vy) * ny;
  if (closing >= 0) return;

  const powerBoost = mallet && solo && ownerIndex === 1 ? Math.min(0.55, (shop.power - 1) * 0.065) : 0;
  const restitution = mallet ? 1.68 + powerBoost : 1.9;
  const impulse = -closing * restitution;
  puck.vx += impulse * nx;
  puck.vy += impulse * ny;

  if (mallet) {
    if (!mallet.inContact.has(puck)) {
      mallet.inContact.add(puck);
      puck.accent = mallet.color;
      puck.lastOwner = ownerIndex;
      const hard = -closing > 650;
      rally += hard ? 2 : 1;
      longest = Math.max(rally, longest);

      if (rally >= activeRival().clutchAt && !clutchAnnounced) {
        clutchAnnounced = true;
        showStakes();
        showCallout('2× CLUTCH RALLY!', '#d5a13d', 1.5);
        playPowerChime();
      }

      if (mallet.curveCharges > 0) {
        mallet.curveCharges--;
        const tx = -ny, ty = nx;
        const tangentVel = (vx - puck.vx * 0.25) * tx + (vy - puck.vy * 0.25) * ty;
        const spinDir = Math.abs(tangentVel) > 55 ? Math.sign(tangentVel) : (mallet.y < CENTER ? 1 : -1);
        puck.spin = spinDir * clamp(1.35 + Math.abs(tangentVel) * 0.0022, 1.35, 2.35);
        spawnRing(puck.x, puck.y, DISC, 52, '#842b49', 0.25, 3);
        spawnParticles(puck.x, puck.y, 10, ['#842b49', '#d5a13d', '#f3ebd7'], 70, 210);
        playCurveWhistle();
      } else {
        puck.spin *= 0.25;
      }

      spawnRing(puck.x, puck.y, DISC, hard ? 68 : 38, hard ? '#d5a13d' : mallet.color, hard ? 0.24 : 0.18, hard ? 3.8 : 2.4);
      spawnParticles(puck.x, puck.y, hard ? 14 : 5, [mallet.color, '#d5a13d', '#f3ebd7', '#221712'], 60, hard ? 265 : 140);
      if (hard) {
        hitStop = 0.026;
        addShake(3.6, 0.11);
        if (ownerIndex === 1 && !calloutTimer) showCallout('SLAPSHOT!', '#c93e22', 0.65);
      }
      playMalletHit(-closing, hard);
    }
  } else {
    playPostPing(-closing);
  }
}

function hitGate(puck, player, index) {
  const gate = player.gate;
  if (!gate || gate.time <= 0) return;
  const gx = index === 0 ? RAIL + GATE_OFFSET : W - RAIL - GATE_OFFSET;
  const halfW = 6;
  const cx = clamp(puck.x, gx - halfW, gx + halfW);
  const cy = clamp(puck.y, CENTER - GATE_HALF, CENTER + GATE_HALF);
  const dx = puck.x - cx, dy = puck.y - cy;
  const d2 = dx * dx + dy * dy;
  if (d2 >= DISC * DISC) return;

  const d = Math.sqrt(d2);
  const nx = d > 0.0001 ? dx / d : (index === 0 ? 1 : -1);
  const ny = d > 0.0001 ? dy / d : 0;
  puck.x = cx + nx * (DISC + 0.5);
  puck.y = cy + ny * (DISC + 0.5);
  const closing = puck.vx * nx + puck.vy * ny;
  if (closing < 0) {
    puck.vx -= closing * 1.92 * nx;
    puck.vy -= closing * 1.92 * ny;
    const outDir = index === 0 ? 1 : -1;
    if (puck.vx * outDir < 240) puck.vx = outDir * 280;
    gate.hp--;
    spawnRing(cx, cy, 12, 48, '#d5a13d', 0.24, 3);
    spawnParticles(cx, cy, 12, ['#d5a13d', '#f3ebd7', player.color], 80, 220, 'rect', 2.5, 4.5);
    addShake(3, 0.1);
    playGateClang();
    if (gate.hp <= 0) {
      player.gate = null;
      showCallout('GATE SHATTERED!', '#d5a13d', 0.9);
    }
  }
}

function collidePucks(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, reach = DISC * 2;
  const d2 = dx * dx + dy * dy;
  if (d2 >= reach * reach || d2 < 0.0001) return;
  const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, overlap = (reach - d) * 0.5;
  a.x -= nx * overlap; a.y -= ny * overlap;
  b.x += nx * overlap; b.y += ny * overlap;
  const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (rel >= 0) return;
  const j = -rel * 0.96;
  a.vx -= j * nx; a.vy -= j * ny;
  b.vx += j * nx; b.vy += j * ny;
  spawnParticles((a.x + b.x) / 2, (a.y + b.y) / 2, 6, ['#d5a13d', '#221712'], 50, 160);
  playPostPing(-rel);
}

function advance() {
  elapsed += STEP;
  stepMusic();

  for (let i = particles.length - 1; i >= 0; i--) {
    const pt = particles[i];
    pt.life -= STEP;
    if (pt.life <= 0) { particles.splice(i, 1); continue; }
    pt.x += pt.vx * STEP; pt.y += pt.vy * STEP;
    pt.vx *= 0.992; pt.vy *= 0.992;
    pt.rot += pt.vrot * STEP;
  }
  for (let i = rings.length - 1; i >= 0; i--) {
    rings[i].life -= STEP;
    if (rings[i].life <= 0) rings.splice(i, 1);
  }
  if (shakeTime > 0) {
    shakeTime = Math.max(0, shakeTime - STEP);
    if (shakeTime === 0) shakeMag = 0;
  }
  if (goalFlash > 0) goalFlash = Math.max(0, goalFlash - STEP * 1.4);
  if (calloutTimer > 0) {
    calloutTimer -= STEP;
    if (calloutTimer <= 0 && serveTime <= 0) callout.hidden = true;
  }
  if (hitStop > 0) { hitStop -= STEP; return; }

  for (let i = 0; i < players.length; i++) {
    const p = players[i];
    if (p.giantTimer > 0) p.giantTimer = Math.max(0, p.giantTimer - STEP);
    if (p.shrinkTimer > 0) p.shrinkTimer = Math.max(0, p.shrinkTimer - STEP);
    if (p.curveTimer > 0) {
      p.curveTimer -= STEP;
      if (p.curveTimer <= 0) p.curveCharges = 0;
    }
    if (p.gate) {
      p.gate.time -= STEP;
      if (p.gate.time <= 0) p.gate = null;
    }
    moveMallet(p, i);
  }

  if (serveTime > 0) {
    serveTime -= STEP;
    if (serveTime > 0) return;
    if (calloutTimer <= 0) callout.hidden = true;
    const puck = pucks[0];
    puck.vx = serveSide * serveSpeed;
    puck.vy = serveAngle * serveSpeed;
    tone(540, 0.08, 0.06, 680, 'triangle');
  }

  hitCooldown -= STEP;

  if (token) {
    if (token.warmup > 0) token.warmup = Math.max(0, token.warmup - STEP);
    else {
      token.ttl -= STEP;
      if (token.ttl <= 0) { token = null; tokenCooldown = 3.8; }
    }
  } else {
    tokenCooldown -= STEP;
    if (tokenCooldown <= 0) spawnToken();
  }

  for (const bmp of bumpers) if (bmp.hit > 0) bmp.hit = Math.max(0, bmp.hit - STEP * 4);

  const maxSpeed = (isClutchRally() ? 1240 : 1140) * (activeRival().slick ? 1.09 : 1);

  for (const puck of pucks) {
    if (Math.abs(puck.spin) > 0.05) {
      const kCurve = activeRival().slick ? 1.82 : 1.48;
      puck.vx += -puck.vy * puck.spin * kCurve * STEP;
      puck.vy += puck.vx * puck.spin * kCurve * STEP;
      puck.spinAngle += puck.spin * 15 * STEP;
      puck.spin *= activeRival().slick ? 0.999 : 0.9982;
    }
    puck.sample ^= 1;
    if (puck.sample) {
      puck.head = (puck.head + 2) % puck.trail.length;
      puck.trail[puck.head] = puck.x;
      puck.trail[puck.head + 1] = puck.y;
    }
    puck.x += puck.vx * STEP;
    puck.y += puck.vy * STEP;

    for (let i = 0; i < players.length; i++) {
      hitCircle(puck, players[i].x, players[i].y, players[i].radius, players[i].vx, players[i].vy, players[i], i);
      hitGate(puck, players[i], i);
    }

    // Arena Brass Bumpers collision
    for (const bmp of bumpers) {
      const dx = puck.x - bmp.x, dy = puck.y - bmp.y, reach = bmp.r + DISC;
      const d2 = dx * dx + dy * dy;
      if (d2 < reach * reach && d2 > 0.0001) {
        const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
        puck.x = bmp.x + nx * (reach + 0.5);
        puck.y = bmp.y + ny * (reach + 0.5);
        const closing = puck.vx * nx + puck.vy * ny;
        if (closing < 0) {
          puck.vx -= closing * 2.05 * nx;
          puck.vy -= closing * 2.05 * ny;
          bmp.hit = 1;
          spawnRing(bmp.x, bmp.y, bmp.r, 56, '#d5a13d', 0.22, 3);
          playGateClang();
        }
      }
    }

    if (token && token.warmup <= 0) {
      const dx = puck.x - token.x, dy = puck.y - token.y;
      if (dx * dx + dy * dy <= (DISC + TOKEN_R) ** 2) claimToken(puck);
    }

    if (puck.y < SIDE + DISC || puck.y > H - SIDE - DISC) {
      const top = puck.y < SIDE + DISC;
      puck.y = top ? SIDE + DISC : H - SIDE - DISC;
      playRailThud(Math.abs(puck.vy));
      puck.vy = Math.abs(puck.vy) * (top ? 0.93 : -0.93);
      puck.spin *= 0.72;
    }

    const left = puck.x < MID;
    const rail = left ? RAIL : W - RAIL;
    const depth = (puck.x - rail) * (left ? 1 : -1);
    if (depth < DISC + 6) {
      hitCircle(puck, rail, TOP_POST, 5, 0, 0, null);
      hitCircle(puck, rail, BOTTOM_POST, 5, 0, 0, null);
      const inGoal = puck.y > TOP_POST && puck.y < BOTTOM_POST;
      if (!inGoal && depth >= 0 && depth < DISC) {
        puck.x = rail + (left ? DISC : -DISC);
        playRailThud(Math.abs(puck.vx));
        puck.vx = Math.abs(puck.vx) * (left ? 0.93 : -0.93);
        puck.spin *= 0.72;
      } else if (depth < 0) {
        const y = clamp(puck.y, TOP_POST + DISC, BOTTOM_POST - DISC);
        if (puck.y !== y) {
          puck.vy = Math.abs(puck.vy) * (puck.y < y ? 0.9 : -0.9);
          puck.y = y;
        }
        if (depth < -DISC) { goal(left ? 1 : 0); return; }
      }
    }

    const speed = Math.hypot(puck.vx, puck.vy);
    const drag = speed > maxSpeed ? maxSpeed / speed : speed > 240 ? 0.9994 : 1;
    puck.vx *= drag; puck.vy *= drag;

    if (speed >= 100 && Math.abs(puck.vx) >= 45) puck.stalled = 0;
    else puck.stalled += STEP;
  }

  if (pucks.length > 1) {
    for (let i = 0; i < pucks.length; i++) {
      for (let j = i + 1; j < pucks.length; j++) collidePucks(pucks[i], pucks[j]);
    }
  }

  const allStalled = pucks.every((puck) => {
    const speed = Math.hypot(puck.vx, puck.vy);
    if (puck.stalled <= (speed < 100 ? 1.6 : 3.5)) return false;
    const left = puck.x < MID, rail = left ? RAIL : W - RAIL;
    const depth = (puck.x - rail) * (left ? 1 : -1);
    const towardGoal = left ? -puck.vx : puck.vx;
    return !(Math.abs(puck.y - CENTER) < MOUTH && towardGoal * 2 > depth + DISC);
  });
  if (allStalled && pucks.length) {
    queueServe(pucks[0].x < MID ? 1 : -1, 0.9, 'NEW PUCK', '#d5a13d', 380);
  }
}

function resize() {
  const rect = stage.getBoundingClientRect();
  const vertical = innerHeight > innerWidth;
  if (vertical !== portrait) pauseForBreak();
  portrait = vertical;
  arena.classList.toggle('portrait', portrait);
  const width = portrait ? H : W, height = portrait ? W : H;
  const scale = Math.min(rect.width / width, rect.height / height);
  table.style.width = `${width * scale}px`;
  table.style.height = `${height * scale}px`;
  const density = Math.min(devicePixelRatio || 1, 2);
  background.width = canvas.width = Math.max(1, Math.round(width * scale * density));
  background.height = canvas.height = Math.max(1, Math.round(height * scale * density));
  const bg = background.getContext('2d');
  transform(bg);
  paintRink(bg);
  if (!active) refresh();
  render();
}

function transform(context, ox = 0, oy = 0) {
  if (portrait) context.setTransform(0, canvas.height / W, -canvas.width / H, 0, canvas.width + ox, oy);
  else context.setTransform(canvas.width / W, 0, 0, canvas.height / H, ox, oy);
}

let lastFrame = 0, frameId = 0;
function frame(now) {
  pollPads(lastFrame ? Math.min(0.05, (now - lastFrame) / 1000) : 1 / 60);
  if (active && lastFrame) {
    accumulator += Math.min(0.05, (now - lastFrame) / 1000);
    while (active && accumulator >= STEP) { accumulator -= STEP; advance(); }
  }
  lastFrame = now;
  render();
  if (active) frameId = requestAnimationFrame(frame);
}

function render() {
  let ox = 0, oy = 0;
  if (shakeTime > 0) {
    const s = shakeMag * (shakeTime / 0.24);
    ox = (Math.random() - 0.5) * 2 * s;
    oy = (Math.random() - 0.5) * 2 * s;
  }
  ctx.resetTransform();
  ctx.drawImage(background, ox, oy);
  transform(ctx, ox, oy);
  paintPlay(ctx, {
    players, pucks, token, bumpers, particles, rings,
    serveTime, serveSide, serveAngle, time: elapsed, portrait,
    clutch: isClutchRally(),
    goalFlash, goalSide,
    leadCore: solo ? shop.power : 1,
    wideFelt: solo ? shop.size : 1,
  });
}

function worldPoint(event, p, box = canvas.getBoundingClientRect()) {
  const out = p.pointer;
  const u = (event.clientX - box.left) / box.width, v = (event.clientY - box.top) / box.height;
  out.x = (portrait ? v : u) * W;
  out.y = (portrait ? 1 - u : v) * H;
  if (event.pointerType !== 'touch') return;
  if (event.type === 'pointerdown' && Math.hypot(out.x - p.x, out.y - p.y) <= p.radius + 6) {
    out.startX = out.x; out.startY = out.y;
    out.gripX = p.x - out.x; out.gripY = p.y - out.y;
  }
  const direction = p === players[0] ? 1 : -1;
  const depth = direction === 1 ? out.x : W - out.x;
  const lead = direction * 42 * clamp((depth - RAIL - p.radius) / 90, 0, 1);
  if (out.startX !== undefined) {
    const t = Math.min(1, Math.hypot(out.x - out.startX, out.y - out.startY) / 100);
    out.x += out.gripX * (1 - t) + lead * t;
    out.y += out.gripY * (1 - t);
    if (t === 1) out.startX = undefined;
  } else out.x += lead;
}

canvas.addEventListener('pointerdown', (event) => {
  if (!active || event.button !== 0) return;
  const rect = canvas.getBoundingClientRect();
  const first = portrait ? event.clientY < rect.top + rect.height / 2 : event.clientX < rect.left + rect.width / 2;
  const p = players[first ? 0 : 1];
  if (solo && first) return;
  unlockAudio();
  if (event.pointerType === 'mouse' && solo) {
    players[1].pointer = { id: 'hover' };
    worldPoint(event, players[1], rect);
    return;
  }
  if (p.pointer && !p.pointer.released && p.pointer.id !== 'hover') return;
  p.pointer = { id: event.pointerId };
  worldPoint(event, p, rect);
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener('pointermove', (event) => {
  if (!active) return;
  if (event.pointerType === 'mouse' && solo) {
    if (!players[1].pointer || players[1].pointer.id === 'hover' || players[1].pointer.released) {
      players[1].pointer = { id: 'hover' };
      worldPoint(event, players[1]);
      return;
    }
  }
  for (const p of players) if (p.pointer?.id === event.pointerId) worldPoint(event, p);
});
canvas.addEventListener('pointerleave', (event) => {
  if (event.pointerType === 'mouse' && players[1].pointer?.id === 'hover') {
    players[1].pointer.released = true;
  }
});
canvas.addEventListener('pointerup', (event) => {
  for (const p of players) {
    if (p.pointer?.id !== event.pointerId) continue;
    worldPoint(event, p);
    p.pointer.released = true;
    p.pointer.id = null;
  }
});
for (const type of ['pointercancel', 'lostpointercapture']) {
  canvas.addEventListener(type, (event) => {
    for (const p of players) if (p.pointer?.id === event.pointerId) p.pointer = null;
  });
}
action.addEventListener('click', () => primary());
alternate.addEventListener('click', () => {
  if (mode === 'title') return primary(false);
  localPause = false;
  newMatch(true, 'title');
  alternate.blur();
  refresh();
  render();
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

function togglePause() {
  if (mode !== 'match' || hostPause) return;
  localPause = !localPause;
  if (!localPause) unlockAudio();
  refresh();
}

addEventListener('keydown', (event) => {
  const code = event.code;
  if (movement.has(code)) {
    event.preventDefault();
    if (active) {
      keys.add(code);
      for (const p of players) {
        if ((p.pointer?.released || p.pointer?.id === 'hover') && (solo || p.controls.includes(code))) p.pointer = null;
      }
    }
  } else if (code === 'Space' || code === 'Enter') {
    if (event.target === soundButton || event.target === pauseButton || event.target === alternate) return;
    event.preventDefault();
    if (!event.repeat && !active) primary();
  } else if (!event.repeat && (code === 'KeyP' || code === 'Escape')) togglePause();
  else if (!event.repeat && code === 'KeyM') toggleSound();
});
addEventListener('keyup', (event) => keys.delete(event.code));
function pauseForBreak() { if (!active) return; localPause = true; refresh(); }
addEventListener('blur', pauseForBreak);
new ResizeObserver(resize).observe(stage);
document.addEventListener('visibilitychange', () => { if (document.hidden) pauseForBreak(); });
pauseButton.addEventListener('click', () => { pauseButton.blur(); togglePause(); });
soundButton.addEventListener('click', toggleSound);

let audio = null, volumeControl, musicLpf = null, noiseBuffer = null, hatBuffer = null, musicStep = -1;
function unlockAudio() {
  if (!window.AudioContext) return;
  if (!audio) {
    audio = new AudioContext();
    volumeControl = audio.createGain();
    volumeControl.connect(audio.destination);
    musicLpf = audio.createBiquadFilter();
    musicLpf.type = 'lowpass';
    musicLpf.frequency.value = 920;
    musicLpf.Q.value = 0.95;
    musicLpf.connect(volumeControl);
    const len = audio.sampleRate * 0.08;
    noiseBuffer = audio.createBuffer(1, len, audio.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    hatBuffer = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
    const hd = hatBuffer.getChannelData(0);
    for (let i = 0; i < hd.length; i++) hd[i] = Math.random() * 2 - 1;
    updateVolume();
  }
  if (audio.state === 'suspended') audio.resume().catch(() => {});
}
const midiHz = (m) => 440 * 2 ** ((m - 69) / 12);
const RR_CHORDS = [
  { bass: 36, pad: [48, 51, 55, 58, 62], top: [67, 70, 74, 75] }, // Cm9
  { bass: 32, pad: [44, 48, 51, 55, 58], top: [67, 70, 72, 75] }, // AbMaj7
  { bass: 29, pad: [41, 44, 48, 51, 55], top: [65, 67, 70, 72] }, // Fm9
  { bass: 31, pad: [43, 48, 50, 53, 57], top: [67, 70, 72, 74] }, // G7sus4
];
const RR_BASS = [0, -1, -1, 0, -1, -1, -1, -1, 7, -1, -1, -1, -1, -1, 5, -1];
function stepMusic() {
  if (!canPlayAudio() || !active || !musicLpf) return;
  const st = Math.floor(elapsed * (116 / 60 * 4));
  if (st === musicStep) return;
  musicStep = st;
  const now = audio.currentTime;
  const s = st & 15, bar = (st >> 4) & 3, ch = RR_CHORDS[bar];
  const cutoff = 760 + Math.sin(elapsed * 0.38) * 280 + (isClutchRally() ? 820 : Math.min(420, rally * 45));
  musicLpf.frequency.setTargetAtTime(cutoff, now, 0.08);

  const mOsc = (hz, dur, type, vol, endHz, dest = musicLpf) => {
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = type; o.frequency.setValueAtTime(hz, now);
    if (endHz) o.frequency.exponentialRampToValueAtTime(Math.max(28, endHz), now + dur);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(vol, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    o.connect(g).connect(dest); o.start(now); o.stop(now + dur + 0.02);
  };
  const mHat = (dur, vol, type, freq) => {
    if (!hatBuffer) return;
    const src = audio.createBufferSource(), f = audio.createBiquadFilter(), g = audio.createGain();
    src.buffer = hatBuffer; f.type = type; f.frequency.value = freq;
    g.gain.setValueAtTime(vol, now); g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(f).connect(g).connect(volumeControl); src.start(now, Math.random() * 0.5, dur);
  };

  if (s % 4 === 0) mOsc(118, 0.2, 'sine', 0.125, 38, volumeControl);
  if (s % 4 === 2) mHat(0.06, 0.026, 'highpass', 7000);
  else if (s % 2 === 1) mHat(0.018, 0.01, 'highpass', 8800);
  if (s === 4 || s === 12) mHat(0.065, 0.028, 'bandpass', 1450);

  const bOff = RR_BASS[s];
  if (bOff >= 0) {
    const bf = midiHz(ch.bass + bOff);
    mOsc(bf, 0.28, 'triangle', 0.105, null);
    mOsc(bf * 2, 0.15, 'sawtooth', 0.026, null);
  }
  if (s === 0 || s === 6 || s === 11) {
    for (const m of ch.pad) mOsc(midiHz(m), s === 0 ? 0.85 : 0.36, 'triangle', s === 0 ? 0.034 : 0.022, null);
  }
  if ((isClutchRally() || rally >= 4) && (s === 2 || s === 7 || s === 10 || s === 14)) {
    mOsc(midiHz(ch.top[(s + bar) & 3]), 0.22, 'sine', 0.032, null);
  }
}
function canPlayAudio() { return audio?.state === 'running' && !soundOff && !hostMuted; }
function tone(freq, length, volume = 0.07, end = freq * 0.8, type = 'triangle', delay = 0) {
  if (!canPlayAudio()) return;
  const now = audio.currentTime + delay;
  const osc = audio.createOscillator(), gain = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  osc.frequency.exponentialRampToValueAtTime(Math.max(30, end), now + length);
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + length);
  osc.connect(gain).connect(volumeControl);
  osc.start(now);
  osc.stop(now + length);
}
function clickNoise(freq, length, volume) {
  if (!canPlayAudio() || !noiseBuffer) return;
  const now = audio.currentTime;
  const src = audio.createBufferSource();
  src.buffer = noiseBuffer;
  const filter = audio.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  filter.Q.value = 2.2;
  const gain = audio.createGain();
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + length);
  src.connect(filter).connect(gain).connect(volumeControl);
  src.start(now);
  src.stop(now + length);
}
function playMalletHit(speed, hard) {
  if (speed < 80 || hitCooldown > 0) return;
  const pitch = 290 + Math.min(12, rally) * 16 + speed * 0.1;
  tone(pitch, hard ? 0.085 : 0.06, Math.min(0.09, 0.03 + speed * 0.00008), pitch * 0.52, 'triangle');
  clickNoise(hard ? 1600 : 1200, 0.04, hard ? 0.12 : 0.06);
  if (hard) tone(115, 0.09, 0.08, 55, 'sine');
  hitCooldown = 0.04;
}
function playRailThud(speed) {
  if (speed < 90 || hitCooldown > 0) return;
  tone(155 + speed * 0.05, 0.06, Math.min(0.065, speed * 0.00009), 72, 'sine');
  clickNoise(650, 0.03, 0.045);
  hitCooldown = 0.035;
}
function playPostPing(speed) { if (speed >= 85 && hitCooldown <= 0) { tone(940, 0.09, 0.05, 760, 'sine'); hitCooldown = 0.04; } }
function playGateClang() { tone(820, 0.14, 0.075, 640, 'triangle'); tone(1240, 0.12, 0.05, 980, 'sine'); }
function playCurveWhistle() { tone(420, 0.16, 0.065, 860, 'sine'); }
function playPowerChime() { tone(587, 0.11, 0.075, 587, 'triangle', 0); tone(880, 0.18, 0.08, 895, 'triangle', 0.075); }
function playServeChime() { tone(440, 0.08, 0.06, 520, 'triangle'); }
function playGoalHorn() {
  tone(220, 0.34, 0.075, 215, 'sawtooth', 0);
  tone(277, 0.34, 0.06, 272, 'triangle', 0);
  tone(330, 0.32, 0.06, 326, 'triangle', 0);
  tone(988, 0.2, 0.055, 988, 'sine', 0.06);
}
function playVictoryHorn() {
  tone(330, 0.14, 0.07, 330, 'triangle', 0);
  tone(440, 0.14, 0.07, 440, 'triangle', 0.11);
  tone(554, 0.16, 0.075, 554, 'triangle', 0.22);
  tone(659, 0.42, 0.085, 650, 'triangle', 0.33);
}
function updateVolume() { if (volumeControl) volumeControl.gain.value = soundOff || hostMuted || localPause || hostPause ? 0 : 1; }
function updateSound() {
  soundButton.setAttribute('aria-pressed', String(soundOff || hostMuted));
  soundButton.disabled = hostMuted;
  soundButton.title = hostMuted ? 'Muted by host' : 'Sound (M)';
  soundButton.setAttribute('aria-label', hostMuted ? 'Muted by host' : soundOff ? 'Unmute sound' : 'Mute sound');
  updateVolume();
}
function toggleSound() {
  if (hostMuted) return;
  soundButton.blur();
  soundOff = !soundOff;
  try { localStorage.setItem('rink-rivals.sound', soundOff ? 'off' : 'on'); } catch { /* Optional */ }
  updateSound();
  if (!soundOff) { unlockAudio(); tone(520, 0.1, 0.06, 620); }
}

setInterval(() => { if (!active && connectedPads().length) pollPads(1 / 30); }, 33);

k.on('pause', () => { hostPause = true; refresh(); });
k.on('resume', () => { hostPause = false; refresh(); });
k.on('mute', () => { hostMuted = true; updateSound(); });
k.on('unmute', () => { hostMuted = false; updateSound(); });
newMatch(true, 'title');
resize();
updateSound();
touchScreen.addEventListener('change', refresh);
k.ready();
