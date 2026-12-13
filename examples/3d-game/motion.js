// Two repeatable input tracks. No sampled poses: scrubbing restarts the simulation.
export const routes = [
  { name: 'Canyon', labels: ['Approach', 'Catch', 'Hanging turn', 'Pull', 'Planted finish'],
    cuts: [0, 1.2, 2.2, 3.6, 4.16], marks: [.54, 1.65, 2.67, 3.84, 4.76], duration: 5.2 },
  { name: 'Transit', labels: ['Moving support', 'Mount', 'Gait change', 'Turn', 'Clear dismount'],
    cuts: [0, .8, 1.56, 2.7, 4.8], marks: [.56, 1.23, 2.55, 3.49, 5.74], duration: 6.4 },
];

export const lipHeight = 2.16, bend = .54, angle = Math.PI / 3;
const ground = { y: 0, normal: { x: 0, y: 1, z: 0 } };
const level = () => ground;
const fits = () => true;
const smooth = x => x * x * (3 - 2 * x);

function canyon({ traversal }, interrupted, reduced) {
  const body = { x: 0, y: 0, z: 1.93, yaw: 0 };
  const lip = { id: 'front', x: 0, y: lipHeight, z: 0, nx: 0, nz: 1 };
  const side = { id: 'side', x: bend, y: lipHeight, z: 0, nx: Math.sin(angle), nz: Math.cos(angle) };
  const top = { x: bend - .45 * side.nx, y: lipHeight, z: -.45 * side.nz, yaw: -angle };
  let blocked = false;
  const rig = traversal({
    lip(at, travel, held) {
      if (!held) return lip;
      if (held.x + travel >= bend - 1e-8) return side;
      lip.x = held.x + travel;
      return lip;
    },
    crest: () => blocked ? null : top,
    fits, reach: 1.88, offset: .31, span: .5,
  });
  const scene = { body, reduced, time: 0, camera: { ...body }, frame: rig.step(0, body) };
  const input = { travel: 0, action: undefined };
  const previous = { ...body }, keys = Object.keys(body);
  return {
    scene,
    step(dt) {
      const t = scene.time, end = t + dt;
      input.action = undefined;
      input.travel = t >= 2.2 - 1e-8 && t < 2.7 - 1e-8 ? 1.2 : 0;
      blocked = interrupted && t >= 3.8 - 1e-8 && t < 4.2 - 1e-8;
      if (t < 1.2 - 1e-8) {
        body.z = 1.93 - 1.62 * smooth(end / 1.2);
        body.y = .32 * smooth(Math.max(0, (end - .93) / .27));
      } else if (Math.abs(t - 1.2) < 1e-8) input.action = 'catch';
      if (Math.abs(t - 3.6) < 1e-8 || (interrupted && Math.abs(t - 4.4) < 1e-8)) input.action = 'pull';
      const frame = rig.step(dt, body, input);
      Object.assign(body, frame.pose);
      // Integrate a linearly moving target rather than holding the newest sample for the whole frame.
      const a = -Math.expm1(-10 * dt);
      for (const key of keys) {
        scene.camera[key] += (previous[key] - scene.camera[key]) * a + (body[key] - previous[key]) * (1 - a / (10 * dt));
        previous[key] = body[key];
      }
      scene.time = end;
      return scene;
    },
  };
}

function transit({ mountedMotion, seatTransfer }, interrupted, reduced) {
  const base = { x: 0, y: 0, z: 0, yaw: 0 };
  const seat = { ...base, y: .95 }, deck = { ...base, x: .79, z: 1.48 };
  const body = { ...deck }, exit = { ...deck };
  const drive = mountedMotion({ surface: level, clearance: fits, height: .93, bob: .046, stride: 2.3 });
  const speed = { speed: .68, turn: 0, reducedMotion: reduced };
  let blocked = false;
  const rig = seatTransfer({ seat: () => seat, origin: () => deck, release: side => side < 0 || blocked ? null : exit });
  const motion = drive.step(0, base, speed);
  const scene = { body, base, deck, reduced, time: 0, camera: motion.camera, motion, frame: rig.step(0, body) };
  return {
    scene,
    step(dt) {
      const t = scene.time;
      speed.speed = t < 1.6 - 1e-8 ? .68 : t < 2.1 - 1e-8 ? 2.1 : t < 3.6 - 1e-8 ? 5.8 : 0;
      speed.turn = t >= 2.7 - 1e-8 && t < 3.6 - 1e-8 ? .95 : 0;
      Object.assign(base, drive.step(dt, base, speed).pose);
      Object.assign(seat, base); seat.y += .95;
      deck.z = base.z + 1.48;
      exit.x = base.x + 1.08 * Math.cos(base.yaw) - .67 * Math.sin(base.yaw);
      exit.z = base.z + 1.08 * Math.sin(base.yaw) + .67 * Math.cos(base.yaw);
      exit.yaw = base.yaw;
      if (t < 2 && scene.frame.state === 'free') Object.assign(body, deck);
      blocked = interrupted && t >= 5 - 1e-8 && t < 5.4 - 1e-8;
      let action;
      if (Math.abs(t - .8) < 1e-8 || (interrupted && Math.abs(t - 1.6) < 1e-8)) action = 'mount';
      if (interrupted && Math.abs(t - 1.1) < 1e-8) action = 'abort';
      if (Math.abs(t - 4.8) < 1e-8 || (interrupted && Math.abs(t - 5.6) < 1e-8)) action = 'dismount';
      Object.assign(body, rig.step(dt, body, action).pose);
      scene.time += dt;
      return scene;
    },
  };
}

export function motionRun(rigs, route, interrupted = false, reduced = false) {
  return route === 0 ? canyon(rigs, interrupted, reduced) : transit(rigs, interrupted, reduced);
}
