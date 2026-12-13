import { expect, test } from 'vitest';
import { radialHold, touchLayout } from '../src/touch.js';

const actions = ['scan', 'light', 'mode', 'back', 'more', 'move', 'alert', 'swap'];

test.each([[390, 844], [844, 390], [1280, 800]] as const)('fits both hands, insets and hit gaps at %i by %i', (width, height) => {
  const insets = { left: 18, right: 12, top: 24, bottom: 34 };
  const options = { insets, gap: 2, size: 32, padding: 8 };
  const right = touchLayout(width, height, actions, options);
  const left = touchLayout(width, height, actions, { ...options, hand: 'left' });
  for (const { stick, targets } of [left, right]) {
    const buttons = [stick, ...targets];
    for (const [i, a] of buttons.entries()) {
      expect(a.size).toBeGreaterThanOrEqual(48);
      expect(a.x - a.size / 2).toBeGreaterThanOrEqual(insets.left + 8);
      expect(a.x + a.size / 2).toBeLessThanOrEqual(width - insets.right - 8);
      expect(a.y - a.size / 2).toBeGreaterThanOrEqual(insets.top + 8);
      expect(a.y + a.size / 2).toBeLessThanOrEqual(height - insets.bottom - 8);
      for (const b of buttons.slice(i + 1)) {
        expect(Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))).toBeGreaterThanOrEqual((a.size + b.size) / 2 + 8);
      }
    }
  }
  expect(left.stick.x).toBeGreaterThan(width / 2);
  for (const target of left.targets) {
    const opposite = right.targets[target.order]!;
    expect(target.action).toBe(opposite.action);
    expect(target.x + opposite.x).toBe(width + insets.left - insets.right);
    expect(target.y).toBe(opposite.y);
  }
});

test('remapping changes hit position, not focus order; reduced motion removes only transitions', () => {
  const slots = [...actions].reverse();
  const start = touchLayout(390, 844, actions);
  const remap = touchLayout(390, 844, actions, { slots, reducedMotion: true });
  expect(remap.duration).toBe(0);
  expect(start.duration).toBeGreaterThan(0);
  expect(remap.targets.map(t => t.action)).toEqual(actions);
  for (const [i, target] of remap.targets.entries()) {
    expect(target.order).toBe(i);
    const dest = start.targets[slots.indexOf(target.action)]!;
    expect([target.x, target.y, target.size]).toEqual([dest.x, dest.y, dest.size]);
  }
  expect(() => touchLayout(390, 844, ['a', 'b'], { slots: ['a', 'a'] })).toThrow(RangeError);
  expect(() => touchLayout(190, 130, actions)).toThrow(RangeError);
});

test('release once outside the dead zone; cancel and centre discard a prior choice', () => {
  const wheel = radialHold({ count: 4 });
  wheel.step(.12, 0, -50);
  expect(wheel.progress).toBe(.5);
  expect(wheel.release()).toBeNull();
  wheel.step(.24, 0, -50);
  expect(wheel.open).toBe(true);
  expect(wheel.index).toBe(0);
  wheel.step(.05, 0, 30);
  expect(wheel.release()).toBeNull();
  wheel.latch();
  wheel.step(0, -45, 0);
  expect(wheel.release()).toBe(3);
  expect(wheel.release()).toBeNull();
  wheel.step(.24, 42, 0);
  expect(wheel.index).toBe(1);
  wheel.cancel();
  expect(wheel.open).toBe(false);
  expect(wheel.release()).toBeNull();
});

test('stick sector hysteresis spans the top seam and preserves dwell only in the same slot', () => {
  const wheel = radialHold({ count: 8, radius: .45, hysteresis: 8 });
  wheel.latch();
  wheel.step(.01, 0, -.4);
  expect(wheel.index).toBeNull();
  wheel.step(.01, -.7, -.7);
  wheel.step(.26, -.35, -.94); // 20° left of top, still inside the extra 8°.
  expect(wheel.index).toBe(7);
  expect(wheel.dwell).toBe(.26);
  wheel.step(.01, .1, -.9);
  expect(wheel.index).toBe(0);
  expect(wheel.dwell).toBe(0);
  expect(wheel.release()).toBe(0);
});
