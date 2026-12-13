import { inflateSync } from 'node:zlib';

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export type ImageType = 'png' | 'jpeg' | 'webp';

/** Image format from a file's first 12 bytes, or null. */
export function imageType(head: Buffer): ImageType | null {
  if (head.subarray(0, 8).equals(SIGNATURE)) return 'png';
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'jpeg';
  if (head.toString('latin1', 0, 4) === 'RIFF' && head.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}

/** Width and height from a PNG's IHDR chunk (the first 24 bytes are enough), or null. */
export function pngSize(head: Buffer): { width: number; height: number } | null {
  if (head.length < 24 || imageType(head) !== 'png' || head.toString('latin1', 12, 16) !== 'IHDR') return null;
  return { width: head.readUInt32BE(16), height: head.readUInt32BE(20) };
}

/** WebP canvas dimensions from the first 30 bytes. Never decode texture pixels during check. */
export function webpSize(head: Buffer, bytes: number) {
  if (head.length < 25 || imageType(head) !== 'webp' || head.readUInt32LE(4) + 8 !== bytes) return null;
  const size = head.readUInt32LE(16);
  if (20 + size + (size & 1) > bytes) return null;
  switch (head.toString('latin1', 12, 16)) {
    case 'VP8L': {
      if (size < 5 || head[20] !== 0x2f) return null;
      const bits = head.readUInt32LE(21);
      if (bits >>> 29) return null;
      return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
    case 'VP8 ':
      if (size < 10 || head.length < 30 || head.readUIntBE(23, 3) !== 0x9d012a) return null;
      return { width: head.readUInt16LE(26) & 0x3fff, height: head.readUInt16LE(28) & 0x3fff };
    case 'VP8X':
      if (size !== 10 || head.length < 30 || bytes <= 30) return null;
      return { width: head.readUIntLE(24, 3) + 1, height: head.readUIntLE(27, 3) + 1 };
    default:
      return null;
  }
}

export interface Pixels {
  width: number;
  height: number;
  rgba: Uint8Array;
}

const paeth = (a: number, b: number, c: number) => {
  const p = a + b - c;
  const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};

/** Decodes an 8-bit, non-interlaced RGB or RGBA PNG (what Chromium screenshots are) to RGBA. */
export function decodePng(png: Buffer): Pixels {
  const size = pngSize(png);
  if (!size) throw new Error('Not a PNG.');
  const { width, height } = size;
  const [depth, color, , , interlace] = png.subarray(24, 29);
  const channels = color === 6 ? 4 : color === 2 ? 3 : 0;
  if (depth !== 8 || !channels || interlace !== 0) throw new Error(`Unsupported PNG (bit depth ${depth}, colour type ${color}, interlace ${interlace}).`);
  const idat: Buffer[] = [];
  for (let at = 8; at + 8 <= png.length; ) {
    const length = png.readUInt32BE(at);
    const type = png.toString('latin1', at + 4, at + 8);
    if (type === 'IDAT') idat.push(png.subarray(at + 8, at + 8 + length));
    if (type === 'IEND') break;
    at += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const rgba = new Uint8Array(width * height * 4);
  let prev = new Uint8Array(stride);
  let row = new Uint8Array(stride);
  for (let y = 0, at = 0; y < height; y++) {
    const filter = raw[at++]!;
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? row[x - channels]! : 0;
      const b = prev[x]!;
      const c = x >= channels ? prev[x - channels]! : 0;
      const v = raw[at++]!;
      row[x] = filter === 1 ? v + a : filter === 2 ? v + b : filter === 3 ? v + ((a + b) >> 1) : filter === 4 ? v + paeth(a, b, c) : v;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      rgba[o] = row[x * channels]!;
      rgba[o + 1] = row[x * channels + 1]!;
      rgba[o + 2] = row[x * channels + 2]!;
      rgba[o + 3] = channels === 4 ? row[x * channels + 3]! : 255;
    }
    [prev, row] = [row, prev];
  }
  return { width, height, rgba };
}

/**
 * Share of 8x8-pixel cells whose average colour differs noticeably between two images of the same size:
 * 0 for identical frames, near 0 when only a score or a cursor changed.
 */
export function changedFraction(a: Pixels, b: Pixels, cell = 8): number {
  if (a.width !== b.width || a.height !== b.height) return 1;
  const cols = Math.ceil(a.width / cell);
  const rows = Math.ceil(a.height / cell);
  let changed = 0;
  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      let r = 0, g = 0, bl = 0, n = 0;
      for (let y = cy * cell; y < Math.min(a.height, (cy + 1) * cell); y++) {
        for (let x = cx * cell; x < Math.min(a.width, (cx + 1) * cell); x++) {
          const o = (y * a.width + x) * 4;
          r += a.rgba[o]! - b.rgba[o]!;
          g += a.rgba[o + 1]! - b.rgba[o + 1]!;
          bl += a.rgba[o + 2]! - b.rgba[o + 2]!;
          n++;
        }
      }
      // Difference of the cell's mean colour, summed over channels: 48 is about 6% of each channel's range.
      if ((Math.abs(r) + Math.abs(g) + Math.abs(bl)) / n > 48) changed++;
    }
  }
  return changed / (cols * rows);
}
