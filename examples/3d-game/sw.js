// kadrum pwa d92d3d2659e9669b: generated, do not edit. Regenerate after every build: `kadrum pwa <export-dir>`.
const PLAN = {"version":"d92d3d2659e9669b","files":[["README.md","sha256-DD2py+w+a+Bm8SJTEaGgNFlyUuvd+vjgk5eUkWh0Ydc=",1065,""],["apple-touch-icon.png","sha256-QgMs3RILCY98nqb4x0cJW4DV72Q3XbeNONQmmgG7q4s=",5132,""],["audio.js","sha256-V/Zc+/ciJREIwCjH3pVZ1SQmfjgoC+tTzVFIrBZic3c=",3599,""],["contacts.min.js","sha256-ody88TIMJs5IU8t34HLH9u5DuMKWCpOU6Pz3psKlQq4=",7408,"motion"],["game.js","sha256-UdyiMatyUaIHs4thDJgkR3Zx/D0S62sZOmx6Dr0EsXU=",20795,""],["gl.js","sha256-lCcDugpkc2FGE01C0wjsKtislQKp/ke3Lau5h2Ebim4=",13015,""],["icon-192.png","sha256-SdsfF3EuD0ExmMAgR4GWZtMZavEUreWxMdK33JVQlfM=",7340,""],["icon-512.png","sha256-76yiRAmr5c+kNCx/1EWNLLCyP3ybYHXn2iJiM4le0C4=",20967,""],["icon-maskable-512.png","sha256-fsU9W1IqMAD3xTF+LR9WkC9ZWXgTTyjAEWi2ZTfOhUY=",14112,""],["icon.svg","sha256-7YkqZ7Q5tgdEjtTiein4p4tcQNw8g46M8u2fkrUNX6Y=",712,""],["index.html","sha256-QxSeR/AhYICxg8ZuIELSCo4G1qgTnes+wU673sQA3Pc=",8100,""],["kadrum.json","sha256-85jf1wlFIKq+GYGS70oxMOBRubC/XVVQP66kAQ+HW6I=",873,""],["kadrum.min.js","sha256-9wcUu3p/J3Cr9tBGDCVrRgSTDswHZ2+SySvja1ZmCGQ=",3082,""],["manifest.webmanifest","sha256-KcPnlR7Rt8rCU16TmuCdJHiqQ/7ZyoKXUFqx0Ijv3C0=",636,""],["mechanics.min.js","sha256-2ErHZ6hlXbwfYLZTiC47VVrLVbRYj55VJqTy7wp36vY=",18668,""],["motion-scene.js","sha256-DmuM08pKBt10xa0kFx4vavH9D6Py//sRyFTO1nINpkE=",17486,"motion"],["motion.html","sha256-TO/ansZVuVXxAxxGuxLNLKehvAdG8ukajGfXbblGPIw=",6709,"motion"],["motion.js","sha256-nxu+fpQA+bYkhxW/78AGKKT/ypb1a08ugv6DZbLguys=",4591,"motion"],["world.js","sha256-ocwoxjlT5TTEOy8plY1J9DvbXbN8dH4fzbClMuCpT3E=",15338,""]]};

const SCOPE = self.registration.scope;
const PREFIX = 'kadrum:' + SCOPE + ':';
const generations = new Map();
let updates = Promise.resolve(), checking, candidate;

async function state() {
  const r = await caches.match(SCOPE, { cacheName: PREFIX });
  return r ? await r.json() : {clients:{}};
}

// Serialize the small commit record, never the downloads. Finishing an older
// generation after a new navigation must not move the complete pointer back.
function commit(change) {
  const job = updates.then(async () => {
    const s = await state();
    if (await change(s) !== false) await (await caches.open(PREFIX)).put(SCOPE, Response.json(s));
    return s;
  });
  updates = job.catch(() => {});
  return job;
}

