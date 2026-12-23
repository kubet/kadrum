import { kadrum } from './kadrum.min.js';

const SAVE = 'afterglow-arcade.v4';
const k = kadrum({ id: 'afterglow-arcade', optional: ['storage'] });
const byId = (id) => document.getElementById(id);
const canvas = byId('game');
const stage = canvas.closest('.stage');
const ctx = canvas.getContext('2d');
const ui = Object.fromEntries(
  ['stats', 'score', 'coins-hud', 'lives', 'sector', 'overlay', 'headline', 'message', 'shop', 'play', 'alt', 'sound', 'pause']
    .map((id) => [id, byId(id)])
);

const PAL = {
  bg: '#141311',
  wall: '#26231e',
  bone: '#f6eedb',
  gold: '#ffca28',
  coral: '#ff6a3d',
  orange: '#ff4719',
  lime: '#c2f52a',
  ink: '#100f0d',
  armor: '#3b3730',
  steel: '#5b564c',
};
const ROW_COLS = [PAL.bone, PAL.gold, PAL.coral, '#d9d0bc', '#e8a948'];

const TAUNTS_TITLE = ['SMASH THEIR FACES.', 'BET YOU DROP BALL 1.', 'THEY ARE STARING AT U.', 'NO MERCY.'];
const TAUNTS_OVER = ['CHOMPED.', 'TOO SLOW.', 'WRECKED.', 'LOL. AGAIN.', 'DROPPED IT.'];
const HIT_WORDS = ['BAM!', 'POW!', 'CRACK!', 'WHACK!', 'SMASH!'];

const TOOTH_SVG = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 2h10l-1 11-3-3.5h-2L4 13Z" fill="#f6eedb" stroke="#100f0d" stroke-width="1.6" stroke-linejoin="round"/></svg>';
const UPGRADES = [
  {
    id: 'ram', name: 'JAW', base: 25, rate: 1.48, sub: 'WIDE CHOMPER',
    svg: '<svg viewBox="0 0 40 30" aria-hidden="true"><path d="M5 14l4-7 4 7 4-6 3 6 3-6 4 6 4-7 4 7" fill="#f6eedb" stroke="#100f0d" stroke-width="1.8" stroke-linejoin="round"/><rect x="3" y="14" width="34" height="10" fill="#f6eedb" stroke="#100f0d" stroke-width="2"/><rect x="14" y="12" width="12" height="14" fill="#ff4719" stroke="#100f0d" stroke-width="2"/></svg>',
  },
  {
    id: 'fire', name: 'SAW', base: 30, rate: 1.5, sub: 'PIERCE BLAST',
    svg: '<svg viewBox="0 0 40 30" aria-hidden="true"><polygon points="20,2 24,8 31,6 28,13 35,16 28,19 31,26 24,23 20,29 16,23 9,26 12,19 5,16 12,13 9,6 16,8" fill="#ff4719" stroke="#100f0d" stroke-width="1.8" stroke-linejoin="round"/><circle cx="20" cy="15.5" r="5" fill="#ffca28" stroke="#100f0d" stroke-width="1.8"/></svg>',
  },
  {
    id: 'greed', name: 'TWINS', base: 35, rate: 1.52, sub: 'MULTI-BALLS',
    svg: '<svg viewBox="0 0 40 30" aria-hidden="true"><path d="M6 24 Q14 15 17 11" stroke="#c2f52a" stroke-width="2.5" stroke-dasharray="3 2" fill="none"/><path d="M18 25 Q25 18 28 13" stroke="#ffca28" stroke-width="2.5" stroke-dasharray="3 2" fill="none"/><circle cx="17" cy="11" r="6" fill="#c2f52a" stroke="#100f0d" stroke-width="2"/><circle cx="28" cy="14" r="6" fill="#ffca28" stroke="#100f0d" stroke-width="2"/></svg>',
  },
];

const W = 560, H = 600, WALL = 14, TOP = 48, PADDLE_Y = 542, R = 7;
const BW = 62, BH = 26, COL_STEP = 70, ROW_STEP = 34, GRID_X = 39, GRID_Y = 78;
const STEP = 1 / 240, WIDE_TIME = 11, MAX_BALLS = 6;

const clamp = (n, min, max) => Math.max(min, Math.min(n, max));
const keys = new Set();

let save = loadSave();
function loadSave() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE) || 'null');
    if (s) return {
      best: Number(s.best) || 0,
      bestWave: Number(s.bestWave) || 1,
      coins: Number(s.coins) || 0,
      ram: Math.max(1, Math.floor(Number(s.ram) || 1)),
      fire: Math.max(1, Math.floor(Number(s.fire) || 1)),
      greed: Math.max(1, Math.floor(Number(s.greed) || 1)),
    };
  } catch { /* Optional */ }
  return { best: 0, bestWave: 1, coins: 0, ram: 1, fire: 1, greed: 1 };
}
function persistSave() {
  try { localStorage.setItem(SAVE, JSON.stringify(save)); } catch { /* Optional */ }
  if (k.has('storage')) k.call('storage', 'set', 'best', save.best).catch(() => {});
}
k.attached.then(async (host) => {
  if (!host || !k.has('storage')) return;
  const remote = Number(await k.call('storage', 'get', 'best')) || 0;
  if (remote > save.best) { save.best = remote; persistSave(); }
}).catch(() => {});

function upgCost(u) { return Math.round(u.base * (u.rate ** (save[u.id] - 1))); }
const basePaddleW = () => Math.min(260, 92 + (save.ram - 1) * 11);
const coreFrac = () => Math.min(0.68, 0.22 + (save.fire - 1) * 0.04);

