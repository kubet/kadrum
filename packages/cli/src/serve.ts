import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize, sep } from 'node:path';

export const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.webm': 'video/webm',
  '.mp4': 'video/mp4',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml',
};

export interface Served {
  url: string;
  server: Server;
  close(): Promise<void>;
}

/**
 * Serves `path` (decoded, starting with "/") from inside `root`: index.html for folders, 404 for anything missing,
 * 403 for paths that escape `root`. `headers` override the default `cache-control: no-store`.
 */
export async function sendFile(res: ServerResponse, root: string, path: string, headers: Record<string, string> = {}): Promise<void> {
  const base = normalize(root);
  let file = normalize(join(base, path));
  if (file !== base && !file.startsWith(base + sep)) return void res.writeHead(403).end();
  const s = await stat(file).catch(() => null);
  if (s?.isDirectory()) file = join(file, 'index.html');
  const f = s?.isDirectory() ? await stat(file).catch(() => null) : s;
  if (!f?.isFile()) return void res.writeHead(404, { 'content-type': 'text/plain' }).end('not found');
  res.writeHead(200, {
    'content-type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream',
    'content-length': f.size,
    'cache-control': 'no-store',
    ...headers,
  });
  createReadStream(file)
    .on('error', () => res.destroy())
    .pipe(res);
}

/** Decoded request path, or null for a malformed URL (answer 400). */
export function requestPath(req: IncomingMessage): string | null {
  try {
    const p = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
    return p.includes('\0') ? null : p;
  } catch {
    return null;
  }
}

/** Runs an async request handler; a thrown error becomes a 500 instead of an unhandled rejection. */
export const guarded = (fn: (req: IncomingMessage, res: ServerResponse) => Promise<void>) => (req: IncomingMessage, res: ServerResponse) => {
  fn(req, res).catch(() => {
    if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain' });
    res.end();
  });
};

/**
 * Static file server with correct MIME types. No directory listings, no SPA fallback: a 404 stays a 404.
 * `prefix` mounts the folder under a sub-path (e.g. "/game/"), the way portals and directories serve builds.
 */
export function serve(root: string, port = 0, headers: Record<string, string> = {}, prefix = '/', host = '127.0.0.1'): Promise<Served> {
  const server = createServer(
    guarded(async (req, res) => {
      const full = requestPath(req);
      if (full === null) return void res.writeHead(400, { 'content-type': 'text/plain' }).end('bad request');
      if (!full.startsWith(prefix)) return void res.writeHead(404, { 'content-type': 'text/plain' }).end('not found');
      await sendFile(res, root, '/' + full.slice(prefix.length), headers);
    }),
  );
  return new Promise((resolve) => {
    server.listen(port, host, () => {
      const { port: p } = server.address() as AddressInfo;
      resolve({ url: `http://127.0.0.1:${p}${prefix}`, server, close: () => new Promise((r) => server.close(() => r())) });
    });
  });
}
