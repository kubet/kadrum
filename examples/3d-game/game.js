// Glide: a low-poly canyon flyer in raw WebGL2. Runs unchanged top-level, inside any Kadrum host, and installed as an app.
import { kadrum } from './kadrum.min.js';
import { createAudio } from './audio.js';
import { WINGTIP, createRenderer, orient } from './gl.js';
import * as world from './world.js';

const ID = 'kadrum.example.glide';
const k = kadrum({ id: ID, optional: ['storage'] });
const canvas = document.getElementById('game');
const $ = (id) => document.getElementById(id);

const START_SPEED = 28; // m/s
const MAX_SPEED = 72;
const SPEED_GAIN = 0.32; // m/s per second of play
const RING_POINTS = 50;
const RING_BOOST = 5; // m/s, fading over a few seconds
const RADIUS = 0.85; // glider collision sphere
const WALL_MARGIN = 1.9;
const CALM = 220; // metres without obstacles at the start of a run
const MAX_STEP = 1 / 120;
const MAX_PIXELS = 2560 * 1600;
const MAX_PARTICLES = 768;
const DEG = Math.PI / 180;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// ---- State ----

let state = 'title'; // title | play | over
// Reasons to stop the clock: the host asked, the player asked, the page is hidden, the GPU context is gone.
const pause = { host: false, player: false, hidden: document.hidden, lost: false };
const paused = () => pause.host || pause.player || pause.hidden || pause.lost;
let wasPaused = false, resumedAt = -Infinity, hostMuted = false;
let time = 0, overAt = 0, hintUntil = 0;
let runStart = 0, playTime = 0, rings = 0, combo = 0, score = 0, newBest = false;
let speed = 20, boost = 0;

const glider = { x: 0, y: 9, s: 0, vx: 0, vy: 0, bank: 0, pitch: 0, yaw: 0 };
const gliderRot = new Float32Array(9);
const cam = { x: 0, y: 0, s: 0, lx: 0, ly: 0, roll: 0, shake: 0, kick: 0, crash: 0, title: 1 };
const view = { x: 0, y: 0, s: 0, fx: 0, fy: 0, fz: -1, roll: 0, fov: 1 };
const input = { left: 0, right: 0, up: 0, down: 0, dx: 0, dy: 0, id: -1, ax: 0, ay: 0 };
let stickR = 60;
const chunks = Array.from({ length: world.CHUNKS }, world.makeChunk);

// Saved locally first, versioned; best score also to host storage when granted.
const save = { v: 1, best: 0, tutorial: false, muted: false };
try {
  const stored = JSON.parse(localStorage.getItem(ID));
  if (stored?.v === 1) Object.assign(save, stored);
} catch {
  // No usable localStorage (sandboxed frame, privacy mode): play without it.
}
function persist() {
  try {
    localStorage.setItem(ID, JSON.stringify(save));
  } catch {
    // As above.
  }
}

// ---- Particles: a fixed pool, oldest overwritten first ----

const pX = new Float64Array(MAX_PARTICLES), pY = new Float64Array(MAX_PARTICLES), pS = new Float64Array(MAX_PARTICLES);
const pVX = new Float32Array(MAX_PARTICLES), pVY = new Float32Array(MAX_PARTICLES), pVS = new Float32Array(MAX_PARTICLES);
const pLife = new Float32Array(MAX_PARTICLES), pTtl = new Float32Array(MAX_PARTICLES), pGravity = new Float32Array(MAX_PARTICLES);
const pSize = new Float32Array(MAX_PARTICLES), pGrow = new Float32Array(MAX_PARTICLES), pAlpha = new Float32Array(MAX_PARTICLES);
const pColor = new Float32Array(MAX_PARTICLES * 3);
const particleData = new Float32Array(MAX_PARTICLES * 8);
let pNext = 0;

function emit(x, y, s, vx, vy, vs, ttl, size, grow, gravity, color, alpha) {
  const i = pNext;
  pNext = (pNext + 1) % MAX_PARTICLES;
  pX[i] = x;
  pY[i] = y;
  pS[i] = s;
  pVX[i] = vx;
  pVY[i] = vy;
  pVS[i] = vs;
  pLife[i] = pTtl[i] = ttl;
  pSize[i] = size;
  pGrow[i] = grow;
  pGravity[i] = gravity;
  pAlpha[i] = alpha;
  pColor[i * 3] = ((color >> 16) & 255) / 255;
  pColor[i * 3 + 1] = ((color >> 8) & 255) / 255;
  pColor[i * 3 + 2] = (color & 255) / 255;
}

