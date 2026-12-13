import type { Point3, Raycast } from './rigs.js';

export interface Interaction extends Point3 {
  id: string;
  reach: number;
  priority?: number;
  enabled?: boolean;
}

export interface HoldInput {
  consume(action: string, edge?: 'pressed' | 'released' | 'cancelled'): boolean;
  held(action: string): boolean;
}

/** Pick one visible interaction. Retention affects ties in priority, never eligibility. */
export function interactionFocus({ raycast, retention = .2 }: { raycast?: Raycast; retention?: number } = {}) {
  let previous: string | undefined;
  let active: string | undefined, binding: string, elapsed = 0;
  const focus = Object.assign(select, { hold, cancel, progress: 0 });

  function select<T extends Interaction>(origin: Readonly<Point3>, choices: Iterable<T>): T | null {
    let best: T | null = null, rank = -Infinity, score = Infinity;
    for (const choice of choices) {
      const priority = choice.priority ?? 0;
      const pinned = choice.id === active;
      if (choice.enabled === false || (!pinned && priority < rank)) continue;
      const x = choice.x - origin.x, y = choice.y - origin.y, z = choice.z - origin.z;
      const distance = Math.sqrt(x * x + y * y + z * z);
      if (distance > choice.reach) continue;
      const cost = distance - (choice.id === previous ? retention : 0);
      if (!pinned && priority === rank && cost >= score) continue;
      if (raycast && raycast(origin, choice) < distance) continue;
      best = choice;
      if (pinned) break;
      rank = priority;
      score = cost;
    }
    previous = best?.id;
    return best;
  }

  function cancel() {
    active = undefined;
    focus.progress = elapsed = 0;
  }

  /** Call after selecting each step. A zero duration accepts a tap, even between frames. */
  function hold(input: HoldInput, action: string, dt: number, seconds = 0): 'idle' | 'holding' | 'cancelled' | 'complete' {
    focus.progress = 0;
    if (active === undefined) {
      if (previous === undefined || !input.consume(action)) return 'idle';
      active = previous;
      binding = action;
    }
    const released = input.consume(binding, 'released');
    if (input.consume(binding, 'cancelled') || binding !== action || previous !== active ||
        (seconds > 0 && (released || !input.held(action)))) {
      cancel();
      return 'cancelled';
    }
    elapsed += dt;
    if (elapsed < seconds) {
      focus.progress = elapsed / seconds;
      return 'holding';
    }
    cancel();
    focus.progress = 1;
    return 'complete';
  }

  return focus;
}
