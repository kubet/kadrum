import { blankJsComments, check, digest, extractRefs, inspect, PROFILES, report, type RunResult } from '@kadrum/cli';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const broken = path('./fixtures/broken');
const example = path('../../../examples/canvas-game');

describe('check', () => {
  it.each(['constructor', 'toString', '__proto__'])('rejects inherited profile %s', async (name) => {
    await expect(check(example, [name])).rejects.toThrow(`Unknown profile "${name}"`);
  });

  it('reports each class of broken reference', async () => {
    const r = await check(broken, ['kadrum']);
    const codes = r.diagnostics.map((d) => `${d.severity}:${d.code}:${d.file ?? ''}`);
    expect(codes).toEqual(
      expect.arrayContaining([
        'error:manifest.field.value:kadrum.json',
        'warning:manifest.field.unknown:kadrum.json',
        'error:path.case-mismatch:index.html',
        'warning:path.root-absolute:index.html',
        'error:asset.missing:index.html',
        'error:path.outside-export:index.html',
        'warning:asset.missing:main.js',
        'warning:server.precompressed:Build/game.data.br',
        'info:network.external:index.html',
        'info:network.external:main.js',
        'warning:network.insecure:index.html',
        'error:asset.missing:mod.js',
        'error:module.bare-specifier:mod.js',
        'error:path.outside-export:mod.js',
      ]),
    );
    const mod = r.diagnostics.filter((d) => d.file === 'mod.js');
    expect(mod.map((d) => d.code).sort()).toEqual(['asset.missing', 'module.bare-specifier', 'path.outside-export']);
    expect(r.diagnostics.find((d) => d.code === 'path.outside-export' && d.file === 'index.html' && d.evidence?.includes('favicon'))).toBeTruthy();
    expect(codes.filter((c) => c.includes('hero.png'))).toEqual([]);
    expect(r.diagnostics.some((d) => d.evidence?.includes('docs.html'))).toBe(false);
    expect(r.ok).toBe(false);
  });

  it('turns external network use into errors under gamesnacks', async () => {
    const r = await check(broken, ['gamesnacks']);
    expect(r.diagnostics.filter((d) => d.code === 'network.forbidden')).toHaveLength(4);
  });

  it('passes the example game', async () => {
    const r = await check(example, ['kadrum', 'poki', 'crazygames', 'gamesnacks']);
    expect(r.diagnostics.filter((d) => d.severity !== 'info')).toEqual([]);
    expect(r.sdk).toBe(true);
  });

  it('fails a missing directory with a structured diagnostic', async () => {
    const r = await check(path('./fixtures/nope'));
    expect(r.diagnostics[0]?.code).toBe('export.missing');
  });
});

