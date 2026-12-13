import type { Browser } from 'playwright-core';

export async function loadBrowser(): Promise<Browser> {
  const channel = process.env.KADRUM_BROWSER;
  if (channel && channel !== 'chrome' && channel !== 'chromium') {
    throw new Error('Set KADRUM_BROWSER to chrome or chromium, or unset it for automatic selection.');
  }
  // Optional peer: static checks and icon generation work without a browser.
  const { chromium } = await import('playwright-core').catch(() => {
    throw new Error('Install the browser dependency alongside the CLI: npm install -D @kadrum/cli playwright-core');
  });
  // An explicit choice must not quietly substitute a different rendering backend.
  if (channel) {
    return chromium.launch({ channel }).catch((e: Error) => {
      throw new Error(`Could not launch KADRUM_BROWSER=${channel}. Install the selected browser or unset KADRUM_BROWSER.\n${e.message.split('\n')[0]}`);
    });
  }
  try {
    return await chromium.launch();
  } catch {
    return chromium.launch({ channel: 'chrome' }).catch((e: Error) => {
      throw new Error(`Could not launch Chromium or Chrome. Run: npx playwright-core install chromium\n${e.message.split('\n')[0]}`);
    });
  }
}
