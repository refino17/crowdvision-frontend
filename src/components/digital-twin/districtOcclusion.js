import { CORE_EDGE } from './districtLayout.js';
import { districtBuildingGroups } from './districtGeometry.js';

export function districtOccluders(camera, result) {
  result.length = 0;
  const { x, z } = camera;
  if (Math.abs(x) <= CORE_EDGE && Math.abs(z) <= CORE_EDGE) return result;
  const left = Math.min(x, -CORE_EDGE), right = Math.max(x, CORE_EDGE);
  const near = Math.min(z, -CORE_EDGE), far = Math.max(z, CORE_EDGE);
  for (const box of districtBuildingGroups()) {
    if (box.max.x < left || box.min.x > right || box.max.z < near || box.min.z > far) continue;
    result.push(box);
  }
  return result;
}
