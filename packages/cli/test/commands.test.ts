import { check, checkMaterialLibrary, create, gameNames, init, publishDirectory, serve, shots, validateManifest } from '@kadrum/cli';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, truncate, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, expect, it } from 'vitest';

const dirs: string[] = [];
async function folder() {
  const dir = await mkdtemp(join(tmpdir(), 'kadrum-export-'));
  dirs.push(dir);
  return dir;
}
afterEach(async () => {
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
});

const bin = fileURLToPath(new URL('../dist/bin.js', import.meta.url));
const cli = (...args: string[]) => spawnSync(process.execPath, [bin, ...args], { encoding: 'utf8' });

it('checks exported material tags and WebP headers without executing the game', async () => {
  const dir = await folder();
  await mkdir(join(dir, 'look'));
  await writeFile(join(dir, 'index.html'), '<title>Paint</title>');
  const path = join(dir, 'look/materials.json');
  expect(await checkMaterialLibrary(dir)).toMatchObject([{ code: 'material.missing' }]);
  await writeFile(path, '{');
  const run = async () => (await check(dir, ['web'])).diagnostics.filter(d => d.code.startsWith('material.'));
  expect(await run()).toMatchObject([{ code: 'material.parse', file: 'look/materials.json' }]);
  const data = {
    budgets: { texel: 64, bytes: 1024, total: 4096, hero: 32, sheet: 32, base: 32 },
    ramps: { noon: ['#000000','#112233','#446677','#778899','#ffffff'] },
    materials: { tile: { kind: 'hard', base: 'wall', ramp: 'biome', decals: 'ink',
      texel: 64, wet: 0, spec: 1, grime: [], burns: false, breaks: false } },
    kinds: { hard: {} }, bases: { wall: ['a.webp','b.webp','c.webp'] },
    sheets: { ink: { file: 'ink.webp', marks: ['chalk'] } }, heroes: {},
    surfaces: [{ file: 'town.js', object: 'sign', material: 'paint' }],
  };
  await writeFile(path, JSON.stringify(data));
  const pixel = Buffer.from('UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==', 'base64');
  for (const file of ['a.webp','b.webp','c.webp']) await writeFile(join(dir, file), pixel);
  expect(await run()).toMatchObject([
    { code: 'material.texture', file: 'ink.webp' },
    { code: 'material.tag', file: 'town.js', evidence: 'sign', severity: 'error' },
  ]);
  data.surfaces[0]!.material = 'tile';
  await writeFile(path, JSON.stringify(data));
  await writeFile(join(dir, 'ink.webp'), pixel);
  expect(await run()).toEqual([]);
  await truncate(join(dir, 'ink.webp'), 24);
  expect(await checkMaterialLibrary(dir)).toEqual(await run());
  expect(await run()).toMatchObject([{ code: 'material.texture', file: 'ink.webp' }]);
});

it('shows only relevant options for command help, including both publishing forms', () => {
  const shotsHelp = cli('shots', '--help');
  expect(shotsHelp.status).toBe(0);
  expect(shotsHelp.stdout).toContain('--input');
  expect(shotsHelp.stdout).toContain('--perf');
  expect(shotsHelp.stdout).toContain('--timeout');
  expect(shotsHelp.stdout).not.toContain('--refresh-icons');
  const publishHelp = cli('publish', '-h').stdout;
  expect(publishHelp).toContain('--directory');
  expect(publishHelp).toContain('--verse');
  expect(publishHelp).not.toContain('--profile');
  const all = cli('--help').stdout;
  expect(all).toContain('--profile');
  expect(all).toContain('--refresh-icons');
  expect(cli('typo', '--help').status).toBe(2);
});

it('prints a short usage error and exits before touching files or publishing', () => {
  for (const [args, reason] of [
    [['check', '--typo'], '--typo'],
    [['check', '--timeout', '0'], '--timeout'],
    [['check', '--url', 'not-a-url'], '--url'],
    [['shots', '--at', '2,,4'], '--at'],
    [['shots', '--at', '1,2,3,4,5,6,7'], '--output'],
    [['shots', '--output', 'previews', '--at', '1,2,3,4,5,6,-1'], '--at'],
    [['shots', '--count', 'NaN'], '--count'],
    [['shots', '--viewport', '844x390'], '--output'],
    [['shots', '--output', 'previews', '--save-to', 'public'], '--save-to'],
    [['shots', '--output', 'previews', '--viewport', '844x0'], '--viewport'],
    [['shots', '--output', 'previews', '--viewport', '844x390', '--input', '0:down:844:0'], '844x390'],
    [['publish', 'missing', '--verse', 'game', '--directory', 'invalid'], 'one publishing target'],
  ] as const) {
    const r = cli(...args);
    expect(r.status).toBe(2);
    expect(r.stderr).toContain(reason);
    expect(r.stderr).not.toContain('    at ');
  }
});

