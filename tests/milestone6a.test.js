import assert from 'node:assert/strict';
import test from 'node:test';
import { ACESFilmicToneMapping, NeutralToneMapping, OrthographicCamera, Vector3 } from 'three';
import { DAYLIGHT, DAYLIGHT_RENDERER, LEGACY_RENDERER, daylightShadowRadius,
  wantsCinematicDaylight } from '../src/components/digital-twin/lighting.js';
import { PRESETS } from '../src/components/digital-twin/quality.js';

test('approved daylight is the default and retains the explicit legacy comparison', () => {
  assert.ok(wantsCinematicDaylight(null));
  for (const value of ['', '0', 'true']) assert.equal(wantsCinematicDaylight(value), false);
  assert.ok(wantsCinematicDaylight('1'));
  assert.equal(LEGACY_RENDERER.toneMapping, ACESFilmicToneMapping);
  assert.equal(DAYLIGHT_RENDERER.toneMapping, NeutralToneMapping);
  assert.equal(LEGACY_RENDERER.toneMappingExposure, 1);
  assert.equal(DAYLIGHT_RENDERER.antialias, LEGACY_RENDERER.antialias);
});

test('daylight shadow box covers the monitored roads and keeps the preset resolutions', () => {
  const { sunPosition, shadowExtent, shadowNear, shadowFar } = DAYLIGHT;
  const camera = new OrthographicCamera(-shadowExtent, shadowExtent, shadowExtent, -shadowExtent, shadowNear, shadowFar);
  camera.position.set(...sunPosition);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  for (const [x, z] of [[-29, 4.5], [-29, -4.5], [29, 4.5], [29, -4.5],
    [-4.5, -29], [4.5, -29], [-4.5, 29], [4.5, 29]]) {
    for (const height of [0, 4]) {
      assert.ok(new Vector3(x, height, z).project(camera).toArray().every(value => Math.abs(value) < 1));
    }
  }
  assert.deepEqual(Object.values(PRESETS).map(preset => preset.shadowSize), [0, 1024, 2048, 4096]);
  assert.ok(daylightShadowRadius.standard < daylightShadowRadius.high);
  assert.ok(daylightShadowRadius.high < daylightShadowRadius.ultra);
  assert.ok(DAYLIGHT.fogNear > 2 * 29);
});
