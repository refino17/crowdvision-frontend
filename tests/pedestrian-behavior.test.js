import assert from 'node:assert/strict';
import test from 'node:test';
import { getPedestrianCount } from '../src/components/digital-twin/modelAssets.js';
import { intersectionSignals } from '../src/components/digital-twin/intersectionSignals.js';
import { createSimulation, STEP_SECONDS } from '../src/components/digital-twin/simulation.js';
import {
  canEnterCrossing, createPedestrianBehavior, CROSSING_CURB, crossingIsClear, PEDESTRIAN_SPACING,
  pedestrianDistance, pedestrianWalkWeight, wantsIntelligentPedestrians,
} from '../src/components/digital-twin/pedestrianBehavior.js';
import { placeTrackingLabel, snapTrackingRectangle } from '../src/components/digital-twin/trackingLabels.js';
import { wantsIntelligentTraffic } from '../src/components/digital-twin/vehicleBehavior.js';

const people = simulation => simulation.actors.filter(actor => actor.kind === 'Person');
const vehicles = simulation => simulation.actors.filter(actor => actor.kind !== 'Person');

test('both route defaults are intelligent and scripted overrides remain independent', () => {
  const defaults = new URLSearchParams();
  assert.ok(wantsIntelligentTraffic(defaults.get('trafficBehavior')));
  assert.ok(wantsIntelligentPedestrians(defaults.get('pedestrianBehavior')));
  assert.equal(wantsIntelligentTraffic('0'), false);
  assert.equal(wantsIntelligentPedestrians('0'), false);
  assert.equal(wantsIntelligentPedestrians('1'), true);
  const defaultScene = createSimulation({
    intelligentTraffic: wantsIntelligentTraffic(null),
    intelligentPedestrians: wantsIntelligentPedestrians(null),
  });
  const scriptedPeople = createSimulation({
    intelligentTraffic: wantsIntelligentTraffic(null),
    intelligentPedestrians: wantsIntelligentPedestrians('0'),
  });
  const scriptedTraffic = createSimulation({
    intelligentTraffic: wantsIntelligentTraffic('0'),
    intelligentPedestrians: wantsIntelligentPedestrians('1'),
  });
  const scripted = createSimulation();
  for (let i = 0; i < 1000; i++) {
    defaultScene.advance(STEP_SECONDS);
    scriptedPeople.advance(STEP_SECONDS);
    scriptedTraffic.advance(STEP_SECONDS);
    scripted.advance(STEP_SECONDS);
  }
  assert.ok(people(defaultScene).every(actor => actor.pedestrian));
  assert.ok(vehicles(defaultScene).every(actor => actor.vehicle));
  assert.deepEqual(people(scriptedPeople), people(scripted));
  assert.deepEqual(vehicles(scriptedPeople), vehicles(defaultScene));
  assert.deepEqual(vehicles(scriptedTraffic), vehicles(scripted));
  assert.ok(people(scriptedTraffic).every(actor => actor.pedestrian));
});

test('curb wait maps to the X pedestrian indication and rejects late walk admission', () => {
  const actor = people(createSimulation()).find(item => item.lane === 6.5);
  actor.progress = -CROSSING_CURB;
  const step = createPedestrianBehavior([actor], 29);
  step(1, STEP_SECONDS);
  assert.equal(actor.speed, 0);
  assert.equal(actor.progress, -CROSSING_CURB);
  assert.equal(actor.pedestrian.state, 'waiting at crossing');
  assert.equal(intersectionSignals.stateAt(1).pedestrians.z, 'walk');
  step(34, STEP_SECONDS);
  assert.equal(actor.pedestrian.admitted, false);
  step(20.5, STEP_SECONDS);
  assert.equal(actor.pedestrian.state, 'crossing');
  assert.ok(actor.progress > -CROSSING_CURB);
  step(35, STEP_SECONDS);
  assert.equal(actor.pedestrian.state, 'crossing');
  assert.ok(actor.speed > 0);
  for (let i = 0; i < 550; i++) step(35 + i * STEP_SECONDS, STEP_SECONDS);
  assert.ok(actor.progress > CROSSING_CURB);
  assert.equal(actor.pedestrian.state, 'walking');
});

test('crossing clearance accounts for committed vehicles, actual rear bounds and future scripted arrivals', () => {
  const phase = intersectionSignals.stateAt(20);
  const bus = { id: 'T-01', kind: 'Truck', vehicle: { length: 5, committed: true }, axis: 'z', lane: 2, progress: -9 };
  assert.equal(canEnterCrossing(phase, 15, 6.5, [bus]), false);
  bus.progress = 9.5;
  assert.equal(crossingIsClear(6.5, [bus]), false);
  bus.progress = 10.4;
  assert.ok(canEnterCrossing(phase, 15, 6.5, [bus]));
  bus.lane = -2;
  bus.progress = -8;
  assert.equal(crossingIsClear(6.5, [bus]), false);
  bus.vehicle.committed = false;
  bus.progress = -11;
  assert.ok(crossingIsClear(6.5, [bus]));

  const scripted = { id: 'C-09', kind: 'Car', axis: 'z', lane: 2, speed: 2.8, span: 76, progress: -6 };
  assert.equal(crossingIsClear(6.5, [scripted]), false);
  scripted.progress = 16;
  assert.ok(crossingIsClear(6.5, [scripted]));
});

