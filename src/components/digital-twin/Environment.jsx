import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useThree } from '@react-three/fiber';
import { Color, Matrix4, MeshStandardMaterial, TextureLoader } from 'three';
import { loadModel } from './assetLoading';
import { ENVIRONMENT_ASSETS, environmentQuality, LAWN_RISE, PLAZAS } from './environmentLayout';
import { environmentParts, grassGeometry, instanceTransform, lawnEdge, prepareEnvironmentModel } from './environmentGeometry';
import { STREET } from './streetGeometry';
import { createStreetLibrary, textureSet } from './streetMaterials';

const grassFlat = new MeshStandardMaterial({ color: '#61774a', roughness: 0.96 });
const grassConfig = {
  filesByKind: { grass: textureSet('grass', 'sparse_grass') },
  settings: { grass: { tint: new Color(0.64, 1.36, 1.18), roughness: 1, normalStrength: 0.50 } },
  flat: { grass: grassFlat },
};
const noRaycast = () => {};

function useGrass(tier, anisotropy) {
  const renderer = useThree(state => state.gl);
  const library = useRef(null);
  const [ready, setReady] = useState(null);

  useEffect(() => {
    const loader = new TextureLoader();
    const assets = createStreetLibrary(url => loader.loadAsync(url), renderer.capabilities.getMaxAnisotropy(), grassConfig);
    library.current = assets;
    return () => {
      library.current = null;
      assets.dispose();
    };
  }, [renderer]);

  useEffect(() => {
    if (tier === 'flat') return;
    const assets = library.current;
    assets.setAnisotropy(anisotropy);
    let active = true;
    for (const stage of tier === 'pbr' ? ['diffuse', 'pbr'] : ['diffuse']) {
      assets.load(stage).then(({ grass }) => {
        if (!active) return;
        setReady(previous => ({ ...(previous?.assets === assets ? previous : {}), assets, [stage]: grass }));
      });
    }
    return () => { active = false; };
  }, [tier, anisotropy, renderer]);

  // A failed data map can still leave the diffuse material available.
  if (tier === 'flat' || !ready) return grassFlat;
  return (ready[tier] !== grassFlat && ready[tier]) || ready.diffuse || grassFlat;
}

function useEnvironmentModels(enabled) {
  const [models, setModels] = useState({});
  const completed = useRef({});
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    async function load() {
      for (const [kind, asset] of Object.entries(ENVIRONMENT_ASSETS)) {
        if (!active) return;
        if (completed.current[kind]) continue;
        const gltf = await loadModel(asset);
        if (!active) return;
        try {
          const prepared = prepareEnvironmentModel(gltf, asset);
          if (!prepared) continue;
          completed.current[kind] = prepared;
          setModels(previous => ({ ...previous, [kind]: prepared }));
        } catch {
          // Keep this asset's procedural representation mounted.
        }
      }
    }
    void load();
    return () => { active = false; };
  }, [enabled]);
  return models;
}

function Batch({ name, part, matrices, castShadow = false, receiveShadow }) {
  const ref = useRef();
  const { geometry, material } = part;
  useLayoutEffect(() => {
    const mesh = ref.current;
    return () => mesh.dispose();
  }, [geometry, material, matrices.length]);
  useLayoutEffect(() => {
    const mesh = ref.current;
    matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [geometry, material, matrices]);

  return <instancedMesh ref={ref} name={name} args={[geometry, material, matrices.length]}
    castShadow={castShadow} receiveShadow={receiveShadow} raycast={noRaycast} dispose={null} />;
}

function lawnParts({ x, z, width, depth }) {
  const strip = 0.13;
  const height = 0.07;
  const border = (dx, dz, w, d) => new Matrix4().makeScale(w, height, d)
    .setPosition(x + dx, STREET.sidewalkY + height / 2 - 0.003, z + dz);
  return { edge: [-1, 1].flatMap(side => [
    border(side * (width - strip) / 2, 0, strip, depth),
    border(0, side * (depth - strip) / 2, width - 2 * strip, strip),
  ]), surface: [x, STREET.sidewalkY + LAWN_RISE, z] };
}

const lots = PLAZAS.map(({ lot, lawn, objects }) => {
  const byKind = new Map();
  for (const object of objects) {
    if (!byKind.has(object.kind)) byKind.set(object.kind, []);
    byKind.get(object.kind).push(object);
  }
  return { name: `Plaza ${lot.x},${lot.z}`, lawn, ...lawnParts(lawn), byKind };
});

// Poly Haven specifies a 2 m source tile.
const grassTile = 2;
const uv = grassGeometry.getAttribute('uv');
const { width, depth } = lots[0].lawn;
for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * width / grassTile, uv.getY(i) * depth / grassTile);

function Plaza({ lot, material, models, level, castShadows, receiveShadows }) {
  const batches = useMemo(() => [...lot.byKind].flatMap(([kind, placements]) =>
    environmentParts(models, kind, level).map((part, index) => ({
      kind, part, key: `${kind}-${index}`,
      matrices: placements.map(placement => instanceTransform(placement, part.transform)),
    }))), [lot, models, level]);
  return (
    <group name={lot.name}>
      <mesh geometry={grassGeometry} material={material} position={lot.surface}
        scale={[lot.lawn.width, 1, lot.lawn.depth]} receiveShadow={receiveShadows} raycast={noRaycast} dispose={null} />
      <Batch name="Lawn edging" part={lawnEdge} matrices={lot.edge} receiveShadow={receiveShadows} />
      {batches.map(({ key, kind, part, matrices }) => <Batch key={key}
        name={kind} part={part} matrices={matrices} receiveShadow={receiveShadows}
        castShadow={castShadows && (kind === 'oak' || kind === 'poplar')} />)}
    </group>
  );
}

export default function Environment({ quality }) {
  const detail = environmentQuality(quality);
  const material = useGrass(detail.grass, detail.anisotropy);
  const models = useEnvironmentModels(Boolean(detail.models));
  return (
    <group name="Urban landscaping">
      {lots.map(lot => <Plaza key={lot.name} lot={lot} material={material} models={models}
        level={detail.models} castShadows={detail.castShadows} receiveShadows={detail.receiveShadows} />)}
    </group>
  );
}
