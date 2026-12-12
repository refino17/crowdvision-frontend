import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { ws, send, run, until, delay, initialize, navigate } from './chrome.mjs';

const prefix = process.env.PHASE5B1_CAPTURE || '/tmp/cv-m5b-1';
const errors = [];
ws.addEventListener('message', ({ data }) => {
  const { method, params } = JSON.parse(data);
  if (method === 'Runtime.exceptionThrown') errors.push(params.exceptionDetails);
  if (method === 'Network.loadingFailed' && !params.canceled) errors.push(params.errorText);
  if (method === 'Network.responseReceived' && params.response.status >= 400) errors.push(params.response.url);
});

async function screenshot(name) {
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  await writeFile(`${prefix}-${name}.png`, Buffer.from(data, 'base64'));
}

async function capture(name, tracked = true) {
  const old = await run("document.querySelector('.dt-tracking-diagnostic pre')?.textContent");
  await run("button('Capture frame images')");
  await until(`(() => {
    const text = document.querySelector('.dt-tracking-diagnostic pre')?.textContent;
    return !!text && text !== ${JSON.stringify(old ?? null)};
  })()`);
  const data = await run("JSON.parse(document.querySelector('.dt-tracking-diagnostic pre').textContent)");
  assert.equal(data.actors.length, 30);
  assert.deepEqual(data.duplicateIds, []);
  assert.deepEqual(data.duplicateSimulationIds, []);
  assert.equal(data.actorMarkers, tracked ? 30 : 0);
  assert.ok(data.actors.every(actor => actor.sceneInstances === 1 && actor.representations.length === 1 &&
    actor.markerOwners === Number(tracked)));
  for (const reported of ['C-10', 'C-03', 'P-16', 'P-08', 'P-18', 'C-04', 'C-02']) {
    assert.ok(data.actors.some(actor => actor.id === reported));
  }
  await writeFile(`${prefix}-${name}.json`, JSON.stringify(data, null, 2));
  await screenshot(name);
  const images = await run(`(() => {
    const result = {};
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { result[this.download.split('-').at(-1)] = this.href; };
    try { button('Save WebGL PNG'); button('Save overlay PNG'); }
    finally { HTMLAnchorElement.prototype.click = click; }
    return result;
  })()`);
  assert.ok(images['canvas.png']?.startsWith('data:image/png;base64,'));
  assert.equal(Boolean(images['overlay.png']), tracked);
  for (const [type, url] of Object.entries(images)) {
    await writeFile(`${prefix}-${name}-${type}`, Buffer.from(url.split(',')[1], 'base64'));
  }
  console.log(JSON.stringify({ name, tick: data.tick, quality: data.quality, mode: data.requestedQuality,
    gpu: data.renderer.gpu, labels: data.visibleLabels, events: data.recentEvents.length }));
  return data;
}

async function sample(name) {
  const data = await run(`new Promise(resolve => {
    let start, last, count = 0;
    const rows = [];
    function frame(now) {
      start ??= now;
      last ??= now;
      if (now - last >= 1000) {
        const { calls, triangles } = twin().gl.info.render;
        rows.push({ fps: count * 1000 / (now - last), ms: (now - last) / count, calls, triangles,
          quality: document.querySelector('.dt-quality-value').textContent });
        last = now;
        count = 0;
      }
      count++;
      if (now - start < 6000) requestAnimationFrame(frame);
      else resolve({ duration: now - start, rows });
    }
    requestAnimationFrame(frame);
  })`);
  assert.ok(data.rows.length >= 5);
  console.log(JSON.stringify({ name, ...data }));
}

const excluded = process.env.PHASE5B1_ONLY;
try {
  await send('Page.enable');
  await send('Page.bringToFront');
  await send('Network.enable');
  await send('Runtime.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: initialize });
  await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  const scenario = '&pedestrianBehavior=1';
  if (excluded !== 'diagnostics') {
    await navigate(scenario);
    const views = excluded === 'auto' ? [
      ['Reset camera', 'auto'], ['Street level', 'auto'], ['Overhead', 'auto'],
      ['Reset camera', 'auto'], ['Street level', 'auto'],
    ]
      : [['Reset camera', 'ultra'], ['Reset camera', 'high'], ['Street level', 'ultra'], ['Overhead', 'ultra'], ['Reset camera', 'ultra']];
    for (const [index, [view, preset]] of views.entries()) {
      await run(`quality('${preset}'); button('${view}')`);
      if (preset !== 'auto') {
        await until(`document.querySelector('.dt-quality-value')?.textContent === '${preset}' && !!model('P-08')`);
      }
      if (await run("!!Array.from(document.querySelectorAll('button')).find(b => b.textContent === 'Resume')")) {
        await run("button('Resume')");
      }
      await delay(preset === 'auto' ? (index === 0 ? 18000 : 4500) : 1400);
      await sample(`${view}/${preset}`);
      if (preset === 'auto') await screenshot(`auto-${index + 1}`);
    }
  }
  if (excluded !== 'performance' && excluded !== 'auto') {
    const diagnostic = scenario + '&trackingDebug=1';
    await navigate(diagnostic);
    await run("quality('ultra'); button('Street level'); document.querySelector('.dt-viewport').scrollIntoView()");
    await until("!!model('P-08') && document.querySelector('.dt-quality-value').textContent === 'ultra'");
    const street = await capture('street-paused');
    await run("button('Overhead')");
    const overhead = await capture('overhead-paused');
    assert.equal(street.tick, overhead.tick);
    assert.notDeepEqual(street.camera.position, overhead.camera.position);
    await run(`document.querySelector('.dt-tracking-diagnostic input').click()`);
    const clear = await capture('explicit-clear');
    assert.equal(clear.explicitClear, true);
    await run(`document.querySelector('.dt-tracking-diagnostic input').click();
      document.querySelectorAll('.dt-tracking-diagnostic input')[1].click()`);
    const uncontained = await capture('no-containment');
    assert.equal(uncontained.explicitClear, false);
    assert.equal(uncontained.compositing.overlay.contain, 'none');
    assert.equal(clear.tick, overhead.tick);
    assert.equal(uncontained.tick, overhead.tick);
    await run(`document.querySelectorAll('.dt-tracking-diagnostic input')[1].click()`);
    await run("document.querySelector('.dt-viewport canvas').style.visibility = 'hidden'");
    await screenshot('overhead-overlay-composited');
    await run("document.querySelector('.dt-viewport canvas').style.visibility = ''; button('Tracking overlays')");
    await capture('overhead-tracking-off', false);
    await run("button('Tracking overlays'); button('Resume')");
    await delay(16000);
    const moving = await capture('overhead-moving');
    assert.ok(moving.tick > overhead.tick);
    assert.deepEqual(moving.camera.position, overhead.camera.position);
    assert.ok(moving.recentEvents.some(event => event.type === 'recycle'));
    await run("button('Pause'); quality('low')");
    await until("document.querySelector('.dt-quality-value').textContent === 'low'");
    const low = await capture('overhead-low');
    assert.ok(low.recentEvents.some(event => event.type === 'representation'));
    await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 760, deviceScaleFactor: 1.25, mobile: false });
    const resized = await capture('resize-dpr');
    assert.equal(resized.dpr, 1.25);
    assert.notDeepEqual(resized.viewport.scene, low.viewport.scene);
  }
  assert.deepEqual(errors, []);
} finally {
  ws.close();
}
