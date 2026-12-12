import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, SRGBColorSpace, Texture } from 'three';
import { getBuildingCount, buildingPlacements } from '../src/components/digital-twin/buildingAsset.js';
import { STREET, TILE_WIDTH, makeStreetGeometry, streetPedestrianGround } from '../src/components/digital-twin/streetGeometry.js';
import { STREET_TEXTURES, createStreetLibrary, streetQuality, wantsImprovedStreet } from '../src/components/digital-twin/streetMaterials.js';

const signatures = {
  clean_asphalt_diff_1k: 'ddf9224e9cfa3eb2998d9097e4cd34bd3630c85e0e6798e5a0a000415a684083',
  clean_asphalt_nor_gl_1k: '99cdf6b6f0b8a319d206e1d561bf2a5d9933d8d33e1d685f8e25388101d21310',
  clean_asphalt_rough_1k: '2280be133c104eb04370b625ebcc7f6709d2173b43ae2cd15a0074c26f492bf9',
  concrete_pavement_02_diff_1k: 'e129ee6b59b6ed7f65b4c4c5ba9eb583d13d040ec26bef5d5d4e0080fe342e7a',
  concrete_pavement_02_nor_gl_1k: '26c09320b3373da7f55edb8165562f16d36c07161c9c715787a09daf5910450c',
  concrete_pavement_02_rough_1k: '966ee3d1a6d343e5e72d5536fde7c04ecd32e6e95efc879a102effc527f5b679',
};

test('street URLs point to all six audited JPEGs', async () => {
  const urls = Object.values(STREET_TEXTURES).flatMap(Object.values);
  assert.equal(new Set(urls).size, 6);
  for (const url of urls) {
    const file = url.split('/').at(-1).replace('.jpg', '');
    const jpeg = await readFile(new URL(`../public${url}`, import.meta.url));
    assert.equal(jpeg.readUInt16BE(0), 0xffd8);
    assert.equal(createHash('sha256').update(jpeg).digest('hex'), signatures[file]);
  }
});

test('road arms and center share one plane and use continuous world-space UVs', () => {
  const street = makeStreetGeometry();
  const near = (a, b) => assert.ok(Math.abs(a - b) < 0.00001, `${a} != ${b}`);
  for (const kind of ['asphalt', 'pavement']) {
    const { position, normal, uv } = street[kind].attributes;
    for (let i = 0; i < position.count; i++) {
      near(uv.getX(i), position.getX(i) / TILE_WIDTH[kind]);
      near(uv.getY(i), -position.getZ(i) / TILE_WIDTH[kind]);
      assert.ok(normal.getY(i) > 0);
      if (kind === 'asphalt') near(position.getY(i), STREET.roadY);
    }
  }
  const road = street.asphalt.attributes.position;
  assert.equal(road.count, 20);
  let area = 0;
  for (let i = 0; i < road.count; i += 4) {
    area += (road.getX(i + 2) - road.getX(i)) * (road.getZ(i + 2) - road.getZ(i));
  }
  const width = STREET.edge * 2;
  assert.equal(area, STREET.extent * 4 * width - width ** 2);
  assert.ok(street.paint.attributes.position.array.filter((_, index) => index % 3 === 1)
    .every(y => y > STREET.roadY && y - STREET.roadY < 0.003));
  assert.ok(street.paint.attributes.color);
});

test('curb ramps meet the existing crossing routes without shifting actor coordinates', () => {
  const street = makeStreetGeometry();
  const curb = street.curb.attributes.position;
  const pavement = street.pavement.attributes.position;
  for (const z of [-6.5, 6.5]) {
    assert.equal(streetPedestrianGround(4.5, z), STREET.roadY);
    assert.equal(streetPedestrianGround(-5, z), STREET.sidewalkY);
    assert.ok(Math.abs(streetPedestrianGround(4.75, z) - 0.085) < 1e-6);
    assert.ok(Math.abs(streetPedestrianGround(-4.75, z) - 0.085) < 1e-6);
    let found = false;
    for (let i = 0; i < curb.count; i++) {
      if (Math.abs(curb.getX(i) - 4.5) < 1e-6 && Math.abs(curb.getY(i) - STREET.roadY) < 1e-6 &&
          Math.sign(curb.getZ(i)) === Math.sign(z)) found = true;
    }
    assert.ok(found);
  }
  assert.equal(streetPedestrianGround(4.75, 12), STREET.sidewalkY);
  assert.ok(pavement.count > 16);
});

