import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { landingMode, mayStartHero } from '../src/pages/landingModes.js';

test('the interactive homepage is the default and the classic remains available', () => {
  assert.deepEqual(landingMode(''), { enabled: true, layout: 'split' });
  assert.equal(landingMode('?landing=0&hero=wide').enabled, false);
  assert.deepEqual(landingMode('?landing=1&hero=floating'), { enabled: true, layout: 'floating' });
  assert.deepEqual(landingMode('?landing=1&hero=other'), { enabled: true, layout: 'split' });
});

test('automatic scene activation requires an eligible visible foreground hero', () => {
  const eligible = { visible: true, hidden: false, compact: false, reduced: false, saveData: false, connection: '4g' };
  assert.equal(mayStartHero(eligible), true);
  for (const change of [{ visible:false }, { hidden:true }, { reduced:true }, { compact:true }, { saveData:true }, { connection:'3g' }]) {
    assert.equal(mayStartHero({ ...eligible, ...change }), false);
  }
});

test('homepage routes exclude the shell and defer the shared renderer until activation', () => {
  const source = name => readFileSync(new URL(name, import.meta.url), 'utf8');
  assert.match(source('../src/App.jsx'), /path="\/" element={<Homepage\s*\/>}/);
  const landing = source('../src/pages/InteractiveLaunch.jsx');
  assert.match(landing, /lazy\(\(\) => import\('\.\.\/components\/digital-twin\/DigitalTwin'\)\)/);
  assert.match(landing, /cv8-poster[\s\S]+started && <PreviewBoundary>/);
  assert.doesNotMatch(landing, /<video|fetch\(/);
});
