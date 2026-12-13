import { mkdir, mkdtemp, rm, truncate, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { check } from '../src/check.js';
import { validateManifest } from '../src/manifest.js';
import { makePwa } from '../src/pwa.js';

const dirs: string[] = [];
afterEach(async () => { for (const dir of dirs.splice(0)) await rm(dir, {recursive:true, force:true}); });
const base = { kadrum: 1, id: 'rail', name: 'Rail', version: '1', entry: 'app/index.html' };
const limits = {initialBytes:3_000_000, totalBytes:12_000_000};

async function game() {
  const dir = await mkdtemp(join(tmpdir(), 'kadrum-rail-'));
  dirs.push(dir);
  await mkdir(join(dir, 'app/tracks'), {recursive:true});
  await writeFile(join(dir, base.entry), '<!doctype html><meta charset="utf-8"><script type="module" src="game.js"></script>');
  await writeFile(join(dir, 'app/game.js'), `addEventListener('click', () => import('./tracks/west.js'));`);
  await writeFile(join(dir, 'app/pad.bin'), '');
  await writeFile(join(dir, 'app/tracks/west.js'), `export const name = 'West';`);
  await writeFile(join(dir, 'app/cover.jpg'), Buffer.from([255,216,255]));
  const configure = (deferred: Record<string, string[]>) => writeFile(join(dir, 'kadrum.json'), JSON.stringify({
    ...base, screenshots:['app/cover.jpg'], offline:{ ...limits, entry:['app/game.js'], deferred },
  }));
  await configure({ routes:['app/tracks/'] });
  return {dir, configure};
}

it('includes the worker in the strict entry limit and the listing in the inclusive total', async () => {
  const {dir} = await game();
  const pad = join(dir, 'app/pad.bin');
  await truncate(pad, 2_000_000); // keep the encoded byte count the same width
  const first = await makePwa(dir);
  const bytes = 2_000_000 + limits.initialBytes - first.size.initial;
  await truncate(pad, bytes);
  const edge = await makePwa(dir);
  expect(edge.size.initial).toBe(3_000_000);
  expect(edge.errors.map(e => e.code)).toEqual(['size.initial']);
  expect((await check(dir)).diagnostics.map(d => d.code)).toContain('size.initial');
  await truncate(pad, bytes - 1);
  await truncate(join(dir, 'app/cover.jpg'), 3 + limits.totalBytes - edge.size.total + 1);
  const pass = await makePwa(dir);
  expect(pass.size).toMatchObject({ initial:2_999_999, total:12_000_000 });
  expect(pass.errors).toEqual([]);
  expect((await makePwa(dir)).written).toEqual([]);
  const result = await check(dir, ['kadrum','pwa']);
  expect(result.diagnostics.filter(d => d.severity === 'error')).toEqual([]);
  expect(result.size.install).toEqual(pass.size);
  await truncate(join(dir, 'app/cover.jpg'), pass.size.listing + 1);
  expect((await check(dir)).diagnostics.map(d => d.code)).toContain('size.total');
});

it('limits selections to disjoint files in scope, checks eager imports and versions the nested plan', async () => {
  const {dir, configure} = await game();
  await makePwa(dir);
  await configure({ routes:['app/game.js'] });
  await expect(makePwa(dir)).rejects.toThrow('belongs to both');
  await configure({ routes:['app/unknown/'] });
  await expect(makePwa(dir)).rejects.toThrow('No installable files');
  await configure({ routes:['app/index.html'] });
  await expect(makePwa(dir)).rejects.toThrow('entry HTML');
  await configure({west:['app/tracks/west.js']});
  expect((await check(dir)).diagnostics.map(d => d.code)).toContain('pwa.sw-stale');
  await writeFile(join(dir, 'app/game.js'), `import './tracks/west.js';`);
  await makePwa(dir);
  expect((await check(dir)).diagnostics).toContainEqual(expect.objectContaining({code:'pwa.entry', file:'app/tracks/west.js'}));
});

it.each([{entry:['../out']}, {deferred:{entry:['a']}}, {initialBytes:1.5}, {totalBytes:0}, {deferred:{a:[]}}, {defer:['file']}])('rejects invalid or misspelled group rules: %j', offline => {
  expect(validateManifest({...base, offline}).manifest).toBeNull();
});
