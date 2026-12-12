import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { MeshoptEncoder } from 'meshoptimizer/encoder';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const extension = 'EXT_meshopt_compression';
const align = length => Math.ceil(length / 4) * 4;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);

export function compressModel(source) {
  assert.equal(source.toString('ascii', 0, 4), 'glTF');
  assert.equal(source.readUInt32LE(4), 2);
  const jsonSize = source.readUInt32LE(12);
  assert.equal(source.toString('ascii', 16, 20), 'JSON');
  const gltf = JSON.parse(source.subarray(20, 20 + jsonSize));
  const binHeader = 20 + jsonSize;
  assert.equal(source.readUInt32LE(binHeader + 4), 0x004e4942);
  const binary = source.subarray(binHeader + 8);
  assert.equal(gltf.buffers.length, 1);
  assert(!gltf.buffers[0].uri);
  assert(!gltf.extensionsUsed?.includes(extension));

  const blocks = [];
  const checks = [];
  let offset = 0;
  let fallback = 0;
  function append(data) {
    const start = offset;
    const block = Buffer.alloc(align(data.length));
    block.set(data);
    blocks.push(block);
    offset += block.length;
    return start;
  }

  for (const [index, view] of gltf.bufferViews.entries()) {
    assert.equal(view.buffer, 0);
    const originalOffset = view.byteOffset ?? 0;
    const bytes = binary.subarray(originalOffset, originalOffset + view.byteLength);
    assert.equal(bytes.length, view.byteLength);
    const accessors = gltf.accessors.filter(item => item.bufferView === index);
    const accessor = accessors[0];
    const mode = view.target === 34962 ? 'ATTRIBUTES' : view.target === 34963 ? 'INDICES' : null;
    if (mode && accessors.length === 1 && !accessor.sparse && !accessor.byteOffset) {
      const stride = bytes.length / accessor.count;
      const validStride = mode === 'INDICES' ? [2, 4].includes(stride) : stride % 4 === 0 && stride <= 256;
      if (validStride) {
        const encoded = MeshoptEncoder.encodeGltfBuffer(bytes, accessor.count, stride, mode, 0);
        if (encoded.length < bytes.length) {
          const decoded = Buffer.alloc(bytes.length);
          MeshoptDecoder.decodeGltfBuffer(decoded, accessor.count, stride, encoded, mode);
          assert.deepEqual(decoded, bytes, `bufferView ${index} must decode identically`);
          view.extensions = { ...view.extensions, [extension]: { buffer: 0, byteOffset: append(encoded),
            byteLength: encoded.length, byteStride: stride, count: accessor.count, mode } };
          view.buffer = 1;
          view.byteOffset = fallback;
          fallback += align(bytes.length);
          checks.push({ index, mode, raw: bytes.length, compressed: encoded.length, decodedSha256: hash(decoded) });
          continue;
        }
      }
    }
    view.byteOffset = append(bytes);
    checks.push({ index, mode: 'preserved', raw: bytes.length, compressed: bytes.length, decodedSha256: hash(bytes) });
  }

  assert(fallback > 0);
  gltf.buffers[0].byteLength = offset;
  gltf.buffers.push({ byteLength: fallback, extensions: { [extension]: { fallback: true } } });
  gltf.extensionsUsed = [...(gltf.extensionsUsed ?? []), extension];
  gltf.extensionsRequired = [...(gltf.extensionsRequired ?? []), extension];
  const serialized = Buffer.from(JSON.stringify(gltf));
  const json = Buffer.alloc(align(serialized.length), 0x20);
  json.set(serialized);
  const header = Buffer.alloc(20);
  header.write('glTF');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(28 + json.length + offset, 8);
  header.writeUInt32LE(json.length, 12);
  header.write('JSON', 16);
  const bin = Buffer.alloc(8);
  bin.writeUInt32LE(offset);
  bin.writeUInt32LE(0x004e4942, 4);
  const result = Buffer.concat([header, json, bin, ...blocks]);
  return { result, details: { originalBytes: source.length, derivativeBytes: result.length,
    originalSha256: hash(source), derivativeSha256: hash(result), checks } };
}

if (import.meta.main) {
  const [input, output] = process.argv.slice(2);
  const { result, details } = compressModel(await readFile(input));
  await writeFile(output, result, { flag: 'wx' });
  console.log(JSON.stringify({ input, output, ...details }, null, 2));
}
