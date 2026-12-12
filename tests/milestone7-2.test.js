import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compressModel } from './browser/milestone7-2-assets.mjs';

test('experimental Meshopt derivative retains decoded geometry and original embedded images', () => {
  const source = readFileSync(new URL('../public/models/buildings/office-building.glb', import.meta.url));
  const { result: compressed, details: result } = compressModel(source);
  assert.ok(result.derivativeBytes < result.originalBytes);
  assert.equal(result.checks.filter(item => item.mode === 'ATTRIBUTES').length, 3);
  assert.equal(result.checks.filter(item => item.mode === 'INDICES').length, 1);
  assert.equal(result.checks.filter(item => item.mode === 'preserved').length, 3);
  const json = buffer => JSON.parse(buffer.subarray(20, 20 + buffer.readUInt32LE(12)));
  const before = json(source);
  const after = json(compressed);
  for (const key of ['nodes', 'meshes', 'materials', 'accessors', 'images']) {
    assert.deepEqual(after[key], before[key]);
  }
  for (const image of before.images) {
    const imageBytes = (buffer, gltf) => {
      const view = gltf.bufferViews[image.bufferView];
      const start = 28 + buffer.readUInt32LE(12) + (view.byteOffset ?? 0);
      return buffer.subarray(start, start + view.byteLength);
    };
    assert.deepEqual(imageBytes(compressed, after), imageBytes(source, before));
  }
});
