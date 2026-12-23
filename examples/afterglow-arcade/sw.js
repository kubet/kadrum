// kadrum pwa 617b6010e9c1cded: generated, do not edit. Regenerate after every build: `kadrum pwa <export-dir>`.
const RELEASE = {"version":"617b6010e9c1cded","files":[["FIXES.md","sha256-WmAUf15wQXG/6TfIfuFYd6RqlH991wxI/1dpJXOahrU="],["apple-touch-icon.png","sha256-w6bpd4ph67xVXr23+4GHKSsBX0jND6iugTRD8ZMpEVw="],["game.js","sha256-ehjraE7kA9815IQynVb81cZ0lZMogY5Q3edH9UEbuBM="],["icon-192.png","sha256-3/F/sBKL2KvR6PBA+2AfyNbwnLC95kQGz1hURu2NuKM="],["icon-512.png","sha256-NRxQgmabGv2QQbpg0rueQq4R3rTsnYunuPRcSPxWbAk="],["icon-maskable-512.png","sha256-p8DmxRgztK/XJwyAtU02qHYoojzK5VAH8qswlIgy34s="],["icon.svg","sha256-RnRwEUH358cCNbnSbu9sNNwYF+pzrr35rLgjnW/GOx0="],["index.html","sha256-MicaBYax8O5QjkX0lpEC1KEnrsw2fvpNE0QcKcOsam0="],["kadrum.json","sha256-TpZH3A9fGX/lPs5I4yWvZ22o8x1A1IGEFL0lEcyGAvk="],["kadrum.min.js","sha256-IPVVWzenkXhekrvEUW2DUGC9IbUY2N2mg0DzQ51WIAc="],["manifest.webmanifest","sha256-d1rdmS1Anq+pLuvS3nzAWyzw8VYeOcAEPtP0p6mdtLU="],["style.css","sha256-kNohbcdgmAYwizo4nM3/WYmAWXINUwG/x3Qf1+sAu2M="]]};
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
