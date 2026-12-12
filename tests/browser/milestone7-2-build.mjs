import { resolve } from 'node:path';
import { build } from 'vite';
import assert from 'node:assert/strict';

const selected = process.argv.slice(3);
const twin = resolve('src/components/digital-twin');
const source = resolve(twin, 'assetLoading.js');

function isolateQuality(code, id) {
  if (id === resolve(twin, 'Environment.jsx')) {
    return code.replace('Environment({ quality })', 'Environment({ quality, materialQuality = quality })')
      .replace('const material = useGrass(detail.grass, detail.anisotropy);',
        'const surface = environmentQuality(materialQuality); const material = useGrass(surface.grass, surface.anisotropy);');
  }
  if (id !== resolve(twin, 'CityScene.jsx')) return;
  const marker = '  const objects = useRef(new Map());';
  assert(code.includes(marker));
  return code.replace(marker, `
  const phase = new URLSearchParams(location.search).get('phase');
  const [step, setStep] = useState(0);
  useLayoutEffect(() => {
    if (phase !== 'staged' || quality !== 'high') {
      setStep(0);
      return;
    }
    let value = 0;
    const timer = setInterval(() => {
      value++;
      setStep(value);
      if (value === 5) clearInterval(timer);
    }, 250);
    return () => clearInterval(timer);
  }, [phase, quality]);
  const part = (name, index) => quality === 'high' && phase && phase !== 'full' &&
    (phase === 'staged' ? step < index : phase !== name) ? 'standard' : quality;
  const architecture = part('architecture', 2);
  const surfaces = part('surfaces', 3);
  const shadow = part('shadow', 4) === 'standard' && quality === 'high' ? 1024 : shadowSize;
  const propsQuality = part('furniture', 5);
  window.__cv72Phases = { actors: part('actors', 1), architecture, surfaces, shadow, furniture: propsQuality };
` + marker)
    .replace('DISTRICT_DETAIL[quality].facade','DISTRICT_DETAIL[architecture].facade')
    .replace('pedestrianCount, lod, adaptivePedestrianLod)',"part('actors', 1) === 'standard' && quality === 'high' ? 6 : pedestrianCount, lod, adaptivePedestrianLod)")
    .replace('[simulation, pedestrianCount, lod, adaptivePedestrianLod, sedanCount]', '[simulation, pedestrianCount, lod, adaptivePedestrianLod, sedanCount, phase, step, quality]')
    .replace("enhanced={quality === 'high' || quality === 'ultra'}","enhanced={architecture === 'high' || architecture === 'ultra'}")
    .replace('DISTRICT_DETAIL[quality].reflections','DISTRICT_DETAIL[architecture].reflections')
    .replace('<ExpandedDistrict quality={quality}', '<ExpandedDistrict quality={architecture}')
    .replace('<CityLight key={shadowSize} shadowSize={shadowSize} cinematic={cinematic} quality={quality}',
      "<CityLight key={shadow} shadowSize={shadow} cinematic={cinematic} quality={part('shadow', 4)}")
    .replace('improvedSurfaces={improvedSurfaces} quality={quality}', 'improvedSurfaces={improvedSurfaces} quality={surfaces}')
    .replace('<Environment quality={quality}', '<Environment quality={propsQuality} materialQuality={surfaces}')
    .replace('asset.compressed || shadowSize > 1024','asset.compressed || shadow > 1024');
}
await build({
  plugins: [{
    name: 'milestone-7-2-isolated-asset-comparison',
    enforce: 'pre',
    transform(code, id) {
      if (id !== source) return isolateQuality(code, id);
      const signature = 'async function fetchModel(asset, renderer) {';
      assert(code.includes(signature));
      return code.replace(signature, `
const candidates = new Set(${JSON.stringify(selected)});
const optimized = new URLSearchParams(location.search).get('assets') === 'optimized';
window.__cv72Loaded = [];

window.__cv72Probe = async (url, kind, renderer) => {
  const loader = new GLTFLoader();
  let owner;
  let decoderMs = 0;
  let decodeMs = 0;
  let decodeCalls = 0;
  const decoderStart = performance.now();
  if (kind === 'meshopt') {
    const { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js');
    await MeshoptDecoder.ready;
    loader.setMeshoptDecoder({
      supported: MeshoptDecoder.supported,
      ready: MeshoptDecoder.ready,
      decodeGltfBufferAsync: async (...args) => {
        const start = performance.now();
        try { return await MeshoptDecoder.decodeGltfBufferAsync(...args); }
        finally { decodeMs += performance.now() - start; decodeCalls++; }
      },
    });
  } else if (kind === 'draco') {
    const { DRACOLoader } = await import('three/addons/loaders/DRACOLoader.js');
    owner = new DRACOLoader().setDecoderPath('/experiment/draco/').setWorkerLimit(1);
    loader.setDRACOLoader(owner);
  } else if (kind === 'texture') {
    const { KTX2Loader } = await import('three/addons/loaders/KTX2Loader.js');
    owner = new KTX2Loader().setWorkerLimit(1).detectSupport(renderer);
  }
  decoderMs = performance.now() - decoderStart;
  try {
    const start = performance.now();
    const response = await fetch(url);
    if (!response.ok) throw new Error('Probe resource request failed: ' + response.status);
    const data = await response.arrayBuffer();
    const fetchMs = performance.now() - start;
    const parseStart = performance.now();
    if (kind === 'texture') {
      const texture = await new Promise((resolve, reject) => owner.parse(data, resolve, reject));
      const parseMs = performance.now() - parseStart;
      const uploadStart = performance.now();
      renderer.initTexture(texture);
      const submitMs = performance.now() - uploadStart;
      const result = { decoderMs, fetchMs, parseMs, submitMs, bytes: data.byteLength,
        width: texture.image.width, height: texture.image.height, colorSpace: texture.colorSpace,
        compressed: texture.isCompressedTexture, format: texture.format,
        mips: texture.mipmaps.length,
        mipBytes: texture.mipmaps.reduce((sum, mip) => sum + mip.data.byteLength, 0) };
      texture.dispose();
      return result;
    }
    const model = await loader.parseAsync(data, '/');
    const parseMs = performance.now() - parseStart;
    model.scene.updateMatrixWorld(true);
    const meshes = [];
    const disposed = new Set();
    model.scene.traverse(node => {
      if (!node.isMesh) return;
      const geometry = node.geometry;
      geometry.computeBoundingBox();
      meshes.push({ name: node.name, matrix: node.matrixWorld.toArray(), index: geometry.index?.count,
        vertices: geometry.attributes.position.count, min: geometry.boundingBox.min.toArray(),
        max: geometry.boundingBox.max.toArray(), material: node.material.name });
      disposed.add(geometry);
      disposed.add(node.material);
      for (const value of Object.values(node.material)) if (value?.isTexture) disposed.add(value);
    });
    for (const resource of disposed) {
      resource.source?.data?.close?.();
      resource.dispose();
    }
    return { decoderMs, fetchMs, parseMs, decodeMs, decodeCalls, bytes: data.byteLength, meshes };
  } finally {
    owner?.dispose();
  }
};

async function fetchModel(asset, renderer) {
  if (optimized && candidates.has(asset.url)) {
    const { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js');
    const result = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(asset.url + '-optimized.glb');
    window.__cv72Loaded.push(asset.url);
    return result;
  }
`);
    },
  }],
  build: { outDir: process.argv[2], emptyOutDir: true },
});