test('12 complete cycles preserve pedestrian spacing, conflicting clearance and identical vehicle state', () => {
  const simulation = createSimulation({ intelligentTraffic: true, intelligentPedestrians: true });
  const control = createSimulation({ intelligentTraffic: true });
  const pedestrians = people(simulation);
  const fleet = vehicles(simulation);
  const lanes = [-6.5, 6.5].map(lane => pedestrians.filter(actor => actor.lane === lane));
  const wraps = new Map(pedestrians.map(actor => [actor.id, 0]));
  const previous = pedestrians.map(actor => actor.progress);
  let queued = 0;
  for (let i = 0; i < 480 * 60; i++) {
    simulation.advance(STEP_SECONDS);
    control.advance(STEP_SECONDS);
    const phase = intersectionSignals.stateAt(simulation.time);
    for (const [index, actor] of pedestrians.entries()) {
      if (actor.pedestrian.state === 'waiting in queue') {
        assert.equal(actor.speed, 0);
        assert.ok(actor.active);
        queued++;
      }
      if (Math.abs(actor.x) < CROSSING_CURB - 1e-8) {
        assert.equal(actor.pedestrian.admitted, true);
        assert.equal(phase.vehicles.z, 'red');
        assert.ok(crossingIsClear(actor.lane, fleet));
      }
      assert.equal(actor.z, actor.lane);
      if (actor.progress < previous[index]) {
        assert.ok(previous[index] >= 33 && actor.progress === -33 && !actor.active);
        assert.equal(actor.previousX, actor.x);
        wraps.set(actor.id, wraps.get(actor.id) + 1);
      }
      previous[index] = actor.progress;
    }
    for (const lane of lanes) {
      const ordered = [...lane].sort((a, b) => a.progress - b.progress);
      for (let j = 1; j < ordered.length; j++) {
        assert.ok(ordered[j].progress - ordered[j - 1].progress >= PEDESTRIAN_SPACING - 1e-8);
      }
    }
    assert.equal(simulation.getSnapshot().counts.people, pedestrians.filter(actor => actor.active).length);
    if (i % 120 === 0) assert.deepEqual(fleet, vehicles(control));
  }
  assert.deepEqual(fleet, vehicles(control));
  assert.ok(queued > 0 && [...wraps.values()].every(count => count >= 2));
  assert.equal(new Set(simulation.actors.map(actor => actor.id)).size, 30);
});

test('paused gait, selection and snapshots survive quality changes and fixed-step cadence', () => {
  const slow = createSimulation({ intelligentTraffic: true, intelligentPedestrians: true });
  const fast = createSimulation({ intelligentTraffic: true, intelligentPedestrians: true });
  for (let i = 0; i < 21 * 30; i++) slow.advance(1 / 30);
  for (let i = 0; i < 21 * 144; i++) fast.advance(1 / 144);
  assert.deepEqual(slow.actors, fast.actors);
  const selected = people(slow).find(actor => actor.pedestrian.state === 'crossing');
  assert.ok(selected);
  const idle = people(createSimulation({ intelligentPedestrians: true }))
    .find(actor => actor.pedestrian.state === 'waiting at crossing');
  assert.equal(pedestrianWalkWeight(idle, 1), 0);
  slow.select(selected.id);
  const paused = structuredClone(slow.actors), snapshot = slow.getSnapshot();
  const distance = pedestrianDistance(selected, slow.alpha);
  for (const quality of ['low', 'standard', 'high', 'ultra', 'auto']) {
    getPedestrianCount(null, quality, true);
    assert.deepEqual(slow.actors, paused);
    assert.equal(slow.getSnapshot(), snapshot);
    assert.equal(pedestrianDistance(selected, slow.alpha), distance);
  }
  slow.advance(STEP_SECONDS * 2);
  assert.ok(pedestrianDistance(selected, slow.alpha) > distance);
  assert.equal(slow.getSnapshot().selectedId, selected.id);
});

test('fractional edge projections snap within the overlay before tag placement', () => {
  const viewport = { width: 100.8, height: 81.25 };
  const bounds = snapTrackingRectangle({ left: 95.83, right: 100.72, top: -0.28, bottom: 4.1 }, viewport);
  assert.deepEqual(bounds, { left: 95, right: 100, top: 0, bottom: 5 });
  const occupied = [];
  assert.deepEqual(placeTrackingLabel(bounds, viewport, occupied), { x: 68, y: 5 });
  assert.equal(snapTrackingRectangle({ left: 100.2, right: 100.8, top: 20, bottom: 24 }, viewport), null);
});
