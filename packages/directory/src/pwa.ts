import { crc32, deflateSync } from 'node:zlib';

export const themeColor = '#f6f5fb';
export const darkThemeColor = '#15131d';

// A pixel K, with all foreground pixels inside the maskable icon's safe circle.
const ink = [87, 50, 201] as const;
const paper = [255, 255, 255] as const;
const glyph = ['10001', '10010', '11100', '10010', '10001'];

function svgIcon() {
  const pixels = glyph.flatMap((row, y) => Array.from(row, (bit, x) => bit === '1' ? `M${x + 5} ${y + 5}h1v1h-1z` : '')).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 15 15"><path fill="#5732c9" d="M0 0h15v15H0z"/><path fill="white" d="${pixels}" shape-rendering="crispEdges"/></svg>`;
}

function pngIcon(size: number) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // bits per channel
  header[9] = 2; // RGB
  const stride = 1 + size * 3;
  const pixels = Buffer.alloc(size * stride); // first byte of each row: no PNG filter
  for (let y = 0; y < size; y++) {
    const row = glyph[Math.floor(y * 15 / size) - 5];
    for (let x = 0; x < size; x++) {
      const color = row?.[Math.floor(x * 15 / size) - 5] === '1' ? paper : ink;
      pixels.set(color, y * stride + 1 + x * 3);
    }
  }
  const chunk = (name: string, data: Buffer) => {
    const result = Buffer.allocUnsafe(data.length + 12);
    result.writeUInt32BE(data.length, 0);
    result.write(name, 4, 'ascii');
    data.copy(result, 8);
    result.writeUInt32BE(crc32(result.subarray(4, -4)), result.length - 4);
    return result;
  };
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header), chunk('IDAT', deflateSync(pixels)), chunk('IEND', Buffer.alloc(0))]);
}

const icons = [192, 512].map((size) => ({ src: `/icon-${size}.png`, sizes: `${size}x${size}`, type: 'image/png', purpose: 'any maskable' }));
const shell = ['/', '/assets/client.js', '/manifest.webmanifest', '/icon.svg', ...icons.map(({ src }) => src)];
const worker = `const CACHE = 'kadrum-directory-shell-v1';
const SHELL = ${JSON.stringify(shell)};
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith('kadrum-directory-shell-') && key !== CACHE)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (!SHELL.includes(url.pathname) && !(request.mode === 'navigate' && url.pathname.startsWith('/c/'))) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const response = await fetch(request);
      if (response.ok && response.type === 'basic' && !response.redirected) {
        await cache.put(url.pathname, response.clone()).catch(() => { /* An uncached response still works online. */ });
      }
      if (response.status < 500) return response;
      return (await cache.match(url.pathname)) || response;
    } catch {
      return (await cache.match(url.pathname)) || new Response('This page is not available offline.', { status: 503 });
    }
  })());
});`;

export function pwaAssets() {
  return new Map<string, { type: string; body: string | Buffer }>([
    ['/manifest.webmanifest', { type: 'application/manifest+json', body: JSON.stringify({
      name: 'Kadrum', short_name: 'Kadrum', id: '/', start_url: '/', display: 'standalone',
      theme_color: themeColor, background_color: themeColor, icons,
    }) }],
    ['/icon.svg', { type: 'image/svg+xml', body: svgIcon() }],
    ['/icon-192.png', { type: 'image/png', body: pngIcon(192) }],
    ['/icon-512.png', { type: 'image/png', body: pngIcon(512) }],
    ['/sw.js', { type: 'text/javascript; charset=utf-8', body: worker }],
  ]);
}
