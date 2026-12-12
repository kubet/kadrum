// kadrum pwa b051ea8471f9184e: generated, do not edit. Regenerate after every build: `kadrum pwa <export-dir>`.
// Precaches the whole export, serves it cache-first, and drops caches of older builds of this game (same scope only:
// several games can share an origin).
const SCOPE = self.registration.scope;
const PREFIX = 'kadrum:' + SCOPE + ':';
const CACHE = PREFIX + 'b051ea8471f9184e';
const FILES = ["README.md","apple-touch-icon.png","audio.js","game.js","gl.js","icon-192.png","icon-512.png","icon-maskable-512.png","icon.svg","index.html","kadrum.json","kadrum.min.js","manifest.webmanifest","world.js"];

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
