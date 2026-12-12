import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { ws, send, run, until, delay, initialize, navigate } from './chrome.mjs';

const directory = process.env.CV_M6B1_CAPTURE ?? '/tmp/cv-6b1-evidence';
const stage = process.env.CV_M6B1_STAGE ?? 'after';
const original = stage === 'before';
const errors = [];
const api = [];
ws.addEventListener('message', ({ data }) => {
  const { method, params } = JSON.parse(data);
  if (method === 'Runtime.exceptionThrown') errors.push(params.exceptionDetails.text);
  if (method === 'Network.loadingFailed' && !params.canceled) errors.push(params.errorText);
  if (method === 'Network.responseReceived' && params.response.status >= 400) errors.push(params.response.url);
  if (method === 'Network.requestWillBeSent' && /^\/api(?:\/|$)/.test(new URL(params.request.url).pathname)) api.push(params.request.url);
});

async function screenshot(name) {
  const clip = await run(`(() => {
    const { x, y, width, height } = document.querySelector('.dt-viewport').getBoundingClientRect();
    return { x: x + scrollX, y: y + scrollY, width, height, scale: 1 };
  })()`);
  const { data } = await send('Page.captureScreenshot', { format: 'png', clip, captureBeyondViewport: true });
  await writeFile(`${directory}/${name}.png`, Buffer.from(data, 'base64'));
}

async function capture(name) {
  const old = await run("document.querySelector('.dt-tracking-diagnostic pre')?.textContent");
  await run("dispatchEvent(new KeyboardEvent('keydown', { altKey: true, shiftKey: true, code: 'KeyD' }))");
  const snapshot = JSON.parse(await until(`(() => {
    const current = document.querySelector('.dt-tracking-diagnostic pre')?.textContent;
    return current && current !== ${JSON.stringify(old ?? null)} && current;
  })()`));
  await writeFile(`${directory}/${name}.json`, JSON.stringify(snapshot, null, 2));
  await screenshot(name);
  const framebuffer = await run(`(() => {
    let data;
    const click = HTMLAnchorElement.prototype.click;
    try {
      HTMLAnchorElement.prototype.click = function () { data = this.href; };
      button('Save WebGL PNG');
    } finally {
      HTMLAnchorElement.prototype.click = click;
    }
    return data;
  })()`);
  assert.match(framebuffer, /^data:image\/png;base64,/);
  await writeFile(`${directory}/${name}-framebuffer.png`, Buffer.from(framebuffer.split(',')[1], 'base64'));
  // Capture the real browser layers independently using CSS visibility.
  try {
    await run("document.querySelector('.dt-overlay').style.opacity = '0'");
    await delay(100);
    await screenshot(`${name}-webgl`);
    await run("document.querySelector('.dt-overlay').style.opacity = ''; twin().gl.domElement.style.opacity = '0'");
    await delay(100);
    await screenshot(`${name}-overlay`);
  } finally {
    await run("document.querySelector('.dt-overlay').style.opacity = ''; twin().gl.domElement.style.opacity = ''");
  }
  return snapshot;
}

async function forcePose() {
  await run(`(() => {
    const { camera, controls, internal } = twin();
    const store = internal.subscribers[0].store;
    const savedPosition = camera.position.clone(), savedTarget = controls.target.clone();
    let stopRestore;
    const stopForce = internal.subscribe({ current: () => {
      savedPosition.copy(camera.position);
      savedTarget.copy(controls.target);
      camera.position.set(-31, 4, -56);
      controls.target.set(0, 0.8, 0);
      camera.lookAt(controls.target);
    } }, -0.625, store);
    stopRestore = internal.subscribe({ current: () => {
      camera.position.copy(savedPosition);
      controls.target.copy(savedTarget);
      camera.lookAt(controls.target);
    } }, -2, store);
    window.releasePose = () => {
      stopForce();
      stopRestore();
      camera.position.copy(savedPosition);
      controls.target.copy(savedTarget);
      camera.lookAt(controls.target);
    };
  })()`);
}

