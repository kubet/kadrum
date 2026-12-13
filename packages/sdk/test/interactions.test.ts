import { expect, test } from 'vitest';
import { interactionFocus } from '../src/mechanics.js';

const origin = { x: 0, y: 1, z: 0 };
const door = { id: 'door', x: 1, y: 1, z: 0, reach: 1.5 };
const box = { ...door, id: 'box', x: -1.1 };

test('priority cannot offer a hidden or disabled interaction, even if it had focus', () => {
  let clear = 1;
  const select = interactionFocus({ raycast: (_, to) => to.x > 0 ? clear : Infinity });
  const open = { ...door, priority: 2 };
  const read = { ...box, x: -.4 };
  expect(select(origin, [read, open])).toBe(open);
  clear = .75;
  expect(select(origin, [open, read])).toBe(read);
  expect(select(origin, [open, { ...read, enabled: false }])).toBeNull();
});

test('near ties keep the same id through list reordering but never extend reach', () => {
  const select = interactionFocus();
  expect(select(origin, [box, door])).toBe(door);
  expect(select(origin, [box, { ...door, x: 1.2 }])?.id).toBe('door');
  expect(select(origin, [box, { ...door, x: 1.4 }])).toBe(box);
  expect(select(origin, [{ ...box, y: 2.1 }])).toBeNull();
  expect(select(origin, [box, door])).toBe(door);
});
