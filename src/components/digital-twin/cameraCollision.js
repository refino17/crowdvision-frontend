import { Ray, Vector3 } from 'three';

const skin = 0.005;
const axes = ['x', 'y', 'z'];

export function cameraClearance(camera) {
  const projection = camera.projectionMatrix.elements;
  // A sphere through the four near-plane corners is independent of camera
  // orientation, so turning in place at a wall keeps the entire plane clear.
  return camera.near * Math.hypot(1, 1 / projection[0], 1 / projection[5]) + skin;
}

export function createCameraConstraint(buildingBounds) {
  let bounds;
  let padded = [];
  const previous = new Vector3();
  const previousTarget = new Vector3();
  const candidate = new Vector3();
  const recovered = new Vector3();
  const hit = new Vector3();
  const ray = new Ray();
  let clearance;
  let initialized = false;

  function recover(position, target) {
    if (!padded.some(box => box.containsPoint(position))) return false;

    let nearest = Infinity;
    for (const axis of axes) {
      for (const sign of [-1, 1]) {
        candidate.copy(position);
        // Following an axis can leave one bound and enter an overlapping
        // bound. Each step clears at least one more interval in that direction.
        let enclosing;
        while ((enclosing = padded.find(box => box.containsPoint(candidate)))) {
          candidate[axis] = sign < 0 ? enclosing.min[axis] - skin : enclosing.max[axis] + skin;
        }
        const distance = Math.abs(candidate[axis] - position[axis]);
        if (distance < nearest) {
          nearest = distance;
          recovered.copy(candidate);
        }
      }
    }
    target.add(hit.subVectors(recovered, position));
    position.copy(recovered);
    return true;
  }

  return function constrain(position, target, radius, preset = false, nextBounds = buildingBounds) {
    const boundsChanged = bounds !== nextBounds;
    if (boundsChanged) {
      bounds = nextBounds;
      padded = bounds.map(box => box.clone());
    }
    const resized = boundsChanged || clearance !== radius;
    if (resized) {
      clearance = radius;
      padded.forEach((box, i) => box.copy(bounds[i]).expandByScalar(radius));
    }
    if (!initialized || preset) {
      const changed = recover(position, target);
      previous.copy(position);
      previousTarget.copy(target);
      initialized = true;
      return changed;
    }

    const moved = !position.equals(previous);
    if (!moved && !resized) {
      previousTarget.copy(target);
      return false;
    }

    const recoveredStart = resized && recover(previous, previousTarget);
    if (recoveredStart && !moved) {
      position.copy(previous);
      target.copy(previousTarget);
      return true;
    }
    ray.origin.copy(previous);
    ray.direction.subVectors(position, previous);
    const length = ray.direction.length();
    let travel = length;
    if (length > 0) {
      ray.direction.divideScalar(length);
      for (const box of padded) {
        if (ray.intersectBox(box, hit)) travel = Math.min(travel, hit.distanceTo(previous));
      }
    }
    const blocked = travel < length;
    if (blocked) {
      const distance = Math.max(0, travel - skin);
      ray.at(distance, position);
      target.lerpVectors(previousTarget, target, distance / length);
    }
    const recoveredEnd = recover(position, target);
    previous.copy(position);
    previousTarget.copy(target);
    return blocked || recoveredEnd;
  };
}
