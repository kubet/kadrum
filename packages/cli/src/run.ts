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
  /** After ready, send generic input (click, Space, Enter, arrows) and wait for gameplay-start. */
  play?: boolean;
  /** Check installability and an offline start (profile "pwa"). */
  pwa?: boolean;
}

export interface Startup {
  hello: number | null;
  ready: number | null;
  gameplayStart: number | null;
}

export interface RunResult {
  gameUrl: string;
  /** Inside @kadrum/host. */
  embedded: Startup;
  /** Inside the independent host (conformance/independent-host), written from the spec alone. */
  independent: Startup;
  standalone: { load: number | null };
  /** Profile "pwa": service worker active, Chromium's installability verdict, offline reload. */
  pwa?: { serviceWorker: boolean; installable: boolean | null; offlineLoad: number | null; offlineFailed: string[] };
  /** Every URL on another origin than the game's that the build requested, in any run. */
  external: string[];
  diagnostics: Diagnostic[];
}

const EXPECTED_MIME: [RegExp, RegExp, string][] = [
  [/\.wasm$/i, /^application\/wasm/, 'application/wasm'],
  [/\.m?js$/i, /javascript|ecmascript/, 'text/javascript'],
  [/\.css$/i, /^text\/css/, 'text/css'],
  [/\.json$/i, /json/, 'application/json'],
];