function makeRand(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// Weird 2000s monster-block fortresses + INFINITE procedural escalation forever!
const SHAPES = [
  { name: 'W01', rows: ['.xAAAx.', 'xx.B.xx', 'xA.x.Ax', '.xx.xx.'] },
  { name: 'W02', rows: ['.AAAAA.', 'x.xBx.x', 'xAxxxAx', '.x.x.x.'] },
  { name: 'W03', rows: ['x.x.x.x', 'AAAAAAA', 'x#xBx#x', 'x.x.x.x'], slideRows: [{ row: 3, amp: 24, speed: 1.8, phase: 0 }] },
  { name: 'W04', rows: ['xxB.Bxx', '.xAxAx.', '..xBx..', '.xAxAx.'], bumpers: [{ x: 280, y: 345, r: 22 }] },
  { name: 'W05', rows: ['A.A.A.A', 'AxBxBxA', '.AAAAA.', '..xxx..'], slideRows: [{ row: 2, amp: 26, speed: 2.0, phase: 0 }], bumpers: [{ x: 168, y: 332, r: 22 }, { x: 392, y: 332, r: 22 }] },
];

function getWaveSpec(wIdx) {
  if (wIdx < SHAPES.length) return SHAPES[wIdx];
  const rnd = makeRand(7717 + wIdx * 409);
  const rows = [];
  const rowCount = Math.min(6, 4 + (wIdx % 3));
  for (let r = 0; r < rowCount; r++) {
    let s = '';
    for (let c = 0; c < 4; c++) {
      const roll = rnd();
      const ch = roll < 0.13 ? '.' : roll < 0.25 ? 'B' : roll < 0.31 && r > 0 && r < rowCount - 1 ? '#' : roll < Math.min(0.75, 0.44 + wIdx * 0.03) ? 'A' : 'x';
      s += ch;
    }
    rows.push(s + s[2] + s[1] + s[0]);
  }
  const slideRows = [{ row: wIdx % rowCount, amp: 24, speed: 1.9 + Math.min(1.6, wIdx * 0.09), phase: wIdx }];
  const bumpers = wIdx % 2 === 0
    ? [{ x: 168, y: 340, r: 22 }, { x: 392, y: 340, r: 22 }]
    : [{ x: 280, y: 340, r: 24 }];
  return { name: `W${String(wIdx + 1).padStart(2, '0')}`, rows, slideRows, bumpers };
}

let balls = [], bricks = [], bumpers = [];
const bits = [], rings = [], coins = [], drops = [], popups = [];
let wave = 0, state = 'title', score = 0, runCoins = 0, lives = 3, remaining = 0, broken = 0;
let wide = 0, paddle = W / 2, paddleWidth = basePaddleW(), pointer = null;
let slamWindow = 0, slamKick = 0, waveBanner = '', waveBannerT = 0, waveGrace = 0, beatPulse = 0;
let clock = 0, hitStop = 0, shake = 0, chain = 0, verticalScale = 1;
let hostPaused = false, userPaused = false, active = false;
let localMute = false, hostMute = false, audio = null, musicLpf = null, noiseBuf = null, musicStep = -1;
let padX = 0, padCool = 0, padBoost = false, padSelIdx = -1;
const padPrev = new Set();
const isTvMode = /KadrumTV|Android TV|GoogleTV|AFT[A-Z0-9]|SHIELD/i.test(navigator.userAgent);
if (isTvMode) {
  document.documentElement.classList.add('tv-pad');
}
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
function menuButtons() {
  return [...ui.overlay.querySelectorAll('button:not([hidden]):not([disabled])')];
}
function clearPadSel() {
  for (const b of ui.overlay.querySelectorAll('.pad-sel')) b.classList.remove('pad-sel');
}
function setMenuSel(idx) {
  const btns = menuButtons();
  clearPadSel();
  if (!btns.length) { padSelIdx = -1; return null; }
  padSelIdx = ((idx % btns.length) + btns.length) % btns.length;
  const btn = btns[padSelIdx];
  btn.classList.add('pad-sel');
  btn.focus({ preventScroll: true });
  return btn;
}
function syncMenuSel() {
  if (ui.overlay.hidden || (!isTvMode && !firstPad())) return;
  const btns = menuButtons();
  if (!btns.length) return;
  const playIdx = btns.indexOf(ui.play);
  const idx = padSelIdx >= 0 && padSelIdx < btns.length ? padSelIdx : (playIdx >= 0 ? playIdx : 0);
  setMenuSel(idx);
}
function moveMenuFocus(dir) {
  const btns = menuButtons();
  if (!btns.length) return;
  const cur = btns.findIndex((b) => b.classList.contains('pad-sel'));
  const base = cur >= 0 ? cur : btns.indexOf(ui.play);
  setMenuSel((base < 0 ? 0 : base) + dir);
}
function pollPad(dt) {
  const p = firstPad();
  if (!p) { padX = 0; padBoost = false; padPrev.clear(); return; }
  if (!document.documentElement.classList.contains('tv-pad')) document.documentElement.classList.add('tv-pad');
  padCool = Math.max(0, padCool - dt);
  const rawX = p.axes[0] || 0;
  const ax = Math.abs(rawX) > 0.14 ? Math.sign(rawX) * (0.35 + 0.65 * Math.min(1, (Math.abs(rawX) - 0.14) / 0.86)) : 0;
  const ay = Math.abs(p.axes[1] || 0) > 0.42 ? p.axes[1] : 0;
  const left = p.buttons[14]?.pressed, right = p.buttons[15]?.pressed;
  const up = p.buttons[12]?.pressed, down = p.buttons[13]?.pressed;
  padX = left ? -1 : right ? 1 : ax;
  padBoost = !!(p.buttons[2]?.pressed || p.buttons[4]?.pressed || p.buttons[5]?.pressed);

  const aHit = padEdge(p, 0) || padEdge(p, 7);
  const bHit = padEdge(p, 1);
  const startHit = padEdge(p, 9);

  if (startHit && state === 'play') { togglePause(); return; }
  if (active) {
    if (Math.abs(padX) > 0.12) pointer = null;
    if (aHit) triggerSlam();
    return;
  }
  if (!ui.overlay.hidden) {
    if (!ui.overlay.querySelector('.pad-sel')) syncMenuSel();
    const moveDir = (up || ay < -0.42 || left || rawX < -0.55) ? -1
      : (down || ay > 0.42 || right || rawX > 0.55) ? 1 : 0;
    if (padCool <= 0 && moveDir) {
      moveMenuFocus(moveDir);
      padCool = 0.17;
    }
    if (aHit) {
      const sel = ui.overlay.querySelector('.pad-sel') || (document.activeElement && ui.overlay.contains(document.activeElement) ? document.activeElement : null);
      if (sel && !sel.disabled) sel.click();
      else press();
    } else if (bHit && userPaused) {
      togglePause();
    }
  }
}

try { localMute = localStorage.getItem('afterglow-arcade.sound') === 'off'; } catch { /* Optional */ }

function makeBall(x, y, vx, vy, piercing = false) {
  return { x, y, vx, vy, piercing, trails: [] };
}

function loadWave(keepBalls = false) {
  const spec = getWaveSpec(wave);
  bricks = [];
  const slideMap = new Map((spec.slideRows || []).map((s) => [s.row, s]));
  spec.rows.forEach((rowStr, rIdx) => {
    const slide = slideMap.get(rIdx) || null;
    [...rowStr].forEach((cell, cIdx) => {
      if (cell === '.') return;
      const baseX = GRID_X + cIdx * COL_STEP;
      const y = GRID_Y + rIdx * ROW_STEP;
      const kind = cell === 'A' ? 'armor' : cell === 'B' ? 'bomb' : cell === '#' ? 'steel' : 'normal';
      const hp = kind === 'armor' ? (wave >= 6 ? 3 : 2) : kind === 'steel' ? 999 : 1;
      const color = kind === 'armor' ? PAL.armor
        : kind === 'bomb' ? PAL.orange
        : kind === 'steel' ? PAL.steel
        : ROW_COLS[(rIdx + wave) % ROW_COLS.length];
      bricks.push({
        x: baseX, baseX, y, bw: BW, bh: BH, dropOff: keepBalls ? -120 : 0,
        kind, hp, maxHp: hp, color, hit: false, flash: 0, slide,
        blinkSeed: (rIdx * 7 + cIdx * 13 + wave * 3) * 1.7,
        face: (rIdx + cIdx) % 3,
      });
    });
  });
  // Every 4th wave spawns a GIANT CROWNED MONSTER BOSS BLOCK!
  if ((wave + 1) % 4 === 0) {
    const bossW = 202, bossH = 44;
    const bossHp = 5 + Math.floor(wave / 2);
    // Clear overlapping top-middle bricks so King Monster sits proudly on its throne
    bricks = bricks.filter((b) => b.y > GRID_Y + ROW_STEP || b.x + b.bw < W / 2 - bossW / 2 - 4 || b.x > W / 2 + bossW / 2 + 4);
    bricks.push({
      x: W / 2 - bossW / 2, baseX: W / 2 - bossW / 2, y: GRID_Y + 4,
      bw: bossW, bh: bossH, dropOff: keepBalls ? -140 : 0,
      kind: 'boss', hp: bossHp, maxHp: bossHp, color: PAL.orange, hit: false, flash: 0,
      slide: { amp: 68, speed: 1.35 + Math.min(1.2, wave * 0.06), phase: wave },
      blinkSeed: wave * 3.1, face: 0,
    });
  }
  bumpers = (spec.bumpers || []).map((b) => ({ ...b, hit: 0 }));
  remaining = bricks.filter((b) => b.kind !== 'steel').length;
  if (!keepBalls) resetServe();
  else {
    waveBanner = (wave + 1) % 4 === 0 ? `BOSS WAVE ${String(wave + 1).padStart(2, '0')}!!` : `WAVE ${String(wave + 1).padStart(2, '0')}!!`;
    waveBannerT = 1.0;
    waveGrace = 0.65;
    // Keep seamless flow fair: lift balls out of the slamming bricks and ease extreme corner dives!
    for (const b of balls) {
      if (b.y < 290) {
        b.y = 292;
        b.vy = Math.abs(b.vy);
      }
      if (b.vy > 0) {
        const sp = Math.hypot(b.vx, b.vy) || baseSpeed();
        const towardMid = clamp((W / 2 - b.x) * 0.9, -sp * 0.42, sp * 0.42);
        const nvx = b.vx * 0.62 + towardMid * 0.38;
        const nvy = Math.max(sp * 0.65, Math.abs(b.vy));
        const len = Math.hypot(nvx, nvy) || 1;
        b.vx = (nvx / len) * sp;
        b.vy = (nvy / len) * sp;
      }
    }
  }
  refreshStats();
}

function resetServe() {
  chain = 0;
  wide = 0;
  drops.length = 0;
  coins.length = 0;
  hitStop = 0;
  shake = 0;
  slamWindow = 0;
  slamKick = 0;
  waveGrace = 0;
  paddleWidth = basePaddleW();
  paddle = W / 2;
  pointer = null;
  balls = [makeBall(paddle, PADDLE_Y - R - 2, 0, 0, false)];
}

const isPaused = () => userPaused || hostPaused || document.hidden;
function syncActivity() {
  const playing = state === 'play' && !isPaused();
  if (playing === active) return;
  active = playing;
  stage.classList.toggle('playing', active);
  keys.clear();
  pointer = null;
  last = undefined;
  carry = 0;
  scheduleFrame();
  if (active) k.gameplayStart();
  else k.gameplayStop();
}

function renderShop() {
  ui.shop.replaceChildren();
  for (const u of UPGRADES) {
    const lv = save[u.id];
    const cost = upgCost(u);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'upg';
    btn.disabled = save.coins < cost;
    btn.innerHTML = `<span class="ico">${u.svg}</span><span class="meta"><strong>${u.name}<em>Lv.${lv}</em></strong><small>${u.sub}</small></span><b>${TOOTH_SVG}${cost}</b>`;
    btn.onclick = (e) => {
      e.stopPropagation();
      if (save.coins < cost) return;
      unlockAudio();
      save.coins -= cost;
      save[u.id]++;
      persistSave();
      paddleWidth = basePaddleW();
      sfxCoin(1.4);
      renderState();
    };
    ui.shop.append(btn);
  }
}

function renderState() {
  const paused = state === 'play' && isPaused();
  const visible = paused || state !== 'play';
  ui.overlay.hidden = !visible;
  ui.pause.disabled = state !== 'play' || hostPaused;
  ui.pause.setAttribute('aria-pressed', String(paused));
  ui.pause.firstElementChild.textContent = paused ? '▶' : 'Ⅱ';
  ui.alt.hidden = true;
  ui.shop.hidden = paused || state === 'serve';

  if (visible) {
    const locked = hostPaused;
    if (paused) {
      ui.headline.innerHTML = 'PAU<span>SED</span>';
      ui.message.textContent = `WAVE ${wave + 1} · ${save.coins} TEETH`;
      ui.play.firstElementChild.textContent = 'RESUME';
    } else if (state === 'title') {
      ui.headline.innerHTML = 'AFTER<span>GLOW</span>';
      ui.message.textContent = save.coins > 0 || save.best > 0
        ? `${save.coins} TEETH · BEST ${save.best} (W${save.bestWave})`
        : TAUNTS_TITLE[Math.floor(Math.random() * TAUNTS_TITLE.length)];
      ui.play.firstElementChild.textContent = 'PLAY';
      renderShop();
    } else if (state === 'serve') {
      ui.headline.innerHTML = `${lives}<span> LEFT</span>`;
      ui.message.textContent = `WAVE ${wave + 1}`;
      ui.play.firstElementChild.textContent = 'LAUNCH';
    } else if (state === 'over') {
      ui.headline.innerHTML = TAUNTS_OVER[Math.floor(Math.random() * TAUNTS_OVER.length)].replace(' ', '<span> ') + '</span>';
      ui.message.textContent = `${score} PTS · +${runCoins} TEETH (${save.coins} JAR)`;
      ui.play.firstElementChild.textContent = 'AGAIN';
      renderShop();
    }
    ui.play.hidden = locked;
    syncMenuSel();
  }
  ui.stats.hidden = state !== 'play' && state !== 'serve';
  refreshStats();
  syncActivity();
}

function refreshStats() {
  ui.score.textContent = String(score);
  ui['coins-hud'].textContent = `${save.coins} TEETH`;
  ui.lives.textContent = '●'.repeat(lives) + '○'.repeat(Math.max(0, 3 - lives));
  ui.sector.textContent = `W${String(wave + 1).padStart(2, '0')}`;
}

function unlockAudio() {
  if (!audio && typeof AudioContext === 'function') {
    audio = new AudioContext();
    musicLpf = audio.createBiquadFilter();
    musicLpf.type = 'lowpass';
    musicLpf.frequency.value = 950;
    musicLpf.Q.value = 1.1;
    musicLpf.connect(audio.destination);
    noiseBuf = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (audio?.state === 'suspended') audio.resume().catch(() => {});
}
const midiHz = (m) => 440 * 2 ** ((m - 69) / 12);
const AG_CHORDS = [
  { bass: 41, pad: [53, 56, 60, 63, 67], top: [72, 75, 79, 80] }, // Fm9
  { bass: 37, pad: [49, 53, 56, 60, 63], top: [72, 75, 77, 80] }, // DbMaj7
  { bass: 34, pad: [46, 49, 53, 56, 60], top: [70, 72, 75, 77] }, // Bbm9
  { bass: 36, pad: [48, 53, 55, 58, 62], top: [70, 72, 75, 79] }, // C7sus4
];
const AG_BASS = [0, -1, -1, 0, -1, -1, 7, -1, -1, -1, 0, -1, -1, 5, 3, -1];
function stepMusic() {
  if (localMute || hostMute || !active || audio?.state !== 'running') return;
  const st = Math.floor(clock * (122 / 60 * 4));
  if (st === musicStep) return;
  musicStep = st;
  const now = audio.currentTime;
  const s = st & 15, bar = (st >> 4) & 3, ch = AG_CHORDS[bar];
  const sweep = 780 + Math.sin(clock * 0.42) * 340 + Math.min(700, wave * 110 + chain * 65);
  musicLpf.frequency.setTargetAtTime(sweep, now, 0.06);

  const mTone = (hz, dur, type, vol, endHz, dest = musicLpf) => {
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = type; o.frequency.setValueAtTime(hz, now);
    if (endHz) o.frequency.exponentialRampToValueAtTime(Math.max(28, endHz), now + dur);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(vol, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    o.connect(g).connect(dest); o.start(now); o.stop(now + dur + 0.02);
  };
  const mNoise = (dur, vol, type, freq) => {
    if (!noiseBuf) return;
    const src = audio.createBufferSource(), f = audio.createBiquadFilter(), g = audio.createGain();
    src.buffer = noiseBuf; f.type = type; f.frequency.value = freq;
    g.gain.setValueAtTime(vol, now); g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(f).connect(g).connect(audio.destination); src.start(now, Math.random() * 0.5, dur);
  };

  if (s % 4 === 0) {
    beatPulse = 1;
    mTone(126, 0.19, 'sine', 0.14, 40, audio.destination);
  }
  if (s % 4 === 2) mNoise(0.065, 0.032, 'highpass', 7200);
  else if (s % 2 === 1) mNoise(0.02, 0.012, 'highpass', 8800);
  if (s === 4 || s === 12) mNoise(0.085, 0.036, 'bandpass', 1550);

  const bOff = AG_BASS[s];
  if (bOff >= 0) {
    const bf = midiHz(ch.bass + bOff);
    mTone(bf, 0.24, 'triangle', 0.11, null);
    mTone(bf * 2, 0.14, 'sawtooth', 0.032, null);
  }
  if (s === 0 || s === 6 || s === 14) {
    const dur = s === 0 ? 0.78 : 0.32;
    const vol = s === 0 ? 0.036 : 0.024;
    for (const m of ch.pad) mTone(midiHz(m), dur, 'triangle', vol, null);
  }
  if ((balls.length >= 2 || wave >= 1) && (s === 2 || s === 7 || s === 10 || s === 13)) {
    mTone(midiHz(ch.top[(s + bar) & 3]), 0.2, 'sine', 0.034, null);
  }
}
function tone(hz, dur = 0.08, type = 'triangle', vol = 0.08, endHz = null) {
  if (localMute || hostMute || audio?.state !== 'running') return;
  const osc = audio.createOscillator(), g = audio.createGain(), now = audio.currentTime;
  osc.type = type;
  osc.frequency.setValueAtTime(hz, now);
  if (endHz) osc.frequency.exponentialRampToValueAtTime(endHz, now + dur);
  g.gain.setValueAtTime(vol, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + dur);
  osc.connect(g).connect(audio.destination);
  osc.start(now); osc.stop(now + dur);
}
function sfxHit(ch, crack = false) {
  if (crack) { tone(180, 0.07, 'square', 0.06, 110); return; }
  const sc = [330, 392, 440, 523, 587, 659, 784, 880];
  const hz = sc[Math.min(Math.max(0, ch - 1), sc.length - 1)];
  tone(hz, 0.1, 'triangle', 0.08, hz * 1.1);
}
function sfxBomb() { tone(125, 0.24, 'sawtooth', 0.13, 34); tone(240, 0.14, 'square', 0.06, 65); }
function sfxCoin(m = 1) { tone(880 * m, 0.06, 'sine', 0.06, 1320 * m); }

function baseSpeed() { return Math.min(640, 385 + wave * 20); }

function launch(x) {
  paddleWidth = basePaddleW();
  paddle = clamp(x ?? paddle, WALL + paddleWidth / 2, W - WALL - paddleWidth / 2);
  const sp = baseSpeed();
  const angle = paddle > W / 2 ? -0.38 : 0.38;
  balls = [makeBall(paddle, PADDLE_Y - R - 2, Math.sin(angle) * sp, -Math.cos(angle) * sp, false)];
  if (save.greed >= 3) {
    balls.push(makeBall(paddle, PADDLE_Y - R - 2, -Math.sin(angle) * sp, -Math.cos(angle) * sp, false));
  }
  if (save.greed >= 6) {
    balls.push(makeBall(paddle, PADDLE_Y - R - 2, 0.08 * sp, -sp, save.greed >= 8 || save.fire >= 5));
  }
  if (save.greed >= 10) {
    balls.push(makeBall(paddle, PADDLE_Y - R - 2, -0.18 * sp, -sp, save.fire >= 6));
  }
  state = 'play';
  tone(380, 0.12, 'triangle', 0.08, 560);
  renderState();
}

function triggerSlam() {
  slamWindow = 0.15;
  slamKick = 1;
  tone(220, 0.055, 'triangle', 0.05, 340);
}

function press(x) {
  unlockAudio();
  if (hostPaused || document.hidden) return;
  if (state === 'play') {
    if (userPaused) togglePause();
    else triggerSlam();
    return;
  }
  if (state === 'title' || state === 'over') {
    wave = score = runCoins = broken = 0;
    lives = 3;
    loadWave(false);
  }
  launch(x);
}

function togglePause() {
  if (state !== 'play' || hostPaused) return;
  userPaused = !userPaused;
  renderState();
}

function burst(x, y, color, count) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2, sp = 55 + Math.random() * 185;
    bits.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, size: 3 + Math.random() * 5, rot: Math.random() * Math.PI, vrot: (Math.random() - 0.5) * 14, life: 0.28 + Math.random() * 0.3, max: 0.58, color });
  }
}
function spawnRing(x, y, r0, r1, color, life = 0.26) { rings.push({ x, y, r0, r1, color, life, max: life }); }
function addPopup(x, y, text, color = PAL.lime, big = false) { popups.push({ x, y, text, color, big, life: 0.65, max: 0.65 }); }

