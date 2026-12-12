import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { CITY_EDGE, CORE_EDGE, DISTRICT, DISTRICT_DETAIL, districtLayout,
  wantsExpandedDistrict } from '../src/components/digital-twin/districtLayout.js';
import { districtGeometry } from '../src/components/digital-twin/districtGeometry.js';
import { districtOccluders } from '../src/components/digital-twin/districtOcclusion.js';
import { applyDistrictReflection, districtPanorama, reflectionCache, REFLECTION_WIDTH,
  REFLECTION_HEIGHT } from '../src/components/digital-twin/districtReflections.js';
import { wantsCinematicDaylight } from '../src/components/digital-twin/lighting.js';
import { createSimulation } from '../src/components/digital-twin/simulation.js';

test('district generation is deterministic, varies with seed, and preserves the monitored footprint', () => {
  assert.deepEqual(districtLayout(), DISTRICT);
  assert.notDeepEqual(districtLayout(22), DISTRICT);
  for (const { buildings, towers } of DISTRICT) {
    assert.ok(buildings.length >= 8);
    assert.ok(towers.length > buildings.length);
    for (const { x, z, w, d, h } of [...buildings, ...towers]) {
      assert.ok(Math.abs(x) - w / 2 > CORE_EDGE || Math.abs(z) - d / 2 > CORE_EDGE);
      assert.ok(Math.abs(x) + w / 2 < CITY_EDGE && Math.abs(z) + d / 2 < CITY_EDGE);
      assert.ok(h > 0);
    }
  }
});

test('comparisons keep daylight independent and quality reuses static mesh batches', () => {
  assert.ok(wantsCinematicDaylight(null));
  assert.equal(wantsCinematicDaylight('0'), false);
  assert.ok(wantsExpandedDistrict('1'));
  assert.equal(wantsExpandedDistrict('0'), false);
  assert.equal(wantsExpandedDistrict(null), true);
  assert.deepEqual(Object.values(DISTRICT_DETAIL).map(entry => entry.facade), [0, 1, 2, 3]);
  assert.deepEqual(Object.values(DISTRICT_DETAIL).map(entry => entry.reflections === 0), [true, false, false, false]);
  const batches = districtGeometry();
  assert.equal(batches, districtGeometry());
  assert.equal(batches.length, 4);
  assert.ok(batches.every(sector => sector.length === 6 && sector.every(geometry => geometry.boundingSphere)));
  const simulation = createSimulation({ intelligentTraffic: true, intelligentPedestrians: true });
  const identities = simulation.actors.map(actor => actor.id);
  for (const quality of Object.keys(DISTRICT_DETAIL)) {
    assert.ok(batches.every(sector => sector.slice(0, 3 + DISTRICT_DETAIL[quality].facade).length >= 3));
    simulation.advance(1 / 60);
  }
  assert.deepEqual(simulation.actors.map(actor => actor.id), identities);
  assert.equal(identities.length, 30);
});

test('distant geometry is excluded from occlusion inside the monitored square', () => {
  const results = [];
  assert.equal(districtOccluders(new Vector3(13, 3, -7), results).length, 0);
  assert.ok(districtOccluders(new Vector3(0, 12, 65), results).length > 0);
  assert.ok(results.every(box => box.min.z <= 65));
  assert.equal(districtOccluders(new Vector3(0, 72, 3), results).length, 0);
});

test('one PMREM is attached across quality and comparison changes and disposed with its owner', () => {
  const pixels = districtPanorama();
  assert.equal(pixels.length, REFLECTION_WIDTH * REFLECTION_HEIGHT * 4);
  assert.deepEqual(districtPanorama(), pixels);
  let generated = 0, disposed = 0;
  const cache = reflectionCache(() => {
    generated++;
    return { target: { texture: {}, width: 336, height: 256, dispose() { disposed++; } }, generationMs: 5 };
  });
  const original = {};
  const scene = { environment: original, environmentIntensity: 1, userData: {} };
  const map = cache.get();
  for (const intensity of [0.2, 0.32, 0.42]) {
    const unmount = applyDistrictReflection(scene, cache.get(), intensity);
    assert.equal(scene.environment, map.target.texture);
    assert.equal(scene.environmentIntensity, intensity);
    assert.equal(scene.userData.districtReflection.generationMs, 5);
    unmount();
    assert.equal(scene.environment, original);
    assert.equal(scene.environmentIntensity, 1);
    assert.equal(scene.userData.districtReflection, undefined);
  }
  assert.equal(generated, 1);
  cache.dispose();
  cache.dispose();
  assert.equal(disposed, 1);
});
