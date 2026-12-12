import { Box3, BoxGeometry, Color, ConeGeometry, Float32BufferAttribute, MeshLambertMaterial, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CITY_EDGE, DISTRICT } from './districtLayout.js';

const box = new BoxGeometry();
const crown = new ConeGeometry(0.5, 1, 7);
const pavement = '#aaa69b';
const roadway = '#46484a';
const windowColor = '#536675';
const districtGround = '#c4ccc7';
export const districtMaterial = new MeshLambertMaterial({ vertexColors: true });

function batch() {
  const parts = [];
  return {
    box(x, y, z, w, h, d, color, shape = box) {
      const part = shape.clone().scale(w, h, d).translate(x, y, z);
      const tint = new Color(color);
      const values = new Float32Array(part.attributes.position.count * 3);
      for (let i = 0; i < values.length; i += 3) tint.toArray(values, i);
      part.setAttribute('color', new Float32BufferAttribute(values, 3));
      parts.push(part);
    },
    finish() {
      const merged = mergeGeometries(parts);
      for (const part of parts) part.dispose();
      merged.computeBoundingSphere();
      return merged;
    },
  };
}

function streets({ sx, sz }) {
  const geometry = batch();
  // Maintain the approved top plane at y=0 and join its four edges without an overlap.
  geometry.box(sx * (80 + CITY_EDGE) / 2, -0.26, sz * CITY_EDGE / 2, CITY_EDGE - 80, 0.52, CITY_EDGE, districtGround);
  geometry.box(sx * 40, -0.26, sz * (80 + CITY_EDGE) / 2, 80, 0.52, CITY_EDGE - 80, districtGround);
  const roads = [44, 84, 124];
  const blocks = [[5.8, 38.9], [49.1, 78.9], [89.1, 118.9], [129.1, CITY_EDGE]];
  const addRoad = (grid, start, end, width, y, height, color) => {
    const span = end - start;
    geometry.box(sx * grid, y, sz * (start + end) / 2, width, height, span, color);
    geometry.box(sx * (start + end) / 2, y + 0.0007, sz * grid, span, height, width, color);
  };
  for (const grid of roads) {
    addRoad(grid, 4.5, CITY_EDGE, 7.8, 0.019, 0.04, roadway);
    for (const [start, end] of blocks) {
      for (const side of [-1, 1]) addRoad(grid + side * 4.5, start, end, 1.2, 0.0615, 0.123, pavement);
    }
  }
  // Extend the centre avenues with gaps in their shoulders at the new junctions.
  addRoad(2.25, 80, CITY_EDGE, 4.5, 0.020, 0.04, roadway);
  for (const [start, end] of blocks) {
    addRoad(5.14, Math.max(start, 30), end, 1.28, 0.0615, 0.123, pavement);
  }
  for (let t = 82; t <= 155; t += 7) {
    if ([84, 124].some(junction => Math.abs(junction - t) < 6)) continue;
    geometry.box(sx * 0.06, 0.043, sz * t, 0.10, 0.007, 2.15, '#ccc5ad');
    geometry.box(sx * t, 0.043, sz * 0.06, 2.15, 0.007, 0.10, '#ccc5ad');
  }
  return geometry.finish();
}

function shell(geometry, { x, z, w, d, h, color }) {
  geometry.box(x, h / 2, z, w, h, d, color);
}

const buildingGroups = [];

function trackBuilding(batches) {
  const bounds = new Box3();
  const parts = [];
  buildingGroups.push({ min: bounds.min, max: bounds.max, parts, boundsByTier: [] });
  return batches.map(([batch, tier]) => ({
    box(x, y, z, w, h, d, color) {
      batch.box(x, y, z, w, h, d, color);
      const box = new Box3(new Vector3(x - w / 2, y - h / 2, z - d / 2),
        new Vector3(x + w / 2, y + h / 2, z + d / 2));
      bounds.union(box);
      parts.push({ box, tier });
    },
  }));
}

