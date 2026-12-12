import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import type { Browser, Page } from 'playwright-core';
import type { Diagnostic } from './check.js';
import { serve } from './serve.js';

export interface RunOptions {
  /** Export folder to serve locally. Ignored when `url` is set. */
  dir?: string;
  entry?: string;
  /** Test a deployed build instead: headers and MIME types then come from the real server. */
  url?: string;
  timeoutMs?: number;
}

export interface RunResult {
  gameUrl: string;
  embedded: { hello: number | null; ready: number | null; gameplayStart: number | null };
  standalone: { load: number | null };
  diagnostics: Diagnostic[];
}

const EXPECTED_MIME: [RegExp, RegExp, string][] = [
  [/\.wasm$/i, /^application\/wasm/, 'application/wasm'],
  [/\.m?js$/i, /javascript|ecmascript/, 'text/javascript'],
  [/\.css$/i, /^text\/css/, 'text/css'],
  [/\.json$/i, /json/, 'application/json'],
];

async function loadBrowser(): Promise<Browser> {
  let pw: typeof import('playwright-core');
  try {
    pw = await import('playwright-core');
  } catch {
    throw new Error('Runtime checks need playwright-core: `npm i -D playwright-core && npx playwright-core install chromium`.');
  }
  try {
    return await pw.chromium.launch();
  } catch {
    return pw.chromium.launch({ channel: 'chrome' });
  }
}

