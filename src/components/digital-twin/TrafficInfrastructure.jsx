import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { MeshStandardMaterial } from 'three';
import { intersectionSignals } from './intersectionSignals';
import { makeStopLineGeometry, trafficGeometry } from './trafficGeometry';

const colors = { red: '#fb3b31', amber: '#ffb528', green: '#37df79' };
const materials = {
  metal: new MeshStandardMaterial({ color: '#424b50', metalness: 0.58, roughness: 0.54 }),
  case: new MeshStandardMaterial({ color: '#242b30', metalness: 0.18, roughness: 0.67 }),
  led: new MeshStandardMaterial({ color: '#e4e8e1', emissive: '#edf4ff', emissiveIntensity: 0.08, roughness: 0.58 }),
  paint: new MeshStandardMaterial({
    color: '#d7d2bf', roughness: 0.89, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  }),
};

for (const [color, active] of Object.entries(colors)) {
  materials[color] = new MeshStandardMaterial({
    color: active, emissive: active, emissiveIntensity: 0.83, roughness: 0.45,
  });
}
for (const [color, dark] of Object.entries({ red: '#542c2a', amber: '#574329', green: '#264436' })) {
  materials[`dark-${color}`] = new MeshStandardMaterial({ color: dark, roughness: 0.57 });
}

function getBatchMaterial(key) {
  const [kind, , indication] = key.split(':');
  if (kind === 'vehicle') return materials[indication];
  if (kind === 'pedestrian') return materials[indication === 'walk' ? 'green' : 'red'];
  return materials[key];
}

function batchVisible(key, phase) {
  const [kind, axis, indication] = key.split(':');
  if (kind === 'vehicle') return phase.vehicles[axis] === indication;
  if (kind === 'pedestrian') return phase.pedestrians[axis] === indication;
  return true;
}

export default function TrafficInfrastructure({ quality, simulation, improvedSurfaces }) {
  const phase = intersectionSignals.stateAt(simulation.time);
  const displayed = useRef(phase);
  const group = useRef(null);
  const geometry = useMemo(() => trafficGeometry(quality), [quality]);
  const stopLines = useMemo(() => makeStopLineGeometry(improvedSurfaces), [improvedSurfaces]);

  useLayoutEffect(() => () => {
    for (const entry of geometry) entry.geometry.dispose();
  }, [geometry]);
  useLayoutEffect(() => () => stopLines.dispose(), [stopLines]);
  useLayoutEffect(() => () => {
    for (const material of Object.values(materials)) material.dispose();
  }, []);

  useFrame(() => {
    const next = intersectionSignals.stateAt(simulation.time);
    if (next === displayed.current) return;
    displayed.current = next;
    for (const mesh of group.current.children) mesh.visible = batchVisible(mesh.name, next);
  });

  return (
    <group ref={group} name="Traffic infrastructure">
      {geometry.map(({ key, geometry: meshGeometry }) => (
        <mesh key={key} name={key} geometry={meshGeometry} material={getBatchMaterial(key)}
          visible={batchVisible(key, phase)} receiveShadow={!key.includes(':')} dispose={null} />
      ))}
      <mesh name="Stop lines" geometry={stopLines} material={materials.paint} receiveShadow dispose={null} />
    </group>
  );
}
