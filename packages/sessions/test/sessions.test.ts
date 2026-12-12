import { handler, Registry, MAX_DESCRIPTOR_BYTES, sessionsProvider } from '@kadrum/sessions';
import { describe, expect, it, vi } from 'vitest';

const room = { game: 'g', build: 'sha256:aa', compat: '1', provider: 'webrtc', join: 'room-1', slots: { used: 1, max: 4 } };

describe('Registry', () => {
  it('expires leases that are not refreshed', async () => {
    let now = 0;
    const r = new Registry({ now: () => now });
    const lease = await r.advertise(room);
    expect(lease.refreshMs).toBe(15_000);
    now = 30_000;
    await r.refresh(lease.id, lease.token);
    now = 70_000;
    expect(r.list({ game: 'g' })).toHaveLength(1);
    now = 75_001;
    expect(r.list({ game: 'g' })).toHaveLength(0);
  });

  it('lists only compatible, non-full sessions', async () => {
    const r = new Registry();
    await r.advertise(room);
    await r.advertise({ ...room, compat: '2' });
    const full = await r.advertise({ ...room, join: 'room-3' });
    await r.refresh(full.id, full.token, { used: 4, max: 4 });
    expect(r.list({ game: 'g', compat: '1' }).map((s) => s.join)).toEqual(['room-1']);
  });

  it('requires the lease token to change a session', async () => {
    const r = new Registry();
    const lease = await r.advertise(room);
    await expect(r.withdraw(lease.id, 'wrong')).rejects.toThrow(/Token/);
    await r.withdraw(lease.id, lease.token);
    expect(r.get(lease.id)).toBeNull();
  });

  it('rejects oversized descriptors', async () => {
    const r = new Registry();
    await expect(r.advertise({ ...room, meta: { pad: 'x'.repeat(MAX_DESCRIPTOR_BYTES) } })).rejects.toThrow(/exceeds/);
  });

  it('counts only the descriptor against the size limit when slots change', async () => {
    const r = new Registry();
    const descriptor = { ...room, meta: { pad: '' } };
    descriptor.meta.pad = 'x'.repeat(MAX_DESCRIPTOR_BYTES - JSON.stringify(descriptor).length);
    const { id, token } = await r.advertise(descriptor);
    await r.refresh(id, token, { used: 2, max: 4 });
    expect(r.get(id)?.slots).toEqual({ used: 2, max: 4 });
    await expect(r.refresh(id, token, { used: 2, max: 10 })).rejects.toMatchObject({ code: 'too_large' });
  });

  it('does not extend a lease on a rejected slot change', async () => {
    let now = 0;
    const r = new Registry({ now: () => now });
    const { id, token, expiresAt } = await r.advertise(room);
    now = expiresAt - 1;
    await expect(r.refresh(id, token, { used: -1, max: 4 })).rejects.toMatchObject({ code: 'invalid' });
    now = expiresAt;
    expect(r.get(id)).toBeNull();
  });

  it('round-trips through a snapshot', async () => {
    const a = new Registry();
    const lease = await a.advertise(room);
    const snapshot = JSON.stringify(a.snapshot());
    expect(snapshot).not.toContain(lease.token);
    const b = new Registry();
    b.restore(JSON.parse(snapshot));
    expect(b.get(lease.id)?.join).toBe('room-1');
    await b.refresh(lease.id, lease.token); // the owner keeps control after a restore
  });
});

describe('handler', () => {
  it('speaks the HTTP interface', async () => {
    const h = handler(new Registry());
    const req = (method: string, path: string, body?: unknown, token?: string) =>
      h(new Request(`http://x/sessions${path}`, { method, ...(body ? { body: JSON.stringify(body) } : {}), headers: token ? { authorization: `Bearer ${token}` } : {} }));
    const created = await req('POST', '', room);
    expect(created.status).toBe(201);
    const lease = await created.json();
    expect((await (await req('GET', '?game=g&compat=1')).json())[0].join).toBe('room-1');
    expect((await req('POST', `/${lease.id}/refresh`, {}, 'nope')).status).toBe(403);
    expect((await req('POST', `/${lease.id}/refresh`, { slots: { used: 2, max: 4 } }, lease.token)).status).toBe(200);
    expect((await req('DELETE', `/${lease.id}`, undefined, lease.token)).status).toBe(204);
    expect((await req('GET', `/${lease.id}`)).status).toBe(404);
    expect((await req('POST', '', { game: 'g' })).status).toBe(400);
  });
});

describe('sessionsProvider', () => {
  it('replaces a lost lease once and withdraws the replacement after concurrent slot changes', async () => {
    let registry = new Registry();
    const p = sessionsProvider('http://x/s', (url, init) => handler(registry, '/s')(new Request(url, init)));
    const { id } = await p.advertise(room);
    registry = new Registry();
    await Promise.all([p.slots(id, 2, 4), p.slots(id, 3, 4)]);
    expect(registry.list({ game: 'g' })).toMatchObject([{ slots: { used: 3, max: 4 } }]);
    registry = new Registry();
    await Promise.all([p.slots(id, 1, 4), p.withdraw(id)]);
    expect(registry.list({ game: 'g' })).toEqual([]);
  });

  it('keeps the game id and follows the replacement lease’s heartbeat interval', async () => {
    let registry = new Registry();
    const p = sessionsProvider('http://x/s', (url, init) => handler(registry, '/s')(new Request(url, init)));
    const { id } = await p.advertise(room);
    registry = new Registry({ refreshMs: 10 });
    await p.slots(id, 3, 4);
    registry = new Registry({ refreshMs: 10 });
    await vi.waitFor(() => expect(registry.list({ game: room.game })).toHaveLength(1), { timeout: 2000, interval: 5 });
    expect(registry.list({ game: room.game })[0]).toMatchObject({ join: room.join, slots: { used: 3, max: 4 } });
    await p.slots(id, 2, 4);
    expect(registry.list({ game: room.game })[0]!.slots).toEqual({ used: 2, max: 4 });
    await p.withdraw(id);
    expect(registry.list({ game: room.game })).toHaveLength(0);
  });
});