function damageBrick(brick, isPiercing, fromBomb = false) {
  if (brick.hit || brick.kind === 'steel') return;
  const dmg = brick.kind === 'boss' ? (isPiercing || fromBomb ? 1 + Math.min(5, Math.floor(save.fire / 2)) : 1) : (isPiercing || fromBomb ? brick.hp : 1);
  const lethal = brick.hp - dmg <= 0;
  const cx = brick.x + brick.bw / 2, cy = brick.y + brick.dropOff + brick.bh / 2;
  if (!lethal) {
    brick.hp -= dmg;
    brick.flash = 0.16;
    if (brick.kind === 'boss') {
      shake = Math.max(shake, 3.5);
      addPopup(cx, cy, `-${dmg}`, PAL.gold);
    }
    burst(cx, cy, brick.kind === 'boss' ? PAL.gold : PAL.bone, brick.kind === 'boss' ? 11 : 7);
    sfxHit(chain, true);
    return;
  }

  brick.hit = true;
  remaining--;
  broken++;
  chain++;
  const mult = Math.min(chain, 8);
  const pts = (brick.kind === 'boss' ? 800 : brick.kind === 'armor' ? 150 : brick.kind === 'bomb' ? 200 : 100) * mult;
  score += pts;
  if (score > save.best) save.best = score;
  if (wave + 1 > save.bestWave) save.bestWave = wave + 1;

  burst(cx, cy, brick.color, brick.kind === 'boss' ? 28 : brick.kind === 'armor' ? 16 : 11);

  if (brick.kind === 'boss') {
    hitStop = Math.max(hitStop, 0.045);
    shake = Math.max(shake, 9);
    spawnRing(cx, cy, 18, 130, PAL.gold, 0.42);
    addPopup(cx, cy, 'KING KO!!', PAL.gold, true);
    sfxBomb();
    for (let t = 0; t < 5; t++) {
      coins.push({
        x: cx + (t - 2) * 26, y: cy,
        vx: (t - 2) * 48,
        vy: -115 - Math.random() * 65,
        val: 3, gold: true, spin: Math.random() * 6,
      });
    }
  } else if (brick.kind !== 'normal' || Math.random() < 0.36) {
    // Drop knocked-out monster tooth! (always on armor/bomb, 36% on normal)
    coins.push({
      x: cx, y: cy,
      vx: (Math.random() - 0.5) * 95,
      vy: -85 - Math.random() * 55,
      val: (brick.kind === 'armor' ? 2 : 1) + Math.floor((save.greed - 1) / 3),
      gold: brick.kind === 'armor' || brick.kind === 'bomb',
      spin: Math.random() * 6,
    });
  }

  // Frequent Split x3 or Wide drop scaled by TWINS level!
  const dropEvery = Math.max(5, 10 - Math.floor(save.greed * 0.7));
  if (!fromBomb && broken % dropEvery === 0 && drops.length < 2) {
    const split = broken % (dropEvery * 2) === 0 || save.greed >= 5;
    drops.push({ x: cx, y: cy, type: split ? 'split' : 'wide', sym: split ? '×3' : '↔', color: split ? PAL.lime : PAL.gold });
  }

  if (brick.kind === 'bomb') {
    hitStop = Math.max(hitStop, 0.032);
    shake = Math.max(shake, 7);
    spawnRing(cx, cy, 12, 102, PAL.orange, 0.34);
    burst(cx, cy, PAL.orange, 22);
    burst(cx, cy, PAL.gold, 14);
    addPopup(cx, cy, 'KABOOM!', PAL.orange, true);
    sfxBomb();
    for (const other of bricks) {
      if (!other.hit && other.kind !== 'steel' && Math.hypot(other.x + BW / 2 - cx, other.y + BH / 2 - cy) <= 104) {
        damageBrick(other, true, true);
      }
    }
  } else if (isPiercing && save.fire >= 2 && !fromBomb) {
    const rad = 48 + Math.min(90, save.fire * 8);
    spawnRing(cx, cy, 8, rad, PAL.orange, 0.24);
    addPopup(cx, cy, HIT_WORDS[broken % HIT_WORDS.length], PAL.lime, true);
    sfxHit(chain);
    for (const other of bricks) {
      if (!other.hit && other.kind !== 'steel' && Math.hypot(other.x + BW / 2 - cx, other.y + BH / 2 - cy) <= rad) {
        damageBrick(other, false, true);
      }
    }
  } else {
    if (mult >= 3) addPopup(cx, cy, `${HIT_WORDS[broken % HIT_WORDS.length]} ${mult}×`, PAL.gold, mult >= 5);
    sfxHit(chain);
  }

  // ZERO-OVERHEAD INSTANT NEXT WAVE! Never pause to read cards!
  if (remaining === 0 && state === 'play') {
    const clearTeeth = 6 + wave * 2;
    save.coins += clearTeeth;
    runCoins += clearTeeth;
    wave++;
    if (wave + 1 > save.bestWave) save.bestWave = wave + 1;
    persistSave();
    tone(523, 0.12, 'triangle', 0.1, 784);
    setTimeout(() => tone(784, 0.2, 'triangle', 0.1, 1046), 80);
    loadWave(true);
    return;
  }
  refreshStats();
}

