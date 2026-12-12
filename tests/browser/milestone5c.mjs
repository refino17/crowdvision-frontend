import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { ws, send, run, until, delay, initialize, navigate } from './chrome.mjs';

const errors = [], requests = [];
ws.addEventListener('message', ({ data }) => {
  const { method, params } = JSON.parse(data);
  if (method === 'Network.requestWillBeSent') requests.push(new URL(params.request.url).pathname);
  if (method === 'Network.loadingFailed' && !params.canceled) errors.push(params.errorText);
  if (method === 'Network.responseReceived' && params.response.status >= 400) errors.push(params.response.url);
  if (method === 'Runtime.exceptionThrown') errors.push(params.exceptionDetails.text);
});

async function sample(duration) {
  return run(`new Promise(resolve => {
    let start, previous, frames = 0;
    const rows = [];
    function tick(now) {
      start ??= now;
      previous ??= now;
      const elapsed = now - previous;
      if (elapsed >= 1000) {
        const { render, memory } = twin().gl.info;
        rows.push({ fps: frames * 1000 / elapsed, frameMs: elapsed / frames, calls: render.calls,
          triangles: render.triangles, quality: document.querySelector('.dt-quality-value').textContent,
          geometries: memory.geometries, textures: memory.textures });
        previous = now;
        frames = 0;
      }
      frames++;
      if (now - start < ${duration}) requestAnimationFrame(tick);
      else resolve({ duration: now - start, rows });
    }
    requestAnimationFrame(tick);
  })`);
}

async function checkOwnership(tracking) {
  const state = await run(`(() => {
    const actors = twin().scene.children.filter(node => /^(C|T|P)-\\d\\d$/.test(node.name));
    const markers = [...document.querySelectorAll('.dt-overlay [data-actor-id]')];
    const failures = [];
    const area = document.querySelector('.dt-overlay')?.getBoundingClientRect();
    for (const actor of actors) {
      const loaded = actor.children.filter(child => child.userData.trackingBounds);
      if (loaded.length > 1 || loaded.length && actor.children.length !== 1 || actor.children.length === 0 ||
          !actor.matrixWorld.elements.every(Number.isFinite)) failures.push(actor.name);
    }
    for (const marker of markers) {
      if (marker.children.length !== 2 || marker.lastElementChild.textContent !== marker.dataset.actorId) {
        failures.push(marker.dataset.actorId);
      }
      if (marker.style.display === 'none') continue;
      if (!actor(marker.dataset.actorId)?.visible) failures.push(marker.dataset.actorId + ' hidden actor');
      const box = marker.firstElementChild.getBoundingClientRect();
      if (box.left < area.left - 0.1 || box.top < area.top - 0.1 ||
          box.right > area.right + 0.1 || box.bottom > area.bottom + 0.1) failures.push(marker.dataset.actorId + ' clipping');
    }
    return { actors: actors.length, uniqueActors: new Set(actors.map(node => node.name)).size,
      markers: markers.length, uniqueMarkers: new Set(markers.map(node => node.dataset.actorId)).size, failures };
  })()`);
  assert.deepEqual(state, { actors: 30, uniqueActors: 30, markers: tracking ? 30 : 0,
    uniqueMarkers: tracking ? 30 : 0, failures: [] });
}

async function snapshot() {
  const previous = await run("document.querySelector('.dt-tracking-diagnostic pre')?.textContent");
  await run("window.dispatchEvent(new KeyboardEvent('keydown', { altKey: true, shiftKey: true, code: 'KeyD' }))");
  await until(`(() => {
    const text = document.querySelector('.dt-tracking-diagnostic pre')?.textContent;
    return !!text && text !== ${JSON.stringify(previous ?? null)};
  })()`);
  return run("JSON.parse(document.querySelector('.dt-tracking-diagnostic pre').textContent)");
}

