import { kadrum } from './kadrum.min.js';

const k = kadrum({ id: 'volt-runner', optional: ['storage'] });
const el = (id) => document.getElementById(id);
const canvas = el('game'), ctx = canvas.getContext('2d');
const field = el('field'), brief = el('brief'), action = el('action');
const distanceLabel = el('distance'), chainPill = el('chain'), coinsHud = el('coins-hud');
const pauseLabel = el('pause'), sound = el('sound'), hold = el('hold');
const energy = el('energy'), cells = energy.querySelectorAll('i');

// 5 distinct zine paper tones (zero neon, zero cyan/purple slop)
const ZONES = [
  { at: 0,   name: 'SCRAP YARD',    paper: '#e8d54e', hill: '#d3be38', ink: '#14120f', red: '#d62818', chalk: '#fbf7e6' },
  { at: 150, name: 'HIGH WIRE',     paper: '#e8a84a', hill: '#d18e31', ink: '#16110c', red: '#c91f14', chalk: '#fff8e7' },
  { at: 300, name: 'COIL WORKS',    paper: '#e4dcc3', hill: '#ccc2a5', ink: '#141311', red: '#d12c1a', chalk: '#ffffff' },
  { at: 450, name: 'BREAKER RIDGE', paper: '#b9c996', hill: '#9fb17b', ink: '#131710', red: '#cf2918', chalk: '#f8f6e8' },
  { at: 600, name: 'RED LINE',      paper: '#de8359', hill: '#c56a41', ink: '#17100d', red: '#fff4d4', chalk: '#fff9eb' },
];
const OVER_PAL = { paper: '#14120f', hill: '#241e1a', ink: '#fbf7e6', red: '#f03a24', chalk: '#e8d54e' };
const TITLE_TAUNTS = ['BET YOU DIE AT 50M.', 'RUN, STICKMAN.', 'DON\'T TRIP.', 'FAST ENOUGH?'];
const DEATH_TAUNTS = ['LOL.<br><em>AGAIN.</em>', 'TOO<br><em>SLOW.</em>', 'WIRE<br><em>ATE U.</em>', 'NICE<br><em>FACEPLANT.</em>', 'ZAPPED<br><em>DEAD.</em>'];

const UPGRADES = [
  {
    id: 'boots', name: 'SNEAKERS', base: 15, rate: 1.55, tip: 'Higher ollie & crate-stomp launch',
    svg: '<svg viewBox="0 0 26 22" aria-hidden="true"><path d="M3 14V5h7l3 5h9v5H3Z" fill="#d62818" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M2 17h21" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M11 8h3M12 11h3" stroke="#fbf7e6" stroke-width="1.6"/></svg>',
  },
  {
    id: 'magnet', name: 'WAX', base: 15, rate: 1.55, tip: 'Rail sparks, graze amps & shockwaves',
    svg: '<svg viewBox="0 0 26 22" aria-hidden="true"><rect x="3" y="6" width="20" height="11" rx="2" fill="#e8d54e" stroke="currentColor" stroke-width="2"/><path d="M7 11h12M19 3l3-1M21 7l3 1" stroke="#d62818" stroke-width="2" stroke-linecap="round"/></svg>',
  },
  {
    id: 'over', name: 'CAPACITOR', base: 20, rate: 1.58, tip: 'Longer Overdrive & stronger smashes',
    svg: '<svg viewBox="0 0 26 22" aria-hidden="true"><rect x="6" y="4" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"/><path d="M14 5l-5 7h4l-1 6 5-7h-4Z" fill="#d62818"/><path d="M2 11h4M20 11h4" stroke="currentColor" stroke-width="2"/></svg>',
  },
];
const upgCost = (u, lv) => Math.round(u.base * (u.rate ** (lv - 1)));

function missionSpec(idx) {
  const list = [
    { text: 'Stomp 1 cracked crate (↓ mid-air)', check: (r) => r.stomps >= 1 },
    { text: 'Trigger Overdrive Rampage', check: (r) => r.overdrives >= 1 },
    { text: 'Build a ×4 Chain multiplier', check: (r) => r.maxMult >= 4 },
    { text: 'Reach Zone 2 · High Wire (150 m)', check: (r) => r.distM >= 150 },
    { text: 'Land 3 Close Grazes in one run', check: (r) => r.grazes >= 3 },
    { text: 'Smash 4 hazards during Overdrive', check: (r) => r.smashes >= 4 },
    { text: 'Reach Zone 3 · Coil Works (300 m)', check: (r) => r.distM >= 300 },
    { text: 'Hit ×7 Chain & score 1,200+', check: (r) => r.maxMult >= 7 && r.score >= 1200 },
  ];
  if (idx < list.length) return list[idx];
  const tier = idx - list.length;
  const cycle = tier % 4;
  const bump = Math.floor(tier / 4) + 1;
  if (cycle === 0) return { text: `Stomp ${2 + bump} crates in one run`, check: (r) => r.stomps >= 2 + bump };
  if (cycle === 1) return { text: `Smash ${4 + bump * 2} hazards in Overdrive`, check: (r) => r.smashes >= 4 + bump * 2 };
  if (cycle === 2) return { text: `Reach ${350 + bump * 100} m distance`, check: (r) => r.distM >= 350 + bump * 100 };
  return { text: `Score ${(1500 + bump * 600).toLocaleString('en-US')}+ in one run`, check: (r) => r.score >= 1500 + bump * 600 };
}

const STEP = 1 / 120;
const BASE = 325, MAX = 710, GRAVITY = 1540, LIFT = 525;
const BOLT_HEIGHT = 122;

let w = 640, h = 400, floor = 310, runnerX = 100, transform = 1, projection = 1;
let mode = 'title', hidden = document.hidden, hostPaused = false, playerPaused = false;
let travel = 0, scroll = 0, elapsed = 0, speed = BASE, height = 0, velocity = 0;
let buffer = 0, coyote = 0, jumpHeld = false, slamming = false, grinding = false;
let spawnAt = 0, gates = 0, overAt = 0, bonus = 0, smashes = 0, stomps = 0, grazes = 0, overdrives = 0;
let runCoins = 0, lastCoinDist = 0;
let charge = 0, overdrive = 0, active = false, shieldSpentUntil = 0;
let chainSteps = 0, mult = 1, maxMult = 1;
let hitStop = 0, shake = 0, beatPulse = 0, activeZone = 0, missionCleared = false;
let obstacles = [], skyBolts = [], particles = [], rings = [], popups = [], scratches = [];
let scarf = [];
let touchStartY = null, touchSwiped = false;
let padJumpDown = false, padCool = 0, padSelIdx = -1;
const padPrev = new Set();
const isTvMode = /KadrumTV|Android TV|GoogleTV|AFT[A-Z0-9]|SHIELD/i.test(navigator.userAgent);
function firstPad() {
  try {
    const pads = navigator.getGamepads?.();
    if (!pads) return null;
    for (const p of pads) if (p?.connected) return p;
  } catch { /* Sandboxed */ }
  return null;
}
function padEdge(p, idx) {
  const down = !!p.buttons[idx]?.pressed;
  const was = padPrev.has(idx);
  if (down) padPrev.add(idx); else padPrev.delete(idx);
  return down && !was;
}
function briefButtons() {
  return [...brief.querySelectorAll('button:not([hidden]):not([disabled])')];
}
function setBriefSel(idx) {
  for (const b of brief.querySelectorAll('.pad-sel')) b.classList.remove('pad-sel');
  const btns = briefButtons();
  if (!btns.length) { padSelIdx = -1; return null; }
  padSelIdx = ((idx % btns.length) + btns.length) % btns.length;
  const b = btns[padSelIdx];
  b.classList.add('pad-sel');
  b.focus({ preventScroll: true });
  return b;
}
function moveBriefFocus(dir) {
  const btns = briefButtons();
  if (!btns.length) return;
  const cur = btns.findIndex((b) => b.classList.contains('pad-sel'));
  setBriefSel((cur < 0 ? 0 : cur) + dir);
}
function pollPad(dt) {
  const p = firstPad();
  if (!p) { padJumpDown = false; padPrev.clear(); return; }
  padCool = Math.max(0, padCool - dt);
  const ax = Math.abs(p.axes[0] || 0) > 0.42 ? p.axes[0] : 0;
  const ay = Math.abs(p.axes[1] || 0) > 0.42 ? p.axes[1] : 0;
  const aDown = !!p.buttons[0]?.pressed || !!p.buttons[12]?.pressed || ay < -0.55;
  const dropEdge = padEdge(p, 1) || padEdge(p, 2) || padEdge(p, 13) || (ay > 0.6 && padCool <= 0);
  const startEdge = padEdge(p, 9);
  const aEdge = aDown && !padJumpDown;
  const aUp = !aDown && padJumpDown;
  padJumpDown = aDown;

  if (startEdge && mode === 'play') { togglePause(); return; }
  if (mode === 'play') {
    if (playerPaused) { if (aEdge || padEdge(p, 1)) togglePause(); return; }
    if (aEdge) press();
    if (aUp) releaseJump();
    if (dropEdge && height > 4) { fastDrop(); padCool = 0.2; }
    return;
  }
  if (!brief.hidden) {
    if (!brief.querySelector('.pad-sel')) setBriefSel(padSelIdx >= 0 ? padSelIdx : 0);
    const dir = (p.buttons[15]?.pressed || p.buttons[13]?.pressed || ax > 0.42 || ay > 0.42) ? 1
      : (p.buttons[14]?.pressed || p.buttons[12]?.pressed || ax < -0.42 || ay < -0.42) ? -1 : 0;
    if (dir && padCool <= 0) { moveBriefFocus(dir); padCool = 0.17; }
    if (aEdge) {
      const sel = brief.querySelector('.pad-sel');
      if (sel && !sel.disabled) sel.click();
      else press(true);
    }
  }
}