describe('report', () => {
  it('keeps profile-specific findings separate from shared errors and warnings', async () => {
    const r = await report(broken);
    const expected = [];
    const unresolved = new Map();
    for (const profile of Object.keys(PROFILES)) {
      const { ok, diagnostics } = await check(broken, [profile]);
      const errors = diagnostics.filter((d) => d.severity === 'error');
      const warnings = diagnostics.filter((d) => d.severity === 'warning');
      expected.push({ profile, ok, errors: errors.length, warnings: warnings.length });
      for (const error of errors) unresolved.set(`${error.code}\0${error.message}`, error);
    }
    expect(r.compatibility).toEqual(expected);
    expect(r.unresolved).toEqual([...unresolved.values()]);
  });

  it('requires a missing manifest only for kadrum and hashes the original source bytes', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'kadrum-report-'));
    try {
      await writeFile(join(dir, 'index.html'), '<script src="https://example.org/main.js"></script>');
      await writeFile(join(dir, 'legacy.js'), Buffer.from([0x2f, 0x2f, 0xff]));
      const r = await report(dir);
      expect(r.build.digest).toBe(await digest(dir));
      expect(r.compatibility).toEqual(expect.arrayContaining([
        { profile: 'kadrum', ok: false, errors: 1, warnings: 0 },
        { profile: 'web', ok: true, errors: 0, warnings: 0 },
        { profile: 'gamesnacks', ok: false, errors: 1, warnings: 0 },
        { profile: 'pwa', ok: false, errors: 3, warnings: 1 },
      ]));
      expect(r.unresolved.map((d) => d.code)).toContain('manifest.missing');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('includes runtime errors and network policy failures without changing the static profile results', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'kadrum-report-'));
    try {
      await writeFile(join(dir, 'kadrum.json'), JSON.stringify({ kadrum: 1, id: 'r1', name: 'Report', version: '1', entry: 'play.htm' }));
      await writeFile(join(dir, 'play.htm'), '<title>Play</title>');
      const runtime: RunResult = {
        gameUrl: 'https://example.org/play.htm',
        embedded: { hello: 3, ready: 10, gameplayStart: null },
        independent: { hello: 4, ready: 12, gameplayStart: null },
        standalone: { load: 9 },
        external: ['https://example.org/levels'],
        diagnostics: [{ severity: 'error', code: 'runtime.error', message: 'Level failed to load' }],
      };
      const r = await report(dir, runtime);
      expect(r.runtime).toEqual(runtime);
      expect(r.unresolved).toContainEqual(runtime.diagnostics[0]);
      expect(r.compatibility.find((c) => c.profile === 'kadrum')?.ok).toBe(true);
      expect(r.unresolved).toContainEqual(expect.objectContaining({ code: 'network.forbidden', profile: 'gamesnacks', message: expect.stringContaining('/levels') }));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('reports a missing export once and fails every profile', async () => {
    const r = await report(path('./fixtures/nope'));
    expect(r.compatibility).toEqual(Object.keys(PROFILES).map((profile) => ({ profile, ok: false, errors: 1, warnings: 0 })));
    expect(r.unresolved.map((d) => d.code)).toEqual(['export.missing']);
  });
});

describe('initial size estimate', () => {
  it('follows HTML resources and static imports, not dynamic ones', async () => {
    const r = await check(broken, ['web']);
    const { listFiles } = await import('@kadrum/cli');
    const files = await listFiles(broken);
    const size = (p: string) => files.find((f) => f.path === p)!.size;
    const expected = ['index.html', 'style.css', 'main.js', 'mod.js', 'lib/present.js', 'worker.js', 'assets/logo.png', 'assets/bg.png'].reduce((n, p) => n + size(p), 0);
    expect(r.size.initialEstimate).toBe(expected);
  });
});

describe('serve', () => {
  it('mounts under a sub-path so root-absolute URLs 404 like they do on portals', async () => {
    const { serve } = await import('@kadrum/cli');
    const s = await serve(example, 0, {}, '/game/');
    expect(s.url).toMatch(/\/game\/$/);
    expect((await fetch(`${s.url}index.html`)).status).toBe(200);
    expect((await fetch(new URL('/index.html', s.url))).status).toBe(404);
    await s.close();
  });
});

describe('digest', () => {
  it('is stable and content-addressed', async () => {
    const a = await digest(example);
    expect(a).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(await digest(example)).toBe(a);
    expect(await digest(broken)).not.toBe(a);
  });
});

describe('inspect', () => {
  it('finds the export, manifest and SDK in a static project', async () => {
    const r = await inspect(example);
    expect(r.exports).toContain('.');
    expect(r.manifest).toBe('kadrum.json');
    expect(r.sdk).toBe(true);
    expect(r.recipe).toBe('publish');
  });
});

describe('comment handling', () => {
  it('distinguishes division from regexes across comments and preserves asset locations', () => {
    const js = [
      'const rate = pixels /* "unused.jpg" */ / 60;',
      'const slash = /* unit */ /["/]/; // "noise.png"',
      'const src = "images/ball.png"; const url = `https://cdn.test/music.ogg`;',
    ].join('\n');
    expect(extractRefs('bundle.js', js, 'js').map(r => [r.raw, r.line])).toEqual([
      ['images/ball.png', 3], ['https://cdn.test/music.ogg', 3],
    ]);
  });

  it('ignores references in JS and HTML comments, keeps strings and regexes intact', () => {
    const js = [
      '/** @example fetchJSON("level.json") */',
      'const a = "img/a.png"; // load("img/commented.png")',
      'const url = "http://x.com/y//z.png"; const re = /["\']/g; const b = \'img/b.png\';',
      "const t = `tpl/${x}.png`, c = 'img/c.png' /* 'img/d.png' */;",
    ].join('\n');
    expect(blankJsComments(js)).toHaveLength(js.length);
    expect(blankJsComments(js).split('\n')).toHaveLength(4);
    const refs = extractRefs('m.js', js, 'js').map((r) => `${r.raw}@${r.line}`);
    expect(refs).toEqual(['img/a.png@2', 'http://x.com/y//z.png@3', 'img/b.png@3', 'img/c.png@4']); // '//' inside a string is not a comment
    const html = '<!-- <script src="old.js"></script> -->\n<img src=new.png>';
    expect(extractRefs('i.html', html, 'html').map((r) => `${r.raw}@${r.line}`)).toEqual(['new.png@2']);
  });
});

