import { expect, test } from 'vitest';
import { character, firstPerson, thirdPerson } from '../src/rigs.js';

const forward = { x: 0, y: 1 }, still = { x: 0, y: 0 };
const origin = { x: 0, y: 0, z: 0, yaw: Math.PI / 2 };

test('diagonals respect the speed cap and turns take the short arc across north', () => {
  const body = character({ run: 4, turnRate: 1, acceleration: 10, brake: 15 });
  body.yaw = Math.PI - .04;
  body.step(.1, forward, -Math.PI + .4);
  expect(body.yaw).toBeCloseTo(Math.PI + .06);
  expect(body.speed).toBeCloseTo(1);
  body.step(1, { x: 1, y: 1 }, Math.PI / 4);
  expect(body.vx).toBeCloseTo(4);
  expect(body.vz).toBeCloseTo(0);
  body.step(.1, still, 0);
  expect(body.speed).toBeCloseTo(2.5);
  body.step(1, still, 0);
  expect(body.speed).toBe(0);
});

test('free orbit owns the camera until travel resumes after idle, with independent pitch limits', () => {
  const c = thirdPerson({ idle: 1, recenter: 1 });
  c.step(.1, origin, { x: -.3, y: 2 }, { moving: true, indoor: true });
  expect(c.pitch).toBe(.88);
  c.step(.9, origin, still, { moving: true });
  expect(c.pitch).toBe(.65);
  c.step(2, origin);
  expect(c.yaw).toBeCloseTo(-.3);
  c.step(.1, origin, still, { moving: true });
  expect(c.yaw).toBeCloseTo(-.2);
  for (let i = 0; i < 80; i++) c.step(.02, origin, still, { lock: { x: -3, z: 0, y: 1.48 } });
  expect(c.yaw).toBeCloseTo(-Math.PI / 2);
  expect(c.x).toBeGreaterThan(5);
});

test('acquiring a target and crossing a doorway ease the view instead of jumping to the next arm or pitch', () => {
  const c = thirdPerson({ arm: 4, shoulder: 0, pitch: 0 });
  c.step(0, origin);
  const lock = { x: 0, y: 1.48, z: -6 };
  c.step(1 / 60, origin, still, { lock });
  expect(c.distance).toBeGreaterThan(4);
  expect(c.distance).toBeLessThan(4.1);
  c.step(1, origin, still, { lock });
  expect(c.distance).toBeCloseTo(5.25);
  c.step(1 / 60, origin, { x: 0, y: -2 }, { indoor: true });
  expect(c.distance).toBeGreaterThan(5.15);
  c.step(1, origin, still, { indoor: true });
  expect(c.distance).toBeCloseTo(3.14);
  c.step(1 / 60, origin);
  expect(c.pitch).toBeLessThan(-.72);
  expect(c.distance).toBeLessThan(3.24);
  c.step(1, origin);
  expect(c.pitch).toBeCloseTo(-.55);
  expect(c.distance).toBeCloseTo(4);
});

test('arm clears a closing door immediately, returns monotonically and never traces from inside a corner', () => {
  let wall = Infinity;
  const c = thirdPerson({ arm: 5, shoulder: 0, pitch: 0, clearance: .25, raycast(a) { expect(a.x).toBe(2); return wall; } });
  const subject = { ...origin, x: 2 };
  c.step(.016, subject);
  expect(c.z).toBe(5);
  wall = 1.25;
  c.step(.016, subject);
  expect(c.z).toBeCloseTo(1);
  wall = Infinity;
  for (let i = 0; i < 40; i++) {
    const before = c.z;
    c.step(.025, subject);
    expect(c.z).toBeGreaterThan(before);
    expect(c.z).toBeLessThan(5);
  }
  expect(c.z).toBeCloseTo(5, 1);
});

test('spring settling is independent of refresh rate', () => {
  const track = (hz: number) => {
    const c = thirdPerson(); c.step(0, origin);
    for (let i = 0; i < hz / 4; i++) c.step(1 / hz, { ...origin, y: 3 });
    return c.y;
  };
  expect(track(24)).toBeCloseTo(track(120), 9);
});

test('walk eye follows slopes, stops bobbing against a wall and never walks up the view vector', () => {
  const c = firstPerson({ height: 1.8, collide(next) { next.x = Math.min(next.x, 1); next.y = 2 * next.x; } });
  c.step(.1, forward, { x: Math.PI / 2, y: -3 });
  expect(c.pitch).toBe(-1.5);
  expect(c.y).not.toBeCloseTo(c.feet.y + 1.8, 4);
  for (let i = 0; i < 100; i++) c.step(.02, forward);
  expect(c.x).toBe(1);
  expect(c.y).toBeCloseTo(3.8, 6);
  expect(c.z).toBeCloseTo(0);
});