let save = loadSave();

const paused = () => hidden || hostPaused || playerPaused;
const upLv = (id) => Math.max(1, Math.floor(save.up?.[id] || 1));
const fullCharge = () => 3;
const scoreTotal = () => Math.round(Math.floor(travel / 10) + bonus);
const pal = () => overdrive > 0 ? OVER_PAL : ZONES[activeZone];

function addCoins(n) {
  if (n <= 0) return;
  runCoins += n;
  save.coins = (save.coins || 0) + n;
  if (coinsHud) coinsHud.textContent = `${save.coins}A`;
}

function decodeSave(raw) {
  try {
    const d = raw == null ? null : JSON.parse(raw);
    if (!d) return { v: 3, best: 0, rank: 1, mission: 0, coins: 0, up: { boots: 1, magnet: 1, over: 1 } };
    const clampLv = (v) => Number.isSafeInteger(v) && v >= 1 ? v : 1;
    return {
      v: 3,
      best: Number.isSafeInteger(d.best) && d.best >= 0 ? d.best : 0,
      rank: Number.isSafeInteger(d.rank) && d.rank >= 1 ? d.rank : 1,
      mission: Number.isSafeInteger(d.mission) && d.mission >= 0 ? d.mission : 0,
      coins: Number.isSafeInteger(d.coins) && d.coins >= 0 ? d.coins : 0,
      up: {
        boots: clampLv(d.up?.boots),
        magnet: clampLv(d.up?.magnet),
        over: clampLv(d.up?.over),
      },
    };
  } catch {
    return { v: 3, best: 0, rank: 1, mission: 0, coins: 0, up: { boots: 1, magnet: 1, over: 1 } };
  }
}
function loadSave() {
  try { return decodeSave(localStorage.getItem('volt-runner.save')); }
  catch { return { v: 3, best: 0, rank: 1, mission: 0, coins: 0, up: { boots: 1, magnet: 1, over: 1 } }; }
}
let hostSyncReady = false;
function persistSave() {
  const raw = JSON.stringify(save);
  try { localStorage.setItem('volt-runner.save', raw); } catch { /* Optional */ }
  if (hostSyncReady && k.has('storage')) k.call('storage', 'set', 'best', raw).catch(() => {});
}
k.attached.then(async (host) => {
  if (!host || !k.has('storage')) return;
  hostSyncReady = true;
  const hs = decodeSave(await k.call('storage', 'get', 'best'));
  save.best = Math.max(save.best, hs.best);
  save.rank = Math.max(save.rank, hs.rank);
  save.mission = Math.max(save.mission, hs.mission);
  save.coins = Math.max(save.coins, hs.coins);
  for (const id of ['boots', 'magnet', 'over']) save.up[id] = Math.max(save.up[id], hs.up[id]);
  persistSave();
  renderBriefMeta();
  if (mode === 'over') showResult();
}).catch(() => {});

// Deterministic 9-fps hand-drawn line boil offset
function boil(seed) {
  const tick = Math.floor(elapsed * 9) + seed * 31;
  return (Math.sin(tick * 12.9898) * 43758.5453 % 1) * 1.6 - 0.8;
}

