import { cp, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { digest, encodePng, identity, makePwa, pack, publishDirectory, verifyRelease } from '@kadrum/cli';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addCreation, metrics, startDirectory, Store, type Creation, type Event } from '../src/index.js';

const example = fileURLToPath(new URL('../../../examples/canvas-game', import.meta.url));

// fetch normalizes traversal segments and won't send malformed request targets.
function rawStatus(origin: string, path: string) {
  const { promise, resolve, reject } = Promise.withResolvers<number>();
  request(new URL(origin), { path }, (r) => {
    r.resume();
    resolve(r.statusCode!);
  }).on('error', reject).end();
  return promise;
}

/** A copy of the example game under another id, so its name is unclaimed. */
async function gameCopy(id: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'kadrum-game-'));
  await cp(example, dir, { recursive: true });
  const m = JSON.parse(await readFile(join(dir, 'kadrum.json'), 'utf8'));
  await writeFile(join(dir, 'kadrum.json'), JSON.stringify({ ...m, id }));
  return dir;
}

/** Signs the export with the key in `keyFile` and uploads it; `tamper` edits the record after signing. */
async function upload(url: string, dir: string, keyFile: string, opts: { seq?: number; tamper?: (r: Record<string, unknown>) => void; headers?: Record<string, string> } = {}) {
  const m = JSON.parse(await readFile(join(dir, 'kadrum.json'), 'utf8'));
  const signed = (await identity(keyFile)).sign({ name: m.id, seq: opts.seq ?? Date.now(), digest: await digest(dir), version: m.version });
  opts.tamper?.(signed.release as unknown as Record<string, unknown>);
  return fetch(`${url}api/releases`, {
    method: 'POST',
    headers: { 'x-kadrum-release': Buffer.from(JSON.stringify(signed)).toString('base64url'), ...opts.headers },
    body: await pack(dir),
  });
}

let data: string;
let keys: string;
let d: Awaited<ReturnType<typeof startDirectory>>;

beforeAll(async () => {
  data = await mkdtemp(join(tmpdir(), 'kadrum-dir-'));
  keys = await mkdtemp(join(tmpdir(), 'kadrum-keys-'));
  d = await startDirectory({ dataDir: data });
});
afterAll(async () => {
  await d.close();
  await rm(data, { recursive: true, force: true });
  await rm(keys, { recursive: true, force: true });
});

