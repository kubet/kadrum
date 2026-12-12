// Play probe: does the game, top-level, visibly respond to input? Screenshots at phone and desktop size.
import { serve } from '../packages/cli/dist/index.js';
import { chromium } from 'playwright-core';
import { join } from 'node:path';

export async function probe(dir, evidence) {
  const s = await serve(dir, 0);
  const browser = await chromium.launch().catch(() => chromium.launch({ channel: 'chrome' }));
  const result = { moved: false, shots: [] };
  try {
    for (const [label, viewport] of [['phone', { width: 390, height: 844 }], ['desktop', { width: 1280, height: 720 }]]) {
      const page = await browser.newPage({ viewport, hasTouch: label === 'phone' });
      await page.goto(s.url, { waitUntil: 'load' });
      await page.waitForTimeout(800);
      await page.screenshot({ path: join(evidence, `${label}-1-title.png`) });
      await page.mouse.click(viewport.width / 2, viewport.height / 2);
      await page.keyboard.press('Space');
      await page.waitForTimeout(600);
      const a = await page.screenshot({ path: join(evidence, `${label}-2-play.png`) });
      // Keep giving input, as a player would, then compare.
      for (let i = 0; i < 6; i++) {
        await page.keyboard.press(['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp'][i % 4]);
        await page.mouse.click(viewport.width * (0.3 + 0.1 * i), viewport.height * 0.6);
        await page.waitForTimeout(150);
      }
      const b = await page.screenshot({ path: join(evidence, `${label}-3-later.png`) });
      if (!a.equals(b)) result.moved = true;
      result.shots.push(label);
      await page.close();
    }
  } finally {
    await browser.close();
    await s.close();
  }
  return result;
}