it('explains an unsupported browser selection without replacing an existing cover', async () => {
  const dir = await folder();
  const listing = '{"id":"demo","entry":"index.html","screenshots":["cover.png"]}';
  await writeFile(join(dir, 'kadrum.json'), listing);
  await writeFile(join(dir, 'index.html'), '<title>Demo</title>');
  const result = spawnSync(process.execPath, [bin, 'shots', dir, '--at', '0'], {
    encoding: 'utf8', env: { ...process.env, KADRUM_BROWSER: 'unknown' },
  });
  expect(result.status).toBe(2);
  expect(result.stderr).toMatch(/KADRUM_BROWSER.*chrome.*chromium/);
  expect(await readFile(join(dir, 'kadrum.json'), 'utf8')).toBe(listing);
});

it('keeps the full JSON diagnostics when the export cannot be launched', async () => {
  const dir = await folder();
  const r = cli('check', dir, '--run', '--json');
  expect(r.status).toBe(1);
  expect(JSON.parse(r.stdout)).toMatchObject({ ok: false, runtime: null, diagnostics: expect.arrayContaining([expect.objectContaining({ code: 'entry.missing' })]) });
  const report = cli('report', dir, '--run', '--json');
  expect(report.status).toBe(1);
  expect(JSON.parse(report.stdout)).toMatchObject({ runtime: null, unresolved: expect.arrayContaining([expect.objectContaining({ code: 'entry.missing' })]) });
});

it('generates a valid id even if truncation would leave trailing punctuation', async () => {
  const name = 'a'.repeat(63) + ' - b';
  const dir = await folder();
  const { manifest } = await init(dir, { name });
  expect(gameNames(dir, { name }).id).toBe(manifest.id);
  expect(validateManifest(manifest).errors).toEqual([]);
  expect(validateManifest({ ...manifest, id: 'x' }).errors).toEqual([]);
});

it('creates an offline 3D game from the CLI without adding 3D dependencies to the default export', async () => {
  const dir = await folder();
  const game = cli('new', dir, '--template', '3d', '--id', 'test.sail', '--name', 'Star & Sea');
  expect(game.status, game.stderr).toBe(0);
  const result = await check(dir, ['kadrum', 'pwa']);
  expect(result.diagnostics.filter((d) => d.severity !== 'info')).toEqual([]);
  expect(result.manifest).toMatchObject({ id: 'test.sail', name: 'Star & Sea', input: expect.arrayContaining(['touch', 'gamepad']) });
  expect(await readdir(dir)).toContain('three.LICENSE');
  const canvas = await folder();
  const standard = cli('new', canvas);
  expect(standard.status, standard.stderr).toBe(0);
  const files = await readdir(canvas);
  expect(files).not.toContain('three.js');
  expect(files).not.toContain('mechanics.min.js');
});

it('rejects unknown templates without creating a partial game', async () => {
  const dir = await folder();
  const result = cli('new', dir, '--template', 'unknown');
  expect(result.status).toBe(2);
  expect(result.stderr).toContain('--template');
  expect(await readdir(dir)).toEqual([]);
});

it('rejects invalid metadata before creating a partial game or overwriting a manifest', async () => {
  const dir = await folder();
  await expect(create(dir, { name: 'a'.repeat(81) })).rejects.toThrow(/name/);
  expect(await readdir(dir)).toEqual([]);
  await writeFile(join(dir, 'kadrum.json'), '{}');
  await expect(init(dir, { entry: '../game.html', force: true })).rejects.toThrow(/entry/);
  expect(await readFile(join(dir, 'kadrum.json'), 'utf8')).toBe('{}');
});

it('keeps existing screenshots on invalid capture requests', async () => {
  const dir = await folder();
  const file = join(dir, 'kadrum.json');
  await writeFile(file, '{"screenshots":["cover.png"]}');
  for (const count of [0, -1, 1.5, 7]) await expect(shots(dir, { count })).rejects.toThrow(/--count/);
  await expect(shots(dir, { count: 2, at: [1] })).rejects.toThrow(/--at/);
  await expect(shots(dir, { at: [-100] })).rejects.toThrow(/--at/);
  await expect(shots(dir)).rejects.toThrow(/index.html/);
  expect(JSON.parse(await readFile(file, 'utf8')).screenshots).toEqual(['cover.png']);
  await writeFile(file, 'null');
  await expect(shots(dir)).rejects.toThrow(/kadrum.json: .*object/);
  await writeFile(file, '{"entry":"../game.html"}');
  await expect(shots(dir)).rejects.toThrow(/entry/);
});

