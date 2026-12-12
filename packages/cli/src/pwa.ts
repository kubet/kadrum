import { createHash } from 'node:crypto';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { join, posix } from 'node:path';
import { deflateSync } from 'node:zlib';
import type { Diagnostic } from './check.js';
import { digest, listFiles, type ExportFile } from './files.js';
import { MANIFEST_FILE, type Manifest } from './manifest.js';

// PWA support: a game export that installs as an app and plays offline, from any sub-path.

export const WEB_MANIFEST = 'manifest.webmanifest';
export const SW_FILE = 'sw.js';
const SW_MARK = '// kadrum pwa';

// ---------- PNG icons (no dependencies) ----------

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf: Buffer) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type: string, data: Buffer) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
};

/** Encodes RGBA pixels as PNG. */
export function encodePng(width: number, height: number, rgba: Uint8Array): Buffer {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const hsl = (h: number, s: number, l: number): [number, number, number] => {
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return [f(0), f(8), f(4)];
};

/** Colours derived from the game id, so generated icons differ per game and stay stable across builds. */
export function palette(id: string): { bg: string; fg: string; rgb: [number, number, number] } {
  const h = createHash('sha256').update(id).digest()[0]! * (360 / 256);
  const rgb = hsl(h, 0.62, 0.42);
  const hex = (c: number[]) => '#' + c.map((x) => x.toString(16).padStart(2, '0')).join('');
  return { bg: hex(rgb), fg: '#ffffff', rgb };
}

/**
 * Placeholder icon: a play mark on the game's colour. `maskable` fills the whole square and keeps the mark inside
 * the 40% safe zone; otherwise corners are rounded and transparent.
 */
export function placeholderIcon(size: number, id: string, maskable: boolean): Buffer {
  const { rgb } = palette(id);
  const px = new Uint8Array(size * size * 4);
  const r = size * 0.22; // corner radius
  const s = maskable ? 0.36 : 0.5; // mark size as a fraction of the icon
  const cx = size / 2 + size * s * 0.08;
  const cy = size / 2;
  const half = (size * s) / 2;
  // Triangle pointing right, centred.
  const a = [cx - half, cy - half];
  const b = [cx - half, cy + half];
  const c = [cx + half, cy];
  const edge = (p: number[], q: number[], x: number, y: number) => (q[0]! - p[0]!) * (y - p[1]!) - (q[1]! - p[1]!) * (x - p[0]!);
  const inTri = (x: number, y: number) => {
    const d1 = edge(a, b, x, y), d2 = edge(b, c, x, y), d3 = edge(c, a, x, y);
    return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
  };
  const inRounded = (x: number, y: number) => {
    const dx = Math.max(r - x, 0, x - (size - r));
    const dy = Math.max(r - y, 0, y - (size - r));
    return dx * dx + dy * dy <= r * r;
  };
  const SS = 4; // 4x4 supersampling
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let bg = 0;
      let fg = 0;
      for (let i = 0; i < SS; i++) {
        for (let j = 0; j < SS; j++) {
          const sx = x + (i + 0.5) / SS;
          const sy = y + (j + 0.5) / SS;
          if (maskable || inRounded(sx, sy)) {
            bg++;
            if (inTri(sx, sy)) fg++;
          }
        }
      }
      const n = SS * SS;
      const o = (y * size + x) * 4;
      const t = bg ? fg / bg : 0;
      px[o] = Math.round(rgb[0] * (1 - t) + 255 * t);
      px[o + 1] = Math.round(rgb[1] * (1 - t) + 255 * t);
      px[o + 2] = Math.round(rgb[2] * (1 - t) + 255 * t);
      px[o + 3] = Math.round((255 * bg) / n);
    }
  }
  return encodePng(size, size, px);
}

/** Rasterizes the game's own icon.svg with headless Chromium. Returns null when no browser is available. */
async function rasterize(svg: string, jobs: { size: number; maskable: boolean; bg: string }[]): Promise<Buffer[] | null> {
  let pw: typeof import('playwright-core');
  try {
    pw = await import('playwright-core');
  } catch {
    return null;
  }
  const browser = await pw.chromium.launch().catch(() => pw.chromium.launch({ channel: 'chrome' })).catch(() => null);
  if (!browser) return null;
  try {
    const page = await browser.newPage();
    const out: Buffer[] = [];
    const src = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
    for (const { size, maskable, bg } of jobs) {
      await page.setViewportSize({ width: size, height: size });
      const inner = maskable ? Math.round(size * 0.8) : size;
      await page.setContent(
        `<style>html,body{margin:0;width:${size}px;height:${size}px;background:${maskable ? bg : 'transparent'};display:grid;place-items:center}</style><img src="${src}" width="${inner}" height="${inner}">`,
      );
      await page.waitForFunction('document.images[0] && document.images[0].complete');
      out.push(await page.screenshot({ omitBackground: !maskable, type: 'png' }));
    }
    return out;
  } finally {
    await browser.close();
  }
}

