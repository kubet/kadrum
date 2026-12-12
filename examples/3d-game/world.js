// Endless canyon. Its centreline and width are smooth functions of distance; geometry, pillars, arches and rings
// are built per chunk into fixed buffers that are reused as the glider flies on.
// Game space: x right, y up, s distance along the canyon. Vertices store z = s0 - s (render space looks down -z).

export const CHUNK = 48;
export const CHUNKS = 12;
export const FLOOR = 2.2;
export const CEILING = 24;
export const RING_R = 2.3;
export const MAX_VERTS = 4096;
const MAX_PILLARS = 3;
const MAX_RINGS = 5;
const ROW = 4;
const ROWS = CHUNK / ROW;
const TAU = Math.PI * 2;

let seed = 1;
let ph0 = 0, ph1 = 0, ph2 = 0, ph3 = 0, ph4 = 0;
let obstaclesFrom = Infinity;
let lastArch = -99;

/** New canyon shape for a run; chunks starting before `from` hold no obstacles. */
export function setRun(runSeed, from) {
  seed = runSeed | 0;
  ph0 = hash(1, 1) * TAU;
  ph1 = hash(2, 2) * TAU;
  ph2 = hash(3, 3) * TAU;
  ph3 = hash(4, 4) * TAU;
  ph4 = hash(5, 5) * TAU;
  obstaclesFrom = from;
  lastArch = -99;
}

export function setObstaclesFrom(s) {
  obstaclesFrom = s;
}

export const centerX = (s) => 26 * Math.sin(s * 0.0052 + ph0) + 9 * Math.sin(s * 0.0131 + ph1) + 3 * Math.sin(s * 0.029 + ph2);
export const halfWidth = (s) => 16.5 + 4 * Math.sin(s * 0.0043 + ph3);
// A smooth line through the canyon that pillars always leave open, so every layout can be flown.
const laneX = (s) => centerX(s) + 0.5 * halfWidth(s) * Math.sin(s * 0.009 + ph4);

