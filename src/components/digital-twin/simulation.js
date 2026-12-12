import { createPedestrianBehavior } from './pedestrianBehavior.js';
import { createVehicleBehavior } from './vehicleBehavior.js';

export const STEP_SECONDS = 1 / 60;
const MONITORING_LIMIT = 29;
const HISTORY_INTERVAL = 30;

const definitions = [
  ...Array.from({ length: 12 }, (_, index) => {
    const kind = index % 5 === 0 ? 'Truck' : 'Car';
    return {
      id: `${kind === 'Truck' ? 'T' : 'C'}-${String(index + 1).padStart(2, '0')}`,
      kind, index, speed: kind === 'Truck' ? 2.1 : 2.8, span: 76,
      axis: index >= 6 ? 'z' : 'x', lane: index % 2 ? 2 : -2,
      offset: Math.floor(index / 2) % 3 * 25 + (index >= 6 ? 10 : 0),
      bounds: [1.55, 1.6, kind === 'Truck' ? 4.1 : 2.8],
    };
  }),
  ...Array.from({ length: 18 }, (_, index) => ({
    id: `P-${String(index + 1).padStart(2, '0')}`,
    kind: 'Person', index, speed: 0.95, span: 66, axis: 'x',
    lane: index % 2 ? 6.5 : -6.5, offset: Math.floor(index / 2) * 7.3,
    bounds: [0.65, 1.68, 0.68],
  })),
];

function place(actor, time) {
  const progress = (time * actor.speed + actor.offset) % actor.span - actor.span / 2;
  const direction = Math.sign(actor.lane);
  actor.previousX = actor.x;
  actor.previousZ = actor.z;
  actor.x = actor.axis === 'x' ? progress * direction : actor.lane;
  actor.z = actor.axis === 'z' ? progress * direction : actor.lane;
  actor.active = Math.abs(progress) < MONITORING_LIMIT;
  if (Math.abs(progress - actor.progress) > actor.span / 2) {
    actor.previousX = actor.x;
    actor.previousZ = actor.z;
  }
  actor.progress = progress;
}

function getCounts(actors) {
  const counts = { cars: 0, trucks: 0, people: 0 };
  for (const actor of actors) {
    if (actor.active) counts[{ Car: 'cars', Truck: 'trucks', Person: 'people' }[actor.kind]]++;
  }
  return counts;
}

export function createSimulation({ intelligentTraffic = false, intelligentPedestrians = false } = {}) {
  const actors = definitions.map(definition => {
    const actor = { ...definition, progress: 0 };
    actor.y = actor.kind === 'Person' ? 0.12 : 0.08;
    actor.yaw = actor.axis === 'z'
      ? (actor.lane > 0 ? 0 : Math.PI)
      : Math.sign(actor.lane) * Math.PI / 2;
    place(actor, 0);
    actor.previousX = actor.x;
    actor.previousZ = actor.z;
    return actor;
  });
  const moveVehicles = intelligentTraffic ? createVehicleBehavior(actors, MONITORING_LIMIT) : null;
  const movePedestrians = intelligentPedestrians ? createPedestrianBehavior(actors, MONITORING_LIMIT) : null;
  const scriptedActors = actors.filter(actor => actor.kind === 'Person' ? !movePedestrians : !moveVehicles);
  const listeners = new Set();
  let selectedId = null;
  let tick = 0;
  let remainder = 0;
  let counts = getCounts(actors);
  let history = [counts.people];
  let snapshot = { counts, history, selectedId };

  function publish() {
    snapshot = { counts, history, selectedId };
    listeners.forEach(listener => listener());
  }

  return {
    actors,
    alpha: 1,
    time: 0,
    renderTime: 0,
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    select(id) {
      if (id !== null && !actors.some(actor => actor.id === id && actor.active)) return;
      if (id === selectedId) return;
      selectedId = id;
      publish();
    },
    advance(seconds) {
      // Discard background-tab and long-stall time rather than replaying it on return.
      remainder += Math.min(Math.max(seconds, 0), 0.1);
      let changed = false;
      while (remainder + 1e-10 >= STEP_SECONDS) {
        remainder = Math.max(0, remainder - STEP_SECONDS);
        this.time = ++tick * STEP_SECONDS;
        moveVehicles?.(this.time, STEP_SECONDS);
        for (const actor of scriptedActors) place(actor, this.time);
        movePedestrians?.(this.time, STEP_SECONDS);

        const nextCounts = getCounts(actors);
        const countChanged = Object.keys(counts).some(key => counts[key] !== nextCounts[key]);
        if (countChanged) counts = nextCounts;
        const sampleDue = tick % HISTORY_INTERVAL === 0;
        if (sampleDue) history = [...history.slice(-39), counts.people];
        changed ||= sampleDue || countChanged;
      }
      this.alpha = tick === 0 ? 1 : remainder / STEP_SECONDS;
      this.renderTime = Math.max(0, this.time - STEP_SECONDS * (1 - this.alpha));
      if (changed) publish();
    },
  };
}