/** Minimal page that embeds the game with @kadrum/host from a different origin than the game. */
async function harness(gameUrl: string) {
  const hostJs = await readFile(fileURLToPath(import.meta.resolve('@kadrum/host/min')));
  const html = `<!doctype html><meta charset="utf-8"><title>kadrum check</title>
<style>html,body{margin:0;height:100%;background:#000}iframe{border:0;width:100%;height:100%}</style>
<script type="module">
import { mount } from './host.js';
const store = new Map();
window.__kadrum = { timeline: [] };
mount(document.body, {
  src: ${JSON.stringify(gameUrl)},
  name: 'kadrum-check',
  onTimeline: (e) => window.__kadrum.timeline.push(e),
  providers: { storage: { get: (k) => store.get(k) ?? null, set: (k, v) => void store.set(k, v), remove: (k) => void store.delete(k) } },
});
</script>`;
  const server = createServer((req, res) => {
    if (req.url === '/host.js') return void res.writeHead(200, { 'content-type': 'text/javascript' }).end(hostJs);
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(html);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  // localhost vs 127.0.0.1 keeps host and game on different origins.
  return { url: `http://localhost:${(server.address() as AddressInfo).port}/`, close: () => server.close() };
}

function watch(page: Page, origin: string, add: (d: Diagnostic) => void, prefix: string) {
  page.on('pageerror', (e) => add({ code: 'runtime.error', severity: 'error', message: `${prefix}: uncaught ${e.message}`, evidence: e.stack?.split('\n')[1]?.trim() ?? '' }));
  page.on('console', (m) => {
    // Resource failures are reported with their URL by the request handlers below.
    if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) {
      add({ code: 'runtime.console-error', severity: 'warning', message: `${prefix}: ${m.text()}` });
    }
  });
  page.on('requestfailed', (r) => {
    const error = r.failure()?.errorText ?? 'failed';
    if (error === 'net::ERR_ABORTED') return; // follows a 4xx already reported, or a cancelled load
    const url = r.url();
    if (url.startsWith(origin)) add({ code: 'runtime.request-failed', severity: 'error', message: `${prefix}: ${url.slice(origin.length - 1)} failed (${error}).` });
    else if (/^https?:/.test(url)) add({ code: 'runtime.external-failed', severity: 'warning', message: `${prefix}: ${url} failed (${error}).`, fix: 'Bundle the resource or fix the external URL.' });
  });
  page.on('response', async (r) => {
    const url = r.url();
    if (!url.startsWith(origin)) return;
    const path = new URL(url).pathname;
    if (r.status() >= 400) {
      add({ code: 'runtime.http-status', severity: 'error', message: `${prefix}: ${path} returned ${r.status()}.`, fix: 'Check the path and that the build copies this file.' });
      return;
    }
    const type = (await r.headerValue('content-type')) ?? '';
    for (const [ext, ok, want] of EXPECTED_MIME) {
      if (ext.test(path) && !ok.test(type)) {
        add({ code: 'runtime.mime', severity: 'error', message: `${prefix}: ${path} served as "${type || 'none'}", expected ${want}.`, fix: `Configure the server to send Content-Type: ${want} for this extension.` });
      }
    }
  });
}

export async function run(options: RunOptions): Promise<RunResult> {
  const timeout = options.timeoutMs ?? 15000;
  const diagnostics: Diagnostic[] = [];
  const seen = new Set<string>();
  const add = (d: Diagnostic) => {
    const key = `${d.code}\0${d.message}`;
    if (seen.has(key)) return;
    seen.add(key);
    diagnostics.push(d);
  };

  // Served under a sub-path, as portals and the directory do, so root-absolute URLs fail here too.
  const local = options.url ? null : await serve(options.dir!, 0, {}, '/kadrum-check/');
  const gameUrl = options.url ?? new URL(options.entry ?? 'index.html', local!.url).href;
  const origin = new URL(gameUrl).origin + '/';
  const host = await harness(gameUrl);
  const browser = await loadBrowser();
  const result: RunResult = { gameUrl, embedded: { hello: null, ready: null, gameplayStart: null }, standalone: { load: null }, diagnostics };

  try {
    // Embedded in the reference host
    const page = await browser.newPage();
    watch(page, origin, add, 'embedded');
    page.on('response', async (r) => {
      if (r.url() !== gameUrl) return;
      const xfo = (await r.headerValue('x-frame-options')) ?? '';
      const csp = (await r.headerValue('content-security-policy')) ?? '';
      if (/deny|sameorigin/i.test(xfo) || /frame-ancestors\s+('none'|'self')/i.test(csp)) {
        add({ code: 'runtime.embed-blocked', severity: 'error', message: `Server forbids embedding (${xfo ? `X-Frame-Options: ${xfo}` : 'CSP frame-ancestors'}).`, fix: 'Allow the host origin in CSP frame-ancestors and drop X-Frame-Options.' });
      }
    });
    await page.goto(host.url);
    const stage = (name: string) =>
      page.waitForFunction((n) => (globalThis as any).__kadrum.timeline.find((e: any) => e.stage === n)?.t ?? null, name, { timeout }).then(
        (h) => h.jsonValue() as Promise<number>,
        () => null,
      );
    result.embedded.hello = await stage('hello');
    result.embedded.ready = result.embedded.hello === null ? null : await stage('ready');
    await page.waitForTimeout(1000);
    const timeline: { stage: string; t: number; data?: any }[] = await page.evaluate(() => (globalThis as any).__kadrum.timeline);
    result.embedded.gameplayStart = timeline.find((e) => e.stage === 'gameplay-start')?.t ?? null;
    for (const e of timeline.filter((e) => e.stage === 'error')) {
      add({ code: `runtime.game-error`, severity: e.data?.code === 'capability_missing' ? 'warning' : 'error', message: `Game reported ${e.data?.code}: ${e.data?.message}` });
    }
    if (result.embedded.hello === null) {
      add({ code: 'runtime.no-hello', severity: 'info', message: `No Kadrum hello within ${timeout} ms. Without the SDK, readiness is unknown to hosts.` });
    } else if (result.embedded.ready === null) {
      add({ code: 'runtime.not-ready', severity: 'warning', message: `Hello received but no ready() within ${timeout} ms.`, fix: 'Call ready() once the game accepts input.' });
    }
    await page.close();

    // Standalone, top-level
    const solo = await browser.newPage();
    watch(solo, origin, add, 'standalone');
    const t0 = Date.now();
    const loaded = await solo.goto(gameUrl, { waitUntil: 'load', timeout }).then(() => true, () => false);
    result.standalone.load = loaded ? Date.now() - t0 : null;
    if (!loaded) add({ code: 'runtime.standalone-timeout', severity: 'error', message: `Standalone load did not finish within ${timeout} ms.` });
    await solo.waitForTimeout(1000);
  } finally {
    await browser.close();
    host.close();
    await local?.close();
  }
  return result;
}
