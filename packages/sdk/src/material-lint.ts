export interface Surface {
  file: string;
  object: string;
  material?: string;
  texel?: number;
  room?: string;
  period?: number;
  decal?: string;
  hero?: string;
  ramp?: string;
}

interface Asset { bytes: number; width: number; height: number }
interface Finding { code: string; message: string; file: string; object: string }
type Table = Record<string, unknown>;
const record = (v: unknown): v is Table => typeof v === 'object' && v !== null && !Array.isArray(v);
const name = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '' && !/[\x00-\x1f\x7f]/.test(v);
const positive = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v > 0;
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every(name);
const library = 'look/materials.json';

/** Lint parsed data without loading game code. Supply measured textures for budget checks,
 * and optionally replace the exported surface list with observations from a live scene. */
export function lintMaterials(data: unknown, assets?: Record<string, Asset>, surfaces?: readonly Surface[]): Finding[] {
  const issues: Finding[] = [];
  function issue(code: string, object: string, message: string, file = library) {
    issues.push({ code: `material.${code}`, message, file, object });
  }
  if (!record(data)) {
    issue('schema', 'root', 'Expected a material library object.');
    return issues;
  }
  function table(key: string, value: unknown): Table {
    if (!record(value)) {
      issue('schema', key, 'Expected an object keyed by id.');
      return {};
    }
    if (Object.keys(value).some(id => !name(id))) issue('schema', key, 'Expected non-empty ids.');
    return value;
  }
  const budgets = table('budgets', data.budgets);
  for (const key of ['texel', 'base', 'sheet', 'hero', 'bytes', 'total']) {
    if (!positive(budgets[key])) issue('budget', `budgets.${key}`, 'Expected a positive integer limit.');
  }
  function density(value: unknown, object: string, file = library) {
    const target = budgets.texel;
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
      issue('texel', object, 'Expected a positive texel density in px/m.', file);
    } else if (positive(target) && (value * 10 < target * 7 || value * 10 > target * 13)) {
      issue('texel', object, `${value} px/m is outside ${target} px/m ±30%.`, file);
    }
  }

  let total = 0;
  const counted = new Set<string>();
  function texture(path: unknown, role: 'base' | 'sheet' | 'hero', object: string): path is string {
    if (!name(path) || !/\.webp$/i.test(path) || /[\\:?#%]/.test(path) || path.split('/').some(p => !p || p === '.' || p === '..')) {
      issue('texture', object, 'Expected a game-root-relative .webp path.');
      return false;
    }
    if (!assets) return true;
    const asset = Object.hasOwn(assets, path) ? assets[path] : undefined;
    if (!asset) {
      issue('texture', object, 'Texture missing from the export.', path);
      return false;
    }
    const { bytes, width, height } = asset;
    if (!counted.has(path)) {
      counted.add(path);
      if (positive(bytes)) total += bytes;
      if (positive(budgets.bytes) && bytes > budgets.bytes) issue('budget', object, `${bytes} bytes exceeds ${budgets.bytes} bytes per texture.`, path);
    }
    if (!positive(bytes) || !positive(width) || !positive(height)) {
      issue('texture', object, 'Invalid WebP size or dimensions.', path);
      return false;
    }
    const limit = budgets[role];
    if (positive(limit) && (width > limit || height > limit)) issue('budget', object, `${width}×${height} exceeds the ${role} limit of ${limit} px.`, path);
    return true;
  }

  const bases = table('bases', data.bases);
  for (const [id, variants] of Object.entries(bases)) {
    if (!Array.isArray(variants) || variants.length < 3 || variants.length > 4 || new Set(variants).size !== variants.length) {
      issue('base', id, 'Expected 3–4 distinct base textures.');
    }
    if (!Array.isArray(variants)) continue;
    let side: number | undefined;
    for (const path of variants) {
      if (!texture(path, 'base', id) || !assets) continue;
      const { width, height } = assets[path]!;
      if (width !== height || (side !== undefined && side !== width))
        issue('base', id, 'Variants must be square and the same size.', path);
      side = width;
    }
  }
  const sheets = new Map<string, Map<string, string>>();
  for (const [id, sheet] of Object.entries(table('sheets', data.sheets))) {
    if (!record(sheet)) {
      issue('sheet', id, 'Expected a decal sheet with a file and marks.');
      continue;
    }
    texture(sheet.file, 'sheet', id);
    if (!strings(sheet.marks) || !sheet.marks.length || new Set(sheet.marks).size !== sheet.marks.length) {
      issue('sheet', id, 'Expected distinct mark ids.');
    } else {
      const marks = new Map<string, string>();
      sheet.marks.forEach((mark, i) => marks.set(mark, `${sheet.file}:${sheet.columns}:${i}`));
      sheets.set(id, marks);
    }
    if (sheet.columns !== undefined && (!positive(sheet.columns) || (Array.isArray(sheet.marks) && sheet.marks.length > sheet.columns ** 2)))
      issue('sheet', id, 'Marks must fit inside a square grid.');
  }
  const heroes = new Map<string, string>();
  for (const [id, path] of Object.entries(table('heroes', data.heroes))) {
    if (texture(path, 'hero', id)) heroes.set(id, path);
  }

  const ramps = new Set<string>();
  for (const [id, stops] of Object.entries(table('ramps', data.ramps))) {
    if (!Array.isArray(stops) || stops.length !== 5 || !stops.every(v => typeof v === 'string' && /^#[\da-f]{6}$/i.test(v))) {
      issue('ramp', id, 'Expected five #rrggbb stops.');
    } else ramps.add(id);
  }
  if (!ramps.size) issue('ramp', 'ramps', 'No usable palette ramp.');
  const kinds = table('kinds', data.kinds);
  for (const [id, kind] of Object.entries(kinds)) if (!record(kind)) issue('kind', id, 'Expected a behaviour object.');
  const materials = table('materials', data.materials);
  if (!Object.keys(materials).length) issue('tag', 'materials', 'No registered materials.');
  for (const [id, mat] of Object.entries(materials)) {
    if (!record(mat)) {
      issue('schema', id, 'Expected a material definition.');
      continue;
    }
    if (!name(mat.kind) || !Object.hasOwn(kinds, mat.kind)) issue('kind', id, 'Expected a registered kind.');
    if (!name(mat.base) || !Object.hasOwn(bases, mat.base)) issue('base', id, 'Expected a registered base set.');
    if (!name(mat.decals) || !sheets.has(mat.decals)) issue('sheet', id, 'Expected a registered decal sheet.');
    if (!name(mat.ramp) || (mat.ramp !== 'biome' && !ramps.has(mat.ramp))) issue('ramp', id, 'Expected “biome” or a registered palette ramp.');
    if (mat.edition !== undefined) {
      const e = mat.edition;
      if (!record(e) || typeof e.period !== 'number' || !Number.isFinite(e.period) || e.period <= 0)
        issue('schema', id, 'An authored plate needs a positive repeat period.');
      if (record(e)) {
        texture(e.map, 'hero', id);
        texture(e.relief, 'hero', id);
      }
    }
    if (mat.blend !== undefined && (!name(mat.blend) || !Object.hasOwn(materials, mat.blend)))
      issue('tag', id, 'Expected a registered blend material.');
    density(mat.texel, id);
    for (const key of ['spec', 'wet']) {
      const v = mat[key];
      if (typeof v !== 'number' || !(v >= 0 && v <= 1)) issue('schema', id, `Expected ${key} in [0, 1].`);
    }
    if (!strings(mat.grime)) issue('schema', id, 'Expected an array of grime ids.');
    for (const key of ['breaks', 'burns']) if (typeof mat[key] !== 'boolean') issue('schema', id, `Expected a boolean for ${key}.`);
  }

  if (positive(budgets.total) && total > budgets.total) issue('budget', 'budgets.total', `Textures total ${total} bytes; limit is ${budgets.total}.`);
  const list = surfaces ?? data.surfaces;
  if (!Array.isArray(list)) {
    issue('schema', 'surfaces', 'Expected an array of surfaces.');
    return issues;
  }
  const rooms = new Map<string, { paint: Set<string>; bases: Map<string, Pick<Surface, 'file' | 'object'>> }>();
  for (const [i, s] of list.entries()) {
    if (!record(s) || !name(s.file) || !name(s.object)) {
      issue('schema', `surfaces[${i}]`, 'Expected a surface with file and object names.');
      continue;
    }
    const { file, object, material, room, decal, hero, ramp } = s;
    if (s.texel !== undefined) density(s.texel, object, file);
    if (ramp !== undefined && (!name(ramp) || !ramps.has(ramp))) issue('ramp', object, 'Expected a registered surface ramp.', file);
    const mat = name(material) && Object.hasOwn(materials, material) ? materials[material] : undefined;
    if (!record(mat)) {
      issue('tag', object, name(material) ? `Unregistered material “${material}”.` : 'Missing material tag.', file);
      continue;
    }
    if (s.period !== undefined) {
      const tiles = name(mat.base) ? bases[mat.base] : undefined;
      const first = Array.isArray(tiles) ? tiles[0] : undefined;
      if (typeof s.period !== 'number' || !Number.isFinite(s.period) || s.period <= 0)
        issue('texel', object, 'Expected a positive repeat period in metres.', file);
      else if (assets && name(first) && Object.hasOwn(assets, first))
        density(assets[first]!.width / s.period, object, file);
    }
    const split = name(decal) ? decal.indexOf('.') : -1;
    const cell = name(decal) && split > 0 && sheets.get(decal.slice(0, split))?.get(decal.slice(split + 1));
    if (decal !== undefined && !cell) issue('decal', object, 'Expected a registered sheet.mark.', file);
    const paint = name(hero) ? heroes.get(hero) : undefined;
    if (hero !== undefined && !paint) issue('hero', object, 'Expected registered hero paint.', file);
    if (room === undefined) continue;
    if (!name(room)) {
      issue('schema', object, 'Expected a room id.', file);
      continue;
    }
    let group = rooms.get(room);
    if (!group) rooms.set(room, group = { paint: new Set(), bases: new Map() });
    if (name(mat.base) && !group.bases.has(mat.base)) group.bases.set(mat.base, { file, object });
    if (cell) group.paint.add(`mark:${cell}`);
    if (paint) group.paint.add(`hero:${paint}`);
  }

  // A pass belongs to the room, not each mesh. Compare sets, ignoring repeated marks and mesh order.
  const byBase = new Map<string, Map<string, string>>();
  for (const [room, group] of rooms) {
    const pass = group.paint.size ? JSON.stringify([...group.paint].sort()) : '';
    for (const base of group.bases.keys()) {
      let passes = byBase.get(base);
      if (!passes) byBase.set(base, passes = new Map());
      passes.set(room, pass);
    }
  }
  for (const [base, passes] of byBase) {
    if (passes.size < 2) continue;
    const counts = new Map<string, number>();
    for (const pass of passes.values()) counts.set(pass, (counts.get(pass) ?? 0) + 1);
    for (const [room, pass] of passes) {
      if (pass && counts.get(pass) === 1) continue;
      const { object, file } = rooms.get(room)!.bases.get(base)!;
      issue('lazy', object, `Room “${room}” shares base “${base}”; add a unique decal pass or hero paint.`, file);
    }
  }
  return issues;
}
