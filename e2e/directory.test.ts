import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Browser } from 'playwright-core';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { loadBrowser as launch } from '../packages/cli/dist/browser.js';
import { encodePng, makePwa, publishDirectory } from '../packages/cli/dist/index.js';
import { addCreation, metrics, startDirectory } from '../packages/directory/dist/index.js';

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
  const requested = new Set<string>();
  page.context().on('request', (request) => requested.add(request.url()));
  await page.goto(d.url);
  expect(requested.has(`${d.url}assets/game.js`)).toBe(false);
  await page.locator('.card[data-creation="kadrum.example.dodge"]').first().click();
  await page.waitForLoadState();
  expect(requested.has(`${d.url}assets/game.js`)).toBe(true);
  await page.click('[data-launch]');
  // The canvas exists before game.js runs; after the frame's load event the module has run and listens for input.
  const game = await (await page.waitForSelector('iframe')).contentFrame();
  await game!.waitForLoadState('load');
  const started = page.evaluate(() => {
    const { promise, resolve } = Promise.withResolvers<void>();
    addEventListener('message', (e) => { if (e.data?.type === 'gameplay-start') resolve(); });
    return promise;
  });
  await game!.locator('canvas').click();
  await started;
  await page.goto('about:blank'); // pagehide flushes queued events
  await expect.poll(() => metrics(d.store.creations.get('kadrum.example.dodge')!, d.store.events).overall.stages['gameplay-start'], { timeout: 10_000 }).toBe(1);

  const m = metrics(d.store.creations.get('kadrum.example.dodge')!, d.store.events);
  expect(m.overall.n).toBe(1);
  expect(m.overall.stages).toMatchObject({ impression: 1, launch: 1, loaded: 1, interactive: 1, 'gameplay-start': 1, outbound: null });
  expect(m.launchToInteractive.n).toBe(1);
  expect(d.store.events.filter((e) => e.c === 'kadrum.example.dodge' && e.stage === 'impression')).toHaveLength(1);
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
  const game = join(data, 'published');
  await cp(here('../examples/canvas-game'), game, { recursive: true });
  const m = JSON.parse(await readFile(join(game, 'kadrum.json'), 'utf8'));
  await writeFile(join(game, 'kadrum.json'), JSON.stringify({ ...m, id: 'e2e.published' }));
  const r = await publishDirectory(game, { url: d.url, creator: 'e2e', keyFile: join(data, 'published-key.pem') });
  expect(r.url).toBe(`${d.url}c/e2e.published`);
  expect(r.address).toMatch(/^@[\w-]{43}\/e2e\.published$/);
  const page = await browser.newPage();
  await page.addInitScript(() => {
    Object.defineProperty(window, 'sessionStorage', { get() { throw new DOMException('Storage denied', 'SecurityError'); } });
  });
  await page.goto(r.url);
  await page.click('[data-launch]');
  await expect.poll(() => page.frames().length).toBeGreaterThan(1);
  await page.frameLocator('iframe').locator('canvas').waitFor();
});

it('plays the release on the listing on the first visit and reopens it offline', async () => {
  const game = join(data, 'updates');
  await cp(here('../examples/canvas-game'), game, { recursive: true });
  const manifest = join(game, 'kadrum.json');
  const m = JSON.parse(await readFile(manifest, 'utf8'));
  const script = await readFile(join(game, 'game.js'), 'utf8');
  const publish = async (version: string) => {
    await writeFile(manifest, JSON.stringify({ ...m, id: 'e2e.updates', version }));
    await writeFile(join(game, 'game.js'), `${script}\ndocument.title = '${version}';`);
    await makePwa(game);
    return publishDirectory(game, { url: d.url, keyFile: join(data, 'updates.pem') });
  };
  const page = await browser.newPage();
  await page.goto(d.url);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const play = async (version: string) => {
    await page.goto(`${d.url}c/e2e.updates#play`);
    const frame = await (await page.waitForSelector('iframe')).contentFrame();
    await frame!.waitForLoadState('load');
    expect(await frame!.title()).toBe(version);
    await frame!.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await page.goto('about:blank');
  };
  await publish('1.0.0');
  await play('1.0.0');
  await publish('2.0.0');
  await play('2.0.0');
  await page.context().setOffline(true);
  await play('2.0.0');
  await page.close();
});

it('opens an uncached game after the first navigation connection drops', async () => {
  const page = await browser.newPage();
  await page.goto(d.url);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const url = `${d.url}c/kadrum.example.dodge`;
  // Intercept the worker's first network request, not the page navigation.
  let dropped = false;
  await page.context().route(url, (route) => {
    dropped = true;
    return route.abort('connectionreset');
  }, { times: 1 });
  const response = await page.goto(url);
  expect(dropped).toBe(true);
  expect(response?.status()).toBe(200);
  expect(await page.locator('[data-launch]').innerText()).toBe('Play');
  await page.close();
});