function update(dt) {
  if (shake > 0) shake = Math.max(0, shake - dt * 24);
  if (slamWindow > 0) slamWindow = Math.max(0, slamWindow - dt);
  if (slamKick > 0) slamKick = Math.max(0, slamKick - dt * 9);
  if (waveBannerT > 0) waveBannerT = Math.max(0, waveBannerT - dt);
  if (waveGrace > 0) waveGrace = Math.max(0, waveGrace - dt);
  if (beatPulse > 0) beatPulse = Math.max(0, beatPulse - dt * 4.5);
  if (hitStop > 0) { hitStop = Math.max(0, hitStop - dt); return; }

  clock += dt;
  stepMusic();
  for (const b of bricks) {
    if (b.flash > 0) b.flash = Math.max(0, b.flash - dt);
    if (b.dropOff < 0) b.dropOff = Math.min(0, b.dropOff + dt * 520);
    if (!b.hit && b.slide) b.x = b.baseX + Math.sin(clock * b.slide.speed + b.slide.phase) * b.slide.amp;
  }
  for (const bmp of bumpers) if (bmp.hit > 0) bmp.hit = Math.max(0, bmp.hit - dt);

  if (wide > 0) {
    wide = Math.max(0, wide - dt);
    if (!wide) paddleWidth = basePaddleW();
  }

  const keyDir = Number(keys.has('ArrowRight') || keys.has('KeyD')) - Number(keys.has('ArrowLeft') || keys.has('KeyA'));
  const dir = keyDir || padX;
  const boost = padBoost || keys.has('ShiftLeft') || keys.has('ShiftRight');
  const speed = boost ? 1320 : 980;
  const target = dir ? paddle + dir * speed * dt : pointer ?? paddle;
  let half = paddleWidth / 2;
  paddle = clamp(target, WALL + half, W - WALL - half);

  // Tumbling knocked-out monster teeth!
  for (let i = coins.length - 1; i >= 0; i--) {
    const c = coins[i];
    c.vy += 380 * dt;
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.spin += dt * 8;
    if (c.y >= PADDLE_Y - 14 && c.y <= PADDLE_Y + 24 && Math.abs(c.x - paddle) <= half + 20) {
      save.coins += c.val;
      runCoins += c.val;
      coins.splice(i, 1);
      addPopup(c.x, PADDLE_Y - 18, `+${c.val} TOOTH`, c.gold ? PAL.gold : PAL.bone);
      sfxCoin();
      refreshStats();
    } else if (c.y > H + 20) coins.splice(i, 1);
  }

  // Power Drops (Wide / Split x3)
  for (let i = drops.length - 1; i >= 0; i--) {
    const dr = drops[i];
    dr.y += 170 * dt;
    if (dr.y >= PADDLE_Y - 14 && dr.y <= PADDLE_Y + 22 && Math.abs(dr.x - paddle) <= half + 20) {
      drops.splice(i, 1);
      if (dr.type === 'wide') {
        wide = WIDE_TIME;
        paddleWidth = Math.min(240, basePaddleW() + 62);
        addPopup(paddle, PADDLE_Y - 24, 'MEGA RAM!', PAL.gold, true);
      } else {
        const src = balls[0];
        if (src) {
          const sp = Math.max(baseSpeed(), Math.hypot(src.vx, src.vy));
          const a0 = Math.atan2(src.vx, -src.vy);
          for (const dAng of [-0.36, 0.36]) {
            if (balls.length >= MAX_BALLS) break;
            const a = clamp(a0 + dAng, -1.12, 1.12);
            balls.push(makeBall(src.x, src.y, Math.sin(a) * sp, -Math.abs(Math.cos(a) * sp), src.piercing));
          }
        }
        addPopup(paddle, PADDLE_Y - 24, 'TRIPLE BALL!', PAL.lime, true);
      }
      sfxCoin(1.3);
      half = paddleWidth / 2;
    } else if (dr.y > H + 20) drops.splice(i, 1);
  }

  const core = coreFrac();

  for (let bi = balls.length - 1; bi >= 0; bi--) {
    const b = balls[bi];
    // Final 2 bricks subtle homing so end-of-wave never stalls
    if (remaining <= 2 && b.vy < 0 && b.y > 100 && b.y < 420) {
      const tgt = bricks.find((br) => !br.hit && br.kind !== 'steel');
      if (tgt) {
        const tx = tgt.x + BW / 2 - b.x, ty = tgt.y + BH / 2 - b.y, d = Math.hypot(tx, ty) || 1;
        const sp = Math.hypot(b.vx, b.vy);
        b.vx += (tx / d) * sp * 1.4 * dt; b.vy += (ty / d) * sp * 1.4 * dt;
        const ns = Math.hypot(b.vx, b.vy) || 1;
        b.vx = (b.vx / ns) * sp; b.vy = (b.vy / ns) * sp;
      }
    }

    const prevX = b.x, prevY = b.y;
    const stepDt = waveGrace > 0 && b.vy > 0 ? dt * 0.68 : dt;
    const toPaddle = PADDLE_Y - R - prevY;
    const crossing = b.vy > 0 && toPaddle >= 0 && toPaddle <= b.vy * stepDt;
    b.x += b.vx * (crossing ? toPaddle / b.vy : stepDt);
    b.y += b.vy * stepDt;

    if (b.x < WALL + R || b.x > W - WALL - R) {
      b.x = 2 * (b.x < WALL + R ? WALL + R : W - WALL - R) - b.x;
      b.vx = -b.vx;
      tone(210, 0.04, 'sine', 0.04);
    }
    if (b.y < TOP + R) {
      b.piercing = false;
      b.y = TOP + R;
      b.vy = Math.abs(b.vy);
      tone(240, 0.04, 'sine', 0.04);
    }

    if (crossing && Math.abs(b.x - paddle) <= half + R) {
      const offset = clamp((b.x - paddle) / half, -1, 1);
      const slammed = slamWindow > 0;
      b.piercing = slammed || Math.abs(offset) <= core;
      if (balls.length === 1) chain = 0;
      if (slammed) {
        slamWindow = 0;
        hitStop = 0.022;
        shake = Math.max(shake, 3.5);
        addPopup(b.x, PADDLE_Y - 26, 'SLAM!', PAL.orange, true);
      }
      const angle = (Math.abs(offset) < 0.08 ? Math.sign(b.vx || 1) * 0.08 : offset) * 1.12;
      const sp = Math.min(670, Math.max(baseSpeed(), Math.hypot(b.vx, b.vy) + (slammed ? 26 : 10)));
      b.vx = Math.sin(angle) * sp;
      b.vy = -Math.cos(angle) * sp;
      b.y = PADDLE_Y - R;
      slamKick = Math.max(slamKick, 0.55);
      burst(b.x, PADDLE_Y, b.piercing ? PAL.orange : PAL.lime, b.piercing ? 16 : 6);
      tone(b.piercing ? 680 : 300, b.piercing ? 0.16 : 0.06, 'triangle', 0.09);
    }

    for (const bmp of bumpers) {
      const dx = b.x - bmp.x, dy = b.y - bmp.y, dist = Math.hypot(dx, dy), minD = bmp.r + R;
      if (dist > 0 && dist < minD) {
        const nx = dx / dist, ny = dy / dist;
        b.x = bmp.x + nx * (minD + 0.5); b.y = bmp.y + ny * (minD + 0.5);
        const sp = Math.min(670, Math.max(baseSpeed() + 30, Math.hypot(b.vx, b.vy) * 1.05));
        const dot = b.vx * nx + b.vy * ny;
        let rvx = b.vx - 2 * dot * nx, rvy = b.vy - 2 * dot * ny;
        const rl = Math.hypot(rvx, rvy) || 1;
        b.vx = (rvx / rl) * sp; b.vy = (rvy / rl) * sp;
        if (Math.abs(b.vy) < 95) b.vy = (b.vy >= 0 ? 1 : -1) * 95;
        bmp.hit = 0.24;
        score += 150;
        spawnRing(bmp.x, bmp.y, bmp.r, bmp.r + 26, PAL.gold, 0.24);
        tone(640, 0.11, 'sine', 0.09, 980);
      }
    }

    for (const brick of bricks) {
      if (brick.hit) continue;
      const by = brick.y + brick.dropOff;
      const right = brick.x + brick.bw, bottom = by + brick.bh;
      const dx = b.x - clamp(b.x, brick.x, right), dy = b.y - clamp(b.y, by, bottom);
      if (dx * dx + dy * dy >= R * R) continue;
      if (b.piercing && brick.kind !== 'steel' && brick.kind !== 'boss') {
        damageBrick(brick, true, false);
        if (state !== 'play') break;
        continue;
      }
      if ((dx && !dy) || (dx && dy && Math.abs(dx) > Math.abs(dy)) || (!dx && !dy && (prevX < brick.x || prevX > right))) {
        const left = prevX < brick.x || (prevX <= right && dx < 0);
        b.x = left ? brick.x - R : right + R;
        b.vx = Math.abs(b.vx) * (left ? -1 : 1);
      } else {
        const above = prevY < by || (prevY <= bottom && dy < 0);
        b.y = above ? by - R : bottom + R;
        b.vy = Math.abs(b.vy) * (above ? -1 : 1);
      }
      if (brick.kind === 'steel') {
        brick.flash = 0.14;
        tone(175, 0.05, 'square', 0.05, 120);
      } else damageBrick(brick, b.piercing, false);
      break;
    }

    if (state !== 'play') break;

    if (b.y > H + R + 6) {
      balls.splice(bi, 1);
      if (balls.length === 0) {
        lives--;
        persistSave();
        tone(120, 0.28, 'sawtooth', 0.1, 52);
        resetServe();
        if (lives === 0) {
          state = 'over';
          renderState();
          k.complete({ score });
        } else {
          state = 'serve';
          renderState();
        }
        return;
      }
    }
  }
}

