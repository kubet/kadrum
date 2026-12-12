import { spawn } from 'node:child_process';
import { access, appendFile, mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { check } from './check.js';
import { address, identity } from './names.js';
import { pack } from './tar.js';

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
  /** Home directory holding .verse/id. Default: the user's. */
  home?: string;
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
  if (!/^[A-Za-z0-9._-]+$/.test(options.name)) throw new Error(`Invalid Verse app name "${options.name}".`);
  const keyFile = join(options.home ?? homedir(), '.verse', 'id', `${options.name}.txt`);
  if (!(await access(keyFile).then(() => true, () => false))) {
    throw new Error(`No Verse key for "${options.name}" (${keyFile}). Run once: verse init app ${options.name}`);
  }
  const args = ['deploy', dir, ...(options.registry ? ['--registry', options.registry] : [])];
  const out = await exec(options.bin ?? 'verse', args);
  // The address must be the requested app's, not whatever address the output mentions first.
  const addresses = [...out.matchAll(/@[A-Za-z0-9_-]+\/([A-Za-z0-9._-]+)/g)];
  const address = addresses.find((a) => a[1] === options.name)?.[0];
  if (!address) {
    const seen = addresses.map((a) => a[0]).join(', ') || 'none';
    throw new Error(`verse deploy did not report an address for "${options.name}" (saw: ${seen}):\n${out}`);
  }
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

export interface DirectoryOptions {
  /** Base URL of a kadrum-directory server. */
  url: string;
  token?: string;
  /** Display name shown on the listing. Ownership comes from the key, not from this. */
  creator?: string;
  /** Publishing key. Default ~/.kadrum/key.pem, created on first publish. */
  keyFile?: string;
}

/** Uploads an export to a Kadrum directory. The server re-runs `kadrum check` and stores the build by digest. */
export async function publishDirectory(
  dir: string,
  options: DirectoryOptions,
): Promise<{ url: string; address: string; id: string; digest: string; keyCreated: boolean; diagnostics: unknown[] }> {
  const result = await check(dir, ['kadrum']);
  const errors = result.diagnostics.filter((d) => d.severity === 'error');
  if (errors.length || !result.manifest || !result.digest) throw new Error(`kadrum check failed (${errors.length} error(s)); fix them before publishing. Run: kadrum check ${dir}`);
  const me = await identity(options.keyFile);
  const signed = me.sign({ name: result.manifest.id, seq: Date.now(), digest: result.digest, version: result.manifest.version });
  const body = await pack(dir);
  const res = await fetch(new URL('api/releases', options.url.endsWith('/') ? options.url : `${options.url}/`), {
    method: 'POST',
    headers: {
      'content-type': 'application/gzip',
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
      ...(options.creator ? { 'x-kadrum-creator': encodeURIComponent(options.creator) } : {}),
      'x-kadrum-release': Buffer.from(JSON.stringify(signed)).toString('base64url'),
    },
    body,
  });
  const json = (await res.json().catch(() => ({}))) as { error?: string; creation?: { id: string; releases: { digest: string }[] }; diagnostics?: unknown[] };
  if (!res.ok || !json.creation) throw new Error(`Directory refused the upload (${res.status}): ${json.error ?? 'no reason given'}`);
  return {
    url: new URL(`c/${encodeURIComponent(json.creation.id)}`, res.url.replace(/api\/releases$/, '')).href,
    address: address(signed.release),
    keyCreated: me.created,
    id: json.creation.id,
    digest: json.creation.releases.at(-1)!.digest,
    diagnostics: json.diagnostics ?? [],
  };
}