function stepParticles(dt) {
  const drag = Math.exp(-dt * 1.6);
  for (let i = 0; i < MAX_PARTICLES; i++) {
    if (pLife[i] <= 0) continue;
    pLife[i] -= dt;
    pVY[i] -= pGravity[i] * dt;
    pVX[i] *= drag;
    pVY[i] *= drag;
    pVS[i] *= drag;
    pX[i] += pVX[i] * dt;
    pY[i] += pVY[i] * dt;
    pS[i] += pVS[i] * dt;
  }
}

function packParticles() {
  let n = 0;
  for (let i = 0; i < MAX_PARTICLES; i++) {
    if (pLife[i] <= 0) continue;
    const t = pLife[i] / pTtl[i], o = n * 8;
    particleData[o] = pX[i] - view.x;
    particleData[o + 1] = pY[i] - view.y;
    particleData[o + 2] = view.s - pS[i];
    particleData[o + 3] = pSize[i] + pGrow[i] * (1 - t);
    particleData[o + 4] = pColor[i * 3];
    particleData[o + 5] = pColor[i * 3 + 1];
    particleData[o + 6] = pColor[i * 3 + 2];
    particleData[o + 7] = pAlpha[i] * t;
    n++;
  }
  return n;
}

const prevTip = new Float64Array(6);
let trailing = false;
function trail() {
  const r = gliderRot, tx = WINGTIP[0], ty = WINGTIP[1], tz = WINGTIP[2];
  for (let side = 0; side < 2; side++) {
    const lx = side ? tx : -tx, o = side * 3;
    const x = glider.x + r[0] * lx + r[3] * ty + r[6] * tz;
    const y = glider.y + r[1] * lx + r[4] * ty + r[7] * tz;
    const s = glider.s - (r[2] * lx + r[5] * ty + r[8] * tz);
    if (trailing) {
      const n = Math.min(8, Math.ceil(Math.abs(s - prevTip[o + 2]) / 0.2));
      for (let i = 1; i <= n; i++) {
        const f = i / n;
        emit(prevTip[o] + (x - prevTip[o]) * f, prevTip[o + 1] + (y - prevTip[o + 1]) * f, prevTip[o + 2] + (s - prevTip[o + 2]) * f, 0, 0, 0, 0.4, 0.2, 0.25, 0, 0xffffff, 0.28);
      }
    }
    prevTip[o] = x;
    prevTip[o + 1] = y;
    prevTip[o + 2] = s;
  }
  trailing = true;
}

function ringBurst(x, y, s) {
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2, c = Math.cos(a), d = Math.sin(a);
    emit(x + c * world.RING_R, y + d * world.RING_R, s, c * 7, d * 7, speed * 0.85, 0.5, 0.3, 0.2, 0, i % 2 ? 0xffd34d : 0xfff3b8, 0.95);
  }
}

function crashBurst() {
  for (let i = 0; i < 70; i++) {
    const paper = i < 30, a = Math.random() * Math.PI * 2, e = Math.random() * 2 - 1, c = Math.sqrt(1 - e * e);
    const v = paper ? 6 + Math.random() * 8 : 2 + Math.random() * 5;
    if (paper) emit(glider.x, glider.y, glider.s, Math.cos(a) * c * v, e * v + 3, Math.sin(a) * c * v - 4, 1.4, 0.2, 0, 9, 0xf7f4ec, 1);
    else emit(glider.x, glider.y, glider.s, Math.cos(a) * c * v, e * v, Math.sin(a) * c * v, 1.8, 0.7, 1.6, 1.5, 0xb07a55, 0.55);
  }
}

// ---- World streaming ----

const slot = (n) => ((n % world.CHUNKS) + world.CHUNKS) % world.CHUNKS;
let renderer = null;

function stream() {
  const first = Math.floor(cam.s / world.CHUNK) - 1;
  for (let n = first; n < first + world.CHUNKS; n++) {
    const i = slot(n), c = chunks[i];
    if (c.k === n) continue;
    world.build(c, n);
    if (!pause.lost) renderer.upload(i, c);
  }
}

function chunkAt(s) {
  const n = Math.floor(s / world.CHUNK), c = chunks[slot(n)];
  return c.k === n ? c : null;
}

