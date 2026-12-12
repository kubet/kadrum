// SDK startup overhead: the example game with @kadrum/sdk vs. the same game with the SDK replaced by inline no-ops.
// Measures navigation start -> end of game.js evaluation (first frame scheduled, input live), top-level and embedded.
//   node scripts/bench-startup.mjs [runs=40]
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { serve } from '../packages/cli/dist/serve.js';

const RUNS = Number(process.argv[2] ?? 40);
const NOOP = `const kadrum = () => ({ mode: 'standalone', host: null, attached: Promise.resolve(null), missing: () => [], has: () => false,
  call: async () => { throw new Error('no_host'); }, ready() {}, gameplayStart() {}, gameplayStop() {}, complete() {}, event() {}, error() {}, on: () => () => {}, destroy() {} });`;
const MARK = "\nperformance.mark('booted');\n";

const tmp = await mkdtemp(join(tmpdir(), 'kadrum-bench-'));
const variants = {};
for (const v of ['sdk', 'none']) {
  const dir = join(tmp, v);
  await cp('examples/canvas-game', dir, { recursive: true });
  let js = await readFile(join(dir, 'game.js'), 'utf8');
  if (v === 'none') js = js.replace(/^import \{ kadrum \} from '\.\/kadrum\.min\.js';$/m, NOOP);
  await writeFile(join(dir, 'game.js'), js + MARK);
  if (v === 'none') await rm(join(dir, 'kadrum.min.js'));
  variants[v] = await serve(dir);
}

const hostJs = await readFile('packages/host/dist/kadrum-host.min.js');
const host = createServer((req, res) => {
  if (req.url === '/host.js') return res.writeHead(200, { 'content-type': 'text/javascript' }).end(hostJs);
  const src = new URL(req.url, "http://x").searchParams.get("src");
  res.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><div id=g style="width:640px;height:360px"></div>
<script type=module>import { mount } from './host.js'; mount(document.getElementById('g'), { src: ${JSON.stringify(src)} });</script>`);
});
await new Promise((r) => host.listen(0, 'localhost', r));
const hostUrl = `http://localhost:${host.address().port}/`;

let browser;
try {
  browser = await chromium.launch();
} catch {
  browser = await chromium.launch({ channel: 'chrome' });
}
const context = await browser.newContext();
await context.route('**/*', (route) => route.continue({ headers: { ...route.request().headers(), 'cache-control': 'no-cache' } }));

async function sample(mode, v) {
  const page = await context.newPage();
  const url = `${variants[v].url}index.html`;
  await page.goto(mode === 'top' ? url : `${hostUrl}?src=${encodeURIComponent(url)}`);
  const frame = mode === 'top' ? page.mainFrame() : await (await page.waitForSelector('iframe')).contentFrame();
  const t = await frame.waitForFunction(() => performance.getEntriesByName('booted')[0]?.startTime).then((h) => h.jsonValue());
  await page.close();
  return t;
}

const q = (xs, p) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(p * xs.length))];
const results = {};
for (const mode of ['top', 'embedded']) {
  const s = { sdk: [], none: [] };
  for (let i = 0; i < RUNS; i++) for (const v of i % 2 ? ['sdk', 'none'] : ['none', 'sdk']) s[v].push(await sample(mode, v));
  const diffs = s.sdk.map((x, i) => x - s.none[i]);
  results[mode] = {
    sdk: { p50: q(s.sdk, 0.5), p95: q(s.sdk, 0.95) },
    none: { p50: q(s.none, 0.5), p95: q(s.none, 0.95) },
    overhead: { p50: q(diffs, 0.5), p95: q(diffs, 0.95) },
  };
}

await browser.close();
host.close();
for (const v of Object.values(variants)) await v.close();
await rm(tmp, { recursive: true, force: true });

const f = (n) => `${n.toFixed(1)} ms`;
console.log(`runs per cell: ${RUNS}, headless Chromium ${browser.version()}, ${process.platform}/${process.arch}, local loopback, no cache`);
console.log('| Mode | Without SDK p50 / p95 | With SDK p50 / p95 | Paired overhead p50 / p95 | Target ≤ 50 ms p95 |');
console.log('|---|---:|---:|---:|---|');
for (const [mode, r] of Object.entries(results)) {
  console.log(`| ${mode} | ${f(r.none.p50)} / ${f(r.none.p95)} | ${f(r.sdk.p50)} / ${f(r.sdk.p95)} | ${f(r.overhead.p50)} / ${f(r.overhead.p95)} | ${r.overhead.p95 <= 50 ? 'met' : 'MISSED'} |`);
}
