import type { Point3, Raycast } from './rigs.js';

export interface Interaction extends Point3 {
  id: string;
  reach: number;
  priority?: number;
  enabled?: boolean;
}

/** Pick one visible interaction. Retention affects ties in priority, never eligibility. */
export function interactionFocus({ raycast, retention = .2 }: { raycast?: Raycast; retention?: number } = {}) {
  let previous: string | undefined;
  return function select<T extends Interaction>(origin: Readonly<Point3>, choices: Iterable<T>): T | null {
    let best: T | null = null, rank = -Infinity, score = Infinity;
    for (const choice of choices) {
      const priority = choice.priority ?? 0;
      if (choice.enabled === false || priority < rank) continue;
      const x = choice.x - origin.x, y = choice.y - origin.y, z = choice.z - origin.z;
      const distance = Math.sqrt(x * x + y * y + z * z);
      if (distance > choice.reach) continue;
      const cost = distance - (choice.id === previous ? retention : 0);
      if (priority === rank && cost >= score) continue;
      if (raycast && raycast(origin, choice) < distance) continue;
      best = choice;
      rank = priority;
      score = cost;
    }
    previous = best?.id;
    return best;
  };
}
