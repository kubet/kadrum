import * as rigs from '../src/contacts.js';
import type { Facing, Point3 } from '../src/rigs.js';
import { motionRun, routes } from '../../../examples/3d-game/motion.js';

const distance = (a: Point3, b: Point3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const arc = (a: Facing, b: Facing) => Math.abs(Math.atan2(Math.sin(a.yaw - b.yaw), Math.cos(a.yaw - b.yaw)));

/** Measure the same inputs as the interactive example, sampling common instants at 30 Hz. */
export function trace(route: 0 | 1, hz: number, interrupted: boolean, reduced: boolean) {
  const run = motionRun(rigs, route, interrupted, reduced);
  const { body, camera } = run.scene;
  const samples: Facing[] = [], cameras: Facing[] = [];
  let bodyStep = 0, cameraStep = 0, cameraTurn = 0, turn = 0, handoff = 0, drift = 0, lag = 0, holdSamples = 0;
  const last = { ...body }, lens = { ...camera };
  const edges: string[] = [], times: number[] = [];
  let left: Point3 | undefined, right: Point3 | undefined;
  for (let i = 1; i <= Math.round(routes[route].duration * hz); i++) {
    const scene = run.step(1 / hz);
    const { frame, time } = scene;
    bodyStep = Math.max(bodyStep, distance(body, last));
    cameraStep = Math.max(cameraStep, distance(camera, lens));
    cameraTurn = Math.max(cameraTurn, arc(camera, lens));
    turn = Math.max(turn, arc(body, last));
    if (frame.transition) {
      edges.push(frame.transition);
      times.push(i / hz);
    }
    if (frame.state === 'hang' && time < 2.2) {
      left ??= { ...frame.contacts.left }; right ??= { ...frame.contacts.right };
      drift = Math.max(drift, distance(left!, frame.contacts.left), distance(right!, frame.contacts.right));
      holdSamples++;
    }
    if ('motion' in scene && frame.state === 'mounted') {
      handoff = Math.max(handoff, distance(body, frame.contacts.seat));
      lag = Math.max(lag, Math.hypot(camera.x - scene.motion.pose.x, camera.z - scene.motion.pose.z));
    }
    if (frame.transition === 'free' && frame.contacts.release) {
      handoff = Math.max(handoff, distance(body, frame.contacts.release));
    }
    if (i % (hz / 30) === 0) {
      samples.push({ ...body }); cameras.push({ ...camera });
    }
    Object.assign(last, body); Object.assign(lens, camera);
  }
  return { route, hz, interrupted, reduced, edges, times, bodyStep, turn, cameraStep, cameraTurn, drift,
    holdSamples, handoff, lag, samples, cameras };
}

interface Samples { samples: Facing[]; cameras: Facing[]; times: number[] }
export function difference(a: Samples, b: Samples) {
  return {
    body: Math.max(...a.samples.map((p, i) => distance(p, b.samples[i]!))),
    camera: Math.max(...a.cameras.map((p, i) => distance(p, b.cameras[i]!))),
    timing: Math.max(...a.times.map((t, i) => Math.abs(t - b.times[i]!))),
  };
}
