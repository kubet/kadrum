// Metres, seconds, radians. Right-handed, +Y up, forward -Z. Positive yaw turns
// right, positive pitch looks down. No engine objects or frame clock required.
export interface Point3 { x: number; y: number; z: number }
export interface Axes { x: number; y: number }
export interface Facing extends Point3 { yaw: number }
export type Raycast = (from: Readonly<Point3>, to: Readonly<Point3>) => number;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const angle = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));
const zero = { x: 0, y: 0 };

export interface Motion {
  walk?: number; run?: number; sprint?: number; acceleration?: number; brake?: number; turnRate?: number;
  /** Exponential time constants in seconds, instead of linear acceleration and braking. */
  ease?: { start: number; stop: number };
}
export interface Stride { walk?: boolean; sprint?: boolean; face?: number }
export function character({ walk = 1.3, run = 2.15, sprint = 3.65, acceleration = 9, brake = 14, turnRate = 8.5, ease }: Motion = {}) {
  const body = {
    x: 0, z: 0, yaw: 0, speed: 0, vx: 0, vz: 0,
    stop() { body.vx = body.vz = body.speed = 0; },
    step(dt: number, move: Axes, yaw: number, stride?: Stride) {
      const magnitude = Math.hypot(move.x, move.y);
      const heading = yaw + Math.atan2(move.x, move.y);
      const speed = Math.min(1, magnitude) * (stride?.walk ? walk : stride?.sprint ? sprint : run);
      const dx = Math.sin(heading) * speed - body.vx, dz = -Math.cos(heading) * speed - body.vz;
      if (dx || dz) {
        const time = magnitude ? ease?.start : ease?.stop;
        const t = time === undefined ? Math.min(1, (speed < body.speed ? brake : acceleration) * dt / Math.hypot(dx, dz))
          : time ? -Math.expm1(-dt / time) : 1;
        body.vx += dx * t; body.vz += dz * t;
      }
      body.speed = Math.hypot(body.vx, body.vz);
      if (magnitude || stride?.face !== undefined) {
        const turn = angle((stride?.face ?? heading) - body.yaw);
        body.yaw += clamp(turn, -turnRate * dt, turnRate * dt);
      }
      body.x += body.vx * dt; body.z += body.vz * dt;
      return body;
    },
  };
  return body;
}

// Closed form critically damped spring: no integration instability after a long frame.
function spring() {
  let value = NaN, velocity = 0;
  return (goal: number, dt: number, frequency: number, ceiling = Infinity) => {
    if (Number.isNaN(value)) value = goal;
    const offset = value - goal, k = velocity + frequency * offset, e = Math.exp(-frequency * dt);
    value = goal + (offset + k * dt) * e;
    velocity = (velocity - frequency * k * dt) * e;
    if (value > ceiling) { value = ceiling; velocity = 0; }
    return value;
  };
}
export interface Orbit {
  arm?: number; height?: number; shoulder?: number; pitch?: number; yaw?: number;
  /** Return unobstructed segment length in metres, Infinity for a miss. */
  raycast?: Raycast;
  clearance?: number; follow?: number; release?: number; idle?: number; recenter?: number;
}
export interface Framing {
  moving?: boolean; lock?: Point3 | null; indoor?: boolean; arm?: number; shoulder?: number; center?: boolean;
  /** Signed forward input overrides moving. Reduced motion disables automatic centring only. */
  forward?: number; reducedMotion?: boolean;
  height?: number; pitch?: number; minPitch?: number; maxPitch?: number;
}
export function thirdPerson({ arm = 4.65, height = 1.48, shoulder = .74, pitch = .13, yaw = 0,
  raycast, clearance = .22, follow = 16, release = 8, idle = 1.4, recenter = 1.35 }: Orbit = {}) {
  const followX = spring(), followY = spring(), followZ = spring();
  const reach = spring(), lateral = spring(), boom = spring();
  const pivot = { x: 0, y: 0, z: 0 };
  let quiet = 0, centering = false;
  const camera = {
    x: 0, y: 0, z: 0, yaw, pitch, distance: arm,
    step(dt: number, subject: Facing, look: Axes = zero, frame?: Framing) {
      const lock = frame?.lock, indoor = frame?.indoor;
      const pivotHeight = frame?.height ?? height;
      const moving = frame?.forward === undefined ? frame?.moving : frame.forward > 0;
      const previousPitch = camera.pitch;
      const manual = !!(look.x || look.y);
      if (frame?.center) centering = true;
      if (manual) {
        quiet = 0; centering = false;
        camera.yaw += look.x; camera.pitch += look.y;
      } else {
        quiet += dt;
        if (lock || centering || (moving && !frame?.reducedMotion && quiet >= idle)) {
          const dx = lock ? lock.x - subject.x : 0, dz = lock ? lock.z - subject.z : 0;
          const diff = angle((lock ? Math.atan2(dx, -dz) : subject.yaw) - camera.yaw);
          const cap = (lock ? 4.8 : centering ? 4 : recenter) * dt;
          const ease = 1 - Math.exp(-dt * (lock ? 10 : centering ? 7 : 2.5));
          camera.yaw += clamp(diff * ease, -cap, cap);
          const desired = lock ? .215 + Math.atan2(subject.y + pivotHeight - lock.y, Math.hypot(dx, dz) + (frame?.arm ?? arm)) : frame?.pitch ?? pitch;
          camera.pitch += (desired - camera.pitch) * ease;
          if (Math.abs(diff) < .01 && Math.abs(desired - camera.pitch) < .005) centering = false;
        }
      }
      // Leaving a tall room can narrow the range while the player is still looking up.
      const low = Math.min(frame?.minPitch ?? (indoor ? -.76 : -.55), previousPitch + dt * 1.35);
      const high = Math.max(frame?.maxPitch ?? (indoor ? .88 : .65), previousPitch - dt * 1.35);
      camera.pitch = clamp(camera.pitch, low, high);
      const length = boom((frame?.arm ?? (indoor ? arm * .785 : arm)) + (lock ? 1.25 : 0), dt, follow);
      const offset = lateral((frame?.shoulder ?? shoulder) * (lock ? .6 : 1), dt, follow);
      const front = Math.sin(camera.yaw), right = Math.cos(camera.yaw), back = length * Math.cos(camera.pitch);
      pivot.x = subject.x; pivot.y = subject.y + pivotHeight; pivot.z = subject.z;
      camera.x = followX(pivot.x, dt, follow) - front * back + right * offset;
      camera.y = followY(pivot.y, dt, follow) + Math.sin(camera.pitch) * length;
      camera.z = followZ(pivot.z, dt, follow) + right * back + front * offset;
      // Trace from the real subject, not a trailing pivot that could be across a wall.
      const dx = camera.x - pivot.x, dy = camera.y - pivot.y, dz = camera.z - pivot.z;
      const distance = Math.hypot(dx, dy, dz);
      const hit = raycast ? raycast(pivot, camera) : Infinity;
      const limit = Math.max(0, hit - clearance);
      const fraction = distance ? Math.min(1, limit / distance) : 1;
      const scale = reach(fraction, dt, release, fraction);
      camera.distance = distance * scale;
      camera.x = pivot.x + dx * scale; camera.y = pivot.y + dy * scale; camera.z = pivot.z + dz * scale;
      return camera;
    },
  };
  return camera;
}

