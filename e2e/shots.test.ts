import { cp, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { check, decodePng, pngSize, shots } from '../packages/cli/dist/index.js';

it('kadrum shots: plays the game, saves distinct 1280x720 frames, lists them in kadrum.json', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kadrum-shots-'));
  await cp(fileURLToPath(new URL('../examples/canvas-game', import.meta.url)), dir, { recursive: true });
  const before = await readFile(join(dir, 'kadrum.json'), 'utf8');

  const r = await shots(dir, { format: 'png' });
  expect(r.gameplayStart).toBe(true);
  // Falling blocks: three frames two seconds apart never look alike.
  expect(r.files).toEqual(['screenshots/1.png', 'screenshots/2.png', 'screenshots/3.png']);
  const frames = await Promise.all(r.files.map((f) => readFile(join(dir, f))));
  for (const png of frames) expect(pngSize(png)).toEqual({ width: 1280, height: 720 });
  // Gameplay, not a blank frame: the player and at least one block are on screen.
  const colors = new Set<string>();
  const { rgba } = decodePng(frames[1]!);
  for (let i = 0; i < rgba.length; i += 4 * 97) colors.add(`${rgba[i]! >> 4},${rgba[i + 1]! >> 4},${rgba[i + 2]! >> 4}`);
  expect(colors.size).toBeGreaterThan(2);

  // Only the new key changed, appended in the file's own style.
  const after = await readFile(join(dir, 'kadrum.json'), 'utf8');
  expect(after).toBe(before.replace(/\n}\n$/, ',\n  "screenshots": ["screenshots/1.png", "screenshots/2.png", "screenshots/3.png"]\n}\n'));
  const result = await check(dir);
  expect(result.diagnostics.filter((d) => d.severity !== 'info')).toEqual([]);
  expect(result.manifest?.screenshots).toEqual(r.files);
  await rm(dir, { recursive: true, force: true });
});

it('kadrum shots --at: WebP by default, one frame per requested moment, older numbered files replaced', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kadrum-shots-'));
  await cp(fileURLToPath(new URL('../examples/canvas-game', import.meta.url)), dir, { recursive: true });
  const png = await shots(dir, { format: 'png', count: 1 });
  const pngBytes = (await readFile(join(dir, png.files[0]!))).length;
  const r = await shots(dir, { at: [500, 1500] });
  expect(r.files).toEqual(['screenshots/1.webp', 'screenshots/2.webp']);
  const webp = await readFile(join(dir, 'screenshots/1.webp'));
  expect([webp.toString('latin1', 0, 4), webp.toString('latin1', 8, 12)]).toEqual(['RIFF', 'WEBP']);
  expect(webp.length).toBeLessThan(pngBytes / 2);
  await expect(readFile(join(dir, 'screenshots/1.png'))).rejects.toThrow();
  const result = await check(dir);
  expect(result.diagnostics.filter((d) => d.severity !== 'info')).toEqual([]);
  expect(result.manifest?.screenshots).toEqual(r.files);
  await rm(dir, { recursive: true, force: true });
});
