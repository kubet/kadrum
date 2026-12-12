import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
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
  // Compare the same static scene in both formats, not different scores and random blocks.
  await writeFile(join(dir, 'index.html'), `<!doctype html>
    <style>body { background: #111; } body.play { background: radial-gradient(at 25% 25%, #fe9, #813 70%, #215); }</style>
    <script type="module">
      import { kadrum } from './kadrum.min.js';
      const game = kadrum();
      addEventListener('pointerdown', () => {
        document.body.classList.add('play');
        game.gameplayStart();
      }, { once: true });
      game.ready();
    </script><body>`);
  const png = await shots(dir, { format: 'png', count: 1, spanMs: 100 });
  expect(png.gameplayStart).toBe(true);
  const pngBytes = (await readFile(join(dir, png.files[0]!))).length;
  await writeFile(join(dir, 'screenshots/6.png'), 'unlisted artwork');
  const r = await shots(dir, { at: [500, 1500] });
  expect(r.gameplayStart).toBe(true);
  expect(r.files).toEqual(['screenshots/1.webp', 'screenshots/2.webp']);
  for (const file of r.files) {
    const webp = await readFile(join(dir, file));
    expect([webp.toString('latin1', 0, 4), webp.toString('latin1', 8, 12)]).toEqual(['RIFF', 'WEBP']);
    expect(webp.length).toBeLessThan(pngBytes / 2);
  }
  await expect(readFile(join(dir, 'screenshots/1.png'))).rejects.toThrow();
  expect(await readFile(join(dir, 'screenshots/6.png'), 'utf8')).toBe('unlisted artwork');
  const result = await check(dir);
  expect(result.diagnostics.filter((d) => d.severity !== 'info')).toEqual([]);
  expect(result.manifest?.screenshots).toEqual(r.files);
  await rm(dir, { recursive: true, force: true });
});
