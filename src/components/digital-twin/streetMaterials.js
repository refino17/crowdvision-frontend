import {
  LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial, NoColorSpace,
  RepeatWrapping, SRGBColorSpace, Vector2,
} from 'three';

export function textureSet(directory, name) {
  return {
    map: `/textures/${directory}/${name}_diff_1k.jpg`,
    normalMap: `/textures/${directory}/${name}_nor_gl_1k.jpg`,
    roughnessMap: `/textures/${directory}/${name}_rough_1k.jpg`,
  };
}

export const STREET_TEXTURES = {
  asphalt: textureSet('asphalt', 'clean_asphalt'),
  pavement: textureSet('pavement', 'concrete_pavement_02'),
};

export function wantsImprovedStreet(comparison) {
  return comparison !== '0';
}

export function streetQuality(enabled, quality) {
  if (!enabled || quality === 'low') return { tier: 'flat', anisotropy: 1 };
  if (quality === 'ultra') return { tier: 'pbr', anisotropy: 8 };
  if (quality === 'high') return { tier: 'pbr', anisotropy: 4 };
  return { tier: 'diffuse', anisotropy: 2 };
}

const options = {
  asphalt: { flat: '#626a6e', tint: '#ffffff', roughness: 0.96, normalStrength: 0.30 },
  pavement: { flat: '#d9d9ce', tint: '#ffffff', roughness: 0.93, normalStrength: 0.48 },
};

export const flatStreetMaterials = Object.fromEntries(Object.entries(options).map(([kind, config]) =>
  [kind, new MeshStandardMaterial({ color: config.flat, roughness: config.roughness })]));

export function createStreetLibrary(loadTexture, maxAnisotropy, {
  filesByKind = STREET_TEXTURES, settings = options, flat = flatStreetMaterials,
} = {}) {
  let disposed = false;
  let anisotropy = 1;
  const textures = new Set();
  const materials = new Set();
  const requests = new Map();
  const tiers = new Map();

  function requestTexture(url, slot) {
    if (!requests.has(url)) {
      const request = loadTexture(url).then(texture => {
        if (disposed) {
          texture.dispose();
          return null;
        }
        texture.colorSpace = slot === 'map' ? SRGBColorSpace : NoColorSpace;
        texture.wrapS = texture.wrapT = RepeatWrapping;
        texture.minFilter = LinearMipmapLinearFilter;
        texture.magFilter = LinearFilter;
        texture.generateMipmaps = true;
        texture.anisotropy = anisotropy;
        texture.needsUpdate = true;
        textures.add(texture);
        return texture;
      }).catch(() => null);
      requests.set(url, request);
    }
    return requests.get(url);
  }

  function material(params) {
    const value = new MeshStandardMaterial(params);
    materials.add(value);
    return value;
  }

  async function loadTier(tier) {
    const entries = await Promise.all(Object.entries(filesByKind).map(async ([kind, files]) => {
      const slots = tier === 'diffuse' ? ['map'] : Object.keys(files);
      const maps = await Promise.all(slots.map(slot => requestTexture(files[slot], slot)));
      if (disposed || maps.includes(null)) return [kind, flat[kind]];
      const config = settings[kind];
      return [kind, material({
        color: config.tint,
        metalness: 0,
        roughness: config.roughness,
        normalScale: new Vector2(config.normalStrength, config.normalStrength),
        ...Object.fromEntries(slots.map((slot, index) => [slot, maps[index]])),
      })];
    }));
    return Object.fromEntries(entries);
  }

  return {
    flat,
    load(tier) {
      if (disposed || tier === 'flat') return Promise.resolve(flat);
      if (!tiers.has(tier)) tiers.set(tier, loadTier(tier));
      return tiers.get(tier);
    },
    setAnisotropy(requested) {
      const next = Math.max(1, Math.min(requested, maxAnisotropy));
      if (anisotropy === next) return;
      anisotropy = next;
      for (const texture of textures) {
        texture.anisotropy = next;
        texture.needsUpdate = true;
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const value of materials) value.dispose();
      for (const texture of textures) texture.dispose();
      materials.clear();
      textures.clear();
      requests.clear();
      tiers.clear();
    },
  };
}