describe('tar', () => {
  const tarWith = (name: string, type: string, body = 'x') => {
    const h = Buffer.alloc(512);
    h.write(name, 0);
    h.write('0000644\0', 100);
    h.write(body.length.toString(8).padStart(11, '0') + '\0', 124);
    h.write(type, 156);
    h.write('ustar\0', 257);
    const data = Buffer.alloc(512);
    data.write(body);
    return gzipSync(Buffer.concat([h, data, Buffer.alloc(1024)]));
  };

  it('round-trips an export with the same digest', async () => {
    const { pack, unpack, digest } = await import('@kadrum/cli');
    const { mkdtemp, rm } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const out = await mkdtemp(join(tmpdir(), 'kadrum-tar-'));
    const files = await unpack(await pack(example), out);
    expect(files).toContain('kadrum.json');
    expect(await digest(out)).toBe(await digest(example));
    await rm(out, { recursive: true, force: true });
  });

  it('rejects path traversal, links and oversize archives', async () => {
    const { unpack } = await import('@kadrum/cli');
    const { mkdtemp, rm } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const out = await mkdtemp(join(tmpdir(), 'kadrum-tar-'));
    await expect(unpack(tarWith('../evil.js', '0'), out)).rejects.toThrow(/Unsafe path/);
    await expect(unpack(tarWith('a/../../evil.js', '0'), out)).rejects.toThrow(/Unsafe path/);
    await expect(unpack(tarWith('link', '2'), out)).rejects.toThrow(/only regular files/);
    await expect(unpack(tarWith('big.bin', '0', 'x'.repeat(100)), out, { maxBytes: 10 })).rejects.toThrow(/exceeds/);
    await rm(out, { recursive: true, force: true });
  });
});

describe('publish --verse', () => {
  const fakeVerse = async (dir: string, output: string) => {
    const { writeFile, chmod } = await import('node:fs/promises');
    const { join } = await import('node:path');
    const bin = join(dir, 'verse');
    await writeFile(bin, `#!/bin/sh\necho '${output}'\n`);
    await chmod(bin, 0o755);
    return bin;
  };

  it('binds the release to the requested app name and refuses other addresses', async () => {
    const { publishVerse } = await import('@kadrum/cli');
    const { mkdtemp, mkdir, writeFile, rm } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const home = await mkdtemp(join(tmpdir(), 'kadrum-verse-'));
    const cwd = process.cwd();
    process.chdir(home);
    try {
      await expect(publishVerse(example, { name: 'dodge', home, bin: await fakeVerse(home, 'deployed @k1/dodge') })).rejects.toThrow(/verse init app dodge/);
      await mkdir(join(home, '.verse', 'id'), { recursive: true });
      await writeFile(join(home, '.verse', 'id', 'dodge.txt'), 'key');
      const other = await fakeVerse(home, 'using @k1/other-app, deployed @k1/other-app');
      await expect(publishVerse(example, { name: 'dodge', home, bin: other })).rejects.toThrow(/did not report an address for "dodge"/);
      const ok = await fakeVerse(home, 'registry @k0/registry; deployed @k1/dodge');
      expect(await publishVerse(example, { name: 'dodge', home, bin: ok })).toMatchObject({ address: '@k1/dodge', id: 'kadrum.example.dodge' });
    } finally {
      process.chdir(cwd);
      await rm(home, { recursive: true, force: true });
    }
  });
});
