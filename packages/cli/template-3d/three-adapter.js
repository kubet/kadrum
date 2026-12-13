import { Raycaster } from './three.js';

// Give the spring arm only solid meshes, not pickups, particles or the sky.
export function cameraRay(solids) {
  const caster = new Raycaster(), hits = [];
  return (from, to) => {
    const { origin, direction } = caster.ray;
    origin.copy(from);
    direction.subVectors(to, from);
    caster.far = direction.length();
    direction.normalize();
    hits.length = 0;
    caster.intersectObjects(solids, false, hits);
    return hits.length ? hits[0].distance : Infinity;
  };
}

// A rig looks down -Z; positive yaw turns right and positive pitch looks down.
export function placeCamera(camera, pose) {
  camera.position.copy(pose);
  camera.rotation.set(-pose.pitch, -pose.yaw, 0, 'YXZ');
}

// Cap the full-quality buffer first so the adaptive multiplier always takes effect.
export function resize(renderer, camera, scale) {
  const { clientWidth: w, clientHeight: h } = renderer.domElement;
  if (!w || !h) return;
  const ratio = scale * Math.min(devicePixelRatio, 2, Math.sqrt(2400000 / (w * h)));
  renderer.setSize(Math.round(w * ratio), Math.round(h * ratio), false);
  camera.aspect = w / h;
  camera.fov = Math.min(87, Math.max(58, 2 * Math.atan(0.47 / camera.aspect) * 180 / Math.PI));
  camera.updateProjectionMatrix();
}
