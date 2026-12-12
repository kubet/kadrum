import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, posix } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { listFiles } from './files.js';

// Minimal ustar: regular files only. Enough to move an export folder between `kadrum publish` and a directory.

const BLOCK = 512;

function header(path: string, size: number): Buffer {
  const h = Buffer.alloc(BLOCK);
  let name = path;
  let prefix = '';
  if (Buffer.byteLength(name) > 100) {
    const cut = path.lastIndexOf('/', 155);
    if (cut <= 0 || Buffer.byteLength(path.slice(cut + 1)) > 100) throw new Error(`Path too long for tar: ${path}`);
    prefix = path.slice(0, cut);
    name = path.slice(cut + 1);
  }
  const field = (value: string, offset: number, length: number) => h.write(value, offset, length, 'utf8');
  const octal = (value: number, offset: number, length: number) => field(value.toString(8).padStart(length - 1, '0') + '\0', offset, length);
  field(name, 0, 100);
  octal(0o644, 100, 8);
  octal(0, 108, 8);
  octal(0, 116, 8);
  octal(size, 124, 12);
  octal(0, 136, 12);
  field('        ', 148, 8);
  field('0', 156, 1);
  field('ustar\0', 257, 6);
  field('00', 263, 2);
  field(prefix, 345, 155);
  let sum = 0;
  for (const b of h) sum += b;
  field(sum.toString(8).padStart(6, '0') + '\0 ', 148, 8);
  return h;
}

/** tar.gz of an export folder (same file set as `kadrum digest`). */
export async function pack(dir: string): Promise<Buffer> {
  const parts: Buffer[] = [];
  for (const f of await listFiles(dir)) {
    const data = await readFile(join(dir, f.path));
    parts.push(header(f.path, data.length), data, Buffer.alloc((BLOCK - (data.length % BLOCK)) % BLOCK));
  }
  parts.push(Buffer.alloc(BLOCK * 2));
  return gzipSync(Buffer.concat(parts), { level: 9 });
}

export interface UnpackLimits {
  maxBytes?: number;
  maxFiles?: number;
}

/**
 * Extracts a tar.gz into `dir`. Rejects absolute paths, `..`, links and devices; skips pax headers and
 * macOS AppleDouble files. Limits apply to the uncompressed size.
 */
export async function unpack(archive: Buffer, dir: string, limits: UnpackLimits = {}): Promise<string[]> {
  const maxBytes = limits.maxBytes ?? 250e6;
  const maxFiles = limits.maxFiles ?? 10_000;
  const tar = gunzipSync(archive, { maxOutputLength: maxBytes + BLOCK * (maxFiles + 2) * 2 });
  const written: string[] = [];
  let total = 0;
  for (let at = 0; at + BLOCK <= tar.length; ) {
    const h = tar.subarray(at, at + BLOCK);
    if (h.every((b) => b === 0)) break;
    const str = (offset: number, length: number) => h.subarray(offset, offset + length).toString('utf8').replace(/\0.*$/s, '');
    const size = parseInt(str(124, 12).trim() || '0', 8);
    const type = str(156, 1) || '0';
    const prefix = h.subarray(257, 262).toString() === 'ustar' ? str(345, 155) : '';
    const path = posix.normalize((prefix ? `${prefix}/` : '') + str(0, 100)).replace(/^\.\//, '');
    const body = at + BLOCK;
    at = body + Math.ceil(size / BLOCK) * BLOCK;
    if (!Number.isFinite(size) || size < 0 || body + size > tar.length) throw new Error('Corrupt archive.');
    if (type === '5' || type === 'x' || type === 'g') continue;
    if (type !== '0') throw new Error(`Unsupported entry type "${type}" for ${path}: only regular files are accepted.`);
    if (path.startsWith('/') || path === '..' || path.startsWith('../') || path.includes('/../')) throw new Error(`Unsafe path in archive: ${path}`);
    if (posix.basename(path).startsWith('._')) continue;
    total += size;
    if (total > maxBytes) throw new Error(`Archive exceeds ${maxBytes} bytes uncompressed.`);
    if (written.length >= maxFiles) throw new Error(`Archive exceeds ${maxFiles} files.`);
    await mkdir(dirname(join(dir, path)), { recursive: true });
    await writeFile(join(dir, path), tar.subarray(body, body + size));
    written.push(path);
  }
  return written;
}
