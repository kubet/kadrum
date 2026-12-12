import type { Capability, Control, ErrorInfo, GameMessage, HostMessage, Transport } from '@kadrum/sdk';

/** Protocol versions this host accepts. */
export const SUPPORTED = [1];
const PROTOCOL = 1;
const ALL_CONTROLS: Control[] = ['pause', 'resume', 'mute', 'unmute'];

export type HostTransport = Transport<HostMessage, GameMessage>;

export type Provider = Record<string, (...args: unknown[]) => unknown>;
/** A provider, or a factory that loads one on first use (keeps service adapters out of the initial load). */
export type ProviderSource = Provider | (() => Promise<Provider>);

export type Stage =
  | 'launch'
  | 'hello'
  | 'ready'
  | 'gameplay-start'
  | 'gameplay-stop'
  | 'complete'
  | 'event'
  | 'error'
  | 'rejected';

export interface TimelineEntry {
  stage: Stage;
  /** Milliseconds since launch. */
  t: number;
  data?: unknown;
}

export interface HostOptions {
  name?: string;
  version?: string;
  providers?: Record<Capability, ProviderSource>;
  controls?: Control[];
  onTimeline?: (entry: TimelineEntry) => void;
  now?: () => number;
}

export interface GameInfo {
  sdk: string;
  id?: string;
  required: Capability[];
  optional: Capability[];
  granted: Capability[];
}

export interface Session {
  readonly game: GameInfo | null;
  readonly timeline: readonly TimelineEntry[];
  control(action: Control): void;
  destroy(): void;
}

export function connect(transport: HostTransport, options: HostOptions = {}): Session {
  const now = options.now ?? (() => performance.now());
  const start = now();
  const timeline: TimelineEntry[] = [];
  const providers = options.providers ?? {};
  const loaded = new Map<Capability, Promise<Provider>>();
  const controls = options.controls ?? ALL_CONTROLS;
  let game: GameInfo | null = null;
  // Bumped on every hello: results of calls from an earlier game document are dropped, never delivered to the new one.
  let generation = 0;
  let session: string | undefined;

  const record = (stage: Stage, data?: unknown) => {
    const entry: TimelineEntry = data === undefined ? { stage, t: now() - start } : { stage, t: now() - start, data };
    timeline.push(entry);
    options.onTimeline?.(entry);
  };
  const send = (message: Record<string, unknown>) => transport.send({ kadrum: PROTOCOL, ...message } as HostMessage);
  const reply = (gen: number, message: Record<string, unknown>) => {
    if (gen === generation) send(session === undefined ? message : { ...message, session });
  };

  const provider = (capability: Capability): Promise<Provider> => {
    let p = loaded.get(capability);
    if (!p) {
      const source = providers[capability]!;
      p = typeof source === 'function' ? (source as () => Promise<Provider>)() : Promise.resolve(source);
      loaded.set(capability, p);
    }
    return p;
  };

  const handleCall = async (m: Extract<GameMessage, { type: 'call' }>) => {
    const gen = generation;
    const fail = (error: ErrorInfo) => reply(gen, { type: 'result', id: m.id, ok: false, error });
    if (typeof m.id !== 'number') return;
    if (typeof m.capability !== 'string' || !game?.granted.includes(m.capability)) {
      return fail({ code: 'capability_unavailable', message: `Capability "${String(m.capability)}" was not granted.` });
    }
    try {
      const p = await provider(m.capability);
      const fn = typeof m.method === 'string' && Object.hasOwn(p, m.method) ? p[m.method] : undefined;
      if (typeof fn !== 'function') {
        return fail({ code: 'method_unknown', message: `"${m.capability}" has no method "${String(m.method)}".` });
      }
      const value = await fn(...(Array.isArray(m.args) ? m.args : []));
      reply(gen, value === undefined ? { type: 'result', id: m.id, ok: true } : { type: 'result', id: m.id, ok: true, value });
    } catch (e) {
      fail({ code: 'provider_error', message: e instanceof Error ? e.message : String(e) });
    }
  };

  record('launch');

  const unlisten = transport.listen((message) => {
    if (typeof message !== 'object' || message === null) return;
    const m = message as GameMessage;
    if (typeof m.kadrum !== 'number' || typeof m.type !== 'string') return;

    if (m.type === 'hello') {
      if (!SUPPORTED.includes(m.kadrum)) {
        record('rejected', { protocol: m.kadrum });
        return send({ type: 'reject', reason: 'protocol_unsupported', supported: SUPPORTED, ...(typeof m.session === 'string' ? { session: m.session } : {}) });
      }
      const strings = (v: unknown) => (Array.isArray(v) ? v.filter((c): c is string => typeof c === 'string') : []);
      const required = strings(m.required);
      const optional = strings(m.optional);
      const granted = [...new Set([...required, ...optional])].filter((c) => Object.hasOwn(providers, c));
      generation++;
      session = typeof m.session === 'string' ? m.session : undefined;
      game = { sdk: String(m.sdk), required, optional, granted, ...(typeof m.id === 'string' ? { id: m.id } : {}) };
      record('hello', game);
      return reply(generation, {
        type: 'welcome',
        host: { name: options.name ?? '@kadrum/host', version: options.version ?? '0.1.0' },
        granted,
        controls,
      });
    }

    // Everything else requires a completed handshake, in the negotiated version, from the current game document.
    if (!game || m.kadrum !== PROTOCOL) return;
    if (session !== undefined && 'session' in m && m.session !== undefined && m.session !== session) return;
    switch (m.type) {
      case 'call':
        void handleCall(m);
        return;
      case 'ready':
      case 'gameplay-start':
      case 'gameplay-stop':
        return record(m.type);
      case 'complete':
        return record('complete', m.data);
      case 'event':
        return record('event', { name: String(m.name), data: m.data });
      case 'error':
        return record('error', m.error);
    }
  });

  return {
    get game() {
      return game;
    },
    timeline,
    control(action) {
      if (game && controls.includes(action)) reply(generation, { type: 'control', action });
    },
    destroy: unlisten,
  };
}

export interface MountOptions extends HostOptions {
  src: string;
  title?: string;
  /** iframe sandbox. Serve games from a different origin than the host: same-origin + scripts can lift the sandbox. */
  sandbox?: string;
  allow?: string;
}

/** Embed a game in an iframe and connect to it. The listener is attached before the frame starts loading. */
export function mount(container: HTMLElement, options: MountOptions): Session & { iframe: HTMLIFrameElement } {
  const iframe = document.createElement('iframe');
  iframe.title = options.title ?? 'Game';
  iframe.setAttribute('sandbox', options.sandbox ?? 'allow-scripts allow-same-origin allow-pointer-lock allow-forms');
  iframe.allow = options.allow ?? 'fullscreen; gamepad; autoplay';
  const url = new URL(options.src, location.href);
  const targetOrigin = url.origin === 'null' ? '*' : url.origin;

  const transport: HostTransport = {
    send: (message) => iframe.contentWindow?.postMessage(message, targetOrigin),
    listen(handler) {
      const onMessage = (e: MessageEvent) => {
        if (e.source === iframe.contentWindow && (targetOrigin === '*' || e.origin === targetOrigin)) handler(e.data);
      };
      addEventListener('message', onMessage);
      return () => removeEventListener('message', onMessage);
    },
  };

  const session = connect(transport, options);
  iframe.src = url.href;
  container.append(iframe);
  return {
    iframe,
    get game() {
      return session.game;
    },
    timeline: session.timeline,
    control: session.control,
    destroy() {
      session.destroy();
      iframe.remove();
    },
  };
}
