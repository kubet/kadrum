export interface ClockInterval { id: string; duration: number }
export interface ClockMark { id: string; at: number }
export interface ClockEvent extends ClockMark { kind: 'exit' | 'mark' | 'enter'; cycle: number }
export interface ClockSample { id: string; cycle: number; time: number; phase: number }

// A decimal boundary can differ by a few ulps between the schedule and a restored time.
const before = (a: number, b: number) => b - a > b * Number.EPSILON * 2;

/** A repeating schedule in caller units. Zero-length intervals are marks, never active phases. */
export function clock(intervals: readonly ClockInterval[], marks: readonly ClockMark[] = []) {
  const spans: (ClockInterval & ClockMark)[] = [];
  const edges: Omit<ClockEvent, 'cycle'>[] = [];
  let period = 0;
  for (const { id, duration } of intervals) {
    if (!(duration >= 0)) throw new RangeError('duration');
    if (duration) {
      spans.push({ id, duration, at: period });
      edges.push({ id, at: period, kind: 'enter' });
      period += duration;
      edges.push({ id, at: period, kind: 'exit' });
    } else edges.push({ id, at: period, kind: 'mark' });
  }
  if (!period || !Number.isFinite(period)) throw new RangeError('period');
  for (const { id, at } of marks) {
    if (!(at >= 0 && at <= period)) throw new RangeError('mark');
    edges.push({ id, at, kind: 'mark' });
  }
  const order = { exit: 0, mark: 1, enter: 2 };
  edges.sort((a, b) => before(a.at, b.at) ? -1 : before(b.at, a.at) ? 1 : order[a.kind] - order[b.kind]);

  const sample = { id: spans[0]!.id, cycle: 0, time: 0, phase: 0 };
  let elapsed = 0, error = 0;
  /** Absolute time. Without a listener this seeks directly, without replaying past events. */
  function restore(target: number, crossed?: (event: ClockEvent) => void): Readonly<ClockSample> {
    let end = Math.floor(target / period);
    if (!before(target, (end + 1) * period)) end++;
    if (target < 0 || !Number.isSafeInteger(end)) throw new RangeError('time');
    if (crossed && target !== elapsed) {
      // Forward (old, new]; reverse undoes the same edges in reverse order.
      const forward = target > elapsed, step = forward ? 1 : -1;
      const from = Math.min(elapsed, target), to = Math.max(elapsed, target);
      for (let cycle = sample.cycle; ; cycle += step) {
        for (let i = 0; i < edges.length; i++) {
          const { id, kind, at } = edges[forward ? i : edges.length - 1 - i]!;
          const instant = cycle * period + at;
          if (before(from, instant) && !before(to, instant)) {
            crossed({ id, cycle, at: instant, kind: forward || kind === 'mark' ? kind : kind === 'enter' ? 'exit' : 'enter' });
          }
        }
        if (cycle === end) break;
      }
    }
    elapsed = target;
    error = 0;
    sample.cycle = end;
    const base = end * period;
    for (let i = spans.length - 1; i >= 0; i--) {
      const span = spans[i]!;
      if (!before(target, base + span.at)) {
        sample.time = Math.max(target - base, span.at);
        sample.id = span.id;
        sample.phase = (sample.time - span.at) / span.duration;
        break;
      }
    }
    return sample;
  }
  function advance(delta: number, crossed?: (event: ClockEvent) => void) {
    if (delta === 0) return sample as Readonly<ClockSample>;
    // Carry rounding error across substeps so frame rate doesn't move a boundary.
    const dt = delta - error, target = elapsed + dt;
    const nextError = target - elapsed - dt;
    const result = restore(target, crossed);
    error = nextError;
    return result;
  }
  return { period, sample: sample as Readonly<ClockSample>, advance, restore, freeze: () => Object.freeze({ ...sample }) };
}
