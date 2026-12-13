// Optional: the host protocol and the other SDK modules never import this.
export * from './material-lint.js';
export { surfaceGLSL } from './surface.js';

export type RGB = readonly [number, number, number];
export type Ramp = readonly [RGB, RGB, RGB, RGB, RGB];

/** Convert evenly spaced sRGB paint stops to linear light for GPU uniforms. */
export function palette(stops: readonly string[]): Ramp {
  if (stops.length !== 5) throw new RangeError('A palette needs five stops');
  function channel(stop: string, i: number) {
    const c = parseInt(stop.slice(i, i + 2), 16) / 255;
    return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
  }
  function rgb(stop: string): RGB {
    if (!/^#[a-f\d]{6}$/i.test(stop)) throw new TypeError(`Not an sRGB colour: ${stop}`);
    return [channel(stop, 1), channel(stop, 3), channel(stop, 5)];
  }
  return [rgb(stops[0]!), rgb(stops[1]!), rgb(stops[2]!), rgb(stops[3]!), rgb(stops[4]!)];
}

/** CPU counterpart of surfaceRamp, for previews and non-WebGL renderers. */
export function rampColour(ramp: Ramp, value: number): RGB {
  const t = Math.max(0, Math.min(1, value)) * 4;
  const i = Math.min(3, Math.floor(t)), a = ramp[i]!, b = ramp[i + 1]!;
  function mix(k: 0 | 1 | 2) { return a[k] + (b[k] - a[k]) * (t - i); }
  return [mix(0), mix(1), mix(2)];
}

export interface MaterialLibrary<M extends { kind: string; base: string; ramp: string }, K extends object> {
  materials: Record<string, M>;
  kinds: Record<string, K>;
  bases: Record<string, readonly string[]>;
  ramps: Record<string, readonly string[]>;
}

/** Resolve shared behaviour once. IDs are data, not properties on Object.prototype. */
export function materialRegistry<M extends { kind: string; base: string; ramp: string }, K extends object>(
  data: MaterialLibrary<M, K>, fallback: string, warn?: (message: string) => void,
) {
  const entries: Record<string, Readonly<M & K>> = Object.create(null);
  const ramps: Record<string, Ramp> = Object.create(null);
  for (const [id, stops] of Object.entries(data.ramps)) ramps[id] = palette(stops);
  for (const [id, material] of Object.entries(data.materials)) {
    if (!Object.hasOwn(data.kinds, material.kind)) throw new Error(`${id}: unknown kind ${material.kind}`);
    const tiles = data.bases[material.base];
    if (!Array.isArray(tiles) || (tiles.length !== 3 && tiles.length !== 4)) throw new Error(`${id}: expected 3 or 4 tiles in ${material.base}`);
    if (material.ramp !== 'biome' && !ramps[material.ramp]) throw new Error(`${id}: unknown ramp ${material.ramp}`);
    entries[id] = Object.freeze({ ...data.kinds[material.kind]!, ...material });
  }
  if (!entries[fallback]) throw new Error(`Unknown fallback material: ${fallback}`);
  function resolve(id: string | undefined, object?: string) {
    if (id && entries[id]) return entries[id];
    warn?.(`${object ?? 'surface'}: ${id ? `unregistered ${id}` : 'untagged'}; using ${fallback}`);
    return entries[fallback]!;
  }
  function ramp(id: string, biome: string) {
    const key = resolve(id).ramp, name = key === 'biome' ? biome : key;
    if (!ramps[name]) throw new Error(`${id}: unknown ramp ${name}`);
    return ramps[name];
  }
  return { entries: Object.freeze(entries), ramps: Object.freeze(ramps), resolve, ramp };
}

/** Stable object-local phase, value and warmth. Never consume simulation RNG. */
export function surfaceSeed(key: string, variants: number): RGB {
  if (variants !== 3 && variants !== 4) throw new RangeError('Expected 3 or 4 variants');
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  return [h % variants, ((h >>> 8 & 255) / 255 - .5) * .04, ((h >>> 16 & 255) / 255 - .5) * .06];
}

/** Bottom-left UV rectangle inside a top-left ordered square atlas, with a gutter. */
export function atlasRect(index: number, columns: number, inset = 0): [number, number, number, number] {
  if (!Number.isInteger(index) || !Number.isInteger(columns) || index < 0 || index >= columns * columns || columns <= 0 || inset < 0 || inset >= .5)
    throw new RangeError('Invalid atlas cell');
  const size = (1 - 2 * inset) / columns;
  return [(index % columns + inset) / columns, (columns - 1 - Math.floor(index / columns) + inset) / columns, size, size];
}
