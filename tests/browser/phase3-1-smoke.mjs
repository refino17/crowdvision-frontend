import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { ws, send, run, delay, until, initialize, navigate } from './chrome.mjs';

const errors = [];
const named = ['C-12', 'C-04', 'T-06', 'P-02', 'P-04', 'P-14'];
ws.addEventListener('message', ({ data }) => {
  const event = JSON.parse(data);
  if (event.method === 'Runtime.exceptionThrown') errors.push(event.params.exceptionDetails.text);
  if (event.method === 'Network.loadingFailed' && !event.params.canceled) errors.push(event.params.errorText);
  if (event.method === 'Network.responseReceived' && event.params.response.status >= 400) {
    errors.push(`${event.params.response.status} ${event.params.response.url}`);
  }
});

try {
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: initialize + `
    window.walkerIds = () => twin().scene.children.filter(o=>o.name.startsWith('P-') && mesh(o.name)?.isSkinnedMesh)
      .map(o=>o.name);
    window.pose = () => JSON.stringify({
      actors: twin().scene.children.filter(o=>/^[PCT]-/.test(o.name)).map(o=>[o.name,o.position.x,o.position.z]),
      counts: [...document.querySelectorAll('.dt-count strong')].map(count=>count.textContent),
    });
    window.inspectMarkers = () => {
      const overlay = document.querySelector('.dt-overlay');
      const canvas = twin().gl.domElement.getBoundingClientRect();
      const area = overlay.getBoundingClientRect();
      const markers = [...overlay.querySelectorAll('.dt-screen-marker')];
      const labels = [];
      let visible = 0, errors = [];
      for (const marker of markers) {
        const id = marker.dataset.actorId;
        const [box, tag] = marker.children;
        if (tag.textContent !== id || marker.querySelectorAll('span').length !== 1) errors.push(id + ' ownership');
        if (marker.style.display !== 'block') continue;
        visible++;
        if (!actor(id)?.visible) errors.push(id + ' stale marker');
        const within = rect => rect.left >= canvas.left - 1 && rect.top >= canvas.top - 1 &&
          rect.right <= canvas.right + 1 && rect.bottom <= canvas.bottom + 1;
        if (!within(box.getBoundingClientRect())) errors.push(id + ' box outside viewport');
        if (getComputedStyle(tag).visibility !== 'visible') continue;
        const rect = tag.getBoundingClientRect();
        if (!within(rect)) errors.push(id + ' tag outside viewport');
        if (Number(getComputedStyle(tag).zIndex) <= (Number(getComputedStyle(box).zIndex) || 0)) errors.push(id + ' tag below box');
        if (labels.some(other=>Math.min(rect.right,other.right)-Math.max(rect.left,other.left) > 0.1 &&
          Math.min(rect.bottom,other.bottom)-Math.max(rect.top,other.top) > 0.1)) errors.push(id + ' overlapping tags');
        labels.push(rect);
      }
      if (Math.abs(canvas.top-area.top) > 1 || Math.abs(canvas.left-area.left) > 1) errors.push('overlay origin');
      return {ids: markers.map(marker=>marker.dataset.actorId), visible, tags: labels.length, errors};
    };
  ` });
  const scenario = process.env.PHASE31_SCENARIO ?? '&buildings=0&sedans=3';
  await navigate('&landscaping=1' + scenario);
  const gpu = await run(`(() => {
    const gl = twin().gl.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
    return info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
  })()`);
  console.log(JSON.stringify({ gpu, scenario }));
  await run("quality('standard')");
  await until('walkerIds().length === 6');
  await delay(200);
  const paused = await run('pose()');
  console.log(JSON.stringify({ stage: 'Standard', walkers: await run('walkerIds()') }));
  for (const preset of ['high', 'ultra']) {
    await run(`quality('${preset}')`);
    await until('walkerIds().length === 18');
    assert.equal(await run('pose()'), paused);
    await until("twin().scene.getObjectByName('oak')?.material.map && twin().scene.getObjectByName('Urban landscaping').children[0].children[0].material.normalMap");
    const environment = await run(`(() => {
      const plaza = twin().scene.getObjectByName('Urban landscaping').children[0];
      const terrain = plaza.children[0], oak = plaza.getObjectByName('oak');
      const vertices = oak.geometry.getAttribute('position'), matrix = oak.matrixWorld.clone(), instance = matrix.clone();
      const point = oak.position.clone();
      oak.getMatrixAt(0, instance);
      matrix.multiply(instance);
      let lowest = Infinity;
      for (let i = 0; i < vertices.count; i++) lowest = Math.min(lowest, point.fromBufferAttribute(vertices, i).applyMatrix4(matrix).y);
      return { groundDifference: lowest-terrain.position.y, grassTint: terrain.material.color.toArray() };
    })()`);
    assert.ok(Math.abs(environment.groundDifference) < 1e-5);
    assert.ok(environment.grassTint[1] > environment.grassTint[0]);
    for (const view of ['Reset camera', 'Overhead', 'Street level']) {
      await run(`button(${JSON.stringify(view)})`);
      await delay(250);
      const camera = await run('twin().camera.position.toArray()');
      const marker = await run('inspectMarkers()');
      assert.equal(marker.ids.length, 30);
      assert.equal(new Set(marker.ids).size, 30);
      assert.ok(named.every(id => marker.ids.includes(id)));
      assert.ok(marker.visible > 0, view);
      assert.deepEqual(marker.errors, []);
      console.log(JSON.stringify({ stage: preset, view, camera, walkers: 18, visible: marker.visible, labels: marker.tags, environment }));
    }
    if (preset === 'high' && process.env.PHASE31_SCREENSHOT) {
      await run(`(() => {
        const { camera, controls } = twin();
        camera.position.set(-37, 9, -4);
        controls.target.set(-27, 1.1, -17);
        controls.update();
      })()`);
      await delay(350);
      const screenshot = await send('Page.captureScreenshot', { format: 'png' });
      await writeFile(process.env.PHASE31_SCREENSHOT, Buffer.from(screenshot.data, 'base64'));
    }
  }
  await run("button('Reset camera'); quality('low')");
  await until('walkerIds().length === 6');
  assert.equal(await run('pose()'), paused);
  await delay(350);
  const mouse = await run(`(() => {
    const rect = twin().gl.domElement.getBoundingClientRect();
    return { x: Math.round(rect.left + rect.width / 2), y: Math.round(rect.top + rect.height / 2) };
  })()`);
  const position = () => run('twin().camera.position.toArray()');
  const drag = async (button, buttons) => {
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...mouse, button, buttons, clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: mouse.x + 45, y: mouse.y + 15, button, buttons });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: mouse.x + 45, y: mouse.y + 15, button, clickCount: 1 });
    await delay(300);
  };
  const beforeOrbit = await position();
  await drag('left', 1);
  assert.notDeepEqual(await position(), beforeOrbit);
  const beforePan = await run('twin().controls.target.toArray()');
  await drag('right', 2);
  assert.notDeepEqual(await run('twin().controls.target.toArray()'), beforePan);
  const beforeZoom = await position();
  await send('Input.dispatchMouseEvent', { type: 'mouseWheel', ...mouse, deltaY: -120, deltaX: 0 });
  await delay(300);
  assert.notDeepEqual(await position(), beforeZoom);
  console.log(JSON.stringify({ stage: 'Low', controls: ['orbit', 'pan', 'zoom'], walkers: 6 }));
  await run("button('Reset camera'); button('Tracking overlays')");
  await until("!document.querySelector('.dt-overlay')");
  await run("button('Tracking overlays'); quality('auto'); button('Resume')");
  const frames = await run(`new Promise(resolve => {
    let previous, total = 0, frames = 0;
    const errors = [];
    function frame(now) {
      if (previous !== undefined) total += now - previous;
      previous = now;
      if (frames++ % 10 === 0) {
        const data = inspectMarkers();
        if (data.ids.length !== 30 || new Set(data.ids).size !== 30 || data.errors.length) errors.push(data.errors);
      }
      if (total < 5000) requestAnimationFrame(frame);
      else resolve({ fps: (frames-1) * 1000 / total, frames, errors });
    }
    requestAnimationFrame(frame);
  })`);
  assert.deepEqual(frames.errors, []);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ stage: 'Auto tracking smoke', frames, quality: await run("document.querySelector('.dt-quality-value').textContent") }));
  await run(`(() => {
    const url = new URL(location.href);
    url.searchParams.set('environment', '0');
    history.pushState(history.state, '', url);
    dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
  })()`);
  await until("!twin().scene.getObjectByName('Urban landscaping') && walkerIds().length === 6");
  console.log(JSON.stringify({ stage: 'Phase 2 comparison', walkers: 6 }));
} finally {
  ws.close();
}
