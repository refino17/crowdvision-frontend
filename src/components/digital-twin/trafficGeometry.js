import { BoxGeometry, CylinderGeometry, Matrix4, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { STREET } from './streetGeometry.js';
import { PEDESTRIAN_SIGNALS, STREETLIGHTS, VEHICLE_SIGNALS, STOP_LINES } from './trafficLayout.js';

export const TRAFFIC_DETAIL = {
  low: { sides: 6, brackets: false, trim: false, seams: false },
  standard: { sides: 8, brackets: true, trim: false, seams: false },
  high: { sides: 10, brackets: true, trim: true, seams: false },
  ultra: { sides: 12, brackets: true, trim: true, seams: true },
};

const geometryCache = new Map();
const up = new Vector3(0, 1, 0);
const identity = new Quaternion();

function collect(sides) {
  const prototypes = {
    box: new BoxGeometry(),
    cylinder: new CylinderGeometry(0.5, 0.5, 1, sides, 1),
  };
  const batches = new Map();

  function add(key, type, parent, x, y, z, width, height, depth, rotation = identity) {
    const matrix = new Matrix4().compose(new Vector3(x, y, z), rotation, new Vector3(width, height, depth));
    matrix.premultiply(parent);
    const part = prototypes[type].clone().applyMatrix4(matrix);
    if (!batches.has(key)) batches.set(key, []);
    batches.get(key).push(part);
  }

  return {
    box: (key, parent, x, y, z, w, h, d) => add(key, 'box', parent, x, y, z, w, h, d),
    rod(key, parent, a, b, diameter) {
      const start = new Vector3(...a);
      const direction = new Vector3(...b).sub(start);
      const length = direction.length();
      const center = start.addScaledVector(direction, 0.5);
      const rotation = new Quaternion().setFromUnitVectors(up, direction.normalize());
      add(key, 'cylinder', parent, center.x, center.y, center.z, diameter, length, diameter, rotation);
    },
    finish() {
      for (const prototype of Object.values(prototypes)) prototype.dispose();
      return [...batches].map(([key, parts]) => {
        const geometry = mergeGeometries(parts);
        for (const part of parts) part.dispose();
        return { key, geometry };
      });
    },
  };
}

function transform(x, z, yaw = 0) {
  return new Matrix4().makeRotationY(yaw).setPosition(x, STREET.sidewalkY, z);
}

function makeTrafficGeometry(detail) {
  const { box, rod, finish } = collect(detail.sides);
  const pole = (at, height, diameter) => {
    rod('metal', at, [0, 0, 0], [0, height, 0], diameter);
    box('metal', at, 0, 0.035, 0, diameter + 0.16, 0.07, diameter + 0.16);
    if (detail.trim) rod('metal', at, [0, 0.07, 0], [0, 0.24, 0], diameter + 0.065);
    if (detail.seams) box('case', at, 0, 0.37, diameter / 2, diameter * 0.48, 0.15, 0.012);
  };

  for (const { axis, position, head, yaw } of VEHICLE_SIGNALS) {
    const base = transform(...position);
    const [dx, dz] = head.map((value, index) => value - position[index]);
    pole(base, 4.65, 0.19);
    rod('metal', base, [0, 4.53, 0], [dx, 4.53, dz], 0.115);
    if (detail.brackets) {
      rod('metal', base, [0, 4.03, 0], [dx * 0.19, 4.53, dz * 0.19], 0.066);
    }
    const at = transform(...head, yaw);
    box('case', at, 0, 3.98, 0, 0.38, 0.93, 0.29);
    box('metal', at, 0, 4.47, -0.06, 0.13, 0.24, 0.12);
    for (const [index, color] of ['red', 'amber', 'green'].entries()) {
      const y = 4.27 - 0.29 * index;
      rod(`dark-${color}`, at, [0, y, 0.147], [0, y, 0.172], 0.218);
      rod(`vehicle:${axis}:${color}`, at, [0, y, 0.173], [0, y, 0.192], 0.202);
      if (detail.brackets) box('case', at, 0, y + 0.13, 0.22, 0.27, 0.042, 0.19);
      if (detail.trim) {
        for (const x of [-0.13, 0.13]) box('case', at, x, y + 0.073, 0.214, 0.037, 0.10, 0.14);
      }
    }
    if (detail.seams) box('metal', at, 0, 3.98, -0.151, 0.29, 0.74, 0.018);
  }

  function figure(key, at, y, face, walking) {
    rod(key, at, [0, y + 0.084, face], [0, y + 0.084, face + 0.012], 0.052);
    const limb = (a, b, width) => rod(key, at,
      [a[0], y + a[1], face], [b[0], y + b[1], face], width);
    limb([0, 0.049], [0, -0.035], 0.037);
    if (walking) {
      limb([0, 0.032], [-0.057, -0.007], 0.023);
      limb([0, 0.03], [0.061, 0.003], 0.023);
      limb([0, -0.027], [-0.061, -0.093], 0.026);
      limb([0, -0.028], [0.062, -0.079], 0.026);
    } else {
      for (const sign of [-1, 1]) {
        limb([sign * 0.019, 0.046], [sign * 0.046, -0.024], 0.022);
        limb([sign * 0.012, -0.027], [sign * 0.022, -0.096], 0.025);
      }
    }
  }

  for (const { axis, position, yaw } of PEDESTRIAN_SIGNALS) {
    const at = transform(...position, yaw);
    pole(at, 2.37, 0.095);
    box('case', at, 0, 2.19, 0.096, 0.31, 0.53, 0.145);
    if (detail.brackets) box('case', at, 0, 2.45, 0.193, 0.32, 0.035, 0.15);
    figure('dark-red', at, 2.31, 0.174, false);
    figure('dark-green', at, 2.07, 0.174, true);
    figure(`pedestrian:${axis}:stop`, at, 2.31, 0.213, false);
    figure(`pedestrian:${axis}:walk`, at, 2.07, 0.213, true);
  }

  for (const { position, yaw } of STREETLIGHTS) {
    const at = transform(...position, yaw);
    pole(at, 4.33, 0.125);
    rod('metal', at, [0, 4.28, 0], [0, 4.55, 0.44], 0.087);
    rod('metal', at, [0, 4.55, 0.42], [0, 4.57, 0.96], 0.081);
    box('case', at, 0, 4.55, 1.05, 0.27, 0.112, 0.58);
    box('led', at, 0, 4.487, 1.11, 0.19, 0.018, 0.41);
    if (detail.trim) box('metal', at, 0, 4.615, 1.01, 0.19, 0.032, 0.33);
    if (detail.seams) box('case', at, 0, 4.46, 0.76, 0.16, 0.08, 0.12);
  }

  return finish();
}

export function trafficGeometry(quality) {
  const key = Object.hasOwn(TRAFFIC_DETAIL, quality) ? quality : 'standard';
  if (!geometryCache.has(key)) geometryCache.set(key, makeTrafficGeometry(TRAFFIC_DETAIL[key]));
  return geometryCache.get(key);
}

export function makeStopLineGeometry(improvedSurfaces) {
  const lines = collect(6);
  const world = new Matrix4();
  for (const { x, z, width, depth, axis } of STOP_LINES) {
    const roadY = improvedSurfaces || axis === 'z' ? STREET.roadY : 0.03;
    lines.box('paint', world, x, roadY + 0.0014, z, width, 0.0008, depth);
  }
  return lines.finish()[0].geometry;
}
