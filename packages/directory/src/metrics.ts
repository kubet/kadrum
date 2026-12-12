import { STAGES, type Creation, type Event, type Stage } from './store.js';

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

// One bit per stage avoids a Set per visit for every segment.
const stageBit = Object.fromEntries(STAGES.map((s, i) => [s, 1 << i])) as Record<Stage, number>;

function funnel(events: Event[], stages: Stage[]): Funnel {
  const out = {} as Funnel['stages'];
  for (const stage of STAGES) out[stage] = stages.includes(stage) ? 0 : null;
  const visits = new Map<string, number>();
  for (const { v, stage } of events) {
    const seen = visits.get(v) ?? 0;
    const bit = stageBit[stage];
    if (seen & bit) continue;
    visits.set(v, seen | bit);
    if (out[stage] !== null) out[stage]++;
  }
  return { stages: out, n: visits.size };
}

const quantile = (sorted: number[], q: number) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]! : null);

export function metrics(c: Creation, all: Event[]): Metrics {
  const events = all.filter((e) => e.c === c.id);
  const stages = observable(c);
  // Map and fromEntries keep client-supplied keys such as "__proto__" intact.
  const by = (key: (e: Event) => string) =>
    Object.fromEntries(Array.from(Map.groupBy(events, key), ([g, es]) => [g, funnel(es, stages)]));

  const launch = new Map<string, number | null>();
  const durations: number[] = [];
  if (stages.includes('interactive')) for (const e of events) {
    if (e.stage !== 'launch' && e.stage !== 'interactive') continue;
    const start = launch.get(e.v);
    if (start === null) continue; // Already sampled this visit.
    if (e.stage === 'launch') launch.set(e.v, e.t);
    else if (start !== undefined && e.t >= start) {
      durations.push(e.t - start);
      launch.set(e.v, null);
    }
  }
  durations.sort((a, b) => a - b);

  return {
    overall: funnel(events, stages),
    device: by((e) => e.device),
    source: by((e) => e.source),
    build: by((e) => e.build ?? 'unknown'),
    launchToInteractive: { p50: quantile(durations, 0.5), p95: quantile(durations, 0.95), n: durations.length },
  };
}
