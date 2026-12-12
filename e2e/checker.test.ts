import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { run } from '../packages/cli/dist/index.js';

it('measures hello and ready for an integrated build, with no errors', async () => {
  const r = await run({ dir: fileURLToPath(new URL('../examples/canvas-game', import.meta.url)) });
  expect(r.embedded.hello).not.toBeNull();
  expect(r.embedded.ready).not.toBeNull();
  expect(r.standalone.load).not.toBeNull();
  expect(r.diagnostics.filter((d) => d.severity !== 'info')).toEqual([]);
});

it('catches root-absolute paths that only break under a sub-path', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kadrum-e2e-'));
  await writeFile(join(dir, 'index.html'), '<!doctype html><script type="module" src="/game.js"></script>');
  await writeFile(join(dir, 'game.js'), 'document.title = "ok";');
  const r = await run({ dir, timeoutMs: 3000 });
  await rm(dir, { recursive: true, force: true });
  expect(r.diagnostics).toContainEqual(expect.objectContaining({ code: 'runtime.http-status', message: expect.stringContaining('/game.js returned 404') }));
  expect(r.embedded.hello).toBeNull();
});

it('kadrum new: a fresh game passes kadrum and pwa at runtime, from a clean folder', async () => {
  const { create, check } = await import('../packages/cli/dist/index.js');
  const dir = join(await mkdtemp(join(tmpdir(), 'kadrum-new-')), 'star-catch');
  await create(dir);
  const fixed = await check(dir, ['kadrum', 'pwa']);
  expect(fixed.diagnostics.filter((d) => d.severity !== 'info')).toEqual([]);
  const r = await run({ dir, play: true, pwa: true });
  expect(r.diagnostics.filter((d) => d.severity !== 'info')).toEqual([]);
  expect([r.embedded.gameplayStart, r.independent.gameplayStart].every((t) => t !== null)).toBe(true);
  expect(r.pwa).toMatchObject({ serviceWorker: true, installable: true, offlineFailed: [] });
  expect(r.pwa!.offlineLoad).not.toBeNull();
  await rm(dir, { recursive: true, force: true });
});