async function pose(x, y, z) {
  await run(`(() => {
    const { camera, controls } = twin();
    controls.target.set(0, 0.8, 0);
    camera.position.set(${x}, ${y}, ${z});
    controls.update();
  })()`);
  await delay(130);
}

async function mode(expanded, reflected = true) {
  await run(`(() => {
    const url = new URL(location.href);
    url.searchParams.set('environment', '${expanded ? '1' : '0'}');
    url.searchParams.set('reflections', '${reflected ? '1' : '0'}');
    history.replaceState(history.state, '', url);
    dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
  })()`);
  await until(`Boolean(twin().scene.getObjectByName('Expanded district')) === ${expanded}`);
  await delay(600);
}

async function pointer() {
  return run(`(() => {
    const canvas = twin().gl.domElement.getBoundingClientRect();
    return { x: Math.round(canvas.left + canvas.width / 2), y: Math.round(Math.max(0, canvas.top) + 140) };
  })()`);
}

async function drag(button, dx, dy) {
  const { x, y } = await pointer();
  const destination = { x: x + dx, y: y + dy };
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', button, clickCount: 1, x, y });
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', button, buttons: button === 'left' ? 1 : 2, ...destination });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', button, ...destination });
  await delay(500);
}

async function visibleMarkers() {
  return run(`Object.fromEntries(Array.from(document.querySelectorAll('.dt-screen-marker')).map(node => [
    node.dataset.actorId, { box: node.firstElementChild.getBoundingClientRect().width > 0,
      label: node.lastElementChild.getClientRects().length > 0 && getComputedStyle(node.lastElementChild).visibility === 'visible' }
  ]))`);
}

