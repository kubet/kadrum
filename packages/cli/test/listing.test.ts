import { changedFraction, check, decodePng, encodePng, imageType, pngSize, setJsonField, validateManifest } from '@kadrum/cli';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';

const base = { kadrum: 1, id: 'studio.game', name: 'Game', version: '1', entry: 'index.html' };
const issues = (extra: Record<string, unknown>) => validateManifest({ ...base, ...extra }).errors.map((e) => `${e.code} ${e.path}`);

describe('manifest listing fields', () => {
  it('accepts a description, 1-3 categories and up to 6 screenshots', () => {
    const r = validateManifest({
      ...base,
      description: 'Dodge falling blocks.',
      categories: ['arcade', 'casual', 'rpg'],
      screenshots: ['screenshots/1.png', 'shots/b.JPG', 'c.jpeg', 'd.webp', 'e.png', 'f.png'],
    });
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(r.manifest?.categories).toEqual(['arcade', 'casual', 'rpg']);
  });

  it('limits the description to one line of 160 characters', () => {
    expect(issues({ description: 'x'.repeat(160) })).toEqual([]);
    expect(issues({ description: 'x'.repeat(161) })).toEqual(['manifest.field.value description']);
    expect(issues({ description: 'One.\nTwo.' })).toEqual(['manifest.field.value description']);
    expect(issues({ description: '' })).toEqual(['manifest.field.type description']);
    expect(issues({ description: 3 })).toEqual(['manifest.field.type description']);
  });

  it('takes categories only from the fixed list, 1 to 3, no repeats', () => {
    expect(issues({ categories: ['arcade', 'idle'] })).toEqual(['manifest.field.value categories[1]']);
    expect(issues({ categories: ['Arcade'] })).toEqual(['manifest.field.value categories[0]']);
    expect(issues({ categories: ['arcade', 'action', 'puzzle', 'casual'] })).toEqual(['manifest.field.value categories']);
    expect(issues({ categories: [] })).toEqual(['manifest.field.value categories']);
    expect(issues({ categories: ['puzzle', 'puzzle'] })).toEqual(['manifest.field.value categories[1]']);
    expect(issues({ categories: 'arcade' })).toEqual(['manifest.field.type categories']);
  });

  it('takes screenshots as image paths inside the export, at most 6', () => {
    // Outside the export, absolute, a URL, not an image, a repeat, empty; and 7 entries in all.
    expect(issues({ screenshots: ['../a.png', '/a.png', 'https://x.dev/a.png', 'a.gif', 'a.png', 'a.png', ''] })).toEqual([
      'manifest.field.value screenshots',
      'manifest.field.value screenshots[0]',
      'manifest.field.value screenshots[1]',
      'manifest.field.value screenshots[2]',
      'manifest.field.value screenshots[3]',
      'manifest.field.value screenshots[5]',
      'manifest.field.type screenshots[6]',
    ]);
    expect(issues({ screenshots: [] })).toEqual([]);
    expect(issues({ screenshots: 'a.png' })).toEqual(['manifest.field.type screenshots']);
  });
});

const dirs: string[] = [];
afterEach(async () => {
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true });
});

async function game(files: Record<string, string | Buffer>, screenshots: string[]) {
  const dir = await mkdtemp(join(tmpdir(), 'kadrum-shots-'));
  dirs.push(dir);
  await writeFile(join(dir, 'index.html'), '<!doctype html><title>x</title>');
  await writeFile(join(dir, 'kadrum.json'), JSON.stringify({ ...base, screenshots }));
  for (const [path, body] of Object.entries(files)) {
    await mkdir(join(dir, path, '..'), { recursive: true });
    await writeFile(join(dir, path), body);
  }
  return dir;
}

const png = (w: number, h: number) => encodePng(w, h, new Uint8Array(w * h * 4).fill(200));

describe('screenshot checks', () => {
  it('passes 16:9 PNGs, JPEGs and WebPs that exist', async () => {
    const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 ')]);
    const dir = await game({ 's/1.png': png(32, 18), 's/2.jpg': Buffer.from([0xff, 0xd8, 0xff, 0xe0]), 's/3.webp': webp }, ['s/1.png', 's/2.jpg', 's/3.webp']);
    const r = await check(dir);
    expect(r.diagnostics.filter((d) => d.code.startsWith('screenshot.'))).toEqual([]);
  });

  it('reports missing files, case mismatches, wrong formats and other aspect ratios', async () => {
    const dir = await game(
      { 'shots/a.png': png(32, 18), 'shots/b.png': Buffer.from('<svg/>'), 'shots/c.png': png(40, 30) },
      ['shots/missing.png', 'Shots/a.png', 'shots/b.png', 'shots/c.png'],
    );
    const r = await check(dir);
    const found = r.diagnostics.filter((d) => d.code.startsWith('screenshot.')).map((d) => [d.code, d.severity, d.evidence ?? d.file]);
    expect(found).toEqual([
      ['screenshot.missing', 'error', 'shots/missing.png'],
      ['screenshot.missing', 'error', 'Shots/a.png'],
      ['screenshot.format', 'error', 'shots/b.png'],
      ['screenshot.aspect', 'warning', 'shots/c.png'],
    ]);
    expect(r.diagnostics.find((d) => d.evidence === 'Shots/a.png')?.message).toMatch(/differs only in case/);
    expect(r.ok).toBe(false);
  });
});

