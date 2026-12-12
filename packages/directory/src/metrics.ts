import type { Creation, Device, Event, Stage } from './store.js';

/**
 * Which stages a creation can report, by integration level.
 * Stages outside this set are shown as unknown, never as zero.
 */
export function observable(c: Creation): Stage[] {
  if (c.kind === 'url') return ['impression', 'outbound'];
  const embedded: Stage[] = ['impression', 'launch', 'loaded'];
  return c.sdk ? [...embedded, 'interactive', 'gameplay-start', 'continued', 'complete'] : embedded;
}

export interface Funnel {
  /** Unique visits reaching each stage; null when the integration cannot observe it. */
  stages: Record<Stage, number | null>;
  /** Visits in the sample. */
  n: number;
}

export interface Metrics {
  overall: Funnel;
  device: Record<string, Funnel>;
  source: Record<string, Funnel>;
  build: Record<string, Funnel>;
  /** Median ms from launch to interactive, with sample size. */
  launchToInteractive: { p50: number | null; p95: number | null; n: number };
}

function funnel(events: Event[], stages: Stage[]): Funnel {
  const visits = new Map<string, Set<Stage>>();
  for (const e of events) {
    const s = visits.get(e.v) ?? new Set();
    s.add(e.stage);
    visits.set(e.v, s);
  }
  const all: Stage[] = ['impression', 'outbound', 'launch', 'loaded', 'interactive', 'gameplay-start', 'continued', 'complete'];
  const out = {} as Record<Stage, number | null>;
  for (const st of all) out[st] = stages.includes(st) ? [...visits.values()].filter((s) => s.has(st)).length : null;
  return { stages: out, n: visits.size };
}

/** Map, not an object: group keys come from clients ("constructor", "__proto__" are valid sources). */
function groupBy(events: Event[], key: (e: Event) => string) {
  const groups = new Map<string, Event[]>();
  for (const e of events) {
    const k = key(e);
    const list = groups.get(k);
    if (list) list.push(e);
    else groups.set(k, [e]);
  }
  return groups;
}

const quantile = (sorted: number[], q: number) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]! : null);

export function metrics(c: Creation, all: Event[]): Metrics {
  const events = all.filter((e) => e.c === c.id);
  const stages = observable(c);
  const by = (k: (e: Event) => string) =>
    Object.fromEntries([...groupBy(events, k)].map(([g, es]) => [g, funnel(es, stages)]));

  const launch = new Map<string, number>();
  const durations: number[] = [];
  for (const e of events) {
    if (e.stage === 'launch') launch.set(e.v, e.t);
    if (e.stage === 'interactive' && launch.has(e.v)) durations.push(e.t - launch.get(e.v)!);
  }
  durations.sort((a, b) => a - b);

  return {
    overall: funnel(events, stages),
    device: by((e) => e.device as Device),
    source: by((e) => e.source),
    build: by((e) => e.build ?? 'unknown'),
    launchToInteractive: { p50: quantile(durations, 0.5), p95: quantile(durations, 0.95), n: durations.length },
  };
}
