// kadrum pwa 5593fac577df0f78: generated, do not edit. Regenerate after every build: `kadrum pwa <export-dir>`.
const RELEASE = {"version":"5593fac577df0f78","files":[["FIXES.md","sha256-njdKv0U8Ru4svofPc5757BsxGWawSXakoLwmdpDvL2A="],["apple-touch-icon.png","sha256-gAXjpAOcRsWq1gJapuQb0ngsrCcwYd9liURb7BQFiw8="],["game.js","sha256-IeYXs/V9HbbdTSR5mMqbleEr1O+hgk50jTLOLeIWilY="],["icon-192.png","sha256-B0eeYacoBqD7hICrGvm4/sF51Znq+BzLb3mV+8D5KgM="],["icon-512.png","sha256-DM40OqRI8m+8Tx49C5HBTlS9eXmUUR0dlgh3jSjYo2o="],["icon-maskable-512.png","sha256-zmzqxY8/YLAQ2t+vg5X5Z0x0pT6mwAU8hqnoA807tIU="],["icon.svg","sha256-aES+yHQBoReu1D5HyrEfRMY8p3127J+BWK8uOeJLmpg="],["index.html","sha256-mj3UQKx0gHBXgpTXVLQXsI430w8d3BrPJrMPQLVyMUo="],["kadrum.json","sha256-ZfItRJlSQTls1bRQ3DB02R//69sjiGh+svEVZYl2t5g="],["kadrum.min.js","sha256-7KicMR9gbtU6PwXTcH4M5E5+wzKlEnz9e4CZYI9V/zM="],["manifest.webmanifest","sha256-ZrEbjcWi8oSEMfRiwxSV5+zK0wFn+0U/jw7l3a2KK/Q="],["rink.css","sha256-B5eXtIg/jTDqCcau4nFjdS0rWbSlFWcwQgLgBViCTcc="],["rink.js","sha256-2zIuFPNJpVIGVRDqqSLGrppbTrMqBRWmyXfq+OVFdmU="]]};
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
