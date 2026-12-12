import { BufferGeometry, Float32BufferAttribute } from 'three';

export const STREET = Object.freeze({
  extent: 80, edge: 4.5, roadY: 0.04, sidewalkEdge: 5, sidewalkEnd: 30, sidewalkY: 0.13,
});
export const TILE_WIDTH = Object.freeze({ asphalt: 2.1, pavement: 1.8 });
export const CROSSWALK = Object.freeze({ start: 5.35, end: 7.55 });
const curbWidth = 0.18;
const rampStart = 5.4;
const rampEnd = 7.6;
const rampTransition = 0.4;
const paintY = STREET.roadY + 0.0015;

function rampFactor(along) {
  return Math.max(0, Math.min(1, (along - rampStart) / rampTransition,
    (rampEnd - along) / rampTransition));
}

function shoulderHeight(distance, along) {
  const { edge, sidewalkEdge, roadY, sidewalkY } = STREET;
  const slope = (distance - edge) / (sidewalkEdge - edge);
  return sidewalkY - (sidewalkY - roadY) * rampFactor(along) * (1 - slope);
}

export function streetPedestrianGround(x, z) {
  const distance = Math.abs(x);
  if (distance <= STREET.edge) return STREET.roadY;
  return distance >= STREET.sidewalkEdge
    ? STREET.sidewalkY : shoulderHeight(distance, Math.abs(z));
}

function meshBuilder(tile = 1) {
  const positions = [], uvs = [], indices = [], colors = [];
  return {
    quad(points, tones) {
      const start = positions.length / 3;
      for (const [index, point] of points.entries()) {
        const [x, , z] = point;
        positions.push(...point);
        uvs.push(x / tile, -z / tile);
        if (tones) colors.push(tones[index], tones[index], tones[index]);
      }
      indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
    },
    finish() {
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
      geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
      if (colors.length) geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
      geometry.setIndex(indices);
      geometry.computeVertexNormals();
      return geometry;
    },
  };
}

function flat(builder, x0, x1, z0, z1, y, tones) {
  builder.quad([[x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0]], tones);
}

export function makeStreetGeometry() {
  const { extent, edge, roadY, sidewalkEdge, sidewalkEnd, sidewalkY } = STREET;
  const asphalt = meshBuilder(TILE_WIDTH.asphalt);
  const pavement = meshBuilder(TILE_WIDTH.pavement);
  const curb = meshBuilder();
  const paint = meshBuilder();
  // Five disjoint quads share one road plane and a world-space UV origin.
  flat(asphalt, -extent, -edge, -edge, edge, roadY);
  flat(asphalt, -edge, edge, -edge, edge, roadY);
  flat(asphalt, edge, extent, -edge, edge, roadY);
  flat(asphalt, -edge, edge, -extent, -edge, roadY);
  flat(asphalt, -edge, edge, edge, extent, roadY);

  const stations = [sidewalkEdge, rampStart, rampStart + rampTransition,
    rampEnd - rampTransition, rampEnd, sidewalkEnd];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      flat(pavement, Math.min(sx * sidewalkEdge, sx * sidewalkEnd), Math.max(sx * sidewalkEdge, sx * sidewalkEnd),
        Math.min(sz * sidewalkEdge, sz * sidewalkEnd), Math.max(sz * sidewalkEdge, sz * sidewalkEnd), sidewalkY);
      flat(curb, Math.min(sx * edge, sx * sidewalkEdge), Math.max(sx * edge, sx * sidewalkEdge),
        Math.min(sz * edge, sz * sidewalkEdge), Math.max(sz * edge, sz * sidewalkEdge), sidewalkY);
      for (const swap of [false, true]) {
        const point = (across, along, y) => swap
          ? [sx * along, y, sz * across] : [sx * across, y, sz * along];
        // Reversing one axis reverses the winding. Tops remain front-facing.
        const reverse = (sx * sz < 0) !== swap;
        for (let i = 1; i < stations.length; i++) {
          const a = stations[i - 1], b = stations[i];
          const top = (builder, lo, hi) => {
            const corners = [
              point(lo, a, shoulderHeight(lo, a)), point(lo, b, shoulderHeight(lo, b)),
              point(hi, b, shoulderHeight(hi, b)), point(hi, a, shoulderHeight(hi, a)),
            ];
            builder.quad(reverse ? corners.reverse() : corners);
          };
          top(curb, edge, edge + curbWidth);
          top(pavement, edge + curbWidth, sidewalkEdge);
          const topA = shoulderHeight(edge, a), topB = shoulderHeight(edge, b);
          if (topA > roadY || topB > roadY) {
            const face = [point(edge, a, roadY), point(edge, b, roadY),
              point(edge, b, topB), point(edge, a, topA)];
            curb.quad(reverse ? face.reverse() : face);
          }
        }
        const cornerFace = [point(edge, edge, roadY), point(edge, sidewalkEdge, roadY),
          point(edge, sidewalkEdge, sidewalkY), point(edge, edge, sidewalkY)];
        curb.quad(reverse ? cornerFace.reverse() : cornerFace);
        const outerFace = [point(sidewalkEnd, sidewalkEdge, 0), point(sidewalkEnd, sidewalkEnd, 0),
          point(sidewalkEnd, sidewalkEnd, sidewalkY), point(sidewalkEnd, sidewalkEdge, sidewalkY)];
        curb.quad(reverse ? outerFace : outerFace.reverse());
      }
    }
  }

  let stripe = 0;
  const painted = (x0, x1, z0, z1) => {
    const tone = 0.91 + (stripe++ % 5) * 0.015;
    flat(paint, x0, x1, z0, z1, paintY, [tone, tone - 0.035, tone, tone - 0.02]);
  };
  for (let n = -28; n <= 28; n += 4) {
    if (Math.abs(n) <= 6) continue;
    painted(n - 1, n + 1, -0.065, 0.065);
    painted(-0.065, 0.065, n - 1, n + 1);
  }
  for (const sign of [-1, 1]) {
    const start = Math.min(sign * CROSSWALK.start, sign * CROSSWALK.end);
    const end = Math.max(sign * CROSSWALK.start, sign * CROSSWALK.end);
    for (let i = 0; i < 8; i++) {
      const lane = i - 3.5;
      painted(lane - 0.26, lane + 0.26, start, end);
      painted(start, end, lane - 0.26, lane + 0.26);
    }
  }
  return { asphalt: asphalt.finish(), pavement: pavement.finish(), curb: curb.finish(), paint: paint.finish() };
}
