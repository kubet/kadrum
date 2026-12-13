import { expect, test, vi } from 'vitest';
import { atlasRect, lintMaterials, materialRegistry, palette, rampColour, surfaceSeed } from '../src/materials.js';

const stops = ['#000000','#101010','#808080','#c08000','#ffffff'];
const data = {
  kinds: { soft: { sound: 'tap', floats: true } },
  bases: { weave: ['a', 'b', 'c'] },
  ramps: { day: stops, night: [...stops].reverse() },
  materials: {
    felt: { kind: 'soft', base: 'weave', ramp: 'biome' },
    carpet: { kind: 'soft', base: 'weave', ramp: 'night', floats: false },
  },
};

test('shared behaviour, per-surface overrides and fixed room ramps', () => {
  const lib = materialRegistry(data, 'felt');
  expect(lib.resolve('felt')).toMatchObject({ floats: true, sound: 'tap' });
  expect(lib.resolve('carpet')).toMatchObject({ floats: false, sound: 'tap' });
  expect(lib.ramp('carpet','day')).toBe(lib.ramp('felt','night'));
  expect(lib.ramp('felt','day')).not.toBe(lib.ramp('felt','night'));
  expect(() => lib.ramp('felt','void')).toThrow('void');
});

test('missing and inherited names warn with object provenance, never become materials', () => {
  const warn = vi.fn(), lib = materialRegistry(data, 'felt', warn);
  for (const tag of [undefined, 'lost', 'constructor', '__proto__']) {
    expect(lib.resolve(tag,'chair')).toBe(lib.entries.felt);
    expect(warn).toHaveBeenLastCalledWith(expect.stringContaining('chair'));
  }
  expect(warn).toHaveBeenCalledTimes(4);
  expect(() => materialRegistry(data,'absent')).toThrow('absent');
  expect(() => materialRegistry({ ...data, bases: { weave:['a','b'] } },'felt')).toThrow('weave');
  expect(() => materialRegistry({ ...data, kinds:{} },'felt')).toThrow('soft');
});

test('value ramps clamp both ends and blend in linear light', () => {
  const ramp = palette(stops);
  expect(rampColour(ramp,-1)).toEqual([0,0,0]);
  expect(rampColour(ramp,1.5)).toEqual([1,1,1]);
  expect(rampColour(ramp,.5)[0]).toBeCloseTo(.21586,5);
  expect(rampColour(ramp,.875)[2]).toBe(.5);
  expect(() => palette(['#fff',...stops.slice(1)])).toThrow('sRGB');
});

test('reloading a prop selects the same paint, inside the available sheets and tint range', () => {
  for (const n of [3,4]) {
    const phases = new Set<number>();
    for (let i=0; i<64; i++) {
      const [p,v,t] = surfaceSeed(`plank.${i}`, n);
      expect(surfaceSeed(`plank.${i}`, n)).toEqual([p,v,t]);
      phases.add(p);
      expect(Math.abs(v)).toBeLessThanOrEqual(.02);
      expect(Math.abs(t)).toBeLessThanOrEqual(.03);
    }
    expect([...phases].sort()).toEqual(n === 3 ? [0,1,2] : [0,1,2,3]);
  }
});

test('atlas UVs respect top-left mark order and do not bleed into neighbouring cells', () => {
  expect(atlasRect(0,2,.125)).toEqual([.0625,.5625,.375,.375]);
  expect(atlasRect(3,2)).toEqual([.5,0,.5,.5]);
  expect(() => atlasRect(4,2)).toThrow();
});

