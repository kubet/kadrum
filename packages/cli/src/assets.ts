import { hash } from 'node:crypto';
import { lstat, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { crc32 } from 'node:zlib';
import { encode, type Candidate, type Codec } from './asset-codecs.js';
import { bleed, fit, pack, type Kind, type Tile } from './asset-pixels.js';
import { decodePng, pngSize } from './png.js';

interface Original {
  id: string;
  source: string;
  credit: string;
  rights: string;
  kind: Kind;
  maxSize?: number;
  quality?: number;
  repeat?: boolean;
  atlas?: string;
}

interface Config {
  groups: { id: string; images: Original[] }[];
  compare?: Codec[];
  maxMip?: number;
}

interface Region extends Original {
  group: string;
  sourceSha256: string;
  sourceBytes: number;
  sourceWidth: number;
  sourceHeight: number;
  colorSpace: 'srgb' | 'linear';
  file: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Texture extends Candidate {
  file: string;
  sha256: string;
  width: number;
  height: number;
}

export interface AssetsResult {
  files: string[];
  inputBytes: number;
  duplicateInputBytes: number;
  manifestBytes: number;
  bytes: number;
  groups: { id: string; files: string[]; incrementalBytes: number; duplicateBytes: number }[];
  textures: (Texture & { candidates: Candidate[] })[];
  images: Region[];
}

function check(config: Config) {
  const valid = (id: string) => typeof id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(id);
  const integer = (v: number, min: number, max: number) => Number.isInteger(v) && v >= min && v <= max;
  function fields(value: object, allowed: string[]) {
    for (const key of Object.keys(value)) {
      if (!allowed.includes(key)) throw new Error(`Unknown asset setting: ${key}`);
    }
  }
  if (!Array.isArray(config?.groups) || !config.groups.length) throw new Error('Expected non-empty groups in the asset config.');
  fields(config, ['groups', 'maxMip', 'compare']);
  if (config.maxMip !== undefined && !integer(config.maxMip, 0, 6)) throw new Error('Expected maxMip from 0 to 6.');
  if (config.compare !== undefined && (!Array.isArray(config.compare) || config.compare.some(c => c !== 'webp' && c !== 'avif'))) {
    throw new Error('Compare local webp and/or avif encoders only. PNG is always considered.');
  }
  const groups = new Set<string>(), ids = new Set<string>();
  for (const group of config.groups) {
    if (!valid(group?.id) || groups.has(group.id) || !Array.isArray(group.images) || !group.images.length) {
      throw new Error('Each group needs a unique id and non-empty images.');
    }
    fields(group, ['id', 'images']);
    groups.add(group.id);
    for (const image of group.images) {
      if (!valid(image?.id) || ids.has(image.id)) throw new Error(`Invalid or duplicate image id: ${image?.id}`);
      ids.add(image.id);
      fields(image, ['id', 'source', 'credit', 'rights', 'kind', 'atlas', 'maxSize', 'quality', 'repeat']);
      const { id, source, kind, atlas, maxSize, quality, repeat } = image;
      if (typeof source !== 'string' || /[:\\]/.test(source) || source.split('/').some(s => !s || s === '.' || s === '..')) {
        throw new Error(`${id}: source must be a local path below the config folder.`);
      }
      if ([image.credit, image.rights].some(s => typeof s !== 'string' || !s.trim())) throw new Error(`${id}: supply credit and rights.`);
      if (!['color', 'normal', 'mask'].includes(kind)) throw new Error(`${id}: expected kind color, normal or mask.`);
      if (maxSize !== undefined && !integer(maxSize, 1, 8192)) throw new Error(`${id}: expected maxSize from 1 to 8192.`);
      if (repeat !== undefined && typeof repeat !== 'boolean') throw new Error(`${id}: expected boolean repeat.`);
      if (atlas !== undefined && (!valid(atlas) || repeat)) throw new Error(`${id}: use a valid atlas id; repeating maps must stand alone.`);
      if (quality !== undefined && (!integer(quality, 1, 99) || kind !== 'color' || repeat || atlas)) {
        throw new Error(`${id}: quality 1–99 is only for standalone non-repeating color images.`);
      }
    }
    group.images.sort((a, b) => a.id < b.id ? -1 : 1);
  }
}

function decode(bytes: Buffer, source: string) {
  const size = pngSize(bytes);
  if (!size || !size.width || !size.height || size.width * size.height > 64 * 1024 * 1024) {
    throw new Error(`${source}: expected an 8-bit RGB(A) PNG up to 64 megapixels.`);
  }
  // The straight-RGBA decoder does not apply profiles, animation or colour-key transparency.
  for (let at = 8; at + 12 <= bytes.length; at += 12 + bytes.readUInt32BE(at)) {
    const chunk = bytes.toString('latin1', at + 4, at + 8);
    const end = at + 8 + bytes.readUInt32BE(at);
    if (end + 4 > bytes.length || crc32(bytes.subarray(at + 4, end)) !== bytes.readUInt32BE(end)) {
      throw new Error(`${source}: corrupt PNG chunk ${chunk}.`);
    }
    if (chunk === 'iCCP' || chunk === 'acTL' || chunk === 'tRNS') {
      throw new Error(`${source}: convert ${chunk} to a static RGB(A) PNG without an embedded profile.`);
    }
    if (chunk === 'IEND') return { ...size, pixels: decodePng(bytes) };
  }
  throw new Error(`${source}: incomplete PNG.`);
}

const manifest = 'assets.json';
const format = 'kadrum-assets-1';

/** Only replace files from a previous run in a dedicated output directory. */
async function previous(output: string) {
  await mkdir(output, { recursive: true });
  const entries = await readdir(output, { withFileTypes: true });
  if (!entries.length) return new Set<string>();
  const conflict = new Error('Use an empty output folder or an unmodified assets export.');
  if (!(await lstat(output)).isDirectory() || entries.some(e => !e.isFile()) || !entries.some(e => e.name === manifest)) throw conflict;
  const old = JSON.parse(await readFile(join(output, manifest), 'utf8'));
  if (old.format !== format || !Array.isArray(old.textures)) throw conflict;
  const known = new Set(old.textures.map((t: Texture) => t.file));
  const files = entries.map(e => e.name).filter(name => name !== manifest);
  for (const file of files) {
    if (!known.has(file) || !/^[a-f0-9]{64}\.(png|webp|avif)$/.test(file)) throw conflict;
    if (hash('sha256', await readFile(join(output, file))) !== file.slice(0, 64)) throw conflict;
  }
  return new Set(files);
}

/** Grouping by atlas never moves a texture into an earlier download group. */
function batches(images: Original[]) {
  const batches = new Map<string, Original[]>();
  for (const image of images) {
    const key = image.atlas ? `atlas:${image.atlas}` : image.id;
    const batch = batches.get(key);
    if (batch) {
      if (batch[0]!.kind !== image.kind) throw new Error(`${image.atlas}: atlas members must have the same kind.`);
      batch.push(image);
    } else batches.set(key, [image]);
  }
  return batches.values();
}

/** Package local originals into static, content-addressed textures plus a credits and UV manifest. */
export async function assets(config: string, output: string): Promise<AssetsResult> {
  const settings: Config = JSON.parse(await readFile(config, 'utf8'));
  check(settings);
  const root = await realpath(dirname(config));
  const old = await previous(output);
  const dest = await realpath(output);
  if (root === dest || root.startsWith(dest + sep)) throw new Error('Keep originals outside the output folder.');
  const scratch = await mkdtemp(join(dirname(resolve(output)), '.assets-'));
  const { maxMip = 2, compare = [] } = settings;
  const padding = 2 ** maxMip;
  const result: AssetsResult = {
    files: [manifest], bytes: 0, inputBytes: 0, duplicateInputBytes: 0, manifestBytes: 0, groups: [], textures: [], images: [],
  };
  const sources = new Set<string>();
  const textures = new Map<string, Texture>();
  const standalone = new Map<string, Region>();
  try {
    for (const group of settings.groups) {
      const files = new Set<string>();
      let incrementalBytes = 0, duplicateBytes = 0;
      for (const batch of batches(group.images)) {
        const { atlas, kind, quality } = batch[0]!;
        const tiles = new Map<string, { tile: Tile; sourceWidth: number; sourceHeight: number }>();
        const entries: { region: Region; tile: Tile }[] = [];
        for (const item of batch) {
          const path = await realpath(join(root, item.source));
          if (!path.startsWith(root + sep) || path.startsWith(dest + sep)) throw new Error(`${item.id}: source must stay inside the originals folder.`);
          const bytes = await readFile(path), sourceSha256 = hash('sha256', bytes);
          if (sources.has(sourceSha256)) result.duplicateInputBytes += bytes.length;
          else result.inputBytes += bytes.length;
          sources.add(sourceSha256);
          const key = [sourceSha256, kind, item.maxSize, item.repeat ?? false, quality].join(':');
          const reuse = !atlas && standalone.get(key);
          if (reuse) {
            result.images.push({ ...reuse, ...item, group: group.id });
            duplicateBytes += textures.get(reuse.file)!.bytes;
            files.add(reuse.file);
            continue;
          }
          let prepared = tiles.get(key);
          if (!prepared) {
            const original = decode(bytes, item.source);
            const pixels = fit(original.pixels, kind, item.maxSize ?? 8192);
            if (kind === 'color') bleed(pixels, item.repeat ?? false, padding);
            const tile = { ...pixels, id: item.id, x: 0, y: 0 };
            prepared = { tile, sourceWidth: original.width, sourceHeight: original.height };
            tiles.set(key, prepared);
          }
          const { tile, sourceWidth, sourceHeight } = prepared;
          const region: Region = {
            ...item, group: group.id, sourceSha256, sourceBytes: bytes.length,
            sourceWidth, sourceHeight, colorSpace: kind === 'color' ? 'srgb' : 'linear',
            file: '', x: 0, y: 0, width: tile.width, height: tile.height,
          };
          entries.push({ region, tile });
          if (!atlas) standalone.set(key, region);
        }
        if (!entries.length) continue;
        const pixels = atlas ? pack(Array.from(tiles.values(), t => t.tile), padding) : entries[0]!.tile;
        const { body, selected, candidates } = await encode(pixels, compare, scratch, quality);
        const sha256 = hash('sha256', body), file = `${sha256}.${selected.codec}`;
        if (textures.has(file)) duplicateBytes += body.length;
        else {
          await writeFile(join(scratch, file), body);
          const texture = { file, sha256, width: pixels.width, height: pixels.height, ...selected };
          textures.set(file, texture);
          result.textures.push({ ...texture, candidates });
          result.files.push(file);
          incrementalBytes += body.length;
        }
        files.add(file);
        for (const { region, tile } of entries) {
          region.x = tile.x;
          region.y = tile.y;
          region.file = file;
          result.images.push(region);
        }
      }
      result.groups.push({ id: group.id, files: [...files], incrementalBytes, duplicateBytes });
      result.bytes += incrementalBytes;
    }
    const data = JSON.stringify({ format, maxMip, padding, textures: [...textures.values()], images: result.images }) + '\n';
    result.manifestBytes = Buffer.byteLength(data);
    result.bytes += result.manifestBytes;
    await writeFile(join(scratch, manifest), data);
    for (const file of textures.keys()) {
      if (!old.has(file)) await rename(join(scratch, file), join(output, file));
    }
    await rename(join(scratch, manifest), join(output, manifest));
    for (const file of old) if (!textures.has(file)) await rm(join(output, file));
    return result;
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}
