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
const worker = String.raw`const CACHE = 'kadrum-directory-shell-v14';
const MEDIA = 'kadrum-directory-media-v1';
const SHELL = ${JSON.stringify(shell)};
const ON_DEMAND = ${JSON.stringify(onDemand)};
const STATIC = new Set([...SHELL, ...ON_DEMAND].filter(p => p.startsWith('/assets/') || p.startsWith('/icon') || p === '/manifest.webmanifest'));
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
  if (request.method !== 'GET') return;

  // Immutable content-addressed game artwork/screenshots (play.kadrum.dev/sha256-*) -> Cache-First forever!
  if (url.origin !== self.location.origin) {
    if (request.destination === 'image' && /^\/sha256-[0-9a-f]{64}\//.test(url.pathname)) {
      event.respondWith((async () => {
        const cache = await caches.open(MEDIA).catch(() => null);
        const hit = await cache?.match(request).catch(() => undefined);
        if (hit) return hit;
        const fresh = await fetch(request);
        if (fresh.ok && cache) cache.put(request, fresh.clone()).catch(() => {});
        return fresh;
      })());
    }
    return;
  }

  // Static shell assets (CSS, JS, font, cavern art) -> Cache-First for instant APK boot; updated automatically via CACHE version bump.
  if (STATIC.has(url.pathname)) {
    event.respondWith((async () => {
      const hit = await caches.match(url.pathname, { cacheName: CACHE }).catch(() => undefined);
      if (hit) return hit;
      const fresh = await fetch(request);
      if (fresh.ok && fresh.type === 'basic') {
        caches.open(CACHE).then(c => c.put(url.pathname, fresh.clone())).catch(() => {});
      }
      return fresh;
    })());
    return;
  }

  // Game detail pages (/c/*) -> Network-First (with fast offline/slow fallback) so Play ALWAYS launches the latest published game build.
  if (request.mode === 'navigate' && url.pathname.startsWith('/c/')) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE).catch(() => null);
      try {
        const res = await fetch(request);
        if (res.ok && res.type === 'basic' && !res.redirected && cache) {
          cache.put(url.pathname, res.clone()).catch(() => {});
        }
        return res;
      } catch {
        const cached = await cache?.match(url.pathname).catch(() => undefined);
        if (cached) return cached;
        return navigator.onLine ? Response.error() : new Response('This page is not available offline.', { status: 503 });
      }
    })());
    return;
  }

  const isDoc = url.pathname === '/' || url.pathname === '/games' ||
    (request.mode === 'navigate' && /^\/(category\/|library$|categories$|make$|apk$)/.test(url.pathname));
  if (!isDoc) return;

  // Store listings -> Stale-While-Revalidate: serve cached HTML immediately, fetch fresh version in background.
  event.respondWith((async () => {
    const cache = await caches.open(CACHE).catch(() => null);
    const cached = await cache?.match(url.pathname).catch(() => undefined);
    const refresh = (async () => {
      try {
        const res = await fetch(request);
        if (res.ok && res.type === 'basic' && !res.redirected && cache) {
          await cache.put(url.pathname, res.clone()).catch(() => {});
        }
        return res;
      } catch {
        return undefined;
      }
    })();
    if (cached) {
      event.waitUntil(refresh);
      return cached;
    }
    const fresh = await refresh;
    if (fresh) return fresh;
    return navigator.onLine ? Response.error() : new Response('This page is not available offline.', { status: 503 });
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
