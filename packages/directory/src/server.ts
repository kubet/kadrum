import { CATEGORIES, check, guarded, listen, MAX_CATEGORIES, MAX_DESCRIPTION, requestPath, sendFile, unpack, verifyRelease, type Category, type SignedRelease } from '@kadrum/cli';
import { handler, Registry } from '@kadrum/sessions';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { join } from 'node:path';
import { buildArtwork } from './artwork.js';
import { metrics } from './metrics.js';
import { apkPage, categoriesPage, creationPage, homePage, isCategory, libraryPage, listingPage, makePage, notFoundPage, type Card } from './pages.js';
import { asset, pwaAssets, type Asset } from './pwa.js';
import { STAGES, Store, type Creation, type Event } from './store.js';
import { CSS } from './style.js';

export interface DirectoryOptions {
  dataDir: string;
  port?: number;
  gamePort?: number;
  /** Interface to listen on. Default 127.0.0.1; use 0.0.0.0 behind a reverse proxy. */
  host?: string;
  /**
   * Public origin of the games server, e.g. https://play.kadrum.dev. Game URLs in pages use it; without it they
   * point at the local games port, which only works on this machine. Must differ from the directory's origin.
   */
  gameOrigin?: string;
  /** When set, adding creations and uploading releases require `Authorization: Bearer <token>`. */
  adminToken?: string;
  /** Upload limit, compressed and uncompressed. Default 250 MB (CrazyGames' total limit). */
  maxUploadBytes?: number;
}

const fail = (status: number, message: string, diagnostics: unknown[] = []) => Object.assign(new Error(message), { status, diagnostics });

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9.-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 64);

/** Adds an exported build (as a new release if the id exists) or an external play URL. */
export async function addCreation(store: Store, input: Record<string, unknown>): Promise<{ creation: Creation; diagnostics: unknown[] }> {
  const signed = input.signed as SignedRelease | undefined;
  if (signed) verifyRelease(signed);
  return saveCreation(store, input, signed);
}

