// {{name}}: plain canvas game. Runs unchanged top-level, inside any Kadrum host, and installed as an app.
// Replace the placeholder gameplay (collect dots for 30 s); keep the lifecycle and platform code.
import { kadrum } from './kadrum.min.js';

const k = kadrum({ id: '{{id}}', optional: ['storage'] });
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

// ---- Game state (placeholder) ----
const ROUND = 30;
let state = 'title'; // title | play | over
// Three independent reasons to stop the clock: the host asked, the player asked, the page is hidden.
const pause = { host: false, player: false, hidden: false };
const paused = () => pause.host || pause.player || pause.hidden;
let muted = false;
let player, dots, score, time;
let best = Number(localStorage.getItem('{{id}}.best')) || 0;
const keys = new Set();
let pointer = null;

function start() {
  player = { x: 0.5, y: 0.5 };
  dots = Array.from({ length: 5 }, spawn);
  score = 0;
  time = ROUND;
  state = 'play';
  k.gameplayStart();
}

function end() {
  state = 'over';
  k.gameplayStop();
  k.complete({ score });
  if (score > best) {
    best = score;
    saveBest();
  }
}

const spawn = () => ({ x: 0.05 + Math.random() * 0.9, y: 0.1 + Math.random() * 0.85 });

function update(dt) {
  if (state !== 'play' || paused()) return;
  const speed = 0.6 * dt;
  if (pointer) {
    const dx = pointer.x - player.x, dy = pointer.y - player.y, d = Math.hypot(dx, dy);
    if (d > 0.005) (player.x += (dx / d) * Math.min(d, speed)), (player.y += (dy / d) * Math.min(d, speed));
  }
  const ax = (keys.has('ArrowRight') || keys.has('KeyD') ? 1 : 0) - (keys.has('ArrowLeft') || keys.has('KeyA') ? 1 : 0);
  const ay = (keys.has('ArrowDown') || keys.has('KeyS') ? 1 : 0) - (keys.has('ArrowUp') || keys.has('KeyW') ? 1 : 0);
  player.x = Math.min(1, Math.max(0, player.x + ax * speed));
  player.y = Math.min(1, Math.max(0, player.y + ay * speed));
  for (const [i, d] of dots.entries()) {
    if (Math.hypot(d.x - player.x, d.y - player.y) < 0.05) {
      dots[i] = spawn();
      score++;
      beep(660 + score * 20);
    }
  }
  time -= dt;
  if (time <= 0) end();
}

function draw() {
  const w = canvas.width, h = canvas.height, u = Math.min(w, h);
  ctx.fillStyle = '#0b0b10';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f0f0f5';
  if (state === 'play') {
    ctx.fillStyle = '#ffcc33';
    for (const d of dots) circle(d.x * w, d.y * h, u * 0.02);
    ctx.fillStyle = '#4cc9f0';
    circle(player.x * w, player.y * h, u * 0.035);
    ctx.fillStyle = '#f0f0f5';
    ctx.font = `${u * 0.05}px system-ui, sans-serif`;
    ctx.fillText(`${score}   ${Math.ceil(time)}s`, w / 2, u * 0.08);
  } else {
    ctx.font = `bold ${u * 0.09}px system-ui, sans-serif`;
    ctx.fillText(state === 'over' ? `Score ${score}` : '{{name}}', w / 2, h / 2 - u * 0.05);
    ctx.font = `${u * 0.045}px system-ui, sans-serif`;
    ctx.fillText(`Tap or press Space to ${state === 'over' ? 'play again' : 'start'}`, w / 2, h / 2 + u * 0.05);
    ctx.fillText(`Best ${best}`, w / 2, h / 2 + u * 0.12);
  }
  if (paused()) ctx.fillText('Paused', w / 2, h - u * 0.06);
}

function circle(x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

// ---- Platform: sizing, loop, input, audio, storage ----

function resize() {
  const dpr = Math.min(devicePixelRatio || 1, 2); // cap: 3x phones pay 2.25x the fill cost for little gain
  canvas.width = Math.round(canvas.clientWidth * dpr);
  canvas.height = Math.round(canvas.clientHeight * dpr);
}

let last = performance.now();
function frame(t) {
  update(Math.min(0.05, (t - last) / 1000)); // clamp: a background tab must not jump the simulation
  last = t;
  draw();
  requestAnimationFrame(frame);
}

function press() {
  unlockAudio();
  pause.player = false;
  if (state !== 'play') start();
}
addEventListener('keydown', (e) => {
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'KeyP' || e.code === 'Escape') return void (pause.player = !pause.player);
  if (e.code === 'KeyM') return void (muted = !muted);
  if (e.code === 'Space' || e.code === 'Enter') press();
});
addEventListener('keyup', (e) => keys.delete(e.code));
canvas.addEventListener('pointerdown', (e) => {
  pointer = { x: e.clientX / innerWidth, y: e.clientY / innerHeight };
  press();
});
canvas.addEventListener('pointermove', (e) => pointer && (pointer = { x: e.clientX / innerWidth, y: e.clientY / innerHeight }));
addEventListener('pointerup', () => (pointer = null));
addEventListener('blur', () => keys.clear());
addEventListener('resize', resize);
document.addEventListener('visibilitychange', () => (pause.hidden = document.hidden));

// Audio needs a user gesture on mobile; create the context on the first press.
let audio = null;
function unlockAudio() {
  audio ??= new AudioContext();
  if (audio.state === 'suspended') audio.resume();
}
function beep(freq) {
  if (!audio || muted) return;
  const o = audio.createOscillator(), g = audio.createGain();
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.08, audio.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.12);
  o.connect(g).connect(audio.destination);
  o.start();
  o.stop(audio.currentTime + 0.12);
}

// Best score: host storage when granted, localStorage otherwise (and offline).
function saveBest() {
  localStorage.setItem('{{id}}.best', String(best));
  if (k.has('storage')) k.call('storage', 'set', 'best', String(best)).catch(() => {});
}
k.attached.then(async (host) => {
  if (host && k.has('storage')) best = Math.max(best, Number(await k.call('storage', 'get', 'best')) || 0);
});

k.on('pause', () => (pause.host = true));
k.on('resume', () => (pause.host = false));
k.on('mute', () => (muted = true));
k.on('unmute', () => (muted = false));

resize();
requestAnimationFrame(frame);
k.ready(); // input works from here; nothing above waits for the host
