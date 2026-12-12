import { BUILDINGS } from './cityLayout.js';
import { STREET } from './streetGeometry.js';

const model = (id, file, size, scaleAxis = 'y', yaw = 0) => ({
  id, source: `/models/environment/${file}.glb`,
  url: `/models/environment/optimized/${file}.glb`, size, scaleAxis, yaw,
});

export const ENVIRONMENT_ASSETS = {
  oak: model('CV-E001', 'oak-tree', 3.65),
  poplar: model('CV-E002', 'poplar-tree', 4.8),
  shrub: model('CV-E003', 'green-bush', 0.68),
  bench: model('CV-E004', 'park-bench', 1.75, 'x'),
  bin: model('CV-E005', 'street-bin', 0.95),
  rack: model('CV-E006', 'bike-rack', 1.8, 'x'),
};

export function wantsEnvironment(comparison) {
  return comparison !== '0';
}

export function environmentQuality(quality) {
  if (quality === 'low') return { models: null, grass: 'flat', anisotropy: 1, castShadows: false, receiveShadows: false };
  if (quality === 'ultra') return { models: 'ultra', grass: 'pbr', anisotropy: 8, castShadows: true, receiveShadows: true };
  if (quality === 'high') return { models: 'high', grass: 'pbr', anisotropy: 4, castShadows: false, receiveShadows: true };
  return { models: null, grass: 'diffuse', anisotropy: 2, castShadows: false, receiveShadows: true };
}

export const LAWN_RISE = 0.047;
export const PLAZAS = BUILDINGS.map((lot, index) => {
  const sx = Math.sign(lot.x), sz = Math.sign(lot.z);
  const offset = [0.15, 0.65, -0.15, 0.35][index];
  const place = (kind, x, z, radius, yaw = 0, scale = 1, onLawn = false) => ({
    kind, x: sx * x, z: sz * z, radius, yaw, scale,
    y: STREET.sidewalkY + (onLawn ? LAWN_RISE : 0),
  });
  return {
    lot,
    lawn: { x: sx * 27.43, z: sz * (18.9 + offset), width: 4.55, depth: 16.4 },
    objects: [
      place('oak', 27.45, 13.25 + offset, 2.3, index * 1.1, index === 3 ? 0.89 : 1, true),
      place('oak', 27.35, 23.7 + offset, 2.2, 1.9 - index * 0.8, 0.94, true),
      place('poplar', 27.8, 18.4 + offset, 1.09, 0.8 + index, 0.91 + index * 0.025, true),
      ...[[26.15, 11.65], [28.6, 16.55], [26.15, 20.7], [28.45, 26.05]].map(([x, z], i) =>
        place('shrub', x, z + offset, 0.59, i * 1.6 + index, 0.88 + i * 0.055, true)),
      place('bench', 25.15, 9.48, 1.02, -sx * Math.PI / 2),
      place('bench', 24.05, 26.15 + offset, 1.02, -sx * Math.PI / 2),
      place('bin', 23.6, 8.9, 0.42, index),
      ...(sx !== sz ? [place('rack', 16.4, 26.8, 0.95, sz < 0 ? 0 : Math.PI)] : []),
      ...[9.35, 10.35, 11.35, 12.35].map(x => place('bollard', x, 8.75, 0.12)),
      place('planter', 8.5, 15.65 + offset, 0.65, 0.15),
      place('planter', 8.75, 22.5 + offset, 0.65, -0.25),
    ],
  };
});
