import { useEffect, useRef, useState } from 'react';
import { useThree } from '@react-three/fiber';
import { MeshStandardMaterial, TextureLoader } from 'three';
import { makeStreetGeometry } from './streetGeometry';
import { createStreetLibrary, flatStreetMaterials, streetQuality } from './streetMaterials';

const geometry = makeStreetGeometry();
const curb = new MeshStandardMaterial({ color: '#a8a79a', roughness: 0.97 });
const paint = new MeshStandardMaterial({
  color: '#e4e0cf', roughness: 0.86, vertexColors: true,
  polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
});
export default function StreetSurfaces({ enabled, quality }) {
  const renderer = useThree(state => state.gl);
  const library = useRef(null);
  const [ready, setReady] = useState(null);
  const { tier, anisotropy } = streetQuality(enabled, quality);

  useEffect(() => {
    const loader = new TextureLoader();
    const assets = createStreetLibrary(url => loader.loadAsync(url), renderer.capabilities.getMaxAnisotropy());
    library.current = assets;
    return () => {
      library.current = null;
      assets.dispose();
    };
  }, [renderer]);

  useEffect(() => {
    if (tier === 'flat' || !library.current) return;
    const assets = library.current;
    let active = true;
    assets.setAnisotropy(anisotropy);
    const stages = tier === 'pbr' ? ['diffuse', 'pbr'] : ['diffuse'];
    for (const stage of stages) {
      assets.load(stage).then(value => {
        if (!active) return;
        setReady(previous => {
          const current = previous?.renderer === renderer ? previous : { renderer };
          return current[stage] === value ? current : { ...current, [stage]: value };
        });
      });
    }
    return () => { active = false; };
  }, [anisotropy, renderer, tier]);

  if (!enabled) return null;
  const available = ready?.renderer === renderer ? ready : null;
  const current = tier === 'flat' ? flatStreetMaterials : available?.[tier] ?? available?.diffuse ?? flatStreetMaterials;
  return (
    <group name="Street infrastructure">
      <mesh geometry={geometry.asphalt} material={current.asphalt} receiveShadow dispose={null} />
      <mesh geometry={geometry.pavement} material={current.pavement} receiveShadow dispose={null} />
      <mesh geometry={geometry.curb} material={curb} receiveShadow dispose={null} />
      <mesh geometry={geometry.paint} material={paint} receiveShadow dispose={null} />
    </group>
  );
}
