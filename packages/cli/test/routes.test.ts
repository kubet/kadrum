import { expect, it } from 'vitest';
import { routeStats, type Trace } from '../src/route-perf.js';
import { routeScript } from '../src/route-script.js';
import { routes } from '../src/shots.js';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const devices = [{ name: 'phone', viewport: '390x844', touch: true }];
const segment = { name: 'Approach', region: 'Bay', durationMs: 200 };

it('ties each phase and input map to a single segment and rejects misspelled budgets', () => {
  for (const [part, error] of [
    [{ limits: { drawCall: 1 } }, /drawCall/],
    [{ limits: { drawCalls: -1 } }, /non-negative/],
    [{ phases: [{ name: 'step', atMs: 201 }] }, /step/],
    [{ input: { other: '0:press:Space' } }, /other/],
    [{ input: {} }, /phone/],
    [{ durationMs: 0 }, /durationMs/],
  ] as const) {
    expect(() => routeScript(JSON.stringify({ devices, segments: [{ ...segment, ...part }] }))).toThrow(error);
  }
  const first = { ...segment, phases: [{ name: 'step', atMs: 120 }] };
  expect(() => routeScript(JSON.stringify({ devices, segments: [first, { ...first, name: 'Return' }] }))).toThrow(/unique.*phase/);
});

it('rejects late input and invalid contacts across segments before opening the export', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kadrum-route-'));
  const script = join(dir, 'route.json');
  try {
    for (const [input, error] of [['0.21:touchend:1', /end of Return/], ['0:touchstart:1:20:30', /already down/]] as const) {
      await writeFile(script, JSON.stringify({ devices, segments: [
        { ...segment, input: '0:touchstart:1:20:30' }, { ...segment, name: 'Return', input },
      ] }));
      await expect(routes(dir, script, dir, 1000)).rejects.toThrow(error);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

it('counts a straddling hitch once, keeps zero-valued measurements and reports all budget misses', () => {
  const trace: Trace = {
    from: 100, readyMs: 150, firstInputMs: 1, renderer: null,
    frames: [30, 101, 117, 150, 203, 222, 261].map(at => ({
      at, webgl: true, draws: at === 203 ? 75 : 0, triangles: 50, heap: null, textures: 0, bytes: 8192,
    })),
  };
  expect(routeStats(trace, 0, 50, { frameMaxMs: 33, liveTextures: 0, readyMs: 150 })).toMatchObject({
    intervals: 2, frameMs: { p50: 16, p95: 33, max: 33 }, over33ms: 0, drawCalls: { max: 0 }, failures: [],
    support: { jsHeapBytes: false, liveTextures: true },
  });
  expect(routeStats(trace, 50, 100, { drawCalls: 74, triangles: 49, jsHeapBytes: 100, over33ms: 0 })).toMatchObject({
    intervals: 2, frameMs: { max: 53 }, over33ms: 1,
    failures: ['drawCalls: 75 > 74', 'triangles: 50 > 49', 'jsHeapBytes: unavailable (limit 100)', 'over33ms: 1 > 0'],
  });
  expect(routeStats(trace, 50, 1, { over33ms: 0 })).toMatchObject({
    frameMs: null, drawCalls: null, liveTextures: null, over33ms: null, failures: ['over33ms: unavailable (limit 0)'],
  });
});
