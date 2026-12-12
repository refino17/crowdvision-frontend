import { Color, DataTexture, DataUtils, EquirectangularReflectionMapping, HalfFloatType,
  LinearFilter, LinearSRGBColorSpace, PMREMGenerator, Vector3 } from 'three';
import { DAYLIGHT } from './lighting.js';

export const REFLECTION_WIDTH = 256;
export const REFLECTION_HEIGHT = 128;

export function districtPanorama() {
  const sun = new Vector3(...DAYLIGHT.sunPosition).normalize();
  const zenith = new Color(DAYLIGHT.zenith);
  const horizon = new Color(DAYLIGHT.horizon);
  const ground = new Color('#877f71');
  const buildings = [new Color('#797f7b'), new Color('#a59b8c'), new Color('#8c9ea9')];
  const light = new Color(DAYLIGHT.sunColor);
  const sample = new Color();
  const pixels = new Uint16Array(REFLECTION_WIDTH * REFLECTION_HEIGHT * 4);
  for (let row = 0; row < REFLECTION_HEIGHT; row++) {
    const altitude = ((row + 0.5) / REFLECTION_HEIGHT - 0.5) * Math.PI;
    const height = Math.sin(altitude), horizontal = Math.cos(altitude);
    for (let col = 0; col < REFLECTION_WIDTH; col++) {
      const u = (col + 0.5) / REFLECTION_WIDTH;
      const azimuth = (u - 0.5) * 2 * Math.PI;
      const tower = Math.floor(u * 24);
      const roof = 0.06 + 0.13 * ((tower * 7 % 17) / 16);
      const belowRoof = height < roof && u * 24 % 1 < 0.78;
      if (height < -0.04) sample.copy(ground).lerp(horizon, Math.exp(5 * height) * 0.25);
      else if (belowRoof) sample.copy(buildings[tower % buildings.length]).lerp(horizon, 0.16);
      else sample.copy(horizon).lerp(zenith, Math.max(0, height));
      const facing = horizontal * (Math.cos(azimuth) * sun.x + Math.sin(azimuth) * sun.z) + height * sun.y;
      const glow = 2.35 * Math.max(0, facing) ** 100;
      const start = (row * REFLECTION_WIDTH + col) * 4;
      pixels[start] = DataUtils.toHalfFloat(sample.r + light.r * glow);
      pixels[start + 1] = DataUtils.toHalfFloat(sample.g + light.g * glow);
      pixels[start + 2] = DataUtils.toHalfFloat(sample.b + light.b * glow);
      pixels[start + 3] = DataUtils.toHalfFloat(1);

    }
  }
  return pixels;
}

export function makeDistrictReflection(renderer) {
  const start = performance.now();
  const image = new DataTexture(districtPanorama(), REFLECTION_WIDTH, REFLECTION_HEIGHT, undefined, HalfFloatType);
  image.mapping = EquirectangularReflectionMapping;
  image.colorSpace = LinearSRGBColorSpace;
  image.minFilter = image.magFilter = LinearFilter;
  image.needsUpdate = true;
  let generator;
  try {
    generator = new PMREMGenerator(renderer);
    const target = generator.fromEquirectangular(image);
    target.texture.name = 'District daylight PMREM';
    return { target, generationMs: performance.now() - start };
  } finally {
    generator?.dispose();
    image.dispose();
  }
}

// Per-Canvas ownership. Comparison toggles detach the texture but keep the one generated target cached.
export function reflectionCache(create) {
  let reflection, attempted = false;
  return {
    get() {
      if (!attempted) {
        attempted = true;
        reflection = create();
      }
      return reflection;
    },
    dispose() {
      reflection?.target.dispose();
      reflection = undefined;
      attempted = false;
    },
  };
}

export function applyDistrictReflection(scene, reflection, intensity) {
  const previous = { texture: scene.environment, intensity: scene.environmentIntensity };
  scene.environment = reflection.target.texture;
  scene.environmentIntensity = intensity;
  scene.userData.districtReflection = {
    resolution: [REFLECTION_WIDTH, REFLECTION_HEIGHT],
    atlas: [reflection.target.width, reflection.target.height],
    generationMs: reflection.generationMs,
    intensity,
  };
  return () => {
    scene.environment = previous.texture;
    scene.environmentIntensity = previous.intensity;
    delete scene.userData.districtReflection;
  };
}
