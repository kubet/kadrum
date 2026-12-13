// kadrum pwa 7e2b69350a56cc41: generated, do not edit. Regenerate after every build: `kadrum pwa <export-dir>`.
const RELEASE = {"version":"7e2b69350a56cc41","files":[["README.md","sha256-N5vqx8ZIuTrC5MdhxKhH6hIGyCOG/+s2u12wIvdmnHs="],["apple-touch-icon.png","sha256-QgMs3RILCY98nqb4x0cJW4DV72Q3XbeNONQmmgG7q4s="],["audio.js","sha256-V/Zc+/ciJREIwCjH3pVZ1SQmfjgoC+tTzVFIrBZic3c="],["game.js","sha256-v3WmLt7y2Ul3z4hg/BCFy+GDo/Hmduyhotr7RXImG7E="],["gl.js","sha256-lCcDugpkc2FGE01C0wjsKtislQKp/ke3Lau5h2Ebim4="],["icon-192.png","sha256-SdsfF3EuD0ExmMAgR4GWZtMZavEUreWxMdK33JVQlfM="],["icon-512.png","sha256-76yiRAmr5c+kNCx/1EWNLLCyP3ybYHXn2iJiM4le0C4="],["icon-maskable-512.png","sha256-fsU9W1IqMAD3xTF+LR9WkC9ZWXgTTyjAEWi2ZTfOhUY="],["icon.svg","sha256-7YkqZ7Q5tgdEjtTiein4p4tcQNw8g46M8u2fkrUNX6Y="],["index.html","sha256-DkrODDU0cVJA0m0GVoLf2lsOAnD42UcIKvt2xboBzvs="],["kadrum.json","sha256-mz248FP0dQNzv7+EA3fokZKCznzJ5GMcGh18eyEmEWY="],["kadrum.min.js","sha256-7KicMR9gbtU6PwXTcH4M5E5+wzKlEnz9e4CZYI9V/zM="],["manifest.webmanifest","sha256-KcPnlR7Rt8rCU16TmuCdJHiqQ/7ZyoKXUFqx0Ijv3C0="],["mechanics.min.js","sha256-XQCl87B+BSNz5SfN/stH6UPkIZ2yU3CwW48fMY+QlQ4="],["world.js","sha256-ocwoxjlT5TTEOy8plY1J9DvbXbN8dH4fzbClMuCpT3E="]]};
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
