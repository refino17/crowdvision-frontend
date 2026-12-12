import { Box3, Group, Vector3 } from 'three';
import { pedestrianProfiles } from './pedestrianProfiles.js';

function vehicle(name, size) {
  return Object.freeze({ url: `/models/${name}.glb`, type: name, scaleAxis: 'z', size, groundY: 0.04 });
}

const sedan = vehicle('sedan', 2.5);
const suv = vehicle('suv', 2.8);
const pickup = vehicle('pickup', 3.05);
export const VEHICLE_ASSETS = Object.freeze({
  'C-02': suv, 'C-03': suv, 'C-04': sedan, 'C-05': pickup, 'C-07': suv,
  'C-08': sedan, 'C-09': sedan, 'C-10': pickup, 'C-12': sedan,
  'T-01': vehicle('bus', 5), 'T-06': vehicle('van', 3.25), 'T-11': vehicle('truck', 3.5),
});
const sedanIds = ['C-04', 'C-08', 'C-09'];
function pedestrian(character, file, compressed = false) {
  const { bounds, ...profile } = pedestrianProfiles[character];
  return Object.freeze({
    ...profile, character, compressed,
    url: `/models/pedestrians/${file}.glb`,
    clip: compressed ? 'walk' : 'Walk',
    idleClip: compressed ? 'idle' : 'Idle',
    rootTrack: compressed ? 'hips.position' : 'Hips.position',
    walkBounds: new Box3(...bounds.map(point => new Vector3(...point))),
  });
}

const casualWalker = [
  pedestrian('casualWalker', 'casual-walker-lod0', true),
  pedestrian('casualWalker', 'casual-walker-lod1', true),
];
const characters = {
  casualWoman: pedestrian('casualWoman', 'casual-woman'),
  businessMan: pedestrian('businessMan', 'business-man'),
  businessWoman: pedestrian('businessWoman', 'business-woman'),
  streetwearMan: pedestrian('streetwearMan', 'streetwear-man'),
  streetwearWoman: pedestrian('streetwearWoman', 'streetwear-woman'),
};

// Rows add one instance of each character and spread the actors across both sidewalks.
const populationRows = [
  ['P-08', 'P-03', 'P-06', 'P-13', 'P-04', 'P-12'],
  ['P-09', 'P-14', 'P-11', 'P-02', 'P-15', 'P-05'],
  ['P-10', 'P-17', 'P-01', 'P-16', 'P-07', 'P-18'],
];
const characterOrder = ['casualWalker', ...Object.keys(characters)];
const pedestrianAssignments = new Map(populationRows.flatMap((row, tier) =>
  row.map((id, index) => [id, { tier: tier + 1, character: characterOrder[index] }])));

export function getPedestrianCount(value, quality, environment) {
  if (['0', '1', '3', '6', '12', '18'].includes(value)) return Number(value);
  return environment && (quality === 'high' || quality === 'ultra') ? 18 : 6;
}

export function getPedestrianLod(value, explicitPopulation, quality, view) {
  if (value === '0' || value === '1') return Number(value);
  if (explicitPopulation) return 1;
  return view === 'street' && (quality === 'high' || quality === 'ultra') ? 0 : 1;
}

export function getModelAsset(actorId, sedanCount) {
  if (sedanCount === null) return VEHICLE_ASSETS[actorId];
  const index = sedanIds.indexOf(actorId);
  return index >= 0 && index < sedanCount ? sedan : undefined;
}

export function getPedestrianAsset(actorId, count, lod, adaptiveLod = false) {
  const assignment = pedestrianAssignments.get(actorId);
  if (!assignment || count === 0) return;
  const { character, tier } = assignment;
  if (count < 6) {
    return character === 'casualWalker' && tier <= count ? casualWalker[lod] : undefined;
  }
  if (tier > count / 6) return;
  if (character !== 'casualWalker') return characters[character];
  return casualWalker[adaptiveLod && actorId !== 'P-08' ? 1 : lod];
}

export function pedestrianGround(x) {
  // The existing pedestrian routes run along Z = ±6.5 and cross these surfaces.
  const distance = Math.abs(x);
  if (distance >= 5) return 0.13;
  return distance <= 4.5 ? 0.04 : 0;
}

export function modelAnimationTime(asset, actor, renderTime, clipDuration, scale) {
  if (!asset.strideSpeed) return renderTime;
  const phase = actor.index / 18 * clipDuration;
  return renderTime * actor.speed / (asset.strideSpeed * scale) + phase;
}

export function normalizeModel(model, asset) {
  const oriented = new Group();
  oriented.rotation.y = asset.yaw ?? 0;
  oriented.add(model);
  oriented.updateMatrixWorld(true);
  const bounds = asset.walkBounds ?? new Box3().setFromObject(oriented, true);
  const size = bounds.getSize(new Vector3());
  const extent = size[asset.scaleAxis ?? 'y'];
  const target = asset.size ?? extent;
  if (!Number.isFinite(extent) || extent <= 0 || !Number.isFinite(target) || target <= 0) {
    throw new Error('Invalid GLB dimensions');
  }
  const scale = target / extent;
  const center = bounds.getCenter(new Vector3());
  const instance = new Group();
  instance.scale.setScalar(scale);
  oriented.position.set(-center.x, -bounds.min.y, -center.z);
  instance.add(oriented);
  instance.userData.trackingAsset = asset.url;
  instance.userData.trackingBounds = size.multiplyScalar(scale).toArray();
  return instance;
}
