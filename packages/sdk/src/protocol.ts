/** Host protocol version implemented by this package. See spec/host-protocol.md. */
export const PROTOCOL = 1;

export type Capability = string;
export type Control = 'pause' | 'resume' | 'mute' | 'unmute';

export interface ErrorInfo {
  code: string;
  message: string;
}

/** Messages a game sends to its host. */
export type GameMessage =
  | { kadrum: number; type: 'hello'; sdk: string; session?: string; id?: string; required: Capability[]; optional: Capability[] }
  | { kadrum: number; type: 'ready' }
  | { kadrum: number; type: 'gameplay-start' }
  | { kadrum: number; type: 'gameplay-stop' }
  | { kadrum: number; type: 'complete'; data?: unknown }
  | { kadrum: number; type: 'event'; name: string; data?: unknown }
  | { kadrum: number; type: 'error'; error: ErrorInfo & { capabilities?: Capability[] } }
  | { kadrum: number; type: 'call'; session?: string; id: number; capability: Capability; method: string; args: unknown[] };

/** Messages a host sends to a game. */
export type HostMessage =
  | { kadrum: number; type: 'welcome'; session?: string; host: { name: string; version: string }; granted: Capability[]; controls: Control[] }
  | { kadrum: number; type: 'reject'; session?: string; reason: string; supported: number[] }
  | { kadrum: number; type: 'result'; session?: string; id: number; ok: true; value?: unknown }
  | { kadrum: number; type: 'result'; session?: string; id: number; ok: false; error: ErrorInfo }
  | { kadrum: number; type: 'control'; action: Control };

/** Moves protocol messages between a game and a host. Swappable for tests and non-iframe hosts. */
export interface Transport<Out, In> {
  send(message: Out): void;
  listen(handler: (message: In) => void): () => void;
}

export function isMessage(value: unknown): value is { kadrum: number; type: string } {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { kadrum?: unknown }).kadrum === 'number' &&
    typeof (value as { type?: unknown }).type === 'string'
  );
}

export const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
