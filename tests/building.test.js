import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Box3, BoxGeometry, Group, Mesh, MeshBasicMaterial, Object3D, PerspectiveCamera, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { buildingPlacements, getBuildingCount, getBuildingPlacements, officeLot, prepareBuilding } from '../src/components/digital-twin/buildingAsset.js';
import { BUILDINGS } from '../src/components/digital-twin/cityLayout.js';
import { PRESETS } from '../src/components/digital-twin/quality.js';
import { createSimulation } from '../src/components/digital-twin/simulation.js';
import { registerTrackingMarker } from '../src/components/digital-twin/trackingLabels.js';
import { createBuildingOccluders, createTracker } from '../src/components/digital-twin/tracking.js';

test('building comparisons keep the Phase 1 lot and select two instances of each asset for the full scene', () => {
  assert.equal(BUILDINGS.length, 4);
  assert.deepEqual(getBuildingPlacements(0), []);
  const [original] = getBuildingPlacements(1);
  assert.equal(original.lot, officeLot);
  assert.equal(original.asset.url, '/models/buildings/office-building2.glb');
  assert.deepEqual(getBuildingPlacements(4).map(({ lot }) => lot), BUILDINGS);
  assert.deepEqual([...new Set(buildingPlacements.map(({ asset }) => asset))].map(asset =>
    buildingPlacements.filter(placement => placement.asset === asset).length), [2, 2]);
  for (const quality of Object.keys(PRESETS)) {
    assert.equal(getBuildingCount('0', quality), 0);
    assert.equal(getBuildingCount('1', quality), quality === 'low' ? 0 : 1);
    assert.equal(getBuildingCount('4', quality), quality === 'low' ? 0 : 4);
    assert.equal(getBuildingCount(null, quality), quality === 'low' ? 0 : 4);
  }
  assert.equal(prepareBuilding(null, original), null);
  const scene = new Group();
  scene.add(new Mesh(new BoxGeometry(16, 1, 16), new MeshBasicMaterial()));
  assert.equal(prepareBuilding({ scene }, original), null);
});

const buildings = [
  ['office-building.glb', 3288940, 26665, 19700, 'f6bab27b34aa3662016b8922b5dfe0c3e0be509fb305601e3f1e55a5e6bc3b30'],
  ['office-building2.glb', 2621840, 21857, 19312, '13679ceaf52dec9bf4b8d28b822891d744872c52e994219dc83686f0740ebbab'],
];

