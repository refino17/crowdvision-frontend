import { intersectionSignals } from './intersectionSignals.js';
import { VEHICLE_ASSETS } from './modelAssets.js';
import { STOP_LINES } from './trafficLayout.js';
import { CROSSWALK } from './streetGeometry.js';

export const STOP_BUFFER = 0.22;
export const FOLLOWING_GAP = 1.1;
const FOLLOWING_TIME = 0.8;
const profiles = {
  sedan: [4.6, 1.55, 2.1, 5.2],
  suv: [4.4, 1.45, 2.0, 5.0],
  pickup: [4.3, 1.35, 1.95, 4.9],
  van: [4.1, 1.25, 1.85, 4.6],
  bus: [3.8, 1.05, 1.7, 4.2],
  truck: [3.9, 1.15, 1.75, 4.4],
};

export function wantsIntelligentTraffic(comparison) {
  return comparison !== '0';
}

export function stoppingDistance(speed, braking) {
  return speed * speed / (2 * braking);
}

function travelTime(distance, speed, cruise, acceleration) {
  const rampDistance = (cruise * cruise - speed * speed) / (2 * acceleration);
  if (distance <= rampDistance) {
    return 2 * distance / (speed + Math.sqrt(speed * speed + 2 * acceleration * distance));
  }
  return (cruise - speed) / acceleration + (distance - rampDistance) / cruise;
}

export function laneStopEdge({ axis, direction, x, z, width, depth }) {
  return direction * (axis === 'x' ? x : z) - (axis === 'x' ? width : depth) / 2;
}

function moveVehicle(actor, leader, stopEdge, indication, secondsToOpposingGreen, dt) {
  const { desiredSpeed, length, acceleration, braking, emergencyBraking } = actor.vehicle;
  const half = length / 2;
  const front = actor.progress + half;
  const rear = actor.progress - half;
  const stop = stopEdge - STOP_BUFFER - half;
  const distance = Math.max(0, stop - actor.progress);
  const speed = actor.speed;
  const committed = actor.vehicle.committed;
  const clearing = committed && rear < CROSSWALK.end;
  // Leave a little headroom for following and the discrete integration step.
  const canClear = !committed &&
    travelTime(CROSSWALK.end - rear, speed, desiredSpeed, acceleration) + 0.35 <= secondsToOpposingGreen;
  const amberCommit = indication === 'amber' && stoppingDistance(speed, braking) + speed * dt > distance;
  const signalStop = !committed && !(canClear && (indication === 'green' || amberCommit));
  let target = desiredSpeed;
  let limit = Infinity;
  const signalLimit = signalStop ? Math.max(actor.progress, stop) : Infinity;
  let rate = braking;
  if (signalStop) {
    limit = signalLimit;
    target = Math.min(target, Math.sqrt(2 * braking * distance));
    if (stoppingDistance(speed, braking) + speed * dt > distance + 0.06) rate = emergencyBraking;
  }

  let following = false;
  if (leader) {
    const leaderRear = leader.progress - leader.vehicle.length / 2;
    const available = Math.max(0, leaderRear - front - FOLLOWING_GAP);
    const timeTerm = braking * FOLLOWING_TIME;
    const followingSpeed = leader.speed < 0.02 && available < 0.015 ? 0
      : Math.sqrt(timeTerm ** 2 + leader.speed ** 2 + 2 * braking * available) - timeTerm;
    following = followingSpeed < target;
    target = Math.min(target, followingSpeed);
    limit = Math.min(limit, Math.max(actor.progress, leaderRear - half - FOLLOWING_GAP));
    const brakingGap = Math.max(0, stoppingDistance(speed, braking) - stoppingDistance(leader.speed, braking));
    if (brakingGap + speed * dt > available + 0.06) rate = emergencyBraking;
  }

  const nextSpeed = speed + Math.max(-rate * dt, Math.min(acceleration * dt, target - speed));
  const step = (speed + nextSpeed) * 0.5 * dt;
  const next = Math.min(limit, actor.progress + step);
  actor.speed = next >= limit ? Math.min(nextSpeed, limit === signalLimit ? 0 : leader.speed) : nextSpeed;
  actor.progress = next;
  if (!signalStop && next > stop) actor.vehicle.committed = true;
  if (clearing) actor.vehicle.state = 'clearing-intersection';
  else if (following) actor.vehicle.state = 'following';
  else if (signalStop && distance < 0.025 && actor.speed < 0.02) actor.vehicle.state = 'waiting-at-signal';
  else if (actor.speed < speed) actor.vehicle.state = 'braking';
  else if (signalStop && distance < 8) actor.vehicle.state = 'approaching-signal';
  else if (actor.speed < desiredSpeed) actor.vehicle.state = 'accelerating';
  else actor.vehicle.state = 'cruising';
}

