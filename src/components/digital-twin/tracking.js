import { Box3, Matrix4, Ray, Vector3 } from 'three';

const edges = [
  [0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3],
  [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7],
];
const axes = [[-1, 0, -1], [-1, 0, 1], [-1, 1, -1], [-1, 1, 1],
  [1, 0, -1], [1, 0, 1], [1, 1, -1], [1, 1, 1]];

export function createBuildingOccluders(buildings) {
  return buildings.map(({ x, z, w, h, d }) => new Box3(
    new Vector3(x - w / 2, 0, z - d / 2),
    new Vector3(x + w / 2, h, z + d / 2),
  ));
}

// Ray.intersectBox returns the positive exit when the near-plane origin
// is inside. For front-sided district meshes, only entering faces render.
export function hitsOccluder(ray, box, distance, hit, frontSide = false) {
  if (!ray.intersectBox(box, hit) || hit.distanceToSquared(ray.origin) >= distance * distance || distance <= 0) return false;
  if (!frontSide) return true;
  const { direction } = ray;
  const tolerance = 1e-9;
  return (direction.x > 0 && Math.abs(hit.x - box.min.x) < tolerance) ||
    (direction.x < 0 && Math.abs(hit.x - box.max.x) < tolerance) ||
    (direction.y > 0 && Math.abs(hit.y - box.min.y) < tolerance) ||
    (direction.y < 0 && Math.abs(hit.y - box.max.y) < tolerance) ||
    (direction.z > 0 && Math.abs(hit.z - box.min.z) < tolerance) ||
    (direction.z < 0 && Math.abs(hit.z - box.max.z) < tolerance);
}

export function createTracker(occluders) {
  const corners = axes.map(() => new Vector3());
  const projected = new Vector3();
  const clipped = new Vector3();
  const sample = new Vector3();
  const nearPoint = new Vector3();
  const hit = new Vector3();
  const ray = new Ray();
  const localRay = new Ray();
  const inverse = new Matrix4();
  const proxy = new Box3();
  const bounds = { left: 0, right: 0, top: 0, bottom: 0 };

  function include(point, projection) {
    projected.copy(point).applyMatrix4(projection);
    bounds.left = Math.min(bounds.left, projected.x);
    bounds.right = Math.max(bounds.right, projected.x);
    bounds.top = Math.min(bounds.top, projected.y);
    bounds.bottom = Math.max(bounds.bottom, projected.y);
  }

  function isOccluded(distance, districts, detail) {
    for (const box of occluders) {
      if (hitsOccluder(ray, box, distance, hit)) return true;
    }
    if (districts) {
      for (const group of districts) {
        // A ray starting within a group can reach one of its surfaces before
        // leaving its broad bounds. Keep that group in the narrow phase.
        if (!ray.intersectBox(group, hit)) continue;
        for (const { box, tier } of group.parts) {
          if (tier <= detail && hitsOccluder(ray, box, distance, hit, true)) return true;
        }
      }
    }
    return false;
  }

  return function getRectangle(object, dimensions, camera, size, extraOccluders, detail = 3) {
    const [width, height, depth] = dimensions;
    const near = -camera.near;
    const far = -camera.far;
    for (let i = 0; i < axes.length; i++) {
      const [x, y, z] = axes[i];
      corners[i].set(x * width / 2, y * height, z * depth / 2)
        .applyMatrix4(object.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
    }

    bounds.left = bounds.top = Infinity;
    bounds.right = bounds.bottom = -Infinity;
    for (const corner of corners) {
      if (corner.z <= near && corner.z >= far) include(corner, camera.projectionMatrix);
    }
    for (const [start, end] of edges) {
      const a = corners[start];
      const b = corners[end];
      if ((a.z < near && b.z > near) || (b.z < near && a.z > near)) {
        include(clipped.copy(a).lerp(b, (near - a.z) / (b.z - a.z)), camera.projectionMatrix);
      }
      if ((a.z < far && b.z > far) || (b.z < far && a.z > far)) {
        include(clipped.copy(a).lerp(b, (far - a.z) / (b.z - a.z)), camera.projectionMatrix);
      }
    }
    let left = Math.max(-1, bounds.left);
    let right = Math.min(1, bounds.right);
    let top = Math.min(1, bounds.bottom);
    let bottom = Math.max(-1, bounds.top);
    if (left >= right || bottom >= top) return null;

    // Sample within the clipped rectangle and intersect the oriented actor
    // proxy first. This handles viewport slivers without testing scene meshes.
    if (occluders.length || extraOccluders?.length) {
      inverse.copy(object.matrixWorld).invert();
      proxy.min.set(-width / 2, 0, -depth / 2);
      proxy.max.set(width / 2, height, depth / 2);
      let minU = Infinity;
      let maxU = -Infinity;
      let minV = Infinity;
      let maxV = -Infinity;
      let blocked = false;
      for (const [u, v] of visibilitySamples) {
        const x = left + (right - left) * u;
        const y = bottom + (top - bottom) * v;
        nearPoint.set(x, y, -1).unproject(camera);
        sample.set(x, y, 0).unproject(camera);
        ray.origin.copy(nearPoint);
        ray.direction.subVectors(sample, nearPoint).normalize();
        localRay.copy(ray).applyMatrix4(inverse);
        if (!localRay.intersectBox(proxy, sample)) continue;
        sample.applyMatrix4(object.matrixWorld);
        const distance = sample.distanceTo(ray.origin);
        if (isOccluded(distance - 0.02, extraOccluders, detail)) {
          blocked = true;
          continue;
        }
        minU = Math.min(minU, u);
        maxU = Math.max(maxU, u);
        minV = Math.min(minV, v);
        maxV = Math.max(maxV, v);
      }
      if (minU === Infinity) return null;
      if (blocked) {
        // Bound the visible samples with half a grid cell of padding. Keep
        // the full projection when nothing in the actor proxy was blocked.
        const widthNdc = right - left;
        const heightNdc = top - bottom;
        const padding = 0.225;
        right = left + widthNdc * Math.min(1, maxU + padding);
        left += widthNdc * Math.max(0, minU - padding);
        top = bottom + heightNdc * Math.min(1, maxV + padding);
        bottom += heightNdc * Math.max(0, minV - padding);
      }
    }

    bounds.left = (left + 1) * size.width / 2;
    bounds.right = (right + 1) * size.width / 2;
    bounds.top = (1 - top) * size.height / 2;
    bounds.bottom = (1 - bottom) * size.height / 2;
    return bounds;
  };
}

const visibilitySamples = [
  [0.5, 0.5], [0.05, 0.5], [0.95, 0.5], [0.5, 0.05], [0.5, 0.95],
  [0.05, 0.05], [0.95, 0.05], [0.05, 0.95], [0.95, 0.95],
];
