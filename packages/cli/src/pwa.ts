import { createHash, hash } from 'node:crypto';
import { lstat, readFile, writeFile } from 'node:fs/promises';
import { join, posix } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { loadBrowser } from './browser.js';
import type { Diagnostic } from './check.js';
import { compareFiles, ExportReader, listFiles, type ExportFile } from './files.js';
import { GROUP_WORKER, OFFLINE_TAG } from './grouped.js';
import { MANIFEST_FILE, validateManifest } from './manifest.js';
import { budgetFailures, inventory, type OfflineGroups, type Weight } from './offline.js';
import { readManifest } from './read-manifest.js';
import { blankHtmlComments, blankJsComments, classify, INLINE_SCRIPT } from './refs.js';

// PWA support: a game export that installs as an app and plays offline, from any sub-path.

export const WEB_MANIFEST = 'manifest.webmanifest';
export const SW_FILE = 'sw.js';
const SW_MARK = '// kadrum pwa';

// ---------- PNG icons (no dependencies) ----------

const chunk = (type: string, data: Buffer) => {
  const out = Buffer.allocUnsafe(12 + data.length);
  out.writeUInt32BE(data.length);
  out.write(type, 4, 'ascii');
  out.set(data, 8);
  out.writeUInt32BE(crc32(out.subarray(4, -4)), out.length - 4);
  return out;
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

/** Same play mark as the native PNG renderer, editable as the starter game's favicon. */
export function placeholderSvg(bg: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <rect width="100" height="100" rx="22" fill="${bg}"/>
  <path d="M29 25L79 50L29 75Z" fill="white"/>
</svg>\n`;
}

/**
 * Placeholder icon: a play mark on the game's colour. `maskable` fills the whole square and keeps the mark inside
 * the 40% safe zone; otherwise corners are rounded and transparent.
 */
export function placeholderIcon(size: number, id: string, maskable: boolean): Buffer {
  const { rgb } = palette(id);
  const px = Buffer.alloc(size * size * 4, Buffer.from([...rgb, 255]));
  // Only the corners need alpha. Mirror one quadrant; a one-pixel distance ramp smooths the edge.
  if (!maskable) {
    const r = size * 0.22;
    for (let y = 0; y < r; y++) {
      for (let x = 0; x < r; x++) {
        const distance = Math.sqrt((r - x - 0.5) ** 2 + (r - y - 0.5) ** 2);
        const alpha = Math.round(255 * Math.max(0, Math.min(1, r + 0.5 - distance)));
        const top = y * size;
        const bottom = (size - y - 1) * size;
        px[(top + x) * 4 + 3] = px[(top + size - 1 - x) * 4 + 3] = alpha;
        px[(bottom + x) * 4 + 3] = px[(bottom + size - 1 - x) * 4 + 3] = alpha;
      }
    }
  }
  // The SVG occupies the inner 80% on maskable icons. Each scanline ends at a slope of ±1/2.
  const width = size * (maskable ? 0.4 : 0.5);
  const left = size / 2 - width * 0.42;
  for (let y = 0; y < size; y++) {
    const right = left + width - 2 * Math.abs(y + 0.5 - size / 2);
    for (let x = Math.floor(left); x < right + 1; x++) {
      const t = Math.max(0, Math.min(1, x + 1 - left, 0.5 + (right - x - 0.5) / Math.sqrt(5)));
      const o = (y * size + x) * 4;
      px[o] = Math.round(rgb[0] + (255 - rgb[0]) * t);
      px[o + 1] = Math.round(rgb[1] + (255 - rgb[1]) * t);
      px[o + 2] = Math.round(rgb[2] + (255 - rgb[2]) * t);
    }
  }
  return encodePng(size, size, px);
}

/** Missing icons may fall back to the play mark. An explicit refresh must render the requested artwork. */
async function rasterize(svg: string, jobs: { size: number; maskable: boolean; bg: string }[], required: boolean): Promise<Buffer[] | null> {
  const browser = await (required ? loadBrowser() : loadBrowser().catch(() => null));
  if (!browser) return null;
  try {
    const page = await browser.newPage();
    // Decode the source once. Render each native size without resizing and capturing a page.
    const images = await page.evaluate<string[]>(`(async () => {
      const image = new Image();
      image.src = 'data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}';
      await image.decode().catch(() => { throw new Error('Cannot decode icon.svg. Check that it is a valid SVG image.'); });
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      return ${JSON.stringify(jobs)}.map(({ size, maskable, bg }) => {
        canvas.width = canvas.height = size;
        if (maskable) {
          ctx.fillStyle = bg;
          ctx.fillRect(0, 0, size, size);
        }
        const inner = maskable ? Math.round(size * 0.8) : size;
        const inset = (size - inner) / 2;
        ctx.drawImage(image, inset, inset, inner, inner);
        return canvas.toDataURL().split(',')[1];
      });
    })()`);
    return images.map((data) => Buffer.from(data, 'base64'));
  } finally {
    await browser.close();
  }
}

/**
 * Puts `tags` in the document head: before `</head>`, else after `<head>`, `<meta charset>`, `<html>` or the doctype
 * (HTML may leave the head implicit). Never before the doctype: that would switch the page to quirks mode.
 */
export function intoHead(html: string, tags: string): string {
  const markup = blankHtmlComments(html);
  const close = /<\/head\s*>/i.exec(markup);
  if (close) return `${html.slice(0, close.index)}${tags}\n${html.slice(close.index)}`;
  for (const re of [/<head(?:\s[^>]*)?>/i, /<meta\s[^>]*charset[^>]*>/i, /<html(?:\s[^>]*)?>/i, /<!doctype[^>]*>/i]) {
    const m = re.exec(markup);
    if (m) {
      const at = m.index + m[0].length;
      return `${html.slice(0, at)}\n${tags}${html.slice(at)}`;
    }
  }
  return `${tags}\n${html}`;
}

// ---------- Service worker ----------

// Worker paths are relative to the entry folder; store screenshots use export-relative paths.
export function precache(entryDir: string, screenshots: unknown) {
  const prefix = entryDir === '.' ? '' : `${entryDir}/`;
  const shots = new Set<string>();
  if (Array.isArray(screenshots)) {
    for (const path of screenshots) if (typeof path === 'string') shots.add(posix.normalize(path));
  }
  const worker = prefix + SW_FILE;
  return { prefix, worker, includes: (path: string) => path.startsWith(prefix) && path !== worker && !shots.has(path) };
}

const cacheVersion = (digest: string) => digest.slice('sha256:'.length, 'sha256:'.length + 16);
function installVersion(digest: string, offline?: OfflineGroups) {
  // A nested entry's kadrum.json may be outside the worker scope.
  return offline ? hash('sha256', digest + JSON.stringify(offline)).slice(0, 16) : cacheVersion(digest);
}
// A file name may contain a literal query delimiter, fragment marker or percent escape.
const fileUrl = (path: string) => encodeURI(path).replace(/[?#]/g, encodeURIComponent);

export function serviceWorker(files: ExportFile[], version: string, reader?: ExportReader, prefix = ''): string {
  const list: string[][] = [];
  for (const f of files) if (f.path !== prefix + SW_FILE) list.push([fileUrl(f.path.slice(prefix.length)), reader?.integrity(f.path) ?? '']);
  return `${SW_MARK} ${version}: generated, do not edit. Regenerate after every build: \`kadrum pwa <export-dir>\`.
const RELEASE = ${JSON.stringify({ version, files: list })};
const SCOPE = self.registration.scope;
const PREFIX = 'kadrum:' + SCOPE + ':';

// The scope's single pointer is the commit. Neither a partial upload nor a
// failed download can replace the last complete game, even across restarts.
async function publish(release, previous) {
  const cache = await caches.open(PREFIX + release.version);
  const signal = AbortSignal.timeout(60000);
  await cache.addAll(release.files.map(([path, integrity]) =>
    new Request(new URL('./' + path, SCOPE), { cache: 'no-store', integrity, signal })));

  // Keep running games on their original build, including late level loads.
  const clients = {};
  if (previous) {
    for (const { id } of await self.clients.matchAll({ type: 'all' })) {
      clients[id] = previous.clients[id] || previous.version;
    }
  }
  const state = { version: release.version, clients };
  await (await caches.open(PREFIX)).put(SCOPE, Response.json(state));
  return state;
}

async function readState() {
  const response = await caches.match(SCOPE, { cacheName: PREFIX });
  return response?.json();
}

// Only bootstrap an empty store. An installing worker must not switch the
// active worker's files halfway through a navigation or a running game.
self.addEventListener('install', (e) => {
  e.waitUntil(readState().then((state) => state || publish(RELEASE)));
});

self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

let current;
let checking;
async function refresh() {
  const previous = await current;
  // Read just the generated data, never execute downloaded code. The browser's
  // own worker update check can run too late for this very navigation.
  const response = await fetch(self.location.href, { cache: 'no-store', signal: AbortSignal.timeout(3000) });
  if (!response.ok) return previous;
  const source = await response.text();
  if (!source.startsWith('${SW_MARK} ') || source.startsWith('${SW_MARK} ' + previous?.version + ':')) return previous;
  const line = /^const RELEASE = (.+);$/m.exec(source);
  if (!line) return previous;
  const release = JSON.parse(line[1]);
  if (!release.version || !release.files?.length) return previous;
  current = await publish(release, previous);

  const keep = new Set([current.version, ...Object.values(current.clients)]);
  for (const key of await caches.keys()) {
    // Match the exact scope, even when one game is nested inside another.
    if (key !== PREFIX && key.slice(0, key.lastIndexOf(':') + 1) === PREFIX && !keep.has(key.slice(PREFIX.length))) {
      await caches.delete(key);
    }
  }
  return current;
}

async function serve(e) {
  const r = e.request;
  current ??= readState();
  const navigate = r.mode === 'navigate';
  // Concurrent launches share one check. On failure keep the committed build.
  const state = navigate
    ? await (checking ??= refresh().catch(() => current).finally(() => { checking = undefined; }))
    : await current;
  if (!state) return fetch(r);
  const version = navigate ? state.version : state.clients[e.clientId] || state.version;
  const url = new URL(r.url);
  const key = url.pathname.endsWith('/') ? new URL('index.html', url) : url;
  const hit = await caches.match(key.href, { cacheName: PREFIX + version, ignoreSearch: true, ignoreVary: true });
  return hit || fetch(r, { cache: 'no-store' });
}

self.addEventListener('fetch', (e) => {
  if (e.request.method === 'GET' && e.request.url.startsWith(SCOPE)) e.respondWith(serve(e));
});
`;
}

// ---------- kadrum pwa ----------

export interface PwaResult {
  written: string[];
  kept: string[];
  precached: { files: number; bytes: number };
  size: Weight;
  errors: { code: string; message: string }[];
}

const REGISTER = `<script>if('serviceWorker'in navigator)addEventListener('load',()=>navigator.serviceWorker.register('${SW_FILE}'))</script>`;
const REGISTRATION = /serviceWorker\s*\.\s*register\s*\(/;
const VIEWPORT = /<meta\b[^>]*\sname\s*=\s*["']?viewport(?=["'\s/>])/i;
const THEME = /<meta\b[^>]*\sname\s*=\s*["']?theme-color(?=["'\s/>])/i;
const APPLE_ICON = /<link\b[^>]*\srel\s*=\s*["']?apple-touch-icon(?=["'\s/>])/i;
const MANIFEST_LINK = /<link\b[^>]*\srel\s*=\s*["']?manifest(?=["'\s/>])[^>]*>/i;

function registers(text: string, html: boolean): boolean {
  if (!REGISTRATION.test(text)) return false;
  if (!html) return REGISTRATION.test(blankJsComments(text));
  for (const script of text.matchAll(INLINE_SCRIPT)) {
    if (REGISTRATION.test(blankJsComments(script[1]!))) return true;
  }
  return false;
}

async function fileInfo(path: string) {
  try {
    return await lstat(path);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw e;
  }
}

/**
 * Adds missing install files and head tags; refreshes the offline cache for the entry folder except listing screenshots.
 * Set `refreshIcons` to replace the standard PNGs from icon.svg. Otherwise existing icons are kept.
 */
export async function makePwa(dir: string, { refreshIcons = false }: { refreshIcons?: boolean } = {}): Promise<PwaResult> {
  const written: string[] = [];
  const kept: string[] = [];
  const kadrumJson = (await readManifest(dir))?.manifest ?? {};
  const id = kadrumJson.id ?? posix.basename(dir);
  const name = kadrumJson.name ?? id;
  const entry = posix.normalize(kadrumJson.entry ?? 'index.html');
  const entryFile = posix.basename(entry);
  const entryDir = posix.dirname(entry);
  const cache = precache(entryDir, kadrumJson.screenshots);
  const rel = (p: string) => cache.prefix + p;
  const swPath = cache.worker;

  // Validate every directory component and overwrite target before touching the export.
  let root = dir;
  if (entryDir !== '.') {
    for (const part of entryDir.split('/')) {
      root = join(root, part);
      if (!(await fileInfo(root))?.isDirectory()) throw new Error(`Entry "${entry}" is missing or outside the export.`);
    }
  }
  const exists = async (path: string, overwrite = false) => {
    const info = await fileInfo(join(dir, path));
    if (info && (!info.isFile() || (overwrite && info.nlink > 1))) {
      throw new Error(`${path} is not a safe regular file.`);
    }
    return !!info;
  };
  if (!(await exists(entry, true))) throw new Error(`Entry "${entry}" not found in the export.`);
  const worker = await exists(swPath, true) ? await readFile(join(dir, swPath), 'utf8') : null;
  if (worker !== null && !worker.startsWith(SW_MARK)) {
    throw new Error(`${swPath} exists and was not generated by kadrum; remove it or merge by hand.`);
  }
  const manifestPath = rel(WEB_MANIFEST);
  const hasManifest = await exists(manifestPath);
  const original = await readFile(join(dir, entry), 'utf8');
  const html = original.replace(/<script data-kadrum-offline>[\s\S]*?<\/script>/, () => kadrumJson.offline ? OFFLINE_TAG : '');
  const { bg } = palette(id);

  // Icons
  const icons = [
    { file: 'icon-192.png', size: 192, maskable: false },
    { file: 'icon-512.png', size: 512, maskable: false },
    { file: 'icon-maskable-512.png', size: 512, maskable: true },
    { file: 'apple-touch-icon.png', size: 180, maskable: true },
  ];
  const pending = [];
  for (const { file, size, maskable } of icons) {
    const path = rel(file);
    const present = await exists(path, refreshIcons);
    if (present && !refreshIcons) kept.push(path);
    else pending.push({ path, present, size, maskable });
  }
  if (pending.length) {
    const svgPath = rel('icon.svg');
    const svg = await exists(svgPath) ? await readFile(join(dir, svgPath), 'utf8') : null;
    if (refreshIcons && svg === null) throw new Error(`--refresh-icons requires ${svgPath} next to the entry HTML.`);
    // No browser for the built-in artwork. Render custom artwork completely before replacing any PNG.
    const rendered = svg !== null && svg !== placeholderSvg(bg)
      ? await rasterize(svg, pending.map(({ size, maskable }) => ({ size, maskable, bg })), refreshIcons)
      : null;
    for (const [n, { path, present, size, maskable }] of pending.entries()) {
      await writeFile(join(dir, path), rendered?.[n] ?? placeholderIcon(size, id, maskable), { flag: present ? 'w' : 'wx' });
      written.push(path);
    }
  }

  // Web manifest
  if (hasManifest) kept.push(manifestPath);
  else {
    const orientation = kadrumJson.presentation?.orientation;
    const web = {
      id: './',
      name,
      short_name: name.length > 12 ? name.split(/\s+/)[0]!.slice(0, 12) : name,
      start_url: entryFile === 'index.html' ? './' : `./${fileUrl(entryFile)}`,
      scope: './',
      display: 'fullscreen',
      display_override: ['fullscreen', 'standalone'],
      ...(orientation === 'portrait' || orientation === 'landscape' ? { orientation } : {}),
      background_color: '#000000',
      theme_color: bg,
      icons: [
        { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    };
    await writeFile(join(dir, manifestPath), JSON.stringify(web, null, 2) + '\n', { flag: 'wx' });
    written.push(manifestPath);
  }

  // Entry HTML head tags + registration
  const head: string[] = [];
  const markup = blankHtmlComments(html);
  if (!VIEWPORT.test(markup)) head.push('<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">');
  if (!MANIFEST_LINK.test(markup)) head.push(`<link rel="manifest" href="${WEB_MANIFEST}">`);
  if (!THEME.test(markup)) head.push(`<meta name="theme-color" content="${bg}">`);
  if (!APPLE_ICON.test(markup)) head.push('<link rel="apple-touch-icon" href="apple-touch-icon.png">');
  if (!registers(markup, true)) head.push(REGISTER);
  if (kadrumJson.offline && !markup.includes(OFFLINE_TAG)) head.push(OFFLINE_TAG);
  const updated = head.length ? intoHead(html, head.join('\n')) : html;
  if (updated !== original) {
    await writeFile(join(dir, entry), updated);
    written.push(entry);
  }

  // Service worker: always last, it lists every other file.
  const files = await listFiles(dir);
  const { groups, issues, weight, initial } = inventory(files, entry, kadrumJson, cache);
  if (issues.length) throw new Error(issues.join('\n'));
  const reader = new ExportReader(dir);
  const version = installVersion(await reader.digest(files, cache), kadrumJson.offline);
  const cached = files.filter(f => cache.includes(f.path));
  let next: string;
  if (kadrumJson.offline) {
    const plan = { version, files: cached.map(f => [fileUrl(f.path.slice(cache.prefix.length)), reader.integrity(f.path), f.size, groups.get(f.path) || '']) };
    next = `${SW_MARK} ${version}: generated, do not edit. Regenerate after every build: \`kadrum pwa <export-dir>\`.\nconst PLAN = ${JSON.stringify(plan)};\n${GROUP_WORKER}`;
  } else {
    next = serviceWorker(cached, version, reader, cache.prefix);
  }
  if (worker === next) kept.push(swPath);
  else {
    await writeFile(join(dir, swPath), next);
    written.push(swPath);
  }
  const oldBytes = files.find(f => f.path === swPath)?.size ?? 0;
  const workerBytes = Buffer.byteLength(next);
  weight.total += workerBytes - oldBytes;
  weight.initial += workerBytes - oldBytes;
  initial.delete(swPath);
  return { written, kept, precached: { files: initial.size, bytes: weight.initial - workerBytes },
    size: weight, errors: budgetFailures(kadrumJson.offline ?? {}, weight) };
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

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isWebManifest(value: unknown): value is WebManifest {
  if (!object(value)) return false;
  for (const key of ['name', 'short_name', 'start_url', 'scope', 'display', 'theme_color', 'background_color']) {
    if (value[key] !== undefined && typeof value[key] !== 'string') return false;
  }
  const { display_override, icons } = value;
  if (display_override !== undefined && (!Array.isArray(display_override) || !display_override.every((v) => typeof v === 'string'))) return false;
  return icons === undefined || (Array.isArray(icons) && icons.every((icon) =>
    object(icon) && ['src', 'sizes', 'type', 'purpose'].every((key) => icon[key] === undefined || typeof icon[key] === 'string')));
}

/** Keep only what PWA checks need as the source files pass through the reference scanner. */
export class PwaScan {
  html?: string;
  version?: string;
  registers = false;
  offline?: OfflineGroups;
  readonly entryDir: string;
  readonly swPath: string;

  constructor(readonly entry: string, public screenshots?: unknown, offline?: OfflineGroups) {
    if (offline) this.offline = offline;
    this.entryDir = posix.dirname(entry);
    this.swPath = posix.join(this.entryDir, SW_FILE);
  }

  source(path: string, text: string) {
    const html = /\.html?$/i.test(path);
    if (html) text = blankHtmlComments(text);
    if (path === this.entry) this.html = text;
    if (path === this.swPath && text.startsWith(SW_MARK)) {
      const end = text.indexOf(':', SW_MARK.length);
      this.version = end < 0 ? '' : text.slice(SW_MARK.length, end).trim();
    }
    this.registers ||= registers(text, html);
  }
}

export async function checkPwa(dir: string, files: ExportFile[], entry: string): Promise<Diagnostic[]> {
  entry = posix.normalize(entry);
  const reader = new ExportReader(dir);
  const scan = new PwaScan(entry);
  const has = new Set<string>();
  let sorted = true;
  let previous = '';
  for (const { path } of files) {
    sorted &&= previous <= path;
    previous = path;
    has.add(path);
    if (path === entry || path === scan.swPath || (!scan.registers && /\.(html?|[cm]?js)$/i.test(path))) {
      scan.source(path, await reader.text(path));
    }
  }
  if (scan.version !== undefined && has.has(MANIFEST_FILE)) {
    const text = await reader.text(MANIFEST_FILE);
    try {
      const parsed = JSON.parse(text);
      scan.screenshots = parsed?.screenshots;
      const offline = validateManifest(parsed).manifest?.offline;
      if (offline) scan.offline = offline;
    } catch {
      // check() reports malformed kadrum.json; it cannot supply screenshot exclusions.
    }
  }
  if (!sorted && scan.version !== undefined) files = [...files].sort(compareFiles);
  return checkPwaSources(reader, files, has, scan);
}

export async function checkPwaSources(reader: ExportReader, files: ExportFile[], has: Pick<Set<string>, 'has'>, scan: PwaScan): Promise<Diagnostic[]> {
  const out: Diagnostic[] = [];
  const add = (d: Omit<Diagnostic, 'profile'>) => out.push({ ...d, profile: 'pwa' });
  const { entry, entryDir, html, swPath } = scan;
  if (html === undefined) return out;
  const fix = 'Run `kadrum pwa <export-dir>` after each build.';

  if (!VIEWPORT.test(html)) {
    add({ code: 'pwa.viewport', severity: 'error', file: entry, message: 'No viewport meta tag: phones render the page zoomed out.', fix });
  }
  if (!APPLE_ICON.test(html)) {
    add({ code: 'pwa.apple-touch-icon', severity: 'warning', file: entry, message: 'No apple-touch-icon: iOS home-screen installs get a screenshot as icon.', fix });
  }

  const link = MANIFEST_LINK.exec(html)?.[0];
  const href = link?.match(/\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
  const manifestRef = (href?.[1] ?? href?.[2] ?? href?.[3] ?? '').trim();
  const target = classify(manifestRef);
  let web: WebManifest | null = null;
  let manifestPath = '';
  if (!manifestRef) {
    add({ code: 'pwa.manifest', severity: 'error', file: entry, message: 'No <link rel="manifest">: the game cannot be installed.', fix });
  } else if (target.type !== 'relative') {
    add({ code: 'pwa.manifest', severity: 'error', file: entry, evidence: manifestRef, message: 'Manifest link is absolute; it breaks under a sub-path.', fix: 'Use a relative href, e.g. manifest.webmanifest.' });
  } else {
    manifestPath = posix.join(entryDir, target.path);
    if (!has.has(manifestPath)) {
      add({ code: 'pwa.manifest', severity: 'error', file: entry, evidence: manifestRef, message: `Linked manifest ${manifestPath} is not in the export.`, fix });
    } else {
      const text = await reader.text(manifestPath);
      try {
        const parsed: unknown = JSON.parse(text);
        if (isWebManifest(parsed)) web = parsed;
        else add({ code: 'pwa.manifest', severity: 'error', file: manifestPath, message: 'Web manifest must be a JSON object with valid field types.', fix });
      } catch (e) {
        add({ code: 'pwa.manifest', severity: 'error', file: manifestPath, message: `Web manifest is not valid JSON: ${(e as Error).message}` });
      }
    }
  }

  if (web) {
    const at = { file: manifestPath };
    const base = posix.dirname(manifestPath);
    if (!web.name?.trim() && !web.short_name?.trim()) add({ code: 'pwa.name', severity: 'error', ...at, message: 'Web manifest has no name or short_name.' });
    const app = (d?: string) => d === 'fullscreen' || d === 'standalone' || d === 'minimal-ui';
    if (!app(web.display) && !web.display_override?.some(app)) {
      add({ code: 'pwa.display', severity: 'error', ...at, message: `display "${web.display ?? 'browser'}" does not open as an app.`, fix: 'Set "display": "fullscreen" (games) or "standalone".' });
    }
    for (const k of ['start_url', 'scope'] as const) {
      if (web[k] && /^([a-z]+:|\/)/i.test(web[k]!)) {
        add({ code: 'pwa.root-absolute', severity: 'error', ...at, evidence: web[k], message: `${k} is absolute; the installed app breaks when the game is served from a sub-path.`, fix: `Use "./".` });
      }
    }
    let largest = 0;
    let maskable = false;
    for (const icon of web.icons ?? []) {
      if (!icon.src?.trim()) {
        add({ code: 'pwa.icon-missing', severity: 'error', ...at, message: 'An icon has no src.', fix });
        continue;
      }
      const src = classify(icon.src);
      const path = src.type === 'relative' ? posix.join(base, src.path) : icon.src;
      if (src.type !== 'relative' || !has.has(path)) {
        add({ code: 'pwa.icon-missing', severity: 'error', ...at, evidence: path, message: `Icon ${path} is listed but not in the export.`, fix });
        continue;
      }
      const purposes = (icon.purpose ?? 'any').split(/\s+/);
      maskable ||= purposes.includes('maskable');
      if (!purposes.includes('any') || !(/png|webp/i.test(icon.type ?? '') || /\.(png|webp)$/i.test(path))) continue;
      for (const size of (icon.sizes ?? '').split(/\s+/)) {
        const match = /^(\d+)x\1$/i.exec(size);
        if (match && Number.isSafeInteger(Number(match[1]))) largest = Math.max(largest, Number(match[1]));
      }
    }
    if (largest < 512) {
      add({ code: 'pwa.icons', severity: 'error', ...at, message: 'Installing needs PNG/WebP icons of at least 192 and 512 px (purpose "any").', fix });
    }
    if (!maskable) {
      add({ code: 'pwa.maskable', severity: 'warning', ...at, message: 'No maskable icon: Android shows the icon shrunk inside a white circle.', fix });
    }
    if (!web.theme_color || !web.background_color) {
      add({ code: 'pwa.colors', severity: 'info', ...at, message: 'theme_color or background_color missing: the splash screen and title bar fall back to white.' });
    }
  }

  // Service worker registration and freshness.
  if (!scan.registers) {
    add({ code: 'pwa.service-worker', severity: 'error', message: 'No service worker registration: the game does not start offline.', fix });
  }
  if (scan.offline && (scan.version === undefined || !html.includes(OFFLINE_TAG))) {
    add({ code: 'pwa.groups', severity: 'error', file: entry, message: 'Grouped offline play needs the generated controller and worker.', fix });
  }
  if (scan.version !== undefined) {
    const cache = precache(entryDir, scan.screenshots);
    if (scan.version !== installVersion(await reader.digest(files, cache), scan.offline)) {
      add({ code: 'pwa.sw-stale', severity: 'error', file: swPath, message: 'sw.js lists an older build: players would keep the old files, and new ones are missing offline.', fix });
    }
  }
  return out;
}
