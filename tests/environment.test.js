import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Box3, NoColorSpace, SRGBColorSpace, Texture, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ENVIRONMENT_ASSETS, environmentQuality, LAWN_RISE, PLAZAS, wantsEnvironment } from '../src/components/digital-twin/environmentLayout.js';
import { environmentParts, instanceTransform, modelTransform, prepareEnvironmentModel } from '../src/components/digital-twin/environmentGeometry.js';
import { BUILDINGS } from '../src/components/digital-twin/cityLayout.js';
import { getBuildingCount } from '../src/components/digital-twin/buildingAsset.js';
import { intersectionSignals } from '../src/components/digital-twin/intersectionSignals.js';
import { nextQuality } from '../src/components/digital-twin/quality.js';
import { createSimulation } from '../src/components/digital-twin/simulation.js';
import { STREET } from '../src/components/digital-twin/streetGeometry.js';
import { createStreetLibrary, flatStreetMaterials, textureSet, wantsImprovedStreet } from '../src/components/digital-twin/streetMaterials.js';
import { PEDESTRIAN_SIGNALS, STREETLIGHTS, VEHICLE_SIGNALS, wantsTrafficInfrastructure } from '../src/components/digital-twin/trafficLayout.js';

test('default environment composes with street, building and infrastructure comparisons', () => {
  const params = new URLSearchParams('landscaping=1&surfaces=0&infrastructure=0&buildings=1&pedestrians=18&performance=1');
  assert.ok(wantsEnvironment(params.get('landscaping')));
  assert.equal(wantsImprovedStreet(params.get('surfaces')), false);
  assert.equal(wantsTrafficInfrastructure(params.get('infrastructure')), false);
  assert.equal(getBuildingCount(params.get('buildings'), 'high'), 1);
  assert.equal(wantsEnvironment('0'), false);
  for (const value of [undefined, null, '', 'true', 'off']) assert.equal(wantsEnvironment(value), true);
});

test('four deterministic plazas clear roads, walks, buildings and infrastructure', async () => {
  const { PLAZAS: replica } = await import('../src/components/digital-twin/environmentLayout.js?fresh');
  assert.deepEqual(replica, PLAZAS);
  assert.equal(PLAZAS.length, 4);
  const counts = {};
  const paths = new Set(createSimulation().actors.filter(actor => actor.kind === 'Person').map(actor => actor.lane));
  for (const { lot, lawn, objects } of PLAZAS) {
    assert.ok(Math.abs(lawn.x) - lawn.width / 2 > Math.abs(lot.x) + lot.w / 2 + 1.4);
    assert.ok(Math.abs(lawn.x) + lawn.width / 2 < STREET.sidewalkEnd);
    assert.ok(Math.abs(lawn.z) - lawn.depth / 2 > 9.5 && Math.abs(lawn.z) + lawn.depth / 2 < STREET.sidewalkEnd);
    for (const { kind, x, y, z, radius } of objects) {
      assert.ok(Math.abs(x) - radius > STREET.sidewalkEdge && Math.abs(z) - radius > STREET.sidewalkEdge);
      assert.ok(Math.abs(x) + radius < STREET.sidewalkEnd && Math.abs(z) + radius < STREET.sidewalkEnd);
      for (const lane of paths) assert.ok(Math.abs(z - lane) - radius > 0.8);
      for (const building of BUILDINGS) {
        assert.ok(Math.abs(building.x - x) > building.w / 2 + radius + 0.25 ||
          Math.abs(building.z - z) > building.d / 2 + radius + 0.25, kind);
      }
      for (const { position: [px, pz] } of [...STREETLIGHTS, ...VEHICLE_SIGNALS, ...PEDESTRIAN_SIGNALS]) {
        assert.ok(Math.hypot(x - px, z - pz) > radius + 0.5, kind);
      }
      if (kind === 'shrub') {
        assert.ok(Math.abs(lawn.x - x) + radius < lawn.width / 2);
        assert.ok(Math.abs(lawn.z - z) + radius < lawn.depth / 2);
        assert.equal(y, STREET.sidewalkY + LAWN_RISE);
      }
      counts[kind] = (counts[kind] ?? 0) + 1;
    }
  }
  assert.deepEqual(counts, { oak: 8, poplar: 4, shrub: 16, bench: 8, bin: 4, rack: 2, bollard: 16, planter: 8 });
});

test('ground contact uses the lowest source vertex at the placed scale and yaw', () => {
  const bounds = new Box3(new Vector3(-1, -4, -2), new Vector3(3, 2, 2));
  const asset = { scaleAxis: 'y', size: 3, yaw: Math.PI / 4 };
  const placement = { x: 27, y: 0.177, z: 13, yaw: 1.2, scale: 0.9 };
  const transform = instanceTransform(placement, modelTransform(bounds, asset));
  const bottom = new Vector3(1, -4, 0).applyMatrix4(transform);
  assert.ok(bottom.distanceTo(new Vector3(27, 0.177, 13)) < 1e-9);
  assert.ok(Math.abs(new Vector3(1, 2, 0).applyMatrix4(transform).y - bottom.y - 2.7) < 1e-9);
  assert.throws(() => modelTransform(new Box3(), asset), /Invalid environment bounds/);
});

