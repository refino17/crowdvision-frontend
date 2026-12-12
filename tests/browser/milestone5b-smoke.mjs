import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { ws, send, run, until, delay, initialize, navigate } from './chrome.mjs';

const errors = [];
ws.addEventListener('message', ({ data }) => {
  const event = JSON.parse(data);
  if (event.method === 'Runtime.exceptionThrown') errors.push(event.params.exceptionDetails.text);
  if (event.method === 'Network.loadingFailed' && !event.params.canceled) errors.push(event.params.errorText);
  if (event.method === 'Network.responseReceived' && event.params.response.status >= 400) {
    errors.push(`${event.params.response.status} ${event.params.response.url}`);
  }
});

async function capture(stage) {
  if (!process.env.PHASE5B_CAPTURE) return;
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  await writeFile(`${process.env.PHASE5B_CAPTURE}-${stage}.png`, Buffer.from(data, 'base64'));
}

function check(sample) {
  assert.equal(sample.count, 30);
  assert.equal(sample.unique, 30);
  assert.ok(sample.tags.length > 0);
  assert.deepEqual(sample.errors, []);
}

try {
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: initialize + `
    window.walk = () => !!twin().scene.getObjectByName('pedestrian:x:walk')?.visible;
    window.skinCount = () => twin().scene.children.filter(o=>o.name.startsWith('P-') && mesh(o.name)?.isSkinnedMesh).length;
    window.bone = () => mesh('P-09').skeleton.getBoneByName('thigh_L').quaternion.toArray();
    window.overlaySample = () => {
      const overlay = document.querySelector('.dt-overlay');
      const area = overlay.getBoundingClientRect();
      const markers = [...overlay.querySelectorAll('[data-actor-id]')];
      const signaled = [];
      const errors = [];
      for (const marker of markers) {
        const id = marker.dataset.actorId;
        if (marker.querySelectorAll('span').length !== 1) errors.push(id + ' ownership');
        if (marker.style.display !== 'block') continue;
        if (!actor(id)?.visible) errors.push(id + ' stale');
        const [box, tag] = marker.children;
        if (getComputedStyle(tag).visibility !== 'visible') continue;
        const rect = tag.getBoundingClientRect();
        if (tag.textContent !== id || getComputedStyle(tag).transform !== 'none') errors.push(id + ' label');
        if (rect.left < area.left - 0.25 || rect.right > area.right + 0.25 ||
          rect.top < area.top - 0.25 || rect.bottom > area.bottom + 0.25) errors.push(id + ' clipped');
        if (signaled.some(({rect: other}) => Math.min(rect.right,other.right)-Math.max(rect.left,other.left) > 0.1 &&
          Math.min(rect.bottom,other.bottom)-Math.max(rect.top,other.top) > 0.1)) errors.push(id + ' overlap');
        const border = box.getBoundingClientRect();
        if (rect.right < border.left - 1 || rect.left > border.right + 1 ||
          rect.bottom < border.top - 1 || rect.top > border.bottom + 1) errors.push(id + ' detached');
        signaled.push({ id, rect });
      }
      return { count: markers.length, unique: new Set(markers.map(marker => marker.dataset.actorId)).size,
        tags: signaled.map(entry => entry.id), errors };
    };
  ` });
  await navigate('&pedestrianBehavior=1&trackingDebug=1' + (process.env.PHASE5B_SCENARIO ?? ''));
  await run("quality('high'); button('Street level')");
  await until("skinCount() === 18 && actor('P-10').position.x < -5.19");
  const gpu = await run(`(() => {
    const gl = twin().gl.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
    return info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
  })()`);
  assert.equal(await run("document.body.textContent.includes('Vehicles follow traffic signals')"), true);
  assert.equal(await run('walk()'), false);
  const waiting = await run("actor('P-09').position.x");
  assert.ok(Math.abs(waiting - 5.2) < 1e-6);
  await capture('waiting');
  const pausedBone = await run('bone()');
  await delay(250);
  assert.deepEqual(await run('bone()'), pausedBone);
  const street = await run('overlaySample()');
  check(street);
  console.log(JSON.stringify({ stage: 'waiting', gpu, waiting, street }));
  await run("button('Resume')");
  await delay(1300);
  assert.equal(await run("actor('P-09').position.x"), waiting);
  await until("walk() && actor('P-09').position.x < 3.4");
  await run("button('Pause'); button('Overhead')");
  await delay(250);
  assert.notDeepEqual(await run('bone()'), pausedBone);
  const crossing = await run("actor('P-09').position.x");
  assert.ok(crossing < 3.4 && crossing > -5.2);
  const overhead = await run('overlaySample()');
  check(overhead);
  await capture('crossing');
  await run("button('Capture overlay state')");
  await until("!!document.querySelector('.dt-tracking-diagnostic pre')");
  const diagnostic = await run("JSON.parse(document.querySelector('.dt-tracking-diagnostic pre').textContent)");
  assert.equal(diagnostic.actorMarkers, 30);
  assert.deepEqual(diagnostic.duplicateIds, []);
  assert.ok(diagnostic.actors.every(actor => actor.transform === 'none'));
  await run("quality('standard'); button('Reset camera')");
  await delay(450);
  assert.equal(await run("actor('P-09').position.x"), crossing);
  const reset = await run('overlaySample()');
  check(reset);
  await run("button('Resume')");
  const rows = await run(`new Promise(resolve => {
    let start, last, frames = 0;
    const rows = [];
    function frame(now) {
      start ??= now;
      last ??= now;
      if (now - last >= 1000) {
        const { render, memory } = twin().gl.info;
        rows.push({ fps: frames * 1000 / (now-last), ms: (now-last)/frames, calls: render.calls,
          triangles: render.triangles, memory: {...memory}, overlay: overlaySample() });
        last = now;
        frames = 0;
      }
      frames++;
      if (now-start < 14000) requestAnimationFrame(frame); else resolve(rows);
    }
    requestAnimationFrame(frame);
  })`);
  assert.ok(rows.length >= 11);
  rows.forEach(row => check(row.overlay));
  assert.deepEqual(errors, []);
  const mean = key => rows.reduce((sum, row) => sum + row[key], 0) / rows.length;
  const range = key => [Math.min(...rows.map(row => row[key])), Math.max(...rows.map(row => row[key]))];
  console.log(JSON.stringify({
    stage: 'moving', crossing, overhead, reset, windows: rows.length, meanFPS: mean('fps'), minFPS: range('fps')[0],
    under30: rows.filter(row => row.fps < 30).length, meanFrameMs: mean('ms'), calls: range('calls'),
    triangles: range('triangles'), memory: rows.at(-1).memory, errors,
  }));
} finally {
  ws.close();
}
