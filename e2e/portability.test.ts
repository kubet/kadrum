import type { Browser } from 'playwright-core';
import { afterAll, beforeAll, expect, it } from 'vitest';
// @ts-expect-error plain JS script
import { startDemo } from '../scripts/demo.mjs';
import { loadBrowser } from '../packages/cli/dist/browser.js';

let browser: Browser;
let demo: { url: string; gameUrl: string; close(): Promise<void> };

beforeAll(async () => {
  browser = await loadBrowser();
  demo = await startDemo();
});
afterAll(async () => {
  await browser?.close();
  await demo?.close();
});

it('runs the unchanged build in @kadrum/host and in the independent host', async () => {
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(demo.url);
  await page.waitForFunction(() => (window as any).demo.reference.includes('ready') && (window as any).demo.independent.includes('ready'));

  // Start play in the reference host's frame and see it reported.
  await page.frames()[1]!.locator('canvas').click();
  await page.waitForFunction(() => (window as any).demo.reference.includes('gameplay-start'));

  const seen = await page.evaluate(() => (window as any).demo);
  expect(seen.reference.slice(0, 3)).toEqual(['launch', 'hello', 'ready']);
  expect(seen.independent).toContain('call'); // storage lookup through the independent host
  expect(errors).toEqual([]);
});

it('runs the same build top-level with no host', async () => {
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(demo.gameUrl);
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(300);
  const lit = await page.evaluate(() => {
    const c = document.querySelector('canvas')!;
    return c.width > 0 && c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data.some((v, i) => i % 4 !== 3 && v > 40);
  });
  expect(lit).toBe(true);
  expect(errors).toEqual([]);
});
