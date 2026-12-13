import type { Pixels } from './png.js';

export type Kind = 'color' | 'normal' | 'mask';

const linear = Float64Array.from({ length: 256 }, (_, i) => {
  const s = i / 255;
  return s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4;
});
const srgb = (v: number) => 255 * (v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055);

/** Integrate each footprint once, including fractional edge texels on odd-size repeats. */
export function fit(image: Pixels, kind: Kind, maxSize: number): Pixels {
  const { width: w, height: h, rgba } = image;
  const scale = maxSize / Math.max(w, h);
  if (scale >= 1) return image;
  if (kind === 'mask') throw new Error('Masks are lossless; remove maxSize or supply a smaller original.');
  const width = Math.max(1, Math.round(w * scale)), height = Math.max(1, Math.round(h * scale));
  const out = new Uint8ClampedArray(width * height * 4);
  for (let y = 0, i = 0; y < height; y++) {
    const top = y * h / height, bottom = (y + 1) * h / height;
    for (let x = 0; x < width; x++, i += 4) {
      const left = x * w / width, right = (x + 1) * w / width;
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = Math.floor(top); sy < bottom; sy++) {
        const dy = Math.min(bottom, sy + 1) - Math.max(top, sy);
        for (let sx = Math.floor(left); sx < right; sx++) {
          const weight = dy * (Math.min(right, sx + 1) - Math.max(left, sx));
          const at = (sy * w + sx) * 4, alpha = rgba[at + 3]! * weight;
          a += alpha;
          if (kind === 'color') {
            r += linear[rgba[at]!]! * alpha;
            g += linear[rgba[at + 1]!]! * alpha;
            b += linear[rgba[at + 2]!]! * alpha;
          } else {
            r += (rgba[at]! - 127.5) * weight;
            g += (rgba[at + 1]! - 127.5) * weight;
            b += (rgba[at + 2]! - 127.5) * weight;
          }
        }
      }
      out[i + 3] = a / ((bottom - top) * (right - left));
      if (kind === 'normal') {
        const length = Math.hypot(r, g, b);
        out[i] = length ? 127.5 * (1 + r / length) : 128;
        out[i + 1] = length ? 127.5 * (1 + g / length) : 128;
        out[i + 2] = length ? 127.5 * (1 + b / length) : 255;
      } else if (a) {
        out[i] = srgb(r / a);
        out[i + 1] = srgb(g / a);
        out[i + 2] = srgb(b / a);
      }
    }
  }
  return { width, height, rgba: new Uint8Array(out.buffer) };
}

/** Extend colour into zero-alpha texels, not into the alpha channel or data maps. */
export function bleed(image: Pixels, repeat: boolean, radius: number) {
  const { width, height, rgba } = image;
  let covered: Uint8Array | undefined;
  for (let i = 3; i < rgba.length; i += 4) {
    if (!rgba[i]) {
      covered = new Uint8Array(width * height);
      break;
    }
  }
  if (!covered) return;
  for (let i = 0; i < covered.length; i++) if (rgba[i * 4 + 3]) covered[i] = 1;
  for (let distance = 1; distance <= radius; distance++) {
    let changed = false;
    for (let i = 0; i < covered.length; i++) {
      if (covered[i]) continue;
      const x = i % width, y = Math.floor(i / width);
      for (let dy = -1; dy <= 1; dy++) {
        const row = repeat ? (y + dy + height) % height : y + dy;
        if (row < 0 || row >= height) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const col = repeat ? (x + dx + width) % width : x + dx;
          if (col < 0 || col >= width) continue;
          const from = row * width + col;
          if (!covered[from] || covered[from]! > distance) continue;
          rgba.copyWithin(i * 4, from * 4, from * 4 + 3);
          covered[i] = distance + 1;
          changed = true;
          break;
        }
        if (covered[i]) break;
      }
    }
    if (!changed) break;
  }
}

export interface Tile extends Pixels {
  id: string;
  x: number;
  y: number;
}

/** Align both shelves and gutters to mip blocks. A full border texel remains at maxMip. */
export function pack(tiles: Tile[], padding: number): Pixels {
  const padded = (n: number) => (Math.ceil(n / padding) + 2) * padding;
  const area = tiles.reduce((sum, t) => sum + padded(t.width) * padded(t.height), 0);
  const target = Math.ceil(Math.sqrt(area) / padding) * padding;
  tiles.sort((a, b) => b.height - a.height || b.width - a.width || (a.id < b.id ? -1 : 1));
  let x = 0, y = 0, width = 0, height = 0;
  for (const tile of tiles) {
    if (x && x + padded(tile.width) > target) {
      x = 0;
      y = height;
    }
    tile.x = x + padding;
    tile.y = y + padding;
    x += padded(tile.width);
    width = Math.max(width, x);
    height = Math.max(height, y + padded(tile.height));
  }
  if (Math.max(width, height) > 8192) throw new Error('Atlas exceeds 8192 px; split the atlas or reduce maxSize.');
  const rgba = new Uint8Array(width * height * 4);
  for (const tile of tiles) {
    const stride = padded(tile.width);
    for (let dy = -padding; dy < padded(tile.height) - padding; dy++) {
      const row = Math.max(0, Math.min(tile.height - 1, dy)) * tile.width * 4;
      const start = ((tile.y + dy) * width + tile.x - padding) * 4;
      rgba.set(tile.rgba.subarray(row, row + tile.width * 4), start + padding * 4);
      for (let dx = 0; dx < padding; dx++) rgba.copyWithin(start + dx * 4, start + padding * 4, start + padding * 4 + 4);
      const end = start + (padding + tile.width) * 4;
      for (let at = end; at < start + stride * 4; at += 4) rgba.copyWithin(at, end - 4, end);
    }
  }
  return { width, height, rgba };
}