function place() {
  cam.x = cam.lx = glider.x;
  cam.y = glider.y + 4;
  cam.ly = glider.y;
  cam.s = glider.s - 12;
  cam.shake = cam.kick = 0;
  trailing = false;
  pLife.fill(0);
}

function newWorld() {
  world.setRun((Math.random() * 2 ** 31) | 0, CALM);
  for (const c of chunks) c.k = NaN;
  glider.x = world.centerX(0);
  glider.y = 9;
  glider.s = 0;
  glider.vx = glider.vy = glider.bank = 0;
  cam.crash = 0;
  place();
}

// ---- Game flow ----

function begin() {
  if (state === 'over') newWorld();
  else world.setObstaclesFrom(glider.s + CALM);
  state = 'play';
  runStart = glider.s;
  playTime = rings = combo = score = boost = 0;
  newBest = false;
  speed = START_SPEED;
  hintUntil = save.tutorial ? 0 : time + 7;
  audio.start();
  k.gameplayStart();
  showPanel();
}

function crash() {
  state = 'over';
  overAt = time;
  cam.shake = 1;
  crashBurst();
  audio.crash();
  endDrag();
  k.gameplayStop();
  k.complete({ score, distance: Math.floor(glider.s - runStart), rings });
  newBest = score > save.best;
  if (newBest) {
    save.best = score;
    persist();
    if (k.has('storage')) k.call('storage', 'set', 'best', String(save.best)).catch(() => {});
  }
  showPanel();
}

function scrape(side, h) {
  boost = Math.max(-10, boost - 16 * h);
  cam.shake = Math.max(cam.shake, 0.25);
  audio.scrape();
  if (Math.random() < h * 40) emit(glider.x + side * 1.2, glider.y, glider.s + 1.5, -side * 2, Math.random() * 2, speed * 0.6, 0.6, 0.35, 0.9, 1.2, 0xd9b48a, 0.6);
}

function passRings(c, prevS) {
  if (!c) return;
  for (let i = 0; i < c.nr; i++) {
    const o = i * 3, rs = c.rings[o + 2];
    if (c.alive[i] !== 1 || rs <= prevS || rs > glider.s) continue;
    if (Math.hypot(glider.x - c.rings[o], glider.y - c.rings[o + 1]) < world.RING_R + 0.2) {
      c.alive[i] = 0;
      rings++;
      score += RING_POINTS;
      boost += RING_BOOST;
      cam.kick = 1;
      audio.ring(combo++);
      ringBurst(c.rings[o], c.rings[o + 1], rs);
    } else {
      c.alive[i] = 2;
      combo = 0;
    }
  }
}

function step(h) {
  const play = state === 'play';
  let ix, iy;
  if (play) {
    ix = clamp(input.right - input.left + input.dx, -1, 1);
    iy = clamp(input.up - input.down + input.dy, -1, 1);
  } else {
    // Title screen: a calm autopilot weaving down an obstacle-free canyon.
    const ahead = glider.s + 30;
    ix = clamp((world.centerX(ahead) + 0.3 * world.halfWidth(ahead) * Math.sin(time * 0.37) - glider.x) / 8, -1, 1);
    iy = clamp((9 + 4 * Math.sin(time * 0.23) - glider.y) / 4, -1, 1);
  }
  const lateral = 13 + speed * 0.32, ease = 1 - Math.exp(-h * 6);
  glider.vx += (ix * lateral - glider.vx) * ease;
  glider.vy += (iy * 11 - glider.vy) * ease;
  if (play) {
    playTime += h;
    boost *= Math.exp(-h / 1.8);
    speed = Math.min(MAX_SPEED, START_SPEED + SPEED_GAIN * playTime) + boost;
  }
  const prevS = glider.s;
  glider.x += glider.vx * h;
  glider.y += glider.vy * h;
  glider.s += speed * h;
  if (glider.y < world.FLOOR || glider.y > world.CEILING) {
    glider.y = clamp(glider.y, world.FLOOR, world.CEILING);
    glider.vy = 0;
  }
  const mid = world.centerX(glider.s), lim = world.halfWidth(glider.s) + world.wallRoom(glider.y) - WALL_MARGIN;
  if (Math.abs(glider.x - mid) > lim) {
    const side = glider.x > mid ? 1 : -1;
    glider.x = mid + side * lim;
    if (glider.vx * side > 0) glider.vx = 0;
    if (play) scrape(side, h);
  }
  glider.bank += ((-glider.vx / lateral) * 0.8 - glider.bank) * (1 - Math.exp(-h * 8));
  glider.yaw = -Math.atan2(glider.vx, speed);
  glider.pitch = Math.atan2(glider.vy, speed);
  if (!play) return;

  score = Math.floor(glider.s - runStart) + rings * RING_POINTS;
  const here = chunkAt(glider.s), before = chunkAt(prevS);
  if (here && world.hits(here, glider.x, glider.y, glider.s, RADIUS)) return crash();
  passRings(before, prevS);
  if (here !== before) passRings(here, prevS);
}

