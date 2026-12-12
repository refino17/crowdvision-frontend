import { Box3, Vector3 } from 'three';
import { BUILDINGS } from './cityLayout.js';
import { normalizeModel } from './modelAssets.js';

export const officeLot = BUILDINGS.find(({ x, z }) => x === 17 && z === -17);
const office = {
  url: '/models/buildings/office-building2.glb',
  name: 'Mid-Rise Office Building',
  height: 13,
  // Stop the wall proxy short of the +Z entrance canopy.
  boxes: [[[-0.700, -0.948, -0.789], [0.699, 0.946, 0.632]]],
};
const tower = {
  url: '/models/buildings/office-building.glb',
  name: 'Modern Office Skyscraper',
  height: 17.5,
  // The shaft and crown are narrower than the ground-level plaza.
  boxes: [
    [[-0.231, -0.898, -0.229], [0.231, 0.744, 0.228]],
    [[-0.180, 0.744, -0.184], [0.178, 0.950, 0.181]],
  ],
};

export const buildingPlacements = BUILDINGS.map(lot => ({
  lot,
  asset: lot.x === lot.z ? tower : office,
  yaw: lot.z > 0 ? Math.PI : 0,
}));

export function getBuildingCount(comparison, quality) {
  if (comparison === '0' || quality === 'low') return 0;
  return comparison === '1' ? 1 : 4;
}

export function getBuildingPlacements(count) {
  if (count === 4) return buildingPlacements;
  return count === 1 ? buildingPlacements.filter(({ lot }) => lot === officeLot) : [];
}

export function prepareBuilding(gltf, placement) {
  if (!gltf?.scene) return null;
  const { lot, asset, yaw } = placement;
  const instance = normalizeModel(gltf.scene.clone(), { size: asset.height, yaw });
  instance.position.set(lot.x, 0.13, lot.z);
  instance.name = asset.name;
  const [width, height, depth] = instance.userData.trackingBounds;
  if (![width, height, depth].every(value => Number.isFinite(value) && value > 0) ||
      width > lot.w || depth > lot.d) return null;

  instance.traverse(child => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  instance.updateMatrixWorld(true);
  const sourceToWorld = instance.children[0].matrixWorld;
  const occluders = asset.boxes.map(([min, max]) =>
    new Box3(new Vector3(...min), new Vector3(...max)).applyMatrix4(sourceToWorld));
  return { instance, occluders, lot };
}
