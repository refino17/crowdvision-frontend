export const SIGNAL_TIMING = Object.freeze({
  northSouthGreen: 15, northSouthAmber: 3, northSouthClearance: 2,
  eastWestGreen: 15, eastWestAmber: 3, eastWestClearance: 2,
});

export function createIntersectionSignals(overrides = {}) {
  const timing = { ...SIGNAL_TIMING, ...overrides };
  let cycle = 0;
  const phases = [
    ['northSouthGreen', 'green', 'red'],
    ['northSouthAmber', 'amber', 'red'],
    ['northSouthClearance', 'red', 'red'],
    ['eastWestGreen', 'red', 'green'],
    ['eastWestAmber', 'red', 'amber'],
    ['eastWestClearance', 'red', 'red'],
  ].map(([id, northSouth, eastWest]) => {
    const seconds = timing[id];
    if (!Number.isFinite(seconds) || seconds <= 0) throw new RangeError(`Invalid signal duration: ${id}`);
    cycle += seconds;
    if (!Number.isFinite(cycle)) throw new RangeError('Signal cycle overflow');
    return Object.freeze({
      id, until: cycle,
      vehicles: Object.freeze({ z: northSouth, x: eastWest }),
      pedestrians: Object.freeze({
        // The key denotes the pedestrian direction, perpendicular to the crossed road.
        x: eastWest === 'green' ? 'walk' : 'stop',
        z: northSouth === 'green' ? 'walk' : 'stop',
      }),
    });
  });

  return Object.freeze({
    cycle,
    secondsUntilGreen(axis, seconds) {
      const greenStart = axis === 'z' ? 0 : phases[2].until;
      const elapsed = seconds % cycle;
      const remaining = greenStart - elapsed;
      return remaining > 0 ? remaining : remaining + cycle;
    },
    stateAt(seconds) {
      const elapsed = Number.isFinite(seconds) ? Math.max(0, seconds) % cycle : 0;
      for (const phase of phases) {
        if (elapsed < phase.until) return phase;
      }
    },
  });
}

export const intersectionSignals = createIntersectionSignals();
