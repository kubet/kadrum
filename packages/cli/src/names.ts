import { createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify, type KeyObject } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

// Signed names, the subset of Verse that Kadrum needs: an Ed25519 key owns `@<key>/<name>`; each release is a
// signed record binding that name to a build digest. Anyone holding the records can verify them. See spec/names.md.

export interface ReleaseRecord {
  kadrum: 1;
  type: 'release';
  /** Ed25519 public key, base64url (43 chars). */
  key: string;
  /** Manifest id. */
  name: string;
  /** Strictly increasing per name: replays and rollbacks are refused. Milliseconds since epoch. */
  seq: number;
  digest: string;
  version: string;
}

export interface SignedRelease {
  release: ReleaseRecord;
  /** Ed25519 signature over `canonical(release)`, base64url. */
  sig: string;
}

export const address = (r: Pick<ReleaseRecord, 'key' | 'name'>) => `@${r.key}/${r.name}`;

/** The exact bytes that are signed: fields in a fixed order. */
export function canonical(r: ReleaseRecord): string {
  return JSON.stringify({ kadrum: r.kadrum, type: r.type, key: r.key, name: r.name, seq: r.seq, digest: r.digest, version: r.version });
}

export interface Identity {
  key: string;
  sign(r: Omit<ReleaseRecord, 'key' | 'kadrum' | 'type'>): SignedRelease;
}

export const defaultKeyFile = () => join(homedir(), '.kadrum', 'key.pem');

/** Loads the publishing key, creating it on first use (mode 0600). Back it up: it is the only proof of ownership. */
export async function identity(keyFile = defaultKeyFile()): Promise<Identity & { created: boolean }> {
  let pem = await readFile(keyFile, 'utf8').catch(() => null);
  const created = pem === null;
  if (pem === null) {
    pem = generateKeyPairSync('ed25519').privateKey.export({ format: 'pem', type: 'pkcs8' }).toString();
    await mkdir(dirname(keyFile), { recursive: true, mode: 0o700 });
    await writeFile(keyFile, pem, { mode: 0o600, flag: 'wx' });
  }
  const priv = createPrivateKey(pem);
  const key = (createPublicKey(priv).export({ format: 'jwk' }) as { x: string }).x;
  return {
    key,
    created,
    sign(fields) {
      const release: ReleaseRecord = { kadrum: 1, type: 'release', key, ...fields };
      return { release, sig: sign(null, Buffer.from(canonical(release)), priv).toString('base64url') };
    },
  };
}

const publicKey = (key: string): KeyObject => createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: key }, format: 'jwk' });

/** Checks shape and signature. Returns the record, or throws with the reason. */
export function verifyRelease(value: unknown): ReleaseRecord {
  const s = value as Partial<SignedRelease> | null;
  const r = s?.release as Partial<ReleaseRecord> | undefined;
  if (
    !r ||
    r.kadrum !== 1 ||
    r.type !== 'release' ||
    typeof r.key !== 'string' ||
    !/^[A-Za-z0-9_-]{43}$/.test(r.key) ||
    typeof r.name !== 'string' ||
    !Number.isSafeInteger(r.seq) ||
    typeof r.digest !== 'string' ||
    !/^sha256:[0-9a-f]{64}$/.test(r.digest) ||
    typeof r.version !== 'string' ||
    typeof s?.sig !== 'string'
  ) {
    throw new Error('Malformed signed release.');
  }
  const ok = verify(null, Buffer.from(canonical(r as ReleaseRecord)), publicKey(r.key), Buffer.from(s.sig, 'base64url'));
  if (!ok) throw new Error('Signature does not match the release.');
  return r as ReleaseRecord;
}
