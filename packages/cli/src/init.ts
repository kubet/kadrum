import { readFile, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { MANIFEST_FILE, type Manifest } from './manifest.js';

export interface InitOptions {
  id?: string;
  name?: string;
  entry?: string;
  force?: boolean;
}

const slug = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9.-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 64) || 'game';

/** Writes a minimal kadrum.json into `dir`. Refuses to overwrite unless `force`. */
export async function init(dir: string, options: InitOptions = {}): Promise<{ path: string; manifest: Manifest }> {
  const path = join(dir, MANIFEST_FILE);
  const pkg = await readFile(join(dir, 'package.json'), 'utf8').then(JSON.parse, () => null);
  const name = options.name ?? pkg?.name ?? basename(resolve(dir));
  const manifest: Manifest = {
    kadrum: 1,
    id: options.id ?? slug(name.replace(/^@[^/]+\//, '')),
    name,
    version: pkg?.version ?? '0.1.0',
    entry: options.entry ?? 'index.html',
  };
  await writeFile(path, JSON.stringify({ $schema: 'https://raw.githubusercontent.com/kubet/kadrum/main/spec/manifest.schema.json', ...manifest }, null, 2) + '\n', {
    flag: options.force ? 'w' : 'wx',
  });
  return { path, manifest };
}
