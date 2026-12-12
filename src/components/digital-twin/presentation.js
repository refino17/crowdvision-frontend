import { Box3, Ray, Vector3 } from 'three';
import { RESET_VIEW } from './trafficLayout.js';

const approvedViews = {
  reset: RESET_VIEW,
  overhead: { position: [0, 72, 3], target: [0, 0, 0] },
  street: { position: [-13, 2.4, 4], target: [7, 1.6, 1] },
};

const presentationViews = {
  reset: { position: [11, 26, 32], target: [0, 0.7, 0], fov: 48 },
  overhead: { position: [0, 64, 3], target: [0, 0, 0], fov: 47 },
  street: { position: [-14, 2.65, 3.9], target: [7, 1.4, 0], fov: 49 },
  cinematic: { position: [25, 23, 13], target: [0, 0.7, 0], fov: 46 },
};

export function wantsPresentation(value) {
  return value === '1';
}

export function cameraComposition(name, presentation, aspect) {
  const view = (presentation ? presentationViews : approvedViews)[name] ?? approvedViews.reset;
  const fov = view.fov ?? 48;
  if (!presentation || aspect >= 1.15) return { ...view, fov };
  // Preserve horizontal coverage on narrow canvases without changing the
  // camera's position relative to buildings or moving the target off centre.
  const radians = Math.PI / 180;
  return { ...view, fov: Math.min(77, 2 * Math.atan(Math.tan(fov * radians / 2) * 1.15 / aspect) / radians) };
}

export function transitionProgress(elapsed, duration) {
  const t = Math.min(1, Math.max(0, elapsed / duration));
  return t * t * (3 - 2 * t);
}

export function transitionPath(start, end, bounds, clearance) {
  const ray = new Ray();
  const hit = new Vector3();
  const box = new Box3();
  function clear(from, to) {
    const lengthSquared = from.distanceToSquared(to);
    ray.origin.copy(from);
    ray.direction.subVectors(to, from).normalize();
    return !bounds.some(bound => {
      box.copy(bound).expandByScalar(clearance);
      return box.containsPoint(from) ||
        (lengthSquared > 0 && ray.intersectBox(box, hit) && hit.distanceToSquared(from) <= lengthSquared);
    });
  }
  if (clear(start, end)) return [end];
  const highest = bounds.reduce((height, bound) => Math.max(height, bound.max.y), Math.max(start.y, end.y));
  const lift = start.clone().setY(highest + clearance + 1);
  const approach = end.clone().setY(lift.y);
  return clear(start, lift) && clear(lift, approach) && clear(approach, end)
    ? [lift, approach, end] : null;
}
