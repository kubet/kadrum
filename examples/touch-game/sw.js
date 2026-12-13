// kadrum pwa 6c3a4fe935969a88: generated, do not edit. Regenerate after every build: `kadrum pwa <export-dir>`.
const RELEASE = {"version":"6c3a4fe935969a88","files":[["apple-touch-icon.png","sha256-jUnS6j7hUrg7t5auktjGWLSl4gXJdatLMj1YNRB4AkQ="],["game.js","sha256-VuT+Sc6AWxacINMdAAPyX3mtOB6Hxc8HPgoxquqMWek="],["icon-192.png","sha256-MXGopmOFr93i1QHvPrm7fseeb8lE/PFMsj3T+X01n+s="],["icon-512.png","sha256-5UtWTcZVIYfmBOmY0/5Nao8Hcn2sus0V1Di/wtGAlS8="],["icon-maskable-512.png","sha256-3Bcg2VwHwmgt0s7HhNUvL9tlhCGWsJFZB7HRjb2n5yQ="],["icon.svg","sha256-l1eW3efXUHQYH9DzbRSCIskMccWtL+fRD1pgaFfKUOQ="],["index.html","sha256-N5ZZWO8Mc+c7v/pJO6nRtY1SKOLTh+85i0Wu8Ji2vpA="],["kadrum.json","sha256-NsWwa33vz/XK8WSBSGcZ4RsXwYXg+eaav1Q3wCLKiao="],["kadrum.min.js","sha256-9wcUu3p/J3Cr9tBGDCVrRgSTDswHZ2+SySvja1ZmCGQ="],["manifest.webmanifest","sha256-bpvy90mgKOXluYrsOrCVJU/4Y5ezndNNjMrnTwqIsDU="],["manta.svg","sha256-kT3DzXLcEnP7RvDeM3MyPreFpyrHCDzEzU3Y+2rMkmo="],["mechanics.min.js","sha256-2ErHZ6hlXbwfYLZTiC47VVrLVbRYj55VJqTy7wp36vY="],["reef.js","sha256-OwNH+dLdcpX3dvn3qp8dZz76NXKjk821nOYr3Jid8qM="],["style.css","sha256-A9PxmztW6L24N2G9Fh0YfV25mpjb9bh5zm3uTTP2GnM="],["sub.svg","sha256-5R/tku/EPUPNVLKzbmGXd4tLY6fGmE4A3ceNjQCqs+Q="],["touch.min.js","sha256-H6m7PmgWnV6ZMciPcKMx2zaf9OpaMEVWuDPtEhS3QgQ="]]};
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
