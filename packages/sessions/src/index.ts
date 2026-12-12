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

/** Stored per session. Only a hash of the owner token: snapshots can be persisted in public state. */
export interface Entry {
  session: Session;
  tokenHash: string;
}

async function hash(token: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)));
  return Array.from(d, (b) => b.toString(16).padStart(2, '0')).join('');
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

  async advertise(descriptor: unknown): Promise<Lease> {
    const d = validateDescriptor(descriptor);
    const id = randomId(9);
    const token = randomId(18);
    const tokenHash = await hash(token);
    const expiresAt = this.now() + this.expiryMs;
    this.entries.set(id, { session: { ...d, id, expiresAt }, tokenHash });
    return { id, token, expiresAt, refreshMs: this.refreshMs };
  }

  async refresh(id: string, token: string, slots?: { used: number; max: number }): Promise<{ expiresAt: number }> {
    const e = await this.owned(id, token);
    if (slots !== undefined) {
      const { id, expiresAt, ...descriptor } = e.session;
      descriptor.slots = slots;
      validateDescriptor(descriptor);
      e.session.slots = slots;
    }
    e.session.expiresAt = this.now() + this.expiryMs;
    return { expiresAt: e.session.expiresAt };
  }

  async update(id: string, token: string, descriptor: unknown): Promise<{ expiresAt: number }> {
    const e = await this.owned(id, token);
    const d = validateDescriptor(descriptor);
    if (d.game !== e.session.game) throw new SessionError('invalid', '"game" cannot change; advertise a new session.');
    e.session = { ...d, id, expiresAt: this.now() + this.expiryMs };
    return { expiresAt: e.session.expiresAt };
  }

  async withdraw(id: string, token: string): Promise<void> {
    await this.owned(id, token);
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

  /** JSON-serializable state for persistence (e.g. a Verse object's public state, capped at 4 MiB). No secrets. */
  snapshot(): Entry[] {
    this.sweep();
    return [...this.entries.values()];
  }

  restore(entries: Entry[]): void {
    this.entries = new Map(entries.map((e) => [e.session.id, e]));
  }

  private async owned(id: string, token: string): Promise<Entry> {
    this.sweep();
    const e = this.entries.get(id);
    if (!e) throw new SessionError('not_found', `Session ${id} not found or expired.`);
    if (e.tokenHash !== (await hash(token))) throw new SessionError('forbidden', 'Token does not match.');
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
      if (!id && request.method === 'POST') return json(201, await registry.advertise(await body()));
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
        return json(200, await registry.refresh(id, token, b.slots));
      }
      if (id && !action && request.method === 'PUT') return json(200, await registry.update(id, token, await body()));
      if (id && !action && request.method === 'DELETE') {
        await registry.withdraw(id, token);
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
 * If the lease is lost (expired during a network outage, registry restarted), the provider advertises the same
 * descriptor again. The id the game got stays valid: it maps to whichever lease is current.
 */
export function sessionsProvider(baseUrl: string, fetchImpl: typeof fetch = fetch) {
  interface Held {
    descriptor: Record<string, unknown>;
    lease: Lease;
    timer?: ReturnType<typeof setInterval>;
    pending?: Promise<void>;
  }
  const held = new Map<string, Held>();
  const base = baseUrl.replace(/\/$/, '');
  const call = async (path: string, init: RequestInit = {}) => {
    const r = await fetchImpl(base + path, { ...init, headers: { 'content-type': 'application/json', ...init.headers } });
    if (r.status === 204) return undefined;
    const body = await r.json();
    if (!r.ok) throw Object.assign(new Error(`${body.error}: ${body.message ?? ''}`.trim()), { status: r.status });
    return body;
  };
  const advertise = (descriptor: unknown): Promise<Lease> => call('', { method: 'POST', body: JSON.stringify(descriptor) });
  const heartbeat = (h: Held) => {
    clearInterval(h.timer);
    h.timer = setInterval(() => { if (!h.pending) void refresh(h); }, h.lease.refreshMs);
  };
  const renew = async (h: Held, slots?: { used: number; max: number }) => {
    try {
      const result = await call(`/${h.lease.id}/refresh`, {
        method: 'POST',
        headers: { authorization: `Bearer ${h.lease.token}` },
        body: JSON.stringify(slots ? { slots } : {}),
      });
      if (slots) h.descriptor.slots = slots;
      return result;
    } catch (e) {
      if ((e as { status?: number }).status !== 404) throw e;
      const descriptor = slots ? { ...h.descriptor, slots } : h.descriptor;
      h.lease = await advertise(descriptor);
      h.descriptor = descriptor;
      heartbeat(h);
      return { expiresAt: h.lease.expiresAt };
    }
  };
  // A lost lease must be replaced once, even when a heartbeat and a slot update overlap.
  const refresh = (h: Held, slots?: { used: number; max: number }) => {
    const result = h.pending ? h.pending.then(() => renew(h, slots)) : renew(h, slots);
    const done = () => { if (h.pending === pending) delete h.pending; };
    const pending = result.then(done, done);
    h.pending = pending;
    return result;
  };
  const find = (id: unknown) => {
    const h = held.get(String(id));
    if (!h) throw new Error('not_found: not advertised from this page');
    return h;
  };
  return {
    async advertise(descriptor: unknown) {
      const lease = await advertise(descriptor);
      const h: Held = { descriptor: { ...(descriptor as Record<string, unknown>) }, lease };
      heartbeat(h);
      held.set(lease.id, h);
      return { id: lease.id, expiresAt: lease.expiresAt };
    },
    async slots(id: unknown, used: unknown, max: unknown) {
      return refresh(find(id), { used: Number(used), max: Number(max) });
    },
    list: (game: unknown, compat?: unknown) =>
      call(`?game=${encodeURIComponent(String(game))}${compat ? `&compat=${encodeURIComponent(String(compat))}` : ''}`),
    get: (id: unknown) => call(`/${encodeURIComponent(String(held.get(String(id))?.lease.id ?? id))}`),
    async withdraw(id: unknown) {
      const h = held.get(String(id));
      if (!h) return;
      held.delete(String(id));
      if (h.pending) await h.pending;
      clearInterval(h.timer);
      await call(`/${h.lease.id}`, { method: 'DELETE', headers: { authorization: `Bearer ${h.lease.token}` } }).catch((e) => {
        if ((e as { status?: number }).status !== 404) throw e;
      });
    },
  };
}