export interface WalkPose extends Facing { pitch: number }
export interface WalkOptions extends Motion {
  height?: number; bob?: number; stride?: number; yaw?: number; pitch?: number;
  pitchLimit?: number;
  /** Eye response rate per second. Feet always follow the ground immediately. */
  groundFollow?: number;
  /** Resolve body contact in place, including the ground elevation. */
  collide?: (next: Point3, previous: Readonly<Point3>) => void;
}
export function firstPerson({ height = 1.66, bob = .036, stride = 1.55, yaw = 0, pitch = 0, pitchLimit = 1.5,
  groundFollow, collide, ...motion }: WalkOptions = {}) {
  const walk = character(motion), next = { x: 0, y: 0, z: 0 };
  const tilt = (pitch: number) => clamp(pitch, -pitchLimit, pitchLimit);
  let phase = 0, amplitude = 0, ground = 0;
  let alignment: { from: WalkPose; to: WalkPose; ground: number; elapsed: number; duration: number } | undefined;
  const camera = {
    x: 0, y: height, z: 0, yaw, pitch: tilt(pitch), bob, feet: { x: 0, y: 0, z: 0 },
    get aligning() { return !!alignment; },
    stop() {
      alignment = undefined;
      walk.stop();
      amplitude = 0;
      camera.y = ground + height;
    },
    place({ x, y, z, yaw, pitch }: WalkPose) {
      phase = 0;
      camera.x = camera.feet.x = x; camera.z = camera.feet.z = z;
      ground = camera.feet.y = y;
      camera.yaw = yaw; camera.pitch = tilt(pitch);
      camera.stop();
    },
    align(target: WalkPose, duration: number) {
      if (duration <= 0) return camera.place(target);
      camera.stop();
      const { x, y, z, yaw, pitch } = target;
      alignment = {
        from: { ...camera.feet, yaw: camera.yaw, pitch: camera.pitch },
        to: { x, y, z, yaw: camera.yaw + angle(yaw - camera.yaw), pitch: tilt(pitch) },
        ground, elapsed: 0, duration,
      };
    },
    step(dt: number, move: Axes = zero, look: Axes = zero, options?: Stride) {
      if (alignment) {
        const { from, to, duration } = alignment;
        alignment.elapsed += dt;
        if (alignment.elapsed >= duration) camera.place(to);
        else {
          const t = 1 - (1 - alignment.elapsed / duration) ** 3;
          camera.x = camera.feet.x = from.x + (to.x - from.x) * t;
          camera.z = camera.feet.z = from.z + (to.z - from.z) * t;
          camera.feet.y = from.y + (to.y - from.y) * t;
          ground = alignment.ground + (to.y - alignment.ground) * t;
          camera.y = ground + height;
          camera.yaw = from.yaw + (to.yaw - from.yaw) * t;
          camera.pitch = from.pitch + (to.pitch - from.pitch) * t;
        }
        return camera;
      }
      camera.yaw += look.x; camera.pitch = tilt(camera.pitch + look.y);
      const p = camera.feet;
      walk.x = p.x; walk.z = p.z;
      walk.step(dt, move, camera.yaw, options);
      next.x = walk.x; next.y = p.y; next.z = walk.z;
      collide?.(next, p);
      const travelled = Math.hypot(next.x - p.x, next.z - p.z);
      phase += travelled * Math.PI * 2 / stride;
      amplitude += (Math.min(1, travelled / (dt || 1) / 2) - amplitude) * (1 - Math.exp(-dt * 11));
      camera.x = p.x = next.x; camera.z = p.z = next.z; p.y = next.y;
      ground = groundFollow === undefined ? p.y : ground + (p.y - ground) * (1 - Math.exp(-dt * groundFollow));
      camera.y = ground + height + Math.sin(phase * 2) * amplitude * camera.bob;
      return camera;
    },
  };
  return camera;
}