it('keeps failed writes out of listings and preserves simultaneous saves across restart', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kadrum-store-'));
  const first: Creation = { id: 'first', name: 'First', kind: 'url', creator: 'A', url: 'https://example.org', releases: [], input: [], createdAt: '2026-01-01' };
  const second = { ...first, id: 'second' };
  try {
    const store = new Store(dir);
    await store.load();
    const file = join(dir, 'creations.json');
    await mkdir(file);
    await expect(store.save(first)).rejects.toThrow();
    expect(store.creations.has(first.id)).toBe(false);
    await rm(file, { recursive: true });
    await Promise.all([store.save(first), store.save(second)]);
    const reloaded = new Store(dir);
    await reloaded.load();
    expect([...reloaded.creations.values()]).toEqual([first, second]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

describe('directory', () => {
  it('reports occupied directory and game ports to the caller', async () => {
    const port = Number(new URL(d.url).port);
    const gamePort = Number(new URL(d.gameUrl).port);
    await expect(startDirectory({ dataDir: data, port })).rejects.toMatchObject({ code: 'EADDRINUSE' });
    await expect(startDirectory({ dataDir: data, gamePort })).rejects.toMatchObject({ code: 'EADDRINUSE' });
  });

  it('adds an exported build once per digest', async () => {
    const { creation } = await addCreation(d.store, { dir: example, creator: 'kadrum' });
    expect(creation).toMatchObject({ id: 'kadrum.example.dodge', kind: 'build', sdk: true, input: ['keyboard', 'touch'] });
    await addCreation(d.store, { dir: example, creator: 'kadrum' });
    expect(d.store.creations.get(creation.id)!.releases).toHaveLength(1);
  });

  it('enforces the staged install limit and serves deferred content on both build paths', async () => {
    const dir = await gameCopy('test.staged');
    try {
      const path = join(dir, 'kadrum.json');
      const manifest = JSON.parse(await readFile(path, 'utf8'));
      const offline = {initialBytes:3_000_000, totalBytes:12_000_000, deferred:{far:['far.bin']}};
      await writeFile(path, JSON.stringify({...manifest, offline}));
      await writeFile(join(dir, 'far.bin'), Buffer.alloc(3_000_000));
      const {size} = await makePwa(dir);
      const {creation} = await addCreation(d.store, {dir});
      const release = creation.releases[0]!;
      expect(release.size?.install).toEqual(size);
      for (const prefix of [creation.id, release.digest.replace(':','-')]) {
        const response = await fetch(`${d.gameUrl}${prefix}/far.bin`, {method:'HEAD'});
        expect(response.headers.get('content-length')).toBe('3000000');
      }
      await writeFile(path, JSON.stringify({...manifest, offline:{...offline, deferred:{}}}));
      await makePwa(dir);
      await expect(addCreation(d.store, {dir})).rejects.toThrow('size.initial');
      expect(d.store.creations.get(creation.id)!.releases).toHaveLength(1);
    } finally { await rm(dir, {recursive:true, force:true}); }
  });

  it('adds an external URL with an availability check', async () => {
    const { creation } = await addCreation(d.store, { url: d.url, name: 'Elsewhere', creator: 'someone' });
    expect(creation.health).toMatchObject({ ok: true, status: 200 });
  });

  it('serves listing and play pages', async () => {
    expect(await (await fetch(d.url)).text()).toContain('Dodge');
    const page = await (await fetch(`${d.url}c/kadrum.example.dodge`)).text();
    expect(page).toContain('data-launch');
    expect(page).toContain(d.gameUrl.replace(/\/$/, ''));
  });

  it('reuses the stylesheet across pages and replaces stale cached copies', async () => {
    const stylesheet = async (path: string) => {
      const html = await (await fetch(`${d.url}${path}`)).text();
      return new URL(html.match(/<link rel="stylesheet" href="([^"]+)"/)![1]!, d.url);
    };
    const url = await stylesheet('');
    expect((await stylesheet('c/kadrum.example.dodge')).href).toBe(url.href);
    const first = await fetch(url, { headers: { 'if-none-match': '"previous"' } });
    expect(first.status).toBe(200);
    expect(first.headers.get('content-type')).toMatch(/^text\/css/);
    const tag = first.headers.get('etag')!;
    const next = await fetch(url, { headers: { 'if-none-match': tag } });
    expect(next.status).toBe(304);
    const list = await fetch(url, { headers: { 'if-none-match': `"stale", ${tag.replace(/^W\//, '')}` } });
    expect(list.status).toBe(304);
  });

  it('serves stored builds from the separate game origin', async () => {
    const release = d.store.creations.get('kadrum.example.dodge')!.releases[0]!;
    const r = await fetch(`${d.gameUrl}${release.digest.replace(':', '-')}/game.js`);
    expect(r.headers.get('content-type')).toMatch(/javascript/);
  });

  it('keeps unobservable stages unknown instead of zero', async () => {
    const t = Date.now();
    const ev = (c: string, v: string, stage: string, dt = 0) => ({ c, v, stage, t: t + dt, device: 'desktop', source: 'direct' });
    const r = await fetch(`${d.url}api/events`, {
      method: 'POST',
      body: JSON.stringify([
        ev('kadrum.example.dodge', 'v1', 'impression'),
        ev('kadrum.example.dodge', 'v1', 'launch'),
        ev('kadrum.example.dodge', 'v1', 'interactive', 300),
        ev('kadrum.example.dodge', 'v2', 'impression'),
        ev('elsewhere', 'v3', 'impression'),
        ev('elsewhere', 'v3', 'outbound'),
        { c: 'nope', v: 'x', stage: 'launch', t },
      ]),
    });
    expect(await r.json()).toEqual({ accepted: 6 });

    const game = metrics(d.store.creations.get('kadrum.example.dodge')!, d.store.events);
    expect(game.overall.n).toBe(2);
    expect(game.overall.stages).toMatchObject({ impression: 2, launch: 1, interactive: 1, outbound: null });
    expect(game.launchToInteractive).toMatchObject({ p50: 300, n: 1 });

    const ext = await (await fetch(`${d.url}api/creations/elsewhere/metrics`)).json();
    expect(ext.overall.stages).toMatchObject({ impression: 1, outbound: 1, launch: null, interactive: null });
  });

  it('samples time to interactive once per visit, only on SDK games', () => {
    const game = d.store.creations.get('kadrum.example.dodge')!;
    const visit = { c: game.id, v: 'repeat', device: 'desktop', source: 'direct' } as const;
    const events: Event[] = [
      { ...visit, stage: 'launch', t: 10 },
      { ...visit, stage: 'interactive', t: 30 },
      { ...visit, stage: 'launch', t: 100 },
      { ...visit, stage: 'interactive', t: 150 },
    ];
    const m = metrics(game, events);
    expect(m.overall.stages).toMatchObject({ launch: 1, interactive: 1 });
    expect(m.launchToInteractive).toEqual({ n: 1, p50: 20, p95: 20 });
    expect(metrics({ ...game, sdk: false }, events).launchToInteractive.n).toBe(0);
  });

  it('accepts a signed release uploaded as tar.gz; the key owns the name', async () => {
    const game = await gameCopy('test.signed');
    const r = await upload(d.url, game, join(keys, 'a.pem'));
    expect(r.status).toBe(201);
    const { creation } = await r.json();
    expect(creation).toMatchObject({ id: 'test.signed', owner: expect.stringMatching(/^[\w-]{43}$/) });
    const address = `@${creation.owner}/test.signed`;
    // Anyone can fetch the history and verify every record without trusting the directory.
    const history = await (await fetch(`${d.url}api/names/${address}`)).json();
    expect(history.address).toBe(address);
    expect(history.releases.map((x: unknown) => verifyRelease(x).digest)).toEqual([creation.releases[0].digest]);
    const go = await fetch(`${d.url}${address}`, { redirect: 'manual' });
    expect([go.status, go.headers.get('location')]).toEqual([302, '/c/test.signed']);
    expect((await fetch(`${d.url}c/test.signed`)).status).toBe(200);
    await rm(game, { recursive: true, force: true });
  });

  it('lets only the owner change the creator name', async () => {
    const creator = async () => ((await (await fetch(`${d.url}api/creations`)).json()) as { id: string; creator: string }[]).find((c) => c.id === 'test.creator')?.creator;
    const game = await gameCopy('test.creator');
    const key = join(keys, 'creator.pem');
    await upload(d.url, game, key, { seq: 1, headers: { 'x-kadrum-creator': 'Wrong Name' } });
    await upload(d.url, game, key, { seq: 2, headers: { 'x-kadrum-creator': 'Ana' } });
    expect(await creator()).toBe('Ana');
    await upload(d.url, game, key, { seq: 3 });
    expect(await creator()).toBe('Ana');
    expect((await upload(d.url, game, key, { seq: 2, headers: { 'x-kadrum-creator': 'Replay' } })).status).toBe(409);
    const { owner, releases } = d.store.creations.get('test.creator')!;
    const history = await (await fetch(`${d.url}api/names/@${owner}/test.creator`)).json();
    expect(history.releases.map((s: unknown) => verifyRelease(s).seq)).toEqual([1, 2, 3]);
    expect(new Set(releases.map((r) => r.digest)).size).toBe(1);
    expect((await upload(d.url, game, join(keys, 'other-creator.pem'), { seq: 4, headers: { 'x-kadrum-creator': 'Mallory' } })).status).toBe(403);
    expect(await creator()).toBe('Ana');
    await rm(game, { recursive: true, force: true });
  });

  it('serves the latest release at /<id>/ and every release at its digest', async () => {
    const game = await gameCopy('test.latest');
    const key = join(keys, 'latest.pem');
    const first = (await (await upload(d.url, game, key, { seq: 1 })).json()).creation.releases[0].digest;
    await writeFile(join(game, 'index.html'), (await readFile(join(game, 'index.html'), 'utf8')).replace('<title>', '<title>v2 '));
    const second = (await (await upload(d.url, game, key, { seq: 2 })).json()).creation.releases[1].digest;
    const latest = await fetch(`${d.gameUrl}test.latest/index.html`);
    expect([latest.headers.get('x-kadrum-build'), latest.headers.get('cache-control')]).toEqual([second, 'no-cache']);
    expect(await latest.text()).toContain('<title>v2 ');
    const listing = await (await fetch(`${d.url}c/test.latest`)).text();
    expect(listing).toContain(`data-play="${d.gameUrl}${second.replace(':', '-')}/index.html"`);
    expect(listing).toContain(`href="${d.gameUrl}test.latest/"`);
    const pinned = await fetch(`${d.gameUrl}${first.replace(':', '-')}/index.html`);
    expect(pinned.headers.get('cache-control')).toContain('immutable');
    expect(await pinned.text()).not.toContain('<title>v2 ');
    const bare = await fetch(`${d.gameUrl}test.latest`, { redirect: 'manual' });
    expect([bare.status, bare.headers.get('location')]).toEqual([301, '/test.latest/']);
    expect([403, 404]).toContain(await rawStatus(d.gameUrl, '/test.latest/../../../../etc/passwd'));
    expect([403, 404]).toContain(await rawStatus(d.gameUrl, '/test.latest/%2e%2e/%2e%2e/%2e%2e/etc/passwd'));
    expect([403, 404]).toContain(await rawStatus(d.gameUrl, '/test.latest/..%2f..%2f..%2f..%2fetc%2fpasswd'));
    expect((await fetch(`${d.gameUrl}no.such.game/index.html`)).status).toBe(404);
    await rm(game, { recursive: true, force: true });
  });

  it('accepts only one owner when two keys publish a free name together', async () => {
    const a = await gameCopy('test.race');
    const b = await gameCopy('test.race');
    await writeFile(join(b, 'extra.txt'), 'different build');
    const responses = await Promise.all([upload(d.url, a, join(keys, 'race-a.pem')), upload(d.url, b, join(keys, 'race-b.pem'))]);
    expect(responses.filter((r) => r.status === 201)).toHaveLength(1);
    expect([403, 409]).toContain(responses.find((r) => r.status !== 201)!.status);
    const winner = (await responses.find((r) => r.status === 201)!.json()).creation;
    expect(d.store.creations.get('test.race')!.owner).toBe(winner.owner);
    await rm(a, { recursive: true, force: true });
    await rm(b, { recursive: true, force: true });
  });

  it('refuses unsigned, forged, mismatched, replayed and foreign releases', async () => {
    const game = await gameCopy('test.owned');
    const owner = join(keys, 'owner.pem');
    expect((await upload(d.url, game, owner, { seq: 100 })).status).toBe(201);
    const original = d.store.creations.get('test.owned')!.releases[0]!.signed!;
    const forged = { ...original, release: { ...original.release, seq: 101 } };
    expect((await fetch(`${d.url}api/creations`, { method: 'POST', body: JSON.stringify({ dir: game, signed: forged }) })).status).toBe(400);
    expect((await fetch(`${d.url}api/creations`, { method: 'POST', body: JSON.stringify({ id: 'test.owned', url: d.url }) })).status).toBe(403);
    expect((await fetch(`${d.url}api/releases`, { method: 'POST', body: await pack(game) })).status).toBe(401);
    expect((await upload(d.url, game, owner, { tamper: (r) => (r.version = '9.9.9') })).status).toBe(401);
    expect((await upload(d.url, game, owner, { tamper: (r) => (r.digest = 'sha256:' + '0'.repeat(64)) })).status).toBe(401);
    const mislabeled = (await identity(owner)).sign({ name: 'test.owned', seq: 101, digest: await digest(game), version: 'different' });
    const wrongVersion = await fetch(`${d.url}api/releases`, { method: 'POST', headers: { 'x-kadrum-release': Buffer.from(JSON.stringify(mislabeled)).toString('base64url') }, body: await pack(game) });
    expect([wrongVersion.status, (await wrongVersion.json()).error]).toEqual([400, expect.stringMatching(/version/)]);
    expect((await upload(d.url, game, owner, { seq: 100 })).status).toBe(409);
    expect((await upload(d.url, game, join(keys, 'intruder.pem'))).status).toBe(403);
    // Admin-added entries can't be claimed by a key.
    expect((await upload(d.url, example, join(keys, 'intruder.pem'))).status).toBe(403);
    // A signature over the right digest, but files that differ from it.
    const signed = (await identity(owner)).sign({ name: 'test.owned', seq: Date.now(), digest: await digest(game), version: '0.1.0' });
    await writeFile(join(game, 'extra.txt'), 'x');
    const swapped = await fetch(`${d.url}api/releases`, { method: 'POST', headers: { 'x-kadrum-release': Buffer.from(JSON.stringify(signed)).toString('base64url') }, body: await pack(game) });
    expect([swapped.status, (await swapped.json()).error]).toEqual([400, expect.stringMatching(/does not match the uploaded files/)]);
    expect((await fetch(`${d.url}api/releases`, { method: 'POST', body: 'not a tarball' })).status).toBe(401);
    await rm(game, { recursive: true, force: true });
  });

  it('exposes session discovery', async () => {
    const r = await fetch(`${d.url}api/sessions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ game: 'kadrum.example.dodge', build: 'sha256:x', compat: '1', provider: 'webrtc', join: 'r1' }),
    });
    expect(r.status).toBe(201);
    expect(await (await fetch(`${d.url}api/sessions?game=kadrum.example.dodge`)).json()).toHaveLength(1);
  });
});

describe('directory with an admin token', () => {
  it('refuses uploads without the token', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'kadrum-dir-'));
    const locked = await startDirectory({ dataDir: dir, adminToken: 'secret' });
    const keyFile = join(dir, 'key.pem');
    expect((await upload(locked.url, example, keyFile)).status).toBe(401);
    await expect(publishDirectory(example, { url: locked.url, keyFile })).rejects.toThrow(/KADRUM_TOKEN/);
    expect((await fetch(`${locked.url}api/creations`, { method: 'POST', body: JSON.stringify({ url: locked.url }) })).status).toBe(401);
    expect((await upload(locked.url, example, keyFile, { headers: { authorization: 'Bearer secret' } })).status).toBe(201);
    await locked.close();
    await rm(dir, { recursive: true, force: true });
  });
});

describe('hostile input', () => {
  it('keeps serving a creation after events with prototype-named groups', async () => {
    const ev = (source: string) => ({ c: 'kadrum.example.dodge', v: `v-${source}`, stage: 'launch', t: 1, source, build: source });
    const r = await fetch(`${d.url}api/events`, { method: 'POST', body: JSON.stringify(['constructor', '__proto__', 'toString'].map(ev)) });
    expect(r.status).toBe(202);
    expect((await fetch(`${d.url}c/kadrum.example.dodge`)).status).toBe(200);
    const m = await (await fetch(`${d.url}api/creations/kadrum.example.dodge/metrics`)).json();
    expect(m.source.constructor.n).toBe(1);
  });

  it('answers malformed URLs with 400 and stays up', async () => {
    expect((await fetch(`${d.gameUrl}%`)).status).toBe(400);
    expect((await fetch(`${d.gameUrl}%E0%A4%A/index.html`)).status).toBe(400);
    expect((await fetch(`${d.url}c/%E0%A4%A`)).status).toBe(400);
    expect((await fetch(`${d.url}%`)).status).toBe(404);
    expect(await rawStatus(d.url, '//[')).toBe(400);
    expect((await fetch(d.url)).status).toBe(200);
    expect((await fetch(`${d.gameUrl}nope`)).status).toBe(404);
  });

  it('rejects an upload that fails kadrum check, and stores nothing', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'kadrum-bad-'));
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, 'kadrum.json'), JSON.stringify({ kadrum: 1, id: 'test.missing-entry', name: 'Missing', version: '1.0.0', entry: 'missing.html' }));
    const before = await readdir(join(data, 'builds')).catch(() => []);
    const r = await upload(d.url, dir, join(keys, 'a.pem'));
    expect(r.status).toBe(400);
    expect((await r.json()).error).toMatch(/check found/);
    expect(d.store.creations.has('test.missing-entry')).toBe(false);
    expect(await readdir(join(data, 'builds')).catch(() => [])).toEqual(before);
    await rm(dir, { recursive: true, force: true });
  });
});

describe('public game origin', () => {
  it('puts the configured origin in game URLs', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'kadrum-dir-'));
    const pub = await startDirectory({ dataDir: dir, gameOrigin: 'https://play.example.com' });
    await addCreation(pub.store, { dir: example });
    const page = await (await fetch(`${pub.url}c/kadrum.example.dodge`)).text();
    expect(page).toMatch(/data-play="https:\/\/play\.example\.com\/sha256-[0-9a-f]{64}\/index\.html"/);
    expect(pub.gameUrl).toBe('https://play.example.com/');
    await pub.close();
    await rm(dir, { recursive: true, force: true });
  });
});

describe('store', () => {
  let s: Awaited<ReturnType<typeof startDirectory>>;
  let dir: string;
  const games: string[] = [];
  const html = async (path: string) => {
    const r = await fetch(`${s.url}${path}`);
    return { status: r.status, type: r.headers.get('content-type'), body: await r.text() };
  };

  /** The example game under `id`, with listing fields and `shots` 16:9 PNGs under screenshots/. */
  async function listed(id: string, fields: Record<string, unknown>, shots = 0) {
    const game = await gameCopy(id);
    games.push(game);
    const screenshots = Array.from({ length: shots }, (_, i) => `screenshots/${i + 1}.png`);
    await mkdir(join(game, 'screenshots'), { recursive: true });
    for (const [i, path] of screenshots.entries()) await writeFile(join(game, path), encodePng(16, 9, new Uint8Array(16 * 9 * 4).fill(40 * i)));
    const m = JSON.parse(await readFile(join(game, 'kadrum.json'), 'utf8'));
    await writeFile(join(game, 'kadrum.json'), JSON.stringify({ ...m, ...fields, ...(shots ? { screenshots } : {}) }));
    return game;
  }

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'kadrum-store-'));
    s = await startDirectory({ dataDir: dir });
    await addCreation(s.store, { dir: await listed('test.blocks', { name: 'Blocks', description: 'Stack them.', categories: ['puzzle', 'arcade'] }, 1), creator: 'Ana' });
    await addCreation(s.store, { dir: await listed('test.rally', { name: 'Rally', description: 'Drive <fast> & "far".', categories: ['racing', 'arcade'] }, 3), creator: 'Bo' });
    await addCreation(s.store, { dir: await listed('test.plain', { name: 'Plain', categories: ['arcade'] }), creator: 'Cy' });
    // Newest last: the featured game is Rally, the newest one with screenshots, not the newer Plain.
    for (const [i, id] of ['test.blocks', 'test.rally', 'test.plain'].entries()) s.store.creations.get(id)!.createdAt = `2026-01-0${i + 1}T00:00:00.000Z`;
  });
  afterAll(async () => {
    await s.close();
    for (const g of games) await rm(g, { recursive: true, force: true });
    await rm(dir, { recursive: true, force: true });
  });

  it('stores description and categories on the creation, screenshots and entry on the release', () => {
    const c = s.store.creations.get('test.rally')!;
    expect(c).toMatchObject({ description: 'Drive <fast> & "far".', categories: ['racing', 'arcade'] });
    expect(c.releases[0]).toMatchObject({ entry: 'index.html', screenshots: ['screenshots/1.png', 'screenshots/2.png', 'screenshots/3.png'] });
  });

  it('features the newest game with screenshots, with its cover from the pinned build', async () => {
    const { body } = await html('');
    const feature = body.match(/<section class="feature"[\s\S]*?<\/section>/)?.[0] ?? '';
    expect(feature).toContain('Rally');
    expect(feature).toContain('Drive &lt;fast&gt; &amp; &quot;far&quot;.');
    expect(feature).toContain('href="/c/test.rally#play"');
    const digest = s.store.creations.get('test.rally')!.releases[0]!.digest.replace(':', '-');
    const cover = `${s.gameUrl}${digest}/screenshots/1.png`;
    expect(feature).toContain(`src="${cover}"`);
    const r = await fetch(cover);
    expect([r.status, r.headers.get('content-type'), r.headers.get('cache-control')]).toEqual([200, 'image/png', 'public, max-age=31536000, immutable']);
    expect(body).not.toContain('<fast>');
  });

  it('links populated categories from the store and category index', async () => {
    const { body } = await html('');
    const index = await html('categories');
    expect(index.status).toBe(200);
    for (const page of [body, index.body]) {
      for (const category of ['arcade', 'puzzle', 'racing']) expect(page).toContain(`href="/category/${category}"`);
      expect(page).not.toContain('/category/shooter');
      expect(page).toContain('href="/games"');
    }
    const plain = body.match(/<a class="card" data-creation="test.plain"[\s\S]*?<\/a>/)?.[0];
    expect(plain).toContain('href="/c/test.plain"');
    expect(plain).not.toContain('data-cover');
    const blocks = body.match(/<a class="card" data-creation="test.blocks"[\s\S]*?<\/a>/)?.[0] ?? '';
    expect(blocks).toMatch(/<img src="[^"]+\/screenshots\/1\.png" alt="" width="640" height="360" loading="lazy"/);
  });

  it('serves the local Library, creation guide, branded preview and distinct HTML/API errors', async () => {
    const library = await html('library');
    expect(library.status).toBe(200);
    expect(library.body).toContain('Add to Home Screen');
    expect(library.body).not.toContain('test.rally');
    const make = await html('make');
    expect(make.status).toBe(200);
    expect(make.body).toContain('kadrum publish');
    const preview = await fetch(`${s.url}preview.jpg`);
    expect(preview.headers.get('content-type')).toBe('image/jpeg');
    const bytes = Buffer.from(await preview.arrayBuffer());
    const sof = bytes.indexOf(Buffer.from([0xff, 0xc0]));
    expect([bytes.readUInt16BE(sof + 7), bytes.readUInt16BE(sof + 5)]).toEqual([1200, 630]);
    const missing = await html('missing');
    expect([missing.status, missing.type]).toEqual([404, 'text/html; charset=utf-8']);
    expect(missing.body).toContain('Back to Store');
    expect(await html('api/missing')).toMatchObject({ status: 404, type: 'application/json' });
  });

  it('serves a page per category and 404s for names off the list', async () => {
    const arcade = await html('category/arcade');
    expect(arcade.status).toBe(200);
    expect(arcade.body).toContain('Arcade</h1>');
    expect(arcade.body.match(/data-creation=/g)).toHaveLength(3);
    expect(arcade.body).toContain('href="/categories" aria-current="page"');
    const racing = await html('category/racing');
    expect(racing.body).toContain('data-creation="test.rally"');
    expect(racing.body).not.toContain('data-creation="test.blocks"');
    const empty = await html('category/word');
    expect([empty.status, empty.body.includes('No word games yet.')]).toEqual([200, true]);
    for (const path of ['category/idle', 'category/Arcade', 'category/arcade/', 'category/', 'category/%3Cb%3E']) {
      const r = await html(path);
      expect([path, r.status, r.type]).toEqual([path, 404, 'text/html; charset=utf-8']);
      expect(r.body).toContain('Not found');
    }
    expect((await html('games')).body.match(/data-creation=/g)).toHaveLength(3);
    expect((await html('c/no.such.game')).status).toBe(404);
  });

  it('shows description, categories, gallery, release history and address on the game page', async () => {
    const { body } = await html('c/test.rally');
    expect(body).toContain('<p class="game-desc">Drive &lt;fast&gt; &amp; &quot;far&quot;.</p>');
    expect(body).toContain('href="/category/racing">Racing</a>');
    expect(body.match(/<a href="[^"]+" target="_blank" rel="noopener" data-shot>/g)).toHaveLength(3);
    expect(body).toContain('<dialog class="lightbox"');
    const pinned = `${s.gameUrl}${s.store.creations.get('test.rally')!.releases[0]!.digest.replace(':', '-')}/index.html`;
    expect(body).toContain(`<a href="${pinned}" target="_blank" rel="noopener"`);
    expect((await fetch(pinned)).status).toBe(200);
    expect(body).toContain('<meta property="og:image" content="https://kadrum.dev/preview.jpg">');
  });

  it('escapes the entry path for both the embedded release and the standalone app', async () => {
    const game = await listed('test.entry', { entry: 'play%20here.html' });
    await rename(join(game, 'index.html'), join(game, 'play%20here.html'));
    const { creation } = await addCreation(s.store, { dir: game });
    const { body } = await html('c/test.entry');
    const play = body.match(/data-play="([^"]+)"/)![1]!;
    expect((await fetch(play)).status).toBe(200);
    const standalone = await fetch(`${s.gameUrl}test.entry/?mode=solo`);
    expect(standalone.url).toBe(`${s.gameUrl}test.entry/play%2520here.html?mode=solo`);
    expect(standalone.status).toBe(200);
    expect(play).toBe(`${s.gameUrl}${creation.releases[0]!.digest.replace(':', '-')}/play%2520here.html`);
    expect(body).toContain(`href="${play}"`);
  });

  it('clears listing fields when a release drops them, and keeps every release in the history', async () => {
    const game = await listed('test.owned-listing', { name: 'Owned', description: 'First.', categories: ['card'] }, 1);
    const key = join(dir, 'owner.pem');
    expect((await upload(s.url, game, key, { seq: 1 })).status).toBe(201);
    const listings = await Promise.all(['', 'games', 'category/card'].map(async (path) => {
      const response = await fetch(`${s.url}${path}`);
      expect(await response.text()).toContain('data-creation="test.owned-listing"');
      const headers = { 'if-none-match': response.headers.get('etag')! };
      expect((await fetch(`${s.url}${path}`, { headers })).status).toBe(304);
      return { path, headers };
    }));
    const { description: _d, categories: _c, screenshots: _s, source: _src, remix: _r, ...m } = JSON.parse(await readFile(join(game, 'kadrum.json'), 'utf8'));
    await writeFile(join(game, 'kadrum.json'), JSON.stringify({ ...m, version: '2.0.0' }));
    expect((await upload(s.url, game, key, { seq: 2 })).status).toBe(201);
    for (const { path, headers } of listings) {
      const response = await fetch(`${s.url}${path}`, { headers });
      expect(response.status).toBe(200);
      const body = await response.text();
      expect(body).not.toContain('First.');
      if (path === 'category/card') expect(body).not.toContain('data-creation="test.owned-listing"');
    }
    const c = s.store.creations.get('test.owned-listing')!;
    expect([c.description, c.categories, c.releases.at(-1)!.screenshots]).toEqual([undefined, undefined, undefined]);
    expect([c.source, c.license, c.remixAllowed]).toEqual([undefined, undefined, undefined]);
    const page = (await html('c/test.owned-listing')).body;
    expect(page).not.toContain('data-shot');
    const versions = [...page.matchAll(/<tr><td>([^<]+)/g)].map((x) => x[1]!.trim());
    expect(versions).toEqual(['2.0.0', '0.1.0']);
    expect(page).toContain(`/api/names/@${c.owner}/test.owned-listing`);
  });

  it('validates listing fields on games added by URL', async () => {
    const ok = await addCreation(s.store, { url: s.url, name: 'Linked', categories: ['word'], description: 'Elsewhere.' });
    expect(ok.creation).toMatchObject({ categories: ['word'], description: 'Elsewhere.' });
    await expect(addCreation(s.store, { url: s.url, name: 'Bad', categories: ['idle'] })).rejects.toThrow(/categories/);
    await expect(addCreation(s.store, { url: s.url, name: 'Bad', categories: ['word', 'word'] })).rejects.toThrow(/categories/);
    await expect(addCreation(s.store, { url: s.url, name: 'Bad', description: 'x'.repeat(161) })).rejects.toThrow(/description/);
    expect((await html('category/word')).body).toContain('data-creation="linked"');
  });
});