function hash(a, b) {
  let h = Math.imul(a, 0x27d4eb2d) ^ Math.imul(b, 0x165667b1) ^ seed;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const jit = (a, b) => hash(a, b) * 2 - 1;

let rs = 0;
function rand() {
  rs = (rs + 0x6d2b79f5) | 0;
  let t = Math.imul(rs ^ (rs >>> 15), 1 | rs);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function makeChunk() {
  const buf = new ArrayBuffer(MAX_VERTS * 16);
  return {
    k: NaN,
    s0: 0,
    f32: new Float32Array(buf),
    u8: new Uint8ClampedArray(buf),
    count: 0,
    np: 0,
    pillars: new Float64Array(MAX_PILLARS * 3), // x, s, radius
    arch: false,
    ax: 0, as: 0, aa: 0, ab: 0, at: 0, ad: 0, // centre x, s, inner half-width, inner height, thickness, depth
    nr: 0,
    rings: new Float64Array(MAX_RINGS * 3), // x, y, s
    alive: new Uint8Array(MAX_RINGS), // 1 waiting, 0 collected, 2 missed
  };
}

// ---- Geometry writer: 16-byte vertices, xyz float32 + rgba8 ----

let ch = null, n = 0, s0 = 0;

function vtx(x, y, s, col, shade) {
  const f = n * 4, b = n * 16 + 12;
  ch.f32[f] = x;
  ch.f32[f + 1] = y;
  ch.f32[f + 2] = s0 - s;
  ch.u8[b] = ((col >> 16) & 255) * shade;
  ch.u8[b + 1] = ((col >> 8) & 255) * shade;
  ch.u8[b + 2] = (col & 255) * shade;
  ch.u8[b + 3] = 255;
  n++;
}

function tri(ax, ay, as, bx, by, bs, cx, cy, cs, col, shade) {
  if (n + 3 > MAX_VERTS) return;
  vtx(ax, ay, as, col, shade);
  vtx(bx, by, bs, col, shade);
  vtx(cx, cy, cs, col, shade);
}

// ---- Palette ----

const STRATA = [0xb65a3b, 0xd48857, 0xa3462f, 0xdea06c, 0xc26b45, 0x8f3d2b];
const PLATEAU = 0xd9a46a, RIM = 0xc98455, SAND = 0xd6b27e, BANK = 0x9aa25a, WATER = 0x3d98ad;
const BOULDER = [0x9b4c33, 0x8a5a3c];
const SHRUB = [0x5f8a3a, 0x6e9a44, 0x4f7a35];

function strata(y, s) {
  const b = Math.floor((y + 2.5 * Math.sin(s * 0.011 + ph2)) / 6.5);
  return STRATA[((b % 6) + 6) % 6];
}

// ---- Canyon cross-sections ----

// Right wall from the floor edge outwards: dx, y, x jitter, y jitter. The left wall mirrors it.
const WALL = [
  [0, 0.4, 0, 0.15],
  [1.3, 6, 0.8, 1],
  [2.6, 13, 1.2, 1.4],
  [3.6, 21, 1.4, 1.4],
  [5.6, 30, 1.6, 1.4],
  [8.6, 38, 1.8, 1.2],
  [15, 44, 2.4, 0.8],
  [24, 45.6, 2.4, 0.6],
  [70, 46.5, 0, 0.4],
];
const FLOOR_U = [-0.6, -0.18, 0.18, 0.6];
const FLOOR_Y = [0.35, -0.15, -0.15, 0.35];
const P = WALL.length * 2 + FLOOR_U.length;
const px = new Float64Array((ROWS + 1) * P);
const py = new Float64Array((ROWS + 1) * P);

/** Open space beyond the floor edge at height y, whatever the jitter: walls lean outwards as they rise. */
export function wallRoom(y) {
  for (let i = 1; i < WALL.length; i++) {
    const a = WALL[i - 1], b = WALL[i];
    if (y <= b[1]) return a[0] - a[2] + Math.max(0, (y - a[1]) / (b[1] - a[1])) * (b[0] - b[2] - a[0] + a[2]);
  }
  return 60;
}

function section(r, row, s) {
  const c = centerX(s), w = halfWidth(s), o = r * P, last = WALL.length - 1;
  const bulgeL = 1.2 + 1.2 * Math.sin(s * 0.021 + ph1), bulgeR = 1.2 + 1.2 * Math.sin(s * 0.019 + ph3);
  for (let i = 0; i <= last; i++) {
    const [dx, y, jx, jy] = WALL[i];
    px[o + last - i] = c - w - dx - jx * jit(row, i) - (bulgeL * y) / 46;
    py[o + last - i] = y + jy * jit(row, i + 20);
    px[o + P - 1 - last + i] = c + w + dx + jx * jit(row, i + 40) + (bulgeR * y) / 46;
    py[o + P - 1 - last + i] = y + jy * jit(row, i + 60);
  }
  for (let i = 0; i < FLOOR_U.length; i++) {
    const edge = i === 0 || i === FLOOR_U.length - 1;
    px[o + last + 1 + i] = c + w * FLOOR_U[i] + (edge ? 0.06 * w : 0.5) * jit(row, i + 80);
    py[o + last + 1 + i] = FLOOR_Y[i] + (edge ? 0.25 * jit(row, i + 90) : 0);
  }
}

function faceColor(q, y, s) {
  const mid = (P - 2) / 2;
  const d = Math.abs(q - mid);
  if (d === 0) return WATER;
  if (d === 1) return BANK;
  if (d === 2) return SAND;
  if (q === 0 || q === P - 2) return PLATEAU;
  if (q === 1 || q === P - 3) return RIM;
  return strata(y, s);
}

function canyon(k) {
  for (let r = 0; r <= ROWS; r++) section(r, k * ROWS + r, s0 + r * ROW);
  for (let r = 1; r <= ROWS; r++) {
    const row = k * ROWS + r, sa = s0 + (r - 1) * ROW, sb = s0 + r * ROW;
    for (let q = 0; q < P - 1; q++) {
      const a = (r - 1) * P + q, b = a + 1, d = r * P + q, c = d + 1;
      const col = faceColor(q, (py[a] + py[b] + py[c] + py[d]) / 4, sb);
      const sh1 = 0.9 + 0.2 * hash(row, q * 2), sh2 = 0.9 + 0.2 * hash(row, q * 2 + 1);
      if (hash(row, q + 500) < 0.5) {
        tri(px[a], py[a], sa, px[b], py[b], sa, px[c], py[c], sb, col, sh1);
        tri(px[a], py[a], sa, px[c], py[c], sb, px[d], py[d], sb, col, sh2);
      } else {
        tri(px[a], py[a], sa, px[b], py[b], sa, px[d], py[d], sb, col, sh1);
        tri(px[b], py[b], sa, px[c], py[c], sb, px[d], py[d], sb, col, sh2);
      }
    }
  }
}

// ---- Rock pillars: jagged seven-sided columns with a wider cap, taller than anything can fly ----

const SIDES = 7;
// Rings of vertices from the buried base up the shaft, then the cap (heights below the top), and their radius factors.
const SHAFT_Y = [-1.5, 6, 13, 20, 27];
const CAP_Y = [-7, -3.5, 0];
const PILLAR_R = [1.3, 1.02, 0.96, 0.92, 0.95, 0.9, 1.28, 1.05];
const pvx = new Float64Array(PILLAR_R.length * SIDES);
const pvy = new Float64Array(PILLAR_R.length * SIDES);
const pvs = new Float64Array(PILLAR_R.length * SIDES);

function pillarMesh(x, s, r, h, id) {
  const levels = PILLAR_R.length;
  for (let l = 0; l < levels; l++) {
    const y = l < SHAFT_Y.length ? SHAFT_Y[l] : h + CAP_Y[l - SHAFT_Y.length];
    for (let i = 0; i < SIDES; i++) {
      const a = (i + 0.3 * jit(id, l * 8 + i)) * (TAU / SIDES);
      const rr = r * PILLAR_R[l] * (1 + 0.1 * jit(id, 100 + l * 8 + i));
      const v = l * SIDES + i;
      pvx[v] = x + Math.cos(a) * rr;
      pvs[v] = s + Math.sin(a) * rr;
      pvy[v] = y + (l > 0 && l < levels - 1 ? 0.8 * jit(id, 200 + v) : 0);
    }
  }
  for (let l = 1; l < levels; l++) {
    for (let i = 0; i < SIDES; i++) {
      const a = (l - 1) * SIDES + i, b = (l - 1) * SIDES + ((i + 1) % SIDES), c = l * SIDES + ((i + 1) % SIDES), d = l * SIDES + i;
      const col = l === levels - 1 ? 0x7a3626 : strata((pvy[a] + pvy[d]) / 2, s);
      const sh = 0.88 + 0.24 * hash(id, 300 + l * 8 + i);
      tri(pvx[a], pvy[a], pvs[a], pvx[b], pvy[b], pvs[b], pvx[c], pvy[c], pvs[c], col, sh);
      tri(pvx[a], pvy[a], pvs[a], pvx[c], pvy[c], pvs[c], pvx[d], pvy[d], pvs[d], col, sh * 0.94);
    }
  }
  const top = (levels - 1) * SIDES;
  for (let i = 0; i < SIDES; i++) {
    const a = top + i, b = top + ((i + 1) % SIDES);
    tri(pvx[a], pvy[a], pvs[a], pvx[b], pvy[b], pvs[b], x, h + 1.4, s, PLATEAU, 0.85 + 0.2 * hash(id, 400 + i));
  }
}

// ---- Natural arch spanning the canyon: a half-ellipse band, legs buried in the floor and walls ----

function archMesh(c, id) {
  const SEG = 16, f = c.as - c.ad / 2, b = c.as + c.ad / 2;
  let pix = 0, piy = 0, pox = 0, poy = 0;
  for (let i = 0; i <= SEG; i++) {
    const th = -0.18 + ((Math.PI + 0.36) * i) / SEG, co = Math.cos(th), si = Math.sin(th);
    const ix = c.ax + c.aa * co, iy = c.ab * si, ox = c.ax + (c.aa + c.at) * co, oy = (c.ab + c.at) * si;
    if (i > 0) {
      const col = strata((iy + poy) / 2, c.as), sh = 0.9 + 0.2 * hash(id, i);
      tri(pix, piy, f, pox, poy, f, ox, oy, f, col, sh);
      tri(pix, piy, f, ox, oy, f, ix, iy, f, col, sh * 0.95);
      tri(pix, piy, b, ox, oy, b, pox, poy, b, col, sh * 0.9);
      tri(pix, piy, b, ix, iy, b, ox, oy, b, col, sh * 0.86);
      tri(pox, poy, f, pox, poy, b, ox, oy, b, PLATEAU, sh);
      tri(pox, poy, f, ox, oy, b, ox, oy, f, PLATEAU, sh * 0.95);
      tri(pix, piy, f, ix, iy, b, pix, piy, b, col, sh * 0.75);
      tri(pix, piy, f, ix, iy, f, ix, iy, b, col, sh * 0.7);
    }
    pix = ix;
    piy = iy;
    pox = ox;
    poy = oy;
  }
}

// ---- Floor decoration: boulders and shrubs, low enough to never touch the glider ----

function boulder(x, y, s, r, id) {
  const col = BOULDER[id & 1], base = y + 0.1 * r;
  const tx = x + 0.2 * r * jit(id, 1), ty = y + r * 0.8, ts = s + 0.2 * r * jit(id, 2);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const a0 = (i + 0.2 * jit(id, 10 + i)) * (TAU / 4), a1 = (j + 0.2 * jit(id, 10 + j)) * (TAU / 4);
    const r0 = r * (0.8 + 0.4 * hash(id, 20 + i)), r1 = r * (0.8 + 0.4 * hash(id, 20 + j));
    const xa = x + Math.cos(a0) * r0, sa = s + Math.sin(a0) * r0, xb = x + Math.cos(a1) * r1, sb = s + Math.sin(a1) * r1;
    tri(xa, base, sa, xb, base, sb, tx, ty, ts, col, 0.9 + 0.2 * hash(id, 30 + i));
    tri(xa, base, sa, xb, base, sb, x, y - 0.6 * r, s, col, 0.8);
  }
}

function shrub(x, y, s, h, id) {
  const col = SHRUB[id % 3], r = h * 0.55;
  for (let i = 0; i < 5; i++) {
    const a0 = (i * TAU) / 5, a1 = ((i + 1) * TAU) / 5;
    tri(x + Math.cos(a0) * r, y, s + Math.sin(a0) * r, x + Math.cos(a1) * r, y, s + Math.sin(a1) * r, x, y + h, s, col, 0.85 + 0.25 * hash(id, i));
  }
}

const floorY = (u) => (u < 0.18 ? -0.15 : -0.15 + ((u - 0.18) / 0.42) * 0.5);

function decor(k) {
  for (let i = 0; i < 5; i++) {
    const s = s0 + rand() * CHUNK, side = rand() < 0.5 ? -1 : 1, u = 0.62 + rand() * 0.3;
    boulder(centerX(s) + side * u * halfWidth(s), floorY(Math.min(u, 0.6)) - 0.1, s, 0.5 + rand() * 0.6, k * 16 + i);
  }
  for (let i = 0; i < 7; i++) {
    const s = s0 + rand() * CHUNK, side = rand() < 0.5 ? -1 : 1, u = 0.22 + rand() * 0.32;
    shrub(centerX(s) + side * u * halfWidth(s), floorY(u) - 0.15, s, 0.6 + rand() * 0.6, k * 16 + 8 + i);
  }
}

// ---- Obstacles and rings ----

function addRing(c, x, y, s) {
  if (c.nr >= MAX_RINGS) return;
  const o = c.nr * 3;
  c.rings[o] = x;
  c.rings[o + 1] = y;
  c.rings[o + 2] = s;
  c.alive[c.nr++] = 1;
}

function blocked(c, x, s) {
  for (let i = 0; i < c.np; i++) {
    const o = i * 3, gap = c.pillars[o + 2] * 1.1 + RING_R + 2;
    if (Math.abs(s - c.pillars[o + 1]) < gap && Math.abs(x - c.pillars[o]) < gap) return true;
  }
  return false;
}

function addPillar(c, s, d, id) {
  const r = 1.8 + rand() * (1.2 + 0.6 * d), w = halfWidth(s), mid = centerX(s), lane = laneX(s), room = w - r - 1.5;
  let x = mid + (rand() * 2 - 1) * room;
  if (Math.abs(x - lane) < r + 4) x = lane + (x < lane ? -1 : 1) * (r + 4);
  if (Math.abs(x - mid) > room) return;
  const h = 40 + rand() * 12;
  const o = c.np * 3;
  c.pillars[o] = x;
  c.pillars[o + 1] = s;
  c.pillars[o + 2] = r;
  c.np++;
  pillarMesh(x, s, r, h, id);
}

function obstacles(c, k) {
  const active = s0 >= obstaclesFrom;
  const d = active ? Math.min(1, (s0 - obstaclesFrom) / 5000) : 0;
  if (active && k - lastArch > 3 && rand() < 0.14 + 0.16 * d) {
    lastArch = k;
    c.arch = true;
    c.as = s0 + 24;
    c.ax = centerX(c.as);
    c.aa = halfWidth(c.as) + 3;
    c.ab = 7.5 + rand() * 8;
    c.at = 3 + rand() * 1.5;
    c.ad = 3.5 + rand() * 2;
    // The arch's ring sits on the open lane, halfway up the opening there and clear of the rock.
    const lane = laneX(c.as), u = (lane - c.ax) / c.aa, opening = c.ab * Math.sqrt(1 - u * u);
    addRing(c, lane, Math.min(opening - RING_R - 0.6, Math.max(2.6, opening * 0.5)), c.as);
    archMesh(c, k);
  }
  if (active) {
    let count = (rand() < 0.55 + 0.4 * d ? 1 : 0) + (rand() < 0.15 + 0.5 * d ? 1 : 0);
    if (c.arch) {
      for (let i = 0; i < count; i++) addPillar(c, s0 + (i === 0 ? 8 : 40) + (rand() * 2 - 1) * 2, d, k * 4 + i);
    } else {
      if (rand() < 0.35 * d) count++;
      const first = Math.floor(rand() * 3);
      for (let i = 0; i < count; i++) addPillar(c, s0 + 10 + 14 * ((first + i) % 3) + (rand() * 2 - 1) * 3, d, k * 4 + i);
    }
  }
  if (!c.arch && rand() < 0.7) {
    const count = 3 + (rand() < 0.4 ? 1 : 0), start = s0 + 6 + rand() * 6, onLane = rand() < 0.5;
    const ox = (rand() * 2 - 1) * 0.5, oy = 5 + rand() * 11, dy = (rand() * 2 - 1) * 1.6, weave = (rand() * 2 - 1) * 0.12;
    for (let i = 0; i < count; i++) {
      const s = start + i * 9, w = halfWidth(s), mid = centerX(s);
      const x = Math.max(mid - w + 3.5, Math.min(mid + w - 3.5, onLane ? laneX(s) : mid + (ox + weave * i) * w));
      const y = Math.max(4.5, Math.min(CEILING - 2.5, oy + dy * i));
      if (!blocked(c, x, s)) addRing(c, x, y, s);
    }
  }
}

/** Rebuilds chunk `c` as chunk number `k` (covering s from k * CHUNK). */
export function build(c, k) {
  ch = c;
  n = 0;
  s0 = k * CHUNK;
  c.k = k;
  c.s0 = s0;
  c.np = 0;
  c.nr = 0;
  c.arch = false;
  rs = seed ^ Math.imul(k, 0x9e3779b1);
  canyon(k);
  obstacles(c, k);
  decor(k);
  c.count = n;
}

// Pillar radius as a fraction of its nominal radius: the facets the glider can touch, and the widest it is drawn
// within flying height.
const SOLID = 0.85;
const DRAWN = 1.12;

/** Whether a sphere at (x, y, s) touches a pillar or the arch of chunk `c`. */
export function hits(c, x, y, s, rad) {
  for (let i = 0; i < c.np; i++) {
    const o = i * 3, dx = x - c.pillars[o], ds = s - c.pillars[o + 1], rr = c.pillars[o + 2] * SOLID + rad;
    if (dx * dx + ds * ds < rr * rr) return true;
  }
  if (!c.arch || Math.abs(s - c.as) > c.ad / 2 + rad) return false;
  const dx = x - c.ax;
  const inner = Math.hypot(dx / c.aa, y / c.ab), outer = Math.hypot(dx / (c.aa + c.at), y / (c.ab + c.at));
  return inner > 1 - rad / c.ab && outer < 1 + rad / (c.ab + c.at);
}

/** x moved sideways, if needed, so a camera at (x, s) stays `margin` outside every pillar of chunk `c`. */
export function clearOfPillars(c, x, s, margin) {
  for (let i = 0; i < c.np; i++) {
    const o = i * 3, r = c.pillars[o + 2] * DRAWN + margin, ds = s - c.pillars[o + 1];
    if (Math.abs(ds) >= r) continue;
    const half = Math.sqrt(r * r - ds * ds), dx = x - c.pillars[o];
    if (Math.abs(dx) < half) x = c.pillars[o] + (dx < 0 ? -half : half);
  }
  return x;
}
