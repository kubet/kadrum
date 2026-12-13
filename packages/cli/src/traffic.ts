import { posix } from 'node:path';
import type { Page, Request } from 'playwright-core';
import type { Diagnostic } from './check.js';
import { listFiles } from './files.js';
import { budgetFailures, inventory } from './offline.js';
import { precache } from './pwa.js';
import { readManifest } from './read-manifest.js';

export interface FirstPlay {
  /** Distinct uncompressed export files, including all entry install work. */
  bytes: number;
  files: number;
  /** Requests observed before the cut, including repeat and worker requests. Not compressed wire bytes. */
  requestedBytes: number;
  workerBytes: number;
  extra: string[];
  boundary: 'gameplay-start' | 'ready' | 'load';
}

export type TrafficProbe = (page: Page, prefix: string, add: (d: Diagnostic) => void) => Promise<() => Promise<FirstPlay>>;

export const LIFECYCLE = `{
  const times = window.__kadrumTimes = {};
  const now = () => performance.timeOrigin + performance.now();
  for (const stage of ['ready','gameplay-start']) addEventListener('kadrum:'+stage, () => times[stage] ??= now());
  addEventListener('kadrum:offline-start', () => times['gameplay-start'] ??= now());
  addEventListener('message', e => {
    if (e.data?.kadrum === 1 && ['ready','gameplay-start'].includes(e.data.type)) times[e.data.type] ??= now();
  });
}`;

export async function exportTraffic(dir: string, gameUrl: string, entry: string) {
  const files = await listFiles(dir);
  const manifest = (await readManifest(dir))?.manifest ?? {};
  const byPath = new Map(files.map(f => [f.path, f.size]));
  const cache = precache(posix.dirname(entry), manifest.screenshots);
  const { initial, weight } = inventory(files, entry, manifest, cache);
  if (!byPath.has(cache.worker)) initial.clear();
  const base = new URL('../'.repeat(cache.prefix.split('/').length - 1) || './', gameUrl).href;
  return async (page: Page, prefix: string, add: (d: Diagnostic) => void) => {
    const requests: { request: Request; path: string; at: number }[] = [];
    // Page events alone miss the service worker, including requests it starts itself.
    page.context().on('request', request => {
      if (!request.url().startsWith(base) || request.method() !== 'GET') return;
      const raw = request.url().slice(base.length).split(/[?#]/)[0]!;
      let path: string;
      try { path = decodeURIComponent(raw); } catch { return; }
      if (!path || path.endsWith('/')) path += 'index.html';
      if (byPath.has(path)) requests.push({ request, path, at: Date.now() });
    });
    await page.addInitScript(LIFECYCLE);
    return async (): Promise<FirstPlay> => {
      const top = await page.evaluate('window.__kadrumTimes') as Record<string, number>;
      const frame = page.frames().find(f => f.url().startsWith(base));
      const own = frame && frame !== page.mainFrame() ? await frame.evaluate('window.__kadrumTimes') as Record<string, number> : top;
      const play = own['gameplay-start'] ?? top['gameplay-start'];
      const ready = own.ready ?? top.ready;
      const cut = play ?? ready ?? Date.now();
      let requestedBytes = 0, workerBytes = 0;
      const paths = new Set(initial);
      for (const {request, path, at} of requests) {
        const start = request.timing().startTime;
        if ((start > 0 ? start : at) > cut) continue;
        const bytes = byPath.get(path)!;
        requestedBytes += bytes;
        if (request.serviceWorker()) workerBytes += bytes;
        paths.add(path);
      }
      const extra: string[] = [];
      let bytes = 0;
      for (const path of paths) {
        bytes += byPath.get(path)!;
        if (!initial.has(path)) extra.push(path);
      }
      if (manifest.offline) {
        for (const file of extra) add({ code: 'pwa.entry', severity: 'error', file,
          message: `${prefix}: ${file} loaded before play but is not installed with the entry.` });
        for (const d of budgetFailures(manifest.offline, {initial:bytes, total:weight.total})) {
          add({code:d.code, severity:'error', message:`${prefix}: ${d.message}`});
        }
      }
      return { bytes, files: paths.size, requestedBytes, workerBytes, extra: extra.sort(), boundary: play ? 'gameplay-start' : ready ? 'ready' : 'load' };
    };
  };
}