test('all registry originals and runtime levels decode and share opaque PBR materials', async () => {
  const expected = [19490, 19428, 19150, 18690, 19156, 19948];
  const previous = { self: globalThis.self, createImageBitmap: globalThis.createImageBitmap };
  globalThis.self = globalThis;
  globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
  const decode = url => new GLTFLoader().parseAsync(Uint8Array.from(
    readFileSync(new URL(`../public${url}`, import.meta.url))).buffer, '');
  try {
    assert.equal(Object.keys(ENVIRONMENT_ASSETS).length, expected.length);
    for (const [i, asset] of Object.values(ENVIRONMENT_ASSETS).entries()) {
      assert.equal(asset.id, `CV-E00${i + 1}`);
      const source = await decode(asset.source);
      const mesh = source.scene.children[0];
      assert.equal(mesh.geometry.index.count / 3, expected[i]);
      assert.equal(mesh.material.transparent, false);
      assert.equal(mesh.material.map.colorSpace, SRGBColorSpace);
      assert.equal(mesh.material.normalMap.colorSpace, NoColorSpace);
      const gltf = await decode(asset.url);
      const prepared = prepareEnvironmentModel(gltf, asset);
      assert.equal(prepareEnvironmentModel(gltf, asset), prepared);
      const [high] = prepared.high, [ultra] = prepared.ultra;
      assert.equal(high.material, ultra.material);
      assert.ok(high.geometry.index.count < ultra.geometry.index.count);
      assert.ok(ultra.geometry.index.count / 3 <= 4200);
      for (const part of [high, ultra]) {
        const bounds = part.geometry.boundingBox.clone().applyMatrix4(part.transform);
        assert.ok(Math.abs(bounds.min.y) < 1e-6);
        assert.ok(Math.abs(bounds.getSize(new Vector3())[asset.scaleAxis] - asset.size) < 1e-6);
      }
    }
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  }
});

test('quality tiers use shared procedural parts for an individual missing model', () => {
  const levels = ['low', 'standard', 'high', 'ultra'].map(environmentQuality);
  assert.deepEqual(levels.map(level => level.grass), ['flat', 'diffuse', 'pbr', 'pbr']);
  assert.deepEqual(levels.map(level => level.models), [null, null, 'high', 'ultra']);
  assert.deepEqual(levels.map(level => level.castShadows), [false, false, false, true]);
  assert.equal(prepareEnvironmentModel(null, ENVIRONMENT_ASSETS.oak), null);
  assert.equal(environmentParts({}, 'oak', 'high'), environmentParts({}, 'oak', 'ultra'));
  assert.ok(environmentParts({}, 'oak', 'high').every(part => part.geometry.isBufferGeometry));
});

test('grass tiers share diffuse requests and fall back after a data map failure', async () => {
  const calls = [];
  const texture = new Texture();
  let disposed = 0;
  texture.addEventListener('dispose', () => disposed++);
  const flat = { grass: flatStreetMaterials.pavement };
  const library = createStreetLibrary(async url => {
    calls.push(url);
    if (url.includes('_nor_gl_')) throw new Error('blocked');
    return url.includes('_diff_') ? texture : new Texture();
  }, 4, {
    filesByKind: { grass: textureSet('grass', 'sparse_grass') },
    settings: { grass: { tint: 'white', roughness: 1, normalStrength: 0.5 } },
    flat,
  });
  assert.equal(await library.load('flat'), flat);
  assert.deepEqual(calls, []);
  const [diffuse, pbr] = await Promise.all([library.load('diffuse'), library.load('pbr')]);
  assert.equal(diffuse.grass.map, texture);
  assert.equal(texture.colorSpace, SRGBColorSpace);
  assert.equal(pbr.grass, flat.grass);
  assert.equal(calls.length, 3);
  library.dispose();
  library.dispose();
  assert.equal(disposed, 1);
});

test('environment quality plans leave paused actors, selection, counts and signal phase intact', () => {
  const simulation = createSimulation();
  for (let i = 0; i < 152; i++) simulation.advance(0.1);
  simulation.select(simulation.actors.find(actor => actor.active && actor.kind === 'Person').id);
  const snapshot = simulation.getSnapshot();
  const actors = structuredClone(simulation.actors);
  const phase = intersectionSignals.stateAt(simulation.time);
  assert.equal(phase.id, 'northSouthAmber');
  for (const quality of ['low', 'standard', 'high', 'ultra', nextQuality('high', 22, 2, 0)]) {
    for (const { objects } of PLAZAS) {
      for (const { kind } of objects) environmentParts({}, kind, environmentQuality(quality).models);
    }
    assert.equal(simulation.getSnapshot(), snapshot);
    assert.deepEqual(simulation.actors, actors);
    assert.equal(simulation.actors.length, 30);
    assert.equal(intersectionSignals.stateAt(simulation.time), phase);
  }
});
