import { execFile } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { Pixels } from './png.js';
import { encodePng } from './pwa.js';

const run = promisify(execFile);
export type Codec = 'png' | 'webp' | 'avif';
export interface Candidate {
  codec: Codec;
  bytes: number;
  quality?: number;
}

/** No probing PATH to change the output: requested encoders must be available. */
export async function encode(image: Pixels, compare: Codec[], scratch: string, quality?: number) {
  const png = encodePng(image.width, image.height, image.rgba);
  const input = join(scratch, 'in.png');
  const candidates: Candidate[] = [{ codec: 'png', bytes: png.length }];
  let body = png, selected = candidates[0]!;
  const lossy = quality !== undefined && image.rgba.every((v, i) => i % 4 !== 3 || v === 255);
  const webp = compare.includes('webp'), avif = compare.includes('avif') && lossy;
  if (webp || avif) await writeFile(input, png);
  async function tryCodec(codec: 'webp' | 'avif', options: string[], q?: number) {
    const output = join(scratch, `out.${codec}`);
    const tool = codec === 'webp' ? 'cwebp' : 'avifenc';
    const args = codec === 'webp' ? ['-quiet', ...options, input, '-o', output] : [...options, input, output];
    await run(tool, args).catch((e: NodeJS.ErrnoException) => {
      if (e.code !== 'ENOENT') throw e;
      throw new Error(`Missing local ${tool}. Remove "${codec}" from compare for a build without it.`);
    });
    const bytes = await readFile(output);
    const candidate = { codec, bytes: bytes.length, ...(q === undefined ? {} : { quality: q }) };
    candidates.push(candidate);
    if (bytes.length < body.length) {
      body = bytes;
      selected = candidate;
    }
  }
  // Preserve RGB under transparent pixels, including packed data and extruded edges.
  if (webp) await tryCodec('webp', ['-lossless', '-exact']);
  if (lossy) {
    if (webp) await tryCodec('webp', ['-q', String(quality), '-sharp_yuv'], quality);
    if (avif) await tryCodec('avif', ['-j', '1', '-y', '444', '--cicp', '1/13/6', '-q', String(quality)], quality);
  }
  return { body, selected, candidates };
}
