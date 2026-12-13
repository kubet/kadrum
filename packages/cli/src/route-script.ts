const metrics = [
  'readyMs', 'firstInputMs', 'frameP50Ms', 'frameP95Ms', 'frameMaxMs', 'over33ms',
  'drawCalls', 'triangles', 'liveTextures', 'jsHeapBytes', 'estimatedGpuBytes',
] as const;
export type Limits = Partial<Record<typeof metrics[number], number>>;

interface Device {
  name: string;
  viewport: string;
  touch?: boolean;
}
interface Segment {
  name: string;
  region: string;
  durationMs: number;
  input?: string | Record<string, string>;
  phases?: { name: string; atMs: number }[];
  limits?: Limits;
}
interface Script {
  mode?: 'realtime' | 'simulated';
  devices: Device[];
  segments: Segment[];
  limits?: Limits;
  comparisons?: { reference: string; phase?: string; images?: string[] }[];
}

export function viewportSize(size: string) {
  const match = /^([1-9]\d*)x([1-9]\d*)$/.exec(size);
  if (!match || !match.slice(1).every(n => Number(n) >= 8 && Number(n) <= 4096)) {
    throw new Error('Use --viewport WIDTHxHEIGHT, 8 to 4096 pixels per side, e.g. 844x390.');
  }
  return { width: Number(match[1]), height: Number(match[2]) };
}

function fields(value: unknown, allowed: readonly string[], where: string) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`Expected an object for ${where}.`);
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) throw new Error(`Unknown ${where} field: ${key}.`);
  }
}

function limits(value: Limits | undefined) {
  if (value === undefined) return;
  fields(value, metrics, 'limits');
  for (const [key, max] of Object.entries(value)) {
    if (!Number.isFinite(max) || max < 0) throw new Error(`Limit ${key} must be a non-negative number.`);
  }
}

const label = (name: string) => typeof name === 'string' && name.trim() !== '';

function unique(names: Set<string>, name: string, kind: string) {
  if (!label(name) || names.has(name)) throw new Error(`Use a unique, non-empty ${kind} name: ${name}.`);
  names.add(name);
}

/** Compile local segment times once. Names are report labels, never output paths. */
export function routeScript(text: string) {
  const script: Script = JSON.parse(text);
  fields(script, ['devices', 'segments', 'limits', 'comparisons', 'mode'], 'route');
  if (script.mode !== undefined && script.mode !== 'realtime' && script.mode !== 'simulated') {
    throw new Error('Route mode must be realtime or simulated.');
  }
  limits(script.limits);
  if (!Array.isArray(script.devices) || !script.devices.length) throw new Error('Specify at least one route device.');
  const names = new Set<string>();
  const devices = script.devices.map(device => {
    fields(device, ['name', 'viewport', 'touch'], 'device');
    unique(names, device.name, 'device');
    if (device.touch !== undefined && typeof device.touch !== 'boolean') throw new Error('Device touch must be boolean.');
    return { ...device, size: viewportSize(device.viewport), touch: device.touch ?? false };
  });
  if (!Array.isArray(script.segments) || !script.segments.length) throw new Error('Specify at least one route segment.');
  const segmentsSeen = new Set<string>(), phasesSeen = new Set<string>();
  const visits = new Map<string, string>();
  const phases: { name: string; ms: number; segment: string }[] = [];
  let durationMs = 0;
  const segments = script.segments.map(segment => {
    fields(segment, ['name', 'region', 'durationMs', 'input', 'phases', 'limits'], 'segment');
    const { name, region, durationMs: length, input, phases: captures = [] } = segment;
    unique(segmentsSeen, name, 'segment');
    if (!label(region)) throw new Error(`Give ${name} a region label.`);
    if (!Number.isSafeInteger(length) || length < 1 || durationMs + length > 0x7fffffff) {
      throw new Error(`Use a positive integer durationMs in ${name}, with at most 2147483647 ms in total.`);
    }
    if (input !== undefined && typeof input !== 'string') {
      fields(input, [...names], 'input');
      for (const device of names) {
        if (typeof input[device] !== 'string') throw new Error(`Missing input for ${device} in ${name}. Use "" for no input.`);
      }
    }
    limits(segment.limits);
    if (!Array.isArray(captures)) throw new Error(`Expected a phases array in ${name}.`);
    for (const phase of captures) {
      fields(phase, ['name', 'atMs'], 'phase');
      unique(phasesSeen, phase.name, 'phase');
      if (!Number.isSafeInteger(phase.atMs) || phase.atMs < 0 || phase.atMs > length) {
        throw new Error(`Phase ${phase.name} needs integer atMs between 0 and ${length}.`);
      }
      phases.push({ name: phase.name, ms: durationMs + phase.atMs, segment: name });
    }
    const fromMs = durationMs, revisitOf = visits.get(region);
    durationMs += length;
    visits.set(region, name);
    return { name, region, revisitOf, fromMs, durationMs: length, input, limits: { ...script.limits, ...segment.limits } };
  });
  const { comparisons = [] } = script;
  if (!Array.isArray(comparisons)) throw new Error('Expected a comparisons array.');
  for (const item of comparisons) {
    fields(item, ['reference', 'phase', 'images'], 'comparison');
    if (!label(item.reference)) throw new Error('Expected a reference image path.');
    if (item.phase !== undefined && !phasesSeen.has(item.phase)) throw new Error(`Unknown comparison phase: ${item.phase}.`);
    if (item.images !== undefined && (!Array.isArray(item.images) || !item.images.every(label))) {
      throw new Error('Expected a list of device image paths.');
    }
    if (!item.phase && !item.images?.length) throw new Error('Compare the reference to a phase or device images.');
  }
  phases.sort((a, b) => a.ms - b.ms);
  return { mode: script.mode ?? 'realtime', devices, segments, phases, durationMs, comparisons };
}
