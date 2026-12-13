import { createHash, hash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';

export interface ExportFile {
  /** POSIX path relative to the export root. */
  path: string;
  size: number;
}

// Bound both open descriptors and memory when checking large exports.
async function readFiles(files: ExportFile[], visit: (file: ExportFile) => Promise<void> | void) {
  const pending: Promise<void>[] = [];
  for (const file of files) {
    const job = visit(file);
    if (!job) continue;
    pending.push(job);
    if (pending.length === 8) {
      await Promise.all(pending);
      pending.length = 0;
    }
  }
  if (pending.length) await Promise.all(pending);
}

/** Lists files under `root`, skipping dotfiles and dependency folders. Sorted for stable output. */
export async function listFiles(root: string): Promise<ExportFile[]> {
  const out: ExportFile[] = [];
  const walk = async (rel: string) => {
    const entries = await readdir(join(root, rel), { withFileTypes: true });
    for (const e of entries) {
      if (e.name.startsWith('.') || e.name === 'node_modules') continue;
      const path = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) await walk(path);
      else if (e.isFile()) out.push({ path, size: 0 });
    }
  };
  await walk('');
  await readFiles(out, async (file) => { file.size = (await stat(join(root, file.path))).size; });
  return out.sort(compareFiles);
}

export const compareFiles = (a: ExportFile, b: ExportFile) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0;

interface DigestScope {
  prefix: string;
  includes(path: string): boolean;
}

/**
 * Build digest: sha256 over "path NUL sha256(content) LF" for every file, sorted by path.
 * Identifies an exact build; independent of the creator's version label and the protocol version.
 */
export async function digest(root: string, files?: ExportFile[]): Promise<string> {
  return digestFiles(root, files ?? (await listFiles(root)));
}

/** Share raw-byte hashes between source inspection, the precache and the signed build digest. */
export class ExportReader {
  private readonly hashes = new Map<string, string>();

  constructor(readonly root: string) {}

  async text(path: string): Promise<string> {
    const bytes = await readFile(join(this.root, path));
    this.hashes.set(path, hash('sha256', bytes));
    return bytes.toString('utf8');
  }

  digest(files: ExportFile[], scope?: DigestScope): Promise<string> {
    return digestFiles(this.root, files, this.hashes, scope);
  }

  /** Fetch integrity metadata for a file already included in the digest. */
  integrity(path: string): string {
    return `sha256-${Buffer.from(this.hashes.get(path)!, 'hex').toString('base64')}`;
  }
}

async function contentHash(path: string, size: number): Promise<string> {
  if (size <= 1024 * 1024) return hash('sha256', await readFile(path));
  const h = createHash('sha256');
  for await (const chunk of createReadStream(path)) h.update(chunk);
  return h.digest('hex');
}

async function digestFiles(root: string, files: ExportFile[], hashes = new Map<string, string>(), scope?: DigestScope): Promise<string> {
  await readFiles(files, ({ path, size }) => {
    if (hashes.has(path) || (scope && !scope.includes(path))) return;
    return contentHash(join(root, path), size).then((sum) => { hashes.set(path, sum); });
  });

  // Only the reads can run in parallel. Signed releases depend on this exact order.
  const h = createHash('sha256');
  for (const f of files) {
    if (scope && !scope.includes(f.path)) continue;
    const path = scope?.prefix ? f.path.slice(scope.prefix.length) : f.path;
    h.update(`${path}\0${hashes.get(f.path)}\n`);
  }
  return `sha256:${h.digest('hex')}`;
}

export function formatBytes(n: number): string {
  if (n < 1000) return `${n} B`;
  if (n < 1e6) return `${(n / 1e3).toFixed(1)} kB`;
  return `${(n / 1e6).toFixed(2)} MB`;
}
