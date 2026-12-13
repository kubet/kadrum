import { afterEach, expect, test, vi } from 'vitest';
import { adaptiveQuality, pauseState, preferences, progress } from '../src/play.js';
import type { Kadrum } from '../src/index.js';

afterEach(() => { vi.unstubAllGlobals(); });
function memory() {
  const map = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: map.get.bind(map), setItem: map.set.bind(map) });
  return map;
}

test('remapping and settings survive reopening one game without changing another', () => {
  memory();
  const p = preferences('a');
  p.set({ sensitivity: .6, invertY: true, bindings: { run: ['KeyF'] } });
  p.set({ volume: 0 });
  expect(preferences('a').settings).toMatchObject({ sensitivity: .6, volume: 0, invertY: true, bindings: { run: ['KeyF'] } });
  expect(preferences('b').settings.bindings).not.toHaveProperty('run');
});

test('motion starts with the system preference; explicit choices take priority over old keys', () => {
  const map = memory();
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  map.set('a.gain', '.7');
  const p = preferences('a', get => ({ sensitivity: Number(get('gain')) }));
  expect(p.settings).toMatchObject({ reducedMotion: true, sensitivity: .7 });
  p.set({ reducedMotion: false, sensitivity: 1.5 });
  expect(preferences('a', () => ({ sensitivity: .1 })).settings).toMatchObject({ reducedMotion: false, sensitivity: 1.5 });
});

test('host resume during manual pause or backgrounding cannot restart simulation', () => {
  const events = new Map<string, () => void>();
  const page = Object.assign(new EventTarget(), { hidden: false });
  const state = pauseState({ on(name, fn) { events.set(name, fn); return () => events.delete(name); } }, vi.fn(), page as Document);
  events.get('pause')!(); state.set('menu', true); events.get('resume')!();
  expect(state.paused).toBe(true);
  page.hidden = true; page.dispatchEvent(new Event('visibilitychange')); state.set('menu', false);
  expect(state.paused).toBe(true);
  page.hidden = false; page.dispatchEvent(new Event('visibilitychange'));
  expect(state.paused).toBe(false);
  state.dispose(); expect(events.size).toBe(0);
});

test('a checkpoint is an isolated snapshot and progress updates preserve its return point', async () => {
  const map = memory();
  const slot = progress<{ keys: number[] }, number>('a');
  const hero = { keys: [1] };
  await slot.save(hero, 0); hero.keys.push(2);
  expect(slot.load()?.value.keys).toEqual([1]);
  await slot.save(hero);
  expect(progress('a').load()).toMatchObject({ value: hero, checkpoint: 0 });
  map.set('a.progress', '{'); expect(progress('a').load()).toBeNull();
  vi.stubGlobal('localStorage', { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } });
  const restricted = progress('a'); await restricted.save(1, 'shore');
  expect(restricted.load()?.checkpoint).toBe('shore');
});

test('adopt only a newer host checkpoint and mirror subsequent writes', async () => {
  const map = memory();
  map.set('a.progress', JSON.stringify({ stamp: 10, value: 'start' }));
  const reply = JSON.stringify({ stamp: 20, value: 'middle' });
  const call = vi.fn(async () => reply);
  const slot = progress('a', { attached: Promise.resolve({}), has: () => true, call } as unknown as Kadrum);
  expect((await slot.remote())?.value).toBe('middle');
  await slot.save('end');
  expect(call).toHaveBeenLastCalledWith('storage', 'set', 'progress', map.get('a.progress'));
  expect((await slot.remote())?.value).toBe('end');
});

test('combine legacy and late records without overwriting an older personal best on the host', async () => {
  const map = memory();
  map.set('a.times', '[4,8]');
  let remote = '[5,3]';
  const call = vi.fn(async (_cap, method, _slot, value) => {
    if (method === 'get') return remote;
    remote = value;
  });
  const slot = progress<number[]>('a', { attached: Promise.resolve({}), has: () => true, call } as unknown as Kadrum,
    'times', data => Array.isArray(data) ? data : undefined);
  expect(slot.load()?.value).toEqual([4,8]);
  const sync = slot.remote((a, b) => a.map((n, i) => Math.min(n, b[i]!)));
  const saved = slot.save([2,8], 'ridge');
  expect((await sync)?.value).toEqual([2,3]);
  await saved;
  await slot.remote();
  expect(JSON.parse(remote)).toMatchObject({ value: [2,3], checkpoint: 'ridge' });
  expect(map.get('a.times')).toBe(remote);
  expect(call.mock.calls.filter(([, method]) => method === 'set')).toHaveLength(1);
});

test('a newer host record can clear the return point without discarding local discoveries', async () => {
  const map = memory();
  map.set('a.progress', JSON.stringify({ stamp: 10, value: ['red'], checkpoint: 'path' }));
  const call = vi.fn(async () => JSON.stringify({ stamp: 20, value: ['blue'] }));
  const slot = progress<string[]>('a', { attached: Promise.resolve({}), has: () => true, call } as unknown as Kadrum);
  const combined = await slot.remote((a, b) => a.concat(b));
  expect(combined?.value).toEqual(['red', 'blue']);
  expect(combined?.checkpoint).toBeUndefined();
});

test('quality waits for sustained load, ignores suspension and recovers more slowly', () => {
  const q = adaptiveQuality({ frames: 2 });
  expect(q.update(40)).toBe(1); expect(q.update(500)).toBe(1);
  const reduced = q.update(40); expect(reduced).toBeLessThan(1);
  q.update(15); const recovered = q.update(15);
  expect(recovered).toBeGreaterThan(reduced); expect(recovered).toBeLessThan(1);
  expect(q.update(1, 'low')).toBeLessThan(reduced); expect(q.update(50, 'high')).toBe(1);
});
