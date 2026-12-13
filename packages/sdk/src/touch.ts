export interface TouchLayoutOptions<Action extends string> {
  /** Action side; pass the same hand to controls(). */
  hand?: 'left' | 'right';
  /** CSS pixels inside the viewport, before padding. */
  insets?: { left?: number; top?: number; right?: number; bottom?: number };
  padding?: number;
  size?: number;
  stick?: number;
  gap?: number;
  /** Physical order from the lower outside corner. Must be a permutation of the actions. */
  slots?: readonly Action[];
  reducedMotion?: boolean;
}

/** Compute only on layout changes. Coordinates are centres in CSS pixels. Targets stay in
 * the supplied focus order even when their slots or the action side change. */
export function touchLayout<Action extends string>(width: number, height: number, actions: readonly Action[], {
  hand = 'right', insets = {}, padding = 16, size = 56, stick = 112, gap = 8, slots = actions, reducedMotion = false,
}: TouchLayoutOptions<Action> = {}) {
  size = Math.max(48, size);
  stick = Math.max(48, stick);
  gap = Math.max(8, gap);
  const left = padding + (insets.left ?? 0), right = width - padding - (insets.right ?? 0);
  const bottom = height - padding - (insets.bottom ?? 0);
  const w = right - left, h = bottom - padding - (insets.top ?? 0);
  const pitch = size + gap;
  const rows = Math.floor((h + gap) / pitch);
  const columns = Math.floor((w - stick) / pitch);
  if (!(w >= stick && h >= stick && actions.length <= columns * rows)) {
    throw new RangeError('Touch targets do not fit; use fewer actions or a smaller layout');
  }
  const order = new Map<Action, number>();
  actions.forEach((action, i) => order.set(action, i));
  if (slots.length !== actions.length || order.size !== actions.length) {
    throw new RangeError('Supply one slot per action');
  }
  // Fill outward diagonals first, keeping the middle of the screen clear for aiming.
  const span = Math.min(columns, Math.max(3, Math.ceil(actions.length / rows)));
  const mirrored = hand === 'left';
  const targets: { action: Action; order: number; slot: number; x: number; y: number; size: number }[] = [];
  let slot = 0;
  for (let diagonal = 0; slot < slots.length; diagonal++) {
    for (let column = Math.min(span - 1, diagonal); column >= 0 && slot < slots.length; column--) {
      const row = diagonal - column;
      if (row >= rows) break;
      const action = slots[slot]!;
      const i = order.get(action);
      if (i === undefined || targets[i]) throw new RangeError(`Invalid slot for ${action}`);
      const offset = size / 2 + column * pitch;
      const x = mirrored ? left + offset : right - offset;
      const y = bottom - size / 2 - row * pitch;
      targets[i] = { action, order: i, slot, x, y, size };
      slot++;
    }
  }
  return {
    stick: { x: mirrored ? right - stick / 2 : left + stick / 2, y: bottom - stick / 2, size: stick },
    targets,
    /** Suggested presentation transition in seconds; never delays input. */
    duration: reducedMotion ? 0 : .16,
  };
}

export interface RadialOptions {
  count: number;
  /** Seconds to open. */
  delay?: number;
  /** Centre dead zone in the same units as x and y. */
  radius?: number;
  /** Degrees a pointer must cross into the next sector to change selection. */
  hysteresis?: number;
}

/** Clockwise sectors from up. Pass total screen-space displacement, not frame deltas.
 * Nothing is committed until release; returning to centre clears the selection. */
export function radialHold({ count, delay = .24, radius = 30, hysteresis = 8 }: RadialOptions) {
  if (!Number.isInteger(count) || count < 1 || delay < 0 || radius < 0 || hysteresis < 0) {
    throw new RangeError('Invalid radial dimensions');
  }
  const sector = 2 * Math.PI / count;
  // An adjacent sector's centre must always be reachable, even on a dense wheel.
  const threshold = sector / 2 + Math.min(sector * .49, hysteresis * Math.PI / 180);
  let elapsed = 0, dwell = 0, open = false, index: number | null = null;

  function cancel() {
    elapsed = dwell = 0;
    open = false;
    index = null;
  }

  function step(dt: number, x: number, y: number) {
    elapsed += dt;
    if (elapsed < delay) return;
    open = true;
    if (Math.hypot(x, y) <= radius) {
      index = null;
      dwell = 0;
      return;
    }
    const angle = Math.atan2(x, -y);
    if (index !== null) {
      const distance = Math.abs(angle - index * sector) % (2 * Math.PI);
      if (Math.min(distance, 2 * Math.PI - distance) <= threshold) {
        dwell += dt;
        return;
      }
    }
    index = (Math.round(angle / sector) + count) % count;
    dwell = 0;
  }

  return {
    step, cancel,
    get open() { return open; },
    get index() { return index; },
    get dwell() { return dwell; },
    get progress() { return open ? 1 : delay ? elapsed / delay : 0; },
    /** Open without waiting for a hold, for tap or keyboard access. */
    latch() { elapsed = delay; open = true; },
    release() {
      const selected = index;
      cancel();
      return selected;
    },
  };
}
