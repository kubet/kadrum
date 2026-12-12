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
