import type { Facing, Point3 } from './rigs.js';

// Like the other rigs these return a live frame. Never keep a caller's scratch pose.
const pose = (): Facing => ({ x: 0, y: 0, z: 0, yaw: 0 });
const copy = (out: Facing, p: Readonly<Facing>) => {
  out.x = p.x; out.y = p.y; out.z = p.z; out.yaw = p.yaw;
  return out;
};
const mix = (a: number, b: number, t: number) => t === 1 ? b : a + (b - a) * t;
const angle = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));
function blend(out: Facing, a: Facing, b: Facing, t: number) {
  out.x = mix(a.x, b.x, t); out.y = mix(a.y, b.y, t); out.z = mix(a.z, b.z, t);
  out.yaw = a.yaw + angle(b.yaw - a.yaw) * t;
}
const ease = (t: number) => t * t * (3 - 2 * t);
// Accelerate and settle over the outer fifths; leave enough time to clear
// the crest before starting horizontal travel without a speed spike.
function ramp(t: number) {
  if (t <= 0 || t >= 1) return t <= 0 ? 0 : 1;
  if (t < .2) return t * t / .32;
  if (t > .8) return 1 - (1 - t) ** 2 / .32;
  return (t - .1) / .8;
}
const unit = (t: number) => t >= 1 - 1e-10 ? 1 : t < 1e-10 ? 0 : t;
const gap = (a: Point3, b: Point3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

export interface Lip extends Point3 { id: string; nx: number; nz: number }
export interface ContactSurface { y: number; normal?: Point3 }
type SurfaceProbe = (at: Readonly<Facing>) => ContactSurface | null;
export type Side = -1 | 1;
export type TraverseAction = 'catch' | 'step' | 'mantle' | 'pull' | 'drop' | 'crawl' | 'stand';
export interface TraverseInput { action?: TraverseAction; travel?: number }
export type TraverseState = 'free' | 'catch' | 'hang' | 'corner' | 'step' | 'mantle' | 'pull' | 'crawl' | 'stand';
export interface TraversalOptions {
  /** First query: body, 0, null. Then signed metres along the current lip, positive right. */
  lip(at: Readonly<Facing>, travel: number, held: Readonly<Lip> | null): Lip | null;
  /** Refresh a moving anchor by identity; null releases the body in place. */
  support?(held: Readonly<Lip>): Lip | null;
  /** Check each palm. Without this probe, lip must guarantee a full span. */
  grip?(at: Readonly<Point3>, lip: Readonly<Lip>, side: Side): boolean;
  crest(lip: Readonly<Lip>): Facing | null;
  fits(at: Readonly<Facing>, height: number): boolean;
  surface?: SurfaceProbe;
  span?: number; offset?: number; reach?: number; height?: number; lowHeight?: number;
  ahead?: number; maxGap?: number; maxCorner?: number; dropDelay?: number;
  settle?: number; corner?: number; pull?: number; mantle?: number; step?: number; fold?: number;
}
export interface TraversalFrame {
  pose: Facing; state: TraverseState; phase: number; height: number; reversing: boolean;
  contacts: { lip: Lip | null; left: Point3 | null; right: Point3 | null; landing: Facing | null };
  transition: TraverseState | null;
  reason: 'missing-lip' | 'lost-support' | 'no-grip' | 'blocked' | 'blocked-landing' | 'gap' | 'corner' | 'drop-delay' | 'busy' | null;
}

/** Feet in world space. Pass travel in m/s (shimmy right or crawl forward); actions are edges. */
export function traversal({ lip, support, grip, crest, fits, surface, span = .44, offset = .32, reach = 1.85,
  height = 1.8, lowHeight = .8, ahead = .18, maxGap = .36, maxCorner = Math.PI * 5 / 9, dropDelay = .32,
  settle = .12, corner = .25, pull = .56, mantle = .48, step = .26, fold = .24 }: TraversalOptions) {
  const frame: TraversalFrame = { pose: pose(), state: 'free', phase: 0, height, reversing: false,
    contacts: { lip: null, left: null, right: null, landing: null }, transition: null, reason: null };
  const { pose: out, contacts } = frame;
  const from = pose(), to = pose(), hanging = pose(), next = pose(), landing = pose();
  const left = pose(), right = pose();
  let held: Lip | null = null, around: Lip | null = null, duration = 0;
  let dropped = '', delay = 0;

  function enter(state: TraverseState, seconds = 0) {
    frame.state = frame.transition = state;
    frame.phase = seconds ? 0 : 1;
    frame.reversing = false;
    duration = seconds;
    if (state === 'free') {
      held = around = contacts.lip = contacts.left = contacts.right = contacts.landing = null;
      frame.height = height;
    }
  }
  function fail(reason: TraversalFrame['reason']) {
    frame.reason = reason;
    return frame;
  }
  function anchor(p: Lip, target: Facing) {
    target.yaw = Math.atan2(-p.nx, p.nz);
    target.x = p.x - Math.sin(target.yaw) * offset;
    target.z = p.z + Math.cos(target.yaw) * offset;
    target.y = p.y - reach;
  }
  function hands(at: Facing) {
    const x = Math.sin(at.yaw), z = Math.cos(at.yaw);
    left.x = at.x + x * offset - z * span / 2; right.x = left.x + z * span;
    left.z = at.z - z * offset - x * span / 2; right.z = left.z + x * span;
    left.y = right.y = at.y + reach;
  }
  function valid(p: Lip, at: Facing) {
    if (!(p.nx || p.nz)) return false;
    if (!grip) return true;
    hands(at);
    return grip(left, p, -1) && grip(right, p, 1);
  }
  function refresh(p: Lip) {
    if (!support) return true;
    const moved = support(p);
    if (!moved || moved.id !== p.id || gap(moved, p) > maxGap) return false;
    Object.assign(p, moved);
    return true;
  }
  function checkLanding(p: Lip) {
    const top = crest(p);
    if (!top || !fits(top, height)) return false;
    contacts.landing = copy(landing, top);
    return true;
  }
  function shimmy(distance: number, p: Lip) {
    const delta = Math.sign(distance) * Math.max(ahead, Math.abs(distance));
    const probe = lip(hanging, delta, p);
    if (!probe || gap(p, probe) > maxGap) return fail('gap');
    anchor(probe, to);
    const turn = Math.abs(angle(to.yaw - hanging.yaw));
    if (turn > maxCorner) return fail('corner');
    if (!valid(probe, to)) return fail('no-grip');
    if (!fits(to, height)) return fail('blocked');
    if (turn > 1e-5 || probe.id !== p.id) {
      around = { ...probe };
      enter('corner', corner);
    } else {
      const target = distance === delta ? probe : lip(hanging, distance, p);
      if (!target || target.id !== p.id || gap(p, target) > maxGap) return fail('gap');
      anchor(target, next);
      if (!valid(target, next)) return fail('no-grip');
      if (!fits(next, height)) return fail('blocked');
      Object.assign(p, target);
      copy(hanging, next);
    }
  }
  function crawl(dt: number, travel: number) {
    if (frame.state === 'stand' && !fits(out, height)) {
      frame.reason = 'blocked';
      frame.state = frame.transition = 'crawl';
      frame.phase = 1 - frame.phase;
    }
    frame.phase = unit(frame.phase + dt / fold);
    const low = frame.state === 'crawl' ? frame.phase : 1 - frame.phase;
    frame.height = mix(height, lowHeight, ease(low));
    if (low === 0 && frame.state === 'stand') enter('free');
    if (low === 1 && travel) {
      copy(next, out);
      next.x += Math.sin(out.yaw) * travel * dt; next.z -= Math.cos(out.yaw) * travel * dt;
      if (surface) {
        const floor = surface(next);
        if (!floor) return fail('lost-support');
        next.y = floor.y;
      }
      if (!fits(next, lowHeight)) return fail('blocked');
      copy(out, next);
    }
    return frame;
  }
  return {
    step(dt: number, body: Readonly<Facing>, input?: TraverseInput): TraversalFrame {
      const action = input?.action, travel = input?.travel ?? 0;
      frame.transition = frame.reason = null;
      if (delay > 0) delay -= dt;
      copy(out, body);
      if (held && (!refresh(held) || (around && !refresh(around)))) {
        enter('free');
        return fail('lost-support');
      }
      if (action === 'drop' && held) {
        dropped = held.id;
        delay = dropDelay;
        enter('free');
        return frame;
      }
      if (frame.state === 'free') {
        if (!action) return frame;
        if (action === 'crawl') {
          if (!fits(body, lowHeight)) return fail('blocked');
          enter('crawl', fold);
        } else if (action === 'catch' || action === 'step' || action === 'mantle') {
          const p = lip(body, 0, null);
          if (!p || !(p.nx || p.nz)) return fail('missing-lip');
          if (action === 'catch' && dropped === p.id && delay > 1e-10) return fail('drop-delay');
          anchor(p, hanging);
          if (action !== 'step' && !valid(p, hanging)) return fail('no-grip');
          if (action === 'catch') {
            if (!fits(hanging, height)) return fail('blocked');
          } else if (!checkLanding(p)) return fail('blocked-landing');
          held = { ...p };
          copy(from, body);
          enter(action, action === 'catch' ? settle : action === 'step' ? step : mantle);
        } else return fail('busy');
      } else if (action === 'stand' && frame.state === 'crawl') {
        if (!fits(out, height)) return fail('blocked');
        frame.state = frame.transition = 'stand';
        frame.phase = 1 - frame.phase;
      } else if (action === 'pull' && frame.state === 'hang' && held) {
        if (!checkLanding(held)) frame.reason = 'blocked-landing';
        else enter('pull', pull);
      } else if (action) frame.reason = 'busy';
      if (!held) return crawl(dt, travel);

      anchor(held, hanging);
      if (frame.state !== 'step' && !valid(held, hanging)) {
        enter('free');
        return fail('no-grip');
      }
      if (frame.state === 'hang' && travel && dt && !action) shimmy(travel * dt, held);
      const state = frame.state;
      const climbing = state === 'step' || state === 'mantle' || state === 'pull';
      if (climbing && !frame.reversing && !frame.transition && !checkLanding(held)) {
        contacts.landing = null;
        frame.reversing = true;
        frame.reason = 'blocked-landing';
      }
      const t = duration ? unit(frame.phase + (frame.reversing ? -dt : dt) / duration) : 1;
      if (climbing) {
        const start = state === 'pull' ? hanging : from;
        // Clear the edge before shifting the body's centre onto the crest.
        const split = state === 'step' ? .42 : state === 'mantle' ? .6 : .68;
        blend(next, start, landing, ramp((t - split) / (1 - split)));
        next.y = mix(start.y, landing.y, ramp(t / split));
      } else if (around) {
        anchor(around, to);
        // Intersect the two tangent lines. Blend signed travel about their
        // vertex in the rotating frame: even at mid-turn the body clears it
        // by at least offset. A chord between the two anchors would cut in.
        const u = ease(t), turn = angle(to.yaw - hanging.yaw);
        next.yaw = hanging.yaw + turn * u;
        const cos = Math.cos(next.yaw), sin = Math.sin(next.yaw);
        const det = Math.sin(turn);
        if (Math.abs(det) > 1e-5) {
          const dx = around.x - held.x, dz = around.z - held.z;
          const ax = Math.cos(hanging.yaw), az = Math.sin(hanging.yaw);
          const start = (dz * Math.cos(to.yaw) - dx * Math.sin(to.yaw)) / det;
          const end = (ax * dz - az * dx) / det;
          const along = mix(start, end, u);
          next.x = held.x - start * ax + along * cos - offset * sin;
          next.z = held.z - start * az + along * sin + offset * cos;
        } else {
          next.x = mix(held.x, around.x, u) - offset * sin;
          next.z = mix(held.z, around.z, u) + offset * cos;
        }
        next.y = mix(hanging.y, to.y, u);
      } else if (state === 'catch') blend(next, from, hanging, ease(t));
      else copy(next, hanging);
      if (!fits(next, height)) {
        if (state === 'hang' || frame.reversing) enter('free');
        else frame.reversing = true;
        return fail('blocked');
      }
      copy(out, next);
      frame.phase = t;
      if (state !== 'hang' && (frame.reversing ? t === 0 : t === 1)) {
        if (around && !frame.reversing) held = around;
        around = null;
        const hang = frame.reversing ? state === 'pull' || state === 'corner' : !climbing;
        enter(hang ? 'hang' : 'free');
      }
      if (held) {
        contacts.lip = held;
        if (state !== 'step') {
          hands(state === 'corner' ? out : hanging);
          contacts.left = left; contacts.right = right;
        }
      }
      return frame;
    },
  };
}

export type TransferAction = 'mount' | 'dismount' | 'abort';
export type TransferState = 'free' | 'mount' | 'mounted' | 'dismount' | 'abort';
export interface TransferOptions {
  seat(): Facing | null;
  /** Called before boarding and while approaching the seat. */
  canMount?(body: Readonly<Facing>, seat: Readonly<Facing>): boolean;
  /** Valid world pose on that side, including sufficient room to land. */
  release(side: Side): Facing | null;
  /** Optional moving departure point while boarding. */
  origin?(): Facing | null;
  mounted?: boolean; side?: Side; mount?: number; dismount?: number; lift?: number;
}
export interface TransferFrame {
  pose: Facing; state: TransferState; phase: number; mounted: boolean;
  contacts: { seat: Facing | null; release: Facing | null; side: Side; weight: number };
  transition: TransferState | null;
  reason: 'lost-support' | 'blocked-mount' | 'blocked-release' | 'busy' | null;
}

/** mounted changes only on completed handoff. Aborting rewinds the same arc. */
export function seatTransfer({ seat, release, origin, canMount, mounted = false, side = -1,
  mount = .76, dismount = .64, lift = .18 }: TransferOptions) {
  const frame: TransferFrame = { pose: pose(), state: mounted ? 'mounted' : 'free', phase: 1, mounted,
    contacts: { seat: null, release: null, side, weight: mounted ? 1 : 0 }, transition: null, reason: null };
  const { pose: out, contacts } = frame;
  const anchor = pose(), foot = pose();

  function finish(riding: boolean) {
    frame.state = frame.transition = riding ? 'mounted' : 'free';
    frame.mounted = riding;
    frame.phase = 1;
    contacts.weight = riding ? 1 : 0;
  }
  return {
    step(dt: number, body: Readonly<Facing>, action?: TransferAction): TransferFrame {
      frame.transition = frame.reason = null;
      contacts.release = null;
      copy(out, body);
      if (frame.state === 'free' && action !== 'mount') {
        contacts.seat = null;
        if (action) frame.reason = 'busy';
        return frame;
      }
      const current = seat();
      contacts.seat = current && copy(anchor, current);
      if (!current) {
        frame.reason = 'lost-support';
        if (frame.mounted) finish(false);
        if (frame.state === 'free') return frame;
        action = 'abort';
      } else if ((frame.state === 'free' || frame.state === 'mount') && canMount && !canMount(body, anchor)) {
        frame.reason = 'blocked-mount';
        if (frame.state === 'free') return frame;
        action = 'abort';
      }
      if (frame.state === 'free') {
        copy(foot, body);
        const lateral = (body.x - anchor.x) * Math.cos(anchor.yaw) + (body.z - anchor.z) * Math.sin(anchor.yaw);
        if (lateral) contacts.side = lateral < 0 ? -1 : 1;
        frame.state = frame.transition = 'mount';
        frame.phase = 0;
      } else if (frame.state === 'mounted') {
        copy(out, anchor);
        if (action !== 'dismount') {
          if (action) frame.reason = 'busy';
          return frame;
        }
        let target = release(contacts.side);
        if (!target) {
          const other = contacts.side === 1 ? -1 : 1;
          target = release(other);
          if (target) contacts.side = other;
        }
        if (!target) {
          frame.reason = 'blocked-release';
          return frame;
        }
        copy(foot, target);
        frame.state = frame.transition = 'dismount';
        frame.phase = 0;
      } else if (frame.state !== 'abort') {
        if (frame.mounted) {
          const target = release(contacts.side);
          if (target) copy(foot, target);
          else {
            frame.reason = 'blocked-release';
            action = 'abort';
          }
        }
        if (action === 'abort') frame.state = frame.transition = 'abort';
        else if (action) frame.reason = 'busy';
      }
      if (!frame.mounted && origin) {
        const start = origin();
        if (start) copy(foot, start);
        else {
          frame.reason = 'lost-support';
          finish(false);
          return frame;
        }
      }
      if (frame.mounted && frame.state !== 'abort') contacts.release = foot;
      const reverse = frame.state === 'abort';
      const t = frame.phase = unit(frame.phase + (reverse ? -dt : dt) / (frame.mounted ? dismount : mount));
      const weight = contacts.weight = ease(frame.mounted ? 1 - t : t);
      blend(out, foot, anchor, weight);
      out.y += 4 * lift * weight * (1 - weight);
      if (reverse ? t === 0 : t === 1) finish(reverse ? frame.mounted : !frame.mounted);
      return frame;
    },
  };
}

export interface MountedOptions {
  surface: SurfaceProbe;
  /** Sweep from → to, including the turn and stop distance past to. */
  clearance(from: Readonly<Facing>, to: Readonly<Facing>, stop: number): boolean;
  acceleration?: number; brake?: number; margin?: number; stride?: number;
  follow?: number; height?: number; bob?: number; minUp?: number;
}
export interface MountedInput { speed: number; turn: number; reducedMotion?: boolean }
export interface MountedFrame {
  pose: Facing; camera: Facing; speed: number; phase: number;
  state: 'moving' | 'stopped'; transition: 'moving' | 'stopped' | null;
  contacts: { surface: ContactSurface | null; distance: number };
  reason: 'lost-support' | 'slope' | 'clearance' | null;
}

/** Desired speed (m/s) and yaw rate (rad/s). Camera is a filtered pivot, never a camera command. */
export function mountedMotion({ surface, clearance, acceleration = 4.5, brake = 7, margin = 0, stride = 2,
  follow = 12, height = 0, bob = 0, minUp = 0 }: MountedOptions) {
  const frame: MountedFrame = { pose: pose(), camera: pose(), speed: 0, state: 'stopped', phase: 0,
    transition: null, reason: null, contacts: { surface: null, distance: 0 } };
  const { pose: out, camera, contacts } = frame;
  const next = pose();
  let first = true;
  return {
    step(dt: number, body: Readonly<Facing>, input: MountedInput): MountedFrame {
      copy(out, body);
      if (first) {
        copy(camera, body);
        camera.y += height;
        first = false;
      }
      frame.reason = frame.transition = null;
      contacts.distance = 0;
      // Short arc segments keep the surface/turn probes and damping on the same clock.
      const parts = Math.max(1, Math.ceil(dt * 120)), h = dt / parts;
      const stepAlpha = -Math.expm1(-follow * h);
      const goal = Math.max(0, input.speed), turn = input.turn * h;
      for (let i = 0; i < parts; i++) {
        const speed = goal > frame.speed ? Math.min(goal, frame.speed + acceleration * h)
          : Math.max(goal, frame.speed - brake * h);
        const distance = (speed + frame.speed) * h * .5;
        next.yaw = out.yaw + turn;
        next.x = out.x + Math.sin(out.yaw + turn / 2) * distance;
        next.z = out.z - Math.cos(out.yaw + turn / 2) * distance;
        next.y = out.y;
        const floor = surface(next);
        if (!floor) frame.reason = 'lost-support';
        else if (floor.normal && floor.normal.y < minUp) frame.reason = 'slope';
        else {
          next.y = floor.y;
          if (!clearance(out, next, margin + speed * speed / (2 * brake))) frame.reason = 'clearance';
        }
        if (frame.reason) {
          contacts.surface = surface(out);
          frame.speed = 0;
        } else {
          contacts.surface = floor;
          contacts.distance += distance;
          frame.phase = (frame.phase + distance / stride) % 1;
          frame.speed = speed;
          copy(out, next);
        }
        // Once blocked, damp the remaining interval toward the last valid pose.
        const alpha = frame.reason ? -Math.expm1(-follow * h * (parts - i)) : stepAlpha;
        const rise = input.reducedMotion ? 0 : bob * Math.sin(frame.phase * 2 * Math.PI) * Math.min(1, frame.speed);
        camera.x = mix(camera.x, out.x, alpha); camera.z = mix(camera.z, out.z, alpha);
        camera.y = mix(camera.y, out.y + height + rise, alpha);
        camera.yaw += angle(out.yaw - camera.yaw) * alpha;
        if (frame.reason) break;
      }
      const state = frame.speed ? 'moving' : 'stopped';
      if (frame.state !== state) frame.state = frame.transition = state;
      return frame;
    },
  };
}
