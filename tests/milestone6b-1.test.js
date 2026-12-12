import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3, Object3D, PerspectiveCamera, Ray, Vector3 } from 'three';
import { cameraClearance, createCameraConstraint } from '../src/components/digital-twin/cameraCollision.js';
import { BUILDINGS } from '../src/components/digital-twin/cityLayout.js';
import { districtCollisionBounds } from '../src/components/digital-twin/districtGeometry.js';
import { districtOccluders } from '../src/components/digital-twin/districtOcclusion.js';
import { createSimulation } from '../src/components/digital-twin/simulation.js';
import { createBuildingOccluders, createTracker, hitsOccluder } from '../src/components/digital-twin/tracking.js';
import { registerTrackingMarker, updateTrackingBox } from '../src/components/digital-twin/trackingLabels.js';

const size = { width: 949, height: 875 };
const pose = new Vector3(-31, 4, -56);
const target = new Vector3(0, 0.8, 0);
const core = createBuildingOccluders(BUILDINGS);
const expanded = districtCollisionBounds(3);
const containing = expanded.find(box => box.containsPoint(pose));

function cameraAt(position, focus = target) {
  const camera = new PerspectiveCamera(48, size.width / size.height, 0.2, 220);
  camera.position.copy(position);
  camera.lookAt(focus);
  camera.updateMatrixWorld();
  return camera;
}

test('box rays distinguish entry, positive exit, clipped geometry and geometry behind the actor', () => {
  const box = new Box3(new Vector3(-1, -1, 1), new Vector3(1, 1, 3));
  const hit = new Vector3();
  const ray = new Ray(new Vector3(), new Vector3(0, 0, 1));
  assert.equal(hitsOccluder(ray, box, 5, hit), true);
  assert.equal(hit.z, 1);
  assert.equal(hitsOccluder(ray, box, 0.5, hit), false);
  ray.origin.z = 1;
  assert.equal(hitsOccluder(ray, box, 5, hit, true), true);
  ray.origin.z = 2;
  assert.equal(hitsOccluder(ray, box, 5, hit), true);
  assert.equal(hit.z, 3);
  assert.equal(hitsOccluder(ray, box, 0.5, hit), false);
  assert.equal(hitsOccluder(ray, box, 5, hit, true), false);
  ray.origin.z = 3;
  assert.equal(hitsOccluder(ray, box, 5, hit, true), false);
  ray.origin.z = 3.01;
  assert.equal(hitsOccluder(ray, box, 5, hit), false);
});

test('real district parts block P-04, P-17 and C-03 at the invalid pose and recover when moved', () => {
  const simulation = createSimulation({ intelligentTraffic: true, intelligentPedestrians: true });
  const inside = cameraAt(pose);
  const above = cameraAt(new Vector3(0, 72, 3));
  const tracker = createTracker(core);
  const candidates = districtOccluders(pose, []);
  assert.ok(candidates.some(group => group.parts[0].box.containsPoint(pose)));
  for (const id of ['P-04', 'P-17', 'C-03']) {
    const actor = simulation.actors.find(candidate => candidate.id === id);
    const object = new Object3D();
    object.position.set(actor.x, actor.y, actor.z);
    object.rotation.y = actor.yaw;
    object.updateMatrixWorld();
    assert.equal(tracker(object, actor.bounds, inside, size, candidates), null, id);
    assert.ok(tracker(object, actor.bounds, above, size, districtOccluders(above.position, [])), id);
    if (actor.kind === 'Person') {
      assert.ok(tracker(object, actor.bounds, inside, size, candidates, 0), 'low-quality absent façade');
    }
  }
});

