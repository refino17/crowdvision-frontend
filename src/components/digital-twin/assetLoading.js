import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const models = new Map();
let pedestrianLoads = Promise.resolve();

async function fetchModel(asset, renderer) {
  const loader = new GLTFLoader();
  if (!asset.compressed) return loader.loadAsync(asset.url);
  const [{ KTX2Loader }, { MeshoptDecoder }] = await Promise.all([
    import('three/addons/loaders/KTX2Loader.js'),
    import('three/addons/libs/meshopt_decoder.module.js'),
  ]);
  const textures = new KTX2Loader().setWorkerLimit(1).detectSupport(renderer);
  try {
    return await loader.setKTX2Loader(textures).setMeshoptDecoder(MeshoptDecoder).loadAsync(asset.url);
  } finally {
    textures.dispose();
  }
}

export function loadModel(asset, renderer) {
  const { url } = asset;
  if (!models.has(url)) {
    // An expected asset failure should leave the procedural model mounted.
    // Evict failed requests so a later mount can retry.
    const request = asset.character
      ? pedestrianLoads.then(() => fetchModel(asset, renderer))
      : fetchModel(asset, renderer);
    const cached = request.catch(() => {
      models.delete(url);
      return null;
    });
    if (asset.character) pedestrianLoads = cached;
    models.set(url, cached);
  }
  return models.get(url);
}

