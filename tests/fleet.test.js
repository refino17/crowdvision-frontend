import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { getModelAsset } from '../src/components/digital-twin/modelAssets.js';
import { createSimulation } from '../src/components/digital-twin/simulation.js';
import { LABEL_HEIGHT, LABEL_WIDTH, placeTrackingLabel } from '../src/components/digital-twin/trackingLabels.js';

test('fleet uses the existing vehicle IDs and assignments match the simulation counters', () => {
  const simulation = createSimulation();
  const assignments = {};
  for (const actor of simulation.actors) {
    const asset = getModelAsset(actor.id, null);
    if (actor.kind === 'Person') {
      assert.equal(asset, undefined);
      continue;
    }
    assert.ok(asset, actor.id);
    assert.equal(getModelAsset(actor.id, 0), undefined);
    const name = asset.url.split('/').at(-1);
    const heavy = ['bus.glb', 'truck.glb', 'van.glb'].includes(name);
    assert.equal(actor.kind, heavy ? 'Truck' : 'Car', actor.id);
    assignments[name] = (assignments[name] ?? 0) + 1;
  }
  assert.deepEqual(assignments, {
    'sedan.glb': 4, 'suv.glb': 3, 'pickup.glb': 2, 'van.glb': 1, 'bus.glb': 1, 'truck.glb': 1,
  });
});

test('vehicle bounds fit their lanes with uniform scaling and embedded texture resources', () => {
  const actors = createSimulation().actors;
  const checked = new Set();
  for (const actor of actors) {
    const asset = getModelAsset(actor.id, null);
    if (!asset || checked.has(asset)) continue;
    checked.add(asset);
    const file = readFileSync(new URL(`../public${asset.url}`, import.meta.url));
    assert.equal(file.toString('ascii', 0, 4), 'glTF');
    assert.equal(file.readUInt32LE(4), 2);
    assert.equal(file.readUInt32LE(8), file.length);
    const jsonEnd = 20 + file.readUInt32LE(12);
    const document = JSON.parse(file.toString('utf8', 20, jsonEnd));
    assert.equal(document.meshes.length, 1);
    assert.equal(document.materials.length, 1);
    assert.equal(document.images.length, 3);
    assert.ok(document.images.every(image => image.bufferView !== undefined && image.mimeType === 'image/jpeg'));
    assert.deepEqual(document.extensionsRequired ?? [], []);
    const positions = document.accessors[document.meshes[0].primitives[0].attributes.POSITION];
    const [width, , length] = positions.max.map((max, axis) => max - positions.min[axis]);
    const laneWidth = 2 * Math.abs(actor.lane);
    assert.ok(width * asset.size / length < laneWidth, actor.id);
    assert.equal(asset.groundY, 0.04);
  }
  assert.equal(checked.size, 6);
});

test('tracking labels use non-overlapping slots and retain the first actor’s placement', () => {
  const viewport = { width: 100, height: 70 };
  const occupied = [];
  const rect = { left: 94, right: 100, top: 22, bottom: 42 };
  assert.deepEqual(placeTrackingLabel(rect, viewport, occupied), { x: 100 - LABEL_WIDTH, y: 22 - LABEL_HEIGHT });
  assert.deepEqual(placeTrackingLabel(rect, viewport, occupied), { x: 100 - LABEL_WIDTH, y: 42 });
  assert.deepEqual(placeTrackingLabel(rect, viewport, occupied), { x: 100 - LABEL_WIDTH, y: 22 });
  assert.equal(placeTrackingLabel(rect, viewport, occupied), null);
  assert.equal(placeTrackingLabel(rect, { width: 15, height: 15 }, []), null);
});
