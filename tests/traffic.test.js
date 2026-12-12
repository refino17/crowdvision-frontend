import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera, Vector3 } from 'three';
import { createIntersectionSignals, intersectionSignals } from '../src/components/digital-twin/intersectionSignals.js';
import { createSimulation } from '../src/components/digital-twin/simulation.js';
import { PRESETS } from '../src/components/digital-twin/quality.js';
import { BUILDINGS } from '../src/components/digital-twin/cityLayout.js';
import {
  PEDESTRIAN_SIGNALS, RESET_VIEW, STOP_LINES, STREETLIGHTS, VEHICLE_SIGNALS, wantsTrafficInfrastructure,
} from '../src/components/digital-twin/trafficLayout.js';
import { makeStopLineGeometry, trafficGeometry } from '../src/components/digital-twin/trafficGeometry.js';

test('intersection phases, opposite approaches and clearances are deterministic', () => {
  const samples = [
    [0, 'northSouthGreen', 'green', 'red', 'stop', 'walk'],
    [14.999, 'northSouthGreen', 'green', 'red', 'stop', 'walk'],
    [15, 'northSouthAmber', 'amber', 'red', 'stop', 'stop'],
    [17.999, 'northSouthAmber', 'amber', 'red', 'stop', 'stop'],
    [18, 'northSouthClearance', 'red', 'red', 'stop', 'stop'],
    [19.999, 'northSouthClearance', 'red', 'red', 'stop', 'stop'],
    [20, 'eastWestGreen', 'red', 'green', 'walk', 'stop'],
    [34.999, 'eastWestGreen', 'red', 'green', 'walk', 'stop'],
    [35, 'eastWestAmber', 'red', 'amber', 'stop', 'stop'],
    [37.999, 'eastWestAmber', 'red', 'amber', 'stop', 'stop'],
    [38, 'eastWestClearance', 'red', 'red', 'stop', 'stop'],
    [39.999, 'eastWestClearance', 'red', 'red', 'stop', 'stop'],
    [40, 'northSouthGreen', 'green', 'red', 'stop', 'walk'],
  ];
  assert.equal(intersectionSignals.cycle, 40);
  for (const [time, id, z, x, crossingX, crossingZ] of samples) {
    const state = intersectionSignals.stateAt(time);
    assert.equal(state.id, id);
    assert.deepEqual(state.vehicles, { z, x });
    assert.deepEqual(state.pedestrians, { x: crossingX, z: crossingZ });
  }
  for (let time = 0; time < 80; time += 0.25) {
    const { vehicles, pedestrians } = intersectionSignals.stateAt(time);
    if (vehicles.z === 'green') assert.equal(vehicles.x, 'red');
    if (vehicles.x === 'green') assert.equal(vehicles.z, 'red');
    if (pedestrians.x === 'walk') assert.equal(vehicles.z, 'red');
    if (pedestrians.z === 'walk') assert.equal(vehicles.x, 'red');
  }
  assert.equal(createIntersectionSignals({ northSouthGreen: 8 }).cycle, 33);
  assert.equal(createIntersectionSignals({ northSouthGreen: 8 }).stateAt(8).id, 'northSouthAmber');
  assert.throws(() => createIntersectionSignals({ eastWestClearance: 0 }), RangeError);
  assert.throws(() => createIntersectionSignals({ eastWestAmber: Infinity }), RangeError);
});

test('signals use simulation time without changing actor identity, population, or pause timing', () => {
  const simulation = createSimulation();
  const actors = simulation.actors.map(actor => actor.id);
  const control = createSimulation();
  simulation.select('P-04');
  control.select('P-04');
  for (let i = 0; i < 150; i++) {
    simulation.advance(0.1);
    control.advance(0.1);
  }
  const paused = intersectionSignals.stateAt(simulation.time);
  assert.equal(paused.id, 'northSouthAmber');
  for (const quality of Object.keys(PRESETS)) {
    trafficGeometry(quality);
    for (const query of [null, '0', '1']) {
      assert.equal(wantsTrafficInfrastructure(query), query !== '0');
      assert.equal(intersectionSignals.stateAt(simulation.time), paused);
      assert.deepEqual(simulation.actors.map(actor => actor.id), actors);
    }
  }
  for (let i = 0; i < 50; i++) {
    simulation.advance(0.1);
    control.advance(0.1);
  }
  assert.equal(intersectionSignals.stateAt(simulation.time).id, 'eastWestGreen');
  assert.deepEqual(simulation.actors, control.actors);
  assert.deepEqual(simulation.getSnapshot(), control.getSnapshot());
  assert.equal(actors.length, 30);
  assert.equal(actors.filter(id => id.startsWith('P-')).length, 18);
});

