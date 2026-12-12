export const BUILDINGS = [-1, 1].flatMap(s => [-1, 1].map(t => ({
  x: s * 17, z: t * 17, h: s === t ? 8 : 13,
  w: s > 0 ? 13 : 10, d: t > 0 ? 11 : 14,
})));