// Dry punk-percussion + liquid 2-step garage groove Web Audio
let audio, output, musicLpf, noiseBuf, musicStep = -1, userMuted = false, hostMuted = false;
try { userMuted = localStorage.getItem('volt-runner.sound') === 'off'; } catch { /* Optional */ }
function syncVolume() {
  if (output) output.gain.value = userMuted || hostMuted || paused() ? 0 : 1;
}
function unlockAudio() {
  if (userMuted || hostMuted) return;
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return;
  if (!audio) {
    audio = new Audio();
    output = audio.createGain();
    output.connect(audio.destination);
    musicLpf = audio.createBiquadFilter();
    musicLpf.type = 'lowpass';
    musicLpf.frequency.value = 1050;
    musicLpf.Q.value = 1.0;
    musicLpf.connect(output);
    noiseBuf = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    syncVolume();
  }
  if (audio.state === 'suspended') audio.resume().catch(() => {});
}
const midiHz = (m) => 440 * 2 ** ((m - 69) / 12);
const VR_CHORDS = [
  { bass: 38, pad: [50, 53, 57, 60, 64], top: [69, 72, 76, 79] }, // Dm9
  { bass: 34, pad: [46, 50, 53, 57, 60], top: [69, 72, 74, 77] }, // BbMaj7
  { bass: 31, pad: [43, 46, 50, 53, 57], top: [67, 70, 74, 77] }, // Gm9
  { bass: 33, pad: [45, 48, 52, 55, 59], top: [67, 71, 74, 76] }, // Am7
];
const VR_BASS = [0, -1, -1, -1, -1, -1, 0, -1, -1, -1, 7, -1, -1, -1, 5, -1];
function stepMusic() {
  if (audio?.state !== 'running' || userMuted || hostMuted || !active) return;
  const st = Math.floor(elapsed * (128 / 60 * 4));
  if (st === musicStep) return;
  musicStep = st;
  const t = audio.currentTime;
  const s = st & 15, bar = (st >> 4) & 3, ch = VR_CHORDS[bar];
  const cutoff = 880 + Math.sin(elapsed * 0.45) * 320 + (overdrive > 0 ? 1100 : Math.min(550, mult * 70));
  musicLpf.frequency.setTargetAtTime(cutoff, t, 0.06);

  const mOsc = (hz, dur, type, vol, endHz, dest = musicLpf) => {
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = type; o.frequency.setValueAtTime(hz, t);
    if (endHz) o.frequency.exponentialRampToValueAtTime(Math.max(28, endHz), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest); o.start(t); o.stop(t + dur + 0.02);
  };
  const mHat = (dur, vol, type, freq) => {
    if (!noiseBuf) return;
    const src = audio.createBufferSource(), f = audio.createBiquadFilter(), g = audio.createGain();
    src.buffer = noiseBuf; f.type = type; f.frequency.value = freq;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(output); src.start(t, Math.random() * 0.5, dur);
  };

  // Bouncy 2-step UK Garage kick (turns 4-on-the-floor in Overdrive!)
  if (s === 0 || s === 10 || (overdrive > 0 ? s === 4 || s === 8 || s === 12 : s === 7)) {
    beatPulse = 1;
    mOsc(134, 0.17, 'sine', 0.135, 42, output);
  }
  if (s === 4 || s === 12) mHat(0.075, 0.04, 'bandpass', 1800);
  if (s === 2 || s === 6 || s === 10 || s === 14) mHat(0.055, 0.03, 'highpass', 7400);
  else if (s === 3 || s === 11 || overdrive > 0) mHat(0.02, 0.013, 'highpass', 9000);

  const bOff = VR_BASS[s];
  if (bOff >= 0) {
    const bf = midiHz(ch.bass + bOff);
    mOsc(bf, 0.28, 'triangle', 0.11, null);
    mOsc(bf * 2, 0.14, 'sawtooth', 0.03, null);
  }
  if (s === 0 || s === 10) {
    for (const m of ch.pad) mOsc(midiHz(m), s === 0 ? 0.72 : 0.34, 'triangle', s === 0 ? 0.034 : 0.024, null);
  }
  if ((overdrive > 0 || mult >= 3) && (s === 2 || s === 6 || s === 9 || s === 14)) {
    const n = ch.top[(s + bar) & 3] + (overdrive > 0 ? 12 : 0);
    mOsc(midiHz(n), 0.18, 'sine', 0.032, null);
  }
}
function tone(from, to, length, volume, type = 'triangle') {
  if (audio?.state !== 'running' || userMuted || hostMuted) return;
  const t = audio.currentTime, osc = audio.createOscillator(), gain = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(Math.max(24, to), t + length);
  gain.gain.setValueAtTime(volume, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + length);
  osc.connect(gain).connect(output);
  osc.start(t);
  osc.stop(t + length);
}
function noiseSnap(length = 0.08, volume = 0.09) {
  if (audio?.state !== 'running' || userMuted || hostMuted) return;
  const len = Math.max(1, Math.floor(audio.sampleRate * length));
  const buf = audio.createBuffer(1, len, audio.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = audio.createBufferSource(), g = audio.createGain();
  src.buffer = buf;
  g.gain.value = volume;
  src.connect(g).connect(output);
  src.start();
}

function burst(count, color, lift = 10, x = runnerX, spread = 200) {
  for (let i = 0; i < count; i++) {
    const life = 0.16 + Math.random() * 0.28;
    particles.push({
      x, y: floor - height - lift,
      vx: (Math.random() - 0.62) * spread - 40,
      vy: -40 - Math.random() * 210,
      life, max: life,
      len: 4 + Math.random() * 7,
      rot: Math.random() * Math.PI,
      color,
    });
  }
}

function addRing(x, y, r0, r1, color, life = 0.24) {
  rings.push({ x, y, r0, r1, color, life, max: life });
}

function addPopup(x, y, text, color = null, big = false) {
  popups.push({ x, y, text, color, big, life: 0.78, max: 0.78 });
}

function bumpChain(steps = 1) {
  chainSteps += steps;
  mult = Math.min(8, 1 + Math.floor(chainSteps / 2));
  if (mult > maxMult) maxMult = mult;
  chainPill.textContent = `×${mult}`;
  chainPill.hidden = mult <= 1;
  chainPill.classList.toggle('hot', mult >= 4);
}

function resetChain() {
  chainSteps = 0;
  mult = 1;
  chainPill.hidden = true;
  chainPill.classList.remove('hot');
}

function updateChargeUI() {
  const cap = fullCharge();
  document.body.classList.toggle('overdrive', overdrive > 0);
  energy.setAttribute('aria-label', `${charge} of ${cap} volts`);
  cells.forEach((cell, i) => {
    const visible = i <= cap;
    cell.hidden = !visible;
    cell.classList.toggle('over', i === cap);
    cell.classList.toggle('lit', overdrive > 0 ? true : i < charge);
  });
}

function setCharge(value) {
  charge = Math.max(0, Math.min(fullCharge(), value));
  updateChargeUI();
}

function renderShop() {
  const wrap = el('perks');
  if (!wrap) return;
  wrap.replaceChildren();
  for (const u of UPGRADES) {
    const lv = upLv(u.id);
    const cost = upgCost(u, lv);
    const can = save.coins >= cost;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'perk' + (can ? ' can' : ' locked');
    btn.title = u.tip;
    btn.disabled = !can;
    btn.innerHTML = `${u.svg}<span class="name">${u.name}<em>LV.${lv}</em></span><small>${cost}A</small>`;
    btn.onclick = (e) => {
      e.stopPropagation();
      if (!can) return;
      unlockAudio();
      save.coins -= cost;
      save.up[u.id] = lv + 1;
      persistSave();
      tone(520, 1040, 0.14, 0.09, 'triangle');
      renderBriefMeta();
    };
    wrap.append(btn);
  }
}

function renderBriefMeta() {
  el('rank-stamp').textContent = `R${String(save.rank).padStart(2, '0')}`;
  el('coin-bank').textContent = `${save.coins}A`;
  if (coinsHud) coinsHud.textContent = `${save.coins}A`;
  el('mission-line').textContent = mode === 'over'
    ? missionSpec(save.mission).text
    : (save.best ? `BEST ${save.best}` : TITLE_TAUNTS[Math.floor(Math.random() * TITLE_TAUNTS.length)]);
  renderShop();
}

function jump(scale = 1) {
  const bootBoost = 1 + Math.min(0.32, (upLv('boots') - 1) * 0.035);
  height = Math.max(height, 0.5);
  velocity = LIFT * scale * bootBoost;
  buffer = 0;
  coyote = 0;
  slamming = false;
  burst(7, pal().ink, 4);
  tone(210 * scale, 520 * scale, 0.1, 0.08, 'triangle');
}

function fastDrop() {
  if (mode !== 'play' || height <= 4 || slamming) return;
  slamming = true;
  jumpHeld = false;
  velocity = Math.min(velocity, -920);
  burst(7, pal().red, 22);
  tone(440, 120, 0.085, 0.075, 'sawtooth');
}

function syncPlay() {
  const running = mode === 'play';
  const playing = running && !paused();
  if (playing !== active) {
    active = playing;
    if (playing) {
      last = performance.now();
      k.gameplayStart();
    } else k.gameplayStop();
  }
  energy.hidden = !running;
  hold.hidden = !running || hostPaused;
  hold.setAttribute('aria-label', playerPaused ? 'Resume run' : 'Pause run');
  el('hold-icon').textContent = playerPaused ? '▶' : 'Ⅱ';
  pauseLabel.hidden = !running || playing;
  el('resume-hint').hidden = hostPaused;
  if (!playing) { buffer = 0; jumpHeld = false; }
  syncVolume();
  queueFrame();
}

function togglePause() {
  if (mode !== 'play' || hostPaused || hidden) return;
  playerPaused = !playerPaused;
  if (!playerPaused) unlockAudio();
  syncPlay();
}

function syncPaperTheme() {
  const p = pal();
  document.documentElement.style.setProperty('--paper', p.paper);
  field.style.background = p.paper;
}

function updateZone(distM) {
  let z = 0;
  for (let i = ZONES.length - 1; i >= 0; i--) {
    if (distM >= ZONES[i].at) { z = i; break; }
  }
  if (z !== activeZone) {
    activeZone = z;
    syncPaperTheme();
    addPopup(w * 0.5, floor - 165, `ZONE ${z + 1} · ${ZONES[z].name}`, ZONES[z].ink, true);
    tone(360, 720, 0.2, 0.09, 'triangle');
  }
}

function checkMissionLive() {
  if (missionCleared) return;
  const spec = missionSpec(save.mission);
  const runStats = { distM: Math.floor(travel / 10), stomps, grazes, smashes, overdrives, maxMult, score: scoreTotal() };
  if (spec.check(runStats)) {
    missionCleared = true;
    save.mission++;
    save.rank++;
    persistSave();
    addPopup(w * 0.5, floor - 195, `RANK ${String(save.rank).padStart(2, '0')} UP!`, pal().red, true);
    tone(523, 1046, 0.24, 0.1, 'triangle');
    tone(659, 1318, 0.22, 0.08, 'sine');
  }
}

function start() {
  travel = scroll = elapsed = height = velocity = buffer = coyote = 0;
  gates = shieldSpentUntil = accumulator = bonus = smashes = stomps = grazes = overdrives = overdrive = hitStop = shake = 0;
  runCoins = 0;
  lastCoinDist = 0;
  if (coinsHud) coinsHud.textContent = `${save.coins}A`;
  slamming = false;
  grinding = false;
  jumpHeld = false;
  activeZone = 0;
  missionCleared = false;
  resetChain();
  setCharge(0);
  syncPaperTheme();
  speed = BASE;
  updateCamera();
  obstacles = [
    { kind: 'pylon', at: 470, width: 32, height: 34, bolt: true, boltY: BOLT_HEIGHT },
  ];
  skyBolts = [];
  spawnAt = 470 + BASE * 1.38;
  particles = [];
  rings = [];
  popups = [];
  scratches = Array.from({ length: 16 }, (_, i) => ({ x: i * 110 + Math.random() * 50, h: 36 + Math.random() * 52, wire: i % 2 === 0 }));
  scarf = Array.from({ length: 7 }, () => ({ x: runnerX, y: floor - 36 }));
  mode = 'play';
  brief.hidden = true;
  syncPlay();
  jump(1);
}

function showResult() {
  const bits = [`${scoreTotal()} pts`, `+${runCoins}A`];
  if (stomps) bits.push(`${stomps} stomp`);
  if (smashes) bits.push(`${smashes} smash`);
  bits.push(`Best ${save.best}`);
  el('message').hidden = false;
  el('message').textContent = (missionCleared ? 'RANK UP! · ' : '') + bits.join(' · ');
}

function crash() {
  mode = 'over';
  overAt = performance.now() + 200;
  shake = 9;
  overdrive = 0;
  document.body.classList.remove('overdrive');
  syncPaperTheme();
  burst(28, pal().red, 18, runnerX, 270);
  burst(16, pal().ink, 18, runnerX, 220);
  addRing(runnerX, floor - height - 22, 8, 68, pal().red, 0.34);
  noiseSnap(0.16, 0.14);
  tone(150, 32, 0.3, 0.14, 'sawtooth');
  const sc = scoreTotal();
  if (sc > save.best) save.best = sc;
  persistSave();
  syncPlay();
  k.complete({ score: sc });
  renderBriefMeta();
  el('headline').innerHTML = sc >= save.best && sc > 0 ? 'NEW<br><em>BEST!</em>' : DEATH_TAUNTS[Math.floor(Math.random() * DEATH_TAUNTS.length)];
  showResult();
  el('action-label').textContent = 'AGAIN';
  brief.classList.add('ended');
  brief.hidden = false;
}

function triggerOverdrive() {
  const overDur = 5.2 + Math.min(7.5, (upLv('over') - 1) * 0.8);
  overdrive = overDur;
  overdrives++;
  bonus += Math.round(60 * mult * (1 + (upLv('over') - 1) * 0.15));
  addCoins(6);
  bumpChain(2);
  hitStop = 0.032;
  shake = 6;
  document.body.classList.add('overdrive');
  syncPaperTheme();
  addRing(runnerX, floor - height - 26, 12, 92, OVER_PAL.red, 0.36);
  addPopup(runnerX + 26, floor - height - 68, 'OVERDRIVE!!', OVER_PAL.chalk, true);
  noiseSnap(0.12, 0.1);
  tone(420, 1480, 0.28, 0.11, 'sawtooth');
  tone(780, 1920, 0.22, 0.08, 'triangle');
  updateChargeUI();
  checkMissionLive();
}

function collectBolt(xScreen, yHeight) {
  burst(14, pal().red, yHeight - height, xScreen, 200);
  addRing(xScreen, floor - yHeight, 6, 36, pal().ink, 0.22);
  bumpChain(1);
  const cGain = 3 + (upLv('magnet') - 1);
  addCoins(cGain);
  const maxOver = 6.5 + (upLv('over') - 1) * 1.0;
  if (overdrive > 0) {
    overdrive = Math.min(maxOver, overdrive + 1.15);
    bonus += 35 * mult;
    addPopup(xScreen, floor - yHeight - 16, `+${cGain}A EXTEND`, OVER_PAL.chalk);
    tone(880, 1480, 0.14, 0.08, 'sine');
  } else if (charge >= fullCharge()) {
    triggerOverdrive();
  } else {
    setCharge(charge + 1);
    bonus += 20 * mult;
    const ready = charge === fullCharge();
    const msg = ready ? 'SHIELD ON!' : `+${cGain}A`;
    addPopup(xScreen, floor - yHeight - 16, msg, ready ? pal().red : pal().ink, ready);
    tone(440 + charge * 160, ready ? 1560 : 980, 0.16, 0.09, 'triangle');
  }
  updateChargeUI();
  checkMissionLive();
}

function spawnNextObstacle() {
  const distM = Math.floor(travel / 10);
  const t = Math.min(1, (speed - BASE) / (MAX - BASE));
  gates++;

  // Introduce variety FAST: rails, crates, overhead beams, coils!
  if (distM >= 68 && gates % 5 === 1) {
    // Elevated Grind Wire: land on top to grind for sparks + bolts, or run safely under!
    const rw = 165 + t * 55;
    obstacles.push({ kind: 'rail', at: spawnAt, width: rw, height: 68 });
    skyBolts.push({ at: spawnAt + rw * 0.35, y: 102, collected: false });
    skyBolts.push({ at: spawnAt + rw * 0.72, y: 102, collected: false });
    spawnAt += rw + speed * (0.95 - 0.14 * t);
    return;
  }

  if (distM >= 85 && gates % 6 === 0) {
    obstacles.push({ kind: 'coil', at: spawnAt, width: 42, height: 14, used: false });
    const arcSpan = speed * 0.64;
    for (let i = 0; i < 3; i++) {
      const f = (i + 1) / 4;
      skyBolts.push({ at: spawnAt + 60 + arcSpan * f, y: 146 + Math.sin(f * Math.PI) * 58, collected: false });
    }
    spawnAt += speed * (1.52 - 0.16 * t);
    return;
  }

  if (distM >= 48 && gates % 4 === 2) {
    // Stompable Cracked Crate! Jump over safely OR Fast-Drop stomp on top for bounce + volt + big points!
    obstacles.push({
      kind: 'crate',
      at: spawnAt,
      width: 44,
      height: 38,
      bolt: gates % 8 === 2,
      boltY: 132,
    });
    spawnAt += speed * (1.18 - 0.22 * t + Math.random() * 0.28);
    return;
  }

  if (distM >= 32 && gates % 4 === 0) {
    // Overhead Wire Beam: sprint closely under for GRAZE + chain, or vault over for high bolt!
    obstacles.push({
      kind: 'overhead',
      at: spawnAt,
      width: 68 + t * 18,
      bottom: 62,
      top: 90,
      bolt: true,
      boltY: 142,
    });
    spawnAt += speed * (1.22 - 0.2 * t + Math.random() * 0.3);
    return;
  }

  const twin = gates % 5 === 3;
  const wide = gates % 3 === 2 || Math.random() < t * 0.38;
  const width = twin ? 92 : wide ? 46 + t * 12 : 28 + Math.random() * 12;
  const hObs = twin ? 26 : wide ? 26 + t * 8 : 34 + Math.random() * (10 + 7 * t);
  obstacles.push({ kind: twin ? 'twin' : 'pylon', at: spawnAt, width, height: hObs, bolt: true, boltY: BOLT_HEIGHT });
  spawnAt += speed * (1.2 - 0.26 * t + Math.random() * 0.42);
}

function update(dt) {
  if (shake > 0) shake = Math.max(0, shake - dt * 28);
  if (beatPulse > 0) beatPulse = Math.max(0, beatPulse - dt * 5);

  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    if (p.life <= 0) particles.splice(i, 1);
    else { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 420 * dt; p.rot += dt * 9; }
  }
  for (let i = rings.length - 1; i >= 0; i--) {
    rings[i].life -= dt;
    if (rings[i].life <= 0) rings.splice(i, 1);
  }
  for (let i = popups.length - 1; i >= 0; i--) {
    popups[i].life -= dt;
    popups[i].y -= 36 * dt;
    if (popups[i].life <= 0) popups.splice(i, 1);
  }

  if (mode !== 'play') return;
  if (hitStop > 0) {
    hitStop = Math.max(0, hitStop - dt);
    return;
  }

  elapsed += dt;
  stepMusic();
  const prevOver = overdrive;
  if (overdrive > 0) {
    overdrive = Math.max(0, overdrive - dt);
    if (overdrive === 0 && prevOver > 0) {
      document.body.classList.remove('overdrive');
      syncPaperTheme();
      updateChargeUI();
    }
  }

  const speedBoost = overdrive > 0 ? 88 : 0;
  speed = Math.min(MAX, BASE + elapsed * 5.8) + speedBoost;
  travel += speed * dt;
  updateCamera();
  scroll += speed * projection * dt;

  // Vertical physics with variable jump height, rail-grinding, & fast-drop stomp
  grinding = false;
  for (const o of obstacles) {
    if (o.kind !== 'rail') continue;
    const offset = o.at - travel;
    if (offset <= 12 && offset + o.width >= -12 && velocity <= 0 && !slamming && height >= o.height - 12 && height <= o.height + 16) {
      height = o.height;
      velocity = 0;
      coyote = 0.1;
      grinding = true;
      bonus += dt * 45 * mult;
      if (Math.random() < 0.38) burst(1, pal().red, 2, runnerX - 4, 90);
      if (!o.grazed) {
        o.grazed = true;
        bumpChain(1);
        const waxAmp = 4 + (upLv('magnet') - 1) * 2;
        addCoins(waxAmp);
        addPopup(runnerX + 12, floor - height - 54, `GRIND +${waxAmp}A!`, pal().red, true);
        tone(320, 640, 0.12, 0.07, 'sawtooth');
      }
      break;
    }
  }

  if (!grinding && (height > 0 || velocity > 0)) {
    const grav = slamming ? GRAVITY * 2.6 : (jumpHeld && velocity > 0 ? GRAVITY * 0.78 : GRAVITY);
    height += velocity * dt;
    velocity -= grav * dt;
    if (height <= 0) {
      height = 0;
      velocity = 0;
      coyote = 0.09;
      if (slamming) {
        slamming = false;
        shake = Math.max(shake, 3.2);
        burst(12, pal().ink, 3);
        noiseSnap(0.05, 0.07);
        tone(130, 62, 0.07, 0.08);
        // WAX Lv 2+ landing shockwave shatters nearby ground hazards right ahead!
        if (upLv('magnet') >= 2) {
          const blastReach = 68 + Math.min(180, upLv('magnet') * 14);
          addRing(runnerX + 18, floor - 6, 8, blastReach * 0.7, pal().red, 0.25);
          for (const o of obstacles) {
            if (o.cleared || o.broken || o.kind === 'rail' || o.kind === 'coil' || o.kind === 'overhead') continue;
            const off = o.at - travel;
            if (off > -10 && off < blastReach) {
              o.broken = o.cleared = true;
              smashes++;
              bumpChain(1);
              bonus += 60 * mult;
              addCoins(4);
              burst(18, pal().red, 16, runnerX + off * projection, 220);
              addPopup(runnerX + off * projection, floor - 52, 'SHOCK +4A!', pal().red, true);
            }
          }
        }
      } else {
        burst(4, pal().ink, 2);
      }
    }
  } else {
    coyote = 0.09;
  }

  if (buffer > 0 && (height === 0 || coyote > 0 || grinding)) jump(1);
  buffer = Math.max(0, buffer - dt);
  if (height > 0) coyote = Math.max(0, coyote - dt);

  // Update whip-scarf
  const headX = runnerX - 2, headY = floor - height - 38;
  scarf[0].x = headX;
  scarf[0].y = headY;
  for (let i = 1; i < scarf.length; i++) {
    const prev = scarf[i - 1], cur = scarf[i];
    cur.x += (prev.x - 10 - cur.x) * Math.min(1, dt * 28);
    cur.y += (prev.y + Math.sin(elapsed * 20 + i * 0.85) * 4 - cur.y) * Math.min(1, dt * 19);
  }

  while (spawnAt - travel < Math.max(w, 1400)) spawnNextObstacle();
  while (obstacles.length && (obstacles[0].at + obstacles[0].width - travel) * projection < -runnerX - 40) obstacles.shift();
  while (skyBolts.length && (skyBolts[0].at - travel) * projection < -runnerX - 40) skyBolts.shift();

  const distM = Math.floor(travel / 10);
  if (distM - lastCoinDist >= 25) {
    lastCoinDist = Math.floor(distM / 25) * 25;
    addCoins(2);
  }
  updateZone(distM);
  const sc = scoreTotal();
  if (sc > save.best) save.best = sc;
  checkMissionLive();

  const pullR = 26;
  for (const sb of skyBolts) {
    if (sb.collected) continue;
    const sx = (sb.at - travel) * projection;
    if (Math.abs(sx) <= pullR && Math.abs((height + 28) - sb.y) <= pullR + 5) {
      sb.collected = true;
      collectBolt(runnerX + sx, sb.y);
    }
  }

  for (const o of obstacles) {
    const offset = o.at - travel;
    if (offset * projection > 50) break;
    if (o.cleared) continue;
    const right = offset + o.width;

    // Elevated rail-grind wire is never lethal — handled in vertical physics above
    if (o.kind === 'rail') {
      if (right <= -13) o.cleared = true;
      continue;
    }

    // Spring-coil pad
    if (o.kind === 'coil') {
      if (!o.used && offset <= 18 && right > -16 && height <= 22) {
        o.used = true;
        o.cleared = true;
        jump(1.3 + Math.min(0.45, (upLv('boots') - 1) * 0.05));
        bonus += 25 * mult;
        addCoins(3);
        bumpChain(1);
        addRing(runnerX, floor - 6, 6, 46, pal().red, 0.25);
        addPopup(runnerX + 18, floor - 52, 'BOING +3A!', pal().red, true);
        tone(240, 960, 0.22, 0.1, 'triangle');
      }
      continue;
    }

    // Overhead bolt pickup
    if (o.bolt && !o.collected) {
      const center = (offset + right) * projection / 2;
      const by = o.boltY || BOLT_HEIGHT;
      if (Math.abs(center - 4) <= pullR && Math.abs((height + 34) - by) <= pullR + 4) {
        o.collected = true;
        collectBolt(runnerX + center, by);
      }
    }

    const overlapX = offset <= 13 && right > -12;

    // STOMPABLE CRATE: descending onto its top smashes it and bounces you!
    if (o.kind === 'crate' && overlapX && velocity < -40 && height >= o.height - 16 && height <= o.height + 24) {
      o.broken = o.cleared = true;
      stomps++;
      bumpChain(2);
      const pts = 100 * mult;
      bonus += pts;
      addCoins(6);
      hitStop = 0.03;
      shake = 5.5;
      jump(1.12 + Math.min(0.45, (upLv('boots') - 1) * 0.055));
      burst(22, pal().ink, o.height, runnerX + 6, 260);
      burst(10, pal().red, o.height, runnerX + 6, 210);
      addRing(runnerX + 6, floor - o.height, 8, 54, pal().red, 0.26);
      addPopup(runnerX + 20, floor - o.height - 34, `STOMP +6A!`, pal().red, true);
      noiseSnap(0.09, 0.12);
      tone(190, 580, 0.16, 0.1, 'triangle');
      // Stomp awards +1 volt charge (or triggers Overdrive!)
      if (overdrive > 0) overdrive = Math.min(6.5 + (upLv('over') - 1) * 1.0, overdrive + 0.8);
      else if (charge >= fullCharge()) triggerOverdrive();
      else setCharge(charge + 1);
      checkMissionLive();
      continue;
    }

    let collided = false;
    if (overlapX) {
      if (o.kind === 'overhead') {
        const runnerTop = height + 46, runnerBottom = height + 4;
        collided = runnerTop > o.bottom && runnerBottom < o.top;
        // Track safe close pass underneath!
        if (!collided && runnerTop <= o.bottom && !o.grazed) {
          o.grazed = true;
          grazes++;
          bumpChain(1);
          const pts = 40 * mult;
          bonus += pts;
          const gAmp = 3 + (upLv('magnet') - 1);
          addCoins(gAmp);
          addPopup(runnerX + 12, floor - 66, `DUCK +${gAmp}A`, pal().ink);
          tone(540, 820, 0.09, 0.06, 'sine');
          checkMissionLive();
        }
      } else {
        collided = height + 5 < o.height;
        // Track tight vault GRAZE right over a pylon or crate!
        if (!collided && height >= o.height - 5 && height < o.height + 28 && !o.grazed) {
          o.grazed = true;
          grazes++;
          bumpChain(1);
          const pts = 40 * mult;
          bonus += pts;
          const gAmp = 3 + (upLv('magnet') - 1);
          addCoins(gAmp);
          burst(6, pal().red, height, runnerX, 120);
          addPopup(runnerX + 16, floor - height - 48, `GRAZE +${gAmp}A`, pal().red);
          tone(680, 1120, 0.09, 0.065, 'sine');
          checkMissionLive();
        }
      }
    }

    if (collided) {
      if (overdrive > 0) {
        o.broken = o.cleared = true;
        smashes++;
        overdrive = Math.min(6.5 + (upLv('over') - 1) * 1.0, overdrive + 0.55);
        bumpChain(1);
        const pts = Math.round(80 * mult * (1 + (upLv('over') - 1) * 0.15));
        bonus += pts;
        addCoins(4);
        hitStop = 0.028;
        shake = 6;
        burst(24, OVER_PAL.red, 18, runnerX + 8, 280);
        burst(14, OVER_PAL.chalk, 18, runnerX + 8, 230);
        addRing(runnerX + 8, floor - 22, 10, 62, OVER_PAL.chalk, 0.28);
        addPopup(runnerX + 24, floor - 58, `CRACK +4A`, OVER_PAL.chalk, true);
        noiseSnap(0.09, 0.13);
        tone(560, 110, 0.15, 0.11, 'sawtooth');
        checkMissionLive();
        continue;
      }
      if (charge >= fullCharge()) {
        o.broken = o.cleared = true;
        setCharge(0);
        resetChain();
        shieldSpentUntil = elapsed + 0.8;
        hitStop = 0.032;
        shake = 6.5;
        burst(24, pal().red, 18, runnerX + 6, 260);
        addRing(runnerX, floor - 24, 14, 72, pal().ink, 0.32);
        addPopup(runnerX + 20, floor - 62, 'SHIELD BROKE!', pal().red, true);
        noiseSnap(0.12, 0.12);
        tone(700, 90, 0.22, 0.11);
        continue;
      }
      crash();
      break;
    }

    if (right <= -13) {
      o.cleared = true;
      if (!o.collected && !o.grazed) {
        tone(380, 520, 0.06, 0.03);
      }
    }
  }

  if (shieldSpentUntil && elapsed >= shieldSpentUntil) {
    shieldSpentUntil = 0;
    updateChargeUI();
  }
}

