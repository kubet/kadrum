import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { checkPwa, listFiles, makePwa } from '../src/index.js';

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