function architecture({ buildings, towers, parks }) {
  const core = batch(), skyline = batch(), bands = batch(), windows = batch(), roofs = batch();
  for (const building of buildings) {
    const { x, z, w, d, h, color, style } = building;
    const [base, strips, glazing, roof] = trackBuilding([[core, 0], [bands, 1], [windows, 2], [roofs, 3]]);
    shell(base, building);
    core.box(x, 0.064, z, w + 2.3, 0.127, d + 2.3, pavement);
    base.box(x, h + 0.17, z, w * 0.99, 0.34, d * 0.99, style === 0 ? '#8a8d88' : '#9c9b91');
    const floors = Math.max(2, Math.floor((h - 2.6) / 3.0));
    // Strip glazing, punched windows, and inset bays distinguish the three façade families.
    for (let floor = 1; floor <= floors; floor++) {
      const y = 2.1 + floor * 2.55;
      for (const side of [-1, 1]) {
        if (style === 0) {
          strips.box(x, y, z + side * (d / 2 + 0.018), w * 0.84, 1.20, 0.035, windowColor);
          strips.box(x + side * (w / 2 + 0.018), y, z, 0.035, 1.20, d * 0.82, windowColor);
        } else {
          const count = Math.max(2, Math.floor(w / 2.1));
          for (let column = 0; column < count; column++) {
            const wx = x + ((column + 0.5) / count - 0.5) * w * 0.90;
            glazing.box(wx, y, z + side * (d / 2 + 0.019), style === 1 ? 1.16 : 1.45, 1.4, 0.036,
              style === 1 ? '#60717a' : '#657985');
          }
          for (let column = 0; column < 4; column++) {
            const wz = z + ((column + 0.5) / 4 - 0.5) * d * 0.89;
            glazing.box(x + side * (w / 2 + 0.019), y, wz, 0.036, 1.35, 1.28, windowColor);
          }
        }
      }
    }
    strips.box(x, 1.52, z - d / 2 - 0.035, w * 0.70, 2.5, 0.06, '#65747b');
    roof.box(x - w * 0.17, h + 0.63, z + d * 0.12, w * 0.25, 0.58, d * 0.23, color);
    if (style === 1) roof.box(x, 2.57, z - d / 2 - 0.32, w * 0.83, 0.17, 0.75, '#88837a');
  }
  for (const tower of towers) {
    const [base, trim] = trackBuilding([[skyline, 0], [roofs, 3]]);
    shell(base, tower);
    const { x, z, w, d, h, style } = tower;
    if (style !== 1) base.box(x, h + 0.98, z, w * 0.72, 1.96, d * 0.74, '#8998a4');
    if (style === 2) trim.box(x, h * 0.55, z - d / 2 - 0.015, w * 0.68, h * 0.75, 0.03, '#80929d');
  }
  for (const { x, z } of parks) {
    core.box(x, 0.06, z, 11, 0.119, 6, '#7b896c');
    for (const dx of [-3.2, 0, 3.1]) {
      bands.box(x + dx, 0.84, z, 0.27, 1.68, 0.27, '#767264');
      bands.box(x + dx, 2.1, z, 2.3, 2.75, 2.25, '#768961', crown);
    }
  }
  return [core.finish(), skyline.finish(), bands.finish(), windows.finish(), roofs.finish()];
}

let geometry;
export function districtGeometry() {
  geometry ??= DISTRICT.map(quadrant => [streets(quadrant), ...architecture(quadrant)]);
  return geometry;
}

export function districtBuildingGroups() {
  districtGeometry();
  return buildingGroups;
}

export function districtCollisionBounds(tier) {
  return districtBuildingGroups().map(group => {
    group.boundsByTier[tier] ??= group.parts.reduce((bounds, part) =>
      part.tier <= tier ? bounds.union(part.box) : bounds, new Box3());
    return group.boundsByTier[tier];
  });
}