function updateCamera() {
  projection = Math.min(1, w / Math.max(500, speed * 1.02));
}

function resize() {
  const ratio = Math.min(2, devicePixelRatio || 1);
  const width = field.clientWidth, heightPx = field.clientHeight;
  if (!width || !heightPx) return;
  const previousX = runnerX, previousFloor = floor;
  const scale = Math.min(1.26, width / 300, heightPx / 240);
  w = width / scale;
  h = heightPx / scale;
  floor = h * (h > w && heightPx > 480 ? 0.72 : 0.78);
  updateCamera();
  runnerX = w * 0.17;
  for (const p of particles) { p.x += runnerX - previousX; p.y += floor - previousFloor; }
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(heightPx * ratio);
  transform = scale * ratio;
  draw();
}

function drawBackdrop() {
  const p = pal();
  ctx.fillStyle = p.paper;
  ctx.fillRect(0, 0, w, h);

  // Beat-synced zine sun-stamp in top-right sky
  ctx.save();
  ctx.fillStyle = overdrive > 0 ? '#2b241f' : p.hill;
  ctx.beginPath();
  ctx.arc(w * 0.82, floor * 0.34, 28 + beatPulse * 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Subtle paper tooth speckles (no grids, no gradients, no glow)
  ctx.fillStyle = overdrive > 0 ? '#ffffff0c' : '#0000000c';
  for (let i = 0; i < 38; i++) {
    const sx = ((i * 197 + 41) % Math.max(1, Math.floor(w)));
    const sy = ((i * 131 + 29) % Math.max(1, Math.floor(h)));
    ctx.fillRect(sx, sy, 2, 2);
  }

  // Sparse hand-scratched telegraph poles & sagging telephone wire in the far distance
  ctx.strokeStyle = overdrive > 0 ? '#3a322c' : p.hill;
  ctx.lineWidth = 1.8;
  const poleGap = 190;
  const off = (scroll * 0.22) % poleGap;
  let prevTopX = null, prevTopY = null;
  for (let x = -poleGap - off; x < w + poleGap; x += poleGap) {
    const idx = Math.round((x + scroll * 0.22) / poleGap);
    const poleH = 68 + ((Math.abs(idx) * 37) % 34);
    const lean = ((idx % 3) - 1) * 4;
    const tx = x + lean, ty = floor - poleH;
    ctx.beginPath();
    ctx.moveTo(x, floor);
    ctx.lineTo(tx, ty);
    ctx.moveTo(tx - 11, ty + 8);
    ctx.lineTo(tx + 11, ty + 6);
    ctx.stroke();
    if (prevTopX !== null) {
      ctx.beginPath();
      ctx.moveTo(prevTopX, prevTopY + 7);
      ctx.quadraticCurveTo((prevTopX + tx) * 0.5, Math.max(prevTopY, ty) + 28, tx, ty + 7);
      ctx.stroke();
    }
    prevTopX = tx; prevTopY = ty;
  }

  // Subtle zone name watermark stamped in raw block type under the ground
  ctx.fillStyle = overdrive > 0 ? '#2b241f' : p.hill;
  ctx.font = '900 11px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'left';
  const zTxt = overdrive > 0 ? 'OVERDRIVE // SMASH EVERYTHING' : `ZONE 0${activeZone + 1} // ${ZONES[activeZone].name}`;
  ctx.fillText(zTxt, 14, floor + 34);
}

function drawTrack() {
  const p = pal();
  // Rough hand-inked ground line (double-stroked linocut weight)
  ctx.strokeStyle = p.ink;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(0, floor + boil(1) * 0.4);
  for (let x = 40; x <= w + 40; x += 40) {
    ctx.lineTo(x, floor + Math.sin((x + scroll) * 0.04) * 1.1);
  }
  ctx.stroke();

  // Cross-hatched ground ink dashes scrolling past
  ctx.strokeStyle = p.ink;
  ctx.lineWidth = 1.6;
  const tickGap = 36;
  const first = Math.floor(scroll / tickGap);
  for (let i = first; i <= first + Math.ceil(w / tickGap) + 1; i++) {
    const x = i * tickGap - scroll;
    const major = i % 5 === 0;
    ctx.beginPath();
    ctx.moveTo(x, floor + 2);
    ctx.lineTo(x - (major ? 7 : 4), floor + (major ? 14 : 8));
    ctx.stroke();
  }
}

function drawPylon(x, width, hObs) {
  const p = pal();
  const y = floor - hObs;
  const b1 = boil(2), b2 = boil(3);
  ctx.save();
  ctx.fillStyle = p.ink;
  ctx.beginPath();
  ctx.moveTo(x + 1, floor);
  ctx.lineTo(x + width * 0.5 + b1, y + b2);
  ctx.lineTo(x + width - 1, floor);
  ctx.closePath();
  ctx.fill();

  // Sharp jagged danger stripe in vermilion
  ctx.strokeStyle = p.red;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(x + width * 0.25, floor - hObs * 0.44);
  ctx.lineTo(x + width * 0.75, floor - hObs * 0.44);
  ctx.stroke();

  // Crackling spark V on top
  ctx.strokeStyle = p.red;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x + width * 0.5 - 5, y - 5);
  ctx.lineTo(x + width * 0.5, y + 1);
  ctx.lineTo(x + width * 0.5 + 5, y - 5);
  ctx.stroke();
  ctx.restore();
}

