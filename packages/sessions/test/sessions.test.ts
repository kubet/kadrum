import { handler, Registry, MAX_DESCRIPTOR_BYTES } from '@kadrum/sessions';
import { describe, expect, it } from 'vitest';

const room = { game: 'g', build: 'sha256:aa', compat: '1', provider: 'webrtc', join: 'room-1', slots: { used: 1, max: 4 } };

describe('Registry', () => {
  it('expires leases that are not refreshed', () => {
    let now = 0;
    const r = new Registry({ now: () => now });
    const lease = r.advertise(room);
    expect(lease.refreshMs).toBe(15_000);
    now = 30_000;
    r.refresh(lease.id, lease.token);
    now = 70_000;
    expect(r.list({ game: 'g' })).toHaveLength(1);
    now = 75_001;
    expect(r.list({ game: 'g' })).toHaveLength(0);
  });

  it('lists only compatible, non-full sessions', () => {
    const r = new Registry();
    r.advertise(room);
    r.advertise({ ...room, compat: '2' });
    const full = r.advertise({ ...room, join: 'room-3' });
    r.refresh(full.id, full.token, { used: 4, max: 4 });
    expect(r.list({ game: 'g', compat: '1' }).map((s) => s.join)).toEqual(['room-1']);
  });

  it('requires the lease token to change a session', () => {
    const r = new Registry();
    const lease = r.advertise(room);
    expect(() => r.withdraw(lease.id, 'wrong')).toThrow(/Token/);
    r.withdraw(lease.id, lease.token);
    expect(r.get(lease.id)).toBeNull();
  });

  it('rejects oversized descriptors', () => {
    const r = new Registry();
    expect(() => r.advertise({ ...room, meta: { pad: 'x'.repeat(MAX_DESCRIPTOR_BYTES) } })).toThrow(/exceeds/);
  });

  it('round-trips through a snapshot', () => {
    const a = new Registry();
    const lease = a.advertise(room);
    const b = new Registry();
    b.restore(JSON.parse(JSON.stringify(a.snapshot())));
    expect(b.get(lease.id)?.join).toBe('room-1');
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
