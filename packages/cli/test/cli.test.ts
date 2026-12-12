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
      ]),
    );
    expect(codes.filter((c) => c.includes('hero.png'))).toEqual([]);
    expect(r.diagnostics.some((d) => d.evidence?.includes('docs.html'))).toBe(false);
    expect(r.ok).toBe(false);
  });

  it('turns external network use into errors under gamesnacks', async () => {
    const r = await check(broken, ['gamesnacks']);
    expect(r.diagnostics.filter((d) => d.code === 'network.forbidden')).toHaveLength(3);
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