function drawCrate(x, width, hObs) {
  const p = pal();
  const y = floor - hObs;
  ctx.save();
  // Chalk-filled wooden zine crate with bold red X = STOMP TARGET!
  ctx.fillStyle = p.chalk;
  ctx.strokeStyle = p.ink;
  ctx.lineWidth = 3;
  ctx.fillRect(x, y, width, hObs);
  ctx.strokeRect(x, y, width, hObs);

  // Red stomp-me X and downward arrow cue on top
  ctx.strokeStyle = p.red;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x + 6, y + 6); ctx.lineTo(x + width - 6, y + hObs - 6);
  ctx.moveTo(x + width - 6, y + 6); ctx.lineTo(x + 6, y + hObs - 6);
  ctx.stroke();

  // Little bouncing downward chevron above crate inviting a fast-drop stomp
  const cx = x + width * 0.5;
  const bob = Math.sin(elapsed * 10) * 2.5;
  ctx.strokeStyle = p.red;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(cx - 6, y - 12 + bob);
  ctx.lineTo(cx, y - 5 + bob);
  ctx.lineTo(cx + 6, y - 12 + bob);
  ctx.stroke();
  ctx.restore();
}

function drawOverheadBeam(x, width, bottom, top) {
  const p = pal();
  const yTop = floor - top;
  const beamH = top - bottom;
  ctx.save();
  // Hanging ink wires
  ctx.strokeStyle = p.ink;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(x + 8, 0); ctx.lineTo(x + 8, yTop);
  ctx.moveTo(x + width - 8, 0); ctx.lineTo(x + width - 8, yTop);
  ctx.stroke();

  // Thick inked hazard beam with red diagonal slashes
  ctx.fillStyle = p.ink;
  ctx.fillRect(x, yTop, width, beamH);
  ctx.strokeStyle = p.red;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  for (let px = x + 6; px < x + width - 4; px += 12) {
    ctx.moveTo(px, yTop + beamH - 3);
    ctx.lineTo(px + 6, yTop + 3);
  }
  ctx.stroke();
  ctx.restore();
}

