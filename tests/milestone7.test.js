import test from 'node:test';
import assert from 'node:assert/strict';
import { registerTrackingMarker, updateTrackingBox, updateTrackingTag } from '../src/components/digital-twin/trackingLabels.js';

test('marker painting skips unchanged writes and preserves visibility and owner replacement', () => {
  let writes = 0;
  const style = () => new Proxy({}, { set(target, key, value) { writes++; target[key] = value; return true; } });
  const marker = () => ({style:style(), firstElementChild:{style:style()}, lastElementChild:{style:style()}});
  const registry = new Map(), node = marker();
  const release = registerTrackingMarker(registry, 'P-04', node);
  const rectangle = {left:1, top:2, right:4, bottom:6};
  updateTrackingBox(node, rectangle);
  updateTrackingTag(node, {x:1,y:4});
  const first = writes;
  updateTrackingBox(node, {...rectangle});
  updateTrackingTag(node, {x:1,y:4});
  assert.equal(writes, first);
  updateTrackingBox(node, null);
  assert.equal(node.style.display, 'none');
  updateTrackingBox(node, rectangle);
  assert.equal(node.style.display, 'block');
  const successor = marker();
  registerTrackingMarker(registry, 'P-04', successor);
  release();
  assert.equal(registry.get('P-04'), successor);
  assert.equal(node.style.display, 'none');
});
