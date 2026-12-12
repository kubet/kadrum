import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addCreation, metrics, startDirectory } from '../src/index.js';

const example = fileURLToPath(new URL('../../../examples/canvas-game', import.meta.url));

/** A copy of the example game under another id, so its name is unclaimed. */
async function gameCopy(id: string): Promise<string> {
  const { cp, readFile, writeFile } = await import('node:fs/promises');
  const dir = await mkdtemp(join(tmpdir(), 'kadrum-game-'));
  await cp(example, dir, { recursive: true });
  const m = JSON.parse(await readFile(join(dir, 'kadrum.json'), 'utf8'));
  await writeFile(join(dir, 'kadrum.json'), JSON.stringify({ ...m, id }));
  return dir;
}

/** Signs the export with the key in `keyFile` and uploads it; `tamper` edits the record after signing. */
async function upload(url: string, dir: string, keyFile: string, opts: { seq?: number; tamper?: (r: Record<string, unknown>) => void; headers?: Record<string, string> } = {}) {
  const { pack, digest, identity } = await import('@kadrum/cli');
  const m = JSON.parse(await (await import('node:fs/promises')).readFile(join(dir, 'kadrum.json'), 'utf8'));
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

describe('directory', () => {
  it('adds an exported build once per digest', async () => {
    const { creation } = await addCreation(d.store, { dir: example, creator: 'kadrum' });
    expect(creation).toMatchObject({ id: 'kadrum.example.dodge', kind: 'build', sdk: true, input: ['keyboard', 'touch'] });
    await addCreation(d.store, { dir: example, creator: 'kadrum' });
    expect(d.store.creations.get(creation.id)!.releases).toHaveLength(1);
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

  it('accepts a signed release uploaded as tar.gz; the key owns the name', async () => {
    const { verifyRelease } = await import('@kadrum/cli');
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
    expect((await upload(d.url, game, join(keys, 'other-creator.pem'), { seq: 4, headers: { 'x-kadrum-creator': 'Mallory' } })).status).toBe(403);
    expect(await creator()).toBe('Ana');
    await rm(game, { recursive: true, force: true });
  });

  it('serves the latest release at /<id>/ and every release at its digest', async () => {
    const { writeFile, readFile } = await import('node:fs/promises');
    const game = await gameCopy('test.latest');
    const key = join(keys, 'latest.pem');
    const first = (await (await upload(d.url, game, key, { seq: 1 })).json()).creation.releases[0].digest;
    await writeFile(join(game, 'index.html'), (await readFile(join(game, 'index.html'), 'utf8')).replace('<title>', '<title>v2 '));
    const second = (await (await upload(d.url, game, key, { seq: 2 })).json()).creation.releases[1].digest;
    const latest = await fetch(`${d.gameUrl}test.latest/index.html`);
    expect([latest.headers.get('x-kadrum-build'), latest.headers.get('cache-control')]).toEqual([second, 'no-cache']);
    expect(await latest.text()).toContain('<title>v2 ');
    const pinned = await fetch(`${d.gameUrl}${first.replace(':', '-')}/index.html`);
    expect(pinned.headers.get('cache-control')).toContain('immutable');
    expect(await pinned.text()).not.toContain('<title>v2 ');
    const bare = await fetch(`${d.gameUrl}test.latest`, { redirect: 'manual' });
    expect([bare.status, bare.headers.get('location')]).toEqual([301, '/test.latest/']);
    // Raw request: fetch would normalize the dots away before sending.
    const { request } = await import('node:http');
    const raw = (path: string) =>
      new Promise<number>((resolve) => request(new URL(d.gameUrl), { path }, (r) => (r.resume(), resolve(r.statusCode!))).end());
    expect([403, 404]).toContain(await raw('/test.latest/../../../../etc/passwd'));
    expect([403, 404]).toContain(await raw('/test.latest/%2e%2e/%2e%2e/%2e%2e/etc/passwd'));
    expect([403, 404]).toContain(await raw('/test.latest/..%2f..%2f..%2f..%2fetc%2fpasswd'));
    expect((await fetch(`${d.gameUrl}no.such.game/index.html`)).status).toBe(404);
    await rm(game, { recursive: true, force: true });
  });

  it('refuses unsigned, forged, mismatched, replayed and foreign releases', async () => {
    const { pack } = await import('@kadrum/cli');
    const game = await gameCopy('test.owned');
    const owner = join(keys, 'owner.pem');
    expect((await upload(d.url, game, owner, { seq: 100 })).status).toBe(201);
    expect((await fetch(`${d.url}api/releases`, { method: 'POST', body: await pack(game) })).status).toBe(401);
    expect((await upload(d.url, game, owner, { tamper: (r) => (r.version = '9.9.9') })).status).toBe(401);
    expect((await upload(d.url, game, owner, { tamper: (r) => (r.digest = 'sha256:' + '0'.repeat(64)) })).status).toBe(401);
    expect((await upload(d.url, game, owner, { seq: 100 })).status).toBe(409);
    expect((await upload(d.url, game, join(keys, 'intruder.pem'))).status).toBe(403);
    // Admin-added entries can't be claimed by a key.
    expect((await upload(d.url, example, join(keys, 'intruder.pem'))).status).toBe(403);
    // A signature over the right digest, but files that differ from it.
    const { writeFile } = await import('node:fs/promises');
    const { identity, digest } = await import('@kadrum/cli');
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
    expect((await fetch(d.url)).status).toBe(200);
    expect((await fetch(`${d.gameUrl}nope`)).status).toBe(404);
  });

  it('rejects an upload that fails kadrum check, and stores nothing', async () => {
    const { mkdir, writeFile, readdir } = await import('node:fs/promises');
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
    expect(page).toContain('data-play="https://play.example.com/kadrum.example.dodge/index.html"');
    expect(pub.gameUrl).toBe('https://play.example.com/');
    await pub.close();
    await rm(dir, { recursive: true, force: true });
  });
});
