import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Browser } from 'playwright-core';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { publishDirectory } from '../packages/cli/dist/index.js';
import { addCreation, metrics, startDirectory } from '../packages/directory/dist/index.js';
import { launch } from './browser.js';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
let browser: Browser;
let data: string;
let d: Awaited<ReturnType<typeof startDirectory>>;

beforeAll(async () => {
  browser = await launch();
  data = await mkdtemp(join(tmpdir(), 'kadrum-e2e-'));
  d = await startDirectory({ dataDir: join(data, 'dir') });
  await addCreation(d.store, { dir: here('../examples/canvas-game'), creator: 'e2e' });
  const mp = join(data, 'mp-game');
  await cp(here('fixtures/mp-game'), mp, { recursive: true });
  await cp(here('../packages/sdk/dist/kadrum.min.js'), join(mp, 'kadrum.min.js'));
  await addCreation(d.store, { dir: mp, creator: 'e2e' });
});
afterAll(async () => {
  await browser?.close();
  await d?.close();
  await rm(data, { recursive: true, force: true });
});

it('records one visit from listing impression to gameplay', async () => {
  const page = await browser.newPage();
  await page.goto(d.url);
  await page.click('a.card[data-creation="kadrum.example.dodge"]');
  await page.click('[data-launch]');
  // The canvas exists before game.js runs; after the frame's load event the module has run and listens for input.
  const game = await (await page.waitForSelector('iframe')).contentFrame();
  await game!.waitForLoadState('load');
  await game!.locator('canvas').click();
  await page.waitForTimeout(1000);
  await page.goto(d.url); // pagehide flushes queued events
  await expect.poll(() => metrics(d.store.creations.get('kadrum.example.dodge')!, d.store.events).overall.stages['gameplay-start']).toBe(1);

  const m = metrics(d.store.creations.get('kadrum.example.dodge')!, d.store.events);
  expect(m.overall.n).toBe(1);
  expect(m.overall.stages).toMatchObject({ impression: 1, launch: 1, loaded: 1, interactive: 1, 'gameplay-start': 1, outbound: null });
  expect(m.launchToInteractive.n).toBe(1);
});

it('lets a game advertise a session through the host capability', async () => {
  const page = await browser.newPage();
  await page.goto(`${d.url}c/e2e.mp`);
  await page.click('[data-launch]');
  await expect.poll(() => d.registry.list({ game: 'e2e.mp', compat: '1' }).length).toBe(1);
  expect(d.registry.list({ game: 'e2e.mp', compat: '1' })[0]).toMatchObject({ join: 'room-e2e', provider: 'webrtc' });

  const other = await browser.newPage();
  await other.goto(`${d.url}c/e2e.mp`);
  expect(await other.textContent('body')).toContain('1 open');
});

it('publishes over HTTP with kadrum publish --directory, then plays the uploaded build', async () => {
  const { mkdtemp, cp, readFile, writeFile } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const game = await mkdtemp(join(tmpdir(), 'kadrum-e2e-game-'));
  await cp(here('../examples/canvas-game'), game, { recursive: true });
  const m = JSON.parse(await readFile(join(game, 'kadrum.json'), 'utf8'));
  await writeFile(join(game, 'kadrum.json'), JSON.stringify({ ...m, id: 'e2e.published' }));
  const r = await publishDirectory(game, { url: d.url, creator: 'e2e', keyFile: join(game, '..', `${m.id}-key.pem`) });
  expect(r.url).toBe(`${d.url}c/e2e.published`);
  expect(r.address).toMatch(/^@[\w-]{43}\/e2e\.published$/);
  const page = await browser.newPage();
  await page.goto(r.url);
  await page.click('[data-launch]');
  await expect.poll(() => page.frames().length).toBeGreaterThan(1);
  await page.frameLocator('iframe').locator('canvas').waitFor();
});
