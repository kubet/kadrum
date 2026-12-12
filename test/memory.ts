// Two connected transports. Delivery is async and structured-cloned, like postMessage.
type Fn<T> = (m: T) => void;

export function pair<A, B>() {
  const toA = new Set<Fn<B>>();
  const toB = new Set<Fn<A>>();
  const a = {
    send: (m: A) => queueMicrotask(() => toB.forEach((f) => f(structuredClone(m)))),
    listen: (f: Fn<B>) => (toA.add(f), () => void toA.delete(f)),
  };
  const b = {
    send: (m: B) => queueMicrotask(() => toA.forEach((f) => f(structuredClone(m)))),
    listen: (f: Fn<A>) => (toB.add(f), () => void toB.delete(f)),
  };
  return [a, b] as const;
}

export const tick = (n = 5) => new Promise<void>((r) => setTimeout(r, n));