it('store: hero Play starts the game, and category pages and the gallery work offline', async () => {
  const game = join(data, 'store');
  await cp(here('../examples/canvas-game'), game, { recursive: true });
  await mkdir(join(game, 'screenshots'));
  const shots = ['screenshots/1.png', 'screenshots/2.png'];
  for (const [i, path] of shots.entries()) await writeFile(join(game, path), encodePng(64, 36, new Uint8Array(64 * 36 * 4).fill(60 + 120 * i)));
  const m = JSON.parse(await readFile(join(game, 'kadrum.json'), 'utf8'));
  await writeFile(join(game, 'kadrum.json'), JSON.stringify({ ...m, id: 'e2e.store', name: 'Store Game', description: 'Featured in the e2e test.', categories: ['arcade'], screenshots: shots }));
  await publishDirectory(game, { url: d.url, creator: 'e2e', keyFile: join(data, 'store-key.pem') });

  const page = await browser.newPage();
  await page.goto(d.url);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const cover = page.locator('.feature-media img');
  await expect.poll(() => cover.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(64);
  expect(await cover.getAttribute('src')).toMatch(/\/sha256-[0-9a-f]{64}\/screenshots\/1\.png$/);
  await page.click('.feature .button.primary');
  await page.waitForURL(`${d.url}c/e2e.store#play`);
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
  const card = page.locator('.card[data-creation="e2e.store"]');
  expect(await card.count()).toBe(1);

  // The directory caches visited pages and their UI, not the game origin.
  const size = await card.boundingBox();
  await page.context().setOffline(true);
  await page.reload();
  expect(await card.boundingBox()).toEqual(size);
  await card.click();
  await page.waitForURL(`${d.url}c/e2e.store`);
  await first.click();
  await expect.poll(() => dialog.evaluate((el: HTMLDialogElement) => el.open)).toBe(true);
  await page.close();
});

it('searches the entire catalog from another category and clears with Escape', async () => {
  const page = await browser.newPage();
  await page.goto(`${d.url}category/word`);
  await page.keyboard.press('/');
  await page.keyboard.type('DODGE casual');
  const found = page.locator('#results a[href="/c/kadrum.example.dodge"]');
  await found.waitFor();
  expect(await found.locator('strong').innerText()).toBe('Dodge');
  await page.getByRole('searchbox').fill('<not a game>');
  await page.getByText('No games match this search.').waitFor();
  await page.keyboard.press('Escape');
  expect(await page.getByText('No word games yet.').isVisible()).toBe(true);
  await page.close();
});

it('keeps confirmed plays locally, most recent first, and continues without duplicating games', async () => {
  const copy = join(data, 'second');
  await cp(here('../examples/canvas-game'), copy, { recursive: true });
  const manifest = JSON.parse(await readFile(join(copy, 'kadrum.json'), 'utf8'));
  await writeFile(join(copy, 'kadrum.json'), JSON.stringify({ ...manifest, id: 'e2e.second', name: 'Second' }));
  await addCreation(d.store, { dir: copy });
  const page = await browser.newPage();
  const url = `${d.url}library`;
  await page.goto(`${d.url}c/kadrum.example.dodge#play`);
  await page.frameLocator('iframe').locator('canvas').waitFor();
  await page.getByRole('button', { name: 'Back' }).click();
  await page.locator('iframe').waitFor({ state: 'detached' });
  await page.getByRole('link', { name: 'Library' }).click();
  await page.getByText('Games that report play on this device appear here.').waitFor();
  for (const id of ['kadrum.example.dodge', 'e2e.second', 'kadrum.example.dodge']) {
    await page.goto(`${d.url}c/${id}#play`);
    const frame = await (await page.waitForSelector('iframe')).contentFrame();
    await frame!.waitForLoadState('load');
    await frame!.locator('canvas').click();
    await page.waitForFunction((id) => JSON.parse(localStorage.getItem('kadrum.played') ?? '[]')[0] === id, id);
  }
  await page.goto(url);
  const resume = page.getByRole('link', { name: 'Continue' });
  await resume.waitFor();
  expect(await page.locator('#library .card strong').allTextContents()).toEqual(['Dodge', 'Second']);
  await resume.click();
  await page.frameLocator('iframe').locator('canvas').waitFor();
  expect(page.url()).toBe(`${d.url}c/kadrum.example.dodge#play`);
  await page.close();
  const other = await browser.newPage();
  await other.goto(url);
  await other.getByText('Games that report play on this device appear here.').waitFor();
  await other.close();
});
