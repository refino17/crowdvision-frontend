import { intersectionSignals } from './intersectionSignals.js';
import { STREET } from './streetGeometry.js';
import { VEHICLE_ASSETS } from './modelAssets.js';

export const CROSSING_CURB = STREET.sidewalkEdge + 0.2;
export const PEDESTRIAN_SPACING = 0.95;
const WALK_SPEED = 1.35;
const CROSS_SPEED = 1.45;
const ACCELERATION = 1.8;
const BRAKING = 2.1;
// Cover the painted crossing and a little extra occupancy along the vehicle route.
const CROSSING_HALF_WIDTH = 1.3;
const CLEARANCE_MARGIN = 0.55;
const crossingTime = 2 * CROSSING_CURB / CROSS_SPEED + CROSS_SPEED / (2 * ACCELERATION) + CLEARANCE_MARGIN;

export function wantsIntelligentPedestrians(comparison) {
  return comparison === null || comparison === '1';
}

export function crossingIsClear(crossing, vehicles) {
  for (const vehicle of vehicles) {
    if (vehicle.axis !== 'z') continue;
    const center = crossing * Math.sign(vehicle.lane);
    const half = (vehicle.vehicle?.length ??
      Math.max(VEHICLE_ASSETS[vehicle.id].size, vehicle.kind === 'Truck' ? 3.8 : 2.5)) / 2;
    const before = center - CROSSING_HALF_WIDTH - half;
    const after = center + CROSSING_HALF_WIDTH + half;
    const progress = vehicle.progress;
    if (progress >= before && progress <= after) return false;
    if (vehicle.vehicle) {
      if (vehicle.vehicle.committed && progress < after) return false;
    } else {
      // Scripted vehicles keep moving through red, including when they wrap offscreen.
      const distance = before - progress + (progress > after ? vehicle.span : 0);
      if (distance <= vehicle.speed * crossingTime) return false;
    }
  }
  return true;
}

export function canEnterCrossing(phase, walkRemaining, crossing, vehicles) {
  return phase.pedestrians.x === 'walk' && walkRemaining >= crossingTime && crossingIsClear(crossing, vehicles);
}

function placePedestrian(actor, monitoringLimit, snap = false) {
  actor.previousX = snap ? actor.progress * actor.pedestrian.direction : actor.x;
  actor.x = actor.progress * actor.pedestrian.direction;
  actor.previousZ = actor.z = actor.lane;
  actor.active = Math.abs(actor.progress) < monitoringLimit;
}

function movePedestrian(actor, leader, allowed, dt) {
  const motion = actor.pedestrian;
  motion.previousDistance = motion.distance;
  motion.previousSpeed = actor.speed;
  const progress = actor.progress;
  const atCurb = progress >= -CROSSING_CURB - 1e-8;
  const stop = !motion.admitted && !(allowed && atCurb);
  if (!stop && !motion.admitted) motion.admitted = true;
  let limit = stop ? -CROSSING_CURB : Infinity;
  let target = motion.admitted && progress < CROSSING_CURB ? CROSS_SPEED : WALK_SPEED;

  if (leader) {
    const followingLimit = leader.progress - PEDESTRIAN_SPACING;
    const available = Math.max(0, followingLimit - progress);
    const followingSpeed = leader.speed < 0.01 && available < 0.015
      ? 0 : Math.sqrt(leader.speed ** 2 + 2 * BRAKING * available);
    target = Math.min(target, followingSpeed);
    limit = Math.min(limit, followingLimit);
  }
  if (stop) target = Math.min(target, Math.sqrt(2 * BRAKING * Math.max(0, -CROSSING_CURB - progress)));

  const nextSpeed = actor.speed + Math.max(-BRAKING * dt, Math.min(ACCELERATION * dt, target - actor.speed));
  const next = Math.max(progress, Math.min(limit, progress + (actor.speed + nextSpeed) * 0.5 * dt));
  actor.speed = next >= limit ? Math.min(nextSpeed, stop && limit === -CROSSING_CURB ? 0 : leader.speed) : nextSpeed;
  actor.progress = next;
  motion.distance += next - progress;
  if (motion.admitted && next < CROSSING_CURB) motion.state = 'crossing';
  else if (next >= CROSSING_CURB) motion.state = 'walking';
  else if (actor.speed < 0.01) motion.state = atCurb ? 'waiting at crossing' : 'waiting in queue';
  else motion.state = next > -CROSSING_CURB - 3 ? 'approaching crossing' : 'walking';
}

export function createPedestrianBehavior(actors, monitoringLimit) {
  const pedestrians = actors.filter(actor => actor.kind === 'Person');
  const vehicles = actors.filter(actor => actor.kind !== 'Person' && actor.axis === 'z');
  const paths = [...new Set(pedestrians.map(actor => actor.lane))].map(lane => ({
    lane,
    people: pedestrians.filter(actor => actor.lane === lane).sort((a, b) => b.progress - a.progress),
  }));
  for (const actor of pedestrians) {
    // The scripted initial spacing places four centers inside the road.
    // Start those actors on the adjacent sidewalks with their original heading.
    if (Math.abs(actor.progress) < CROSSING_CURB) actor.progress = Math.sign(actor.progress) * CROSSING_CURB;
    const admitted = actor.progress >= CROSSING_CURB;
    actor.speed = actor.progress === -CROSSING_CURB ? 0 : WALK_SPEED;
    actor.pedestrian = {
      admitted, direction: Math.sign(actor.lane), distance: 0, previousDistance: 0,
      previousSpeed: actor.speed, state: actor.speed ? 'walking' : 'waiting at crossing',
    };
    placePedestrian(actor, monitoringLimit, true);
  }
  return (time, dt) => {
    const phase = intersectionSignals.stateAt(time);
    const remaining = phase.until - time % intersectionSignals.cycle;
    for (const { lane, people } of paths) {
      const first = people[0];
      const entrance = -first.span / 2;
      const recycled = first.progress >= first.span / 2 &&
        (people.length === 1 || people.at(-1).progress - entrance >= PEDESTRIAN_SPACING + 0.3);
      if (recycled) {
        first.progress = entrance;
        first.speed = 0;
        first.pedestrian.admitted = false;
        first.pedestrian.previousSpeed = 0;
        first.pedestrian.previousDistance = first.pedestrian.distance;
        first.pedestrian.state = 'walking';
        people.push(people.shift());
        placePedestrian(first, monitoringLimit, true);
      }
      const allowed = canEnterCrossing(phase, remaining, lane, vehicles);
      for (let i = 0; i < people.length; i++) {
        const actor = people[i];
        if (recycled && actor === first) continue;
        if (actor.progress >= actor.span / 2 && i === 0) {
          actor.speed = actor.pedestrian.previousSpeed = 0;
          actor.pedestrian.previousDistance = actor.pedestrian.distance;
          actor.pedestrian.state = 'waiting to recycle';
        } else {
          movePedestrian(actor, people[i - 1], allowed, dt);
        }
        placePedestrian(actor, monitoringLimit);
      }
    }
  };
}

// Sample gait at the same interpolation point as the rendered position.
export function pedestrianDistance(actor, alpha) {
  const { previousDistance, distance } = actor.pedestrian;
  return previousDistance + (distance - previousDistance) * alpha;
}

export function pedestrianWalkWeight(actor, alpha) {
  const { previousSpeed } = actor.pedestrian;
  return Math.min(1, (previousSpeed + (actor.speed - previousSpeed) * alpha) / 0.22);
}
