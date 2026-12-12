import assert from 'node:assert/strict';
import test from 'node:test';
import { environmentQuality, wantsEnvironment } from '../src/components/digital-twin/environmentLayout.js';
import { intersectionSignals } from '../src/components/digital-twin/intersectionSignals.js';
import { getModelAsset, VEHICLE_ASSETS } from '../src/components/digital-twin/modelAssets.js';
import { PRESETS } from '../src/components/digital-twin/quality.js';
import { createSimulation, STEP_SECONDS } from '../src/components/digital-twin/simulation.js';
import { STOP_LINES, wantsTrafficInfrastructure } from '../src/components/digital-twin/trafficLayout.js';
import {
  createVehicleBehavior, FOLLOWING_GAP, laneStopEdge, STOP_BUFFER, stoppingDistance, wantsIntelligentTraffic,
} from '../src/components/digital-twin/vehicleBehavior.js';

const vehiclesOf = simulation => simulation.actors.filter(actor => actor.kind !== 'Person');
const nearEdge = actor => laneStopEdge(STOP_LINES.find(line =>
  line.axis === actor.axis && line.direction === Math.sign(actor.lane)));
const front = actor => actor.progress + actor.vehicle.length / 2;
const car = (simulation, id) => simulation.actors.find(actor => actor.id === id);

function advanceTo(simulation, seconds) {
  while (simulation.time + STEP_SECONDS / 2 < seconds) simulation.advance(STEP_SECONDS);
}

test('comparison promotes intelligent traffic and retains the scripted override independently of the infrastructure display', () => {
  assert.equal(wantsIntelligentTraffic('0'), false);
  for (const value of [null, 'false', 'yes']) assert.equal(wantsIntelligentTraffic(value), true);
  const params = new URLSearchParams('trafficBehavior=1&infrastructure=0&landscaping=0');
  assert.ok(wantsIntelligentTraffic(params.get('trafficBehavior')));
  assert.equal(wantsTrafficInfrastructure(params.get('infrastructure')), false);
  assert.equal(wantsEnvironment(params.get('landscaping')), false);
  assert.ok(wantsEnvironment(null));
  const scripted = createSimulation();
  advanceTo(scripted, 18);
  assert.ok(vehiclesOf(scripted).every(actor => !actor.vehicle && (actor.speed === 2.1 || actor.speed === 2.8)));
  assert.equal(intersectionSignals.cycle, 40);
});

test('red holds bumper positions for different lengths and green releases the queue in order', () => {
  const simulation = createSimulation({ intelligentTraffic: true });
  advanceTo(simulation, 13);
  const lead = car(simulation, 'C-03'), follower = car(simulation, 'T-01');
  assert.equal(intersectionSignals.stateAt(simulation.time).vehicles.x, 'red');
  assert.equal(lead.vehicle.state, 'waiting-at-signal');
  assert.equal(lead.speed, 0);
  assert.equal(follower.speed, 0);
  assert.ok(lead.active && follower.active);
  assert.equal(lead.vehicle.length, 2.8);
  assert.equal(follower.vehicle.length, 5);
  assert.ok(Math.abs(front(lead) - (nearEdge(lead) - STOP_BUFFER)) < 0.01);
  assert.ok(lead.progress - follower.progress - (lead.vehicle.length + follower.vehicle.length) / 2 >= FOLLOWING_GAP);
  const waitingPositions = [lead.progress, follower.progress];
  advanceTo(simulation, 19.9);
  assert.deepEqual([lead.progress, follower.progress], waitingPositions);
  simulation.select(lead.id);
  advanceTo(simulation, 20.2);
  assert.ok(lead.speed > 0 && lead.speed < lead.vehicle.desiredSpeed);
  const releaseSpeed = lead.speed;
  advanceTo(simulation, 21.4);
  assert.ok(follower.speed > 0 && lead.speed > releaseSpeed);
  assert.equal(simulation.getSnapshot().selectedId, lead.id);
});

