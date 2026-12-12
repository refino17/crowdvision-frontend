import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { BufferAttribute, BufferGeometry, Mesh } from 'three';
import { getModelAsset, normalizeModel } from '../src/components/digital-twin/modelAssets.js';
import { createSimulation } from '../src/components/digital-twin/simulation.js';

test('the local sedan is a self-contained GLB with valid mesh indices and scene-scale bounds', () => {
  const asset = getModelAsset('C-04', 1);
  const file = readFileSync(new URL(`../public${asset.url}`, import.meta.url));
  assert.equal(file.toString('ascii', 0, 4), 'glTF');
  assert.equal(file.readUInt32LE(4), 2);
  assert.equal(file.readUInt32LE(8), file.length);
  const jsonEnd = 20 + file.readUInt32LE(12);
  assert.equal(file.toString('ascii', 16, 20), 'JSON');
  const gltf = JSON.parse(file.toString('utf8', 20, jsonEnd));
  const binStart = jsonEnd + 8;
  assert.equal(file.toString('ascii', jsonEnd + 4, binStart), 'BIN\0');
  assert.equal(binStart + file.readUInt32LE(jsonEnd), file.length);
  assert.equal(gltf.buffers.length, 1);
  assert.equal(gltf.buffers[0].uri, undefined);
  assert.equal(gltf.images.length, 3);

  const viewData = index => {
    const { byteOffset = 0, byteLength } = gltf.bufferViews[index];
    assert.ok(byteOffset + byteLength <= gltf.buffers[0].byteLength);
    return file.subarray(binStart + byteOffset, binStart + byteOffset + byteLength);
  };
  for (const image of gltf.images) {
    assert.equal(image.mimeType, 'image/jpeg');
    assert.equal(image.uri, undefined);
    const bytes = viewData(image.bufferView);
    assert.equal(bytes.readUInt16BE(0), 0xffd8);
    assert.equal(bytes.readUInt16BE(bytes.length - 2), 0xffd9);
  }

  const [primitive] = gltf.meshes[0].primitives;
  const positions = gltf.accessors[primitive.attributes.POSITION];
  const vertices = viewData(positions.bufferView);
  const xyz = Float32Array.from({ length: positions.count * 3 }, (_, i) => vertices.readFloatLE(i * 4));
  assert.ok(xyz.every(Number.isFinite));
  const indices = gltf.accessors[primitive.indices];
  assert.equal(indices.count / 3, 19736);
  const indexData = viewData(indices.bufferView);
  for (let i = 0; i < indices.count; i++) assert.ok(indexData.readUInt32LE(i * 4) < positions.count);
  const geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(xyz, 3));
  const instance = normalizeModel(new Mesh(geometry), asset);
  const [width, height, length] = instance.userData.trackingBounds;
  assert.ok(Math.abs(width - 1.094) < 0.001);
  assert.ok(Math.abs(height - 0.825) < 0.001);
  assert.equal(length, 2.5);
  geometry.dispose();
});

test('sedan scenarios reuse one descriptor and preserve vehicle headings', () => {
  const simulation = createSimulation();
  const defaultActors = simulation.actors.filter(actor => getModelAsset(actor.id, 1));
  assert.deepEqual(defaultActors.map(actor => actor.id), ['C-04']);
  const extraActors = simulation.actors.filter(actor => getModelAsset(actor.id, 3));
  assert.deepEqual(extraActors.map(actor => actor.id), ['C-04', 'C-08', 'C-09']);
  simulation.advance(1 / 60);
  for (const actor of extraActors) {
    assert.equal(actor.kind, 'Car');
    assert.equal(getModelAsset(actor.id, 3), getModelAsset('C-04', 1));
    const headingDotMotion = (actor.x - actor.previousX) * Math.sin(actor.yaw) +
      (actor.z - actor.previousZ) * Math.cos(actor.yaw);
    assert.ok(headingDotMotion > 0);
  }
});
