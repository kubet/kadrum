import { hash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

import { favicon, rock } from './brand.js';

export const themeColor = rock;

const icons = [192, 512].map((size) => ({ src: `/icon-${size}.png`, sizes: `${size}x${size}`, type: 'image/png', purpose: 'any maskable' }));
const stone = ['wall', 'wall-phone', 'traces', 'herd', 'opening', 'threshold', 'grain', 'seal', 'signs', 'finds'].map((name) => `/assets/${name}.webp`);
const scenes = ['camp', 'night'].map((name) => `/assets/${name}.webp`);
const previous = ['basalt', 'sill', 'window'].map((name) => `/assets/${name}.webp`);
const font = '/assets/spectral.woff2';
const shell = ['/', '/assets/style.css', '/assets/client.js', font, ...stone, '/manifest.webmanifest', '/icon.svg'];
// Don't download the large install icons or the player just to browse.
const onDemand = ['/assets/game.js', '/games', ...scenes, ...icons.map(({ src }) => src)];
const worker = String.raw`const CACHE = 'kadrum-directory-shell-v10';
const SHELL = ${JSON.stringify(shell)};
const ON_DEMAND = ${JSON.stringify(onDemand)};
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
  if (!SHELL.includes(url.pathname) && !ON_DEMAND.includes(url.pathname) &&
      !(request.mode === 'navigate' && /^\/(c\/|category\/|library$|categories$|make$)/.test(url.pathname))) return;
  event.respondWith((async () => {
    let response;
    try {
      response = await fetch(request);
    } catch {
      // A failed navigation request is not proof of disconnection. On a cold
      // visit there is no cached page, so try a fresh same-origin document GET.
      if (request.mode === 'navigate' && navigator.onLine && !request.signal.aborted) {
        response = await fetch(url.href, { mode: 'same-origin', cache: 'reload' }).catch(() => undefined);
      }
    }
    if (!response || response.status >= 500) {
      const cached = await caches.match(url.pathname, { cacheName: CACHE }).catch(() => undefined);
      if (cached || response) return cached || response;
      return navigator.onLine ? Response.error() : new Response('This page is not available offline.', { status: 503 });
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
    [font, asset('font/woff2', await readFile(new URL('./brand/spectral.woff2', import.meta.url)))],
    ['/assets/style.css', asset('text/css; charset=utf-8', css)],
    ['/manifest.webmanifest', asset('application/manifest+json', JSON.stringify({
      name: 'Kadrum', short_name: 'Kadrum', id: '/', start_url: '/',
      description: 'Play indie games instantly on desktop, mobile, and TV.',
      display: 'standalone', display_override: ['fullscreen', 'standalone'],
      orientation: 'any', categories: ['games', 'entertainment'],
      theme_color: themeColor, background_color: themeColor, icons,
    }))],
    ['/icon.svg', asset('image/svg+xml', favicon)],
    ['/sw.js', asset('text/javascript; charset=utf-8', worker)],
  ]);
  for (const src of icons.map((i) => i.src)) {
    assets.set(src, asset('image/png', await readFile(new URL(`./brand${src}`, import.meta.url))));
  }
  assets.set('/preview.jpg', asset('image/jpeg', await readFile(new URL('./brand/preview.jpg', import.meta.url))));
  await Promise.all([...stone, ...scenes, ...previous].map(async (src) => {
    const body = await readFile(new URL(`./brand/${src.slice('/assets/'.length)}`, import.meta.url));
    assets.set(src, asset('image/webp', body));
  }));
  await Promise.all(['client', 'game'].map(async (name) => {
    const body = await readFile(new URL(`./${name}.bundle.js`, import.meta.url)).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error;
    });
    if (body) assets.set(`/assets/${name}.js`, asset('application/javascript; charset=utf-8', body));
  }));
  return assets;
}
