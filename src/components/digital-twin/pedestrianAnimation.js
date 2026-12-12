import { clone } from 'three/addons/utils/SkeletonUtils.js';

export function pedestrianClips(model, animations, asset) {
  const walk = animations.find(clip => clip.name === asset.clip);
  const idle = animations.find(clip => clip.name === asset.idleClip);
  const root = walk?.tracks.find(track => track.name === asset.rootTrack);
  if (!root || root.values.some((value, index) => index % 3 === 2 && Math.abs(value) > 0.001)) {
    throw new Error('Expected a walk clip without forward root motion');
  }
  for (const clip of [walk, idle]) {
    if (!clip || !(clip.duration > 0) || !clip.validate() ||
        !clip.tracks.every(track => model.getObjectByName(track.name.split('.')[0])?.isBone)) {
      throw new Error('Pedestrian clip does not match the rig');
    }
  }
  return { walk, idle };
}

export function cloneModel(source) {
  const model = clone(source);
  const sourceSkins = [];
  source.traverse(child => {
    if (child.isSkinnedMesh) sourceSkins.push(child.skeleton);
  });
  const skeletons = new Map();
  let index = 0;
  model.traverse(child => {
    if (!child.isSkinnedMesh) return;
    const sourceSkeleton = sourceSkins[index++];
    const shared = skeletons.get(sourceSkeleton);
    if (shared) child.bind(shared, child.bindMatrix);
    else skeletons.set(sourceSkeleton, child.skeleton);
  });
  return { model, skeletons };
}