it('refuses to write shots to a different game before opening a browser', async () => {
  const dir = await folder(), saveTo = await folder();
  await writeFile(join(dir, 'index.html'), '<title>A</title>');
  await writeFile(join(dir, 'kadrum.json'), '{"id":"game-a"}');
  await writeFile(join(saveTo, 'kadrum.json'), '{"id":"game-b"}');
  await expect(shots(dir, { saveTo })).rejects.toThrow(/--save-to.*same game id/);
  expect(await readFile(join(saveTo, 'kadrum.json'), 'utf8')).toBe('{"id":"game-b"}');
});

it('serves trailing-slash roots and reports occupied ports to the caller', async () => {
  const dir = await folder();
  await writeFile(join(dir, 'index.html'), 'game');
  await writeFile(join(dir, 'manifest.webmanifest'), '{}');
  const server = await serve(`${dir}/`);
  try {
    expect(await (await fetch(server.url)).text()).toBe('game');
    const manifest = await fetch(server.url + 'manifest.webmanifest', { method: 'HEAD' });
    expect(manifest.headers.get('content-type')).toBe('application/manifest+json');
    await expect(serve(dir, Number(new URL(server.url).port))).rejects.toMatchObject({ code: 'EADDRINUSE' });
  } finally {
    await server.close();
  }
});

it('explains a refused publish before creating a key', async () => {
  const dir = await folder();
  const keyFile = join(dir, 'key.pem');
  await expect(publishDirectory(dir, { url: 'not a URL', keyFile })).rejects.toThrow(/--directory/);
  await expect(publishDirectory(dir, { url: 'http://localhost', keyFile })).rejects.toThrow(/manifest.missing/);
  expect(await readdir(dir)).toEqual([]);
});

it('never creates or packs a publishing key inside the export', async () => {
  const dir = await folder();
  await init(dir, { name: 'Test' });
  await writeFile(join(dir, 'index.html'), '<title>Test</title>');
  const keyFile = join(dir, 'key.pem');
  await expect(publishDirectory(dir, { url: 'http://localhost', keyFile })).rejects.toThrow(/outside the export/);
  expect(await readdir(dir)).not.toContain('key.pem');
});

it('keeps network and import evidence even when the same literal looks like an asset', async () => {
  const dir = await folder();
  await writeFile(join(dir, 'index.html'), `<!-- <script type="importmap"></script> -->
<script type="module">
  const logo = "logo.png";
  import "unbundled";
  import data from "./missing.json" with { type: "json" };
  fetch("https://example.invalid/levels.json");
</script>`);
  const { diagnostics } = await check(dir, ['gamesnacks']);
  expect(diagnostics).toEqual(expect.arrayContaining([
    expect.objectContaining({ code: 'asset.missing', severity: 'warning', line: 3 }),
    expect.objectContaining({ code: 'module.bare-specifier', line: 4 }),
    expect.objectContaining({ code: 'asset.missing', severity: 'error', line: 5 }),
    expect.objectContaining({ code: 'network.forbidden', line: 6 }),
  ]));
});

it('counts eager modules even after a lazy import and only uses the entry import map', async () => {
  const dir = await folder();
  const html = `<script type="module">
    import("pkg"); import "pkg";
    import("./game.js"); import "./game.js";
    import "https://example.org/module.js?v=1";
    import("https://example.org/other.js");
  </script>`;
  await writeFile(join(dir, 'index.html'), html);
  await writeFile(join(dir, 'other.html'), '<script type="importmap">{}</script>');
  await writeFile(join(dir, 'game.js'), 'start()');
  const r = await check(dir, ['gamesnacks']);
  expect(r.size.initialEstimate).toBe(html.length + 'start()'.length);
  expect(r.diagnostics).toContainEqual(expect.objectContaining({ code: 'module.bare-specifier', evidence: 'import "pkg"' }));
  expect(r.diagnostics.filter((d) => d.code === 'network.forbidden').map((d) => d.line).sort()).toEqual([4, 5]);
});

it('resolves dot segments and budgets only the files cached beside the entry', async () => {
  const dir = await folder();
  await mkdir(join(dir, 'play'));
  await writeFile(join(dir, 'kadrum.json'), JSON.stringify({
    kadrum: 1, id: 'a', name: 'A', version: '1', entry: './play/index.html', screenshots: ['./play/cover.jpg'],
  }));
  await writeFile(join(dir, 'play/index.html'), '<title>A</title>');
  const cover = join(dir, 'play/cover.jpg');
  await writeFile(cover, Buffer.from([0xff, 0xd8, 0xff]));
  await truncate(cover, 30_000_000);
  const { diagnostics, size } = await check(dir, ['pwa', 'poki']);
  expect(size.initialEstimate).toBe('<title>A</title>'.length);
  expect(diagnostics.some((d) => d.code === 'screenshot.missing')).toBe(false);
  expect(diagnostics.filter((d) => d.code === 'size.total').map((d) => d.profile)).toEqual(['poki']);
});
