// Portability demo: the unchanged example build, top-level, in @kadrum/host, and in the independent host.
// `pnpm demo` serves it on fixed ports; e2e/portability.test.ts imports startDemo() with random ones.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { serve } from '../packages/cli/dist/serve.js';

const root = fileURLToPath(new URL('..', import.meta.url));

export async function startDemo({ hostPort = 0, gamePort = 0 } = {}) {
  const game = await serve(`${root}examples/canvas-game`, gamePort);
  const src = `${game.url}index.html`;
  const files = {
    '/host.js': `${root}packages/host/dist/kadrum-host.min.js`,
    '/independent.js': `${root}conformance/independent-host/host.js`,
  };
  const page = `<!doctype html><meta charset="utf-8"><title>Kadrum portability demo</title>
<style>body{margin:0;font:14px system-ui;background:#111;color:#eee}main{display:grid;grid-template-columns:1fr 1fr;gap:12px;padding:12px}
section{display:flex;flex-direction:column;gap:6px}div.frame{aspect-ratio:16/9}iframe{border:0;width:100%;height:100%}pre{margin:0;height:9em;overflow:auto;color:#9a9}a{color:#4cf}</style>
<p style="padding:0 12px">Same build in two hosts. Standalone: <a href="${src}" target="_blank">${src}</a></p>
<main>
<section><b>@kadrum/host</b><div class="frame" id="a"></div><pre id="la"></pre></section>
<section><b>independent host (conformance/independent-host)</b><div class="frame" id="b"></div><pre id="lb"></pre></section>
</main>
<script type="module">
import { mount } from './host.js';
import { mountFrame } from './independent.js';
const log = (id) => (line) => (document.getElementById(id).textContent += line + '\\n');
const store = new Map();
const storage = { get: (k) => store.get(k) ?? null, set: (k, v) => void store.set(k, v) };
window.demo = { reference: [], independent: [] };
mount(document.getElementById('a'), { src: '${src}', providers: { storage }, onTimeline: (e) => { demo.reference.push(e.stage); log('la')(Math.round(e.t) + 'ms ' + e.stage + (e.data ? ' ' + JSON.stringify(e.data) : '')); } });
const t0 = performance.now();
mountFrame(document.getElementById('b'), '${src}', { providers: { storage }, onMessage: (m) => { demo.independent.push(m.type); log('lb')(Math.round(performance.now() - t0) + 'ms ' + m.type); } });
</script>`;

  const host = createServer(async (req, res) => {
    const file = files[req.url];
    if (file) return res.writeHead(200, { 'content-type': 'text/javascript' }).end(await readFile(file));
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page);
  });
  await new Promise((r) => host.listen(hostPort, 'localhost', r));
  return {
    url: `http://localhost:${host.address().port}/`,
    gameUrl: src,
    close: async () => {
      host.close();
      await game.close();
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const d = await startDemo({ hostPort: 5173, gamePort: 5174 });
  console.log(`demo  ${d.url}\ngame  ${d.gameUrl}`);
}
