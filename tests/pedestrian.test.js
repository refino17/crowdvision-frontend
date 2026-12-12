import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { AnimationMixer, Box3, Texture, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import {
  getModelAsset, getPedestrianAsset, getPedestrianCount, getPedestrianLod,
  modelAnimationTime, normalizeModel, pedestrianGround,
} from '../src/components/digital-twin/modelAssets.js';
import { cloneModel, pedestrianClips } from '../src/components/digital-twin/pedestrianAnimation.js';
import { walkGroundOffset } from '../src/components/digital-twin/pedestrianWalk.js';
import { createSimulation } from '../src/components/digital-twin/simulation.js';
import { placeTrackingLabel } from '../src/components/digital-twin/trackingLabels.js';

const simulation = createSimulation();
const people = simulation.actors.filter(actor => actor.kind === 'Person');
const ids = people.map(actor => actor.id);
const expected = {
  'business-man.glb': [782208, 13648, 8852, 10, 10, 17],
  'business-woman.glb': [775436, 14880, 8839, 8, 8, 17],
  'casual-walker-lod0.glb': [1789516, 27997, 19731, 1, 1, 55],
  'casual-walker-lod1.glb': [671280, 8999, 7972, 1, 1, 55],
  'casual-woman.glb': [837100, 13372, 7907, 8, 8, 17],
  'streetwear-man.glb': [1138476, 15252, 13345, 10, 10, 17],
  'streetwear-woman.glb': [827792, 13944, 9831, 10, 10, 17],
};

test('population modes preserve actor IDs, fleet, counts and deterministic assignments', () => {
  assert.deepEqual(ids, Array.from({ length: 18 }, (_, index) => `P-${String(index + 1).padStart(2, '0')}`));
  assert.equal(new Set(simulation.actors.map(actor => actor.id)).size, 30);
  assert.equal(simulation.actors.filter(actor => getModelAsset(actor.id, null)).length, 12);
  assert.deepEqual(simulation.getSnapshot().counts, { cars: 8, trucks: 2, people: 16 });
  assert.equal(getPedestrianCount(null), 6);
  for (const count of [0, 1, 3, 6, 12, 18]) {
    assert.equal(getPedestrianCount(String(count)), count);
    const realistic = ids.filter(id => getPedestrianAsset(id, count, 1));
    assert.equal(realistic.length, count);
    if (count === 1) assert.deepEqual(realistic, ['P-08']);
    if (count === 3) assert.deepEqual(realistic, ['P-08', 'P-09', 'P-10']);
    const types = new Map();
    for (const id of realistic) {
      const asset = getPedestrianAsset(id, count, 1);
      assert.equal(asset, getPedestrianAsset(id, 18, 1));
      types.set(asset.character, (types.get(asset.character) ?? 0) + 1);
      if (asset.character !== 'casualWalker') assert.equal(asset, getPedestrianAsset(id, count, 0));
    }
    if (count >= 6) assert.deepEqual([...types.values()], Array(6).fill(count / 6));
  }
  assert.equal(getPedestrianLod('0', true, 'low', 'reset'), 0);
  assert.equal(getPedestrianLod(null, true, 'ultra', 'street'), 1);
  assert.equal(getPedestrianLod(null, false, 'ultra', 'street'), 0);
  assert.equal(getPedestrianLod(null, false, 'ultra', 'overhead'), 1);
  assert.equal(getPedestrianLod(null, false, 'standard', 'street'), 1);
});

test('pedestrian floor and label placement handle both sidewalks and avoid vehicle rectangles', () => {
  assert.deepEqual([-6, -4.8, 0, 4.8, 6].map(pedestrianGround), [0.13, 0, 0.04, 0, 0.13]);
  const rect = { left: 10, right: 42, top: 30, bottom: 55 };
  const viewport = { width: 80, height: 80 };
  const vehicle = { left: 0, right: 60, top: 0, bottom: 30 };
  const occupied = [];
  assert.deepEqual(placeTrackingLabel(rect, viewport, occupied, [vehicle]), { x: 10, y: 55 });
  assert.deepEqual(placeTrackingLabel(rect, viewport, occupied, [vehicle]), { x: 10, y: 30 });
  assert.equal(placeTrackingLabel(rect, viewport, occupied, [vehicle]), null);
});

const lowest = new Vector3();
const highest = new Vector3();
async function parse(bytes) {
  // Substitute only the image decode. Geometry, materials, skin and clips use the real loader.
  const before = { self: globalThis.self, createImageBitmap: globalThis.createImageBitmap };
  globalThis.self = globalThis;
  globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
  try {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    loader.setKTX2Loader({ load(_url, resolve) { resolve(new Texture()); } });
    return await loader.parseAsync(Uint8Array.from(bytes).buffer, '');
  } finally {
    for (const [key, value] of Object.entries(before)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  }
}

const assets = [...new Set([0, 1].flatMap(lod => ids.map(id => getPedestrianAsset(id, 18, lod))))];
assert.equal(assets.length, Object.keys(expected).length);

for (const asset of assets) {
  const name = asset.url.split('/').at(-1);
  test(`${name} decodes with independent skeletal animation inside the grounded tracking bounds`, async () => {
    const bytes = await readFile(new URL(`../public${asset.url}`, import.meta.url));
    const [length, triangles, vertices, meshCount, materialCount, bones] = expected[name];
    assert.equal(bytes.toString('ascii', 0, 4), 'glTF');
    assert.equal(bytes.readUInt32LE(4), 2);
    assert.equal(bytes.readUInt32LE(8), bytes.length);
    assert.equal(bytes.length, length);
    const jsonEnd = 20 + bytes.readUInt32LE(12);
    const source = JSON.parse(bytes.toString('utf8', 20, jsonEnd));
    assert.equal(jsonEnd + 8 + bytes.readUInt32LE(jsonEnd), bytes.length);
    assert.equal(source.meshes.length, 1);
    assert.equal(source.materials.length, materialCount);
    assert.equal(source.skins.length, 1);
    assert.ok(source.buffers.every(buffer => !buffer.uri));
    assert.ok(source.images.every(image => image.bufferView !== undefined && !image.uri));

    const { scene, animations } = await parse(bytes);
    const first = cloneModel(scene);
    const second = cloneModel(scene);
    const meshes = [];
    first.model.traverse(node => { if (node.isSkinnedMesh) meshes.push(node); });
    assert.equal(meshes.length, meshCount);
    assert.equal(meshes.reduce((sum, mesh) => sum + mesh.geometry.index.count / 3, 0), triangles);
    assert.equal(meshes.reduce((sum, mesh) => sum + mesh.geometry.attributes.position.count, 0), vertices);
    assert.ok(meshes.every(mesh => mesh.geometry.index.array.every(index => index < mesh.geometry.attributes.position.count)));
    const body = meshes[0];
    const other = second.model.getObjectByName(body.name);
    assert.equal(body.geometry, other.geometry);
    assert.equal(body.material, other.material);
    assert.notEqual(body.skeleton, other.skeleton);
    assert.equal(body.skeleton.bones.length, bones);
    assert.ok(body.skeleton.bones.every((bone, index) => bone !== other.skeleton.bones[index]));
    assert.equal(first.skeletons.size, 1);
    assert.ok(meshes.every(mesh => mesh.skeleton === body.skeleton));

    const { walk, idle } = pedestrianClips(first.model, animations, asset);
    const expectedWalk = asset.compressed ? 1.0333333 : 1.1;
    assert.ok(Math.abs(walk.duration - expectedWalk) < 0.0001);
    assert.throws(() => pedestrianClips(first.model, [idle], asset), /walk clip/);
    const invalid = walk.clone();
    invalid.tracks.find(track => track.name === asset.rootTrack).values[2] = 1;
    assert.throws(() => pedestrianClips(first.model, [invalid, idle], asset), /root motion/);

    const instance = normalizeModel(first.model, asset);
    const [width, height, depth] = instance.userData.trackingBounds;
    const tracking = new Box3(lowest.set(-width / 2, -0.006, -depth / 2), highest.set(width / 2, height, depth / 2));
    const mixer = new AnimationMixer(first.model);
    const otherHip = other.skeleton.bones[0].position.clone();
    for (const clip of [walk, idle]) {
      const action = mixer.clipAction(clip).play();
      for (let phase = 0; phase < 65; phase++) {
        const time = phase * clip.duration / 65;
        mixer.setTime(time);
        first.model.parent.position.y = clip === walk
          ? walkGroundOffset(time, clip.duration, asset.walkSoles) : 0.0011 - asset.idleSole;
        instance.updateMatrixWorld(true);
        const pose = new Box3().setFromObject(instance, true);
        assert.ok(tracking.containsBox(pose), `${clip.name} tracking phase ${phase}: ${pose.min.toArray()} / ${pose.max.toArray()}`);
        assert.ok(pose.min.y < 0.012, `${clip.name} sole clearance at phase ${phase}: ${pose.min.y}`);
      }
      action.stop();
    }
    assert.deepEqual(other.skeleton.bones[0].position, otherHip);
    const actor = people[7];
    const firstTime = modelAnimationTime(asset, actor, 0, walk.duration, instance.scale.x);
    const nextTime = modelAnimationTime(asset, actor, 1, walk.duration, instance.scale.x);
    assert.ok(Math.abs(nextTime - firstTime - actor.speed / (asset.strideSpeed * instance.scale.x)) < 1e-9);
    assert.notEqual(firstTime, modelAnimationTime(asset, people[8], 0, walk.duration, instance.scale.x));
  });
}