test('amber brakes with room, permits an early unavoidable stop dilemma, and holds a late approach', () => {
  function setup(distance) {
    const actors = vehiclesOf(createSimulation());
    const actor = actors.find(item => item.id === 'C-09');
    const lane = actors.filter(item => item.axis === actor.axis && item.lane === actor.lane && item !== actor);
    lane.forEach((item, index) => { item.progress = -32 + index * 8; });
    actor.progress = nearEdge(actor) - STOP_BUFFER - VEHICLE_ASSETS[actor.id].size / 2 - distance;
    return { actor, move: createVehicleBehavior(actors, 29) };
  }
  const roomy = setup(7);
  const cruise = roomy.actor.speed;
  for (let i = 0; i < 120; i++) roomy.move(15 + i / 60, STEP_SECONDS);
  assert.ok(roomy.actor.speed < cruise);
  assert.equal(roomy.actor.vehicle.committed, false);
  assert.ok(front(roomy.actor) <= nearEdge(roomy.actor) - STOP_BUFFER + 1e-8);

  const early = setup(0.5);
  assert.ok(stoppingDistance(early.actor.speed, early.actor.vehicle.braking) > 0.5);
  for (let i = 0; i < 180; i++) early.move(15 + i / 60, STEP_SECONDS);
  const beforeRed = early.actor.progress;
  early.move(18, STEP_SECONDS);
  assert.equal(early.actor.vehicle.state, 'clearing-intersection');
  assert.ok(early.actor.progress > beforeRed);
  for (let i = 181; i < 300; i++) early.move(15 + i / 60, STEP_SECONDS);
  assert.equal(early.actor.vehicle.committed, true);
  assert.ok(early.actor.progress - early.actor.vehicle.length / 2 > 7.55);

  const late = setup(2.5);
  const lateSpeed = late.actor.speed;
  late.move(17, STEP_SECONDS);
  assert.ok(Math.abs(lateSpeed - late.actor.speed - late.actor.vehicle.emergencyBraking * STEP_SECONDS) < 1e-9);
  for (let i = 1; i < 175; i++) late.move(17 + i / 60, STEP_SECONDS);
  assert.equal(late.actor.speed, 0);
  assert.equal(late.actor.vehicle.committed, false);
  assert.ok(front(late.actor) <= nearEdge(late.actor) - STOP_BUFFER + 1e-8);
});

test('twelve cycles preserve lane order, bumper spacing, safe signal transitions and offscreen recycling', () => {
  const simulation = createSimulation({ intelligentTraffic: true });
  const vehicles = vehiclesOf(simulation);
  const lanes = STOP_LINES.map(({ axis, direction }) => vehicles.filter(actor => actor.axis === axis && Math.sign(actor.lane) === direction));
  const wraps = new Map(vehicles.map(actor => [actor.id, 0]));
  let waiting = 0;
  for (let tick = 0; tick < 60 * 480; tick++) {
    const previous = vehicles.map(actor => actor.progress);
    simulation.advance(STEP_SECONDS);
    const phase = intersectionSignals.stateAt(simulation.time);
    let occupiedAxis;
    for (const [i, actor] of vehicles.entries()) {
      const { length, desiredSpeed, state } = actor.vehicle;
      assert.ok(actor.speed >= 0 && actor.speed <= desiredSpeed + 1e-9);
      assert.equal(actor[actor.axis === 'x' ? 'z' : 'x'], actor.lane);
      if (state === 'waiting-at-signal') {
        waiting++;
        assert.ok(actor.active);
        assert.ok(front(actor) <= nearEdge(actor) - STOP_BUFFER + 1e-8);
      }
      const rear = actor.progress - length / 2;
      if (front(actor) > -4.5 && rear < 4.5) {
        assert.ok(!occupiedAxis || occupiedAxis === actor.axis);
        occupiedAxis = actor.axis;
      }
      if (actor.vehicle.committed && front(actor) > nearEdge(actor) && rear < 7.55) {
        assert.notEqual(phase.vehicles[actor.axis === 'x' ? 'z' : 'x'], 'green');
      }
      if (previous[i] < nearEdge(actor) - length / 2 && front(actor) >= nearEdge(actor)) {
        assert.notEqual(phase.vehicles[actor.axis], 'red');
      }
      if (actor.progress < previous[i]) {
        assert.ok(previous[i] >= 38 && actor.progress <= -37.9, actor.id);
        assert.ok(!actor.active);
        assert.equal(actor.previousX, actor.x);
        assert.equal(actor.previousZ, actor.z);
        wraps.set(actor.id, wraps.get(actor.id) + 1);
      }
    }
    for (const lane of lanes) {
      const ordered = [...lane].sort((a, b) => a.progress - b.progress);
      for (let i = 1; i < ordered.length; i++) {
        const behind = ordered[i - 1], ahead = ordered[i];
        assert.ok(ahead.progress - behind.progress - (ahead.vehicle.length + behind.vehicle.length) / 2 >= FOLLOWING_GAP - 1e-8);
      }
    }
  }
  assert.ok(waiting > 0);
  assert.ok([...wraps.values()].every(count => count >= 2));
  assert.equal(new Set(simulation.actors.map(actor => actor.id)).size, 30);
});

