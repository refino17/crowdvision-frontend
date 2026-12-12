import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { landingMode } from '../src/pages/landingModes.js';

test('the default homepage and explicit comparison modes are build-independent', () => {
  assert.equal(landingMode('').enabled, true);
  assert.equal(landingMode('?landing=0').enabled, false);
  assert.equal(landingMode('?landing=1').enabled, true);
});

test('early poster priority agrees with the route and selected homepage build', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const script = html.match(/<script>\s*([\s\S]+?)<\/script>/)[1];
  function links(pathname, search) {
    const result = [];
    const document = { createElement: () => ({}), head: { append: link => result.push(link) } };
    vm.runInNewContext(script, { document, location: { pathname, search }, URLSearchParams });
    return result;
  }
  assert.deepEqual(links('/dashboard', ''), []);
  assert.deepEqual(links('/digital-twin', '?landing=1'), []);
  assert.deepEqual(links('/', '?landing=0'), []);
  for (const search of ['', '?landing=1']) {
    const [poster] = links('/', search);
    assert.equal(poster.as, 'image');
    assert.equal(poster.rel, 'preload');
    assert.match(poster.imageSrcset, /city-diagonal-small\.webp/);
  }
});
