import {
  BoxGeometry, CylinderGeometry, IcosahedronGeometry, Matrix4, MeshStandardMaterial, Object3D,
  PlaneGeometry, TorusGeometry, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const box = (x, y, z, w, h, d) => new BoxGeometry(w, h, d).translate(x, y, z);
const cylinder = (x, y, z, top, bottom, height) =>
  new CylinderGeometry(top, bottom, height, 8).translate(x, y, z);
const foliage = (x, y, z, w, h, d) =>
  new IcosahedronGeometry(1, 1).scale(w, h, d).translate(x, y, z);
const material = (color, metalness = 0) => new MeshStandardMaterial({ color, roughness: 0.82, metalness });
const wood = material('#99663f');
const bark = material('#5c4536');
const leaf = material('#47683d');
const newLeaf = material('#5c783e');
const metal = material('#374649', 0.34);
const stone = material('#a39d8c');
const marker = material('#d1c7a4');
const soil = material('#454033');

function part(material, ...pieces) {
  const geometry = mergeGeometries(pieces);
  for (const piece of pieces) piece.dispose();
  return { geometry, material };
}

export const PROCEDURAL_ENVIRONMENT = {
  oak: [
    part(bark, cylinder(0, 0.97, 0, 0.09, 0.16, 1.94)),
    part(leaf, foliage(-0.39, 2.43, 0.14, 1.04, 0.98, 1.06),
      foliage(0.57, 2.40, -0.15, 0.91, 0.89, 0.96)),
    part(newLeaf, foliage(0.04, 2.86, 0.03, 0.98, 0.8, 1.0)),
  ],
  poplar: [
    part(bark, cylinder(0, 1.1, 0, 0.06, 0.12, 2.2)),
    part(newLeaf, foliage(-0.13, 2.46, 0.02, 0.62, 1.35, 0.59),
      foliage(0.08, 3.63, -0.02, 0.58, 1.17, 0.56)),
  ],
  shrub: [part(leaf, foliage(-0.14, 0.28, 0, 0.27, 0.28, 0.31),
    foliage(0.14, 0.37, 0, 0.29, 0.31, 0.28))],
  bench: [
    part(metal, ...[-0.63, 0.63].flatMap(x => [box(x, 0.23, 0.2, 0.08, 0.46, 0.07),
      box(x, 0.43, -0.27, 0.08, 0.86, 0.07), box(x, 0.38, 0, 0.08, 0.05, 0.55)])),
    part(wood, ...[-0.19, 0, 0.19].map(z => box(0, 0.43, z, 1.75, 0.065, 0.16)),
      ...[0.61, 0.79].map(y => box(0, y, -0.26, 1.75, 0.155, 0.065))),
  ],
  bin: [part(metal, cylinder(0, 0.425, 0, 0.25, 0.22, 0.85),
    cylinder(0, 0.89, 0, 0.17, 0.26, 0.12))],
  rack: [part(metal, ...[-0.65, 0, 0.65].map(x =>
    new TorusGeometry(0.27, 0.033, 6, 10, Math.PI).rotateY(Math.PI / 2).translate(x, 0.47, 0)),
  ...[-0.65, 0, 0.65].flatMap(x => [-0.27, 0.27].map(z => cylinder(x, 0.235, z, 0.032, 0.032, 0.47))))],
  bollard: [
    part(metal, cylinder(0, 0.42, 0, 0.075, 0.08, 0.84), cylinder(0, 0.035, 0, 0.105, 0.105, 0.07)),
    part(marker, cylinder(0, 0.74, 0, 0.078, 0.078, 0.046)),
  ],
  planter: [
    part(stone, cylinder(0, 0.25, 0, 0.45, 0.36, 0.5)),
    part(soil, cylinder(0, 0.5, 0, 0.39, 0.39, 0.02)),
    part(newLeaf, foliage(0.1, 0.62, 0.01, 0.26, 0.25, 0.28),
      foliage(-0.12, 0.58, 0, 0.23, 0.19, 0.23)),
  ],
};

export const lawnEdge = { geometry: new BoxGeometry(), material: stone };
export const grassGeometry = new PlaneGeometry().rotateX(-Math.PI / 2);

export function modelTransform(bounds, asset) {
  const size = bounds.getSize(new Vector3());
  const center = bounds.getCenter(new Vector3());
  const extent = size[asset.scaleAxis];
  if (!Number.isFinite(extent) || extent <= 0 || !Number.isFinite(bounds.min.y)) throw new Error('Invalid environment bounds');

  const rotation = new Matrix4().makeRotationY(asset.yaw);
  const scale = asset.size / extent;
  return rotation.multiply(new Matrix4().makeScale(scale, scale, scale))
    .multiply(new Matrix4().makeTranslation(-center.x, -bounds.min.y, -center.z));
}

const prepared = new WeakMap();
export function prepareEnvironmentModel(gltf, asset) {
  if (!gltf?.scene) return null;
  if (!prepared.has(gltf)) {
    const levels = {};
    for (const level of ['high', 'ultra']) {
      const mesh = gltf.scene.getObjectByName(level);
      if (!mesh?.isMesh || Array.isArray(mesh.material)) continue;
      mesh.geometry.computeBoundingBox();
      levels[level] = [{ geometry: mesh.geometry, material: mesh.material,
        transform: modelTransform(mesh.geometry.boundingBox, asset) }];
    }
    prepared.set(gltf, levels);
  }
  return prepared.get(gltf);
}

export function environmentParts(models, kind, level) {
  return models?.[kind]?.[level] ?? PROCEDURAL_ENVIRONMENT[kind];
}

export function instanceTransform(placement, localTransform) {
  const instance = new Object3D();
  instance.position.set(placement.x, placement.y, placement.z);
  instance.rotation.y = placement.yaw;
  instance.scale.setScalar(placement.scale);
  instance.updateMatrix();
  return localTransform ? instance.matrix.multiply(localTransform) : instance.matrix;
}
