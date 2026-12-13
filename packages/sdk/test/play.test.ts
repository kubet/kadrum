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

test('changing hands does not make the current system motion default a player setting', () => {
  memory();
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const prefs = preferences('a');
  const keys = ['KeyM'];
  prefs.set({ bindings: { map: keys }, hand: 'left' });
  keys.push('KeyN');
  expect(prefs.settings.bindings.map).toEqual(['KeyM']);
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  expect(preferences('a').settings).toMatchObject({ reducedMotion: false, hand: 'left' });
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

test('opening a hidden page, restoring visibility, and closing a menu cannot clear host pause', () => {
  const events = new Map<string, () => void>();
  const page = Object.assign(new EventTarget(), { hidden: true });
  const state = pauseState({ on(name, fn) { events.set(name, fn); return () => events.delete(name); } }, vi.fn(), page as Document);
  expect(state.paused).toBe(true);
  events.get('pause')!(); state.set('menu', true);
  page.hidden = false; page.dispatchEvent(new Event('visibilitychange'));
  state.set('menu', false);
  expect(state.paused).toBe(true);
  expect(state.has('host')).toBe(true);
  events.get('resume')!();
  expect(state.paused).toBe(false);
  state.dispose();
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

type Counter = { v: number; n: number };
const policy = {
  version: 3,
  validate(value: unknown, checkpoint: unknown) {
    const data = value as Counter;
    return Number.isInteger(data.n) && data.n >= 0 && (checkpoint === undefined || typeof checkpoint === 'string');
  },
  migrations: {
    1: (old: unknown) => ({ v: 2, n: (old as Counter).n + 1 }),
    2: (old: unknown) => ({ v: 3, n: (old as Counter).n * 2 }),
  },
};

test('migrations run in order without writing at title; the next save keeps checkpoint and receipts', async () => {
  const map = memory();
  const original = JSON.stringify({ stamp: 10, value: { v: 1, n: 1 }, checkpoint: 'pier', grants: ['first'] });
  map.set('a.run', original);
  const slot = progress<Counter>('a', undefined, 'run', policy);
  expect(slot.load()).toEqual({ stamp: 10, value: { v: 3, n: 4 }, checkpoint: 'pier', grants: ['first'] });
  expect(map.get('a.run')).toBe(original);
  await slot.save({ v: 3, n: 5 });
  expect(progress('a', undefined, 'run').load()).toMatchObject({
    value: { v: 3, n: 5 }, checkpoint: 'pier', grants: ['first'],
  });
});

test.each([
  ['future', { v: 4, n: 0 }, policy.migrations],
  ['invalid source', { v: 1, n: -1 }, policy.migrations],
  ['missing link', { v: 1, n: 0 }, {}],
  ['wrong step', { v: 1, n: 0 }, { 1: () => ({ v: 3, n: 0 }) }],
  ['throw', { v: 1, n: 0 }, { 1: () => { throw new Error('unsupported'); } }],
  ['bad middle', { v: 1, n: 0 }, { 1: () => ({ v: 2, n: -1 }), 2: () => ({ v: 3, n: 1 }) }],
  ['bad result', { v: 2, n: 0 }, { 2: () => ({ v: 3, n: -1 }) }],
] as const)('incompatible local snapshot (%s) survives even when play continues', async (_label, value, migrations) => {
  const map = memory();
  const source = JSON.stringify({ stamp: 10, value });
  map.set('a.run', source);
  const slot = progress<Counter>('a', undefined, 'run', { ...policy, migrations });
  expect(slot.incompatible).toBe('local');
  expect(slot.load()).toBeNull();
  await slot.save({ v: 3, n: 5 });
  expect(slot.load()?.value.n).toBe(5);
  expect(slot.persistent).toBe(false);
  expect(map.get('a.run')).toBe(source);
});

test('a late host answer cannot replace the local checkpoint, even before the first local save', async () => {
  const map = memory();
  const source = JSON.stringify({ stamp: 10, value: { v: 3, n: 8 }, checkpoint: 'local' });
  map.set('a.run', source);
  let playing = false;
  const started = Promise.withResolvers<void>(), reply = Promise.withResolvers<string>();
  const call = vi.fn(() => { started.resolve(); return reply.promise; });
  const k = { attached: Promise.resolve({}), has: () => true, call } as unknown as Kadrum;
  const slot = progress<Counter>('a', k, 'run', { ...policy, adopt: () => !playing });
  const sync = slot.remote();
  await started.promise;
  playing = true;
  reply.resolve(JSON.stringify({ stamp: 20, value: { v: 1, n: 1 }, checkpoint: 'remote' }));
  expect((await sync)?.checkpoint).toBe('local');
  expect(map.get('a.run')).toBe(source);
  expect(slot.load()?.value.n).toBe(8);
});

test('invalid host checkpoints cannot overwrite or merge; a later compatible answer can migrate', async () => {
  const map = memory();
  const source = JSON.stringify({ stamp: 10, value: { v: 3, n: 8 }, checkpoint: 'local' });
  map.set('a.run', source);
  const call = vi.fn().mockResolvedValueOnce(JSON.stringify({ stamp: 20, value: { v: 3, n: 8 }, checkpoint: 1 }))
    .mockResolvedValueOnce(JSON.stringify({ stamp: 30, value: { v: 1, n: 1 }, checkpoint: 'remote' }));
  const k = { attached: Promise.resolve({}), has: () => true, call } as unknown as Kadrum;
  const slot = progress<Counter>('a', k, 'run', policy);
  const merge = vi.fn();
  await slot.remote(merge);
  expect(merge).not.toHaveBeenCalled();
  expect(slot.incompatible).toBe('remote');
  expect(map.get('a.run')).toBe(source);
  expect(await slot.remote()).toEqual({ stamp: 30, value: { v: 3, n: 4 }, checkpoint: 'remote' });
  expect(progress('a', undefined, 'run').load()).toEqual(slot.load());
  expect(slot.incompatible).toBeUndefined();
});

test('a queued local save cannot overwrite an incompatible host record', async () => {
  memory();
  const call = vi.fn(async () => JSON.stringify({ stamp: 20, value: { v: 4, n: 8 } }));
  const k = { attached: Promise.resolve({}), has: () => true, call } as unknown as Kadrum;
  const slot = progress<Counter>('a', k, 'run', policy);
  const sync = slot.remote();
  await slot.save({ v: 3, n: 1 }, 'local');
  expect((await sync)?.checkpoint).toBe('local');
  expect(call.mock.calls).toEqual([['storage', 'get', 'run']]);
});

test('a failed transaction publishes neither effects nor receipt; a successful grant survives ordinary saves', async () => {
  const map = memory();
  const slot = progress<Counter>('a', undefined, 'run', policy);
  const state = { v: 3, n: 2 };
  await slot.save(state, 'start');
  const before = map.get('a.run');
  expect(slot.grant('once', state, d => { d.n--; return false; }, 'end')).toBeUndefined();
  expect(slot.grant('once', state, d => { d.n = -1; return true; }, 'end')).toBeUndefined();
  expect(() => slot.grant('once', state, d => { d.n--; throw new Error('cancel'); })).toThrow('cancel');
  await expect(slot.save({ v: 2, n: 1 })).rejects.toThrow('Invalid snapshot');
  expect(map.get('a.run')).toBe(before);
  expect(slot.load()?.value).toEqual({ v: 3, n: 2 });
  const next = slot.grant('once', state, d => { d.n--; return true; }, 'end')!;
  expect(state.n).toBe(2);
  expect(next.n).toBe(1);
  expect(JSON.parse(map.get('a.run')!)).toMatchObject({ checkpoint: 'end', value: next, grants: ['once'] });
  next.n++;
  expect(slot.load()?.value.n).toBe(1);
  await slot.save(next);
  const reopened = progress<Counter>('a', undefined, 'run', policy);
  const duplicate = vi.fn(() => true);
  expect(reopened.grant('once', next, duplicate)).toBeUndefined();
  expect(duplicate).not.toHaveBeenCalled();
  expect(reopened.load()).toMatchObject({ checkpoint: 'end', value: next, grants: ['once'] });
});

test('a quota failure keeps the grant and its receipt together in memory', () => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem() { throw new Error('full'); } });
  const slot = progress<Counter>('a', undefined, 'run', policy);
  const state = { v: 3, n: 0 };
  slot.grant('once', state, d => { d.n++; return true; }, 'end');
  expect(slot.persistent).toBe(false);
  expect(slot.load()).toMatchObject({ checkpoint: 'end', value: { n: 1 }, grants: ['once'] });
  expect(slot.grant('once', state, () => true)).toBeUndefined();
});

test('memory-only play never reads or writes host, progress or preferences', async () => {
  const getItem = vi.fn(), setItem = vi.fn(), call = vi.fn();
  vi.stubGlobal('localStorage', { getItem, setItem });
  const k = { attached: Promise.resolve({}), has: () => true, call } as unknown as Kadrum;
  const slot = progress<Counter>('a', k, 'run', { ...policy, persistent: false });
  preferences('a', undefined, { persistent: false }).set({ hand: 'left' });
  await slot.save({ v: 3, n: 1 }, 'start');
  expect(slot.grant('one', { v: 3, n: 1 }, d => { d.n++; return true; })).toEqual({ v: 3, n: 2 });
  expect(await slot.remote()).toMatchObject({ checkpoint: 'start', value: { n: 2 }, grants: ['one'] });
  expect(getItem).not.toHaveBeenCalled();
  expect(setItem).not.toHaveBeenCalled();
  expect(call).not.toHaveBeenCalled();
});

test('quality waits for sustained load, ignores suspension and recovers more slowly', () => {
  const q = adaptiveQuality({ frames: 2 });
  expect(q.update(40)).toBe(1); expect(q.update(500)).toBe(1);
  const reduced = q.update(40); expect(reduced).toBeLessThan(1);
  q.update(15); const recovered = q.update(15);
  expect(recovered).toBeGreaterThan(reduced); expect(recovered).toBeLessThan(1);
  expect(q.update(1, 'low')).toBeLessThan(reduced); expect(q.update(50, 'high')).toBe(1);
});
