import { copyFile, mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makePwa } from './pwa.js';

export interface NewOptions {
  /** Manifest id. Default: the folder name. */
  id?: string;
  /** Display name. Default: the folder name, title-cased. */
  name?: string;
}

const TEMPLATE = fileURLToPath(new URL('../template/', import.meta.url));
const SDK = fileURLToPath(new URL('./kadrum.min.js', import.meta.url));

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9.-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 64) || 'game';
const title = (s: string) => s.replace(/[-_.]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()).trim();

/**
 * Creates a playable, Kadrum-integrated, installable game in `dir` (new or empty): canvas template, vendored SDK,
 * kadrum.json, web manifest, icons, service worker. It passes `kadrum check --profile kadrum,pwa --run --play` as is.
 */
export async function create(dir: string, options: NewOptions = {}): Promise<{ dir: string; id: string; name: string; files: string[] }> {
  const existing = await readdir(dir).catch(() => null);
  if (existing?.some((f) => !f.startsWith('.'))) throw new Error(`${dir} is not empty. Pick a new folder.`);
  const folder = basename(resolve(dir));
  const id = options.id ?? slug(folder);
  const name = options.name ?? title(folder);
  if (!/^[a-z0-9](?:[a-z0-9.-]{0,62}[a-z0-9])?$/.test(id)) throw new Error(`Invalid id "${id}": lowercase letters, digits, "." and "-".`);
  await mkdir(dir, { recursive: true });
  const fill = (text: string) => text.replaceAll('{{id}}', id).replaceAll('{{name}}', name.replace(/[<>"']/g, ''));
  for (const f of await readdir(TEMPLATE)) {
    const from = join(TEMPLATE, f);
    if (!(await stat(from)).isFile()) continue;
    await writeFile(join(dir, f), fill(await readFile(from, 'utf8')));
  }
  await copyFile(SDK, join(dir, 'kadrum.min.js'));
  await makePwa(dir);
  return { dir, id, name, files: (await readdir(dir)).sort() };
}

/** Folder holding the agent skill shipped with the CLI (copied from skills/kadrum at build time). */
export const SKILL_DIR = fileURLToPath(new URL('./skill/', import.meta.url));
