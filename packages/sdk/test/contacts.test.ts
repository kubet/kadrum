import { expect, test } from 'vitest';
import { mountedMotion, seatTransfer, traversal } from '../src/contacts.js';
import { difference, trace } from './contacts.trace.js';

const body = { x: 0, y: 0, z: .32, yaw: 0 };
const edge = { id: 'rail', x: 0, y: 1.85, z: 0, nx: 0, nz: 1 };
const top = { x: 0, y: edge.y, z: -.48, yaw: 0 };
const probes = { lip: () => edge, crest: () => top, fits: () => true };
const seat = { x: .8, y: 1.1, z: .32, yaw: 0 };
const ride = { seat: () => seat, release: () => body };

test('no edge, missing palm or occupied body volume leaves the free pose alone', () => {
  for (const [options, reason] of [
    [{ lip: () => null }, 'missing-lip'],
    [{ lip: () => ({ ...edge, nz: 0 }) }, 'missing-lip'],
    [{ grip: (at: { x: number }) => at.x < .21 }, 'no-grip'],
    [{ fits: () => false }, 'blocked'],
  ] as const) {
    const rig = traversal({ ...probes, ...options });
    expect(rig.step(.01, body, { action: 'catch' })).toMatchObject({ state: 'free', transition: null, reason, pose: body });
  }
});

test('a signed lookahead sweeps a corner; gaps or excessive turns cannot steal a hold', () => {
  let nx = 0, nz = -1, x = .18;
  const rig = traversal({ ...probes, lip: (_, travel) => travel ? { ...edge, nx, nz, x } : edge });
  const frame = rig.step(.12, body, { action: 'catch' });
  expect(rig.step(.01, frame.pose, { travel: 1 }).reason).toBe('corner');
  x = .37;
  expect(rig.step(.01, frame.pose, { travel: 1 }).reason).toBe('gap');
  nx = 1; nz = 0; x = .18;
  rig.step(.125, frame.pose, { travel: 1 });
  expect(frame.transition).toBe('corner');
  expect(frame.pose.yaw).toBeCloseTo(-Math.PI / 4);
  expect(frame.phase).toBeCloseTo(.5);
  rig.step(.125, frame.pose);
  expect(frame.transition).toBe('hang');
  expect(frame.pose.x).toBeCloseTo(.5);
  expect(frame.contacts.right!.z - frame.contacts.left!.z).toBeCloseTo(-.44);
  expect(rig.step(.1, frame.pose).transition).toBeNull();
});

test.each([30, 60, 120])('a .34 m capsule clears both outside corners at %i Hz', hz => {
  for (const side of [-1, 1]) for (const distance of [.09, .22]) {
    const start = { ...edge, x: -side * distance };
    const rig = traversal({ ...probes, offset: .35,
      lip: (_, travel) => travel ? { ...edge, z: -distance, nx: side, nz: 0 } : start });
    const frame = rig.step(.12, { ...body, x: start.x, z: .35 }, { action: 'catch' });
    for (let i = 0; i < Math.ceil(hz * .25); i++) {
      rig.step(1 / hz, frame.pose, { travel: side });
      const { x, z } = frame.pose;
      const clearance = Math.hypot(Math.max(0, side * x), Math.max(0, z));
      expect(clearance).toBeGreaterThanOrEqual(.35 - 1e-10);
    }
    expect(frame.pose.x).toBeCloseTo(side * .35);
    expect(frame.pose.z).toBeCloseTo(-distance);
  }
});

test('drop suppression expires on simulation time and does not lock a different support', () => {
  const lip = { ...edge };
  const rig = traversal({ ...probes, lip: () => lip });
  rig.step(.12, body, { action: 'catch' });
  rig.step(.01, body, { action: 'drop' });
  expect(rig.step(.31, body, { action: 'catch' }).reason).toBe('drop-delay');
  expect(rig.step(.01, body, { action: 'catch' }).state).toBe('catch');
  rig.step(.01, body, { action: 'drop' });
  lip.id = 'next';
  expect(rig.step(.01, body, { action: 'catch' }).state).toBe('catch');
});

test('a full-radius sweep never crosses the edge below the crest', () => {
  const rig = traversal({ ...probes, offset: .35, fits: at => at.y >= top.y || at.z >= .34 });
  const frame = rig.step(.12, { ...body, z: .35 }, { action: 'catch' });
  rig.step(.01, frame.pose, { action: 'pull' });
  for (let i = 1; i < 56; i++) {
    rig.step(.01, frame.pose);
    expect(frame.reason).toBeNull();
  }
  expect(frame.pose).toEqual(top);
});

