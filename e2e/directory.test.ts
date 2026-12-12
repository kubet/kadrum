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
  await page.click('.card[data-creation="kadrum.example.dodge"] .card-title a');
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

it('store: hero Play starts the game, the gallery works from the keyboard, categories link to their page', async () => {
  const { mkdtemp, cp, mkdir, readFile, writeFile } = await import('node:fs/promises');
  const { encodePng } = await import('../packages/cli/dist/index.js');
  const game = await mkdtemp(join(tmpdir(), 'kadrum-e2e-store-'));
  await cp(here('../examples/canvas-game'), game, { recursive: true });
  await mkdir(join(game, 'screenshots'));
  const shots = ['screenshots/1.png', 'screenshots/2.png'];
  for (const [i, path] of shots.entries()) await writeFile(join(game, path), encodePng(64, 36, new Uint8Array(64 * 36 * 4).fill(60 + 120 * i)));
  const m = JSON.parse(await readFile(join(game, 'kadrum.json'), 'utf8'));
  await writeFile(join(game, 'kadrum.json'), JSON.stringify({ ...m, id: 'e2e.store', name: 'Store Game', description: 'Featured in the e2e test.', categories: ['arcade'], screenshots: shots }));
  await publishDirectory(game, { url: d.url, creator: 'e2e', keyFile: join(game, '..', 'e2e-store-key.pem') });

  const page = await browser.newPage();
  await page.goto(d.url);
  const cover = page.locator('.feature-media img');
  await expect.poll(() => cover.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(64);
  expect(await cover.getAttribute('src')).toMatch(/\/sha256-[0-9a-f]{64}\/screenshots\/1\.png$/);
  await page.click('.feature .button.primary');
  await page.waitForURL(`${d.url}c/e2e.store`);
  await page.frameLocator('iframe').locator('canvas').waitFor();

  await page.goto(`${d.url}c/e2e.store`);
  const first = page.locator('a[data-shot]').first();
  await first.focus();
  await page.keyboard.press('Enter');
  const dialog = page.locator('dialog[data-lightbox]');
  await expect.poll(() => dialog.evaluate((el: HTMLDialogElement) => el.open)).toBe(true);
  const image = dialog.locator('[data-lightbox-image]');
  expect(await image.getAttribute('src')).toMatch(/screenshots\/1\.png$/);
  await page.keyboard.press('ArrowRight');
  expect(await image.getAttribute('src')).toMatch(/screenshots\/2\.png$/);
  expect(await dialog.locator('[data-shot-count]').textContent()).toBe('2 / 2');
  await page.keyboard.press('Escape');
  await expect.poll(() => dialog.evaluate((el: HTMLDialogElement) => el.open)).toBe(false);
  expect(await first.evaluate((el) => el === document.activeElement)).toBe(true);

  await page.click('.game-head a.tag');
  await page.waitForURL(`${d.url}category/arcade`);
  expect(await page.locator('.card[data-creation="e2e.store"]').count()).toBe(1);
});