/** PNG with filter type y % 5 on row y, so decoding exercises None, Sub, Up, Average and Paeth. */
function filteredPng(width: number, height: number, channels: 3 | 4, pixel: (x: number, y: number, c: number) => number) {
  const stride = width * channels;
  const rows: number[][] = [];
  for (let y = 0; y < height; y++) rows.push(Array.from({ length: stride }, (_, i) => pixel(Math.floor(i / channels), y, i % channels)));
  const paeth = (a: number, b: number, c: number) => {
    const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };
  const raw: number[] = [];
  rows.forEach((row, y) => {
    const f = y % 5;
    raw.push(f);
    row.forEach((v, x) => {
      const a = x >= channels ? row[x - channels]! : 0;
      const b = y ? rows[y - 1]![x]! : 0;
      const c = y && x >= channels ? rows[y - 1]![x - channels]! : 0;
      const pred = [0, a, b, (a + b) >> 1, paeth(a, b, c)][f]!;
      raw.push((v - pred) & 255);
    });
  });
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), out.length - 4);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, channels === 4 ? 6 : 2, 0, 0, 0], 8);
  const file = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.from(raw))), chunk('IEND', Buffer.alloc(0))]);
  return { file, rows };
}

describe('png', () => {
  it('reads format and size from the header', () => {
    expect(imageType(png(4, 3))).toBe('png');
    expect(pngSize(png(1280, 720))).toEqual({ width: 1280, height: 720 });
    expect(pngSize(Buffer.from('GIF89a'))).toBeNull();
    expect(imageType(Buffer.from('GIF89a........'))).toBeNull();
  });

  it('decodes every row filter, RGB and RGBA', () => {
    for (const channels of [3, 4] as const) {
      const { file, rows } = filteredPng(9, 10, channels, (x, y, c) => (x * 37 + y * 101 + c * 53) % 256);
      const { width, height, rgba } = decodePng(file);
      expect([width, height]).toEqual([9, 10]);
      for (let y = 0; y < 10; y++) {
        for (let x = 0; x < 9; x++) {
          const at = (y * 9 + x) * 4;
          expect([...rgba.subarray(at, at + 3)]).toEqual(rows[y]!.slice(x * channels, x * channels + 3));
          expect(rgba[at + 3]).toBe(channels === 4 ? rows[y]![x * channels + 3] : 255);
        }
      }
    }
  });

  it('tells a changed scene from a changed score', () => {
    const frame = (paint: (x: number, y: number) => boolean) => {
      const rgba = new Uint8Array(160 * 90 * 4);
      for (let y = 0; y < 90; y++) for (let x = 0; x < 160; x++) rgba.set(paint(x, y) ? [255, 80, 60, 255] : [17, 17, 17, 255], (y * 160 + x) * 4);
      return decodePng(encodePng(160, 90, rgba));
    };
    const a = frame(() => false);
    expect(changedFraction(a, a)).toBe(0);
    // One 8x8 cell: a digit of a score counter.
    expect(changedFraction(a, frame((x, y) => x < 8 && y < 8))).toBeLessThan(0.005);
    // Blocks that moved across the screen.
    expect(changedFraction(a, frame((x, y) => (x % 40 < 16 && y % 30 < 16)))).toBeGreaterThan(0.1);
    // Same brightness, different colour still counts.
    const red = decodePng(encodePng(8, 8, new Uint8Array(256).map((_, i) => [255, 0, 0, 255][i % 4]!)));
    const blue = decodePng(encodePng(8, 8, new Uint8Array(256).map((_, i) => [0, 0, 255, 255][i % 4]!)));
    expect(changedFraction(red, blue)).toBe(1);
  });
});

describe('setJsonField', () => {
  const shots = ['screenshots/1.png', 'screenshots/2.png'];

  it('appends the key in the file style, leaving every other byte alone', () => {
    const text = '{\n  "kadrum": 1,\n  "presentation": { "orientation": "any" },\n  "input": ["keyboard", "touch"]\n}\n';
    expect(setJsonField(text, 'screenshots', shots)).toBe(
      '{\n  "kadrum": 1,\n  "presentation": { "orientation": "any" },\n  "input": ["keyboard", "touch"],\n  "screenshots": ["screenshots/1.png", "screenshots/2.png"]\n}\n',
    );
    expect(setJsonField('{"kadrum":1,"id":"a"}', 'screenshots', shots)).toBe('{"kadrum":1,"id":"a","screenshots":["screenshots/1.png","screenshots/2.png"]}');
    expect(setJsonField('{\n\t"id": "a"\n}', 'screenshots', ['a.png'])).toBe('{\n\t"id": "a",\n\t"screenshots": ["a.png"]\n}');
  });

  it('preserves CRLF and updates the effective value of duplicate or escaped keys', () => {
    const text = '{\r\n  "id": "x"\r\n}\r\n';
    expect(setJsonField(text, 'screenshots', [])).toBe('{\r\n  "id": "x",\r\n  "screenshots": []\r\n}\r\n');
    const duplicate = '{"screenshots":[],"screensh\\u006fts" : ["old.png"]}';
    expect(JSON.parse(setJsonField(duplicate, 'screenshots', shots)).screenshots).toEqual(shots);
  });

  it('replaces an existing value in place and ignores nested keys and look-alike strings', () => {
    const text = `{
  "id": "a",
  "x-store": { "screenshots": ["keep.png"], "note": "a } and a \\" quote, \\"screenshots\\": [" },
  "screenshots": [
    "old/1.png",
    "old/2.png"
  ],
  "name": "A"
}`;
    const out = setJsonField(text, 'screenshots', shots);
    expect(out).toBe(text.replace(/\[\n {4}"old\/1\.png",\n {4}"old\/2\.png"\n {2}\]/, '["screenshots/1.png", "screenshots/2.png"]'));
    expect(JSON.parse(out)).toEqual({ ...JSON.parse(text), screenshots: shots });
    expect(Object.keys(JSON.parse(out))).toEqual(['id', 'x-store', 'screenshots', 'name']);
  });
});