test('intelligent state and pedestrian timing are frame-rate independent and survive pause and quality changes', () => {
  const slow = createSimulation({ intelligentTraffic: true });
  const fast = createSimulation({ intelligentTraffic: true });
  const pedestrianControl = createSimulation();
  for (let i = 0; i < 2501; i++) slow.advance(1 / 25);
  for (let i = 0; i < 15006; i++) fast.advance(1 / 150);
  for (let i = 0; i < 2501; i++) pedestrianControl.advance(1 / 25);
  assert.equal(slow.time, fast.time);
  assert.deepEqual(slow.actors, fast.actors);
  assert.deepEqual(slow.actors.filter(actor => actor.kind === 'Person'),
    pedestrianControl.actors.filter(actor => actor.kind === 'Person'));
  const active = vehiclesOf(slow).find(actor => actor.active);
  slow.select(active.id);
  const snapshot = slow.getSnapshot(), paused = structuredClone(slow.actors), time = slow.time;
  const phase = intersectionSignals.stateAt(time);
  for (const quality of Object.keys(PRESETS)) {
    environmentQuality(quality);
    getModelAsset(active.id, quality === 'low' ? 0 : null);
    assert.deepEqual(slow.actors, paused);
    assert.equal(slow.getSnapshot(), snapshot);
    assert.equal(intersectionSignals.stateAt(slow.time), phase);
  }
  slow.advance(STEP_SECONDS);
  fast.advance(STEP_SECONDS);
  assert.deepEqual(slow.actors, fast.actors);
  assert.equal(slow.getSnapshot().selectedId, active.id);
});

test('a recycling vehicle waits outside the monitor while its lane entrance is occupied', () => {
  const actors = vehiclesOf(createSimulation());
  const lead = actors.find(actor => actor.id === 'C-05');
  const tail = actors.filter(actor => actor.axis === 'x' && actor.lane === lead.lane && actor !== lead);
  lead.progress = 38;
  tail[0].progress = -37.9;
  tail[1].progress = -21;
  const move = createVehicleBehavior(actors, 29);
  move(STEP_SECONDS, STEP_SECONDS);
  assert.equal(lead.progress, 38);
  assert.equal(lead.speed, 0);
  assert.equal(lead.vehicle.state, 'waiting-to-recycle');
  assert.equal(lead.active, false);
  for (let tick = 2; tick < 180 && lead.progress > 0; tick++) move(tick * STEP_SECONDS, STEP_SECONDS);
  assert.equal(lead.progress, -38);
  assert.equal(lead.speed, 0);
  assert.equal(lead.previousX, lead.x);
  assert.ok(tail[0].progress - lead.progress - (tail[0].vehicle.length + lead.vehicle.length) / 2 > FOLLOWING_GAP);
});
