// Generated only for opted-in games. Keep the queue on the page: an idle worker can
// disappear between any two messages. The only durable cursor is the verified cache.
export const OFFLINE_TAG = `<script data-kadrum-offline>
(() => {
  const sw = navigator.serviceWorker;
  let running = false, scheduled = false, started = false, current;
  function update(status) {
    current = status;
    if (status.error || status.availableOffline) running = false;
    dispatchEvent(new CustomEvent('kadrum:offline', { detail: status }));
    return status;
  }
  async function send(command, group) {
    if (!sw) return update({ error: 'unsupported', availableOffline: false });
    return new Promise(resolve => {
      const {port1, port2} = new MessageChannel();
      const finish = value => {
        if (!timer) return;
        clearTimeout(timer);
        timer = null;
        port1.close();
        resolve(update(value));
      };
      let timer = setTimeout(() => finish({error:'unavailable', availableOffline:false}), 65000);
      port1.onmessage = e => finish(e.data);
      sw.ready.then(r => {
        if (timer) (sw.controller || r.active).postMessage({kadrumOffline: command, group}, [port2]);
      }).catch(() => finish({error:'unsupported', availableOffline:false}));
    });
  }
  function schedule() {
    if (!running || scheduled) return;
    scheduled = true;
    const next = async () => {
      if (running) await send('next');
      scheduled = false;
      schedule();
    };
    if (window.requestIdleCallback) requestIdleCallback(next, {timeout: 1500});
    else setTimeout(next, 100);
  }
  function resume() {
    if (!started) dispatchEvent(new Event('kadrum:offline-start'));
    started = running = true;
    schedule();
  }
  function start() { if (!started) resume(); }
  window.kadrumOffline = {
    start, resume, pause() { running = false; }, get running() { return running; },
    get started() { return started; },
    get progress() { return current; }, status: () => send('status'), request: group => send('group', group)
  };
  sw?.addEventListener('message', e => { if (e.data?.kadrumOffline) update(e.data.kadrumOffline); });
  addEventListener('kadrum:gameplay-start', start, {once:true});
  addEventListener('load', () => send('status'), {once:true});
})();
</script>`;

// PLAN is data, never executed by the refresh path. Its distinct name also stops a
// pre-groups worker from interpreting the entire plan as an eager precache list.
export const GROUP_WORKER = String.raw`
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
`;