export function writeVehiclePose(actor, monitoringLimit, recycled = false) {
  actor.previousX = actor.x;
  actor.previousZ = actor.z;
  const coordinate = actor.progress * actor.vehicle.direction;
  actor.x = actor.axis === 'x' ? coordinate : actor.lane;
  actor.z = actor.axis === 'z' ? coordinate : actor.lane;
  actor.active = Math.abs(actor.progress) < monitoringLimit;
  if (recycled) {
    actor.previousX = actor.x;
    actor.previousZ = actor.z;
  }
}

export function createVehicleBehavior(actors, monitoringLimit) {
  const lanes = STOP_LINES.map(line => ({
    axis: line.axis, stopEdge: laneStopEdge(line),
    vehicles: actors.filter(actor => actor.kind !== 'Person' &&
      actor.axis === line.axis && Math.sign(actor.lane) === line.direction)
      .sort((a, b) => b.progress - a.progress),
  }));
  for (const { stopEdge, vehicles } of lanes) {
    for (const actor of vehicles) {
      const asset = VEHICLE_ASSETS[actor.id];
      const [desiredSpeed, acceleration, braking, emergencyBraking] = profiles[asset.type];
      actor.vehicle = {
        direction: Math.sign(actor.lane), length: asset.size, desiredSpeed, acceleration, braking, emergencyBraking,
        committed: actor.progress + asset.size / 2 > stopEdge, state: 'cruising',
      };
      const initiallyRed = intersectionSignals.stateAt(0).vehicles[actor.axis] === 'red';
      const available = stopEdge - STOP_BUFFER - asset.size / 2 - actor.progress;
      actor.speed = initiallyRed && !actor.vehicle.committed
        ? Math.min(desiredSpeed, Math.sqrt(2 * braking * Math.max(0, available))) : desiredSpeed;
      actor.bounds = [actor.bounds[0], actor.bounds[1], asset.size];
    }
  }
  return (time, dt) => {
    const { vehicles: indications } = intersectionSignals.stateAt(time);
    const xClearance = intersectionSignals.secondsUntilGreen('z', time);
    const zClearance = intersectionSignals.secondsUntilGreen('x', time);
    for (const { axis, stopEdge, vehicles } of lanes) {
      const first = vehicles[0];
      const tail = vehicles[vehicles.length - 1];
      const entrance = -first.span / 2;
      const space = tail.progress - tail.vehicle.length / 2 - (entrance + first.vehicle.length / 2);
      const recycled = first.progress >= first.span / 2 && space > FOLLOWING_GAP + 0.75;
      if (recycled) {
        first.progress = entrance;
        first.speed = 0;
        first.vehicle.committed = false;
        first.vehicle.state = 'accelerating';
        vehicles.push(vehicles.shift());
        writeVehiclePose(first, monitoringLimit, true);
      }
      for (let i = 0; i < vehicles.length; i++) {
        const actor = vehicles[i];
        if (recycled && actor === first) continue;
        if (actor.progress >= actor.span / 2 && i === 0) {
          actor.speed = 0;
          actor.vehicle.state = 'waiting-to-recycle';
        } else {
          moveVehicle(actor, vehicles[i - 1], stopEdge, indications[axis],
            axis === 'x' ? xClearance : zClearance, dt);
        }
        writeVehiclePose(actor, monitoringLimit);
      }
    }
  };
}