async function sample(duration) {
  return run(`new Promise(resolve => {
    let start, previous, frames = 0;
    const rows = [];
    function tick(now) {
      start ??= now;
      previous ??= now;
      const elapsed = now - previous;
      if (elapsed >= 1000) {
        const { render } = twin().gl.info;
        rows.push({ fps: frames * 1000 / elapsed, frameMs: elapsed / frames, calls: render.calls,
          triangles: render.triangles, quality: document.querySelector('.dt-quality-value').textContent });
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

async function framePhaseCosts() {
  await run(`(() => {
    const { internal } = twin();
    const store = internal.subscribers[0].store;
    const phases = [[-0.76, -0.74], [-0.51, -0.49]];
    const costs = phases.map(() => ({ frames: 0, elapsed: 0 }));
    const remove = phases.flatMap(([start, end], i) => {
      let clock;
      return [
        internal.subscribe({ current: () => { clock = performance.now(); } }, start, store),
        internal.subscribe({ current: () => {
          costs[i].elapsed += performance.now() - clock;
          costs[i].frames++;
        } }, end, store),
      ];
    });
    window.stopPhaseCosts = () => { remove.forEach(stop => stop()); return costs; };
  })()`);
}

async function performanceChecks() {
  await navigate('&environment=1');
  await until("!!model('P-08') && !!model('C-05') && document.querySelector('.dt-quality-value').textContent !== '—'");
  const gpu = await run(`(() => {
    const context = twin().gl.getContext();
    const debug = context.getExtension('WEBGL_debug_renderer_info');
    return debug && context.getParameter(debug.UNMASKED_RENDERER_WEBGL);
  })()`);
  assert.match(gpu, /Intel/i);
  assert.ok(await run("[...document.querySelectorAll('.dt-controls button')].some(b => b.textContent === 'Pause')"));
  for (const [view, baseline] of [['Reset camera', 53.46], ['Overhead', 48.03], ['Street level', 59.41]]) {
    await run(`button('${view}'); document.querySelector('.dt-viewport').scrollIntoView()`);
    await delay(2400);
    await framePhaseCosts();
    const measurement = await sample(61500);
    const [collision, actorFrame] = await run('stopPhaseCosts()');
    assert.ok(measurement.rows.length >= 60);
    assert.equal(await run("document.querySelectorAll('.dt-overlay [data-actor-id]').length"), 30);
    const mean = measurement.rows.reduce((sum, row) => sum + row.fps, 0) / measurement.rows.length;
    console.log(JSON.stringify({ kind: 'auto', view, gpu, baseline, mean,
      minimum: Math.min(...measurement.rows.map(row => row.fps)),
      below30: measurement.rows.filter(row => row.fps < 30).length,
      phaseMs: { camera: collision.elapsed / collision.frames, actorFrame: actorFrame.elapsed / actorFrame.frames },
      ...measurement }));
  }
}

async function renderedOcclusion() {
  return run(`(() => {
    const { camera, raycaster, scene, size } = twin();
    const district = scene.getObjectByName('Expanded district');
    const point = camera.position.clone();
    const samples = [];
    for (const id of ['P-04', 'P-17', 'C-03']) {
      const node = actor(id);
      const [w, h, d] = model(id).userData.trackingBounds;
      let left = Infinity, right = -Infinity, bottom = Infinity, top = -Infinity;
      for (const x of [-w / 2, w / 2]) for (const y of [0, h]) for (const z of [-d / 2, d / 2]) {
        point.set(x, y, z).applyMatrix4(node.matrixWorld).project(camera);
        left = Math.min(left, point.x); right = Math.max(right, point.x);
        bottom = Math.min(bottom, point.y); top = Math.max(top, point.y);
      }
      const hits = [];
      for (const u of [.05, .2, .35, .5, .65, .8, .95]) for (const v of [.05, .2, .35, .5, .65, .8, .95]) {
        const x = left + (right - left) * u, y = bottom + (top - bottom) * v;
        raycaster.setFromCamera({ x, y }, camera);
        const actorHit = raycaster.intersectObject(node, true)[0];
        if (!actorHit) continue;
        const buildingHit = raycaster.intersectObject(district, true)[0];
        hits.push({ x: (x + 1) * size.width / 2, y: (1 - y) * size.height / 2,
          actorDistance: actorHit.distance, districtDistance: buildingHit?.distance ?? null,
          districtSector: buildingHit?.object.parent.name ?? null });
      }
      samples.push({ id, hits });
    }
    return samples;
  })()`);
}

function ownership(snapshot) {
  assert.equal(snapshot.actorMarkers, 30);
  assert.deepEqual(snapshot.duplicateIds, []);
  assert.deepEqual(snapshot.duplicateSimulationIds, []);
  assert.equal(snapshot.actors.filter(actor => actor.id.startsWith('P-')).length, 18);
  assert.equal(snapshot.actors.filter(actor => /^[CT]-/.test(actor.id)).length, 12);
  assert.ok(snapshot.actors.every(actor => actor.sceneInstances === 1 && actor.markerOwners === 1));
}

async function navigationChecks() {
  await run("releasePose(); button('Overhead')");
  await delay(350);
  const recovered = await capture('08-visibility-recovery');
  assert.equal(recovered.tick, 0);
  ownership(recovered);
  const visible = await visibleMarkers();
  assert.ok(['P-04', 'P-17'].every(id => visible[id].box && visible[id].label));
  await framePhaseCosts();
  await pose(-31, 40, -54.45);
  await pose(-31, 4, -54.45);
  const approach = await run('twin().camera.position.toArray()');
  assert.ok(Math.abs(approach[2] + 54.45) < 0.01, JSON.stringify(approach));
  await send('Input.dispatchMouseEvent', { type: 'mouseWheel', ...await pointer(), deltaY: 650, deltaX: 0 });
  await delay(500);
  const blocked = await capture('03-camera-collision-prevention');
  assert.ok(blocked.camera.position[2] < approach[2] && blocked.camera.position[2] > -55.1,
    JSON.stringify({ approach, blocked: blocked.camera.position }));
  await pose(-31, 4, -82);
  assert.ok(await run('twin().camera.position.z > -55.1'), 'single large move across the solid');
  const [navigationCost] = await run('stopPhaseCosts()');

  await mode(false);
  await pose(-31, 4, -56);
  assert.ok(await run('Math.abs(twin().camera.position.z + 56) < 0.001'));
  await mode(true);
  const displaced = await run('twin().camera.position.toArray()');
  assert.ok(displaced[2] > -55.1 && displaced[2] < -54.8, JSON.stringify(displaced));

  await run("button('Overhead')");
  await delay(250);
  await pose(-26.5, 40, -51);
  await pose(-26.5, 4, -51);
  const partial = await capture('07-partial-visibility');
  const partialBox = partial.actors.find(actor => actor.id === 'C-08').markers[0].box;
  await mode(false);
  const clear = await capture('07-partial-visibility-approved');
  const clearBox = clear.actors.find(actor => actor.id === 'C-08').markers[0].box;
  assert.deepEqual(partial.camera.position, clear.camera.position);
  assert.ok(partialBox && clearBox && partialBox[2] * partialBox[3] < clearBox[2] * clearBox[3],
    JSON.stringify({ partialBox, clearBox }));
  await mode(true);
  for (const [view, name] of [['Reset camera', '04-reset'], ['Overhead', '05-overhead'], ['Street level', '06-street']]) {
    await run(`button('${view}')`);
    await delay(400);
    await mode(false);
    await screenshot(`${name}-approved`);
    await mode(true, false);
    await screenshot(`${name}-reflections-off`);
    await mode(true);
    await screenshot(`${name}-ultra`);
  }
  await run("button('Overhead')");
  for (const qualityName of ['low', 'standard', 'high', 'ultra', 'auto']) {
    await run(`quality('${qualityName}')`);
    await until(`document.querySelector('.dt-controls select').value === '${qualityName}'`);
    if (qualityName !== 'auto') await until(`document.querySelector('.dt-quality-value').textContent === '${qualityName}'`);
  }
  const start = await run('twin().camera.position.toArray()');
  await drag('left', 90, 30);
  assert.notDeepEqual(await run('twin().camera.position.toArray()'), start);
  const target = await run('twin().controls.target.toArray()');
  await drag('right', 60, 15);
  assert.notDeepEqual(await run('twin().controls.target.toArray()'), target);
  console.log(JSON.stringify({ approach, blocked: blocked.camera.position, displaced, partialBox, clearBox,
    navigationPhaseMs: navigationCost.elapsed / navigationCost.frames, controls: 'orbit, pan and wheel' }));
}

try {
  for (const domain of ['Page', 'Runtime', 'Network']) await send(`${domain}.enable`);
  await send('Page.bringToFront');
  await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
  if (stage === 'performance') {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: initialize });
    await performanceChecks();
  } else {
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: initialize });
    await navigate('&trackingDebug=1&environment=1');
    await run("quality('ultra'); document.querySelector('.dt-viewport').scrollIntoView()");
    await until("!!model('P-08') && !!model('C-05') && document.querySelector('.dt-quality-value').textContent === 'ultra'");
    await delay(1200);
    if (original) await pose(-31, 4, -56);
    else await forcePose();
    await delay(500);
    const name = original ? '01-original-occlusion-defect' : '02-fixed-forced-camera-pose';
    const snapshot = await capture(name);
    assert.equal(snapshot.tick, 0);
    assert.ok(snapshot.camera.position.every((value, i) => Math.abs(value - [-31, 4, -56][i]) < 0.001));
    assert.match(snapshot.renderer.gpu, /Intel/i);
    ownership(snapshot);
    const displayed = await visibleMarkers();
    const rays = await renderedOcclusion();
    for (const { id, hits } of rays) {
      assert.ok(hits.length > 0, id);
      assert.ok(hits.every(hit => hit.districtDistance !== null && hit.districtDistance < hit.actorDistance), id);
      const expected = original && id !== 'C-03';
      assert.deepEqual(displayed[id], { box: expected, label: expected }, id);
    }
    await writeFile(`${directory}/${name}-rays.json`, JSON.stringify({ displayed, rays }, null, 2));
    console.log(JSON.stringify({ camera: snapshot.camera, gpu: snapshot.renderer.gpu,
      hits: rays.map(({ id, hits }) => ({ id, count: hits.length, displayed: displayed[id] })), errors, api }));
    if (!original) await navigationChecks();
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(api, []);
} finally {
  ws.close();
}