function follow(dt) {
  const portrait = canvas.height > canvas.width;
  cam.title += ((state === 'title' ? 1 : 0) - cam.title) * (1 - Math.exp(-dt * 2));
  cam.crash += ((state === 'over' ? 1 : 0) - cam.crash) * (1 - Math.exp(-dt * 2.5));
  const back = (portrait ? 10 : 8.4) + (speed - START_SPEED) * 0.03 + cam.title * 4 + cam.crash * 2;
  const up = (portrait ? 3.4 : 2.8) + cam.title * 1.5 + cam.crash * 7;
  const ex = 1 - Math.exp(-dt * 5), ey = 1 - Math.exp(-dt * 3.5);
  cam.x += (glider.x - cam.x) * ex;
  cam.y += (glider.y + up - cam.y) * ey;
  cam.s = glider.s - back;
  const mid = world.centerX(cam.s), lim = world.halfWidth(cam.s) + world.wallRoom(cam.y) - 1;
  cam.x = clamp(cam.x, mid - lim, mid + lim);
  const near = chunkAt(cam.s);
  if (near) cam.x = world.clearOfPillars(near, cam.x, cam.s, 1.2);
  cam.lx += (glider.x + glider.vx * 0.15 - cam.lx) * (1 - Math.exp(-dt * 8));
  cam.ly += (glider.y + 0.6 - cam.ly) * ey;
  cam.roll += (glider.bank * 0.45 * (1 - cam.crash) - cam.roll) * ex;
  cam.shake *= Math.exp(-dt * 5);
  cam.kick *= Math.exp(-dt * 3);

  const shake = cam.shake * 0.35;
  view.x = cam.x + shake * Math.sin(time * 61);
  view.y = cam.y + shake * Math.sin(time * 47 + 1.3);
  view.s = cam.s;
  view.fx = cam.lx - view.x;
  view.fy = cam.ly - view.y;
  view.fz = cam.s - (glider.s + 14);
  view.roll = cam.roll;
  // Vertical field of view widens with speed; tall screens get enough of it to keep a usable horizontal view.
  const fov = (56 + (speed - START_SPEED) * 0.2 + cam.kick * 4) * DEG;
  const tall = 2 * Math.atan(Math.tan(28 * DEG) / (canvas.width / canvas.height));
  view.fov = Math.min(Math.max(fov, tall), 100 * DEG);
}

function simulate(dt) {
  if (state === 'play') dt *= Math.min(1, 0.3 + (time - resumedAt) / 0.9); // ease back in after a pause
  time += dt;
  if (state !== 'over') {
    const n = Math.ceil(dt / MAX_STEP);
    for (let i = 0; i < n && state !== 'over'; i++) step(dt / n);
  }
  orient(gliderRot, glider.yaw, glider.pitch + 0.03 * Math.sin(time * 2.3), glider.bank);
  if (state !== 'over') trail();
  stepParticles(dt);
  follow(dt);
  audio.flight(state === 'over' ? 0 : clamp((speed - 10) / (MAX_SPEED - 10), 0, 1));
}

// ---- HUD and panels ----

const panel = $('panel'), hudEl = $('hud'), hint = $('hint'), stick = $('stick'), knob = $('knob');
const digits = $('score').children, ringCount = $('ring-count');
const DIGITS = '0123456789'.split('');
const shownDigits = new Int8Array(digits.length).fill(-2);
let shownRings = -1;

function showScore(v) {
  for (let i = digits.length - 1; i >= 0; i--) {
    const d = v > 0 || i === digits.length - 1 ? v % 10 : -1;
    if (shownDigits[i] !== d) {
      shownDigits[i] = d;
      digits[i].textContent = d < 0 ? '' : DIGITS[d];
    }
    v = Math.floor(v / 10);
  }
}