try {
  await send('Page.enable');
  await send('Page.bringToFront');
  await send('Network.enable');
  await send('Runtime.enable');
  await send('Performance.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: initialize });
  const diagnostic = process.env.CV_M5C_MODE === 'diagnostic';
  const explicit = (process.env.CV_M5C_OPT_IN === '1' ? '&pedestrianBehavior=1' : '')
    + (process.env.CV_TWIN_QUERY ?? '');
  if (diagnostic) {
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await navigate(explicit + '&trackingDebug=1');
    await run("quality('low'); button('Overhead')");
    await until("!!model('C-05') && document.querySelector('.dt-quality-value').textContent === 'low'");
    await until("!!model('C-03') && actor('C-03').position.x > 10");
    const pointer = await run(`(() => {
      const { camera, gl } = twin();
      const marker = actor('C-03').position.clone();
      marker.y += 0.6;
      marker.project(camera);
      const rect = gl.domElement.getBoundingClientRect();
      return { x: rect.left + (marker.x + 1) * rect.width / 2,
        y: rect.top + (1 - marker.y) * rect.height / 2 };
    })()`);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...pointer });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...pointer });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...pointer });
    await until("document.body.textContent.includes('Selected: C-03')");
    assert.ok(await run(`!!document.querySelector('[aria-label="Simulated population history"]')`));
    assert.equal(await run("document.querySelector('.dt-asset-credits a').getAttribute('href')"), '/asset-credits.html');
    assert.ok(await run("document.body.textContent.includes('Pedestrians follow walk signals')"));
    await run("button('Resume')");
    await delay(7900);
    const hidden = await snapshot();
    const car = hidden.actors.find(actor => actor.id === 'C-05');
    assert.ok(!car.active && car.visibleMeshes === 0 && car.markers[0].label === null && car.markers[0].box === null);
    assert.equal(car.interpolated, null);
    assert.ok(Math.abs(car.world[0] - car.scenePosition[0]) > 50);
    assert.ok(hidden.recentEvents.some(event => event.type === 'recycle' && event.id === 'C-05'));
    await until("actor('C-05').visible && actor('C-05').position.x > 15");
    const active = await snapshot();
    const returned = active.actors.find(actor => actor.id === 'C-05');
    assert.ok(returned.active && returned.visibleMeshes > 0 && returned.markerOwners === 1);
    assert.ok(Math.abs(returned.interpolated[0] - returned.world[0]) < 0.1);
    assert.ok(await run("!!Array.from(document.querySelectorAll('button')).find(b => b.textContent === 'Save WebGL PNG')"));
    await run("button('Pause'); button('Street level'); document.querySelector('.dt-viewport').scrollIntoView()");
    const scrolled = await snapshot();
    await send('Emulation.setDeviceMetricsOverride', { width: 1050, height: 740, deviceScaleFactor: 1.25, mobile: false });
    const resized = await snapshot();
    assert.equal(resized.tick, scrolled.tick);
    assert.equal(resized.dpr, 1.25);
    assert.notDeepEqual(resized.viewport.canvasRect, scrolled.viewport.canvasRect);
    for (const data of [scrolled, resized]) {
      data.viewport.canvasRect.forEach((value, index) =>
        assert.ok(Math.abs(value - data.viewport.overlayRect[index]) < 1, `canvas/overlay axis ${index}`));
      assert.ok(data.actors.every(actor => actor.sceneInstances === 1 && actor.representations.length === 1 &&
        actor.markerOwners === 1));
    }
    const [left, top, width] = resized.viewport.canvasRect;
    const x = Math.round(left + width / 2), y = Math.round(Math.max(0, top) + 120);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, x, y });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', button: 'left', buttons: 1, x: x + 90, y: y + 30 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', x: x + 90, y: y + 30 });
    await until(`twin().camera.position.distanceTo(twin().camera.position.clone().fromArray(${JSON.stringify(resized.camera.position)})) > 1`);
    const orbited = await snapshot();
    assert.equal(orbited.tick, resized.tick);
    assert.notDeepEqual(orbited.camera.position, resized.camera.position);
    await checkOwnership(true);
    await writeFile(process.env.CV_TWIN_SNAPSHOT ?? '/tmp/cv-m5c-recycling.json', JSON.stringify({ hidden: car, returned, ticks: [hidden.tick, active.tick] }, null, 2));
    await run("document.querySelector('.dt-viewport canvas').dispatchEvent(new Event('webglcontextlost', {cancelable: true}))");
    await until("!!document.querySelector('.dt-schematic')");
    await run("button('Retry 3D')");
    await until("!!twin() && !!actor('C-05')");
    await checkOwnership(true);
    console.log(JSON.stringify({ type: 'recycling-and-fallback', hiddenTick: hidden.tick, activeTick: active.tick,
      hiddenX: car.world[0], retainedX: car.scenePosition[0], activeX: returned.interpolated[0], errors }));
  } else {
    const start = performance.now();
    await navigate(explicit);
    await until("twin().gl.info.render.calls > 0");
    const first = performance.now() - start;
    await until("!!model('P-08') && !!model('C-05') && document.querySelector('.dt-quality-value')?.textContent !== '—'");
    const firstModels = performance.now() - start;
    const gpu = await run(`(() => {
      const gl = twin().gl.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
      return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null;
    })()`);
    console.log(JSON.stringify({ type: 'cold-load', gpu, firstRenderMs: first, selectedModelsMs: firstModels }));
    assert.ok(await run("document.body.textContent.includes('Pedestrians follow walk signals')"));
    const views = ['Reset camera', 'Overhead', 'Street level'];
    for (const [tracking, quality] of [[true, 'auto'], [false, 'auto'],
      ...[true, false].flatMap(tracking => ['low', 'standard', 'high', 'ultra'].map(quality => [tracking, quality]))]) {
      for (const view of views) {
        await run(`if (document.querySelector('.dt-controls [aria-pressed]').getAttribute('aria-pressed') !== '${tracking}') {
          button('Tracking overlays');
        }
        quality('${quality}'); button('${view}')`);
        await until(`document.querySelector('.dt-controls select').value === '${quality}' &&
          Boolean(document.querySelector('.dt-overlay')) === ${tracking}`);
        await delay(quality === 'auto' ? 2400 : 1500);
        await checkOwnership(tracking);
        const stats = await sample(quality === 'auto' ? (tracking ? 61000 : 6500) : 3200);
        assert.ok(stats.rows.length >= 2);
        const { metrics } = await send('Performance.getMetrics');
        console.log(JSON.stringify({ type: 'performance', view, tracking, quality, ...stats,
          heapUsed: metrics.find(metric => metric.name === 'JSHeapUsedSize')?.value ?? null }));
      }
    }
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(requests.filter(path => /^\/api(?:\/|$)/.test(path)), []);
} finally {
  ws.close();
}