function drawCoil(x, width, used) {
  const p = pal();
  ctx.save();
  const hCoil = used ? 24 : 15;
  ctx.strokeStyle = p.ink;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x + 6, floor);
  ctx.lineTo(x + width - 6, floor - hCoil * 0.35);
  ctx.lineTo(x + 6, floor - hCoil * 0.7);
  ctx.lineTo(x + width - 6, floor - hCoil);
  ctx.stroke();
  ctx.fillStyle = p.red;
  ctx.fillRect(x + 1, floor - hCoil - 4, width - 2, 5);
  ctx.restore();
}

const boltPath = new Path2D('M 3 -12 L -8 2 H -1 L -3 12 L 8 -2 H 1 Z');
function drawVoltNode(x, yHeight) {
  const p = pal();
  ctx.save();
  ctx.translate(x + boil(5) * 0.5, floor - yHeight + boil(6) * 0.5);
  const pulse = 1 + Math.sin(elapsed * 10) * 0.08;
  ctx.scale(pulse, pulse);
  ctx.fillStyle = p.chalk;
  ctx.strokeStyle = p.ink;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(0, 0, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = charge >= fullCharge() || overdrive > 0 ? p.red : p.ink;
  ctx.fill(boltPath);
  ctx.restore();
}

function drawRail(x, width, hRail) {
  const p = pal();
  const y = floor - hRail;
  ctx.save();
  // End insulator posts
  ctx.strokeStyle = p.ink;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x + 4, floor); ctx.lineTo(x + 4, y);
  ctx.moveTo(x + width - 4, floor); ctx.lineTo(x + width - 4, y);
  ctx.stroke();
  // Thick live grind rail with red top highlight
  ctx.strokeStyle = p.ink;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(x, y); ctx.lineTo(x + width, y);
  ctx.stroke();
  ctx.strokeStyle = p.red;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x + 4, y - 2); ctx.lineTo(x + width - 4, y - 2);
  ctx.stroke();
  ctx.restore();
}

