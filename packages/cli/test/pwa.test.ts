import { link, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { check, checkPwa, decodePng, digest, encodePng, gameNames, intoHead, listFiles, makePwa } from '../src/index.js';
import { palette, placeholderSvg } from '../src/pwa.js';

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

  it('uses the actual entry and only files in its worker scope for a nested build', async () => {
    const dir = await game();
    const entry = 'play/start.html';
    const root = join(dir, 'play');
    await mkdir(root);
    await writeFile(join(dir, entry), '<title>Start</title>');
    await writeFile(join(root, 'tiles#1.png'), 'tiles');
    await writeFile(join(root, 'cover.png'), 'cover');
    await writeFile(join(dir, 'kadrum.json'), JSON.stringify({
      kadrum: 1, id: 'test.pwa', name: 'T', version: '1', entry, screenshots: ['play/cover.png'],
    }));
    await makePwa(dir);
    expect(JSON.parse(await readFile(join(root, 'manifest.webmanifest'), 'utf8')).start_url).toBe('./start.html');
    const worker = await readFile(join(root, 'sw.js'), 'utf8');
    expect(worker).toContain('"start.html"');
    expect(worker).not.toContain('cover.png');
    expect(worker).not.toContain('game.js');
    await writeFile(join(root, 'tiles#1.png'), 'TILES');
    expect((await checkPwa(dir, await listFiles(dir), entry)).map((d) => d.code)).toContain('pwa.sw-stale');
    expect((await makePwa(dir)).written).toEqual(['play/sw.js']);
    await writeFile(join(dir, 'game.js'), 'let x = 2;');
    await writeFile(join(root, 'cover.png'), encodePng(16, 9, new Uint8Array(16 * 9 * 4)));
    const r = await check(dir, ['pwa']);
    expect(r.diagnostics.filter((d) => d.severity !== 'info')).toEqual([]);
    expect(await checkPwa(dir, (await listFiles(dir)).reverse(), entry)).toEqual([]);
    expect(r.digest).toBe(await digest(dir));
    await writeFile(join(dir, entry), '<title>Updated</title>');
    const diagnostics = await checkPwa(dir, await listFiles(dir), `./${entry}`);
    expect(diagnostics.map((d) => d.code)).toContain('pwa.sw-stale');
    expect((await check(dir, ['pwa'])).diagnostics.map((d) => d.code)).toContain('pwa.sw-stale');
  });

  it('reports malformed game JSON even with a generated worker', async () => {
    const dir = await game();
    await makePwa(dir);
    await writeFile(join(dir, 'kadrum.json'), '{');
    const r = await check(dir, ['kadrum', 'pwa']);
    expect(r.diagnostics.map((d) => d.code)).toEqual(expect.arrayContaining(['manifest.parse', 'pwa.sw-stale']));
    expect(await stale(dir)).toBe(true);
  });
});

describe('install icons', () => {
  it('keeps hand-drawn sizes by default and replaces all four from the SVG on request', async () => {
    const dir = await game();
    const { bg, rgb } = palette('test.pwa');
    await writeFile(join(dir, 'icon.svg'), placeholderSvg(bg));
    const sizes = [
      ['icon-192.png', 192, false], ['icon-512.png', 512, false],
      ['icon-maskable-512.png', 512, true], ['apple-touch-icon.png', 180, true],
    ] as const;
    for (const [file] of sizes) await writeFile(join(dir, file), 'custom');
    await makePwa(dir);
    for (const [file] of sizes) expect(await readFile(join(dir, file), 'utf8')).toBe('custom');
    await makePwa(dir, { refreshIcons: true });
    for (const [file, size, maskable] of sizes) {
      const { width, height, rgba } = decodePng(await readFile(join(dir, file)));
      expect([width, height]).toEqual([size, size]);
      expect(rgba[3]).toBe(maskable ? 255 : 0);
      const row = size / 2 * size * 4;
      expect([...rgba.subarray(row, row + 4)]).toEqual([...rgb, 255]);
      const center = row + size / 2 * 4;
      expect([...rgba.subarray(center, center + 4)]).toEqual([255, 255, 255, 255]);
    }
    expect(await stale(dir)).toBe(false);
  });

  it('leaves the export untouched when refresh has no source or would edit a hard-linked icon', async () => {
    const dir = await game();
    await writeFile(join(dir, 'icon-192.png'), 'custom');
    const before = await digest(dir);
    await expect(makePwa(dir, { refreshIcons: true })).rejects.toThrow(/icon\.svg/);
    expect(await digest(dir)).toBe(before);
    await writeFile(join(dir, 'icon.svg'), placeholderSvg(palette('test.pwa').bg));
    await link(join(dir, 'game.js'), join(dir, 'apple-touch-icon.png'));
    const linked = await digest(dir);
    await expect(makePwa(dir, { refreshIcons: true })).rejects.toThrow(/apple-touch-icon/);
    expect(await digest(dir)).toBe(linked);
  });
});

