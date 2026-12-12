import { createHash } from 'node:crypto';
import { readdir, readFile, stat } from 'node:fs/promises';
import { join, posix } from 'node:path';

export interface ExportFile {
  /** POSIX path relative to the export root. */
  path: string;
  size: number;
}

const SKIP_DIRS = new Set(['node_modules', '.git']);

/** Lists files under `root`, skipping dotfiles and dependency folders. Sorted for stable output. */
export async function listFiles(root: string): Promise<ExportFile[]> {
  const out: ExportFile[] = [];
  const walk = async (rel: string) => {
    const entries = await readdir(join(root, rel), { withFileTypes: true });
    for (const e of entries) {
      if (e.name.startsWith('.') || SKIP_DIRS.has(e.name)) continue;
      const path = rel ? posix.join(rel, e.name) : e.name;
      if (e.isDirectory()) await walk(path);
      else if (e.isFile()) out.push({ path, size: (await stat(join(root, path))).size });
    }
  };
  await walk('');
  return out.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

/**
 * Build digest: sha256 over "path NUL sha256(content) LF" for every file, sorted by path.
 * Identifies an exact build; independent of the creator's version label and the protocol version.
 */
export async function digest(root: string, files?: ExportFile[]): Promise<string> {
  const list = files ?? (await listFiles(root));
  const h = createHash('sha256');
  for (const f of list) {
    const content = await readFile(join(root, f.path));
    h.update(`${f.path}\0${createHash('sha256').update(content).digest('hex')}\n`);
  }
  return `sha256:${h.digest('hex')}`;
}

export function formatBytes(n: number): string {
  if (n < 1000) return `${n} B`;
  if (n < 1e6) return `${(n / 1e3).toFixed(1)} kB`;
  return `${(n / 1e6).toFixed(2)} MB`;
}