/**
 * Puts `tags` in the document head: before `</head>`, else after `<head>`, `<meta charset>`, `<html>` or the doctype
 * (HTML may leave the head implicit). Never before the doctype: that would switch the page to quirks mode.
 */
export function intoHead(html: string, tags: string): string {
  const close = /<\/head\s*>/i.exec(html);
  if (close) return `${html.slice(0, close.index)}${tags}\n${html.slice(close.index)}`;
  for (const re of [/<head(?:\s[^>]*)?>/i, /<meta\s[^>]*charset[^>]*>/i, /<html(?:\s[^>]*)?>/i, /<!doctype[^>]*>/i]) {
    const m = re.exec(html);
    if (m) {
      const at = m.index + m[0].length;
      return `${html.slice(0, at)}\n${tags}${html.slice(at)}`;
    }
  }
  return `${tags}\n${html}`;
}

// ---------- Service worker ----------

/**
 * Files under `root` (the entry's folder) that the service worker caches: all but the worker itself and the manifest's
 * store screenshots, which players never load.
 */
export async function precacheFiles(dir: string, entryDir: string, files: ExportFile[]): Promise<ExportFile[]> {
  const m = await readFile(join(dir, MANIFEST_FILE), 'utf8').then((t) => JSON.parse(t) as { screenshots?: unknown }, () => null);
  const listed = Array.isArray(m?.screenshots) ? m.screenshots.filter((s): s is string => typeof s === 'string') : [];
  const shots = new Set(listed.map((s) => posix.relative(entryDir, posix.normalize(s))));
  return files.filter((f) => f.path !== SW_FILE && !shots.has(f.path));
}

/** Digest of the precached files: changes whenever the worker's cache must change. */
export async function precacheDigest(root: string, files: ExportFile[]): Promise<string> {
  return (await digest(root, files.filter((f) => f.path !== SW_FILE))).slice('sha256:'.length, 'sha256:'.length + 16);
}

export function serviceWorker(files: ExportFile[], version: string): string {
  const list = files.filter((f) => f.path !== SW_FILE).map((f) => f.path);
  return `${SW_MARK} ${version}: generated, do not edit. Regenerate after every build: \`kadrum pwa <export-dir>\`.
// Precaches the whole export, serves it cache-first, and drops caches of older builds of this game (same scope only:
// several games can share an origin).
const SCOPE = self.registration.scope;
const PREFIX = 'kadrum:' + SCOPE + ':';
const CACHE = PREFIX + '${version}';
const FILES = ${JSON.stringify(list)};

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(FILES.map((f) => new Request(new URL(f, SCOPE), { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET' || !r.url.startsWith(SCOPE)) return;
  const url = new URL(r.url);
  const key = url.pathname.endsWith('/') ? new URL('index.html', url) : url;
  e.respondWith(
    caches.open(CACHE).then((c) => c.match(key.href, { ignoreSearch: true })).then((hit) => hit || fetch(r)),
  );
});
`;
}

// ---------- kadrum pwa ----------

export interface PwaResult {
  written: string[];
  kept: string[];
  precached: { files: number; bytes: number };
}

const REGISTER = `<script>if('serviceWorker'in navigator)addEventListener('load',()=>navigator.serviceWorker.register('${SW_FILE}'))</script>`;

/**
 * Makes an export installable and offline-capable: web manifest and icons (only when missing), a service worker
 * precaching the export (always regenerated), and the head tags in the entry HTML. Idempotent.
 */
