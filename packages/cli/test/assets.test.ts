import { hash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { assets } from '../src/assets.js';
import { decodePng } from '../src/png.js';
import { encodePng } from '../src/pwa.js';

const credit = { credit: 'Kadrum', rights: 'Owned original' };
const example = fileURLToPath(new URL('../../../examples/assets/config.json', import.meta.url));

async function folder(cleanup: (fn: () => Promise<void>) => void) {
  const root = await mkdtemp(join(process.cwd(), '.assets-test-'));
  cleanup(() => rm(root, { recursive: true, force: true }));
  const config = join(root, 'config.json'), output = join(root, 'out');
  return {
    root, config, output,
    async png(source: string, width: number, height: number, rgba: number[]) {
      await writeFile(join(root, source), encodePng(width, height, Uint8Array.from(rgba)));
    },
    async build(images: object[], options = {}) {
      await writeFile(config, JSON.stringify({ groups: [{ id: 'entry', images }], ...options }));
      return assets(config, output);
    },
    async pixels(file: string) {
      return decodePng(await readFile(join(output, file)));
    },
  };
}

it('filters sRGB in linear light and preserves coverage without a dark or coloured fringe', async ({ onTestFinished }) => {
  const { png, build, pixels } = await folder(onTestFinished);
  await png('swatch.png', 4, 2, Array(2).fill([
    0, 0, 0, 255, 255, 255, 255, 255, 255, 0, 0, 255, 0, 255, 255, 0,
  ]).flat());
  const { images } = await build([{ ...credit, id: 'swatch', source: 'swatch.png', kind: 'color', maxSize: 2 }]);
  expect(images[0]).toMatchObject({ width: 2, height: 1, sourceWidth: 4, sourceHeight: 2, colorSpace: 'srgb' });
  expect([...(await pixels(images[0]!.file)).rgba]).toEqual([188, 188, 188, 255, 255, 0, 0, 128]);
});

it('keeps straight data channels, averages normals as vectors, wraps edge bleed only for repeating maps', async ({ onTestFinished }) => {
  const { png, build, pixels } = await folder(onTestFinished);
  const original = [255, 128, 128, 0, 128, 128, 255, 255];
  await png('map.png', 2, 1, original);
  await png('border.png', 3, 1, [0, 0, 0, 0, 0, 0, 0, 0, 16, 48, 96, 123]);
  const { images } = await build([
    { ...credit, id: 'vector', source: 'map.png', kind: 'normal', maxSize: 1 },
    { ...credit, id: 'mask', source: 'map.png', kind: 'mask' },
    { ...credit, id: 'clamp', source: 'border.png', kind: 'color' },
    { ...credit, id: 'tile', source: 'border.png', kind: 'color', repeat: true },
  ], { maxMip: 0 });
  const [clamp, mask, tile, vector] = images;
  expect(vector).toMatchObject({ colorSpace: 'linear', width: 1, height: 1 });
  expect([...(await pixels(vector!.file)).rgba]).toEqual([218, 128, 218, 128]);
  expect([...(await pixels(mask!.file)).rgba]).toEqual(original);
  expect(tile).toMatchObject({ repeat: true, x: 0, y: 0, width: 3, height: 1 });
  expect([...(await pixels(tile!.file)).rgba]).toEqual([16, 48, 96, 0, 16, 48, 96, 0, 16, 48, 96, 123]);
  expect([...(await pixels(clamp!.file)).rgba.subarray(0, 4)]).toEqual([0, 0, 0, 0]);
});

it('protects odd-sized neighbours through the last requested box mip, including diagonal taps', async ({ onTestFinished }) => {
  const { png, build, pixels } = await folder(onTestFinished);
  const colors = [[232, 10, 4, 255], [3, 200, 17, 255], [0, 14, 244, 255]];
  const entries = colors.map((_, i) => ({ ...credit, id: `i${i}`, source: `${i}.png`, kind: 'color', atlas: 'marks' }));
  for (const [i, color] of colors.entries()) await png(`${i}.png`, 5, 3, Array(15).fill(color).flat());
  const first = await build(entries, { maxMip: 2 });
  expect(first.textures).toHaveLength(1);
  const { width, height, rgba } = await pixels(first.files[1]!);
  expect([width % 4, height % 4]).toEqual([0, 0]);
  for (const [i, region] of first.images.entries()) {
    const { x, y } = region;
    expect([x % 4, y % 4]).toEqual([0, 0]);
    // Every 4x4 box overlapping the sprite, plus a full box around it, must sample only that sprite.
    for (let dy = -4; dy < 8; dy++) {
      for (let dx = -4; dx < 12; dx++) {
        const p = ((y + dy) * width + x + dx) * 4;
        expect([...rgba.subarray(p, p + 4)]).toEqual(colors[i]);
      }
    }
  }
  expect(await build(entries.reverse(), { maxMip: 2 })).toEqual(first);
});

it('charges stable content once in group order, credits aliases, includes manifest bytes and retires stale files', async ({ onTestFinished }) => {
  const { png, build, output, root } = await folder(onTestFinished);
  await png('a.png', 1, 1, [255, 0, 0, 255]);
  await png('b.png', 1, 1, [0, 0, 255, 255]);
  const a = { ...credit, id: 'a', source: 'a.png', kind: 'color' };
  const groups = [{ id: 'first', images: [a] }, { id: 'next', images: [
    { ...a, id: 'alias', credit: 'Kadrum / second use' }, { ...a, id: 'b', source: 'b.png' },
  ] }];
  const report = await build([], { groups });
  const [first, next] = report.textures;
  expect(report.groups).toEqual([
    { id: 'first', files: [first!.file], incrementalBytes: first!.bytes, duplicateBytes: 0 },
    { id: 'next', files: [first!.file, next!.file], incrementalBytes: next!.bytes, duplicateBytes: first!.bytes },
  ]);
  const source = await readFile(join(root, 'a.png'));
  expect(report.duplicateInputBytes).toBe(source.length);
  expect(report.inputBytes).toBe(source.length + (await stat(join(root, 'b.png'))).size);
  const manifest = await readFile(join(output, 'assets.json'));
  expect(JSON.parse(manifest.toString()).images[1]).toMatchObject({
    id: 'alias', credit: 'Kadrum / second use', rights: credit.rights, file: first!.file, sourceSha256: hash('sha256', source),
  });
  expect(report.manifestBytes).toBe(manifest.length);
  const sizes = await Promise.all(report.files.map(async file => (await stat(join(output, file))).size));
  expect(report.bytes).toBe(sizes.reduce((a, b) => a + b));
  expect(await build([], { groups })).toEqual(report);
  expect(await readFile(join(output, 'assets.json'))).toEqual(manifest);
  const smaller = await build([a]);
  expect((await readdir(output)).sort()).toEqual(smaller.files.sort());
  expect(await readFile(join(root, 'a.png'))).toEqual(source);
});

it('rejects unsafe inputs and transforms without changing an existing export', async ({ onTestFinished }) => {
  const { png, build, output } = await folder(onTestFinished);
  const a = { ...credit, id: 'a', source: 'a.png', kind: 'color' };
  await png('a.png', 2, 1, [5, 9, 24, 21, 17, 34, 52, 33]);
  await build([a]);
  const before = await readFile(join(output, 'assets.json'));
  await expect(build([a, a])).rejects.toThrow(/duplicate/);
  await expect(build([{ ...a, rights: ' ' }])).rejects.toThrow(/rights/);
  await expect(build([{ ...a, source: 'https://example.invalid/a.png' }])).rejects.toThrow(/local/);
  await expect(build([{ ...a, privateNotes: 'out of band' }])).rejects.toThrow(/Unknown asset setting/);
  await expect(build([{ ...a, source: '../a.png' }])).rejects.toThrow(/local/);
  await expect(build([{ ...a, atlas: 'tile', repeat: true }])).rejects.toThrow(/repeating/);
  await expect(build([{ ...a, kind: 'mask', maxSize: 1 }])).rejects.toThrow(/lossless/);
  await expect(build([{ ...a, kind: 'normal', quality: 40 }])).rejects.toThrow(/quality/);
  await expect(build([{ ...a, atlas: 'one' }, { ...a, atlas: 'one', id: 'b', kind: 'mask' }])).rejects.toThrow(/same kind/);
  await expect(build([a], { compare: ['ktx2'] })).rejects.toThrow(/webp/);
  await writeFile(join(output, 'manual.png'), 'keep');
  await expect(build([a])).rejects.toThrow(/empty output/);
  expect(await readFile(join(output, 'manual.png'), 'utf8')).toBe('keep');
  expect(await readFile(join(output, 'assets.json'))).toEqual(before);
});

const hasTools = spawnSync('cwebp', ['-version']).status === 0 && spawnSync('avifenc', ['--version']).status === 0;
it.runIf(hasTools)('compares real local codecs, choosing only eligible encodings and reproducing every payload', async ({ onTestFinished }) => {
  const { output, png, build } = await folder(onTestFinished);
  const report = await assets(example, output);
  const scene = report.images.find(i => i.id === 'crossing')!;
  const options = report.textures.find(t => t.file === scene.file)!.candidates;
  expect(options).toEqual(expect.arrayContaining([
    expect.objectContaining({ codec: 'webp', quality: 84 }), expect.objectContaining({ codec: 'avif', quality: 84 }),
  ]));
  for (const texture of report.textures) {
    expect(texture.bytes).toBe(Math.min(...texture.candidates.map(c => c.bytes)));
    expect(hash('sha256', await readFile(join(output, texture.file)))).toBe(texture.sha256);
    if (texture.file !== scene.file) expect(texture.candidates.every(c => c.quality === undefined)).toBe(true);
  }
  expect(await assets(example, output)).toEqual(report);
  await png('alpha.png', 2, 1, [255, 0, 0, 0, 255, 255, 255, 100]);
  const alpha = await build([{ ...credit, id: 'alpha', source: 'alpha.png', kind: 'color', quality: 12 }], { compare: ['webp', 'avif'] });
  expect(alpha.textures[0]!.candidates.map(c => [c.codec, c.quality])).toEqual([['png', undefined], ['webp', undefined]]);
});

const canDecode = spawnSync('dwebp', ['-version']).status === 0 && spawnSync('avifdec', ['--version']).status === 0;
it.runIf(hasTools && canDecode)('decodes a chosen AVIF and preserves exact RGBA data under zero alpha in WebP', async ({ onTestFinished }) => {
  const { root, config, output, png, build } = await folder(onTestFinished);
  const original = Array(512).fill([18, 30, 246, 0, 127, 34, 98, 251]).flat();
  await png('mask.png', 32, 32, original);
  const { images } = await build([{ ...credit, id: 'm', source: 'mask.png', kind: 'mask' }], { compare: ['webp'] });
  const decoded = join(root, 'decoded.png');
  expect(spawnSync('dwebp', [join(output, images[0]!.file), '-o', decoded]).status).toBe(0);
  expect([...decodePng(await readFile(decoded)).rgba]).toEqual(original);

  const art = JSON.parse(await readFile(example, 'utf8'));
  const scene = art.groups[0].images.find((i: { id: string }) => i.id === 'crossing');
  await writeFile(join(root, scene.source), await readFile(join(example, '..', scene.source)));
  await writeFile(config, JSON.stringify({ compare: ['avif'], groups: [{ id: 'entry', images: [scene] }] }));
  const result = await assets(config, output);
  expect(result.textures[0]!.codec).toBe('avif');
  expect(spawnSync('avifdec', [join(output, result.images[0]!.file), decoded]).status).toBe(0);
  const { width, height, rgba } = decodePng(await readFile(decoded));
  expect([width, height]).toEqual([384, 192]);
  expect(rgba[0]).toBeLessThan(rgba[2]!);
});
