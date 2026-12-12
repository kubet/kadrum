import { spawn } from 'node:child_process';
import { appendFile, mkdir } from 'node:fs/promises';
import { check } from './check.js';

export interface Release {
  target: 'verse';
  address: string;
  id: string;
  version: string;
  digest: string;
  protocol: number;
  multiplayerCompat: string | null;
  publishedAt: string;
}

export interface VerseOptions {
  /** App name created with `verse init app <name>`; its key lives in ~/.verse/id/<name>.txt. */
  name: string;
  registry?: string;
  /** Path to the verse binary. Default: `verse` on PATH. */
  bin?: string;
}

/**
 * Publishes an export folder with `verse deploy`. Verse stores it by hash under the signed name @<key>/<name>;
 * redeploying updates the same address. The Kadrum release record binds that address to the build digest.
 */
export async function publishVerse(dir: string, options: VerseOptions): Promise<Release> {
  const result = await check(dir, ['kadrum']);
  const errors = result.diagnostics.filter((d) => d.severity === 'error');
  if (errors.length || !result.manifest || !result.digest) {
    throw new Error(`kadrum check failed (${errors.length} error(s)); fix them before publishing. Run: kadrum check ${dir}`);
  }
  const args = ['deploy', dir, ...(options.registry ? ['--registry', options.registry] : [])];
  const out = await exec(options.bin ?? 'verse', args);
  const address = out.match(/@[A-Za-z0-9_-]+\/[A-Za-z0-9._-]+/)?.[0];
  if (!address) throw new Error(`verse deploy finished but printed no @<key>/<name> address:\n${out}`);
  const m = result.manifest;
  const release: Release = {
    target: 'verse',
    address,
    id: m.id,
    version: m.version,
    digest: result.digest,
    protocol: m.kadrum,
    multiplayerCompat: m.multiplayer?.compat ?? null,
    publishedAt: new Date().toISOString(),
  };
  await mkdir('.kadrum', { recursive: true });
  await appendFile('.kadrum/releases.jsonl', JSON.stringify(release) + '\n');
  return release;
}

function exec(bin: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    child.on('error', (e) =>
      reject((e as NodeJS.ErrnoException).code === 'ENOENT' ? new Error(`"${bin}" not found. Build the Verse CLI and run \`verse init app <name>\` first.`) : e),
    );
    child.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`${bin} ${args.join(' ')} exited ${code}:\n${out}`))));
  });
}