function drawGate(x, o) {
  if (o.broken) return;
  const width = o.width * projection;
  if (o.kind === 'rail') return drawRail(x, width, o.height);
  if (o.kind === 'coil') return drawCoil(x, width, o.used);
  if (o.kind === 'crate') drawCrate(x, width, o.height);
  else if (o.kind === 'overhead') drawOverheadBeam(x, width, o.bottom, o.top);
  else if (o.kind === 'twin') {
    const side = 28 * projection;
    drawPylon(x, side, o.height);
    ctx.strokeStyle = pal().red;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(x + side - 2, floor - 10);
    ctx.lineTo(x + width * 0.5, floor - 16 + Math.sin(elapsed * 36) * 4);
    ctx.lineTo(x + width - side + 2, floor - 10);
    ctx.stroke();
    drawPylon(x + width - side, side, o.height);
  } else {
    drawPylon(x, width, o.height);
  }
  if (mode !== 'over' && o.bolt && !o.collected && !o.cleared) {
    drawVoltNode(x + width * 0.5, o.boltY || BOLT_HEIGHT);
  }
}

function drawStickman() {
  const p = pal();
  const x = mode === 'title' ? w * 0.72 : runnerX;
  const y = floor - height;

  // Hand-scratched ground shadow
  ctx.fillStyle = overdrive > 0 ? '#fbf7e630' : '#14120f28';
  ctx.beginPath();
  ctx.ellipse(x, floor + 2, Math.max(8, 22 - height * 0.1), 3, 0, 0, Math.PI * 2);
  ctx.fill();

  // Whipping red ink scarf
  if (mode === 'play' && scarf.length > 1) {
    ctx.save();
    ctx.strokeStyle = p.red;
    ctx.lineWidth = overdrive > 0 ? 5.5 : 4.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(scarf[0].x, scarf[0].y);
    for (let i = 1; i < scarf.length; i++) ctx.lineTo(scarf[i].x, scarf[i].y);
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.translate(x, y);

  // Hand-drawn Faraday shield circle or Overdrive jagged aura
  if (mode === 'play' && (charge >= fullCharge() || overdrive > 0)) {
    const isOver = overdrive > 0;
    ctx.strokeStyle = isOver ? p.red : p.ink;
    ctx.lineWidth = isOver ? 3.5 : 2.2;
    ctx.setLineDash(isOver ? [] : [7, 5]);
    ctx.beginPath();
    ctx.arc(0, -25, 31 + Math.sin(elapsed * (isOver ? 24 : 9)) * 2.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  if (mode === 'over') ctx.rotate(0.65);
  else if (slamming) ctx.rotate(0.32);
  else if (height > 0 && mode === 'play') ctx.rotate(Math.max(-0.3, Math.min(0.3, -velocity * 0.00048)));

  const runPhase = mode === 'play' ? elapsed * (16 + (speed - BASE) * 0.015) : elapsed * 5;
  const air = height > 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Articulated legs with lively boiling-ink feel
  const hipX = -2 + boil(7) * 0.5, hipY = -20;
  const a1 = air ? (slamming ? -0.45 : 0.8) : Math.sin(runPhase) * 0.92;
  const a2 = air ? (slamming ? 0.45 : -0.7) : Math.sin(runPhase + Math.PI) * 0.92;
  const drawLeg = (ang, wLine) => {
    const kx = hipX + Math.sin(ang) * 11.5;
    const ky = hipY + Math.cos(ang) * 11.5;
    const bend = air ? 0.95 : Math.max(0.14, -Math.cos(ang) * 0.85 + 0.55);
    const fx = kx + Math.sin(ang - bend) * 11.5;
    const fy = Math.min(-1, ky + Math.cos(ang - bend) * 11.5);
    ctx.strokeStyle = p.ink;
    ctx.lineWidth = wLine;
    ctx.beginPath();
    ctx.moveTo(hipX, hipY); ctx.lineTo(kx, ky); ctx.lineTo(fx, fy);
    ctx.stroke();
    // Chunky red high-top sneakers when SNEAKERS Lv 2+!
    if (upLv('boots') >= 2) {
      ctx.fillStyle = p.red;
      ctx.strokeStyle = p.ink;
      ctx.lineWidth = 1.6;
      ctx.fillRect(fx - 3, fy - 4, 9, 4.5);
      ctx.strokeRect(fx - 3, fy - 4, 9, 4.5);
    }
  };
  drawLeg(a2, 3.6);
  drawLeg(a1, 4.4);

  // Expressive leaning spine
  const neckX = 5 + boil(8) * 0.5, neckY = -39;
  ctx.strokeStyle = p.ink;
  ctx.lineWidth = 4.6;
  ctx.beginPath();
  ctx.moveTo(hipX, hipY); ctx.lineTo(neckX, neckY);
  ctx.stroke();

  // Pumping arms
  const shX = 3, shY = -34;
  const arm1 = air ? -1.0 : Math.sin(runPhase + Math.PI) * 0.95;
  const arm2 = air ? 0.85 : Math.sin(runPhase) * 0.95;
  const drawArm = (ang, wLine) => {
    const ex = shX + Math.sin(ang) * 9.5;
    const ey = shY + Math.cos(ang) * 9.5;
    const hx = ex + Math.sin(ang + 0.85) * 8.5;
    const hy = ey + Math.cos(ang + 0.85) * 8.5;
    ctx.strokeStyle = p.ink;
    ctx.lineWidth = wLine;
    ctx.beginPath();
    ctx.moveTo(shX, shY); ctx.lineTo(ex, ey); ctx.lineTo(hx, hy);
    ctx.stroke();
  };
  drawArm(arm2, 3.2);
  drawArm(arm1, 3.8);

  // Hand-drawn chalk head + iconic crimson visor slash
  ctx.fillStyle = p.chalk;
  ctx.strokeStyle = p.ink;
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.arc(neckX + 2, neckY - 8, 8.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = p.red;
  ctx.fillRect(neckX + 4, neckY - 10.5, 7.5, 3.8);

  // Crackling lightning coil antenna when CAPACITOR Lv 2+!
  if (upLv('over') >= 2) {
    ctx.strokeStyle = p.red;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(neckX + 1, neckY - 16);
    ctx.lineTo(neckX - 3, neckY - 22);
    ctx.lineTo(neckX + 2, neckY - 24);
    ctx.lineTo(neckX - 2, neckY - 29 - beatPulse * 2);
    ctx.stroke();
  }

  // Fast-drop downward speed lines around runner
  if (slamming && mode === 'play') {
    ctx.strokeStyle = p.red;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-14, -44); ctx.lineTo(-14, -64);
    ctx.moveTo(14, -38); ctx.lineTo(14, -58);
    ctx.stroke();
  }

  ctx.restore();
}

function draw() {
  if (!transform) return;
  ctx.setTransform(transform, 0, 0, transform, 0, 0);
  ctx.save();
  if (shake > 0.1) {
    ctx.translate((Math.random() - 0.5) * shake * 2, (Math.random() - 0.5) * shake * 2);
  }

  drawBackdrop();
  drawTrack();

  if (mode === 'title') {
    drawGate(w * 0.84, { kind: 'crate', width: 42, height: 38, bolt: true, boltY: 130 });
  } else {
    for (const sb of skyBolts) {
      if (sb.collected) continue;
      const sx = runnerX + (sb.at - travel) * projection;
      if (sx > -20 && sx < w + 20) drawVoltNode(sx, sb.y);
    }
    for (const o of obstacles) {
      const x = runnerX + (o.at - travel) * projection;
      if (x > w + 20) break;
      if (x + o.width * projection >= -20) drawGate(x, o);
    }
  }

  // Ink shockwave rings
  for (const rg of rings) {
    const p = 1 - rg.life / rg.max;
    const rad = rg.r0 + (rg.r1 - rg.r0) * p;
    ctx.globalAlpha = (1 - p) * 0.9;
    ctx.strokeStyle = rg.color;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(rg.x, rg.y, rad, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Hand-scratched debris ticks
  for (const pt of particles) {
    ctx.save();
    ctx.globalAlpha = pt.life / pt.max;
    ctx.translate(pt.x, pt.y);
    ctx.rotate(pt.rot);
    ctx.strokeStyle = pt.color;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-pt.len * 0.5, 0); ctx.lineTo(pt.len * 0.5, 0);
    ctx.stroke();
    ctx.restore();
  }
  ctx.globalAlpha = 1;

  drawStickman();

  // Zine stamp popups
  ctx.textAlign = 'center';
  for (const pop of popups) {
    ctx.globalAlpha = Math.min(1, pop.life / (pop.max * 0.45));
    ctx.font = pop.big ? '900 14px "Arial Black", Impact, sans-serif' : '900 11px ui-monospace, Menlo, monospace';
    ctx.fillStyle = pop.color || pal().ink;
    ctx.fillText(pop.text, pop.x, pop.y);
  }
  ctx.globalAlpha = 1;

  ctx.restore();

  const scoreStr = String(scoreTotal()).padStart(4, '0');
  if (distanceLabel.textContent !== scoreStr) distanceLabel.textContent = scoreStr;
}

let last = performance.now(), accumulator = 0, framePending = false;
function queueFrame() {
  if (framePending || paused() || (!active && !particles.length && !rings.length && !popups.length)) return;
  framePending = true;
  requestAnimationFrame(frame);
}
function frame(now) {
  pollPad(Math.min(0.05, Math.max(0, now - last) / 1000));
  if (!paused() && (active || particles.length || rings.length || popups.length)) {
    accumulator += Math.min(0.05, Math.max(0, now - last) / 1000);
    while (accumulator >= STEP) { update(STEP); accumulator -= STEP; }
    draw();
  }
  last = now;
  framePending = false;
  queueFrame();
}

function press(replay = false) {
  if (hostPaused || hidden) return;
  unlockAudio();
  if (playerPaused) { togglePause(); return; }
  if (mode === 'title' || (mode === 'over' && (replay || performance.now() >= overAt))) {
    start();
  } else if (mode === 'play') {
    jumpHeld = true;
    if (height === 0 || coyote > 0 || grinding) jump(1);
    else if (velocity < 0 && height < 48) buffer = 0.14;
  }
}

function releaseJump() {
  jumpHeld = false;
  if (mode === 'play' && velocity > 220 && !slamming) velocity *= 0.62;
}

field.addEventListener('pointerdown', (e) => {
  if (!e.isPrimary || e.button !== 0 || e.target.closest('button')) return;
  e.preventDefault();
  field.focus({ preventScroll: true });
  touchStartY = e.clientY;
  touchSwiped = false;
  press();
});
field.addEventListener('pointermove', (e) => {
  if (!e.isPrimary || touchStartY === null || touchSwiped) return;
  if (e.clientY - touchStartY > 26 && mode === 'play' && height > 4) {
    touchSwiped = true;
    fastDrop();
  }
});
field.addEventListener('pointerup', () => { touchStartY = null; touchSwiped = false; releaseJump(); });
field.addEventListener('pointercancel', () => { touchStartY = null; touchSwiped = false; releaseJump(); });

action.addEventListener('click', () => { field.focus({ preventScroll: true }); press(true); });
field.addEventListener('contextmenu', (e) => e.preventDefault());
hold.addEventListener('click', () => { hold.blur(); togglePause(); });

function updateSound() {
  const muted = userMuted || hostMuted;
  sound.setAttribute('aria-pressed', String(muted));
  sound.disabled = hostMuted;
  sound.setAttribute('aria-label', hostMuted ? 'Sound muted externally' : userMuted ? 'Unmute sound' : 'Mute sound');
  syncVolume();
  el('sound-icon').textContent = muted ? '×' : '♪';
}
sound.addEventListener('click', () => {
  sound.blur();
  userMuted = !userMuted;
  try { localStorage.setItem('volt-runner.sound', userMuted ? 'off' : 'on'); } catch { /* Optional */ }
  updateSound();
  unlockAudio();
});

addEventListener('keydown', (e) => {
  if (e.code === 'Space' || e.code === 'Enter' || e.code === 'ArrowUp' || e.code === 'KeyW') {
    if (e.target === sound || e.target === hold) return;
    e.preventDefault();
    if (!e.repeat) press(e.code === 'Enter' || e.target === action);
  } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
    e.preventDefault();
    if (!e.repeat) fastDrop();
  } else if (!e.repeat && mode === 'play' && (e.code === 'Escape' || e.code === 'KeyP')) {
    togglePause();
  } else if (!e.repeat && e.code === 'KeyM') {
    sound.click();
  }
});
addEventListener('keyup', (e) => {
  if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') releaseJump();
});

function leaveGame() {
  if (active) playerPaused = true;
  syncPlay();
  persistSave();
}
addEventListener('blur', leaveGame);
document.addEventListener('visibilitychange', () => { hidden = document.hidden; if (hidden) leaveGame(); else syncPlay(); });
addEventListener('pagehide', persistSave);
k.on('pause', () => { hostPaused = true; syncPlay(); });
k.on('resume', () => { hostPaused = false; syncPlay(); });
k.on('mute', () => { hostMuted = true; updateSound(); });
k.on('unmute', () => { hostMuted = false; updateSound(); });

setInterval(() => { if (!framePending && firstPad()) pollPad(1 / 30); }, 33);

updateSound();
renderBriefMeta();
syncPaperTheme();
resize();
new ResizeObserver(resize).observe(field);
k.ready();
