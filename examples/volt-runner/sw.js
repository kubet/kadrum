// kadrum pwa 64ecb5d5d1c66e9c: generated, do not edit. Regenerate after every build: `kadrum pwa <export-dir>`.
const RELEASE = {"version":"64ecb5d5d1c66e9c","files":[["FIXES.md","sha256-IgBXB/0+9KK/2EGQOQDIaVm+l92pzybLrhKMrZMEm90="],["apple-touch-icon.png","sha256-278XunUUPnNYtH+4TrhE96ne0kip/RCW7EMQeqSuVaw="],["game.js","sha256-8I5h8PBsFb9B4P5mqN+I6zYWwmnhCHFXEkZoJENy5hc="],["icon-192.png","sha256-ok505sMjv7K26G6D0OYw6eahwHwudx5sY1kyrO5eUVI="],["icon-512.png","sha256-1pPWBMKLoVWlt0VPbfj6tz1UdzaxcOyhPOPvD/4sIBI="],["icon-maskable-512.png","sha256-8+9y7hENC3NP4tX2RCCQymuNyIouEq/ZAetFAth8UMA="],["icon.svg","sha256-y4nO3itLqz0fcRBnbDgOXmmnN2TSb5LXkEp0qhMpvMo="],["index.html","sha256-0WxZRcGva3QRboP9vpy/VuHnpGObH5oO/NOYswhTbFM="],["kadrum.json","sha256-pp2l52O10AM9bzL1WUUocUdkuxIoZnJSAw6ZIrZk7lA="],["kadrum.min.js","sha256-pmAkOeNn/DT64ntapB5gIUl5oJ5hqfsOOkdKTdM0W1k="],["manifest.webmanifest","sha256-VS2kIjUnt4aSprFb2Ws2BvrkfyEp1H2C0DJpK6/80+c="],["style.css","sha256-wPPQ5Op7uJ3H3HYW7hW0LXY5IONOs2OeqDEQGsSju9Q="]]};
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
  if (!source.startsWith('// kadrum pwa ') || source.startsWith('// kadrum pwa ' + previous?.version + ':')) return previous;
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