const wall = { file: 'workshop.js', object: 'panel', material: 'felt', ramp: 'day' };
const library = {
  budgets: { texel: 64, base: 256, sheet: 512, hero: 512, bytes: 1024, total: 6144 },
  bases: { weave: ['a.webp', 'b.webp', 'c.webp'] },
  kinds: data.kinds, ramps: data.ramps,
  sheets: { ink: { file: 'ink.webp', marks: ['red','blue'], columns: 2 } },
  heroes: { first: 'one.webp', alias: 'one.webp', last: 'two.webp' },
  materials: { felt: { ...data.materials.felt, spec: .25, wet: 0, grime: [], texel: 64,
    decals: 'ink', breaks: false, burns: true } },
  surfaces: [wall],
};
const assets = Object.fromEntries(['a','b','c','ink','one','two'].map(id =>
  [id + '.webp', { width: 128, height: 128, bytes: 1024 }]));

test('a room pass cannot be duplicated by changing mesh order or aliasing the same paint', () => {
  const room = (room: string, hero: string) => [
    { ...wall, room, decal: 'ink.red' }, { ...wall, room, hero }, { ...wall, room },
  ];
  const a = room('one','first');
  expect(lintMaterials(library, assets, [...a, ...room('two','last')])).toEqual([]);
  const issues = lintMaterials(library, assets, [...a, ...room('two','alias').reverse(), { ...wall, room: 'bare' }]);
  expect(issues.map(d => d.code)).toEqual(Array(3).fill('material.lazy'));
  expect(issues.every(d => d.file === wall.file && d.object === wall.object)).toBe(true);
});

test('renaming a sheet or a mark does not give a second room a different impression', () => {
  const sheets = { ...library.sheets, copy: { ...library.sheets.ink, marks: ['ruby','azure'] } };
  const rooms = [{ ...wall, room: 'a', decal: 'ink.red' }, { ...wall, room: 'b', decal: 'copy.ruby' }];
  expect(lintMaterials({ ...library, sheets }, assets, rooms).map(d => d.code)).toEqual(['material.lazy', 'material.lazy']);
  rooms[1]!.decal = 'copy.azure';
  expect(lintMaterials({ ...library, sheets }, assets, rooms)).toEqual([]);
});

test('the total includes authored plates, counting reused relief only once', () => {
  const edition = { map: 'paint.webp', relief: 'a.webp', period: 2 };
  const materials = { felt: { ...library.materials.felt, edition } };
  const textures = { ...assets, 'paint.webp': assets['a.webp']! };
  expect(lintMaterials({ ...library, materials }, textures)).toMatchObject([{ code: 'material.budget', object: 'budgets.total' }]);
  expect(lintMaterials({ ...library, materials, budgets: { ...library.budgets, total: 7168 } }, textures)).toEqual([]);
});

test('inclusive density bounds; measured repeats and bad tags report the object', () => {
  const surfaces = [44.8, 83.2, 44.79, 83.21].map(texel => ({ ...wall, texel }));
  const issues = lintMaterials(library, assets, [...surfaces, { ...wall, period: 3 },
    { ...wall, material: 'constructor' }, { file: 'house.js', object: 'lintel' },
    { ...wall, ramp: 'nightfall', decal: 'ink.green', hero: 'none' }]);
  expect(issues.map(d => d.code)).toEqual(['material.texel','material.texel','material.texel',
    'material.tag','material.tag','material.ramp','material.decal','material.hero']);
  expect(issues[4]).toMatchObject({ object: 'lintel', file: 'house.js' });
});

test('missing, malformed and over-budget textures are separate from a bad palette', () => {
  const issues = lintMaterials({ ...library, ramps: { day: ['#fff'] } }, {
    ...assets, 'b.webp': { width: 512, height: 128, bytes: 2048 },
    'c.webp': { width: 0, height: 0, bytes: 10 },
  });
  expect(issues.filter(d => d.code === 'material.budget').map(d => d.file)).toEqual(['b.webp','b.webp','look/materials.json']);
  expect(issues).toEqual(expect.arrayContaining([
    expect.objectContaining({ code: 'material.ramp', object: 'day' }),
    expect.objectContaining({ code: 'material.texture', file: 'c.webp' }),
    expect.objectContaining({ code: 'material.base', file: 'b.webp' }),
  ]));
});