function generation(version, plan) {
  if (!generations.has(version)) {
    const open = (async () => {
      const cache = await caches.open(PREFIX + version);
      const data = plan || await (await cache.match(SCOPE))?.json();
      if (!data) return {cache, version}; // full precache from a previous installation
      const files = new Map();
      let totalBytes = 0;
      for (const [path, hash, size, group] of data.files) {
        const url = new URL('./' + path, SCOPE).href;
        files.set(url, {url, path, hash, size, group});
        totalBytes += size;
      }
      const g = {cache, version, files, totalBytes, pending:new Map(), done:new Set(), bytes:0};
      for (const key of await cache.keys()) {
        const file = files.get(key.url);
        if (file) { g.done.add(file); g.bytes += file.size; }
      }
      if (plan) await cache.put(SCOPE, Response.json(plan));
      return g;
    })();
    generations.set(version, open);
    open.catch(() => generations.delete(version));
  }
  return generations.get(version);
}

function progress(g) {
  return {version:g.version, bytes:g.bytes, totalBytes:g.totalBytes, files:g.done.size,
    totalFiles:g.files.size, availableOffline:g.done.size === g.files.size};
}
function failure(error) {
  return {error:error.name === 'QuotaExceededError' ? 'quota' : error.kind || 'unavailable',
    path:error.path, availableOffline:false};
}

async function download(g, file, previous) {
  const {url, hash, size} = file;
  let r;
  if (!previous && file.group) {
    const prior = (await state()).version;
    if (prior && prior !== g.version) previous = await generation(prior);
  }
  if (previous?.files?.get(url)?.hash === hash) r = await previous.cache.match(url);
  let bytes;
  try {
    r ||= await fetch(url, {cache:'no-store', signal:AbortSignal.timeout(60000)});
    if (!r.ok) throw {kind:r.status === 404 ? 'missing' : 'network'};
    bytes = await r.arrayBuffer();
  } catch (e) {
    throw {kind:e.kind || (self.navigator.onLine ? 'network' : 'offline-miss'), path:file.path};
  }
  if (bytes.byteLength !== size || 'sha256-' + btoa(String.fromCharCode(...new Uint8Array(
    await crypto.subtle.digest('SHA-256', bytes)))) !== hash) throw {kind:'corrupt', path:file.path};
  const headers = new Headers(r.headers);
  headers.delete('content-encoding');
  headers.set('content-length', String(size));
  try { await g.cache.put(url, new Response(bytes, {headers})); }
  catch (error) {
    if (error.name === 'QuotaExceededError') throw {kind:'quota', path:file.path};
    throw error;
  }
  g.done.add(file);
  g.bytes += size;
}

async function obtain(g, file, previous) {
  if (g.done.has(file)) return;
  let task = g.pending.get(file);
  if (!task) {
    task = download(g, file, previous).finally(() => g.pending.delete(file));
    g.pending.set(file, task);
  }
  await task;
}

async function complete(g) {
  if (g.done.size === g.files.size) await commit(s => {
    if (s.latest !== g.version || s.version === g.version) return false;
    s.version = g.version;
  });
}

async function prepare(plan, s) {
  const g = await generation(plan.version, plan);
  const prior = s.version && s.version !== plan.version ? await generation(s.version) : null;
  // Bounded parallelism also bounds the memory used to verify large files.
  const entry = [...g.files.values()].filter(f => !f.group && !g.done.has(f));
  async function fill() {
    while (entry.length) await obtain(g, entry.pop(), prior);
  }
  await Promise.all(Array.from({length:Math.min(4, entry.length)}, fill));
  await commit(record => {
    record.latest = g.version;
    if (g.done.size === g.files.size) record.version = g.version;
  });
  return g.version;
}

async function refresh() {
  const s = await state();
  try {
    const r = await fetch(self.location.href, {cache:'no-store', signal:AbortSignal.timeout(3000)});
    const line = r.ok && /^const PLAN = (.+);$/m.exec(await r.text());
    if (line) {
      const plan = JSON.parse(line[1]);
      candidate = plan.version;
      if (plan.version === s.latest) return s.latest;
      return await prepare(plan, s);
    }
  } catch (error) {
    if (error.kind || error.name === 'QuotaExceededError') {
      for (const c of await self.clients.matchAll()) c.postMessage({kadrumOffline:failure(error)});
    }
  }
  return s.version || s.latest;
}

