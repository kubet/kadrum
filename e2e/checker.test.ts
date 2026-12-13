import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { check, create, run } from '../packages/cli/dist/index.js';

it('stops sending inputs to each host when play starts', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kadrum-viewport-'));
  try {
    await create(dir);
    await writeFile(join(dir, 'index.html'), `<!doctype html><script type="module">
      import { kadrum } from './kadrum.min.js';
      const k = kadrum();
      let playing = false;
      function start() {
        if (playing) throw new Error('unexpected input during play');
        playing = true;
        k.gameplayStart();
      }
      addEventListener('keydown', start);
      addEventListener('pointerdown', start);
      k.ready();
    </script>`);
    const result = await run({ dir, play: true });
    expect(result.embedded.gameplayStart).not.toBeNull();
    expect(result.independent.gameplayStart).not.toBeNull();
    expect(result.diagnostics).toEqual([]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

it('measures hello and ready for an integrated build, with no errors', async () => {
  const r = await run({ dir: fileURLToPath(new URL('../examples/canvas-game', import.meta.url)) });
  expect(r.embedded.hello).not.toBeNull();
  expect(r.embedded.ready).not.toBeNull();
  expect(r.standalone.load).not.toBeNull();
  expect(r.diagnostics.filter((d) => d.severity !== 'info')).toEqual([]);
});

it('catches root-absolute paths that only break under a sub-path', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kadrum-e2e-'));
  const entry = 'title #1.html';
  await writeFile(join(dir, entry), '<!doctype html><script type="module" src="/game.js"></script>');
  await writeFile(join(dir, 'game.js'), 'document.title = "ok";');
  const r = await run({ dir, entry, timeoutMs: 3000 });
  await rm(dir, { recursive: true, force: true });
  expect(r.diagnostics).toContainEqual(expect.objectContaining({ code: 'runtime.http-status', message: expect.stringContaining('/game.js returned 404') }));
  expect(r.diagnostics.filter((d) => d.code === 'runtime.http-status')).toHaveLength(3);
  expect(r.embedded.hello).toBeNull();
});

it.each(['canvas', '3d'] as const)('kadrum new: a fresh %s game passes kadrum and pwa at runtime, from a clean folder', async (template) => {
  const root = await mkdtemp(join(tmpdir(), 'kadrum-new-'));
  const dir = join(root, 'star-catch');
  const name = `Star's "Catch" & <Moon> $& \\ Sky`;
  await create(dir, { name, template });
  expect(await readFile(join(dir, 'index.html'), 'utf8')).toContain(`Star's "Catch" &amp; &lt;Moon&gt; $&amp; \\ Sky`);
  const fixed = await check(dir, ['kadrum', 'pwa']);
  expect(fixed.manifest?.name).toBe(name);
  expect(fixed.diagnostics.filter((d) => d.severity !== 'info')).toEqual([]);
  const r = await run({ dir, play: true, pwa: true });
  expect(r.diagnostics.filter((d) => d.severity !== 'info')).toEqual([]);
  expect([r.embedded.gameplayStart, r.independent.gameplayStart].every((t) => t !== null)).toBe(true);
  expect(r.pwa).toMatchObject({ serviceWorker: true, installable: true, offlineFailed: [] });
  expect(r.pwa!.offlineLoad).not.toBeNull();
  await rm(root, { recursive: true, force: true });
});

it('reports the checked entry and rejects an offline HTTP error even when the worker responds', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kadrum-offline-'));
  try {
    await writeFile(join(dir, 'kadrum.json'), JSON.stringify({ kadrum: 1, id: 'app', name: 'App', version: '1', entry: 'play.htm' }));
    await writeFile(join(dir, 'play.htm'), `<script>navigator.serviceWorker.register('./sw.js')</script>`);
    await writeFile(join(dir, 'sw.js'), `self.onfetch = e => e.respondWith(new Response('unavailable', {status: 503}));`);
    const bin = fileURLToPath(new URL('../packages/cli/dist/bin.js', import.meta.url));
    const result = await promisify(execFile)(process.execPath, [bin, 'report', dir, '--json', '--run', '--timeout', '3000'])
      .catch((e) => { if (e.code !== 1) throw e; return e; });
    const { runtime, unresolved } = JSON.parse(result.stdout);
    expect(runtime.gameUrl).toMatch(/\/play\.htm$/);
    expect(runtime.pwa).toMatchObject({ serviceWorker: true, offlineLoad: null, offlineFailed: [runtime.gameUrl] });
    expect(unresolved).toContainEqual(expect.objectContaining({ code: 'pwa.offline' }));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