function drawBrick(brick, lookBall) {
  const { x, bw, bh, kind, hp, maxHp, color, flash, dropOff, blinkSeed, face } = brick;
  const y = brick.y + dropOff;
  ctx.save();
  ctx.translate(x, y);

  // Chunky woodblock drop shadow
  ctx.fillStyle = '#070706';
  ctx.fillRect(4, 4, bw, bh);

  // Main body
  ctx.fillStyle = flash > 0 ? PAL.lime : color;
  ctx.fillRect(0, 0, bw, bh);

  // Thick raw ink border
  ctx.strokeStyle = kind === 'boss' ? PAL.gold : kind === 'armor' ? PAL.bone : PAL.ink;
  ctx.lineWidth = kind === 'boss' ? 3.2 : 2.6;
  ctx.strokeRect(0, 0, bw, bh);

  if (kind === 'boss') {
    // GIANT CROWNED MONSTER KING!
    ctx.fillStyle = PAL.gold;
    ctx.strokeStyle = PAL.ink; ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(bw / 2 - 26, 0); ctx.lineTo(bw / 2 - 22, -12); ctx.lineTo(bw / 2 - 10, -4);
    ctx.lineTo(bw / 2, -15); ctx.lineTo(bw / 2 + 10, -4); ctx.lineTo(bw / 2 + 22, -12);
    ctx.lineTo(bw / 2 + 26, 0); ctx.closePath();
    ctx.fill(); ctx.stroke();

    const cx = x + bw / 2, cy = y + bh / 2;
    const dx = lookBall ? lookBall.x - cx : 0, dy = lookBall ? lookBall.y - cy : 40;
    const dist = Math.hypot(dx, dy) || 1;
    const px = (dx / dist) * 3.4, py = (dy / dist) * 2.8;
    for (const ex of [bw * 0.34, bw * 0.66]) {
      ctx.fillStyle = PAL.bone;
      ctx.beginPath(); ctx.arc(ex, 18, 9, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = PAL.ink;
      ctx.beginPath(); ctx.arc(ex + px, 18 + py, 4.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = PAL.lime;
      ctx.beginPath(); ctx.arc(ex + px - 1.2, 16.5 + py, 1.5, 0, Math.PI * 2); ctx.fill();
    }
    // Giant fierce brow & toothy grin
    ctx.strokeStyle = PAL.ink; ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(bw * 0.25, 6); ctx.lineTo(bw * 0.44, 13);
    ctx.moveTo(bw * 0.75, 6); ctx.lineTo(bw * 0.56, 13);
    ctx.stroke();
    ctx.fillStyle = PAL.ink;
    ctx.fillRect(bw * 0.36, 30, bw * 0.28, 9);
    ctx.fillStyle = PAL.bone;
    for (let tx = 0; tx < 4; tx++) {
      ctx.fillRect(bw * 0.37 + tx * 14, 30, 8, 5);
    }
    // Boss HP bar along bottom rim
    const frac = Math.max(0, hp / maxHp);
    ctx.fillStyle = PAL.ink;
    ctx.fillRect(6, bh - 5, bw - 12, 3);
    ctx.fillStyle = PAL.lime;
    ctx.fillRect(6, bh - 5, (bw - 12) * frac, 3);
    ctx.restore();
    return;
  }

  if (kind === 'steel') {
    // Bolted steel X
    ctx.strokeStyle = PAL.ink;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(6, 5); ctx.lineTo(BW - 6, BH - 5);
    ctx.moveTo(BW - 6, 5); ctx.lineTo(6, BH - 5);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (kind === 'bomb') {
    // Screaming Bomb crate with flickering live spark & skull-X eyes!
    ctx.strokeStyle = PAL.ink;
    ctx.lineWidth = 2.6;
    for (const ex of [20, 42]) {
      ctx.beginPath();
      ctx.moveTo(ex - 4, 8); ctx.lineTo(ex + 4, 16);
      ctx.moveTo(ex + 4, 8); ctx.lineTo(ex - 4, 16);
      ctx.stroke();
    }
    // Live spark on top!
    const spR = 3.5 + Math.sin(clock * 28 + blinkSeed) * 1.5;
    ctx.fillStyle = PAL.gold;
    ctx.beginPath(); ctx.arc(BW / 2, -2, spR, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    return;
  }

  // WEIRD 2000s MONSTER FACE THAT TRACKS THE LIVE BALL!!
  const cx = x + BW / 2, cy = y + BH / 2;
  const dx = lookBall ? lookBall.x - cx : 0;
  const dy = lookBall ? lookBall.y - cy : 40;
  const dist = Math.hypot(dx, dy) || 1;
  const px = (dx / dist) * 2.2, py = (dy / dist) * 2.0;
  const scared = lookBall && dist < 85;
  const blinking = !scared && ((clock * 0.7 + blinkSeed) % 5.2) < 0.14;

  // Two goofy eyes (head-bob 1.5px on the deep-house kick!)
  const eyeFill = kind === 'armor' ? PAL.orange : PAL.ink;
  const whiteFill = PAL.bone;
  const bobY = -beatPulse * 1.4;
  for (const ex of [20, 42]) {
    if (blinking) {
      ctx.strokeStyle = eyeFill; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(ex - 5, 11 + bobY); ctx.lineTo(ex + 5, 11 + bobY); ctx.stroke();
    } else {
      ctx.fillStyle = kind === 'armor' ? PAL.bone : PAL.ink;
      ctx.beginPath(); ctx.arc(ex, 11 + bobY, 5.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = kind === 'armor' ? PAL.ink : whiteFill;
      ctx.beginPath(); ctx.arc(ex + px * 0.85, 11 + bobY + py * 0.85, 2.3, 0, Math.PI * 2); ctx.fill();
    }
  }

  // Angry brows on Armored blocks
  if (kind === 'armor') {
    ctx.strokeStyle = PAL.orange; ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(13, 4); ctx.lineTo(26, 8);
    ctx.moveTo(49, 4); ctx.lineTo(36, 8);
    ctx.stroke();
  }

  // Expressive mouth (opens wide in panic when ball gets close!)
  ctx.strokeStyle = kind === 'armor' ? PAL.bone : PAL.ink;
  ctx.fillStyle = kind === 'armor' ? PAL.orange : PAL.ink;
  ctx.lineWidth = 2;
  if (scared) {
    ctx.beginPath(); ctx.ellipse(31, 20, 6, 3.6, 0, 0, Math.PI * 2); ctx.fill();
  } else if (face === 0) {
    // Jagged teeth grin
    ctx.beginPath();
    ctx.moveTo(22, 20); ctx.lineTo(26, 17.5); ctx.lineTo(31, 20.5); ctx.lineTo(36, 17.5); ctx.lineTo(40, 20);
    ctx.stroke();
  } else if (face === 1) {
    // Deadpan smirk
    ctx.beginPath(); ctx.moveTo(24, 20); ctx.lineTo(38, 19); ctx.stroke();
  } else {
    // Tiny O mouth
    ctx.beginPath(); ctx.arc(31, 20, 2.5, 0, Math.PI * 2); ctx.fill();
  }

  // Crack lines when damaged
  if (hp < maxHp) {
    ctx.strokeStyle = PAL.lime; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(8, 2); ctx.lineTo(18, 12); ctx.lineTo(13, 24);
    ctx.moveTo(48, 2); ctx.lineTo(44, 15); ctx.lineTo(54, 24);
    ctx.stroke();
  }

  ctx.restore();
}

function draw() {
  ctx.save();
  if (shake > 0.1) ctx.translate((Math.random() - 0.5) * shake * 2, (Math.random() - 0.5) * shake * 2);

  // Raw matte woodblock canvas with beat-reactive chalk outer frame
  ctx.fillStyle = PAL.bg;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = beatPulse > 0.25 ? '#484136' : '#2d2924';
  ctx.lineWidth = 3 + beatPulse * 1.2;
  ctx.strokeRect(WALL, TOP, W - WALL * 2, H - TOP - 14);

  const lookBall = balls[0] || null;
  for (const brick of bricks) if (!brick.hit) drawBrick(brick, lookBall);

  // Chunky Pinball Bumpers with staring bullseye
  for (const bmp of bumpers) {
    const r = bmp.r * (1 + bmp.hit * 0.45);
    ctx.fillStyle = bmp.hit > 0 ? PAL.lime : PAL.gold;
    ctx.strokeStyle = PAL.ink; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(bmp.x, bmp.y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = PAL.ink;
    ctx.beginPath(); ctx.arc(bmp.x, bmp.y, r * 0.42, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = PAL.bone;
    ctx.beginPath(); ctx.arc(bmp.x - 3, bmp.y - 3, r * 0.15, 0, Math.PI * 2); ctx.fill();
  }

  // Tumbling knocked-out monster teeth!
  for (const c of coins) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.spin);
    ctx.fillStyle = c.gold ? PAL.gold : PAL.bone;
    ctx.strokeStyle = PAL.ink; ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-6, -6);
    ctx.lineTo(6, -6);
    ctx.lineTo(5, 6);
    ctx.lineTo(1, 2);
    ctx.lineTo(-1, 2);
    ctx.lineTo(-5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Power Drops
  for (const dr of drops) {
    ctx.fillStyle = dr.color;
    ctx.strokeStyle = PAL.ink; ctx.lineWidth = 2.5;
    ctx.fillRect(dr.x - 19, dr.y - 11, 38, 22);
    ctx.strokeRect(dr.x - 19, dr.y - 11, 38, 22);
    ctx.fillStyle = PAL.ink;
    ctx.font = '900 13px "Arial Black", Impact, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(dr.sym, dr.x, dr.y + 1);
  }

  // Shockwaves
  for (const rg of rings) {
    const p = 1 - rg.life / rg.max;
    ctx.globalAlpha = (1 - p) * 0.9;
    ctx.strokeStyle = rg.color;
    ctx.lineWidth = 3 * (1 - p * 0.5);
    ctx.beginPath(); ctx.arc(rg.x, rg.y, rg.r0 + (rg.r1 - rg.r0) * p, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Chunky spinning woodblock debris
  for (const bit of bits) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, bit.life * 3);
    ctx.translate(bit.x, bit.y);
    ctx.rotate(bit.rot);
    ctx.fillStyle = bit.color;
    ctx.strokeStyle = PAL.ink; ctx.lineWidth = 1.5;
    ctx.fillRect(-bit.size / 2, -bit.size / 2, bit.size, bit.size);
    ctx.strokeRect(-bit.size / 2, -bit.size / 2, bit.size, bit.size);
    ctx.restore();
  }
  ctx.globalAlpha = 1;

  // Spring-loaded Battering Ram Paddle
  const left = paddle - paddleWidth / 2;
  const py = PADDLE_Y - slamKick * 7;
  const ph = 16;
  ctx.fillStyle = '#070706';
  ctx.fillRect(left + 4, py + 4, paddleWidth, ph);
  ctx.fillStyle = wide ? PAL.gold : PAL.bone;
  ctx.strokeStyle = PAL.ink; ctx.lineWidth = 3;
  ctx.fillRect(left, py, paddleWidth, ph);
  ctx.strokeRect(left, py, paddleWidth, ph);
  const coreW = paddleWidth * coreFrac();
  ctx.fillStyle = PAL.orange;
  ctx.fillRect(paddle - coreW / 2, py - 2, coreW, ph + 4);
  ctx.strokeRect(paddle - coreW / 2, py - 2, coreW, ph + 4);
  // Visible steel JAW teeth along front paddle edge when JAW Lv 2+!
  if (save.ram >= 2) {
    const teethN = Math.min(10, save.ram + 2);
    ctx.fillStyle = PAL.bone;
    ctx.strokeStyle = PAL.ink; ctx.lineWidth = 1.6;
    for (let i = 0; i < teethN; i++) {
      const tx = left + 10 + (i / (teethN - 1)) * (paddleWidth - 20);
      if (Math.abs(tx - paddle) < coreW / 2 + 4) continue;
      ctx.beginPath();
      ctx.moveTo(tx - 4, py); ctx.lineTo(tx, py - 6); ctx.lineTo(tx + 4, py);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  }

  // Balls + blazing tails
  if (state === 'title' || state === 'serve' || state === 'play') {
    for (const b of balls) {
      for (let i = 0; i < b.trails.length; i++) {
        const pt = b.trails[i];
        ctx.globalAlpha = ((i + 1) / (b.trails.length + 2)) * 0.5;
        ctx.fillStyle = b.piercing ? PAL.orange : PAL.lime;
        ctx.beginPath(); ctx.arc(pt.x, pt.y, 2.5 + i * 0.45, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = b.piercing ? PAL.orange : PAL.lime;
      ctx.strokeStyle = PAL.ink; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(b.x, b.y, R, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
  }

  // Comic impact popups
  ctx.textAlign = 'center';
  for (const pop of popups) {
    ctx.globalAlpha = Math.min(1, pop.life / (pop.max * 0.45));
    ctx.font = pop.big ? '900 17px "Arial Black", Impact, sans-serif' : '900 12px ui-monospace, Menlo, monospace';
    ctx.fillStyle = PAL.ink;
    ctx.fillText(pop.text, pop.x + 2, pop.y + 2);
    ctx.fillStyle = pop.color;
    ctx.fillText(pop.text, pop.x, pop.y);
  }
  ctx.globalAlpha = 1;

  // Seamless in-action WAVE banner (zero interruption, sits above paddle sightline!)
  if (waveBannerT > 0) {
    ctx.globalAlpha = Math.min(0.88, waveBannerT * 1.8);
    ctx.font = '900 42px "Arial Black", Impact, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = PAL.ink;
    ctx.fillText(waveBanner, W / 2 + 4, H * 0.42 + 4);
    ctx.fillStyle = PAL.lime;
    ctx.fillText(waveBanner, W / 2, H * 0.42);
    ctx.globalAlpha = 1;
  }

  ctx.restore();
}

new ResizeObserver(() => {
  const { width, height } = canvas.getBoundingClientRect();
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.max(1, Math.round(width * dpr));
  canvas.height = Math.max(1, Math.round(height * dpr));
  ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
  verticalScale = (canvas.height / H) / (canvas.width / W) || 1;
  draw();
}).observe(canvas);

let last, carry = 0, scheduled = false;
function scheduleFrame() {
  if (!scheduled && (active || ((bits.length || rings.length || popups.length || waveBannerT > 0) && !isPaused()))) {
    scheduled = true;
    requestAnimationFrame(frame);
  }
}

function frame(now) {
  const dt = last === undefined ? 0 : clamp((now - last) / 1000, 0, 0.05);
  last = now;
  pollPad(dt);
  if (active || ((bits.length || rings.length || popups.length || waveBannerT > 0) && !isPaused())) {
    if (active) {
      carry += dt;
      while (carry >= STEP && active) { update(STEP); carry -= STEP; }
      if (active) {
        for (const b of balls) {
          const pt = b.trails.length >= 9 ? b.trails.shift() : {};
          pt.x = b.x; pt.y = b.y;
          b.trails.push(pt);
        }
      }
    } else carry = 0;

    for (let i = bits.length - 1; i >= 0; i--) {
      const bit = bits[i];
      bit.life -= dt;
      if (bit.life <= 0) bits.splice(i, 1);
      else { bit.x += bit.vx * dt; bit.y += bit.vy * dt; bit.vy += 320 * dt; bit.rot += bit.vrot * dt; }
    }
    for (let i = rings.length - 1; i >= 0; i--) {
      rings[i].life -= dt;
      if (rings[i].life <= 0) rings.splice(i, 1);
    }
    for (let i = popups.length - 1; i >= 0; i--) {
      popups[i].life -= dt; popups[i].y -= 32 * dt;
      if (popups[i].life <= 0) popups.splice(i, 1);
    }
    draw();
  }
  scheduled = false;
  scheduleFrame();
}

function pointerX(e) {
  const box = canvas.getBoundingClientRect();
  return (e.clientX - box.left) * W / box.width;
}

stage.addEventListener('pointerdown', (e) => {
  if (!e.isPrimary || e.button !== 0 || !e.target.closest('.board') || e.target.closest('button')) return;
  if (!active && state !== 'title' && state !== 'serve') return;
  stage.setPointerCapture(e.pointerId);
  const x = pointerX(e);
  if (active) { pointer = x; triggerSlam(); }
  else press(x);
});
stage.addEventListener('pointermove', (e) => {
  if (!e.isPrimary || !active) return;
  if (e.pointerType === 'mouse' || stage.hasPointerCapture(e.pointerId) || e.target.closest('.board')) pointer = pointerX(e);
});
stage.addEventListener('contextmenu', (e) => e.preventDefault());

for (const button of stage.querySelectorAll('.steer')) {
  button.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    button.setPointerCapture(e.pointerId);
    pointer = null;
    keys.add(button.dataset.key);
  });
  button.addEventListener('lostpointercapture', () => keys.delete(button.dataset.key));
}

ui.play.addEventListener('click', () => press());
ui.pause.addEventListener('click', () => { ui.pause.blur(); togglePause(); });

function updateSound() {
  ui.sound.setAttribute('aria-pressed', String(localMute || hostMute));
  ui.sound.disabled = hostMute;
}
ui.sound.addEventListener('click', () => {
  ui.sound.blur(); unlockAudio();
  localMute = !localMute;
  try { localStorage.setItem('afterglow-arcade.sound', localMute ? 'off' : 'on'); } catch { /* Optional */ }
  updateSound();
  if (!localMute) tone(520, 0.08);
});

addEventListener('keydown', (e) => {
  if (e.code === 'ArrowLeft' || e.code === 'ArrowRight' || e.code === 'KeyA' || e.code === 'KeyD') {
    e.preventDefault();
    if (!active || e.repeat) return;
    pointer = null; keys.add(e.code);
  } else if (e.code === 'Space' || e.code === 'Enter') {
    if (e.target instanceof HTMLButtonElement) return;
    e.preventDefault();
    if (!e.repeat) press();
  } else if (!e.repeat && (e.code === 'KeyP' || e.code === 'Escape')) togglePause();
  else if (!e.repeat && e.code === 'KeyM') ui.sound.click();
});
addEventListener('keyup', (e) => keys.delete(e.code));

function loseFocus() { keys.clear(); if (active) { userPaused = true; renderState(); } persistSave(); }
addEventListener('blur', loseFocus);
document.addEventListener('visibilitychange', () => { if (document.hidden) loseFocus(); else scheduleFrame(); renderState(); });
k.on('pause', () => { hostPaused = true; renderState(); });
k.on('resume', () => { hostPaused = false; renderState(); });
k.on('mute', () => { hostMute = true; updateSound(); });
k.on('unmute', () => { hostMute = false; updateSound(); });

setInterval(() => { if (!scheduled && firstPad()) pollPad(1 / 30); }, 33);

updateSound();
loadWave(false);
renderState();
draw();
k.ready();
