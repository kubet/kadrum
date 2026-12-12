/** See spec/sessions.md. */
export const REFRESH_MS = 15_000;
export const EXPIRY_MS = 45_000;
export const MAX_DESCRIPTOR_BYTES = 1024;

export interface Descriptor {
  /** Manifest id. */
  game: string;
  /** Build digest of the advertising client (sha256:...). Informational; compatibility uses `compat`. */
  build: string;
  /** Game-specific multiplayer compatibility version (manifest multiplayer.compat). */
  compat: string;
  /** Transport provider, e.g. "webrtc", "ws", "verse-object". */
  provider: string;
  /** Where to join, in the provider's terms. */
  join: string;
  slots?: { used: number; max: number };
  region?: string;
  meta?: Record<string, string | number | boolean>;
}

export interface Session extends Descriptor {
  id: string;
  expiresAt: number;
}

export interface Lease {
  id: string;
  /** Secret proving ownership; required to refresh, update or withdraw. */
  token: string;
  expiresAt: number;
  refreshMs: number;
}

export class SessionError extends Error {
  constructor(
    readonly code: 'invalid' | 'too_large' | 'not_found' | 'forbidden',
    message: string,
  ) {
    super(message);
  }
}

const STRING_FIELDS = ['game', 'build', 'compat', 'provider', 'join'] as const;

export function validateDescriptor(d: unknown): Descriptor {
  if (typeof d !== 'object' || d === null) throw new SessionError('invalid', 'Descriptor must be an object.');
  const v = d as Record<string, unknown>;
  for (const k of STRING_FIELDS) {
    if (typeof v[k] !== 'string' || v[k] === '') throw new SessionError('invalid', `"${k}" must be a non-empty string.`);
  }
  if (v.slots !== undefined) {
    const s = v.slots as Record<string, unknown>;
    if (!Number.isInteger(s?.used) || !Number.isInteger(s?.max) || (s.used as number) < 0 || (s.max as number) < 1) {
      throw new SessionError('invalid', '"slots" must be { used: int >= 0, max: int >= 1 }.');
    }
  }
  if (new TextEncoder().encode(JSON.stringify(d)).length > MAX_DESCRIPTOR_BYTES) {
    throw new SessionError('too_large', `Descriptor exceeds ${MAX_DESCRIPTOR_BYTES} bytes.`);
  }
  return v as unknown as Descriptor;
}

