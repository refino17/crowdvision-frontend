import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3, BoxGeometry, Mesh, Object3D, PerspectiveCamera } from 'three';
import { createSimulation } from '../src/components/digital-twin/simulation.js';
import { normalizeModel } from '../src/components/digital-twin/modelAssets.js';
import { nextQuality } from '../src/components/digital-twin/quality.js';
import { createBuildingOccluders, createTracker } from '../src/components/digital-twin/tracking.js';

test('fixed ticks give the same actors and counts at different render cadences', () => {
  const slow = createSimulation();
  const fast = createSimulation();
  for (let frame = 0; frame < 30 * 30; frame++) slow.advance(1 / 30);
  for (let frame = 0; frame < 30 * 144; frame++) fast.advance(1 / 144);
  assert.equal(slow.time, 30);
  assert.equal(fast.time, 30);
  assert.deepEqual(slow.actors, fast.actors);
  assert.deepEqual(slow.getSnapshot(), fast.getSnapshot());
  assert.equal(new Set(slow.actors.map(actor => actor.id)).size, 30);
  const { cars, trucks, people } = slow.getSnapshot().counts;
  assert.equal(cars + trucks + people, slow.actors.filter(actor => actor.active).length);
});

test('route wrapping snaps the offscreen pose and keeps the selected ID stable', () => {
  const simulation = createSimulation();
  const actor = simulation.actors.find(candidate => candidate.active);
  simulation.select(actor.id);
  let wrapped = false;
  for (let frame = 0; frame < 60 * 90; frame++) {
    const previousProgress = actor.progress;
    simulation.advance(1 / 60);
    if (actor.progress >= previousProgress) continue;
    wrapped = true;
    assert.equal(actor.previousX, actor.x);
    assert.equal(actor.previousZ, actor.z);
    assert.equal(actor.active, false);
    break;
  }
  assert.ok(wrapped);
  assert.equal(simulation.getSnapshot().selectedId, actor.id);
});

test('simulation interpolates between ticks and caps catch-up after a long stall', () => {
  const simulation = createSimulation();
  simulation.advance(1 / 60);
  const actor = simulation.actors.find(candidate => candidate.active);
  assert.notEqual(actor.previousX, actor.x);
  simulation.advance(1 / 120);
  assert.ok(Math.abs(simulation.alpha - 0.5) < 1e-9);
  const timeBeforeStall = simulation.time;
  simulation.advance(60);
  assert.ok(simulation.time - timeBeforeStall < 0.101);
});

test('auto quality applies distinct downgrade and upgrade thresholds', () => {
  assert.equal(nextQuality('standard', 25, 1, 0), 'standard');
  assert.equal(nextQuality('standard', 25, 2, 0), 'low');
  assert.equal(nextQuality('low', 35, 0, 20), 'low');
  assert.equal(nextQuality('low', 60, 0, 6), 'standard');
  assert.equal(nextQuality('ultra', 120, 0, 6), 'ultra');
});

test('model normalization aligns the yaw, target length, and ground plane', () => {
  const geometry = new BoxGeometry(4, 2, 1);
  const mesh = new Mesh(geometry);
  mesh.position.set(4, 2, -1);
  const instance = normalizeModel(mesh, { yaw: Math.PI / 2, scaleAxis: 'z', size: 8 });
  const bounds = new Box3().setFromObject(instance, true);
  assert.ok(Math.abs(bounds.min.y) < 1e-9);
  assert.ok(Math.abs(bounds.min.x + bounds.max.x) < 1e-9);
  assert.ok(Math.abs(bounds.min.z + bounds.max.z) < 1e-9);
  assert.ok(Math.abs(instance.userData.trackingBounds[2] - 8) < 1e-9);
  assert.throws(() => normalizeModel(new Object3D(), {}), /Invalid GLB dimensions/);
  geometry.dispose();
});

const size = { width: 800, height: 800 };
const actorBounds = [2, 2, 2];
function cameraAt(z) {
  const camera = new PerspectiveCamera(60, 1, 0.2, 100);
  camera.position.set(0, 1, z);
  camera.updateMatrixWorld();
  return camera;
}
function objectAt(x, z) {
  const object = new Object3D();
  object.position.set(x, 0, z);
  object.updateMatrixWorld();
  return object;
}

test('tracking hides actors behind a building and leaves foreground actors visible', () => {
  const tracker = createTracker(createBuildingOccluders([{ x: 0, z: 5, w: 4, h: 4, d: 2 }]));
  const camera = cameraAt(10);
  assert.equal(tracker(objectAt(0, 0), actorBounds, camera, size), null);
  assert.ok(tracker(objectAt(0, 8), actorBounds, camera, size));
  assert.ok(tracker(objectAt(4.5, 0), actorBounds, camera, size));
});

test('tracking clips a partially visible actor and rejects fully offscreen actors', () => {
  const tracker = createTracker([]);
  const camera = cameraAt(10);
  const boundary = tracker(objectAt(5.5, 0), actorBounds, camera, size);
  assert.ok(boundary);
  assert.equal(boundary.right, size.width);
  assert.equal(tracker(objectAt(12, 0), actorBounds, camera, size), null);
  assert.equal(tracker(objectAt(0, 12), actorBounds, camera, size), null);
});

test('an occluder clipped by the near plane does not hide a visible actor', () => {
  const tracker = createTracker(createBuildingOccluders([{ x: 0, z: 9.9, w: 6, h: 4, d: 0.1 }]));
  assert.ok(tracker(objectAt(0, 0), actorBounds, cameraAt(10), size));
});

test('occlusion sampling handles an actor crossing the viewport edge', () => {
  const tracker = createTracker(createBuildingOccluders([{ x: 0, z: 5, w: 4, h: 4, d: 2 }]));
  const rect = tracker(objectAt(5.5, 0), actorBounds, cameraAt(10), size);
  assert.ok(rect);
  assert.equal(rect.right, size.width);
});
