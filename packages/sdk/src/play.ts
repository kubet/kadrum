import type { Kadrum } from './index.js';

export type Quality = 'auto' | 'low' | 'high';
export interface Settings {
  volume: number; sensitivity: number; invertY: boolean; reducedMotion: boolean; quality: Quality;
  bindings: Record<string, string[]>;
  /** Side for touch actions. The opposite side steers. */
  hand?: 'left' | 'right';
}

// Storage is optional in private windows and sandboxed frames.
function read(key: string) {
  try { return localStorage.getItem(key) ?? null; } catch { return undefined; }
}
function write(key: string, value: string) {
  try { localStorage.setItem(key, value); return true; } catch { return false; }
}
function parse<T>(text: string | null | undefined): T | null {
  if (!text) return null;
  try { return JSON.parse(text) as T; } catch { return null; }
}
/** Supply old, game-relative keys only when there are no saved preferences yet. */
export function preferences(id: string, migrate?: (get: (key: string) => string | null) => Partial<Settings>,
  { persistent = true } = {}) {
  const key = `${id}.settings`;
  let motionChosen = false;
  const settings: Required<Settings> = {
    volume: 1, sensitivity: 1, invertY: false, quality: 'auto', bindings: {}, hand: 'right',
    reducedMotion: globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
  };
  function apply(p: Partial<Settings>) {
    if (p.volume !== undefined && Number.isFinite(p.volume)) settings.volume = Math.max(0, Math.min(1, p.volume));
    if (p.sensitivity !== undefined && p.sensitivity > 0 && Number.isFinite(p.sensitivity)) settings.sensitivity = p.sensitivity;
    if (typeof p.invertY === 'boolean') settings.invertY = p.invertY;
    if (p.hand === 'left' || p.hand === 'right') settings.hand = p.hand;
    if (typeof p.reducedMotion === 'boolean') { settings.reducedMotion = p.reducedMotion; motionChosen = true; }
    if (p.quality === 'auto' || p.quality === 'high' || p.quality === 'low') settings.quality = p.quality;
    if (p.bindings) {
      settings.bindings = Object.fromEntries(Object.entries(p.bindings)
        .filter(([, keys]) => Array.isArray(keys) && keys.every(code => typeof code === 'string'))
        .map(([name, keys]) => [name, keys.slice()]));
    }
  }
  const saved = persistent && parse<Partial<Settings>>(read(key));
  if (saved) apply(saved);
  else if (persistent && migrate) apply(migrate(name => read(`${id}.${name}`) ?? null));
  return {
    settings,
    set(patch: Partial<Settings>) {
      apply(patch);
      if (persistent) write(key, JSON.stringify(motionChosen ? settings : { ...settings, reducedMotion: undefined }));
    },
  };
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

export interface ProgressSnapshot<T, C = string> {
  stamp: number; value: T; checkpoint?: C; grants?: string[];
}
type Legacy<T> = (old: unknown) => T | undefined;
export interface ProgressOptions<T> {
  persistent?: boolean;
  migrate?: Legacy<T>;
  /** Each migration keyed by n takes a value with v:n and returns one with v:n+1. */
  version?: number;
  migrations?: Record<number, (value: unknown) => unknown>;
  /** Check each version, including the source and the final serialized value. */
  validate?: (value: unknown, checkpoint: unknown) => boolean;
  /** Evaluated when the host answers, before adoption, merging or writing. */
  adopt?: () => boolean;
}

/** JSON snapshots; the current progress and return point are written together. */
export function progress<T, C = string>(id: string, k?: Pick<Kadrum, 'attached' | 'has' | 'call'>,
  slot = 'progress', options: Legacy<T> | ProgressOptions<T> = {}) {
  type Snapshot = ProgressSnapshot<T, C>;
  const { persistent = true, migrate, version, migrations, validate, adopt } =
    typeof options === 'function' ? { migrate: options } : options;
  const key = `${id}.${slot}`;
  const revision = (value: unknown) => (value as { v?: number } | null)?.v;
  function decode(source: string | null): Snapshot | null {
    let data = parse<Snapshot>(source);
    if (data === null) return null;
    try {
      if (!Number.isFinite(data.stamp) || !Object.hasOwn(data, 'value')) {
        const value = migrate?.(data);
        if (value === undefined) return null;
        data = { stamp: 0, value };
      }
      if (data.grants !== undefined && !(Array.isArray(data.grants) && data.grants.every(g => typeof g === 'string'))) return null;
      while (!validate || validate(data.value, data.checkpoint) === true) {
        const v = revision(data.value);
        if (version === undefined || v === version) return data;
        if (v === undefined || !Number.isSafeInteger(v) || v >= version) return null;
        const next = migrations?.[v]?.(data.value);
        if (revision(next) !== v + 1) return null;
        data.value = next as T;
      }
    } catch { /* An unreadable version must not replace a working snapshot. */ }
    return null;
  }
  const source = persistent ? read(key) : undefined;
  const initial = decode(source ?? null);
  let incompatible: 'local' | 'remote' | undefined = source != null && !initial ? 'local' : undefined;
  if (!persistent || incompatible) k = undefined;
  let durable = source !== undefined && !incompatible;
  let text = initial && JSON.stringify(initial);
  const load = () => parse<Snapshot>(text);
  let stamp = initial?.stamp ?? 0, hostStamp = 0;
  let pending = Promise.resolve();
  function commit(encoded: string, time: number) {
    text = encoded;
    stamp = time;
    if (durable) durable = write(key, encoded);
  }
  function store(value: T, checkpoint?: C, grants?: string[]) {
    const time = Math.max(Date.now(), stamp + 1, hostStamp + 1);
    const encoded = JSON.stringify({ stamp: time, value, checkpoint, grants });
    if (validate || version !== undefined) {
      const saved: Snapshot = JSON.parse(encoded);
      if (!Object.hasOwn(saved, 'value') || (version !== undefined && revision(saved.value) !== version)
        || (validate && validate(saved.value, saved.checkpoint) !== true)) return;
    }
    commit(encoded, time);
    if (k) pending = pending.then(async () => {
      await k.attached;
      if (!incompatible && text === encoded && k.has('storage')) await k.call('storage', 'set', slot, encoded);
    }).catch(() => { /* The local checkpoint survives an unavailable host. */ });
    return pending;
  }
  function save(value: T, checkpoint?: C) {
    const prior = load();
    return store(value, checkpoint === undefined ? prior?.checkpoint : checkpoint, prior?.grants)
      ?? Promise.reject(new TypeError('Invalid snapshot'));
  }
  /** Commit the isolated draft and receipt together, before returning it for display. */
  function grant(id: string, value: T, apply: (draft: T) => boolean, checkpoint?: C) {
    const prior = load();
    if (prior?.grants?.includes(id)) return;
    const draft = structuredClone(value);
    if (apply(draft) === true && store(draft, checkpoint === undefined ? prior?.checkpoint : checkpoint, [...prior?.grants ?? [], id])) {
      return draft;
    }
  }
  /** Serialize reads with writes so a save during attachment can't erase a merge. */
  function remote(merge?: (local: T, hosted: T) => T) {
    if (!k) return Promise.resolve(load());
    const sync = pending.then(async () => {
      if (!await k.attached || !k.has('storage')) return;
      const source = await k.call<string | null>('storage', 'get', slot).catch(() => null);
      if (source == null) return;
      const hosted = decode(source);
      incompatible = hosted ? undefined : 'remote';
      if (!hosted) return;
      hostStamp = hosted.stamp;
      if (adopt && adopt() !== true) return;
      const local = load();
      const newer = !local || hosted.stamp > stamp;
      if (merge && local) {
        const grants = local.grants || hosted.grants
          ? [...new Set([...local.grants ?? [], ...hosted.grants ?? []])] : undefined;
        if (!store(merge(local.value, hosted.value), (newer ? hosted : local).checkpoint, grants)) {
          throw new TypeError('Invalid snapshot');
        }
      } else if (newer) commit(JSON.stringify(hosted), hosted.stamp);
    });
    pending = sync.catch(() => { /* A rejected merge doesn't poison later saves. */ });
    return sync.then(load);
  }
  return {
    load, save, grant, remote,
    get persistent() { return durable; },
    get incompatible() { return incompatible; },
  };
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
