import { connect, type HostTransport, type TimelineEntry } from '@kadrum/host';
import { kadrum, KadrumError, type GameTransport } from '@kadrum/sdk';
import { describe, expect, it, vi } from 'vitest';
import { pair, tick } from '../../../test/memory.js';

function setup(hostOptions: Parameters<typeof connect>[1] = {}, gameOptions: Parameters<typeof kadrum>[0] = {}) {
  const [game, host] = pair<Parameters<GameTransport['send']>[0], Parameters<HostTransport['send']>[0]>();
  const timeline: TimelineEntry[] = [];
  const session = connect(host, { ...hostOptions, onTimeline: (e) => timeline.push(e) });
  const k = kadrum({ ...gameOptions, transport: game });
  return { k, session, timeline };
}

describe('standalone', () => {
  it('resolves immediately without a host and never blocks', async () => {
    const k = kadrum({ transport: null, required: ['storage'] });
    expect(k.mode).toBe('standalone');
    const started = performance.now();
    expect(await k.attached).toBeNull();
    expect(performance.now() - started).toBeLessThan(5);
    expect(k.missing()).toEqual(['storage']);
    k.ready(); // no-op, no throw
  });

  it('rejects capability calls with an explicit error', async () => {
    const k = kadrum({ transport: null });
    await expect(k.call('storage', 'get', 'x')).rejects.toMatchObject({ code: 'no_host' });
  });

  it('gives up attaching after the timeout when framed by a non-Kadrum page', async () => {
    vi.useFakeTimers();
    const k = kadrum({ transport: { send() {}, listen: () => () => {} }, attachTimeoutMs: 1000 });
    vi.advanceTimersByTime(1000);
    expect(await k.attached).toBeNull();
    vi.useRealTimers();
  });
});

describe('with @kadrum/host', () => {
  it('handshakes, grants, and routes calls', async () => {
    const store = new Map<string, unknown>();
    const { k, session } = setup(
      { providers: { storage: { get: (key) => store.get(String(key)) ?? null, set: (key, v) => void store.set(String(key), v) } } },
      { id: 'test.game', optional: ['storage', 'identity'] },
    );
    const host = await k.attached;
    expect(host?.granted).toEqual(['storage']);
    expect(session.game).toMatchObject({ id: 'test.game', granted: ['storage'] });
    await k.call('storage', 'set', 'best', 7);
    expect(await k.call('storage', 'get', 'best')).toBe(7);
    await expect(k.call('identity', 'get')).rejects.toBeInstanceOf(KadrumError);
  });

  it('records the launch timeline', async () => {
    const { k, timeline } = setup();
    await k.attached;
    k.ready();
    k.gameplayStart();
    k.event('score', { score: 3 });
    k.complete();
    await tick();
    expect(timeline.map((e) => e.stage)).toEqual(['launch', 'hello', 'ready', 'gameplay-start', 'event', 'complete']);
  });

  it('reports required capabilities the host lacks', async () => {
    const { k, timeline } = setup({}, { required: ['sessions'] });
    await k.attached;
    await tick();
    expect(k.missing()).toEqual(['sessions']);
    expect(timeline.find((e) => e.stage === 'error')?.data).toMatchObject({ code: 'capability_missing', capabilities: ['sessions'] });
  });

  it('delivers announced controls', async () => {
    const { k, session } = setup({ controls: ['pause'] });
    const paused = vi.fn();
    k.on('pause', paused);
    await k.attached;
    session.control('pause');
    session.control('mute'); // not announced: dropped
    await tick();
    expect(paused).toHaveBeenCalledOnce();
  });

  it('loads lazy providers only when first called', async () => {
    const load = vi.fn(async () => ({ ping: () => 'pong' }));
    const { k } = setup({ providers: { verse: load } }, { optional: ['verse'] });
    await k.attached;
    expect(load).not.toHaveBeenCalled();
    expect(await k.call('verse', 'ping')).toBe('pong');
    expect(await k.call('verse', 'ping')).toBe('pong');
    expect(load).toHaveBeenCalledOnce();
  });
});

describe('robustness', () => {
  const framed = () => {
    let deliver: (m: unknown) => void = () => {};
    const sent: Record<string, unknown>[] = [];
    const transport = { send: (m: unknown) => sent.push(m as Record<string, unknown>), listen: (f: (m: unknown) => void) => ((deliver = f), () => {}) };
    return { transport: transport as unknown as GameTransport, sent, deliver: (m: unknown) => deliver(m) };
  };
  const welcome = (session: unknown, extra: Record<string, unknown> = {}) => ({
    kadrum: 1, type: 'welcome', session, host: { name: 'h', version: '1' }, granted: ['storage'], controls: [], ...extra,
  });

  it('ignores a welcome in another protocol version, or malformed, without throwing', async () => {
    vi.useFakeTimers();
    const t = framed();
    const k = kadrum({ transport: t.transport, attachTimeoutMs: 50 });
    const session = t.sent[0]!.session;
    expect(() => t.deliver({ ...welcome(session), kadrum: 99 })).not.toThrow();
    expect(() => t.deliver({ kadrum: 1, type: 'welcome', session })).not.toThrow();
    expect(() => t.deliver({ kadrum: 1, type: 'welcome', session, host: null, granted: 'x', controls: [] })).not.toThrow();
    t.deliver(welcome(session, { host: {} }));
    t.deliver(welcome(session, { host: { name: 'h', version: 1 } }));
    t.deliver(welcome(session, { controls: ['pause', 'attach'] }));
    vi.advanceTimersByTime(50);
    expect(await k.attached).toBeNull();
    vi.useRealTimers();
  });

  it('does not leave calls waiting on a destroyed transport', async () => {
    const t = framed();
    const k = kadrum({ transport: t.transport });
    t.deliver(welcome(t.sent[0]!.session));
    const call = k.call('storage', 'get', 'best');
    k.destroy();
    await expect(call).rejects.toMatchObject({ code: 'destroyed' });
    expect(k.has('storage')).toBe(false);
    await expect(k.call('storage', 'get', 'best')).rejects.toMatchObject({ code: 'no_host' });
    t.deliver(welcome(t.sent[0]!.session));
    expect(k.host).toBeNull();
    k.ready();
    expect(t.sent.map((m) => m.type)).toEqual(['hello', 'call']);
  });

  it('ignores results and welcomes addressed to an earlier game document', async () => {
    const t = framed();
    const k = kadrum({ transport: t.transport });
    const session = t.sent[0]!.session as string;
    t.deliver(welcome('someone-else'));
    expect(k.host).toBeNull();
    t.deliver(welcome(session));
    expect(k.host?.name).toBe('h');
    const value = k.call('storage', 'get', 'best');
    await tick();
    const call = t.sent.at(-1)!;
    expect(call).toMatchObject({ type: 'call', session, id: 1 });
    t.deliver({ kadrum: 1, type: 'result', session: 'old-document', id: 1, ok: true, value: 'stale' });
    t.deliver({ kadrum: 1, type: 'result', session, id: 1, ok: true, value: 'fresh' });
    expect(await value).toBe('fresh');
  });

  it('uses a different session per instance', () => {
    const a = framed();
    const b = framed();
    kadrum({ transport: a.transport });
    kadrum({ transport: b.transport });
    expect(a.sent[0]!.session).not.toBe(b.sent[0]!.session);
  });
});
