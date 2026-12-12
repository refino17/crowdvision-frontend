import { join } from 'node:path';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';

const textureDirectory = process.argv[2];
if (!textureDirectory) throw new Error('Pass the directory from prepare-environment-textures.py');
const directory = new URL('../public/models/environment/', import.meta.url);
const output = new URL('optimized/', directory);
mkdirSync(output, { recursive: true });
await MeshoptSimplifier.ready;

const selected = process.argv.slice(3);
const inputs = readdirSync(directory).filter(name => name.endsWith('.glb'));
if (selected.some(name => !inputs.includes(name))) throw new Error('Unknown source model');
for (const file of inputs.filter(name => !selected.length || selected.includes(name))) {
  const glb = readFileSync(new URL(file, directory));
  const jsonSize = glb.readUInt32LE(12);
  const source = JSON.parse(glb.toString('utf8', 20, 20 + jsonSize));
  const data = glb.subarray(28 + jsonSize);
  const primitive = source.meshes[0].primitives[0];
  const readView = index => {
    const { byteOffset = 0, byteLength } = source.bufferViews[index];
    return data.subarray(byteOffset, byteOffset + byteLength);
  };
  const readAccessor = (index, Type) => {
    const accessor = source.accessors[index];
    const view = readView(accessor.bufferView);
    return new Type(Uint8Array.from(view).buffer);
  };
  const position = readAccessor(primitive.attributes.POSITION, Float32Array);
  const normal = readAccessor(primitive.attributes.NORMAL, Float32Array);
  const uv = readAccessor(primitive.attributes.TEXCOORD_0, Float32Array);
  const sourceIndex = source.accessors[primitive.indices];
  let indices = readAccessor(primitive.indices, sourceIndex.componentType === 5125 ? Uint32Array : Uint16Array);
  // The pale platform is confined below this cut. Keep the trunk's
  // intersecting faces and flatten their lower vertices to the contact plane.
  const ground = file === 'oak-tree.glb' ? -0.925 : source.accessors[primitive.attributes.POSITION].min[1];
  if (file === 'oak-tree.glb') {
    indices = indices.filter((_, i) => {
      const start = i - i % 3;
      return position[indices[start] * 3 + 1] > ground ||
        position[indices[start + 1] * 3 + 1] > ground ||
        position[indices[start + 2] * 3 + 1] > ground;
    });
    for (const index of indices) position[index * 3 + 1] = Math.max(ground, position[index * 3 + 1]);
  }
  const attributes = new Float32Array(uv.length / 2 * 5);
  for (let i = 0; i < uv.length / 2; i++) {
    attributes.set(normal.subarray(i * 3, i * 3 + 3), i * 5);
    attributes.set(uv.subarray(i * 2, i * 2 + 2), i * 5 + 3);
  }

  const chunks = [], views = [], accessors = [];
  let offset = 0;
  const append = data => {
    const bytes = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    views.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length });
    const padding = (4 - bytes.length % 4) % 4;
    chunks.push(bytes, Buffer.alloc(padding));
    offset += bytes.length + padding;
    return views.length - 1;
  };
  function accessor(array, componentType, type, width, bounds = false) {
    const entry = { bufferView: append(array), componentType, count: array.length / width, type };
    if (bounds) {
      entry.min = [Infinity, Infinity, Infinity];
      entry.max = [-Infinity, -Infinity, -Infinity];
      array.forEach((value, i) => {
        entry.min[i % 3] = Math.min(entry.min[i % 3], value);
        entry.max[i % 3] = Math.max(entry.max[i % 3], value);
      });
    }
    return accessors.push(entry) - 1;
  }
  const shrub = file === 'green-bush.glb';
  const lock = Uint8Array.from({ length: position.length / 3 }, (_, i) =>
    Number(position[i * 3 + 1] <= ground + 0.01));
  const meshes = [['high', shrub ? 900 : 1600], ['ultra', shrub ? 2200 : 4200]].map(([name, limit]) => {
    const [lod] = MeshoptSimplifier.simplifyWithAttributes(indices, position, 3, attributes, 5,
      [0.1, 0.1, 0.1, 0.5, 0.5], lock, limit * 3, 0.15, ['Permissive', 'Prune']);
    const [remap, count] = MeshoptSimplifier.compactMesh(lod);
    function compact(input, width) {
      const result = new Float32Array(count * width);
      remap.forEach((to, from) => {
        if (to !== 0xffffffff) result.set(input.subarray(from * width, (from + 1) * width), to * width);
      });
      return result;
    }
    return { name, primitives: [{
      attributes: {
        POSITION: accessor(compact(position, 3), 5126, 'VEC3', 3, true),
        NORMAL: accessor(compact(normal, 3), 5126, 'VEC3', 3),
        TEXCOORD_0: accessor(compact(uv, 2), 5126, 'VEC2', 2),
      },
      indices: accessor(Uint16Array.from(lod), 5123, 'SCALAR', 1),
      material: 0,
      mode: 4,
    }] };
  });

  const images = source.images.map((image, index) => ({
    ...image, bufferView: append(readFileSync(join(textureDirectory, `${file}-${index}.jpg`))),
  }));

  const json = {
    asset: { version: '2.0', generator: 'CrowdVision environment preparation' },
    scene: 0, scenes: [{ nodes: [0, 1] }],
    nodes: meshes.map(({ name }, mesh) => ({ name, mesh })),
    meshes, materials: source.materials, images, textures: source.textures, samplers: source.samplers,
    accessors, bufferViews: views, buffers: [{ byteLength: offset }],
  };
  const encoded = Buffer.from(JSON.stringify(json));
  const padded = Buffer.concat([encoded, Buffer.alloc((4 - encoded.length % 4) % 4, 0x20)]);
  const header = Buffer.alloc(20);
  header.write('glTF');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(28 + padded.length + offset, 8);
  header.writeUInt32LE(padded.length, 12);
  header.write('JSON', 16);
  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(offset);
  binHeader.write('BIN\0', 4);
  const result = Buffer.concat([header, padded, binHeader, ...chunks]);
  writeFileSync(new URL(file, output), result);
  console.log(file, meshes.map(mesh => accessors[mesh.primitives[0].indices].count / 3), result.length);
}