export async function loadBrowser(): Promise<Browser> {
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

const STORAGE = `const store = new Map();
const storage = { get: (k) => store.get(k) ?? null, set: (k, v) => void store.set(k, v), remove: (k) => void store.delete(k) };`;

/**
 * Two host pages on a different origin than the game, both recording a timeline in window.__kadrum:
 *   /             @kadrum/host
 *   /independent  conformance/independent-host
 */
export async function harness(gameUrl: string) {
  const js = {
    '/host.js': await readFile(fileURLToPath(import.meta.resolve('@kadrum/host/min'))),
    '/independent.js': await readFile(fileURLToPath(new URL('./independent-host.js', import.meta.url))),
  };
  const src = JSON.stringify(gameUrl);
  const head = `<!doctype html><meta charset="utf-8"><title>kadrum check</title>
<style>html,body{margin:0;height:100%;background:#000}iframe{border:0;width:100%;height:100%}</style>`;
  const reference = `${head}<script type="module">
import { mount } from './host.js';
${STORAGE}
window.__kadrum = { timeline: [] };
mount(document.body, { src: ${src}, name: 'kadrum-check', providers: { storage }, onTimeline: (e) => window.__kadrum.timeline.push(e) });
</script>`;
  const independent = `${head}<script type="module">
import { connect } from './independent.js';
${STORAGE}
const t0 = performance.now();
window.__kadrum = { timeline: [{ stage: 'launch', t: 0 }] };
const frame = document.createElement('iframe');
frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-pointer-lock allow-forms');
const origin = new URL(${src}).origin;
connect({
  send: (m) => frame.contentWindow && frame.contentWindow.postMessage(m, origin),
  listen(fn) {
    addEventListener('message', (e) => {
      if (e.source !== frame.contentWindow || e.origin !== origin) return;
      if (e.data && typeof e.data.type === 'string') window.__kadrum.timeline.push({ stage: e.data.type, t: performance.now() - t0, data: e.data.error });
      fn(e.data);
    });
    return () => {};
  },
}, { providers: { storage } });
frame.src = ${src};
document.body.append(frame);
</script>`;
  const server = createServer((req, res) => {
    const file = js[req.url as keyof typeof js];
    if (file) return void res.writeHead(200, { 'content-type': 'text/javascript' }).end(file);
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(req.url === '/independent' ? independent : reference);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  // localhost vs 127.0.0.1 keeps host and game on different origins.
  const base = `http://localhost:${(server.address() as AddressInfo).port}/`;
  return { reference: base, independent: `${base}independent`, close: () => server.close() };
}

function watch(page: Page, origin: string, add: (d: Diagnostic) => void, prefix: string, external: Set<string>, hostOrigin: string) {
  page.on('request', (r) => {
    const url = r.url();
    if (/^https?:/.test(url) && !url.startsWith(origin) && !url.startsWith(hostOrigin)) external.add(url.split(/[?#]/)[0]!);
  });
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

type Entry = { stage: string; t: number; data?: { code?: string; message?: string } };

const PLAY_KEYS = ['Space', 'Enter', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'ArrowDown'];

/** Time of the first timeline entry `name` in a harness page, or null if none arrives within `ms`. */
export const stageAt = (page: Page, name: string, ms: number) =>
  page
    .waitForFunction((n) => (globalThis as any).__kadrum.timeline.find((e: Entry) => e.stage === n)?.t ?? null, name, { timeout: ms })
    .then((h) => h.jsonValue() as Promise<number>, () => null);

/** Generic input, as `--play` sends it: a visible start/play control if the game has one, the centre, then common keys. */
export async function playInput(page: Page, gameUrl: string) {
  const frame = page.frames().find((f) => f.url().startsWith(gameUrl.split('#')[0]!));
  const start = frame?.getByText(/^\s*(click|tap|press)?\s*(to\s+)?(start|play|begin|continue)\b/i).first();
  if (start && (await start.isVisible().catch(() => false))) await start.click({ timeout: 1000 }).catch(() => {});
  const { width, height } = page.viewportSize() ?? { width: 1280, height: 720 };
  await page.mouse.click(width / 2, height / 2);
  for (const key of PLAY_KEYS) await page.keyboard.press(key);
}

interface EmbedOptions {
  timeout: number;
  play: boolean;
  add: (d: Diagnostic) => void;
  prefix: string;
  external: Set<string>;
}

async function embed(browser: Browser, url: string, gameUrl: string, origin: string, o: EmbedOptions) {
  const { timeout, add, prefix } = o;
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  watch(page, origin, add, prefix, o.external, new URL(url).origin + '/');
  page.on('response', async (r) => {
    if (r.url() !== gameUrl) return;
    const xfo = (await r.headerValue('x-frame-options')) ?? '';
    const csp = (await r.headerValue('content-security-policy')) ?? '';
    if (/deny|sameorigin/i.test(xfo) || /frame-ancestors\s+('none'|'self')/i.test(csp)) {
      add({ code: 'runtime.embed-blocked', severity: 'error', message: `Server forbids embedding (${xfo ? `X-Frame-Options: ${xfo}` : 'CSP frame-ancestors'}).`, fix: 'Allow the host origin in CSP frame-ancestors and drop X-Frame-Options.' });
    }
  });
  await page.goto(url);
  const hello = await stageAt(page, 'hello', timeout);
  const ready = hello === null ? null : await stageAt(page, 'ready', timeout);
  if (o.play && ready !== null) {
    for (let i = 0; i < 6; i++) {
      await playInput(page, gameUrl);
      if ((await stageAt(page, 'gameplay-start', 500)) !== null) break;
    }
  }
  await page.waitForTimeout(1000);
  const timeline: Entry[] = await page.evaluate(() => (globalThis as any).__kadrum.timeline);
  await page.close();
  for (const e of timeline.filter((e) => e.stage === 'error')) {
    add({ code: 'runtime.game-error', severity: e.data?.code === 'capability_missing' ? 'warning' : 'error', message: `${prefix}: game reported ${e.data?.code}: ${e.data?.message}` });
  }
  return { hello, ready, gameplayStart: timeline.find((e) => e.stage === 'gameplay-start')?.t ?? null };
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
  const hosts = await harness(gameUrl);
  const browser = await loadBrowser();
  const result: RunResult = {
    gameUrl,
    embedded: { hello: null, ready: null, gameplayStart: null },
    independent: { hello: null, ready: null, gameplayStart: null },
    standalone: { load: null },
    external: [],
    diagnostics,
  };
  const external = new Set<string>();
  const play = !!options.play;

  try {
    result.embedded = await embed(browser, hosts.reference, gameUrl, origin, { timeout, play, add, prefix: 'embedded', external });
    // Without a handshake in the reference host there is nothing to compare; don't wait the full timeout twice.
    const second = result.embedded.hello === null ? Math.min(timeout, 2000) : timeout;
    result.independent = await embed(browser, hosts.independent, gameUrl, origin, { timeout: second, play, add, prefix: 'independent host', external });

    if (result.embedded.hello === null) {
      add({ code: 'runtime.no-hello', severity: 'info', message: `No Kadrum hello within ${timeout} ms. Without the SDK, readiness is unknown to hosts.` });
    } else if (result.embedded.ready === null) {
      add({ code: 'runtime.not-ready', severity: 'warning', message: `Hello received but no ready() within ${timeout} ms.`, fix: 'Call ready() once the game accepts input.' });
    }
    if (play && result.embedded.ready !== null && result.embedded.gameplayStart === null) {
      add({ code: 'runtime.no-gameplay', severity: 'warning', message: 'Generic input (click, Space, Enter, arrows) did not reach gameplay-start.', fix: 'Call gameplayStart() when active play begins; if play needs other input, verify it by hand.' });
    }
    if ((result.embedded.ready === null) !== (result.independent.ready === null)) {
      add({
        code: 'runtime.host-divergence',
        severity: 'error',
        message: `Reached ready in ${result.embedded.ready === null ? 'the independent host only' : '@kadrum/host only'}: the two hosts saw different results.`,
        fix: 'If the export changed during the check (a rebuild or watch mode), stop that and run the check again. Otherwise talk to the host only through the SDK (kadrum.min.js), not window.parent or host globals.',
      });
    }

    const solo = await browser.newPage();
    watch(solo, origin, add, 'standalone', external, origin);
    const t0 = Date.now();
    const loaded = await solo.goto(gameUrl, { waitUntil: 'load', timeout }).then(() => true, () => false);
    result.standalone.load = loaded ? Date.now() - t0 : null;
    if (!loaded) add({ code: 'runtime.standalone-timeout', severity: 'error', message: `Standalone load did not finish within ${timeout} ms.` });
    await solo.waitForTimeout(1000);
    if (options.pwa) result.pwa = await pwaRuntime(browser, gameUrl, origin, timeout, add);
    result.external = [...external].sort();
  } finally {
    await browser.close();
    hosts.close();
    await local?.close();
  }
  return result;
}

async function pwaRuntime(browser: Browser, gameUrl: string, origin: string, timeout: number, add: (d: Diagnostic) => void) {
  const out = { serviceWorker: false, installable: null as boolean | null, offlineLoad: null as number | null, offlineFailed: [] as string[] };
  const context = await browser.newContext();
  const page = await context.newPage();
  const fix = 'Run `kadrum pwa <export-dir>` after each build.';
  try {
    if (!(await page.goto(gameUrl, { waitUntil: 'load', timeout }).then(() => true, () => false))) return out;
    const wait = Math.min(timeout, 10_000);
    out.serviceWorker = (await page.evaluate(
      `Promise.race([navigator.serviceWorker ? navigator.serviceWorker.ready.then(() => true) : false, new Promise((r) => setTimeout(() => r(false), ${wait}))])`,
    )) as boolean;
    if (!out.serviceWorker) add({ code: 'pwa.sw-inactive', severity: 'error', profile: 'pwa', message: `No service worker became active within ${wait / 1000} s.`, fix });

    const cdp = await context.newCDPSession(page);
    const { installabilityErrors } = (await cdp.send('Page.getInstallabilityErrors').catch(() => ({ installabilityErrors: null }))) as {
      installabilityErrors: { errorId: string; errorArguments: { name: string; value: string }[] }[] | null;
    };
    if (installabilityErrors) {
      // Automation contexts are off-the-record; that verdict is about the checker, not the game.
      const real = installabilityErrors.filter((e) => e.errorId !== 'in-incognito');
      out.installable = real.length === 0;
      for (const e of real) {
        const args = e.errorArguments.map((a) => `${a.name}=${a.value}`).join(', ');
        add({ code: 'pwa.not-installable', severity: 'error', profile: 'pwa', message: `Chromium: ${e.errorId}${args ? ` (${args})` : ''}.`, fix });
      }
    }

    if (out.serviceWorker) {
      await page.reload({ waitUntil: 'load', timeout }).catch(() => {});
      await context.setOffline(true);
      page.on('requestfailed', (r) => {
        if (r.url().startsWith(origin)) out.offlineFailed.push(r.url());
      });
      const t0 = Date.now();
      const ok = await page.reload({ waitUntil: 'load', timeout }).then(() => true, () => false);
      out.offlineLoad = ok ? Date.now() - t0 : null;
      await page.waitForTimeout(1000); // late requests (lazy assets) count too
      if (!ok) add({ code: 'pwa.offline', severity: 'error', profile: 'pwa', message: 'The game does not load offline.', fix });
      for (const url of out.offlineFailed) {
        add({ code: 'pwa.offline', severity: 'error', profile: 'pwa', message: `Offline, ${url} failed: it is not precached.`, fix });
      }
    }
  } finally {
    await context.close();
  }
  return out;
}