const randomId = (bytes: number) => {
  const b = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

export interface RegistryOptions {
  now?: () => number;
  refreshMs?: number;
  expiryMs?: number;
}

interface Entry {
  session: Session;
  token: string;
}

/**
 * In-memory lease registry. The full descriptor is sent on advertise and on change;
 * refresh carries only id + token (+ optional slot count), so steady-state traffic stays small.
 */
export class Registry {
  private entries = new Map<string, Entry>();
  private now: () => number;
  readonly refreshMs: number;
  readonly expiryMs: number;

  constructor(options: RegistryOptions = {}) {
    this.now = options.now ?? Date.now;
    this.refreshMs = options.refreshMs ?? REFRESH_MS;
    this.expiryMs = options.expiryMs ?? EXPIRY_MS;
  }

  advertise(descriptor: unknown): Lease {
    const d = validateDescriptor(descriptor);
    const id = randomId(9);
    const token = randomId(18);
    const expiresAt = this.now() + this.expiryMs;
    this.entries.set(id, { session: { ...d, id, expiresAt }, token });
    return { id, token, expiresAt, refreshMs: this.refreshMs };
  }

  refresh(id: string, token: string, slots?: { used: number; max: number }): { expiresAt: number } {
    const e = this.owned(id, token);
    e.session.expiresAt = this.now() + this.expiryMs;
    if (slots) e.session.slots = validateDescriptor({ ...e.session, slots }).slots!;
    return { expiresAt: e.session.expiresAt };
  }

  update(id: string, token: string, descriptor: unknown): { expiresAt: number } {
    const e = this.owned(id, token);
    const d = validateDescriptor(descriptor);
    if (d.game !== e.session.game) throw new SessionError('invalid', '"game" cannot change; advertise a new session.');
    e.session = { ...d, id, expiresAt: this.now() + this.expiryMs };
    return { expiresAt: e.session.expiresAt };
  }

  withdraw(id: string, token: string): void {
    this.owned(id, token);
    this.entries.delete(id);
  }

  get(id: string): Session | null {
    this.sweep();
    return this.entries.get(id)?.session ?? null;
  }

  /** Live sessions for a game; pass `compat` to get only ones this client can join. Full ones are excluded. */
  list(query: { game: string; compat?: string; provider?: string }): Session[] {
    this.sweep();
    const out: Session[] = [];
    for (const { session: s } of this.entries.values()) {
      if (s.game !== query.game) continue;
      if (query.compat !== undefined && s.compat !== query.compat) continue;
      if (query.provider !== undefined && s.provider !== query.provider) continue;
      if (s.slots && s.slots.used >= s.slots.max) continue;
      out.push(s);
    }
    return out;
  }

  sweep(): number {
    const t = this.now();
    let removed = 0;
    for (const [id, e] of this.entries) {
      if (e.session.expiresAt > t) continue;
      this.entries.delete(id);
      removed++;
    }
    return removed;
  }

  /** JSON-serializable state for persistence (e.g. a Verse object's public state, capped at 4 MiB). */
  snapshot(): Entry[] {
    this.sweep();
    return [...this.entries.values()];
  }

  restore(entries: Entry[]): void {
    this.entries = new Map(entries.map((e) => [e.session.id, e]));
  }

  private owned(id: string, token: string): Entry {
    this.sweep();
    const e = this.entries.get(id);
    if (!e) throw new SessionError('not_found', `Session ${id} not found or expired.`);
    if (e.token !== token) throw new SessionError('forbidden', 'Token does not match.');
    return e;
  }
}

const STATUS = { invalid: 400, too_large: 413, not_found: 404, forbidden: 403 } as const;
const json = (status: number, body: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/**
 * HTTP interface, as a fetch handler (runs in Node, workers, or a Verse object's fetch()).
 *   POST   {base}               descriptor          -> 201 Lease
 *   GET    {base}?game=&compat=                     -> 200 Session[]
 *   GET    {base}/:id                               -> 200 Session | 404
 *   POST   {base}/:id/refresh   { slots? }  Bearer  -> 200 { expiresAt }
 *   PUT    {base}/:id           descriptor  Bearer  -> 200 { expiresAt }
 *   DELETE {base}/:id                       Bearer  -> 204
 */
export function handler(registry: Registry, base = '/sessions') {
  return async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    if (!url.pathname.startsWith(base)) return json(404, { error: 'not_found' });
    const [id, action] = url.pathname.slice(base.length).split('/').filter(Boolean);
    const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
    const body = async () => (request.headers.get('content-length') === '0' ? {} : request.json().catch(() => ({})));
    try {
      if (!id && request.method === 'POST') return json(201, registry.advertise(await body()));
      if (!id && request.method === 'GET') {
        const game = url.searchParams.get('game');
        if (!game) return json(400, { error: 'invalid', message: '"game" query parameter is required.' });
        const q: { game: string; compat?: string; provider?: string } = { game };
        for (const k of ['compat', 'provider'] as const) {
          const v = url.searchParams.get(k);
          if (v !== null) q[k] = v;
        }
        return json(200, registry.list(q));
      }
      if (id && !action && request.method === 'GET') {
        const s = registry.get(id);
        return s ? json(200, s) : json(404, { error: 'not_found' });
      }
      if (id && action === 'refresh' && request.method === 'POST') {
        const b = (await body()) as { slots?: { used: number; max: number } };
        return json(200, registry.refresh(id, token, b.slots));
      }
      if (id && !action && request.method === 'PUT') return json(200, registry.update(id, token, await body()));
      if (id && !action && request.method === 'DELETE') {
        registry.withdraw(id, token);
        return json(204, undefined);
      }
      return json(405, { error: 'method_not_allowed' });
    } catch (e) {
      if (e instanceof SessionError) return json(STATUS[e.code], { error: e.code, message: e.message });
      throw e;
    }
  };
}

/**
 * Host-side `sessions` capability provider backed by a registry URL.
 * Keeps the lease alive while the page is open; the game only advertises, lists and withdraws.
 */
export function sessionsProvider(baseUrl: string, fetchImpl: typeof fetch = fetch) {
  const timers = new Map<string, { token: string; timer: ReturnType<typeof setInterval> }>();
  const call = async (path: string, init: RequestInit = {}) => {
    const r = await fetchImpl(baseUrl.replace(/\/$/, '') + path, { ...init, headers: { 'content-type': 'application/json', ...init.headers } });
    if (r.status === 204) return undefined;
    const body = await r.json();
    if (!r.ok) throw new Error(`${body.error}: ${body.message ?? ''}`.trim());
    return body;
  };
  return {
    async advertise(descriptor: unknown) {
      const lease = (await call('', { method: 'POST', body: JSON.stringify(descriptor) })) as Lease;
      const timer = setInterval(() => {
        call(`/${lease.id}/refresh`, { method: 'POST', headers: { authorization: `Bearer ${lease.token}` }, body: '{}' }).catch(() => {});
      }, lease.refreshMs);
      timers.set(lease.id, { token: lease.token, timer });
      return { id: lease.id, expiresAt: lease.expiresAt };
    },
    async slots(id: unknown, used: unknown, max: unknown) {
      const t = timers.get(String(id));
      if (!t) throw new Error('not_found: not advertised from this page');
      return call(`/${id}/refresh`, { method: 'POST', headers: { authorization: `Bearer ${t.token}` }, body: JSON.stringify({ slots: { used, max } }) });
    },
    list: (game: unknown, compat?: unknown) =>
      call(`?game=${encodeURIComponent(String(game))}${compat ? `&compat=${encodeURIComponent(String(compat))}` : ''}`),
    get: (id: unknown) => call(`/${encodeURIComponent(String(id))}`),
    async withdraw(id: unknown) {
      const t = timers.get(String(id));
      if (!t) return;
      clearInterval(t.timer);
      timers.delete(String(id));
      await call(`/${id}`, { method: 'DELETE', headers: { authorization: `Bearer ${t.token}` } });
    },
  };
}
