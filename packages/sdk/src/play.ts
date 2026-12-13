import type { Kadrum } from './index.js';

export type Quality = 'auto' | 'low' | 'high';
export interface Settings {
  volume: number; sensitivity: number; invertY: boolean; reducedMotion: boolean; quality: Quality;
  bindings: Record<string, string[]>;
}

// Storage is optional in private windows and sandboxed frames.
function read(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function write(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* Continue in memory. */ }
}
function parse<T>(text: string | null): T | null {
  if (!text) return null;
  try { return JSON.parse(text) as T; } catch { return null; }
}
/** Supply old, game-relative keys only when there are no saved preferences yet. */
export function preferences(id: string, migrate?: (get: (key: string) => string | null) => Partial<Settings>) {
  const key = `${id}.settings`;
  const settings: Settings = {
    volume: 1, sensitivity: 1, invertY: false, quality: 'auto', bindings: {},
    reducedMotion: globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
  };
  function apply(p: Partial<Settings>) {
    if (p.volume !== undefined && Number.isFinite(p.volume)) settings.volume = Math.max(0, Math.min(1, p.volume));
    if (p.sensitivity !== undefined && p.sensitivity > 0 && Number.isFinite(p.sensitivity)) settings.sensitivity = p.sensitivity;
    if (typeof p.invertY === 'boolean') settings.invertY = p.invertY;
    if (typeof p.reducedMotion === 'boolean') settings.reducedMotion = p.reducedMotion;
    if (p.quality === 'auto' || p.quality === 'high' || p.quality === 'low') settings.quality = p.quality;
    if (p.bindings) settings.bindings = Object.fromEntries(Object.entries(p.bindings).filter(([, keys]) =>
      Array.isArray(keys) && keys.every(code => typeof code === 'string')));
  }
  const saved = parse<Partial<Settings>>(read(key));
  if (saved) apply(saved);
  else if (migrate) apply(migrate(name => read(`${id}.${name}`)));
  return { settings, set(patch: Partial<Settings>) { apply(patch); write(key, JSON.stringify(settings)); } };
}

/** Independent pause owners: a host resume must not dismiss a player's menu. */
export function pauseState(k: Pick<Kadrum, 'on'>, changed: (paused: boolean) => void, page = globalThis.document) {
  const reasons = new Set<string>();
  if (page?.hidden) reasons.add('hidden');
  function set(reason: string, paused: boolean) {
    if (paused === reasons.has(reason)) return;
    if (paused) reasons.add(reason); else reasons.delete(reason);
    changed(reasons.size > 0);
  }
  const hide = () => set('hidden', page.hidden);
  page?.addEventListener('visibilitychange', hide);
  const pause = k.on('pause', () => set('host', true));
  const resume = k.on('resume', () => set('host', false));
  return {
    set, has: (reason: string) => reasons.has(reason), get paused() { return reasons.size > 0; },
    dispose() { pause(); resume(); page?.removeEventListener('visibilitychange', hide); },
  };
}

/** JSON snapshots; the current progress and return point are written together. */
export function progress<T, C = string>(id: string, k?: Pick<Kadrum, 'attached' | 'has' | 'call'>,
  slot = 'progress', migrate?: (old: unknown) => T | undefined) {
  type Snapshot = { stamp: number; value: T; checkpoint?: C };
  const key = `${id}.${slot}`;
  function decode(text: string | null): Snapshot | null {
    const data = parse<Snapshot>(text);
    if (data && Number.isFinite(data.stamp) && Object.hasOwn(data, 'value')) return data;
    if (data === null) return null;
    const value = migrate?.(data);
    return value === undefined ? null : { stamp: 0, value };
  }
  let text = read(key);
  const load = () => decode(text);
  let stamp = load()?.stamp ?? 0;
  let pending = Promise.resolve();
  function store(value: T, checkpoint: C | undefined) {
    stamp = Math.max(Date.now(), stamp + 1);
    const encoded = JSON.stringify({ stamp, value, checkpoint });
    text = encoded; write(key, encoded);
    if (k) pending = pending.then(async () => {
      await k.attached;
      if (text === encoded && k.has('storage')) await k.call('storage', 'set', slot, encoded);
    }).catch(() => { /* The local checkpoint survives an unavailable host. */ });
    return pending;
  }
  function save(value: T, checkpoint = load()?.checkpoint) {
    return store(value, checkpoint);
  }
  /** Optionally combine both collections, even when the host copy is older.
   * Serialize the read with writes so a save during attachment can't erase it. */
  function remote(merge?: (local: T, hosted: T) => T) {
    if (!k) return Promise.resolve(load());
    pending = pending.then(async () => {
      if (!await k.attached || !k.has('storage')) return;
      const source = await k.call<string | null>('storage', 'get', slot).catch(() => null);
      const hosted = decode(source);
      if (!source || !hosted) return;
      const local = load();
      const newer = !local || hosted.stamp > stamp;
      if (merge && local) {
        stamp = Math.max(stamp, hosted.stamp);
        store(merge(local.value, hosted.value), (newer ? hosted : local).checkpoint);
      } else if (newer) {
        text = source; stamp = hosted.stamp; write(key, source);
      }
    });
    return pending.then(load);
  }
  return { load, save, remote };
}

/** Resolution multiplier, independent of the renderer's pixel budget. */
export function adaptiveQuality({ frames = 60, min = .55, slow = 26, fast = 18 } = {}) {
  let count = 0, sum = 0, scale = 1;
  return {
    update(ms: number, mode: Quality = 'auto') {
      if (mode !== 'auto') {
        sum = count = 0;
        scale = mode === 'low' ? min : 1;
      } else if (ms > 0 && ms < 250) {
        sum += ms;
        if (++count >= frames) {
          const avg = sum / count;
          scale = Math.min(1, Math.max(min, scale + (avg > slow ? -.13 : avg < fast ? .055 : 0)));
          sum = count = 0;
        }
      }
      return scale;
    },
  };
}