test('approach heads face inbound traffic and stop lines are on the incoming side of each crossing', () => {
  assert.equal(VEHICLE_SIGNALS.length, 4);
  for (const [index, { axis, yaw, direction, head }] of VEHICLE_SIGNALS.entries()) {
    const front = new Vector3(0, 0, 1).applyAxisAngle(new Vector3(0, 1, 0), yaw);
    const line = STOP_LINES[index];
    const along = axis === 'x' ? 'x' : 'z';
    const across = axis === 'x' ? 'z' : 'x';
    const longitudinalSize = axis === 'x' ? line.width : line.depth;
    const lateralSize = axis === 'x' ? line.depth : line.width;
    assert.ok(Math.abs(front[along] + direction) < 1e-6);
    assert.equal(head[axis === 'x' ? 1 : 0], direction * 2);
    assert.ok(line[along] * direction < 0 && Math.abs(line[along]) - longitudinalSize / 2 > 7.55);
    assert.ok(Math.abs(line[across]) - lateralSize / 2 > 0);
    assert.ok(Math.abs(line[across]) + lateralSize / 2 < 4.5);
  }
  for (const enhanced of [false, true]) {
    const geometry = makeStopLineGeometry(enhanced);
    assert.equal(geometry.index.count / 3, 48);
    assert.ok(geometry.attributes.position.array.filter((_, i) => i % 3 === 1)
      .every(y => y > 0.03 && y < 0.043));
    geometry.dispose();
  }
});

test('all signal and light bases are off the road, crossing paths and building footprints', () => {
  assert.equal(PEDESTRIAN_SIGNALS.length, 8);
  assert.equal(STREETLIGHTS.length, 8);
  const positions = [...VEHICLE_SIGNALS, ...PEDESTRIAN_SIGNALS, ...STREETLIGHTS].map(({ position }) => position);
  for (const [index, [x, z]] of positions.entries()) {
    assert.ok(Math.abs(x) >= 5.3 && Math.abs(z) >= 5.3);
    assert.ok(Math.abs(Math.abs(z) - 6.5) >= 0.8);
    assert.ok(Math.abs(Math.abs(x) - 6.5) >= 0.49);
    assert.ok(positions.slice(index + 1).every(([otherX, otherZ]) => Math.hypot(x - otherX, z - otherZ) >= 0.4));
    for (const lot of BUILDINGS) {
      assert.ok(Math.abs(x - lot.x) > lot.w / 2 + 0.2 || Math.abs(z - lot.z) > lot.d / 2 + 0.2);
    }
  }
  for (const { axis, yaw, position } of PEDESTRIAN_SIGNALS) {
    const front = new Vector3(0, 0, 1).applyAxisAngle(new Vector3(0, 1, 0), yaw);
    assert.ok(front[axis] * position[axis === 'x' ? 0 : 1] < 0);
  }
});

test('quality batches share cached geometry and retain all signal states', () => {
  let previous = 0;
  for (const quality of Object.keys(PRESETS)) {
    const batches = trafficGeometry(quality);
    assert.equal(batches, trafficGeometry(quality));
    for (const axis of ['x', 'z']) {
      for (const color of ['red', 'amber', 'green']) assert.ok(batches.some(batch => batch.key === `vehicle:${axis}:${color}`));
      for (const indication of ['walk', 'stop']) assert.ok(batches.some(batch => batch.key === `pedestrian:${axis}:${indication}`));
    }
    const triangles = batches.reduce((sum, batch) => sum + batch.geometry.index.count / 3, 0);
    assert.ok(triangles > previous && triangles < 16000);
    previous = triangles;
  }
});

test('reset framing brings the rear tower roof into view and offsets the foreground tower', () => {
  const camera = new PerspectiveCamera(48, 1.5, 0.2, 220);
  camera.position.set(...RESET_VIEW.position);
  camera.lookAt(...RESET_VIEW.target);
  camera.updateMatrixWorld();
  const center = new Vector3().project(camera);
  const rearRoof = new Vector3(-17, 17.63, -17).project(camera);
  const foregroundRoof = new Vector3(17, 17.63, 17).project(camera);
  assert.ok(Math.abs(center.x) < 0.1 && Math.abs(center.y) < 0.2);
  assert.ok(rearRoof.y < 0.9 && Math.abs(rearRoof.x) < 1);
  assert.ok(Math.abs(foregroundRoof.x - center.x) > 0.5);
});
