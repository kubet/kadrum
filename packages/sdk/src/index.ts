import {
  PROTOCOL,
  isMessage,
  isStringArray,
  type Capability,
  type Control,
  type GameMessage,
  type HostMessage,
  type Transport,
} from './protocol.js';

export * from './protocol.js';

const SDK = '@kadrum/sdk 0.1.0';

export type GameTransport = Transport<GameMessage, HostMessage>;

export interface Options {
  /** Game id from kadrum.json. Optional; hosts that loaded the manifest already know it. */
  id?: string;
  /** Capabilities the game cannot run without. Missing ones are reported to the host. */
  required?: Capability[];
  /** Capabilities the game uses when available. */
  optional?: Capability[];
  /** How long `attached` waits for a host before resolving null. Gameplay never waits. Default 1000 ms. */
  attachTimeoutMs?: number;
  /** Override the transport. Default: postMessage to window.parent when framed, none when top-level. */
  transport?: GameTransport | null;
}

export interface Host {
  name: string;
  version: string;
  granted: Capability[];
  controls: Control[];
}

export type Mode = 'standalone' | 'framed';

export class KadrumError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'KadrumError';
    this.code = code;
  }
}

type Listener = (value?: unknown) => void;
type EventName = Control | 'attach';

export interface Kadrum {
  /** 'standalone' when top-level, 'framed' when inside another page. Framed does not imply a Kadrum host. */
  readonly mode: Mode;
  /** The attached host, or null. */
  readonly host: Host | null;
  /** Resolves with the host once attached, or null if none attaches in time. Immediate when standalone. */
  readonly attached: Promise<Host | null>;
  /** Required capabilities the host did not grant. All required capabilities while no host is attached. */
  missing(): Capability[];
  has(capability: Capability): boolean;
  call<T = unknown>(capability: Capability, method: string, ...args: unknown[]): Promise<T>;
  ready(): void;
  gameplayStart(): void;
  gameplayStop(): void;
  complete(data?: unknown): void;
  event(name: string, data?: unknown): void;
  error(error: unknown): void;
  on(event: EventName, listener: Listener): () => void;
  destroy(): void;
}

export function windowTransport(): GameTransport | null {
  if (typeof window === 'undefined' || window.parent === window) return null;
  const parent = window.parent;
  return {
    send: (message) => parent.postMessage(message, '*'),
    listen(handler) {
      const onMessage = (e: MessageEvent) => {
        if (e.source === parent) handler(e.data);
      };
      addEventListener('message', onMessage);
      return () => removeEventListener('message', onMessage);
    },
  };
}

export function kadrum(options: Options = {}): Kadrum {
  const required = options.required ?? [];
  const optional = options.optional ?? [];
  const transport = options.transport === undefined ? windowTransport() : options.transport;
  const listeners = new Map<EventName, Set<Listener>>();
  const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  let host: Host | null = null;
  let nextId = 1;
  // Distinguishes this instance from earlier documents in the same frame: a reloaded game restarts call ids at 1,
  // so results and welcomes are matched on session as well as id.
  const session = Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  let settle: (h: Host | null) => void = () => {};
  let unlisten = () => {};

  const emit = (event: EventName, value?: unknown) => listeners.get(event)?.forEach((fn) => fn(value));
  const send = (message: Record<string, unknown>) => transport?.send({ kadrum: PROTOCOL, ...message } as GameMessage);

  const attached = new Promise<Host | null>((resolve) => {
    settle = resolve;
  });

  const api: Kadrum = {
    mode: transport ? 'framed' : 'standalone',
    get host() {
      return host;
    },
    attached,
    missing: () => required.filter((c) => !host?.granted.includes(c)),
    has: (capability) => !!host?.granted.includes(capability),
    async call<T>(capability: Capability, method: string, ...args: unknown[]): Promise<T> {
      if (!host) await attached;
      if (!host) throw new KadrumError('no_host', `No Kadrum host attached; "${capability}" is unavailable.`);
      if (!host.granted.includes(capability)) {
        throw new KadrumError('capability_unavailable', `Host "${host.name}" did not grant "${capability}".`);
      }
      const id = nextId++;
      return new Promise<T>((resolve, reject) => {
        pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
        send({ type: 'call', session, id, capability, method, args });
      });
    },
    ready: () => send({ type: 'ready' }),
    gameplayStart: () => send({ type: 'gameplay-start' }),
    gameplayStop: () => send({ type: 'gameplay-stop' }),
    complete: (data) => send(data === undefined ? { type: 'complete' } : { type: 'complete', data }),
    event: (name, data) => send(data === undefined ? { type: 'event', name } : { type: 'event', name, data }),
    error(error) {
      const e = error instanceof Error ? error : new Error(String(error));
      send({ type: 'error', error: { code: (e as Partial<KadrumError>).code ?? 'game_error', message: e.message } });
    },
    on(event, listener) {
      const set = listeners.get(event) ?? new Set();
      listeners.set(event, set);
      set.add(listener);
      return () => set.delete(listener);
    },
    destroy() {
      unlisten();
      listeners.clear();
      for (const call of pending.values()) call.reject(new KadrumError('destroyed', 'Kadrum instance destroyed.'));
      pending.clear();
      settle(null);
    },
  };

  // Wired after `api` exists: a synchronous transport may deliver the welcome during `send`.
  if (!transport) {
    settle(null);
  } else {
    const timer = setTimeout(() => settle(null), options.attachTimeoutMs ?? 1000);
    unlisten = transport.listen((message) => {
      if (!isMessage(message)) return;
      const m = message as HostMessage;
      if ('session' in m && m.session !== undefined && m.session !== session) return;
      if (m.type === 'reject') {
        clearTimeout(timer);
        settle(null);
        return;
      }
      if (m.kadrum !== PROTOCOL) return;
      if (m.type === 'welcome') {
        const h = m.host as Partial<Host> | undefined;
        if (!isStringArray(m.granted) || !isStringArray(m.controls) || typeof h !== 'object' || h === null) return;
        host = { name: String(h.name ?? 'unknown'), version: String(h.version ?? ''), granted: m.granted, controls: m.controls as Control[] };
        clearTimeout(timer);
        settle(host);
        const absent = api.missing();
        if (absent.length) {
          send({
            type: 'error',
            error: { code: 'capability_missing', message: `Host did not grant: ${absent.join(', ')}`, capabilities: absent },
          });
        }
        emit('attach', host);
      } else if (m.type === 'result') {
        const call = pending.get(m.id);
        if (!call) return;
        pending.delete(m.id);
        if (m.ok === true) call.resolve(m.value);
        else call.reject(new KadrumError(String(m.error?.code ?? 'provider_error'), String(m.error?.message ?? '')));
      } else if (m.type === 'control' && host?.controls.includes(m.action)) {
        emit(m.action);
      }
    });
    send({ type: 'hello', sdk: SDK, session, ...(options.id ? { id: options.id } : {}), required, optional });
  }

  return api;
}
