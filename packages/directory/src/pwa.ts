import { encodePng } from '@kadrum/cli';
import { hash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

export const themeColor = '#0d0b13';

// A pixel K, with all foreground pixels inside the maskable icon's safe circle.
const ink = Buffer.from([87, 50, 201, 255]);
const glyph = ['10001', '10010', '11100', '10010', '10001'];

function svgIcon() {
  const pixels = glyph.flatMap((row, y) => Array.from(row, (bit, x) => bit === '1' ? `M${x + 5} ${y + 5}h1v1h-1z` : '')).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 15 15"><path fill="#5732c9" d="M0 0h15v15H0z"/><path fill="white" d="${pixels}" shape-rendering="crispEdges"/></svg>`;
}

function pngIcon(size: number) {
  const pixels = Buffer.alloc(size * size * 4, ink);
  for (let y = 0; y < size; y++) {
    const row = glyph[Math.floor(y * 15 / size) - 5];
    if (!row) continue;
    for (let x = 0; x < size; x++) {
      if (row[Math.floor(x * 15 / size) - 5] === '1') pixels.writeUInt32BE(0xffffffff, 4 * (y * size + x));
    }
  }
  return encodePng(size, size, pixels);
}

const icons = [192, 512].map((size) => ({ src: `/icon-${size}.png`, sizes: `${size}x${size}`, type: 'image/png', purpose: 'any maskable' }));
// The game module is cached on first use, not when installing from a listing.
const shell = ['/', '/assets/style.css', '/assets/client.js', '/manifest.webmanifest', '/icon.svg', ...icons.map(({ src }) => src)];
const worker = String.raw`const CACHE = 'kadrum-directory-shell-v2';
const SHELL = ${JSON.stringify(shell)};
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith('kadrum-directory-shell-') && key !== CACHE)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (!SHELL.includes(url.pathname) && url.pathname !== '/assets/game.js' &&
      !(request.mode === 'navigate' && /^\/(c|category)\/|^\/games$/.test(url.pathname))) return;
  event.respondWith((async () => {
    const response = await fetch(request).catch(() => undefined);
    if (!response || response.status >= 500) {
      const cached = await caches.match(url.pathname, { cacheName: CACHE }).catch(() => undefined);
      return cached || response || new Response('This page is not available offline.', { status: 503 });
    }
    if (response.ok && response.type === 'basic' && !response.redirected) {
      // Even a blocked or full cache must not hide a successful network response.
      await caches.open(CACHE).then(cache => cache.put(url.pathname, response.clone())).catch(() => {});
    }
    return response;
  })());
});`;

export interface Asset {
  type: string;
  body: string | Buffer;
  etag: string;
}

export function asset(type: string, body: string | Buffer): Asset {
  return { type, body, etag: `W/"${hash('sha256', body, 'base64url')}"` };
}

export async function pwaAssets(css: string) {
  const assets = new Map([
    ['/assets/style.css', asset('text/css; charset=utf-8', css)],
    ['/manifest.webmanifest', asset('application/manifest+json', JSON.stringify({
      name: 'Kadrum', short_name: 'Kadrum', id: '/', start_url: '/', display: 'standalone',
      theme_color: themeColor, background_color: themeColor, icons,
    }))],
    ['/icon.svg', asset('image/svg+xml', svgIcon())],
    ['/icon-192.png', asset('image/png', pngIcon(192))],
    ['/icon-512.png', asset('image/png', pngIcon(512))],
    ['/sw.js', asset('text/javascript; charset=utf-8', worker)],
  ]);
  await Promise.all(['client', 'game'].map(async (name) => {
    const body = await readFile(new URL(`./${name}.bundle.js`, import.meta.url)).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error;
    });
    if (body) assets.set(`/assets/${name}.js`, asset('application/javascript; charset=utf-8', body));
  }));
  return assets;
}
