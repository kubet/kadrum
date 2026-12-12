import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { checkPwa, gameNames, intoHead, listFiles, makePwa } from '../src/index.js';

const dirs: string[] = [];
afterAll(() => Promise.all(dirs.map((d) => rm(d, { recursive: true, force: true }))));

async function game(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'kadrum-pwa-'));
  dirs.push(dir);
  await mkdir(join(dir, 'screenshots'));
  await writeFile(join(dir, 'index.html'), '<!doctype html><html><head><title>T</title></head><body><script src="game.js"></script></body></html>');
  await writeFile(join(dir, 'game.js'), 'let x = 1;');
  await writeFile(join(dir, 'screenshots', '1.png'), 'not loaded by the game');
  const manifest = { kadrum: 1, id: 'test.pwa', name: 'T', version: '0.1.0', entry: 'index.html', screenshots: ['screenshots/1.png'] };
  await writeFile(join(dir, 'kadrum.json'), JSON.stringify(manifest));
  return dir;
}

const stale = async (dir: string) =>
  (await checkPwa(dir, await listFiles(dir), 'index.html')).some((d) => d.code === 'pwa.sw-stale');

describe('service worker precache', () => {
  it('caches the game but not its store screenshots', async () => {
    const dir = await game();
    await makePwa(dir);
    const sw = await readFile(join(dir, 'sw.js'), 'utf8');
    expect(sw).toContain('"game.js"');
    expect(sw).not.toContain('screenshots/1.png');
    expect(await stale(dir)).toBe(false);

    await writeFile(join(dir, 'screenshots', '1.png'), 'a new screenshot');
    expect(await stale(dir)).toBe(false);

    await writeFile(join(dir, 'game.js'), 'let x = 2;');
    expect(await stale(dir)).toBe(true);
  });
});

describe('head tags', () => {
  const tags = '<link rel="manifest" href="manifest.webmanifest">';
  it('never go before the doctype', () => {
    for (const html of ['<!doctype html>\n<html lang="en">\n<meta charset="utf-8">\n<title>T</title>', '<!DOCTYPE html><title>T</title>']) {
      const out = intoHead(html, tags);
      expect(out.trimStart().toLowerCase().startsWith('<!doctype html>')).toBe(true);
      expect(out).toContain(tags);
    }
  });
  it('go before </head>, else after <head> or <meta charset>', () => {
    expect(intoHead('<!doctype html><head><title>T</title></head>', tags)).toBe(`<!doctype html><head><title>T</title>${tags}\n</head>`);
    expect(intoHead('<!doctype html><head lang="x"><title>T</title>', tags)).toBe(`<!doctype html><head lang="x">\n${tags}<title>T</title>`);
    expect(intoHead('<!doctype html><html><header></header><meta charset="utf-8"><title>T</title>', tags)).toBe(
      `<!doctype html><html><header></header><meta charset="utf-8">\n${tags}<title>T</title>`,
    );
  });
});

describe('kadrum new names', () => {
  it('takes the id from --name, and the project folder over public/', () => {
    expect(gameNames('/w/sunskipper/public', { name: 'Sunskipper' })).toEqual({ id: 'sunskipper', name: 'Sunskipper' });
    expect(gameNames('/w/sunskipper/public')).toEqual({ id: 'sunskipper', name: 'Sunskipper' });
    expect(gameNames('/w/star-run')).toEqual({ id: 'star-run', name: 'Star Run' });
    expect(gameNames('/w/x/public', { id: 'studio.x', name: 'X!' })).toEqual({ id: 'studio.x', name: 'X!' });
  });
});