function text(id, value) {
  const e = $(id);
  e.hidden = value === null;
  if (value !== null) e.textContent = value;
}

function showPanel() {
  const show = state === 'title' || (state === 'play' && paused()) || (state === 'over' && time - overAt >= 0.8);
  panel.hidden = !show;
  hudEl.hidden = state === 'title' || (state === 'over' && show);
  $('pause').hidden = state !== 'play';
  if (!show) return;
  if (state === 'title') {
    text('kicker', null);
    text('headline', 'Glide');
    text('tagline', 'Fly the canyon. Thread the rings, miss the rock.');
    text('cta', 'Tap or press Space to fly');
    text('controls', 'Steer: drag anywhere, or arrows / WASD');
  } else if (state === 'over') {
    const distance = Math.floor(glider.s - runStart);
    text('kicker', 'Crashed');
    text('headline', String(score));
    text('tagline', `${distance} m · ${rings} ${rings === 1 ? 'ring' : 'rings'}`);
    text('cta', 'Tap or press Space to fly again');
    text('controls', null);
  } else {
    text('kicker', null);
    text('headline', 'Paused');
    text('tagline', null);
    text('cta', pause.lost ? 'Restoring graphics' : pause.host ? null : 'Tap or press Space to resume');
    text('controls', pause.lost || pause.host ? null : 'P pauses, M mutes');
  }
  text('best', state === 'over' && newBest ? 'New best!' : save.best > 0 ? `Best ${save.best}` : null);
}

function hud() {
  if (state !== 'title') showScore(score);
  if (rings !== shownRings) ringCount.textContent = shownRings = rings;
  const hinting = state === 'play' && !paused() && time < hintUntil;
  if (hint.hidden === hinting) hint.hidden = !hinting;
  if (state === 'play' && hintUntil && !hinting && !save.tutorial) {
    save.tutorial = true;
    persist();
  }
  if (state === 'over' && panel.hidden && time - overAt >= 0.8) showPanel();
}

function syncPause() {
  const p = paused();
  if (p !== wasPaused) {
    wasPaused = p;
    audio.setPaused(p);
    if (p) endDrag();
    else resumedAt = time;
    if (state === 'play') p ? k.gameplayStop() : k.gameplayStart();
  }
  showPanel();
}

function applyMute() {
  const m = save.muted || hostMuted;
  audio.setMuted(m);
  $('sound-on').toggleAttribute('hidden', m);
  $('sound-off').toggleAttribute('hidden', !m);
  $('sound').setAttribute('aria-label', m ? 'Unmute' : 'Mute');
}

// ---- Input ----

const KEYS = new Map([
  ['ArrowLeft', 'left'], ['KeyA', 'left'], ['ArrowRight', 'right'], ['KeyD', 'right'],
  ['ArrowUp', 'up'], ['KeyW', 'up'], ['ArrowDown', 'down'], ['KeyS', 'down'],
]);

function press() {
  if (pause.host || pause.lost) return;
  if (pause.player) {
    pause.player = false;
    syncPause();
  } else if (state === 'title' || (state === 'over' && time - overAt >= 0.8)) {
    begin();
  }
}

function togglePause() {
  if (state !== 'play') return;
  pause.player = !pause.player;
  syncPause();
}

function toggleMute() {
  save.muted = !save.muted;
  persist();
  applyMute();
}

// Relative steering: the drag offset from where the finger went down, as a floating stick that follows the finger.
function moveStick(dx, dy) {
  stick.style.transform = `translate(${input.ax}px, ${input.ay}px)`;
  knob.style.transform = `translate(${dx}px, ${dy}px)`;
}

function endDrag(e) {
  if (e && e.pointerId !== input.id) return;
  input.id = -1;
  input.dx = input.dy = 0;
  stick.hidden = true;
}

