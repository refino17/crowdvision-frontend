export function wantsTrafficInfrastructure(comparison) {
  return comparison !== '0';
}

export const RESET_VIEW = { position: [10, 36, 43], target: [0, 2.8, -1.5] };

export const VEHICLE_SIGNALS = ['z', 'x'].flatMap(axis => [-1, 1].map(direction => {
  const lane = direction * 2;
  const position = axis === 'z' ? [-direction * 5.45, direction * 8.65] : [direction * 8.65, direction * 5.45];
  const head = axis === 'z' ? [lane, position[1]] : [position[0], lane];
  const yaw = axis === 'z' ? (direction > 0 ? Math.PI : 0) : -direction * Math.PI / 2;
  return { axis, direction, position, head, yaw };
}));

export const PEDESTRIAN_SIGNALS = ['x', 'z'].flatMap(axis => [-1, 1].flatMap(side =>
  [-1, 1].map(end => ({
    axis,
    position: axis === 'x' ? [end * 5.55, side * 8.05] : [side * 8.05, end * 5.55],
    // Each face is read by a pedestrian at the other end of the crossing.
    yaw: axis === 'x' ? -end * Math.PI / 2 : end > 0 ? Math.PI : 0,
  }))));

export const STREETLIGHTS = [-1, 1].flatMap(x => [-1, 1].flatMap(z => [
  { position: [x * 6, z * 13], yaw: -x * Math.PI / 2 },
  { position: [x * 13, z * 5.55], yaw: z > 0 ? Math.PI : 0 },
]));

export const STOP_LINES = VEHICLE_SIGNALS.map(({ axis, direction }) => {
  const distance = -direction * 8.16;
  const side = direction * 2.25;
  return axis === 'z'
    ? { axis, direction, x: side, z: distance, width: 3.9, depth: 0.19 }
    : { axis, direction, x: distance, z: side, width: 0.19, depth: 3.9 };
});