test('mount clearance is checked before boarding and a lost approach rewinds to the original owner', () => {
  let clear = false;
  const rig = seatTransfer({ ...ride, canMount: () => clear });
  const frame = rig.step(.01, body, 'mount');
  expect(frame).toMatchObject({ reason: 'blocked-mount', transition: null, pose: body });
  clear = true;
  rig.step(.3, body, 'mount');
  clear = false;
  rig.step(.01, frame.pose);
  expect(frame).toMatchObject({ reason: 'blocked-mount', transition: 'abort', mounted: false });
  expect(rig.step(.29, frame.pose)).toMatchObject({ pose: body, transition: 'free', mounted: false });
});

test('a moving lip carries both hands; falling or replaced support releases in place just once', () => {
  for (const lost of [null, { ...edge, y: -3 }, { ...edge, id: 'other' }]) {
    let support: typeof edge | null = { ...edge };
    const rig = traversal({ ...probes, support: () => support });
    const frame = rig.step(.12, body, { action: 'catch' });
    support.x = .18;
    rig.step(.1, frame.pose);
    expect(frame.contacts.right!.x).toBeCloseTo(.4);
    expect(frame.pose.x).toBeCloseTo(.18);
    const last = { ...frame.pose };
    support = lost;
    expect(rig.step(.01, frame.pose)).toMatchObject({ pose: last, transition: 'free', reason: 'lost-support', contacts: { left: null } });
    expect(rig.step(.01, last).transition).toBeNull();
  }
});

test('check the whole landing before committing; late obstruction winds a pull back to hang', () => {
  let clear = false;
  const rig = traversal({ ...probes, fits: p => p.z >= 0 || clear });
  const frame = rig.step(.12, body, { action: 'catch' });
  expect(rig.step(.01, frame.pose, { action: 'pull' })).toMatchObject({ reason: 'blocked-landing', state: 'hang' });
  clear = true;
  rig.step(.21, frame.pose, { action: 'pull' });
  const y = frame.pose.y;
  clear = false;
  rig.step(.01, frame.pose);
  expect(frame.reversing).toBe(true);
  expect(frame.pose.y).toBeLessThan(y);
  rig.step(.2, frame.pose);
  expect(frame.state).toBe('hang');
  expect(frame.contacts.landing).toBeNull();
  expect(rig.step(.01, frame.pose, { action: 'drop' }).transition).toBe('free');
});

test.each([['step', .26, .53], ['mantle', .48, 1.18]] as const)('%s lifts then advances onto a revalidated crest', (action, duration, y) => {
  let clear = false;
  const landing = { ...top, y };
  const rig = traversal({ ...probes, crest: () => clear ? landing : null });
  expect(rig.step(.01, body, { action }).reason).toBe('blocked-landing');
  clear = true;
  const frame = rig.step(duration / 3, body, { action });
  expect(frame.pose.y).toBeGreaterThan(0);
  expect(frame.pose.z).toBe(body.z);
  rig.step(duration * 2 / 3, frame.pose);
  expect(frame.pose).toEqual(landing);
  expect(frame.transition).toBe('free');
});

test('crawl reverses rather than ejecting and stays folded until the ceiling clears', () => {
  const rig = traversal({ ...probes, fits: (p, h) => h <= .8 || p.z >= .31 });
  const frame = rig.step(.24, body, { action: 'crawl' });
  rig.step(.4, frame.pose, { travel: 1 });
  expect(frame.pose.z).toBeCloseTo(-.08);
  expect(rig.step(.1, frame.pose, { action: 'stand' }).reason).toBe('blocked');
  rig.step(.5, frame.pose, { travel: -.8 });
  expect(frame.pose.z).toBeCloseTo(.32);
  rig.step(.24, frame.pose, { action: 'stand' });
  expect(frame.state).toBe('free');
});

test('two blocked exits stay mounted, otherwise try the opposite side and keep checking it', () => {
  let open = false;
  const rig = seatTransfer({ ...ride, mounted: true, release: side => open && side === 1 ? body : null });
  const frame = rig.step(.1, seat, 'dismount');
  expect(frame).toMatchObject({ reason: 'blocked-release', pose: seat, transition: null, mounted: true });
  open = true;
  rig.step(.2, seat, 'dismount');
  expect(frame.contacts.side).toBe(1);
  open = false;
  rig.step(.1, frame.pose);
  expect(frame).toMatchObject({ reason: 'blocked-release', state: 'abort', mounted: true });
  expect(rig.step(.1, frame.pose)).toMatchObject({ pose: seat, transition: 'mounted' });
});

