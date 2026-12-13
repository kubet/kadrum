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

test('a change of seat eases the pivot without recentering in reverse or reduced motion', () => {
  const subject = { ...origin, yaw: Math.PI };
  for (const hz of [30, 60, 120]) {
    const c = thirdPerson({ pitch: 0, shoulder: 0 });
    c.step(0, subject);
    const frame = { forward: -1, moving: true, height: 2.25, arm: 6.2, pitch: .2, minPitch: -.3, maxPitch: .3 };
    c.step(1 / hz, subject, still, frame);
    expect(c.y).toBeGreaterThan(1.48);
    expect(c.y).toBeLessThan(1.57);
    c.step(2, subject, still, frame);
    expect(c.y).toBeCloseTo(2.25);
    expect(c.z).toBeCloseTo(6.2);
    frame.forward = 1;
    c.step(1, subject, still, { ...frame, reducedMotion: true });
    expect(c.yaw).toBe(0);
    c.step(1 / hz, subject, still, frame);
    expect(c.yaw).toBeCloseTo(1.35 / hz, 9);
    expect(c.pitch).toBeGreaterThan(0);
    c.step(.1, subject, { x: 0, y: -3 }, frame);
    expect(c.pitch).toBe(-.3);
    c.step(.1, subject, { x: 0, y: 3 }, frame);
    expect(c.pitch).toBe(.3);
  }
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

test('walking eases normalized input and release independently, with a symmetric look limit', () => {
  const c = firstPerson({ run: 3.25, ease: { start: .095, stop: .065 }, pitchLimit: 1.2 });
  c.step(.095, { x: 1, y: 1 }, { x: 0, y: 2 });
  const speed = 3.25 * (1 - Math.exp(-1));
  expect(c.x).toBeCloseTo(speed * .095 / Math.SQRT2, 8);
  expect(c.z).toBeCloseTo(-c.x, 8);
  expect(c.pitch).toBe(1.2);
  const x = c.x;
  c.step(.065, still, { x: 0, y: -3 });
  expect(c.x - x).toBeCloseTo(speed * Math.exp(-1) * .065 / Math.SQRT2, 8);
  expect(c.pitch).toBe(-1.2);
});

test('only the eye eases over stairs; placing the walker resets height and momentum', () => {
  let floor = 2;
  const c = firstPerson({ height: 1.6, groundFollow: 15, bob: 0, collide(next) { next.y = floor; } });
  c.step(1 / 15, forward);
  expect(c.feet.y).toBe(2);
  expect(c.y).toBeCloseTo(1.6 + 2 * (1 - Math.exp(-1)), 8);
  floor = 5;
  c.place({ ...origin, y: floor, pitch: .2 });
  expect(c.y).toBeCloseTo(6.6);
  c.step(.01);
  expect(c.feet).toEqual({ x: 0, y: floor, z: 0 });
  expect(c.y).toBeCloseTo(6.6);
});

test('bob can be disabled mid-stride, stop kills drift and lift, and placement resets stride', () => {
  const c = firstPerson({ height: 1.6, run: 4, acceleration: 40, stride: 4, bob: .018 });
  c.step(1.125, forward);
  expect(c.y).toBeCloseTo(1.618, 6);
  c.bob = 0;
  c.step(.01, forward);
  expect(c.y).toBe(1.6);
  c.bob = .018;
  c.step(.01, forward);
  expect(c.y).toBeGreaterThan(1.61);
  const z = c.z;
  c.stop();
  expect(c.y).toBe(1.6);
  c.step(.01);
  expect(c.z).toBe(z);
  c.place({ ...origin, pitch: 0 });
  c.step(.25, forward);
  expect(c.y).toBeCloseTo(1.6, 8);
});

test('alignment owns the view and feet through the final frame and turns across north by the short arc', () => {
  let contacts = 0;
  const c = firstPerson({ height: 1.6, groundFollow: 2, yaw: Math.PI - .1, collide() { contacts++; } });
  const goal = { x: 8, y: 4, z: -8, yaw: -Math.PI + .1, pitch: .4 };
  c.align(goal, .32);
  goal.x = 0;
  c.step(.16, forward, forward);
  expect(c.aligning).toBe(true);
  expect(c.feet).toEqual({ x: 7, y: 3.5, z: -7 });
  expect(c.y).toBeCloseTo(5.1);
  expect(c.yaw).toBeCloseTo(Math.PI + .075);
  expect(c.pitch).toBeCloseTo(.35);
  c.step(.2, forward, forward);
  expect(c.aligning).toBe(false);
  expect(c.feet).toEqual({ x: 8, y: 4, z: -8 });
  expect(c.yaw).toBeCloseTo(Math.PI + .1);
  expect(c.pitch).toBeCloseTo(.4);
  expect(contacts).toBe(0);
  c.step(.01, forward);
  expect(contacts).toBe(1);
  expect(c.z).toBeGreaterThan(-8);
});

test('stopping an alignment holds the current pose, while zero duration snaps immediately', () => {
  const c = firstPerson({ height: 1.6 });
  c.step(.2, forward);
  const goal = { ...origin, x: 3, y: 2, pitch: .25 };
  c.align(goal, 1);
  c.step(.25);
  const here = { ...c.feet };
  c.stop();
  c.step(.01);
  expect(c.feet).toEqual(here);
  expect(c.aligning).toBe(false);
  c.align(goal, 0);
  expect(c.aligning).toBe(false);
  expect(c).toMatchObject({ ...goal, y: 3.6 });
  expect(c.feet.y).toBe(2);
});
