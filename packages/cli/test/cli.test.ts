import { check, digest, inspect } from '@kadrum/cli';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const broken = path('./fixtures/broken');
const example = path('../../../examples/canvas-game');

describe('check', () => {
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