async function saveCreation(store: Store, input: Record<string, unknown>, signed?: SignedRelease) {
  const creator = String(input.creator ?? 'unknown');
  const now = new Date().toISOString();

  if (typeof input.dir === 'string') {
    const r = await check(input.dir);
    if (!r.manifest || !r.digest) throw fail(400, 'Export has no valid kadrum.json.', r.diagnostics);
    const failed = r.diagnostics.filter((x) => x.severity === 'error');
    if (failed.length) {
      throw fail(400, `kadrum check found ${failed.length} error(s): ${failed.slice(0, 3).map((x) => x.code).join(', ')}.`, r.diagnostics);
    }
    const { manifest: m, digest: d } = r;
    const existing = store.creations.get(m.id);
    if (signed) {
      // Ownership is the key: the first signed release claims the name, later ones must come from the same key.
      const rel = signed.release;
      if (rel.name !== m.id) throw fail(400, `Signed name "${rel.name}" is not the manifest id "${m.id}".`);
      if (rel.digest !== d) throw fail(400, `Signed digest ${rel.digest} does not match the uploaded files (${d}).`);
      if (rel.version !== m.version) throw fail(400, 'Signed version does not match the manifest version.');
      if (existing && existing.owner !== rel.key) throw fail(403, `"${m.id}" is owned by another key${existing.owner ? '' : ' (added by the directory admin)'}.`);
      const last = existing?.releases.at(-1)?.signed?.release.seq ?? -1;
      if (rel.seq <= last) throw fail(409, `seq ${rel.seq} is not newer than the last release (${last}): replay or rollback.`);
    } else if (existing?.owner) {
      throw fail(403, `"${m.id}" is owned by a publishing key; only a signed release can update it.`);
    }
    const stored = existing?.releases.some((x) => x.digest === d);
    if (!stored) {
      await store.storeBuild(input.dir, d);
      // A competing upload may have claimed or updated the name during the copy.
      if (store.creations.get(m.id) !== existing) throw fail(409, `"${m.id}" changed during upload.`);
    }
    const warnings = r.diagnostics.filter((x) => x.severity === 'warning').length;
    const creation: Creation = {
      createdAt: existing?.createdAt ?? now,
      releases: existing?.releases ?? [],
      id: m.id,
      name: m.name,
      // The owner's signed release may correct the display name; an unsigned one never changes it.
      creator: !existing || (signed && input.creator !== undefined && creator !== 'unknown') ? creator : existing.creator,
      ...(signed ? { owner: signed.release.key } : {}),
      kind: 'build',
      entry: m.entry,
      sdk: r.sdk,
      input: m.input ?? [],
      ...(m.multiplayer ? { multiplayer: m.multiplayer.compat } : {}),
      ...(m.source?.url ? { source: m.source.url } : {}),
      ...(m.source?.license ? { license: m.source.license } : {}),
      ...(m.remix?.of ? { remixOf: m.remix.of } : {}),
      ...(m.remix?.allowed !== undefined ? { remixAllowed: m.remix.allowed } : {}),
      ...(m.description ? { description: m.description } : {}),
      ...(m.categories ? { categories: m.categories } : {}),
    };
    // Deduplicate files, not signatures: even a re-sign of the same digest advances seq.
    if (signed || !stored) {
      const release = { digest: d, version: m.version, at: now, entry: m.entry, size: r.size, ...(m.screenshots?.length ? { screenshots: m.screenshots } : {}) };
      creation.releases = [...creation.releases, { ...release, check: { ok: r.ok, errors: 0, warnings }, ...(signed ? { signed } : {}) }];
    }
    await store.save(creation);
    return { creation, diagnostics: r.diagnostics };
  }

  if (typeof input.url === 'string' && /^https?:\/\//.test(input.url)) {
    const name = String(input.name ?? new URL(input.url).hostname);
    const id = slug(String(input.id ?? name));
    const { description, categories } = input;
    if (description !== undefined && (typeof description !== 'string' || !description.trim() || description.length > MAX_DESCRIPTION || /[\r\n]/.test(description))) {
      throw fail(400, `"description" must be one line of 1 to ${MAX_DESCRIPTION} characters.`);
    }
    if (
      categories !== undefined &&
      (!Array.isArray(categories) || !categories.length || categories.length > MAX_CATEGORIES || new Set(categories).size !== categories.length ||
        !categories.every((k) => (CATEGORIES as readonly unknown[]).includes(k)))
    ) {
      throw fail(400, `"categories" takes 1 to ${MAX_CATEGORIES} different values of: ${CATEGORIES.join(', ')}.`);
    }
    const health = await probe(input.url);
    const existing = store.creations.get(id);
    if (existing?.owner) throw fail(403, `"${id}" is owned by a publishing key; only a signed release can update it.`);
    const creation: Creation = {
      id,
      name,
      creator,
      kind: 'url',
      url: input.url,
      input: Array.isArray(input.input) ? input.input.map(String) : [],
      releases: [],
      createdAt: existing?.createdAt ?? now,
      health,
      ...(typeof input.source === 'string' ? { source: input.source } : {}),
      ...(typeof input.license === 'string' ? { license: input.license } : {}),
      ...(typeof description === 'string' ? { description } : {}),
      ...(Array.isArray(categories) ? { categories: categories as string[] } : {}),
    };
    await store.save(creation);
    return { creation, diagnostics: [] };
  }
  throw new Error('Pass {"dir": "<export folder>"} or {"url": "https://..."}.');
}

async function probe(url: string): Promise<NonNullable<Creation['health']>> {
  const at = new Date().toISOString();
  try {
    let r = await fetch(url, { method: 'HEAD', redirect: 'follow', signal: AbortSignal.timeout(10_000) });
    if (r.status === 405) r = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(10_000) });
    return { ok: r.ok, status: r.status, checkedAt: at };
  } catch {
    return { ok: false, status: null, checkedAt: at };
  }
}

const readBody = (req: IncomingMessage, limit = 1e6) =>
  new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size <= limit) return void chunks.push(c);
      reject(new Error('body too large'));
      req.destroy();
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });

const send = (res: ServerResponse, status: number, body: string | Buffer | object, type = 'application/json') =>
  res.writeHead(status, { 'content-type': type }).end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));