function listen() {
  addEventListener('keydown', (e) => {
    audio.unlock();
    const dir = KEYS.get(e.code);
    if (dir) {
      input[dir] = 1;
      e.preventDefault();
    } else if (!e.repeat) {
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        press();
      } else if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
      else if (e.code === 'KeyM') toggleMute();
    }
  });
  addEventListener('keyup', (e) => {
    const dir = KEYS.get(e.code);
    if (dir) input[dir] = 0;
  });
  addEventListener('blur', () => {
    input.left = input.right = input.up = input.down = 0;
    endDrag();
  });
  addEventListener('pointerdown', (e) => {
    audio.unlock();
    if (state !== 'play' || paused()) press();
    if (state !== 'play' || paused() || input.id !== -1) return;
    input.id = e.pointerId;
    input.ax = e.clientX;
    input.ay = e.clientY;
    moveStick(0, 0);
    stick.hidden = false;
  });
  addEventListener('pointermove', (e) => {
    if (e.pointerId !== input.id) return;
    let dx = e.clientX - input.ax, dy = e.clientY - input.ay;
    const d = Math.hypot(dx, dy);
    if (d > stickR) {
      input.ax += dx * (1 - stickR / d);
      input.ay += dy * (1 - stickR / d);
      dx *= stickR / d;
      dy *= stickR / d;
    }
    input.dx = dx / stickR;
    input.dy = -dy / stickR;
    moveStick(dx, dy);
  });
  addEventListener('pointerup', endDrag);
  addEventListener('pointercancel', endDrag);
  for (const [id, action] of [['pause', togglePause], ['sound', toggleMute]]) {
    $(id).addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      audio.unlock();
      action();
    });
  }
  addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => {
    pause.hidden = document.hidden;
    syncPause();
  });
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    canvas.style.visibility = 'hidden';
    pause.lost = true;
    syncPause();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    renderer.init();
    chunks.forEach((c, i) => renderer.upload(i, c));
    canvas.style.visibility = '';
    pause.lost = false;
    syncPause();
  });
  k.on('pause', () => {
    pause.host = true;
    syncPause();
  });
  k.on('resume', () => {
    pause.host = false;
    syncPause();
  });
  k.on('mute', () => {
    hostMuted = true;
    applyMute();
  });
  k.on('unmute', () => {
    hostMuted = false;
    applyMute();
  });
  k.attached.then(async (host) => {
    if (!host || !k.has('storage')) return;
    const best = Number(await k.call('storage', 'get', 'best').catch(() => 0)) || 0;
    if (best > save.best) {
      save.best = best;
      persist();
      showPanel();
    }
  });
}

// ---- Platform: sizing, frame loop, start ----

function resize() {
  const dpr = Math.min(devicePixelRatio || 1, 2); // cap: 3x phones pay 2.25x the fill cost for little gain
  const w = canvas.clientWidth * dpr, h = canvas.clientHeight * dpr, fit = Math.min(1, Math.sqrt(MAX_PIXELS / (w * h)));
  const cw = Math.max(1, Math.round(w * fit)), ch = Math.max(1, Math.round(h * fit));
  if (canvas.width !== cw || canvas.height !== ch) {
    canvas.width = cw;
    canvas.height = ch;
  }
  stickR = clamp(Math.min(innerWidth, innerHeight) * 0.12, 40, 80);
  stick.style.setProperty('--r', `${stickR}px`);
}

const scene = { cam: view, chunks, glider, gliderRot, gliderVisible: true, particles: particleData, particleCount: 0, time: 0 };

let last = performance.now();
function frame(t) {
  const dt = Math.min(0.05, Math.max(0, (t - last) / 1000)); // clamp: a background tab must not jump the simulation
  last = t;
  if (!paused()) simulate(dt);
  if (!pause.lost) {
    stream();
    scene.gliderVisible = state !== 'over';
    scene.particleCount = packParticles();
    scene.time = time;
    renderer.draw(scene);
  }
  hud();
  requestAnimationFrame(frame);
}

const audio = createAudio();

function unsupported(reason) {
  for (const id of ['panel', 'buttons', 'hud']) $(id).hidden = true;
  $('nogl').hidden = false;
  k.error(Object.assign(new Error(`WebGL 2 unavailable: ${reason}`), { code: 'webgl2_unavailable' }));
}

function start() {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) return unsupported('no context');
  renderer = createRenderer(gl, MAX_PARTICLES);
  try {
    renderer.init();
  } catch (e) {
    return unsupported(e.message);
  }
  world.setRun((Math.random() * 2 ** 31) | 0, Infinity);
  glider.x = world.centerX(0);
  place();
  resize();
  follow(0);
  listen();
  applyMute();
  showPanel();
  requestAnimationFrame(frame);
  k.ready(); // input works from here; nothing above waits for the host
}

start();