test('comparison modes and quality preserve separate street and building controls', () => {
  assert.equal(wantsImprovedStreet('0'), false);
  assert.equal(wantsImprovedStreet('1'), true);
  assert.equal(wantsImprovedStreet(null), true);
  assert.equal(streetQuality(false, 'ultra').tier, 'flat');
  assert.equal(streetQuality(true, 'low').tier, 'flat');
  assert.equal(streetQuality(true, 'standard').tier, 'diffuse');
  assert.deepEqual(streetQuality(true, 'high'), { tier: 'pbr', anisotropy: 4 });
  assert.deepEqual(streetQuality(true, 'ultra'), { tier: 'pbr', anisotropy: 8 });
  assert.deepEqual(['0', '1', '4', null].map(value => getBuildingCount(value, 'standard')), [0, 1, 4, 4]);
  assert.deepEqual(buildingPlacements.map(({ asset }) => asset.height), [17.5, 13, 13, 17.5]);
});

test('tier transitions share textures, cache materials, cap filtering, and dispose owned resources', async () => {
  const calls = [];
  let disposedTextures = 0;
  let disposedMaterials = 0;
  const resources = createStreetLibrary(async url => {
    calls.push(url);
    const texture = new Texture();
    texture.addEventListener('dispose', () => { disposedTextures++; });
    return texture;
  }, 4);
  await resources.load('flat');
  assert.equal(calls.length, 0);
  resources.setAnisotropy(2);
  const diffuse = await resources.load('diffuse');
  assert.equal(calls.length, 2);
  assert.equal(diffuse.asphalt.normalMap, null);
  assert.equal(diffuse.asphalt.map.colorSpace, SRGBColorSpace);
  resources.setAnisotropy(8);
  const [pbr, same] = await Promise.all([resources.load('pbr'), resources.load('pbr')]);
  assert.equal(calls.length, 6);
  assert.equal(pbr, same);
  for (const kind of ['asphalt', 'pavement']) {
    assert.equal(pbr[kind].map, diffuse[kind].map);
    assert.equal(pbr[kind].normalMap.colorSpace, NoColorSpace);
    assert.equal(pbr[kind].roughnessMap.colorSpace, NoColorSpace);
    assert.ok(pbr[kind].normalScale.x > 0 && pbr[kind].normalScale.x === pbr[kind].normalScale.y);
    for (const texture of [pbr[kind].map, pbr[kind].normalMap, pbr[kind].roughnessMap]) {
      assert.equal(texture.wrapS, RepeatWrapping);
      assert.equal(texture.wrapT, RepeatWrapping);
      assert.equal(texture.minFilter, LinearMipmapLinearFilter);
      assert.equal(texture.magFilter, LinearFilter);
      assert.equal(texture.generateMipmaps, true);
      assert.equal(texture.anisotropy, 4);
    }
    for (const material of [diffuse[kind], pbr[kind]]) {
      material.addEventListener('dispose', () => { disposedMaterials++; });
    }
  }
  resources.dispose();
  resources.dispose();
  assert.equal(disposedTextures, 6);
  assert.equal(disposedMaterials, 4);
});

test('failed street map uses procedural fallback and a late image is disposed after unmount', async () => {
  const resources = createStreetLibrary(async url => {
    if (url === STREET_TEXTURES.asphalt.normalMap) throw new Error('unavailable');
    return new Texture();
  }, 8);
  const result = await resources.load('pbr');
  assert.equal(result.asphalt, resources.flat.asphalt);
  assert.ok(result.pavement.normalMap);
  resources.dispose();

  const pending = [];
  const late = createStreetLibrary(() => new Promise(resolve => pending.push(resolve)), 8);
  const resultPromise = late.load('diffuse');
  late.dispose();
  let disposed = 0;
  for (const resolve of pending) {
    const texture = new Texture();
    texture.addEventListener('dispose', () => { disposed++; });
    resolve(texture);
  }
  assert.deepEqual(await resultPromise, late.flat);
  assert.equal(disposed, 2);
});
