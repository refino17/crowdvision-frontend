import { createTrackingCapture } from '../src/components/digital-twin/trackingCapture.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { placeTrackingLabel, registerTrackingMarker, updateTrackingBox, updateTrackingTag } from '../src/components/digital-twin/trackingLabels.js';
import { getPedestrianAsset, getPedestrianCount } from '../src/components/digital-twin/modelAssets.js';
import { createSimulation } from '../src/components/digital-twin/simulation.js';
import { ENVIRONMENT_ASSETS, PLAZAS } from '../src/components/digital-twin/environmentLayout.js';
import { instanceTransform, prepareEnvironmentModel } from '../src/components/digital-twin/environmentGeometry.js';

test('reported actor IDs have one marker owner and independently positioned border and tag', () => {
  const registry = new Map();
  const markerNode = () => ({ style: {}, firstElementChild: { style: {} }, lastElementChild: { style: {} } });
  const ids = ['C-12', 'C-04', 'T-06', 'P-02', 'P-04', 'P-14'];
  for (const id of ids) {
    const stale = markerNode();
    const detach = registerTrackingMarker(registry, id, stale);
    updateTrackingBox(stale, { left: 4, top: 6, right: 32, bottom: 25 });
    const marker = markerNode();
    registerTrackingMarker(registry, id, marker);
    updateTrackingBox(marker, { left: 99, top: 15, right: 100, bottom: 45 });
    updateTrackingTag(marker, { x: 68, y: 45 });
    detach();
    assert.equal(stale.style.display, 'none');
    assert.equal(registry.get(id), marker);
    assert.equal(marker.style.transform, undefined);
    assert.deepEqual(marker.firstElementChild.style, { left: '99px', top: '15px', width: '1px', height: '30px' });
    assert.equal(marker.lastElementChild.style.left, '68px');
    assert.equal(marker.lastElementChild.style.top, '45px');
    updateTrackingTag(marker, null);
    assert.equal(marker.lastElementChild.style.visibility, 'hidden');
    updateTrackingBox(marker, null);
    assert.equal(marker.style.display, 'none');
  }
  assert.equal(registry.size, ids.length);
});

test('High and Ultra share six pedestrian sources at reset and reserve street LOD0 for P-08', () => {
  const people = createSimulation().actors.filter(actor => actor.kind === 'Person');
  for (const quality of ['low', 'standard', 'high', 'ultra']) {
    assert.equal(getPedestrianCount(null, quality, false), 6);
    const upgraded = quality === 'high' || quality === 'ultra';
    const count = getPedestrianCount(null, quality, true);
    assert.equal(count, upgraded ? 18 : 6);
    const reset = people.map(actor => getPedestrianAsset(actor.id, count, 1, true)).filter(Boolean);
    assert.equal(reset.length, count);
    assert.equal(new Set(reset).size, 6);
    for (const explicit of [0, 1, 3, 6, 12, 18]) assert.equal(getPedestrianCount(String(explicit), quality, true), explicit);
  }
  assert.match(getPedestrianAsset('P-08', 18, 0, true).url, /lod0/);
  assert.match(getPedestrianAsset('P-09', 18, 0, true).url, /lod1/);
  assert.match(getPedestrianAsset('P-10', 18, 0, false).url, /lod0/);
});

test('a congested box can place its label directly beside it while respecting viewport and blockers', () => {
  const viewport = { width: 120, height: 90 };
  const rect = { left: 60, right: 70, top: 25, bottom: 54 };
  const occupied = [{ x: 60, y: 9 }, { x: 60, y: 54 }, { x: 60, y: 25 }];
  assert.equal(placeTrackingLabel(rect, viewport, [...occupied]), null);
  assert.deepEqual(placeTrackingLabel(rect, viewport, [...occupied], [], true), { x: 28, y: 25 });
  assert.equal(placeTrackingLabel(rect, viewport, [...occupied], [{ left: 20, top: 25, right: 59, bottom: 54 }], true), null);
});

test('both runtime oak levels have a compact ground footprint and stay grounded on every lawn', async () => {
  const asset = ENVIRONMENT_ASSETS.oak;
  const previous = { self: globalThis.self, createImageBitmap: globalThis.createImageBitmap };
  globalThis.self = globalThis;
  globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
  const decode = url => new GLTFLoader().parseAsync(Uint8Array.from(
    readFileSync(new URL(`../public${url}`, import.meta.url))).buffer, '');
  try {
    const original = (await decode(asset.source)).scene.children[0].geometry;
    original.computeBoundingBox();
    assert.ok(original.boundingBox.min.y < -0.938);
    const levels = prepareEnvironmentModel(await decode(asset.url), asset);
    const point = new Vector3();
    for (const [{ geometry, transform }] of Object.values(levels)) {
      assert.ok(Math.abs(geometry.boundingBox.min.y + 0.925) < 1e-6);
      const positions = geometry.getAttribute('position');
      const footprint = [];
      for (let i = 0; i < positions.count; i++) {
        if (positions.getY(i) <= geometry.boundingBox.min.y + 0.01) {
          footprint.push(Math.hypot(positions.getX(i), positions.getZ(i)));
        }
      }
      assert.ok(footprint.length >= 3);
      assert.ok(Math.max(...footprint) < 0.4);
      for (const { objects } of PLAZAS) {
        for (const oak of objects.filter(object => object.kind === 'oak')) {
          const placement = instanceTransform(oak, transform);
          let lowest = Infinity;
          for (let i = 0; i < positions.count; i++) {
            lowest = Math.min(lowest, point.fromBufferAttribute(positions, i).applyMatrix4(placement).y);
          }
          assert.ok(Math.abs(lowest - oak.y) < 1e-6);
        }
      }
    }
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  }
});

test('tracking capture consumes the latest request once and clears it on renderer teardown', () => {
  const capture = createTrackingCapture();
  const first = { images: false };
  const latest = { images: true };
  assert.equal(capture.request(first), false);
  const disconnect = capture.connect();
  assert.equal(capture.request(first), true);
  assert.equal(capture.request(latest), true);
  assert.equal(capture.take(), latest);
  assert.equal(capture.take(), null);
  capture.request(first);
  disconnect();
  assert.equal(capture.take(), null);
  assert.equal(capture.request(first), false);
});
