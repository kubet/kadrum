import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addCreation, metrics, startDirectory } from '../src/index.js';

const example = fileURLToPath(new URL('../../../examples/canvas-game', import.meta.url));
let data: string;
let d: Awaited<ReturnType<typeof startDirectory>>;

beforeAll(async () => {
  data = await mkdtemp(join(tmpdir(), 'kadrum-dir-'));
  d = await startDirectory({ dataDir: data });
});
afterAll(async () => {
  await d.close();
  await rm(data, { recursive: true, force: true });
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

  it('accepts a release uploaded as tar.gz and re-checks it', async () => {
    const { pack } = await import('@kadrum/cli');
    const r = await fetch(`${d.url}api/releases`, { method: 'POST', headers: { 'content-type': 'application/gzip', 'x-kadrum-creator': 'kadrum' }, body: await pack(example) });
    expect(r.status).toBe(201);
    const body = await r.json();
    expect(body.creation.id).toBe('kadrum.example.dodge');
    expect(body.creation.releases).toHaveLength(1); // same digest as the build added from disk
    const bad = await fetch(`${d.url}api/releases`, { method: 'POST', body: 'not a tarball' });
    expect(bad.status).toBe(400);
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
    const { pack } = await import('@kadrum/cli');
    const body = await pack(example);
    expect((await fetch(`${locked.url}api/releases`, { method: 'POST', body })).status).toBe(401);
    expect((await fetch(`${locked.url}api/releases`, { method: 'POST', body, headers: { authorization: 'Bearer secret' } })).status).toBe(201);
    await locked.close();
    await rm(dir, { recursive: true, force: true });
  });
});
