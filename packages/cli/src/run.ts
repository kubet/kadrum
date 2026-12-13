import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { Browser, Page } from 'playwright-core';
import type { Diagnostic } from './check.js';
import { loadBrowser } from './browser.js';
import { listen, serve, type Served } from './serve.js';
import { exportTraffic, LIFECYCLE, type FirstPlay, type TrafficProbe } from './traffic.js';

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
  firstPlay?: FirstPlay;
}

export interface RunResult {
  gameUrl: string;
  /** Inside @kadrum/host. */
  embedded: Startup;
  /** Inside the independent host (conformance/independent-host), written from the spec alone. */
  independent: Startup;
  standalone: { load: number | null; firstPlay?: FirstPlay };
  /** Profile "pwa": service worker active, Chromium's installability verdict, offline reload. */
  pwa?: { serviceWorker: boolean; installable: boolean | null; offlineLoad: number | null; offlineFailed: string[]; availableOffline?: boolean };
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

const STORAGE = `const store = new Map();
const storage = { get: (k) => store.get(k) ?? null, set: (k, v) => void store.set(k, v), remove: (k) => void store.delete(k) };`;

/**
 * Two host pages on a different origin than the game, both recording a timeline in window.__kadrum:
 *   /             @kadrum/host
 *   /independent  conformance/independent-host
 */
async function harness(gameUrl: string) {
  const js = {
    '/host.js': await readFile(new URL(import.meta.resolve('@kadrum/host/min'))),
    '/independent.js': await readFile(new URL('./independent-host.js', import.meta.url)),
  };
  const src = JSON.stringify(gameUrl).replaceAll('<', '\\u003c');
  const head = `<!doctype html><meta charset="utf-8"><title>kadrum check</title>
<style>html,body{margin:0;height:100%;overflow:hidden;background:#000}iframe{display:block;border:0;width:100%;height:100%}</style>`;
  const reference = `${head}<script type="module">
import { mount } from './host.js';
${STORAGE}
window.__kadrum = { timeline: [] };
mount(document.body, { src: ${src}, name: 'kadrum-check', providers: { storage }, onTimeline(e) {
  if (e.stage === 'gameplay-start') window.__kadrum.startedAt ??= performance.now();
  window.__kadrum.timeline.push(e);
} });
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
  return listen(server);
}

/** Checks and screenshots share the same sub-path, cross-origin hosts and resource lifetime. */
export async function withGame<T>(options: RunOptions, task: (browser: Browser, gameUrl: string, host: string) => Promise<T>) {
  const local = options.url ? null : await serve(options.dir!, 0, {}, '/kadrum-check/');
  let hosts: Served | undefined;
  let browser: Browser | undefined;
  try {
    const gameUrl = options.url ?? new URL((options.entry ?? 'index.html').split('/').map(encodeURIComponent).join('/'), local!.url).href;
    hosts = await harness(gameUrl);
    browser = await loadBrowser();
    return await task(browser, gameUrl, hosts.url.replace('127.0.0.1', 'localhost'));
  } finally {
    await Promise.all([browser?.close(), hosts?.close(), local?.close()]);
  }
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
  page.on('response', (r) => {
    const url = r.url();
    if (!url.startsWith(origin)) return;
    const path = new URL(url).pathname;
    if (r.status() >= 400) {
      add({ code: 'runtime.http-status', severity: 'error', message: `${prefix}: ${path} returned ${r.status()}.`, fix: 'Check the path and that the build copies this file.' });
      return;
    }
    const type = r.headers()['content-type'] ?? '';
    for (const [ext, ok, want] of EXPECTED_MIME) {
      if (ext.test(path) && !ok.test(type)) {
        add({ code: 'runtime.mime', severity: 'error', message: `${prefix}: ${path} served as "${type || 'none'}", expected ${want}.`, fix: `Configure the server to send Content-Type: ${want} for this extension.` });
      }
    }
  });
}

type Entry = { stage: string; t: number; data?: { code?: string; message?: string } };
type HarnessWindow = typeof globalThis & { __kadrum: { timeline: Entry[] } };

const PLAY_KEYS = ['Space', 'Enter', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'ArrowDown'];

/** Time of the first timeline entry `name` in a harness page, or null if none arrives within `ms`. */
const stageAt = (page: Page, name: string, ms: number) =>
  page.waitForFunction((n) => (globalThis as HarnessWindow).__kadrum.timeline.find((e) => e.stage === n), name, { timeout: ms })
    .then((h) => h.evaluate((entry) => entry!.t), () => null);

export async function waitForReady(page: Page, timeout: number, helloTimeout = timeout) {
  const hello = await stageAt(page, 'hello', helloTimeout);
  return { hello, ready: hello === null ? null : await stageAt(page, 'ready', timeout) };
}

/** Stop on the first successful action: the next key may pause, fire, or end a round. */
export async function startPlay(page: Page, gameUrl: string, touch = false) {
  if (await page.evaluate(() => (globalThis as HarnessWindow).__kadrum.timeline.some(e => e.stage === 'gameplay-start'))) return true;
  const frame = page.frames().find((f) => f.url().startsWith(gameUrl.split('#')[0]!));
  const start = frame?.getByText(/^\s*(click|tap|press)?\s*(to\s+)?(start|play|begin|continue)\b/i).first();
  const started = async () => await stageAt(page, 'gameplay-start', 350) !== null;
  if (start && await start.isVisible().catch(() => false)) {
    await start[touch ? 'tap' : 'click']({ timeout: 1000 }).catch(() => {});
    if (await started()) return true;
  }
  const { width, height } = page.viewportSize() ?? { width: 1280, height: 720 };
  if (touch) await page.touchscreen.tap(width / 2, height / 2);
  else await page.mouse.click(width / 2, height / 2);
  if (await started()) return true;
  for (const key of PLAY_KEYS) {
    await page.keyboard.press(key);
    if (await started()) return true;
  }
  return false;
}

interface EmbedOptions {
  timeout: number;
  play: boolean;
  add: (d: Diagnostic) => void;
  prefix: string;
  external: Set<string>;
  traffic: TrafficProbe | undefined;
}

async function embed(browser: Browser, url: string, gameUrl: string, origin: string, o: EmbedOptions) {
  const { timeout, add, prefix } = o;
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const finish = await o.traffic?.(page, prefix, add);
  watch(page, origin, add, prefix, o.external, new URL(url).origin + '/');
  page.on('response', (r) => {
    if (r.url() !== gameUrl) return;
    const headers = r.headers();
    const xfo = headers['x-frame-options'] ?? '';
    const csp = headers['content-security-policy'] ?? '';
    if (/deny|sameorigin/i.test(xfo) || /frame-ancestors\s+('none'|'self')/i.test(csp)) {
      add({ code: 'runtime.embed-blocked', severity: 'error', message: `Server forbids embedding (${xfo ? `X-Frame-Options: ${xfo}` : 'CSP frame-ancestors'}).`, fix: 'Allow the host origin in CSP frame-ancestors and drop X-Frame-Options.' });
    }
  });
  await page.goto(url);
  const { hello, ready } = await waitForReady(page, timeout);
  if (o.play && ready !== null) await startPlay(page, gameUrl);
  await page.waitForTimeout(1000); // Include errors and late requests after startup.
  const timeline = await page.evaluate(() => (globalThis as HarnessWindow).__kadrum.timeline);
  const firstPlay = await finish?.();
  await page.close();
  for (const e of timeline.filter((e) => e.stage === 'error')) {
    add({ code: 'runtime.game-error', severity: e.data?.code === 'capability_missing' ? 'warning' : 'error', message: `${prefix}: game reported ${e.data?.code}: ${e.data?.message}` });
  }
  return { hello, ready, gameplayStart: timeline.find((e) => e.stage === 'gameplay-start')?.t ?? null, ...(firstPlay && { firstPlay }) };
}

async function playStandalone(page: Page, timeout: number) {
  // An entry installation can finish before the game's async startup graph.
  // Old SDKs lack standalone events; allow those to start by explicit gesture.
  if (!await page.waitForFunction('window.__kadrumTimes?.ready', null, {timeout:Math.min(timeout, 1500)}).catch(() => null)
      && !await page.evaluate('!!window.kadrumOffline')) return;
  if (await page.evaluate(`window.__kadrumTimes?.['gameplay-start'] || window.kadrumOffline?.started`)) return;
  const start = page.getByText(/^\s*(click|tap|press)?\s*(to\s+)?(start|play|begin|continue)\b/i).first();
  const started = () => page.waitForFunction(`window.__kadrumTimes?.['gameplay-start'] || window.kadrumOffline?.started`, null, {timeout:350}).catch(() => null);
  if (await start.isVisible()) {
    await start.click({timeout:1000}).catch(() => {});
    if (await started()) return;
  }
  const { width, height } = page.viewportSize() ?? { width:1280, height:720 };
  await page.mouse.click(width / 2, height / 2);
  if (!await started()) await page.keyboard.press('Space');
}

async function standalone(browser: Browser, gameUrl: string, origin: string, { add, external, timeout, traffic, play }: EmbedOptions) {
  const page = await browser.newPage();
  const finish = await traffic?.(page, 'standalone', add);
  if (play && !traffic) await page.addInitScript(LIFECYCLE);
  watch(page, origin, add, 'standalone', external, origin);
  const start = Date.now();
  const load = await page.goto(gameUrl, { timeout }).then(() => Date.now() - start, () => null);
  if (load === null) add({ code: 'runtime.standalone-timeout', severity: 'error', message: `Standalone load did not finish within ${timeout} ms.` });
  if (play && load !== null) await playStandalone(page, timeout);
  await page.waitForTimeout(1000);
  const firstPlay = await finish?.();
  await page.close();
  return { load, ...(firstPlay && {firstPlay}) };
}

export function run(options: RunOptions): Promise<RunResult> {
  return withGame(options, async (browser, gameUrl, host) => {
    const timeout = options.timeoutMs ?? 15000;
    const play = !!options.play;
    const origin = new URL(gameUrl).origin + '/';
    const external = new Set<string>();
    // Separate contexts keep cookies, service workers and offline mode isolated.
    // Collect in probe order, not in the order their network requests finish.
    const diagnostics: Diagnostic[] = [], second: Diagnostic[] = [], solo: Diagnostic[] = [], offline: Diagnostic[] = [];
    const add = (d: Diagnostic) => diagnostics.push(d);
    const traffic = options.dir && !options.url ? await exportTraffic(options.dir, gameUrl, options.entry ?? 'index.html') : undefined;
    const probe = (prefix: string, group: Diagnostic[]): EmbedOptions => ({ timeout, play, external, prefix, traffic, add: (d) => group.push(d) });
    const [embedded, independent, top, pwa] = await Promise.all([
      embed(browser, host, gameUrl, origin, probe('embedded', diagnostics)),
      embed(browser, host + 'independent', gameUrl, origin, probe('independent host', second)),
      standalone(browser, gameUrl, origin, probe('standalone', solo)),
      options.pwa ? pwaRuntime(browser, gameUrl, origin, timeout, play, (d) => offline.push(d)) : undefined,
    ]);
    diagnostics.push(...second);

    if (embedded.hello === null) {
      add({ code: 'runtime.no-hello', severity: 'info', message: `No Kadrum hello within ${timeout} ms. Without the SDK, readiness is unknown to hosts.` });
    } else if (embedded.ready === null) {
      add({ code: 'runtime.not-ready', severity: 'warning', message: `Hello received but no ready() within ${timeout} ms.`, fix: 'Call ready() once the game accepts input.' });
    }
    if (play && embedded.ready !== null && embedded.gameplayStart === null) {
      add({ code: 'runtime.no-gameplay', severity: 'warning', message: 'Generic input (click, Space, Enter, arrows) did not reach gameplay-start.', fix: 'Call gameplayStart() when active play begins; if play needs other input, verify it by hand.' });
    }
    if ((embedded.ready === null) !== (independent.ready === null)) {
      add({
        code: 'runtime.host-divergence',
        severity: 'error',
        message: `Reached ready in ${embedded.ready === null ? 'the independent host only' : '@kadrum/host only'}: the two hosts saw different results.`,
        fix: 'If the export changed during the check (a rebuild or watch mode), stop that and run the check again. Otherwise talk to the host only through the SDK (kadrum.min.js), not window.parent or host globals.',
      });
    }

    const unique = new Map<string, Diagnostic>();
    for (const group of [diagnostics, solo, offline]) {
      for (const d of group) unique.set(`${d.code}\0${d.message}`, d);
    }
    return { gameUrl, embedded, independent, standalone: top, ...(pwa && { pwa }), external: [...external].sort(), diagnostics: [...unique.values()] };
  });
}

async function pwaRuntime(browser: Browser, gameUrl: string, origin: string, timeout: number, play: boolean, add: (d: Diagnostic) => void) {
  const out: NonNullable<RunResult['pwa']> = { serviceWorker: false, installable: null, offlineLoad: null, offlineFailed: [] };
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.addInitScript(LIFECYCLE);
  const fix = 'Run `kadrum pwa <export-dir>` after each build.';
  try {
    if (!(await page.goto(gameUrl, { timeout }).then(() => true, () => false))) {
      add({ code: 'pwa.sw-inactive', severity: 'error', profile: 'pwa', message: 'Could not load the game to check its service worker.', fix });
      return out;
    }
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
      const grouped = play && await page.evaluate('!!window.kadrumOffline');
      if (grouped) {
        await playStandalone(page, timeout);
        const status = await page.waitForFunction(`window.kadrumOffline.progress?.availableOffline || window.kadrumOffline.progress?.error`, null, {timeout})
          .then(h => h.jsonValue(), () => 'timeout');
        out.availableOffline = status === true;
        if (!out.availableOffline) add({ code: 'pwa.incomplete', profile: 'pwa', severity: 'error',
          message: `Offline groups did not finish after play (${status}).`, fix: 'Start kadrumOffline on first play and check its progress and errors.' });
      }
      await context.setOffline(true);
      page.on('requestfailed', (r) => {
        if (r.url().startsWith(origin)) out.offlineFailed.push(r.url());
      });
      page.on('response', (r) => {
        if (r.status() >= 400 && r.url().startsWith(origin)) out.offlineFailed.push(r.url());
      });
      const t0 = Date.now();
      const ok = await page.reload({ timeout }).then((r) => !!r?.ok(), () => false);
      out.offlineLoad = ok ? Date.now() - t0 : null;
      if (ok && grouped) await playStandalone(page, timeout);
      await page.waitForTimeout(1000); // late requests (lazy assets) count too
      if (!ok) add({ code: 'pwa.offline', severity: 'error', profile: 'pwa', message: 'The game does not load offline.', fix });
      for (const url of out.offlineFailed) {
        add({ code: 'pwa.offline', severity: 'error', profile: 'pwa', message: `Offline request failed: ${url}.`, fix });
      }
    }
  } finally {
    await context.close();
  }
  return out;
}
