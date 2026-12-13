import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MANIFEST_FILE, slug, validateManifest } from './manifest.js';
import { makePwa, palette, placeholderSvg } from './pwa.js';

export interface NewOptions {
  /** Manifest id. Default: from the name, else from the folder (its parent's for public/, src/ and the like). */
  id?: string;
  /** Display name. Default: from the folder, title-cased. */
  name?: string;
  /** Starter game. Default: the 2D canvas game. */
  template?: 'canvas' | '3d';
}

const TEMPLATE = fileURLToPath(new URL('../template/', import.meta.url));
const TEMPLATE_3D = fileURLToPath(new URL('../template-3d/', import.meta.url));
const SDK = fileURLToPath(new URL('./kadrum.min.js', import.meta.url));
const MECHANICS = fileURLToPath(new URL('./mechanics.min.js', import.meta.url));

const GENERIC = new Set(['public', 'static', 'assets', 'dist', 'build', 'out', 'www', 'src', 'app', 'web', 'game', 'client']);
const title = (s: string) => s.replace(/[-_.]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()).trim();

/** Id and name for a new game in `dir`: from the options, else from the folder (its parent's for public/ and the like). */
export function gameNames(dir: string, options: NewOptions = {}): { id: string; name: string } {
  const folder = [basename(resolve(dir)), basename(resolve(dir, '..'))].find((f) => !GENERIC.has(f.toLowerCase())) ?? 'game';
  const name = options.name ?? title(folder);
  return { id: options.id ?? slug(options.name ?? folder), name };
}

/**
 * Creates a playable, Kadrum-integrated, installable game in `dir` (new or empty): starter game, vendored SDK,
 * kadrum.json, web manifest, icons, service worker. It passes `kadrum check --profile kadrum,pwa --run --play` as is.
 */
export async function create(dir: string, options: NewOptions = {}): Promise<{ dir: string; id: string; name: string; files: string[] }> {
  const { template = 'canvas' } = options;
  if (template !== 'canvas' && template !== '3d') throw new Error('Unknown template. Choose canvas or 3d.');
  const existing = await readdir(dir).catch(() => null);
  if (existing?.some((f) => !f.startsWith('.'))) throw new Error(`${dir} is not empty. Pick a new folder.`);
  const { id, name } = gameNames(dir, options);
  const { errors } = validateManifest({ kadrum: 1, id, name, entry: 'index.html', version: '0.1.0' });
  if (errors.length) throw new Error(errors[0]!.message);
  await mkdir(dir, { recursive: true });
  const source = template === '3d' ? TEMPLATE_3D : TEMPLATE;
  const files = (await readdir(source, { withFileTypes: true })).filter((f) => f.isFile()).map((f) => join(source, f.name));
  if (template === '3d') files.push(join(TEMPLATE, 'AGENTS.md'));
  for (const file of files) {
    const filename = basename(file);
    if (filename !== MANIFEST_FILE && filename !== 'index.html' && filename !== 'game.js' && filename !== 'AGENTS.md') {
      await copyFile(file, join(dir, filename));
      continue;
    }
    const text = await readFile(file, 'utf8');
    const title = filename === MANIFEST_FILE ? JSON.stringify(name).slice(1, -1)
      : filename === 'index.html' ? name.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
      : name;
    await writeFile(join(dir, filename), text.replaceAll('{{id}}', id).replaceAll('{{name}}', () => title));
  }
  await writeFile(join(dir, 'icon.svg'), placeholderSvg(palette(id).bg));
  await copyFile(SDK, join(dir, 'kadrum.min.js'));
  if (template === '3d') await copyFile(MECHANICS, join(dir, 'mechanics.min.js'));
  await makePwa(dir);
  return { dir, id, name, files: (await readdir(dir)).sort() };
}

/** Folder holding the agent skill shipped with the CLI (copied from skills/kadrum at build time). */
export const SKILL_DIR = fileURLToPath(new URL('./skill/', import.meta.url));
