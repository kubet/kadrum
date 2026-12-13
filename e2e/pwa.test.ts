import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Browser } from 'playwright-core';
import { expect, it } from 'vitest';
import { loadBrowser } from '../packages/cli/dist/browser.js';
import { makePwa, serve } from '../packages/cli/dist/index.js';

it('boots the new game on the first online visit after a release and keeps it playable offline', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kadrum-pwa-'));
  const site = await serve(dir, 0, { 'cache-control': 'max-age=3600' }, '/games/arcade/');
  let browser: Browser | undefined;
  try {
    browser = await loadBrowser();
    const context = await browser.newContext();
    const writeGame = (version: number) => writeFile(join(dir, 'game.js'), `document.title += ':game${version}';`);
    const publish = async (version: number) => {
      await writeFile(join(dir, 'index.html'), `<!doctype html><title>html${version}</title>
        <script src="game.js"></script>
        ${version >= 2 ? '<script src="bonus.js"></script>' : ''}`);
      await writeGame(version);
      if (version >= 2) await writeFile(join(dir, 'bonus.js'), `document.title += ':bonus';`);
      await makePwa(dir);
    };

    const visit = async (offline: boolean, expected: string, keepOpen = false) => {
      await context.setOffline(offline);
      const page = await context.newPage();
      // A stale boot followed by an automatic reload must not count as a fresh launch.
      const navigations: string[] = [];
      page.on('framenavigated', (frame) => navigations.push(frame.url()));
      const response = await page.goto(site.url);
      expect(await page.title()).toBe(expected);
      if (offline) expect(response?.fromServiceWorker()).toBe(true);
      else await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
      if (!keepOpen) await page.close();
      expect(navigations).toEqual([site.url]);
      return page;
    };

    await publish(1);
    await visit(false, 'html1:game1');
    const playing = await visit(true, 'html1:game1', true);
    await publish(2);
    await visit(false, 'html2:game2:bonus');
    await visit(true, 'html2:game2:bonus');
    // A lazy level request from the still-running first release must not mix builds.
    expect(await playing.evaluate(() => fetch('game.js').then((r) => r.text()))).toContain(':game1');
    await playing.close();

    // A partial deployment can return 200 for every file but still serve the previous game script.
    await publish(3);
    await writeGame(2);
    await visit(false, 'html2:game2:bonus');
    await visit(true, 'html2:game2:bonus');
  } finally {
    await browser?.close();
    await site.close();
    await rm(dir, { recursive: true, force: true });
  }
});