describe('PWA preflight', () => {
  it.each([
    '{', 'null', '[]', '{"entry":42}', '{"entry":"missing.html"}', '{"entry":"game.js"}', '{"name":42}', '{"id":{}}',
  ])('leaves the export untouched for invalid manifest or missing entry: %s', async (text) => {
    const dir = await game();
    await writeFile(join(dir, 'kadrum.json'), text);
    const before = await digest(dir);
    await expect(makePwa(dir)).rejects.toThrow();
    expect(await digest(dir)).toBe(before);
  });

  it('does not generate files without an entry even when kadrum.json is absent', async () => {
    const dir = await game();
    await rm(join(dir, 'index.html'));
    await rm(join(dir, 'kadrum.json'));
    const before = await digest(dir);
    await expect(makePwa(dir)).rejects.toThrow(/index\.html/);
    expect(await digest(dir)).toBe(before);
  });

  it('does not edit a second file through a hard-linked entry', async () => {
    const dir = await game();
    await link(join(dir, 'index.html'), join(dir, 'original.html'));
    const before = await digest(dir);
    await expect(makePwa(dir)).rejects.toThrow(/index\.html/);
    expect(await digest(dir)).toBe(before);
  });

  it('rejects parent traversal and linked entry directories without touching either folder', async () => {
    const outer = await game();
    const dir = join(outer, 'export');
    await mkdir(dir);
    await symlink(outer, join(dir, 'linked'), 'junction');
    for (const entry of ['../index.html', 'linked/index.html']) {
      await writeFile(join(dir, 'kadrum.json'), JSON.stringify({ entry }));
      const before = await digest(outer);
      await expect(makePwa(dir)).rejects.toThrow();
      expect(await digest(outer)).toBe(before);
    }
  });

  it('rejects a non-file manifest target before generating icons', async () => {
    const dir = await game();
    await mkdir(join(dir, 'manifest.webmanifest'));
    const before = await digest(dir);
    await expect(makePwa(dir)).rejects.toThrow(/manifest\.webmanifest/);
    expect(await digest(dir)).toBe(before);
  });

  it('refuses custom workers before adding icons, a web manifest or head tags', async () => {
    const dir = await game();
    await writeFile(join(dir, 'sw.js'), 'self.addEventListener("fetch", handle);');
    const before = await digest(dir);
    await expect(makePwa(dir)).rejects.toThrow(/sw\.js/);
    expect(await digest(dir)).toBe(before);
  });
});

describe('web manifest diagnostics', () => {
  it('resolves encoded paths relative to the entry and web manifest respectively', async () => {
    const dir = await game();
    await writeFile(join(dir, 'index.html'), `
      <link href = "screenshots/game%23manifest.webmanifest?v=1" rel = 'manifest'>
      <meta name = viewport><link rel = apple-touch-icon>
      <script>navigator.serviceWorker.register('sw.js')</script>`);
    await writeFile(join(dir, 'screenshots/game#manifest.webmanifest'), JSON.stringify({
      name: 'Game', display: 'standalone', theme_color: '#000', background_color: '#000',
      icons: [{ src: '%31.png?v=1', sizes: '192x192 512x512', purpose: 'any maskable' }],
    }));
    expect(await checkPwa(dir, await listFiles(dir), 'index.html')).toEqual([]);
  });

  it.each([
    'null', '[]', 'false', '{"icons":{}}', '{"icons":[null]}', '{"icons":[{"src":3}]}',
    '{"icons":[{"sizes":512}]}', '{"icons":[{"purpose":{}}]}', '{"display_override":{}}',
  ])('rejects malformed fields without aborting the check: %s', async (text) => {
    const dir = await game();
    await writeFile(join(dir, 'index.html'), '<link rel="manifest" href="manifest.webmanifest">');
    await writeFile(join(dir, 'manifest.webmanifest'), text);
    const { diagnostics } = await check(dir, ['pwa']);
    expect(diagnostics).toContainEqual(expect.objectContaining({ code: 'pwa.manifest', severity: 'error', file: 'manifest.webmanifest' }));
    expect(diagnostics.map((d) => d.code)).toContain('pwa.service-worker');
  });

  it('does not count malformed sizes, partial purpose tokens or a blank name', async () => {
    const dir = await game();
    await writeFile(join(dir, 'index.html'), '<link rel="manifest" href="manifest.webmanifest">');
    await writeFile(join(dir, 'manifest.webmanifest'), JSON.stringify({
      name: ' ', display: 'standalone',
      icons: [
        { src: 'screenshots/1.png', sizes: '512x1' },
        { src: 'screenshots/1.png', sizes: '512x512', purpose: 'many nonmaskable' },
      ],
    }));
    const diagnostics = await checkPwa(dir, await listFiles(dir), 'index.html');
    expect(diagnostics.map((d) => d.code)).toEqual(expect.arrayContaining(['pwa.name', 'pwa.icons', 'pwa.maskable']));
  });
});

describe('head tags', () => {
  const tags = '<link rel="manifest" href="manifest.webmanifest">';
  it('ignores commented tags and registrations, then adds the missing ones outside comments', async () => {
    const dir = await game();
    await writeFile(join(dir, 'index.html'), `<!doctype html><head>
      <!-- ${tags}<meta name="viewport"><link rel="apple-touch-icon"></head> -->
      <script>// navigator.serviceWorker.register('old.js')</script></head>`);
    await writeFile(join(dir, 'game.js'), "/* navigator.serviceWorker.register('old.js') */");
    const before = await checkPwa(dir, await listFiles(dir), 'index.html');
    expect(before.map((d) => d.code)).toEqual(expect.arrayContaining([
      'pwa.viewport', 'pwa.apple-touch-icon', 'pwa.manifest', 'pwa.service-worker',
    ]));
    await makePwa(dir);
    expect(await checkPwa(dir, await listFiles(dir), 'index.html')).toEqual([]);
    expect((await makePwa(dir)).written).toEqual([]);
  });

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
