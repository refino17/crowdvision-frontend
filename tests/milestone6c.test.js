import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3, PerspectiveCamera, Vector3 } from 'three';
import { cameraClearance, createCameraConstraint } from '../src/components/digital-twin/cameraCollision.js';
import { BUILDINGS } from '../src/components/digital-twin/cityLayout.js';
import { districtCollisionBounds } from '../src/components/digital-twin/districtGeometry.js';
import { wantsExpandedDistrict } from '../src/components/digital-twin/districtLayout.js';
import { cameraComposition, transitionPath, transitionProgress, wantsPresentation } from '../src/components/digital-twin/presentation.js';
import { createSimulation } from '../src/components/digital-twin/simulation.js';
import { createBuildingOccluders } from '../src/components/digital-twin/tracking.js';
import { placeTrackingLabel, registerTrackingMarker, updateTrackingBox } from '../src/components/digital-twin/trackingLabels.js';

test('presentation is opt-in independently of the approved expanded default', () => {
  for (const value of [null, '0', '1']) {
    const params = new URLSearchParams();
    if (value !== null) params.set('presentation', value);
    assert.equal(wantsPresentation(params.get('presentation')), value === '1');
    assert.equal(wantsExpandedDistrict(params.get('environment')), true);
    params.set('environment', '0');
    assert.equal(wantsExpandedDistrict(params.get('environment')), false);
    assert.equal(wantsPresentation(params.get('presentation')), value === '1');
  }
});

test('preset transitions ease by elapsed time rather than frame count', () => {
  for (const hz of [24, 30, 60, 120]) {
    const duration = 2;
    const elapsed = Array.from({ length: hz }, () => 1 / hz).reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(transitionProgress(elapsed, duration) - 0.5) < 1e-12);
  }
  assert.equal(transitionProgress(-1, 1), 0);
  assert.equal(transitionProgress(8, 1), 1);
  assert.ok(transitionProgress(0.1, 1) < 0.1);
});

test('camera routes lift over an obstruction and reject an embedded destination', () => {
  const wall = new Box3(new Vector3(-2, 0, -2), new Vector3(2, 8, 2));
  const from = new Vector3(-5, 2, 0), to = new Vector3(5, 2, 0);
  const clearance = 0.3;
  const trajectory = transitionPath(from, to, [wall], clearance);
  assert.equal(trajectory.length, 3);
  assert.ok(trajectory[0].y > 8 + clearance);
  const constrain = createCameraConstraint([wall]);
  const target = new Vector3(1, 1, 1);
  assert.equal(constrain(from, target, clearance), false);
  for (const point of trajectory) assert.equal(constrain(point.clone(), target, clearance), false);
  assert.equal(transitionPath(from, new Vector3(0, 3, 0), [wall], clearance), null);
});

test('every cinematic preset pair has a validated route in both districts', () => {
  const core = createBuildingOccluders(BUILDINGS);
  const camera = new PerspectiveCamera(77, 0.72, 0.2, 220);
  const clearance = cameraClearance(camera);
  const views = ['reset', 'overhead', 'street', 'cinematic'].map(name =>
    new Vector3(...cameraComposition(name, true, camera.aspect).position));
  for (const bounds of [core, [...core, ...districtCollisionBounds(3)]]) {
    for (const start of views) for (const end of views) {
      assert.ok(transitionPath(start, end, bounds, clearance));
    }
  }
});

test('narrow presentation lens preserves coverage without moving the camera', () => {
  for (const name of ['reset', 'overhead', 'street', 'cinematic']) {
    const desktop = cameraComposition(name, true, 1.5);
    const portrait = cameraComposition(name, true, 0.8);
    assert.deepEqual(desktop.position, portrait.position);
    assert.deepEqual(desktop.target, portrait.target);
    assert.ok(portrait.fov > desktop.fov && portrait.fov <= 77);
  }
  assert.equal(cameraComposition('reset', false, 0.7).fov, 48);
});

test('presentation preserves projected label bounds, registered marker and simulation ownership', () => {
  const simulation = createSimulation({ intelligentTraffic: true, intelligentPedestrians: true });
  const ids = simulation.actors.map(actor => actor.id);
  const registry = new Map();
  const marker = { style: {}, firstElementChild: { style: {} } };
  const remove = registerTrackingMarker(registry, ids[0], marker);
  const rect = { left: 2, right: 8, top: 0, bottom: 10 };
  updateTrackingBox(marker, rect);
  assert.deepEqual(placeTrackingLabel(rect, { width: 100, height: 40 }, []), { x: 2, y: 10 });
  updateTrackingBox(marker, null);
  assert.equal(registry.get(ids[0]), marker);
  cameraComposition('cinematic', true, 0.9);
  assert.deepEqual(simulation.actors.map(actor => actor.id), ids);
  remove();
  assert.equal(registry.size, 0);
});
