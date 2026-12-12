import { useLayoutEffect, useRef } from 'react';
import { BoxGeometry, Matrix4, MeshStandardMaterial } from 'three';

import { BUILDINGS } from './cityLayout';
import StreetSurfaces from './StreetSurfaces';

const batches = new Map();
function box(position, size, color, castsShadow = true, lot = null, baselineSurface = false) {
  const key = `${color}/${castsShadow}`;
  if (!batches.has(key)) batches.set(key, { color, castsShadow, transforms: [] });
  const transform = new Matrix4().makeScale(...size);
  transform.setPosition(...position);
  batches.get(key).transforms.push({ matrix: transform, lot, baselineSurface });
}

box([0, -0.25, 0], [160, 0.5, 160], '#c4ccc7', false);
box([0, 0.01, 0], [160, 0.04, 9], '#626d73', false, null, true);
box([0, 0.02, 0], [9, 0.04, 160], '#626d73', false, null, true);
for (const { x, z } of BUILDINGS) {
  box([Math.sign(x) * 17.5, 0.05, Math.sign(z) * 17.5], [25, 0.16, 25], '#e4e6df', false, null, true);
}

function addBuilding(lot) {
  const { x, z, h, w, d } = lot;
  box([x, h / 2, z], [w, h, d], x > 0 ? '#d9d5ca' : '#f0eee7', true, lot);
  box([x, h + 0.15, z], [w + 0.4, 0.3, d + 0.4], '#f7f5ee', true, lot);
  for (let floor = 0; floor < Math.floor(h / 1.5); floor++) {
    const y = 1 + floor * 1.5;
    for (const sign of [-1, 1]) {
      const glass = x * z > 0 ? '#72919e' : '#405d70';
      box([x, y, z + sign * (d / 2 + 0.04)], [w * 0.88, 0.95, 0.08], glass, false, lot);
      box([x + sign * (w / 2 + 0.04), y, z], [0.08, 0.95, d * 0.88], glass, false, lot);
    }
  }
}

BUILDINGS.forEach(addBuilding);
for (let n = -28; n <= 28; n += 4) {
  if (Math.abs(n) <= 6) continue;
  box([n, 0.06, 0], [2, 0.025, 0.12], '#f5f4e9', false, null, true);
  box([0, 0.06, n], [0.12, 0.025, 2], '#f5f4e9', false, null, true);
}
for (const n of [-5.3, 5.3]) {
  for (let i = 0; i < 8; i++) {
    box([i - 3.5, 0.07, n], [0.55, 0.025, 1.2], '#f5f4e9', false, null, true);
    box([n, 0.07, i - 3.5], [1.2, 0.025, 0.55], '#f5f4e9', false, null, true);
  }
}

const unitBox = new BoxGeometry();
const staticMaterials = new Map([...batches].map(([key, { color }]) =>
  [key, new MeshStandardMaterial({ color, roughness: 0.65 })]));

function StaticBatch({ batch, material, buildings, improvedSurfaces }) {
  const ref = useRef();
  const { transforms, castsShadow } = batch;
  useLayoutEffect(() => {
    const mesh = ref.current;
    return () => mesh.dispose();
  }, []);
  useLayoutEffect(() => {
    const mesh = ref.current;
    let count = 0;
    for (const { matrix, lot, baselineSurface } of transforms) {
      if (!buildings.has(lot) && !(improvedSurfaces && baselineSurface)) mesh.setMatrixAt(count++, matrix);
    }
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [buildings, improvedSurfaces, transforms]);

  return <instancedMesh ref={ref} args={[unitBox, material, transforms.length]} castShadow={castsShadow} receiveShadow dispose={null} />;
}

export default function StaticCity({ buildings, improvedSurfaces, quality }) {
  return (
    <>
      {[...batches].map(([key, batch]) => (
        <StaticBatch key={key} batch={batch} material={staticMaterials.get(key)} buildings={buildings} improvedSurfaces={improvedSurfaces} />
      ))}
      <StreetSurfaces enabled={improvedSurfaces} quality={quality} />
      {[...buildings.values()].map(({ instance, lot }) => (
        <primitive key={`${lot.x},${lot.z}`} object={instance} dispose={null} />
      ))}
    </>
  );
}
