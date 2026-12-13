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
}
export interface Stride { walk?: boolean; sprint?: boolean; face?: number }
export function character({ walk = 1.3, run = 2.15, sprint = 3.65, acceleration = 9, brake = 14, turnRate = 8.5 }: Motion = {}) {
  const body = {
    x: 0, z: 0, yaw: 0, speed: 0, vx: 0, vz: 0,
    stop() { body.vx = body.vz = body.speed = 0; },
    step(dt: number, move: Axes, yaw: number, stride?: Stride) {
      const magnitude = Math.hypot(move.x, move.y);
      const heading = yaw + Math.atan2(move.x, move.y);
      const speed = Math.min(1, magnitude) * (stride?.walk ? walk : stride?.sprint ? sprint : run);
      const dx = Math.sin(heading) * speed - body.vx, dz = -Math.cos(heading) * speed - body.vz;
      const change = Math.hypot(dx, dz);
      if (change) {
        const t = Math.min(1, (speed < body.speed ? brake : acceleration) * dt / change);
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
      const previousPitch = camera.pitch;
      const manual = !!(look.x || look.y);
      if (frame?.center) centering = true;
      if (manual) {
        quiet = 0; centering = false;
        camera.yaw += look.x; camera.pitch += look.y;
      } else {
        quiet += dt;
        if (lock || centering || (frame?.moving && quiet >= idle)) {
          const dx = lock ? lock.x - subject.x : 0, dz = lock ? lock.z - subject.z : 0;
          const diff = angle((lock ? Math.atan2(dx, -dz) : subject.yaw) - camera.yaw);
          const cap = (lock ? 4.8 : centering ? 4 : recenter) * dt;
          const ease = 1 - Math.exp(-dt * (lock ? 10 : centering ? 7 : 2.5));
          camera.yaw += clamp(diff * ease, -cap, cap);
          const desired = lock ? .215 + Math.atan2(subject.y + height - lock.y, Math.hypot(dx, dz) + arm) : pitch;
          camera.pitch += (desired - camera.pitch) * ease;
          if (Math.abs(diff) < .01 && Math.abs(desired - camera.pitch) < .005) centering = false;
        }
      }
      // Leaving a tall room can narrow the range while the player is still looking up.
      const low = Math.min(indoor ? -.76 : -.55, previousPitch + dt * 1.35);
      const high = Math.max(indoor ? .88 : .65, previousPitch - dt * 1.35);
      camera.pitch = clamp(camera.pitch, low, high);
      const length = boom((frame?.arm ?? (indoor ? arm * .785 : arm)) + (lock ? 1.25 : 0), dt, follow);
      const offset = lateral((frame?.shoulder ?? shoulder) * (lock ? .6 : 1), dt, follow);
      const front = Math.sin(camera.yaw), right = Math.cos(camera.yaw), back = length * Math.cos(camera.pitch);
      pivot.x = subject.x; pivot.y = subject.y + height; pivot.z = subject.z;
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

export interface WalkOptions extends Motion {
  height?: number; bob?: number; stride?: number; yaw?: number; pitch?: number;
  /** Resolve body contact in place, including the ground elevation. */
  collide?: (next: Point3, previous: Readonly<Point3>) => void;
}
export function firstPerson({ height = 1.66, bob = .036, stride = 1.55, yaw = 0, pitch = 0, collide, ...motion }: WalkOptions = {}) {
  const walk = character(motion), next = { x: 0, y: 0, z: 0 };
  let phase = 0, amplitude = 0;
  const camera = {
    x: 0, y: height, z: 0, yaw, pitch, feet: { x: 0, y: 0, z: 0 },
    step(dt: number, move: Axes, look: Axes = zero, options?: Stride) {
      camera.yaw += look.x; camera.pitch = clamp(camera.pitch + look.y, -1.5, 1.5);
      const p = camera.feet;
      walk.x = p.x; walk.z = p.z;
      walk.step(dt, move, camera.yaw, options);
      next.x = walk.x; next.y = p.y; next.z = walk.z;
      collide?.(next, p);
      const travelled = Math.hypot(next.x - p.x, next.z - p.z);
      phase += travelled * Math.PI * 2 / stride;
      amplitude += (Math.min(1, travelled / (dt || 1) / 2) * bob - amplitude) * (1 - Math.exp(-dt * 11));
      camera.x = p.x = next.x; camera.z = p.z = next.z; p.y = next.y;
      camera.y = p.y + height + Math.sin(phase * 2) * amplitude;
      return camera;
    },
  };
  return camera;
}
