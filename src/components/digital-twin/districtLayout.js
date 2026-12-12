export const CORE_EDGE = 30;
export const CITY_EDGE = 166;
export const DISTRICT_DETAIL = Object.freeze({
  low: { facade: 0, reflections: 0 },
  standard: { facade: 1, reflections: 0.20 },
  high: { facade: 2, reflections: 0.32 },
  ultra: { facade: 3, reflections: 0.42 },
});

export function wantsExpandedDistrict(value) {
  return value !== '0';
}

export function districtLayout(seed = 63081) {
  let state = seed >>> 0;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const between = (low, high) => low + random() * (high - low);
  const architecture = ['#a99d8c', '#ad8e7a', '#c0b8a9', '#8c9598', '#b2a6a0', '#9fabb2'];
  const skyline = ['#8899a4', '#9da8ad', '#a1a9ad', '#82909d'];
  return [-1, 1].flatMap(sx => [-1, 1].map(sz => {
    const buildings = [], towers = [], parks = [];
    function building(x, z, w, d, h, palette, target) {
      target.push({ x: sx * x, z: sz * z, w, d, h,
        color: palette[Math.floor(random() * palette.length)], style: Math.floor(random() * 3) });
    }
    // Low-rise infill begins behind the approved pavements, inside the first block.
    building(between(34.5, 35.0), between(15, 22), between(6, 7.4), between(13, 19), between(8, 13),
      architecture, buildings);
    building(between(15, 22), between(34.5, 35.0), between(13, 19), between(6, 7.4), between(9, 15),
      architecture, buildings);
    for (const [i, x] of [22, 64, 104].entries()) {
      for (const [j, z] of [22, 64, 104].entries()) {
        if (i === 0 && j === 0) continue;
        const distant = i === 2 || j === 2;
        const park = !distant && (i + j + (sx === sz ? 1 : 0)) % 3 === 0;
        if (park) parks.push({ x: sx * x, z: sz * (z + 12) });
        for (const side of [-1, 1]) {
          building(x + side * 8 + between(-1, 1), z + (park ? between(-5, -2) : between(-3, 3)),
            between(11, 13.8), between(12, 18), distant ? between(14, 28) : between(8, 19),
            distant ? skyline : architecture, distant ? towers : buildings);
        }
      }
    }
    for (const lateral of [17, 62, 103]) {
      building(lateral, between(141, 150), between(12, 22), between(13, 21), between(17, 45), skyline, towers);
      building(between(144, 150), lateral, between(12, 21), between(12, 20), between(15, 39), skyline, towers);
    }
    return { sx, sz, buildings, towers, parks };
  }));
}

export const DISTRICT = districtLayout();
