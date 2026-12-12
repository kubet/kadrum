import type { Browser } from 'playwright-core';

export async function loadBrowser(): Promise<Browser> {
  // Optional peer: static checks and icon generation work without a browser.
  const { chromium } = await import('playwright-core').catch(() => {
    throw new Error('Install the browser dependency alongside the CLI: npm install -D @kadrum/cli playwright-core');
  });
  try {
    return await chromium.launch();
  } catch {
    return chromium.launch({ channel: 'chrome' }).catch((e: Error) => {
      throw new Error(`Could not launch Chromium or Chrome. Run: npx playwright-core install chromium\n${e.message.split('\n')[0]}`);
    });
  }
}