test('a farther box cannot mask a nearer blocker and partial visibility recovers', () => {
  const object = new Object3D();
  object.position.z = -8;
  object.updateMatrixWorld();
  const dimensions = [4, 2, 2];
  const camera = cameraAt(new Vector3(0, 1, 0), new Vector3(0, 1, -8));
  const [behind, side, full] = createBuildingOccluders([
    { x: 0, z: -14, w: 12, d: 4, h: 4 },
    { x: -1, z: -4, w: 2, d: 1, h: 4 },
    { x: 0, z: -6, w: 8, d: 1, h: 4 },
  ]);
  const clear = { ...createTracker([behind])(object, dimensions, camera, size) };
  const partial = createTracker([behind, side])(object, dimensions, camera, size);
  assert.ok(partial.left > clear.left);
  assert.equal(partial.right, clear.right);
  assert.equal(createTracker([behind, side, full])(object, dimensions, camera, size), null);
  assert.deepEqual(createTracker([behind])(object, dimensions, camera, size), clear);
});

test('swept movement cannot tunnel through expanded or original buildings', () => {
  for (const box of [containing, core[0]]) {
    const position = box.getCenter(new Vector3());
    position.z = box.max.z + 1;
    const focus = position.clone().add(new Vector3(0, 0, -30));
    const camera = cameraAt(position, focus);
    const clearance = cameraClearance(camera);
    const constrain = createCameraConstraint([box]);
    assert.equal(constrain(position, focus, clearance), false);
    position.z = box.min.z - 30;
    assert.equal(constrain(position, focus, clearance), true);
    assert.ok(position.z >= box.max.z + clearance);
    assert.ok(position.z < box.max.z + clearance + 0.02);
    position.x += 30;
    assert.equal(constrain(position, focus, clearance), false);
  }
});

test('new environment and wider near plane recover to nearby valid positions', () => {
  const position = pose.clone();
  const focus = target.clone();
  const camera = cameraAt(position);
  const clearance = cameraClearance(camera);
  const approved = createCameraConstraint(core);
  assert.equal(approved(position, focus, clearance), false);
  assert.equal(approved(position, focus, clearance, false, expanded), true);
  assert.ok(position.distanceTo(pose) < 1);
  assert.ok(expanded.every(box => !box.clone().expandByScalar(clearance).containsPoint(position)));
  camera.aspect = 4;
  camera.updateProjectionMatrix();
  const larger = cameraClearance(camera);
  assert.ok(larger > clearance);
  assert.equal(approved(position, focus, larger, false, expanded), true);
  assert.ok(expanded.every(box => !box.clone().expandByScalar(larger).containsPoint(position)));
});

test('a geometry change and a large movement in the same frame retain the sweep', () => {
  const position = new Vector3(-31, 4, -54.45);
  const focus = target.clone();
  const constrain = createCameraConstraint(core);
  assert.equal(constrain(position, focus, 0.25), false);
  position.z = -82;
  assert.equal(constrain(position, focus, 0.25, false, expanded), true);
  assert.ok(position.z > -55.1);
});

test('continuous blocking and preset cuts use the same clearance at their rendered endpoints', () => {
  const position = new Vector3(0, 72, 3);
  const focus = target.clone();
  const constrain = createCameraConstraint([...core, ...expanded]);
  assert.equal(constrain(position, focus, 0.25, true), false);
  position.set(-13, 2.4, 4);
  assert.equal(constrain(position, focus, 0.25, true), false);
  position.copy(pose);
  assert.equal(constrain(position, focus, 0.25, true), true);
  assert.ok(position.distanceTo(pose) < 1);
});

test('hiding and recovering a marker retains its registered owner through reactivation', () => {
  const registry = new Map();
  const marker = { style: {}, firstElementChild: { style: {} } };
  const unregister = registerTrackingMarker(registry, 'P-04', marker);
  const rect = { left: 2, right: 7, top: 1, bottom: 9 };
  for (const displayed of [rect, null, rect]) {
    updateTrackingBox(marker, displayed);
    assert.equal(registry.get('P-04'), marker);
    assert.equal(marker.style.display, displayed ? 'block' : 'none');
  }
  const replacement = { style: {} };
  registerTrackingMarker(registry, 'P-04', replacement);
  unregister();
  assert.equal(registry.get('P-04'), replacement);
});
