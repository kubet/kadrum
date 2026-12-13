import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Browser, Page } from 'playwright-core';
import { expect, it } from 'vitest';
import { loadBrowser } from '../packages/cli/dist/browser.js';
import { check, guarded, listen, makePwa, requestPath, run, sendFile, serve } from '../packages/cli/dist/index.js';

const manifest = {kadrum:1, id:'rail', name:'Rail', entry:'index.html', version:'1'};
const limits = {initialBytes:3_000_000, totalBytes:12_000_000};
async function fixture() {
  const dir = await mkdtemp(join(tmpdir(), 'kadrum-rail-'));
  await copyFile(new URL('../packages/sdk/dist/kadrum.min.js', import.meta.url), join(dir, 'kadrum.min.js'));
  await writeFile(join(dir, 'index.html'), `<!doctype html><title>Rail</title><button>Play</button><script type="module" src="game.js"></script>`);
  return dir;
}

const start = `import {kadrum} from './kadrum.min.js';
const k = kadrum();
addEventListener('click', () => k.gameplayStart(), {once:true});`;

it('weighs a full small install and an undeclared pre-play fetch, dynamic module and WASM in both hosts and standalone', async () => {
  const dir = await fixture();
  try {
    await writeFile(join(dir, 'kadrum.json'), JSON.stringify(manifest));
    await writeFile(join(dir, 'game.js'), start + 'k.ready()');
    const small = await makePwa(dir);
    const cold = await run({dir, play:true, pwa:true});
    expect(cold.diagnostics).toEqual([]);
    for (const probe of [cold.embedded, cold.independent, cold.standalone]) {
      expect(probe.firstPlay).toMatchObject({boundary:'gameplay-start', bytes:small.size.total, extra:[]});
    }
    await writeFile(join(dir, 'game.js'), start + `
      const level = ['first','js'].join('.');
      await import('./'+level);
      k.ready();`);
    await writeFile(join(dir, 'first.js'), `await WebAssembly.compileStreaming(fetch('core.wasm'));
      await new Promise(resolve => { const w = new Worker('./loader.js'); w.onmessage = resolve; });`);
    await writeFile(join(dir, 'loader.js'), `fetch('field.bin').then(r => r.arrayBuffer()).then(b => postMessage(b.byteLength));`);
    await writeFile(join(dir, 'core.wasm'), Buffer.from([0,97,115,109,1,0,0,0]));
    await writeFile(join(dir, 'field.bin'), Buffer.alloc(3_000_001));
    const deferred = {field:['loader.js','field.bin','first.js','core.wasm']};
    await writeFile(join(dir, 'kadrum.json'), JSON.stringify({...manifest, offline:{...limits, deferred}}));
    const build = await makePwa(dir);
    expect(build.size.initial).toBeLessThan(limits.initialBytes);
    expect(build.size.total).toBeLessThan(limits.totalBytes);
    expect((await check(dir, ['kadrum','pwa'])).ok).toBe(true);
    const r = await run({dir, play:true, pwa:true});
    for (const probe of [r.embedded, r.independent, r.standalone]) {
      expect(probe.firstPlay).toMatchObject({boundary:'gameplay-start', bytes:build.size.total, extra:deferred.field.sort()});
    }
    expect(r.diagnostics.filter(d => d.code === 'size.initial')).toHaveLength(3);
    expect(r.pwa).toMatchObject({availableOffline:true, offlineFailed:[]});
  } finally { await rm(dir, {recursive:true, force:true}); }
});

