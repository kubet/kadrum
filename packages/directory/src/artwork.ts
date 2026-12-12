import { readFile, realpath, stat } from 'node:fs/promises';
import { extname, join, sep } from 'node:path';
import type { Creation } from './store.js';

const imageExts = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.svg', '.ico'];
const base = new URL('http://export.invalid/');

// Resolve only files inside the stored export; never fetch a publisher's URL.
function localPath(value: unknown, from = base) {
  if (typeof value !== 'string' || !value || /^\s*(?:[a-z][a-z\d+.-]*:|\/\/)|\\/i.test(value)) return;
  try {
    const url = new URL(value, from);
    const parts = url.pathname.slice(1).split('/').map(decodeURIComponent);
    if (url.origin === base.origin && parts.every((p) => p && !p.startsWith('.') && !/[\\/\x00]/.test(p))) return parts.join('/');
  } catch { /* Invalid URL or URL encoding. */ }
}

async function existingFile(root: string, path: string) {
  const full = await realpath(join(root, path)).catch(() => null);
  return full?.startsWith(root + sep) && (await stat(full).catch(() => null))?.isFile() ? full : null;
}

async function json(root: string, path: string) {
  const file = await existingFile(root, path);
  if (!file) return;
  const data: unknown = await readFile(file, 'utf8').then(JSON.parse).catch(() => undefined);
  if (data && typeof data === 'object' && !Array.isArray(data)) return data as Record<string, unknown>;
}

async function findIcon(dir: string) {
  const root = await realpath(dir).catch(() => null);
  if (!root) return;
  const icon = async (value: unknown, from = base) => {
    const path = localPath(value, from);
    if (path && imageExts.includes(extname(path).toLowerCase()) && await existingFile(root, path)) {
      return path.split('/').map(encodeURIComponent).join('/');
    }
  };
  const firstIcon = async (manifest: Record<string, unknown> | undefined, from = base) => {
    const icons = Array.isArray(manifest?.icons) ? manifest.icons.map((i: unknown) =>
      i && typeof i === 'object' && 'src' in i ? i.src : undefined) : [];
    for (const candidate of [manifest?.['x-icon'], manifest?.icon, ...icons]) {
      const src = await icon(candidate, from);
      if (src) return src;
    }
  };
  const kadrum = await json(root, 'kadrum.json');
  const presentation = kadrum?.presentation;
  const declared = await firstIcon(kadrum) ?? await icon(presentation && typeof presentation === 'object' && 'icon' in presentation ? presentation.icon : undefined);
  if (declared) return declared;
  for (const path of new Set([localPath(kadrum?.['x-manifest'] ?? kadrum?.manifest), 'manifest.webmanifest', 'site.webmanifest', 'manifest.json'])) {
    if (!path) continue;
    const src = await firstIcon(await json(root, path), new URL(path.split('/').map(encodeURIComponent).join('/'), base));
    if (src) return src;
  }
  return await icon('favicon.ico');
}

/** Each release's export is immutable, including whether it has artwork. */
export function buildArtwork(dataDir: string, origin: string) {
  const cache = new Map<string, Promise<string | undefined>>();
  return (c: Creation) => {
    const release = c.kind === 'build' && c.releases.at(-1);
    if (!release || release.screenshots?.length) return;
    const key = release.digest.replace(':', '-');
    let url = cache.get(key);
    if (!url) {
      url = findIcon(join(dataDir, 'builds', key)).then((icon) => icon && `${origin}/${encodeURIComponent(key)}/${icon}`);
      cache.set(key, url);
    }
    return url;
  };
}
