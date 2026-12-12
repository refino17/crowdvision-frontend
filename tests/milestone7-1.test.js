import test from 'node:test';
import assert from 'node:assert/strict';
import { watchCachedPage } from '../src/components/digital-twin/cachedPage.js';

test('cached-page lifecycle handles persisted events and removes both listeners', () => {
  const source = new EventTarget();
  const operations = [];
  const stop = watchCachedPage(source, () => operations.push('retire'), () => operations.push('resume'));
  const emit = (name, persisted) => source.dispatchEvent(Object.assign(new Event(name), { persisted }));
  emit('pagehide', false);
  emit('pageshow', false);
  assert.deepEqual(operations, []);
  emit('pagehide', true);
  emit('pageshow', true);
  assert.deepEqual(operations, ['retire', 'resume']);
  stop();
  emit('pagehide', true);
  emit('pageshow', true);
  assert.deepEqual(operations, ['retire', 'resume']);
});