it('resumes verified files, shares demand with idle, pins live clients and keeps a complete offline route during a failed update', async () => {
  const dir = await fixture();
  let browser: Browser | undefined;
  let mode = 'interrupt', calls = 0;
  let transfer = Promise.withResolvers<void>(), finish = Promise.withResolvers<void>();
  const site = await listen(createServer(guarded(async (req, res) => {
    const path = requestPath(req)!;
    if (path === '/branch.txt') {
      calls++;
      if (mode === 'interrupt') {
        res.writeHead(200, {'content-length': 40});
        // Flush the partial body first. With no headers Chrome transparently
        // reconnects a dropped keep-alive socket before fetch sees a response.
        res.write('partial', () => res.destroy());
        return;
      }
      if (mode === 'missing') return void res.writeHead(404).end();
      if (mode === 'corrupt') return void res.end('bad'); // right length, wrong digest
      if (mode === 'short') return void res.end('x');
      if (mode === 'hold') {
        const body = await readFile(join(dir, 'branch.txt'));
        transfer.resolve();
        await finish.promise;
        res.end(body);
        return;
      }
    }
    await sendFile(res, dir, path);
  })));
  const release = async (version: string) => {
    await writeFile(join(dir, 'kadrum.json'), JSON.stringify({...manifest, version,
      offline:{...limits, deferred:{first:['a.txt'], route:['branch.txt'], station:['west.js']}}}));
    await writeFile(join(dir, 'a.txt'), 'initial stop');
    await writeFile(join(dir, 'branch.txt'), version);
    await writeFile(join(dir, 'west.js'), `document.title += ':west';`);
    await writeFile(join(dir, 'game.js'), start + `
      document.title = '${version}';
      addEventListener('keydown', async e => { if (e.key === 'w') await import('./west.js'); });
      k.ready();`);
    await makePwa(dir);
  };
  const offline = (page:Page, expression:string) => page.evaluate(`window.kadrumOffline.${expression}`);
  try {
    await release('one');
    browser = await loadBrowser();
    const context = await browser.newContext();
    const visit = async (expected:string) => {
      const page = await context.newPage();
      await page.goto(site.url);
      await page.waitForFunction('navigator.serviceWorker.controller && window.kadrumOffline?.progress');
      expect(await page.title()).toBe(expected);
      return page;
    };
    const first = await visit('one');
    expect(calls).toBe(0);
    const initial = await offline(first,'status()') as {files:number};
    await first.click('button');
    await first.waitForFunction('window.kadrumOffline.progress?.error');
    expect(calls).toBe(1);
    expect(await offline(first,'running')).toBe(false);
    await first.close();
    const a = await visit('one');
    expect(await offline(a,'status()')).toMatchObject({files:initial.files + 1, availableOffline:false});
    await context.setOffline(true);
    expect(await offline(a,`request('route')`)).toMatchObject({error:'offline-miss'});
    await context.setOffline(false);
    mode = 'hold';
    await a.click('button');
    await transfer.promise;
    await offline(a, 'pause()');
    const demand = a.evaluate(`Promise.all([kadrumOffline.request('route'), fetch('branch.txt?near').then(r=>r.text())])`);
    finish.resolve();
    expect(await demand).toEqual([expect.objectContaining({availableOffline:false}), 'one']);
    expect(calls).toBe(2);
    expect(await offline(a,'running')).toBe(false);
    await offline(a,'resume()');
    await a.waitForFunction('window.kadrumOffline.progress.availableOffline');
    const done = await offline(a,'status()') as {bytes:number; totalBytes:number};
    expect(done.bytes).toBe(done.totalBytes);

    transfer = Promise.withResolvers<void>(); finish = Promise.withResolvers<void>();
    await release('two');
    const b = await visit('two');
    await b.click('button');
    await transfer.promise;
    await release('new');
    const c = await visit('new');
    finish.resolve();
    await b.waitForFunction('window.kadrumOffline.progress.availableOffline');
    expect(await b.evaluate(`fetch('branch.txt').then(r=>r.text())`)).toBe('two');
    expect(await a.evaluate(`fetch('branch.txt').then(r=>r.text())`)).toBe('one');
    for (const [fault, error] of [['corrupt','corrupt'], ['short','corrupt'], ['missing','missing']] as const) {
      mode = fault;
      expect(await offline(c,`request('route')`)).toMatchObject({error, availableOffline:false});
    }
    await context.setOffline(true);
    const fallback = await visit('one');
    await fallback.keyboard.press('w');
    await fallback.waitForFunction(`document.title === 'one:west'`);
    await context.setOffline(false);
    mode = 'ok';
    await c.click('button');
    await c.waitForFunction('window.kadrumOffline.progress.availableOffline');
    await context.setOffline(true);
    const restored = await visit('new');
    expect(await restored.evaluate(`fetch('branch.txt').then(r=>r.text())`)).toBe('new');
    await restored.keyboard.press('w');
    await restored.waitForFunction(`document.title === 'new:west'`);
  } finally {
    finish.resolve();
    await browser?.close();
    await site.close();
    await rm(dir, {recursive:true, force:true});
  }
});

it('reports a storage limit without losing the entry and completes on explicit retry', async () => {
  const dir = await fixture();
  const site = await serve(dir);
  let browser: Browser | undefined;
  try {
    await writeFile(join(dir, 'game.js'), start + 'k.ready()');
    await writeFile(join(dir, 'kadrum.json'), JSON.stringify({...manifest, offline:{deferred:{map:['large.bin']}}}));
    await writeFile(join(dir, 'large.bin'), Buffer.alloc(2_000_000));
    await makePwa(dir);
    browser = await loadBrowser();
    const page = await browser.newPage();
    await page.goto(site.url);
    await page.waitForFunction('window.kadrumOffline.progress?.files > 0');
    const session = await page.context().newCDPSession(page);
    const origin = new URL(site.url).origin;
    await session.send('Storage.overrideQuotaForOrigin', {origin, quotaSize:300_000});
    const result = await page.evaluate(`window.kadrumOffline.request('map')`);
    expect(result).toMatchObject({availableOffline:false, error:'quota', path:'large.bin'});
    await session.send('Storage.overrideQuotaForOrigin', {origin});
    expect(await page.evaluate(`window.kadrumOffline.request('map')`)).toMatchObject({availableOffline:true});
  } finally {
    await browser?.close();
    await site.close();
    await rm(dir, {recursive:true, force:true});
  }
});
