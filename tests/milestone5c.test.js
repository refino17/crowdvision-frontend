import assert from 'node:assert/strict';
import test from 'node:test';
import { nextQuality } from '../src/components/digital-twin/quality.js';
import { createSimulation, STEP_SECONDS } from '../src/components/digital-twin/simulation.js';

test('recycling and reactivation retain identity and local interpolation endpoints in either behaviour mode', () => {
  for (const intelligent of [false, true]) {
    const simulation = createSimulation({ intelligentTraffic: intelligent, intelligentPedestrians: intelligent });
    const identities = new Map(simulation.actors.map(actor => [actor.id, actor]));
    const history = new Map(simulation.actors.map(actor => [actor.id, { progress: actor.progress, active: actor.active }]));
    const recycled = new Set();
    const reactivated = new Set();
    for (let tick = 0; tick < 480 * 60; tick++) {
      simulation.advance(STEP_SECONDS);
      for (const actor of simulation.actors) {
        const before = history.get(actor.id);
        assert.equal(actor, identities.get(actor.id));
        assert.ok(Math.abs(actor.x - actor.previousX) < 0.1 && Math.abs(actor.z - actor.previousZ) < 0.1, actor.id);
        assert.equal(actor.active, Math.abs(actor.progress) < 29);
        if (before.progress - actor.progress > actor.span / 2) {
          assert.equal(actor.previousX, actor.x);
          assert.equal(actor.previousZ, actor.z);
          assert.ok(!before.active && !actor.active);
          recycled.add(actor.id);
        }
        if (!before.active && actor.active && recycled.has(actor.id)) {
          assert.ok(actor.progress < 0);
          reactivated.add(actor.id);
        }
        before.progress = actor.progress;
        before.active = actor.active;
      }
    }
    assert.equal(identities.size, 30);
    assert.equal(recycled.size, 30);
    assert.equal(reactivated.size, 30);
  }
});

test('integrated scene maintains crossing and vehicle clearance and every actor makes progress over 12 cycles', t => {
  const simulation = createSimulation({ intelligentTraffic: true, intelligentPedestrians: true });
  const fleet = simulation.actors.filter(actor => actor.vehicle);
  const people = simulation.actors.filter(actor => actor.pedestrian);
  const stopped = new Map(simulation.actors.map(actor => [actor.id, 0]));
  let maxVehicleWait = 0, maxPedestrianWait = 0;
  for (let tick = 0; tick < 480 * 60; tick++) {
    simulation.advance(STEP_SECONDS);
    for (const person of people) {
      for (const vehicle of fleet) {
        const halfLength = vehicle.vehicle.length / 2 + person.bounds[2] / 2;
        const halfWidth = (vehicle.bounds[0] + person.bounds[0]) / 2;
        const dx = Math.abs(vehicle.x - person.x), dz = Math.abs(vehicle.z - person.z);
        assert.ok(vehicle.axis === 'x' ? dx >= halfLength || dz >= halfWidth : dx >= halfWidth || dz >= halfLength,
          `${person.id} / ${vehicle.id} at ${simulation.time}`);
      }
    }
    for (const [index, vehicle] of fleet.entries()) {
      for (let otherIndex = index + 1; otherIndex < fleet.length; otherIndex++) {
        const other = fleet[otherIndex];
        const [halfX, halfZ] = [vehicle, other].reduce(([x, z], item) => item.axis === 'x'
          ? [x + item.vehicle.length / 2, z + item.bounds[0] / 2]
          : [x + item.bounds[0] / 2, z + item.vehicle.length / 2], [0, 0]);
        assert.ok(Math.abs(vehicle.x - other.x) >= halfX || Math.abs(vehicle.z - other.z) >= halfZ,
          `${vehicle.id} / ${other.id} at ${simulation.time}`);
      }
    }
    for (const actor of simulation.actors) {
      const wait = actor.active && actor.speed < 0.01 ? stopped.get(actor.id) + 1 : 0;
      stopped.set(actor.id, wait);
      if (actor.vehicle) maxVehicleWait = Math.max(maxVehicleWait, wait);
      else maxPedestrianWait = Math.max(maxPedestrianWait, wait);
      assert.ok(wait * STEP_SECONDS < 40, actor.id);
    }
  }
  t.diagnostic(`Longest continuous in-bounds stops: vehicles ${maxVehicleWait * STEP_SECONDS}s, people ${maxPedestrianWait * STEP_SECONDS}s`);
});

test('Auto preserves quick downgrades and requires a longer fast streak after a downgrade', () => {
  assert.equal(nextQuality('ultra', 26, 2, 0, true), 'high');
  assert.equal(nextQuality('high', 58, 0, 6, true), 'high');
  assert.equal(nextQuality('high', 58, 0, 14, true), 'high');
  assert.equal(nextQuality('high', 58, 0, 15, true), 'ultra');
});