function sendAsset(req: IncomingMessage, res: ServerResponse, { type, body, etag }: Asset, cacheControl = 'no-cache') {
  const headers = { 'cache-control': cacheControl, etag, 'content-type': type };
  const match = req.headers['if-none-match'];
  if (match === etag || match === '*' || match?.split(',').some((tag) => tag.trim().replace(/^W\//, '') === etag.slice(2))) {
    return res.writeHead(304, headers).end();
  }
  return res.writeHead(200, headers).end(body);
}

export async function startDirectory(options: DirectoryOptions) {
  // Fixed listing routes can share a response. Game details include live sessions.
  const listings = new Map<string, Promise<Asset>>();
  const store = new Store(options.dataDir, () => listings.clear());
  await store.load();
  const registry = new Registry();
  const sessions = handler(registry, '/api/sessions');
  const assets = await pwaAssets(CSS);
  // Games origin. Static files only: nothing a creator uploads ever runs here.
  //   /sha256-<hex>/...  one release, never changes: cached for a year
  //   /<id>/...          the latest release: a stable URL, so installed games (PWA scope) receive updates
  const builds = join(options.dataDir, 'builds');
  const games = createServer(
    guarded(async (req, res) => {
      const path = requestPath(req);
      if (path === null) return void res.writeHead(400, { 'content-type': 'text/plain' }).end('bad request');
      const [, first = '', ...rest] = path.split('/');
      if (/^sha256-[0-9a-f]{64}$/.test(first)) return sendFile(res, builds, path, { 'cache-control': 'public, max-age=31536000, immutable' });
      const c = store.creations.get(first);
      const latest = c?.kind === 'build' ? c.releases.at(-1) : undefined;
      if (!latest) return void res.writeHead(404, { 'content-type': 'text/plain' }).end('not found');
      if (!rest.length) return void res.writeHead(301, { location: `/${encodeURIComponent(first)}/` }).end();
      const headers = { 'cache-control': 'no-cache', 'x-kadrum-build': latest.digest };
      // Keep relative assets and manifest scope correct for entries in a subdirectory.
      const entry = latest.entry ?? c?.entry;
      if (rest.length === 1 && !rest[0] && entry && entry !== 'index.html') {
        const search = new URL(req.url!, 'http://x').search;
        const location = `/${encodeURIComponent(first)}/${entry.split('/').map(encodeURIComponent).join('/')}${search}`;
        return void res.writeHead(302, { ...headers, location }).end();
      }
      return sendFile(res, builds, `/${latest.digest.replace(':', '-')}/${rest.join('/')}`, headers);
    }),
  );
  const gameServer = await listen(games, options.gamePort, options.host);
  const gameOrigin = (options.gameOrigin ?? gameServer.url).replace(/\/$/, '');
  const artwork = buildArtwork(options.dataDir, gameOrigin);

  const html = 'text/html; charset=utf-8';
  const listing = async (path: string, category?: Category) => {
    const list = Array.from(store.creations.values(), (creation): Card => ({ creation, icon: undefined }));
    if (path === '/categories') return asset(html, categoriesPage(list));
    const pending: Promise<void>[] = [];
    for (const card of list) {
      if (category && !card.creation.categories?.includes(category)) continue;
      const icon = artwork(card.creation);
      if (icon) pending.push(icon.then((url) => { card.icon = url; }));
    }
    list.sort((a, b) => b.creation.createdAt.localeCompare(a.creation.createdAt));
    await Promise.all(pending);
    return asset(html, path === '/' ? homePage(list, gameOrigin) : listingPage(list, gameOrigin, category));
  };

  const server = createServer(async (req, res) => {
    const url = URL.parse(req.url ?? '/', 'http://x');
    if (!url) return send(res, 400, 'bad request', 'text/plain');
    const path = url.pathname;
    const get = req.method === 'GET' || req.method === 'HEAD';
    try {
      if (path.startsWith('/api/sessions')) {
        const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await readBody(req, 4096);
        const headers = new Headers();
        for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
        const r = await sessions(new Request(new URL(req.url!, `http://${req.headers.host}`), { method: req.method!, headers, ...(body ? { body: body.toString() } : {}) }));
        res.writeHead(r.status, Object.fromEntries(r.headers)).end(Buffer.from(await r.arrayBuffer()));
        return;
      }
      const named = path.match(/^\/(api\/names\/)?@([A-Za-z0-9_-]{43})\/([a-z0-9.-]+)$/);
      if (get && named) {
        const c = store.creations.get(named[3]!);
        if (!c || c.owner !== named[2]) return send(res, 404, { error: 'not_found' });
        if (!named[1]) return res.writeHead(302, { location: `/c/${encodeURIComponent(c.id)}` }).end();
        return send(res, 200, { address: `@${c.owner}/${c.id}`, releases: c.releases.flatMap((x) => (x.signed ? [x.signed] : [])) });
      }
      if (get && (path === '/library' || path === '/make')) {
        return send(res, 200, path === '/library' ? libraryPage() : makePage(), html);
      }
      if (get && (path === '/' || path === '/games' || path === '/categories' || path.startsWith('/category/'))) {
        const category = path.startsWith('/category/') ? path.slice('/category/'.length) : undefined;
        if (category !== undefined && !isCategory(category)) {
          return send(res, 404, notFoundPage('There is no category by that name.'), html);
        }
        let page = listings.get(path);
        if (!page) {
          page = listing(path, category);
          listings.set(path, page);
          page.catch(() => { if (listings.get(path) === page) listings.delete(path); });
        }
        return sendAsset(req, res, await page);
      }
      if (get && path.startsWith('/c/')) {
        let id: string;
        try {
          id = decodeURIComponent(path.slice(3));
        } catch {
          return send(res, 400, 'bad request', 'text/plain');
        }
        const c = store.creations.get(id);
        if (!c) return send(res, 404, notFoundPage('No game has that address.'), html);
        const remixes = [...store.creations.values()].filter((x) => x.remixOf === c.id);
        const live = c.multiplayer ? registry.list({ game: c.id, compat: c.multiplayer }) : null;
        const icon = await artwork(c);
        return send(res, 200, creationPage(c, gameOrigin, remixes, live, icon), html);
      }
      if (get && path === '/apk') {
        const apkPath = join(options.dataDir, 'kadrum.apk');
        try {
          const buf = await readFile(apkPath);
          const sha256 = createHash('sha256').update(buf).digest('hex');
          return send(res, 200, apkPage({ available: true, bytes: buf.length, sha256 }), html);
        } catch (err) {
          if ((err as NodeJS.ErrnoException).code === 'ENOENT') return send(res, 200, apkPage({ available: false }), html);
          throw err;
        }
      }
      if (get && path === '/kadrum.apk') {
        const apkPath = join(options.dataDir, 'kadrum.apk');
        try {
          const info = await stat(apkPath);
          const etag = `W/"${info.size}-${Math.trunc(info.mtimeMs)}"`;
          const headers = {
            'cache-control': 'no-cache',
            etag,
            'content-type': 'application/vnd.android.package-archive',
            'content-disposition': 'attachment; filename="kadrum.apk"',
            'content-length': String(info.size),
          };
          if (req.headers['if-none-match'] === etag) return void res.writeHead(304, headers).end();
          res.writeHead(200, headers);
          return void res.end(req.method === 'HEAD' ? undefined : await readFile(apkPath));
        } catch (err) {
          if ((err as NodeJS.ErrnoException).code === 'ENOENT') return send(res, 404, 'No Android APK hosted yet.', 'text/plain');
          throw err;
        }
      }
      const file = get && assets.get(path);
      if (file) {
        const cc = path === '/sw.js' ? 'no-cache' : 'public, max-age=300, stale-while-revalidate=86400';
        return sendAsset(req, res, file, cc);
      }
      if (get && (path === '/assets/client.js' || path === '/assets/game.js')) return send(res, 503, 'Directory client unavailable.', 'text/plain');
      if (get && path === '/api/creations') return send(res, 200, [...store.creations.values()]);
      const mm = path.match(/^\/api\/creations\/([^/]+)\/metrics$/);
      if (get && mm) {
        const c = store.creations.get(decodeURIComponent(mm[1]!));
        return c ? send(res, 200, metrics(c, store.events)) : send(res, 404, { error: 'not_found' });
      }
      if (req.method === 'POST' && (path === '/api/creations' || path === '/api/releases') &&
          options.adminToken && req.headers.authorization !== `Bearer ${options.adminToken}`) {
        return send(res, 401, { error: 'unauthorized' });
      }
      if (req.method === 'POST' && path === '/api/creations') {
        try {
          return send(res, 201, await addCreation(store, JSON.parse((await readBody(req)).toString())));
        } catch (e) {
          const err = e as { status?: number; message: string; diagnostics?: unknown[] };
          return send(res, err.status ?? 400, { error: err.message, diagnostics: err.diagnostics ?? [] });
        }
      }
      if (req.method === 'POST' && path === '/api/releases') {
        let signed: SignedRelease;
        try {
          signed = JSON.parse(Buffer.from(String(req.headers['x-kadrum-release'] ?? ''), 'base64url').toString());
          verifyRelease(signed);
        } catch (e) {
          return send(res, 401, { error: `Unsigned or invalid release (${(e as Error).message}). Publish with: kadrum publish <dir> --directory <url>` });
        }
        const limit = options.maxUploadBytes ?? 250e6;
        const tmp = await mkdtemp(join(options.dataDir, 'upload-'));
        try {
          await unpack(await readBody(req, limit), tmp, { maxBytes: limit });
          let creator = 'unknown';
          try {
            creator = decodeURIComponent(String(req.headers['x-kadrum-creator'] ?? 'unknown')).slice(0, 100);
          } catch {}
          return send(res, 201, await saveCreation(store, { dir: tmp, creator }, signed));
        } catch (e) {
          const err = e as { status?: number; message: string; diagnostics?: unknown[] };
          return send(res, err.status ?? 400, { error: err.message, diagnostics: err.diagnostics ?? [] });
        } finally {
          await rm(tmp, { recursive: true, force: true });
        }
      }
      if (req.method === 'POST' && path === '/api/events') {
        const list = JSON.parse((await readBody(req, 64_000)).toString());
        if (!Array.isArray(list)) return send(res, 400, { error: 'expected an array' });
        const valid: Event[] = list.slice(0, 100).filter(
          (e: Partial<Event>) =>
            typeof e?.c === 'string' && store.creations.has(e.c) && typeof e.v === 'string' && STAGES.includes(e.stage as never) && Number.isFinite(e.t),
        ).map((e: Event) => ({
          c: e.c,
          v: e.v.slice(0, 64),
          stage: e.stage,
          t: e.t,
          device: (['desktop', 'mobile', 'tablet'] as const).includes(e.device) ? e.device : 'desktop',
          source: String(e.source ?? 'direct').replace(/[^\w.:-]/g, '').slice(0, 100) || 'direct',
          ...(typeof e.build === 'string' ? { build: e.build.slice(0, 80) } : {}),
        }));
        await store.record(valid);
        return send(res, 202, { accepted: valid.length });
      }
      if (get && path !== '/api' && !path.startsWith('/api/')) return send(res, 404, notFoundPage('There’s no page at this address.'), html);
      send(res, 404, { error: 'not_found' });
    } catch (e) {
      send(res, 500, { error: (e as Error).message });
    }
  });

  const directory = await listen(server, options.port, options.host).catch(async (error) => {
    await gameServer.close();
    throw error;
  });
  const healthTimer = setInterval(async () => {
    for (const c of store.creations.values()) {
      if (c.kind !== 'url' || !c.url) continue;
      const health = await probe(c.url);
      if (store.creations.get(c.id) !== c) continue;
      try {
        await store.save({ ...c, health });
      } catch (error) {
        if (error instanceof Error && 'status' in error && error.status === 409) continue;
        console.error(`Could not save health for ${c.id}:`, error);
      }
    }
  }, 10 * 60_000);
  healthTimer.unref();

  return {
    url: directory.url,
    gameUrl: `${gameOrigin}/`,
    store,
    registry,
    async close() {
      clearInterval(healthTimer);
      await Promise.all([directory.close(), gameServer.close()]);
    },
  };
}
