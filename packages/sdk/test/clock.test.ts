import { expect, test } from 'vitest';
import { clock, type ClockEvent } from '../src/clock.js';

const intervals = [{ id: 'open', duration: 2 }, { id: 'tick', duration: 0 }, { id: 'shut', duration: 3 }];

test('a skip crosses every mark, exits before entering, and never occupies a notch', () => {
  const t = clock(intervals, [{ id: 'bell', at: 2 }, { id: 'ready', at: 1 }]);
  const events: ClockEvent[] = [];
  const collect = (e: ClockEvent) => events.push(e);
  expect(t.advance(2, collect)).toEqual({ id: 'shut', time: 2, phase: 0, cycle: 0 });
  t.advance(0, collect);
  t.restore(2, collect);
  expect(events).toEqual([
    { kind: 'mark', id: 'ready', cycle: 0, at: 1 },
    { kind: 'exit', id: 'open', cycle: 0, at: 2 },
    { kind: 'mark', id: 'tick', cycle: 0, at: 2 },
    { kind: 'mark', id: 'bell', cycle: 0, at: 2 },
    { kind: 'enter', id: 'shut', cycle: 0, at: 2 },
  ]);
  events.length = 0;
  expect(t.advance(8, collect)).toEqual({ id: 'open', time: 0, phase: 0, cycle: 2 });
  expect(events.map(e => [e.cycle, e.at, e.id])).toEqual([
    [0, 5, 'shut'], [1, 5, 'open'], [1, 6, 'ready'], [1, 7, 'open'], [1, 7, 'tick'],
    [1, 7, 'bell'], [1, 7, 'shut'], [1, 10, 'shut'], [2, 10, 'open'],
  ]);
});

test('restoring a frozen sample reconstructs its phase without replaying earlier effects', () => {
  const t = clock(intervals);
  t.restore(6.5);
  const fixed = t.freeze();
  t.advance(13);
  expect(fixed).toEqual({ id: 'open', cycle: 1, time: 1.5, phase: .75 });
  expect(Object.isFrozen(fixed)).toBe(true);
  const resumed = clock(intervals);
  expect(resumed.restore(fixed.cycle * t.period + fixed.time)).toEqual(fixed);
  const events: ClockEvent[] = [];
  resumed.advance(.5, e => events.push(e));
  expect(events.map(e => e.id)).toEqual(['open', 'tick', 'shut']);
});

test('restoring backwards reverses seam events once and excludes the destination edge', () => {
  const t = clock([{ id: 'start', duration: 0 }, ...intervals, { id: 'end', duration: 0 }]);
  const events: ClockEvent[] = [];
  t.restore(5);
  expect(t.restore(2, e => events.push(e))).toMatchObject({ id: 'shut', cycle: 0, phase: 0 });
  expect(events).toEqual([
    { kind: 'exit', id: 'open', cycle: 1, at: 5 },
    { kind: 'mark', id: 'start', cycle: 1, at: 5 },
    { kind: 'mark', id: 'end', cycle: 0, at: 5 },
    { kind: 'enter', id: 'shut', cycle: 0, at: 5 },
  ]);
});

test.each([30, 60, 120])('fractional edges stay on the same step at %i Hz', hz => {
  const t = clock([{ id: 'a', duration: .1 }, { id: 'b', duration: .2 }]);
  const frames: number[] = [];
  for (let frame = 1; frame <= hz; frame++) t.advance(1 / hz, e => {
    if (e.kind === 'enter') frames.push(frame);
  });
  expect(frames).toEqual([1, 3, 4, 6, 7, 9, 10].map(n => n * hz / 10));
  expect(t.sample).toMatchObject({ cycle: 3, id: 'b' });
  expect(t.sample.phase).toBeCloseTo(0);
});

test('an empty cycle, invalid offsets or unbounded restores cannot start a crossing loop', () => {
  expect(() => clock([])).toThrow(RangeError);
  expect(() => clock([{ id: 'tick', duration: 0 }])).toThrow(RangeError);
  expect(() => clock([{ id: 'bad', duration: -1 }, ...intervals])).toThrow(RangeError);
  expect(() => clock(intervals, [{ id: 'bell', at: 6 }])).toThrow(RangeError);
  const t = clock(intervals);
  expect(() => t.restore(Infinity)).toThrow(RangeError);
  expect(() => t.restore(-1)).toThrow(RangeError);
  expect(t.sample.time).toBe(0);
});