test('abort returns to the moving origin without changing ownership or replaying the edge', () => {
  const origin = { ...body };
  const rig = seatTransfer({ ...ride, origin: () => origin });
  const frame = rig.step(.38, body, 'mount');
  const x = frame.pose.x;
  rig.step(.01, frame.pose, 'abort');
  expect(Math.abs(frame.pose.x - x)).toBeLessThan(.02);
  origin.z += .14;
  rig.step(.37, frame.pose);
  expect(frame).toMatchObject({ pose: origin, mounted: false, transition: 'free' });
  expect(rig.step(.01, frame.pose).transition).toBeNull();
});

test('swept turn, stopping margin, slope and missing surface all prevent unsafe motion', () => {
  const floor = { y: 0, normal: { x: 0, y: 1, z: 0 } };
  let level: typeof floor | null = floor;
  const rig = mountedMotion({ surface: () => level, minUp: .7, margin: 1,
    clearance: (a, b, stop) => b.yaw === a.yaw && stop <= 1.01 });
  const input = { turn: 1, speed: 2 };
  expect(rig.step(.01, body, input)).toMatchObject({ pose: body, reason: 'clearance' });
  input.turn = 0;
  const frame = rig.step(.1, body, input);
  expect(frame.speed).toBe(0);
  expect(frame.pose.z).toBeLessThan(body.z);
  expect(frame.reason).toBe('clearance');
  floor.normal.y = .3;
  expect(rig.step(.01, frame.pose, input).reason).toBe('slope');
  level = null;
  expect(rig.step(.01, frame.pose, input).reason).toBe('lost-support');
});

test('camera follows a height discontinuity gradually, across the yaw seam on the short arc', () => {
  const rig = mountedMotion({ surface: () => ({ y: 1 }), clearance: () => true, height: 2, follow: 8 });
  const frame = rig.step(.01, { ...body, yaw: 3.13 }, { turn: 0, speed: 0 });
  expect(frame.pose.y).toBe(1);
  expect(frame.camera.y).toBeCloseTo(3 - Math.exp(-.08));
  rig.step(.01, { ...body, yaw: -3.13 }, { turn: 0, speed: 0 });
  expect(frame.camera.yaw).toBeGreaterThan(3.13);
  expect(frame.camera.yaw).toBeLessThan(3.14);
});

for (const route of [0, 1] as const) for (const interrupted of [false, true]) {
  test(`route ${route}, interrupted=${interrupted}: 30/60/120 Hz retain contacts and edges with or without bob`, () => {
    const expected = route === 0
      ? interrupted ? 'catch hang corner hang pull hang pull free' : 'catch hang corner hang pull free'
      : interrupted ? 'mount abort free mount mounted dismount abort mounted dismount free' : 'mount mounted dismount free';
    const reference = trace(route, 120, interrupted, false);
    for (const hz of [30, 60, 120]) {
      const normal = trace(route, hz, interrupted, false);
      const reduced = trace(route, hz, interrupted, true);
      for (const result of [normal, reduced]) {
        expect(result.edges.join(' ')).toBe(expected);
        expect(result.bodyStep * hz).toBeLessThan(7);
        expect(result.turn * hz).toBeLessThan(6.4);
        expect(result.cameraStep * hz).toBeLessThan(6);
        expect(result.cameraTurn * hz).toBeLessThan(4.6);
        if (route === 0) {
          expect(result.holdSamples).toBeGreaterThan(.8 * hz);
          expect(result.drift).toBeLessThanOrEqual(.02);
        } else {
          expect(result.handoff).toBeLessThan(1e-8);
          expect(result.lag).toBeGreaterThan(.2);
        }
      }
      const offset = difference(normal, reference);
      expect(offset.body).toBeLessThan(1e-7);
      expect(offset.camera).toBeLessThan(.02);
      expect(offset.timing).toBeLessThan(1 / hz);
      expect(reduced.times).toEqual(normal.times);
      expect(reduced.samples).toEqual(normal.samples);
      if (route === 1) expect(difference(reduced, normal).camera).toBeGreaterThan(.01);
    }
  });
}