async function navigate(e) {
  const version = await (checking ??= refresh().finally(() => { checking = undefined; }));
  if (!version) return;
  await commit(async s => {
    const live = new Set((await self.clients.matchAll({type:'all'})).map(c => c.id));
    for (const id of Object.keys(s.clients)) if (!live.has(id)) delete s.clients[id];
    if (e.resultingClientId) s.clients[e.resultingClientId] = version;
    const keep = new Set([candidate, s.latest, s.version, ...Object.values(s.clients)]);
    for (const name of await caches.keys()) {
      const key = name.slice(PREFIX.length);
      if (name.startsWith(PREFIX) && /^[a-f0-9]{16}$/.test(key) && !keep.has(key)) {
        generations.delete(key);
        await caches.delete(name);
      }
    }
  });
  return version;
}

async function active(id) {
  const s = await state();
  return s.clients[id] || s.latest || s.version;
}

self.addEventListener('install', e => e.waitUntil(state().then(s => {
  if (!s.latest && !s.version) return prepare(PLAN, s).catch(async error => {
    for (const c of await self.clients.matchAll({includeUncontrolled:true})) {
      if (c.url.startsWith(SCOPE)) c.postMessage({kadrumOffline:failure(error)});
    }
    throw error;
  });
})));
self.addEventListener('activate', e => e.waitUntil((async () => {
  await self.clients.claim();
  await commit(async s => {
    for (const c of await self.clients.matchAll()) s.clients[c.id] ??= s.latest || s.version;
  });
})()));

async function respond(e) {
  const request = e.request;
  const version = request.mode === 'navigate' ? await navigate(e) : await active(e.clientId);
  if (!version) return fetch(request);
  const g = await generation(version);
  const url = new URL(request.url);
  url.search = '';
  if (url.pathname.endsWith('/')) url.pathname += 'index.html';
  const file = g.files?.get(url.href);
  if (!file) return await g.cache.match(url.href, {ignoreVary:true}) || fetch(request);
  if (g.done.has(file)) {
    const cached = await g.cache.match(url.href, {ignoreVary:true});
    if (cached) return cached;
    if (g.done.delete(file)) g.bytes -= file.size;
  }
  const client = e.clientId && await self.clients.get(e.clientId);
  try {
    await obtain(g, file);
    await complete(g);
    if (client) client.postMessage({kadrumOffline:progress(g)});
    return await g.cache.match(url.href, {ignoreVary:true});
  } catch (error) {
    const result = {...progress(g), ...failure(error)};
    if (client) client.postMessage({kadrumOffline:result});
    return Response.json(result, {status:result.error === 'missing' ? 404 : 503});
  }
}
self.addEventListener('fetch', e => {
  if (e.request.method === 'GET' && e.request.url.startsWith(SCOPE)) e.respondWith(respond(e));
});

async function receive(e) {
  const {kadrumOffline: command, group} = e.data;
  const g = await generation(await active(e.source.id));
  if (!g.files) return {version:g.version, availableOffline:true};
  try {
    if (command === 'next' || command === 'group') {
      let matched = false;
      for (const f of g.files.values()) {
        if (command === 'group' && (!group || f.group !== group)) continue;
        matched = true;
        if (g.done.has(f)) continue;
        await obtain(g, f);
        if (command === 'next') break;
        if (g.done.size < g.files.size) e.source.postMessage({kadrumOffline:progress(g)});
      }
      if (!matched) throw {kind:'missing', path:group};
    }
    await complete(g);
    return progress(g);
  } catch (error) { return {...progress(g), ...failure(error)}; }
}
self.addEventListener('message', e => {
  if (e.data?.kadrumOffline && e.ports[0]) e.waitUntil(receive(e).catch(failure).then(r => e.ports[0].postMessage(r)));
});
