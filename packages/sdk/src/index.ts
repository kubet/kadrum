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
const CONTROLS: Control[] = ['pause', 'resume', 'mute', 'unmute'];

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

/** Set by `kadrum pwa` for games using grouped offline installation. */
export interface OfflineProgress {
  availableOffline: boolean;
  version?: string;
  bytes?: number;
  totalBytes?: number;
  files?: number;
  totalFiles?: number;
  error?: 'quota' | 'missing' | 'corrupt' | 'offline-miss' | 'network' | 'unsupported' | 'unavailable';
  path?: string;
}

export interface OfflineInstall {
  readonly started: boolean;
  readonly running: boolean;
  readonly progress: OfflineProgress | undefined;
  start(): void;
  pause(): void;
  resume(): void;
  status(): Promise<OfflineProgress>;
  request(group: string): Promise<OfflineProgress>;
}

declare global {
  interface Window { kadrumOffline?: OfflineInstall }
  interface WindowEventMap { 'kadrum:offline': CustomEvent<OfflineProgress> }
}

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

// Host-bridged standard W3C Gamepad fallback for Android TV WebViews & cross-origin iframes
// where navigator.getGamepads() may stay empty or drop HID hat/stick events.
let padBridgeInstalled = false;
function installPadBridge() {
  if (padBridgeInstalled || typeof window === 'undefined' || window.parent === window || typeof navigator === 'undefined') return;
  padBridgeInstalled = true;
  const axes = [0, 0, 0, 0];
  const buttons = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }));
  const virtualPad = {
    id: 'Kadrum Controller (STANDARD GAMEPAD)',
    index: 0,
    connected: true,
    mapping: 'standard' as GamepadMappingType,
    axes,
    buttons,
    timestamp: 0,
    hapticActuators: [],
  } as unknown as Gamepad;
  let lastInputAt = 0;
  let hasBridged = false;
  let currentMask = 0;
  let latchedMask = 0;

  function syncButtons(effectiveMask: number) {
    for (let i = 0; i < 17; i++) {
      const on = ((effectiveMask >>> i) & 1) === 1;
      const b = buttons[i]!;
      b.pressed = on;
      b.touched = on;
      b.value = on ? 1 : 0;
    }
  }

  addEventListener('message', (e: MessageEvent) => {
    if (e.source !== window.parent) return;
    const d = e.data as { kadrum?: number; type?: string; axes?: number[]; mask?: number } | null;
    if (!d || d.kadrum !== PROTOCOL || d.type !== 'pad') return;
    const first = !hasBridged;
    hasBridged = true;
    const a = Array.isArray(d.axes) ? d.axes : [];
    const mask = typeof d.mask === 'number' ? d.mask : 0;
    // Latch rising button edges so even 1ms taps are always seen on the next getGamepads() poll.
    latchedMask |= (mask & ~currentMask);
    currentMask = mask;
    let active = mask !== 0 || latchedMask !== 0;
    for (let i = 0; i < 4; i++) {
      const v = typeof a[i] === 'number' && Number.isFinite(a[i]) ? Math.max(-1, Math.min(1, a[i]!)) : 0;
      axes[i] = v;
      if (Math.abs(v) > 0.12) active = true;
    }
    syncButtons(currentMask | latchedMask);
    (virtualPad as { timestamp: number }).timestamp = performance.now();
    if (active) lastInputAt = performance.now();
    if (first) {
      try { window.dispatchEvent(new Event('gamepadconnected')); } catch { /* Optional */ }
    }
  });

  const orig = typeof navigator.getGamepads === 'function' ? navigator.getGamepads.bind(navigator) : null;
  try {
    Object.defineProperty(navigator, 'getGamepads', {
      configurable: true,
      value() {
        if (hasBridged && performance.now() - lastInputAt < 15000) {
          syncButtons(currentMask | latchedMask);
          latchedMask = 0;
          return [virtualPad, null, null, null];
        }
        let nativePads: (Gamepad | null)[] = [];
        try { nativePads = orig ? Array.from(orig()) : []; } catch { nativePads = []; }
        if (hasBridged && !nativePads.some((p) => p?.connected)) {
          syncButtons(currentMask | latchedMask);
          latchedMask = 0;
          return [virtualPad, null, null, null];
        }
        return nativePads;
      },
    });
  } catch { /* Read-only navigator in locked environments */ }
}

export function kadrum({ required = [], optional = [], transport = windowTransport(), id, attachTimeoutMs = 1000 }: Options = {}): Kadrum {
  installPadBridge();
  const listeners = new Map<EventName, Set<Listener>>();
  const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  let host: Host | null = null;
  let nextId = 1;
  // A reloaded game restarts call ids at 1.
  const session = transport ? Math.random().toString(36).slice(2) + Date.now().toString(36) : '';
  let settle!: (h: Host | null) => void;
  let unlisten: (() => void) | undefined;
  let timer: ReturnType<typeof setTimeout>;

  const emit = (event: EventName, value?: unknown) => listeners.get(event)?.forEach((fn) => fn(value));
  const send = (type: GameMessage['type'], fields?: object) => transport?.send({ kadrum: PROTOCOL, type, ...fields } as GameMessage);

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
      if (!host) throw new KadrumError('no_host', `No host for "${capability}".`);
      if (!host.granted.includes(capability)) {
        throw new KadrumError('capability_unavailable', `Host "${host.name}" did not grant "${capability}".`);
      }
      const id = nextId++;
      return new Promise<T>((resolve, reject) => {
        pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
        send('call', { session, id, capability, method, args });
      });
    },
    ready() {
      send('ready');
      globalThis.dispatchEvent?.(new Event('kadrum:ready'));
    },
    gameplayStart() {
      send('gameplay-start');
      globalThis.dispatchEvent?.(new Event('kadrum:gameplay-start'));
    },
    gameplayStop: () => send('gameplay-stop'),
    complete: (data) => send('complete', data === undefined ? undefined : { data }),
    event: (name, data) => send('event', data === undefined ? { name } : { name, data }),
    error(error) {
      const code = error instanceof Error && 'code' in error ? error.code : undefined;
      const message = error instanceof Error ? error.message : String(error);
      send('error', { error: { code: code ?? 'game_error', message } });
    },
    on(event, listener) {
      const set = listeners.get(event) ?? new Set();
      listeners.set(event, set);
      set.add(listener);
      return () => set.delete(listener);
    },
    destroy() {
      transport = null;
      clearTimeout(timer);
      unlisten?.();
      unlisten = undefined;
      host = null;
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
    timer = setTimeout(() => settle(null), attachTimeoutMs);
    unlisten = transport.listen((m) => {
      if (!transport || !isMessage(m)) return;
      if ('session' in m && m.session !== undefined && m.session !== session) return;
      if (m.type === 'reject') {
        clearTimeout(timer);
        settle(null);
        return;
      }
      if (m.kadrum !== PROTOCOL) return;
      if (m.type === 'welcome') {
        const { host: h, granted, controls } = m;
        if (typeof h?.name !== 'string' || typeof h.version !== 'string' || !isStringArray(granted)) return;
        if (!Array.isArray(controls) || !controls.every((c) => CONTROLS.includes(c))) return;
        host = { name: h.name, version: h.version, granted, controls };
        clearTimeout(timer);
        settle(host);
        const absent = api.missing();
        if (absent.length) {
          send('error', {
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
    send('hello', { sdk: SDK, session, ...(id ? { id } : {}), required, optional });
  }

  return api;
}