export async function makePwa(dir: string): Promise<PwaResult> {
  const written: string[] = [];
  const kept: string[] = [];
  const exists = async (p: string) => !!(await stat(join(dir, p)).catch(() => null));
  const kadrumJson = (await exists(MANIFEST_FILE)) ? (JSON.parse(await readFile(join(dir, MANIFEST_FILE), 'utf8')) as Partial<Manifest>) : {};
  const id = kadrumJson.id ?? posix.basename(dir);
  const name = kadrumJson.name ?? id;
  const entry = kadrumJson.entry ?? 'index.html';
  const entryDir = posix.dirname(entry);
  const { bg } = palette(id);
  const rel = (p: string) => (entryDir === '.' ? p : posix.join(entryDir, p));

  // Icons
  const icons = [
    { file: 'icon-192.png', size: 192, maskable: false },
    { file: 'icon-512.png', size: 512, maskable: false },
    { file: 'icon-maskable-512.png', size: 512, maskable: true },
    { file: 'apple-touch-icon.png', size: 180, maskable: true },
  ];
  const missing: typeof icons = [];
  for (const i of icons) {
    if (await exists(rel(i.file))) kept.push(rel(i.file));
    else missing.push(i);
  }
  if (missing.length) {
    const svgPath = rel('icon.svg');
    const rendered = (await exists(svgPath)) ? await rasterize(await readFile(join(dir, svgPath), 'utf8'), missing.map((i) => ({ ...i, bg }))) : null;
    for (const [n, i] of missing.entries()) {
      await writeFile(join(dir, rel(i.file)), rendered?.[n] ?? placeholderIcon(i.size, id, i.maskable));
      written.push(rel(i.file));
    }
  }

  // Web manifest
  const manifestPath = rel(WEB_MANIFEST);
  if (await exists(manifestPath)) kept.push(manifestPath);
  else {
    const orientation = kadrumJson.presentation?.orientation;
    const web = {
      id: './',
      name,
      short_name: name.length > 12 ? name.split(/\s+/)[0]!.slice(0, 12) : name,
      start_url: './',
      scope: './',
      display: 'fullscreen',
      display_override: ['fullscreen', 'standalone'],
      ...(orientation && orientation !== 'any' ? { orientation } : {}),
      background_color: '#000000',
      theme_color: bg,
      icons: [
        { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    };
    await writeFile(join(dir, manifestPath), JSON.stringify(web, null, 2) + '\n');
    written.push(manifestPath);
  }

  // Entry HTML head tags + registration
  if (await exists(entry)) {
    let html = await readFile(join(dir, entry), 'utf8');
    const before = html;
    const head: string[] = [];
    if (!/<meta[^>]+name=["']?viewport/i.test(html)) head.push('<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">');
    if (!/<link[^>]+rel=["']?manifest/i.test(html)) head.push(`<link rel="manifest" href="${WEB_MANIFEST}">`);
    if (!/<meta[^>]+name=["']?theme-color/i.test(html)) head.push(`<meta name="theme-color" content="${bg}">`);
    if (!/<link[^>]+rel=["']?apple-touch-icon/i.test(html)) head.push('<link rel="apple-touch-icon" href="apple-touch-icon.png">');
    if (!/serviceWorker\s*\.\s*register\s*\(/.test(html)) head.push(REGISTER);
    if (head.length) {
      const tags = head.join('\n');
      html = intoHead(html, tags);
      await writeFile(join(dir, entry), html);
      if (html !== before) written.push(entry);
    }
  }

  // Service worker: always last, it lists every other file.
  const swPath = rel(SW_FILE);
  if (await exists(swPath)) {
    const current = await readFile(join(dir, swPath), 'utf8');
    if (!current.startsWith(SW_MARK)) throw new Error(`${swPath} exists and was not generated by kadrum; remove it or merge by hand.`);
  }
  const root = join(dir, entryDir);
  const cached = await precacheFiles(dir, entryDir, await listFiles(root));
  await writeFile(join(dir, swPath), serviceWorker(cached, await precacheDigest(root, cached)));
  written.push(swPath);
  return { written, kept, precached: { files: cached.length, bytes: cached.reduce((n, f) => n + f.size, 0) } };
}

// ---------- Static checks (profile "pwa") ----------

interface WebManifest {
  name?: string;
  short_name?: string;
  start_url?: string;
  scope?: string;
  display?: string;
  display_override?: string[];
  icons?: { src?: string; sizes?: string; type?: string; purpose?: string }[];
  theme_color?: string;
  background_color?: string;
}

export async function checkPwa(dir: string, files: ExportFile[], entry: string): Promise<Diagnostic[]> {
  const sources = new Map<string, string>();
  for (const f of files) if (/\.(html?|[cm]?js)$/i.test(f.path)) sources.set(f.path, await readFile(join(dir, f.path), 'utf8'));
  const out: Diagnostic[] = [];
  const add = (d: Omit<Diagnostic, 'profile'>) => out.push({ ...d, profile: 'pwa' });
  const has = new Set(files.map((f) => f.path));
  const entryDir = posix.dirname(entry);
  const html = sources.get(entry);
  if (html === undefined) return out;
  const fix = 'Run `kadrum pwa <export-dir>` after each build.';

  if (!/<meta[^>]+name=["']?viewport/i.test(html)) {
    add({ code: 'pwa.viewport', severity: 'error', file: entry, message: 'No viewport meta tag: phones render the page zoomed out.', fix });
  }
  if (!/<link[^>]+rel=["']?apple-touch-icon/i.test(html)) {
    add({ code: 'pwa.apple-touch-icon', severity: 'warning', file: entry, message: 'No apple-touch-icon: iOS home-screen installs get a screenshot as icon.', fix });
  }

  const link = html.match(/<link\b[^>]*\brel=["']?manifest\b[^>]*>/i)?.[0];
  const href = link?.match(/\bhref=(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
  const manifestRef = href ? (href[1] ?? href[2] ?? href[3])! : null;
  let web: WebManifest | null = null;
  let manifestPath = '';
  if (!manifestRef) {
    add({ code: 'pwa.manifest', severity: 'error', file: entry, message: 'No <link rel="manifest">: the game cannot be installed.', fix });
  } else if (/^([a-z]+:|\/)/i.test(manifestRef)) {
    add({ code: 'pwa.manifest', severity: 'error', file: entry, evidence: manifestRef, message: 'Manifest link is absolute; it breaks under a sub-path.', fix: 'Use a relative href, e.g. manifest.webmanifest.' });
  } else {
    manifestPath = posix.normalize(posix.join(entryDir, manifestRef.split(/[?#]/)[0]!));
    if (!has.has(manifestPath)) {
      add({ code: 'pwa.manifest', severity: 'error', file: entry, evidence: manifestRef, message: `Linked manifest ${manifestPath} is not in the export.`, fix });
    } else {
      try {
        web = JSON.parse(await readFile(join(dir, manifestPath), 'utf8')) as WebManifest;
      } catch (e) {
        add({ code: 'pwa.manifest', severity: 'error', file: manifestPath, message: `Web manifest is not valid JSON: ${(e as Error).message}` });
      }
    }
  }

  if (web) {
    const at = { file: manifestPath };
    const base = posix.dirname(manifestPath);
    if (!web.name && !web.short_name) add({ code: 'pwa.name', severity: 'error', ...at, message: 'Web manifest has no name or short_name.' });
    const displays = [web.display, ...(web.display_override ?? [])];
    if (!displays.some((d) => d === 'fullscreen' || d === 'standalone' || d === 'minimal-ui')) {
      add({ code: 'pwa.display', severity: 'error', ...at, message: `display "${web.display ?? 'browser'}" does not open as an app.`, fix: 'Set "display": "fullscreen" (games) or "standalone".' });
    }
    for (const k of ['start_url', 'scope'] as const) {
      if (web[k] && /^([a-z]+:|\/)/i.test(web[k]!)) {
        add({ code: 'pwa.root-absolute', severity: 'error', ...at, evidence: web[k], message: `${k} is absolute; the installed app breaks when the game is served from a sub-path.`, fix: `Use "./".` });
      }
    }
    const icons = (web.icons ?? []).map((i) => {
      const path = i.src ? posix.normalize(posix.join(base, i.src.split(/[?#]/)[0]!)) : '';
      const sizes = (i.sizes ?? '').split(/\s+/).map((s) => Number(s.split('x')[0]) || (s === 'any' ? Infinity : 0));
      const raster = /png|webp/i.test(i.type ?? '') || /\.(png|webp)$/i.test(path);
      return { path, sizes, raster, purpose: i.purpose ?? 'any', present: has.has(path) };
    });
    for (const i of icons) if (i.path && !i.present) add({ code: 'pwa.icon-missing', severity: 'error', ...at, evidence: i.path, message: `Icon ${i.path} is listed but not in the export.`, fix });
    const ok = (min: number) => icons.some((i) => i.present && i.raster && i.purpose.includes('any') && i.sizes.some((s) => s >= min && s !== Infinity));
    if (!ok(192) || !ok(512)) {
      add({ code: 'pwa.icons', severity: 'error', ...at, message: 'Installing needs PNG/WebP icons of at least 192 and 512 px (purpose "any").', fix });
    }
    if (!icons.some((i) => i.present && i.purpose.includes('maskable'))) {
      add({ code: 'pwa.maskable', severity: 'warning', ...at, message: 'No maskable icon: Android shows the icon shrunk inside a white circle.', fix });
    }
    if (!web.theme_color || !web.background_color) {
      add({ code: 'pwa.colors', severity: 'info', ...at, message: 'theme_color or background_color missing: the splash screen and title bar fall back to white.' });
    }
  }

  // Service worker registration and freshness.
  const registers = [...sources.values()].some((t) => /serviceWorker\s*\.\s*register\s*\(/.test(t));
  if (!registers) {
    add({ code: 'pwa.service-worker', severity: 'error', message: 'No service worker registration: the game does not start offline.', fix });
  }
  const swPath = posix.normalize(posix.join(entryDir, SW_FILE));
  const sw = sources.get(swPath);
  if (sw?.startsWith(SW_MARK)) {
    const version = sw.slice(SW_MARK.length).trim().split(':')[0];
    const root = join(dir, entryDir);
    if (version !== (await precacheDigest(root, await precacheFiles(dir, entryDir, await listFiles(root))))) {
      add({ code: 'pwa.sw-stale', severity: 'error', file: swPath, message: 'sw.js lists an older build: players would keep the old files, and new ones are missing offline.', fix });
    }
  }
  return out;
}
