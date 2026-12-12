import { readFile, readdir, stat } from 'node:fs/promises';
import { join, posix } from 'node:path';
import { MANIFEST_FILE } from './manifest.js';

export interface Finding {
  name: string;
  evidence: string;
}

export interface Inspection {
  dir: string;
  packageManager: string | null;
  buildCommand: string | null;
  bundler: Finding | null;
  engines: Finding[];
  /** Folders holding an index.html: the export, or the folder the build writes it to. */
  exports: string[];
  /** Folder whose files are copied verbatim into the export; where kadrum.json belongs. */
  staticDir: string | null;
  manifest: string | null;
  sdk: boolean;
  recipe: 'create' | 'adopt' | 'diagnose' | 'publish';
}

const ENGINE_DEPS: Record<string, string> = {
  phaser: 'Phaser',
  three: 'three.js',
  'pixi.js': 'PixiJS',
  '@babylonjs/core': 'Babylon.js',
  babylonjs: 'Babylon.js',
  kaplay: 'KAPLAY',
  kaboom: 'Kaboom',
  excalibur: 'Excalibur',
  playcanvas: 'PlayCanvas',
  'melonjs': 'melonJS',
  '@react-three/fiber': 'React Three Fiber',
};
const BUNDLERS = ['vite', 'webpack', 'parcel', 'esbuild', 'rollup', '@rspack/core'];
const ENGINE_FILES: [RegExp, string][] = [
  [/^project\.godot$/, 'Godot project'],
  [/^export_presets\.cfg$/, 'Godot export presets'],
  [/^ProjectSettings\/ProjectVersion\.txt$/, 'Unity project'],
  [/\.loader\.js$/, 'Unity WebGL export'],
  [/(^|\/)c3runtime\.js$/, 'Construct 3 export'],
  [/(^|\/)dmloader\.js$/, 'Defold export'],
  [/(^|\/)html5game\//, 'GameMaker HTML5 export'],
  [/\.pck$/, 'Godot web export'],
  [/^Cargo\.toml$/, 'Rust crate'],
];
const SKIP = new Set(['node_modules', '.git', 'Library', 'Temp', '.godot']);

async function walk(root: string, depth: number): Promise<string[]> {
  const out: string[] = [];
  const go = async (rel: string, d: number) => {
    const entries = await readdir(join(root, rel), { withFileTypes: true }).catch(() => []);
    for (const e of entries) {
      if (e.name.startsWith('.') || SKIP.has(e.name)) continue;
      const p = rel ? posix.join(rel, e.name) : e.name;
      if (e.isDirectory()) {
        if (d < depth) await go(p, d + 1);
      } else out.push(p);
    }
  };
  await go('', 0);
  return out;
}

const exists = (p: string) => stat(p).then(() => true, () => false);

export async function inspect(dir: string): Promise<Inspection> {
  const files = await walk(dir, 3);
  const has = (p: string) => files.includes(p);
  const pkg = has('package.json') ? JSON.parse(await readFile(join(dir, 'package.json'), 'utf8')) : null;
  const deps: Record<string, string> = { ...pkg?.dependencies, ...pkg?.devDependencies };

  const packageManager = has('pnpm-lock.yaml') ? 'pnpm' : has('yarn.lock') ? 'yarn' : has('bun.lockb') || has('bun.lock') ? 'bun' : pkg ? 'npm' : null;
  const buildCommand = pkg?.scripts?.build ? `${packageManager} run build` : null;
  const bundlerName = BUNDLERS.find((b) => deps[b]);
  const bundler = bundlerName ? { name: bundlerName, evidence: `package.json depends on ${bundlerName}` } : null;

  const engines: Finding[] = [];
  for (const [dep, name] of Object.entries(ENGINE_DEPS)) if (deps[dep]) engines.push({ name, evidence: `package.json depends on ${dep}` });
  for (const [re, name] of ENGINE_FILES) {
    const hit = files.find((f) => re.test(f));
    if (hit && !engines.some((e) => e.name === name)) engines.push({ name, evidence: hit });
  }
  if (has('Cargo.toml')) {
    const cargo = await readFile(join(dir, 'Cargo.toml'), 'utf8');
    for (const name of ['bevy', 'macroquad', 'wasm-bindgen']) if (new RegExp(`^${name}\\s*=`, 'm').test(cargo)) engines.push({ name, evidence: 'Cargo.toml' });
  }

  const exports = files
    .filter((f) => posix.basename(f) === 'index.html')
    .map((f) => posix.dirname(f))
    .filter((d) => !d.split('/').includes('src'));
  for (const out of ['dist', 'build', 'out']) if (!exports.includes(out) && (await exists(join(dir, out)))) exports.push(out);

  const staticDir = bundlerName === 'vite' || bundlerName === 'parcel' ? (await exists(join(dir, 'public')) ? 'public' : 'public (create it)') : exports.includes('.') ? '.' : null;
  const manifest = files.find((f) => posix.basename(f) === MANIFEST_FILE) ?? null;
  const sdk = !!deps['@kadrum/sdk'] || (await grepAny(dir, files, '@kadrum/sdk'));

  const recipe = !pkg && !engines.length && !exports.length ? 'create' : !manifest || !sdk ? 'adopt' : 'publish';
  return { dir, packageManager, buildCommand, bundler, engines, exports: exports.sort(), staticDir, manifest, sdk, recipe };
}

async function grepAny(dir: string, files: string[], needle: string): Promise<boolean> {
  for (const f of files) {
    if (!/\.(m?[jt]sx?|html)$/.test(f)) continue;
    const s = await stat(join(dir, f));
    if (s.size > 5e6) continue;
    if ((await readFile(join(dir, f), 'utf8')).includes(needle)) return true;
  }
  return false;
}
