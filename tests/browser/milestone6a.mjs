import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { ACESFilmicToneMapping, NeutralToneMapping } from 'three';
import { ws, send, run, until, delay, initialize, navigate } from './chrome.mjs';

const errors = [], api = [];
const prefix = process.env.CV_M6A_CAPTURE ?? '/tmp/cv-m6a';
ws.addEventListener('message', ({ data }) => {
  const { method, params } = JSON.parse(data);
  if (method === 'Network.requestWillBeSent' && /^\/api(?:\/|$)/.test(new URL(params.request.url).pathname)) api.push(params.request.url);
  if (method === 'Network.loadingFailed' && !params.canceled) errors.push(params.errorText);
  if (method === 'Network.responseReceived' && params.response.status >= 400) errors.push(params.response.url);
  if (method === 'Runtime.exceptionThrown') errors.push(params.exceptionDetails.text);
  if (method === 'Runtime.consoleAPICalled' && params.type === 'error') {
    errors.push(params.args.map(argument => argument.value ?? argument.description).join(' '));
  }
});

async function setMode(enabled, remove = false) {
  await run(`(() => {
    const url = new URL(location.href);
    if (${remove}) url.searchParams.delete('cinematic');
    else url.searchParams.set('cinematic', '${enabled ? '1' : '0'}');
    history.replaceState(history.state, '', url);
    window.dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
  })()`);
  await until(`twin().gl.toneMapping === ${enabled ? NeutralToneMapping : ACESFilmicToneMapping}
    && Boolean(twin().scene.getObjectByName('Daylight sky')) === ${enabled}`);
  await delay(850);
}

async function diagnostic() {
  const old = await run("document.querySelector('.dt-tracking-diagnostic pre')?.textContent");
  await run("window.dispatchEvent(new KeyboardEvent('keydown', { altKey: true, shiftKey: true, code: 'KeyD' }))");
  await until(`(() => {
    const current = document.querySelector('.dt-tracking-diagnostic pre')?.textContent;
    return current && current !== ${JSON.stringify(old ?? null)};
  })()`);
  const data = await run("JSON.parse(document.querySelector('.dt-tracking-diagnostic pre').textContent)");
  assert.ok(await run("Array.from(document.querySelectorAll('button')).some(b => b.textContent === 'Save WebGL PNG')"));
  return data;
}

async function save(name) {
  const clip = await run(`(() => {
    const { x, y, width, height } = document.querySelector('.dt-viewport').getBoundingClientRect();
    return { x: Math.round(x + window.scrollX), y: Math.round(y + window.scrollY),
      width: Math.floor(width), height: Math.floor(height), scale: 1 };
  })()`);
  const { data } = await send('Page.captureScreenshot', { format: 'png', clip, captureBeyondViewport: true });
  await writeFile(`${prefix}-${name}.png`, Buffer.from(data, 'base64'));
}

async function matchedSample() {
  return run(`new Promise(resolve => {
    const rows = [];
    let start, since, frames = 0;
    function frame(now) {
      start ??= now;
      since ??= now;
      const elapsed = now - since;
      if (elapsed >= 1000) {
        const render = twin().gl.info;
        rows.push({fps: frames * 1000 / elapsed, ms: elapsed / frames, calls: render.render.calls,
          triangles: render.render.triangles, ...render.memory});
        since = now;
        frames = 0;
      }
      frames++;
      if (now - start < 5500) requestAnimationFrame(frame);
      else resolve({duration: now - start, rows});
    }
    requestAnimationFrame(frame);
  })`);
}

try {
  await send('Page.enable');
  await send('Page.bringToFront');
  await send('Runtime.enable');
  await send('Network.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: initialize });
  await navigate('&trackingDebug=1');
  await run("quality('ultra'); document.querySelector('.dt-viewport').scrollIntoView()");
  await until("!!model('P-08') && !!model('C-05') && document.querySelector('.dt-quality-value').textContent === 'ultra'");
  await delay(3200);
  await run("window.initialGroups = twin().scene.children.filter(group => /^(C|T|P)-/.test(group.name)); void 0;");
  const common = data => data.actors.map(actor => ({
    id: actor.id, world: actor.world, active: actor.active,
    assets: actor.representations.map(representation => representation.asset),
    markers: actor.markers.map(({ box, label, owner }) => ({ box, label, owner })),
  }));
  for (const [button, view] of [['Reset camera', 'reset'], ['Overhead', 'overhead'], ['Street level', 'street']]) {
    await run(`button('${button}')`);
    await setMode(false);
    await delay(1200);
    const baseline = await diagnostic();
    await save(`${view}-legacy`);
    const legacyPerf = await matchedSample();
    await setMode(true);
    const candidate = await diagnostic();
    assert.equal(baseline.tick, candidate.tick);
    assert.deepEqual(baseline.camera, candidate.camera);
    assert.deepEqual(common(baseline), common(candidate));
    assert.equal(baseline.renderer.outputColorSpace, candidate.renderer.outputColorSpace);
    assert.equal(baseline.renderer.toneMapping, ACESFilmicToneMapping);
    assert.equal(candidate.renderer.toneMapping, NeutralToneMapping);
    assert.equal(candidate.actorMarkers, 30);
    assert.deepEqual(candidate.duplicateIds, []);
    assert.ok(candidate.actors.every(actor => actor.sceneInstances === 1 && actor.representations.length === 1 && actor.markerOwners === 1));
    assert.ok(await run("initialGroups.length === 30 && initialGroups.every(group => actor(group.name) === group)"));
    await save(`${view}-cinematic`);
    const cinematicPerf = await matchedSample();
    console.log(JSON.stringify({ type: 'matched', view, tick: candidate.tick, gpu: candidate.renderer.gpu, legacyPerf, cinematicPerf }));
    await writeFile(`${prefix}-${view}.json`, JSON.stringify({ baseline, candidate }, null, 2));
    await setMode(false);
    await save(`${view}-restored`);
  }
  await setMode(false, true);
  await run("button('Tracking overlays'); quality('low')");
  await setMode(true);
  const low = await diagnostic();
  assert.equal(low.quality, 'low');
  assert.equal(low.actorMarkers, 0);
  assert.equal(low.renderer.shadow.enabled, false);
  assert.equal(low.renderer.fog, null);
  assert.deepEqual(errors, []);
  assert.deepEqual(api, []);
} finally {
  ws.close();
}