for (const [file, length, vertices, triangles, checksum] of buildings) {
  test(`${file} retains its audited GLB structure and decoded geometry`, async () => {
    const bytes = await readFile(new URL(`../public/models/buildings/${file}`, import.meta.url));
    assert.equal(bytes.length, length);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), checksum);
    assert.equal(bytes.toString('ascii', 0, 4), 'glTF');
    assert.equal(bytes.readUInt32LE(4), 2);
    assert.equal(bytes.readUInt32LE(8), bytes.length);
    const end = 20 + bytes.readUInt32LE(12);
    assert.equal(end + 8 + bytes.readUInt32LE(end), bytes.length);
    const gltf = JSON.parse(bytes.toString('utf8', 20, end));
    assert.equal(gltf.meshes.length, 1);
    assert.equal(gltf.meshes[0].primitives.length, 1);
    assert.equal(gltf.materials.length, 1);
    assert.equal(gltf.materials[0].alphaMode, 'OPAQUE');
    assert.equal(gltf.images.length, 3);
    assert.ok(gltf.images.every(image => image.mimeType === 'image/jpeg' && image.bufferView !== undefined && !image.uri));
    assert.ok(gltf.buffers.every(buffer => !buffer.uri));
    assert.deepEqual(gltf.extensionsRequired ?? [], []);

    const previousSelf = globalThis.self;
    const previousImageBitmap = globalThis.createImageBitmap;
    globalThis.self = globalThis;
    globalThis.createImageBitmap = async () => ({ width: 2048, height: 2048 });
    try {
      const decoded = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, '');
      const mesh = decoded.scene.getObjectByProperty('isMesh', true);
      assert.equal(mesh.geometry.attributes.position.count, vertices);
      assert.equal(mesh.geometry.index.count / 3, triangles);
      assert.ok(mesh.geometry.index.array.every(index => index < vertices));
      const placements = buildingPlacements.filter(({ asset }) => asset.url.endsWith(`/${file}`));
      assert.equal(placements.length, 2);
      const results = placements.map(placement => prepareBuilding(decoded, placement));
      assert.notEqual(results[0].instance, results[1].instance);
      for (const [index, { instance, occluders, lot }] of results.entries()) {
        const { yaw, asset } = placements[index];
        const world = new Box3().setFromObject(instance, true);
        assert.ok(Math.abs(world.min.y - 0.13) < 1e-6);
        assert.ok(Math.abs(world.max.y - asset.height - 0.13) < 1e-6);
        assert.ok(world.min.x >= lot.x - lot.w / 2 && world.max.x <= lot.x + lot.w / 2);
        assert.ok(world.min.z >= lot.z - lot.d / 2 && world.max.z <= lot.z + lot.d / 2);
        assert.ok(lot.x > 0 ? world.min.x > 6.5 : world.max.x < -6.5);
        assert.ok(lot.z > 0 ? world.min.z > 6.5 : world.max.z < -6.5);
        assert.equal(instance.children[0].rotation.y, yaw);
        assert.ok(occluders.every(box => world.clone().expandByScalar(0.003).containsBox(box)));
        const runtimeMesh = instance.getObjectByProperty('isMesh', true);
        assert.equal(runtimeMesh.geometry, mesh.geometry);
        assert.equal(runtimeMesh.material, mesh.material);
        assert.equal(runtimeMesh.material.map, mesh.material.map);
        assert.equal(runtimeMesh.castShadow && runtimeMesh.receiveShadow, true);

        const boxes = BUILDINGS.flatMap(candidate =>
          candidate === lot ? occluders : createBuildingOccluders([candidate]));
        const getRectangle = createTracker(boxes);
        const camera = new PerspectiveCamera(48, 1, 0.2, 220);
        camera.position.set(lot.x, 2.4, 0);
        const behind = lot.z + Math.sign(lot.z) * 8;
        camera.lookAt(lot.x, 1, behind);
        camera.updateMatrixWorld();
        const actor = new Object3D();
        const viewport = { width: 800, height: 800 };
        actor.position.set(lot.x, 0.13, behind);
        actor.updateMatrixWorld();
        assert.equal(getRectangle(actor, [0.6, 1.7, 1], camera, viewport), null);
        actor.position.z = Math.sign(lot.z) * 6.5;
        actor.updateMatrixWorld();
        assert.ok(getRectangle(actor, [0.6, 1.7, 1], camera, viewport));
      }
    } finally {
      if (previousSelf === undefined) delete globalThis.self;
      else globalThis.self = previousSelf;
      if (previousImageBitmap === undefined) delete globalThis.createImageBitmap;
      else globalThis.createImageBitmap = previousImageBitmap;
    }
  });
}

test('tracking identities and initial counters are independent of architecture', () => {
  const simulation = createSimulation();
  const ids = simulation.actors.map(actor => actor.id);
  assert.equal(ids.length, 30);
  assert.equal(new Set(ids).size, 30);
  assert.equal(ids.filter(id => /^P-/.test(id)).length, 18);
  assert.deepEqual(simulation.getSnapshot().counts, { cars: 8, trucks: 2, people: 16 });
});

test('marker replacement and stale cleanup keep exactly one current owner for P-04 and P-14', () => {
  const registry = new Map();
  for (const id of ['P-04', 'P-14']) {
    const old = { style: {} };
    const next = { style: {} };
    const detachOld = registerTrackingMarker(registry, id, old);
    old.style.display = 'block';
    const detachNext = registerTrackingMarker(registry, id, next);
    assert.equal(old.style.display, 'none');
    next.style.display = 'block';
    detachOld();
    assert.equal(registry.get(id), next);
    assert.equal(next.style.display, 'block');
    assert.equal(registry.size, 1);
    detachNext();
    assert.equal(next.style.display, 'none');
    assert.equal(registry.size, 0);
  }
});

test('partial building occlusion reduces the projected rectangle toward the visible side', () => {
  const camera = new PerspectiveCamera(48, 1, 0.2, 220);
  camera.position.set(0, 1, 10);
  camera.lookAt(0, 1, 0);
  camera.updateMatrixWorld();
  const actor = new Object3D();
  actor.updateMatrixWorld();
  const dimensions = [2, 2, 1];
  const viewport = { width: 800, height: 800 };
  const baseline = createTracker([])(actor, dimensions, camera, viewport);
  const wall = new Box3(new Vector3(-5, -1, 4), new Vector3(0.05, 4, 5));
  const visible = createTracker([wall])(actor, dimensions, camera, viewport);
  assert.ok(visible);
  assert.ok(visible.left > baseline.left + 25);
  assert.equal(visible.right, baseline.right);
  assert.equal(visible.top, baseline.top);
  wall.max.x = 5;
  assert.equal(createTracker([wall])(actor, dimensions, camera, viewport), null);
});
