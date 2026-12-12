// Plain canvas game. The same files run top-level, inside @kadrum/host, and inside any spec-conformant host.
import { kadrum } from './kadrum.min.js';

const k = kadrum({ id: 'kadrum.example.dodge', optional: ['storage'] });
const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');
const W = 320, H = 180;

let player, blocks, score, best = 0, state = 'title', paused = false, muted = false, last = 0, spawn = 0;
const keys = new Set();
let touchX = null;

// Best score: host storage when granted, localStorage otherwise.
async function loadBest() {
  if ((await k.attached) && k.has('storage')) return Number(await k.call('storage', 'get', 'best')) || 0;
  return Number(localStorage.getItem('dodge.best')) || 0;
}
function saveBest() {
  if (k.has('storage')) k.call('storage', 'set', 'best', String(best)).catch(() => {});
  else localStorage.setItem('dodge.best', String(best));
}

function reset() {
  player = { x: W / 2 - 6, y: H - 18, w: 12, h: 12 };
  blocks = [];
  score = 0;
  spawn = 0;
}

function start() {
  reset();
  state = 'play';
  k.gameplayStart();
}

function over() {
  state = 'over';
  k.gameplayStop();
  k.event('score', { score: Math.floor(score) });
  if (score > best) {
    best = Math.floor(score);
    saveBest();
  }
}

function resize() {
  const s = Math.max(1, Math.floor(Math.min(innerWidth / W, innerHeight / H)));
  canvas.width = W * s;
  canvas.height = H * s;
  ctx.setTransform(s, 0, 0, s, 0, 0);
  ctx.imageSmoothingEnabled = false;
}

function update(dt) {
  if (state !== 'play' || paused) return;
  const dir = (keys.has('ArrowRight') || keys.has('d') ? 1 : 0) - (keys.has('ArrowLeft') || keys.has('a') ? 1 : 0);
  if (touchX !== null) player.x += Math.sign(touchX - (player.x + player.w / 2)) * Math.min(Math.abs(touchX - player.x - player.w / 2), 160 * dt);
  else player.x += dir * 160 * dt;
  player.x = Math.max(0, Math.min(W - player.w, player.x));

  score += dt * 10;
  spawn -= dt;
  if (spawn <= 0) {
    const size = 6 + Math.random() * 10;
    blocks.push({ x: Math.random() * (W - size), y: -size, w: size, h: size, v: 60 + Math.random() * 40 + score });
    spawn = Math.max(0.15, 0.7 - score / 400);
  }
  for (const b of blocks) b.y += b.v * dt;
  blocks = blocks.filter((b) => b.y < H);
  if (blocks.some((b) => b.x < player.x + player.w && b.x + b.w > player.x && b.y < player.y + player.h && b.y + b.h > player.y)) over();
}

function text(s, y, size = 10) {
  ctx.font = `${size}px monospace`;
  ctx.fillText(s, (W - ctx.measureText(s).width) / 2, y);
}

function draw() {
  ctx.fillStyle = '#111';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#f54';
  for (const b of blocks ?? []) ctx.fillRect(b.x, b.y, b.w, b.h);
  if (player) {
    ctx.fillStyle = '#4cf';
    ctx.fillRect(player.x, player.y, player.w, player.h);
  }
  ctx.fillStyle = '#eee';
  ctx.font = '8px monospace';
  ctx.fillText(`${Math.floor(score ?? 0)}  best ${best}${muted ? '  muted' : ''}`, 4, 10);
  if (state === 'title') text('DODGE - press any key or tap', H / 2);
  if (state === 'over') text('GAME OVER - press any key or tap', H / 2);
  if (paused) text('PAUSED', H / 2 - 16);
}

function frame(t) {
  update(Math.min(0.05, (t - last) / 1000));
  last = t;
  draw();
  requestAnimationFrame(frame);
}

addEventListener('keydown', (e) => {
  keys.add(e.key);
  if (state !== 'play') start();
});
addEventListener('keyup', (e) => keys.delete(e.key));
addEventListener('pointerdown', (e) => {
  touchX = (e.clientX / innerWidth) * W;
  if (state !== 'play') start();
});
addEventListener('pointermove', (e) => {
  if (touchX !== null) touchX = (e.clientX / innerWidth) * W;
});
addEventListener('pointerup', () => (touchX = null));
addEventListener('resize', resize);

k.on('pause', () => (paused = true));
k.on('resume', () => (paused = false));
k.on('mute', () => (muted = true));
k.on('unmute', () => (muted = false));

resize();
requestAnimationFrame(frame);
k.ready(); // accepts input from here; storage lookup below does not block play
loadBest().then((b) => (best = Math.max(best, b)));
