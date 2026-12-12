import assert from 'node:assert/strict';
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

try {
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: initialize + `
    window.indication = (axis, lamp) => !!twin().scene.getObjectByName('vehicle:' + axis + ':' + lamp)?.visible;
    window.vehiclePose = () => [actor('C-03').position.x, actor('T-01').position.x, indication('x', 'red')];
    window.ready = () => twin().scene.children.filter(o=> /^[CT]-/.test(o.name) && model(o.name)).length === 12;
  ` });
  await navigate('&trafficBehavior=1');
  await run("quality('standard')");
  await until("ready() && indication('x', 'red') && !!twin().scene.getObjectByName('Urban landscaping').children[0].children[0].material.map");
  const gpu = await run(`(() => {
    const gl = twin().gl.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
    return info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
  })()`);
  assert.equal(await run("document.body.textContent.includes('Vehicles follow traffic signals')"), true);
  await run("button('Resume')");
  await until("actor('C-03').position.x <= 9.88 && actor('T-01').visible && actor('T-01').position.x < 14.91 && indication('x', 'red')");
  const stopped = await run('vehiclePose()');
  await delay(450);
  const stationary = await run('vehiclePose()');
  console.log(JSON.stringify({ stage: 'red queue', stopped, stationary }));
  for (let i = 0; i < 2; i++) assert.ok(Math.abs(stopped[i] - stationary[i]) < 0.04);
  assert.ok(Math.abs(stationary[0] - 9.875) < 0.015);
  assert.ok(stationary[1] - stationary[0] - (5 + 2.8) / 2 >= 1.1 - 1e-6);

  await run("button('Pause')");
  await delay(150);
  const paused = await run('vehiclePose()');
  await run("quality('low'); button('Overhead')");
  await delay(300);
  assert.deepEqual(await run('vehiclePose()'), paused);
  await run("quality('standard'); button('Reset camera'); button('Resume')");
  const sample = await run(`new Promise(resolve => {
    const rows = [];
    const markerCount = () => new Set([...document.querySelectorAll('[data-actor-id]')].map(node => node.dataset.actorId)).size;
    let start, last, frames = 0, greenPose;
    function frame(now) {
      start ??= now;
      last ??= now;
      if (!greenPose && indication('x', 'green')) greenPose = vehiclePose();
      if (now - last >= 1000) {
        const {render, memory} = twin().gl.info;
        rows.push({fps: frames * 1000 / (now - last), ms: (now - last) / frames,
          calls: render.calls, triangles: render.triangles, memory: {...memory}, ids: markerCount()});
        last = now;
        frames = 0;
      }
      frames++;
      if (now - start < 16000) requestAnimationFrame(frame);
      else resolve({rows, greenPose, end: vehiclePose()});
    }
    requestAnimationFrame(frame);
  })`);
  assert.ok(sample.rows.length >= 12);
  assert.ok(sample.rows.every(row => row.ids === 30));
  assert.ok(sample.greenPose, 'X green appeared within the sample');
  assert.ok(Math.abs(sample.greenPose[0] - 9.875) < 0.05);
  assert.ok(sample.end[0] < sample.greenPose[0] - 2);
  assert.ok(sample.end[1] < sample.greenPose[1] - 1);
  assert.deepEqual(errors, []);
  const mean = key => sample.rows.reduce((sum, row) => sum + row[key], 0) / sample.rows.length;
  const points = key => sample.rows.map(row => row[key]);
  const range = key => [Math.min(...points(key)), Math.max(...points(key))];
  console.log(JSON.stringify({
    gpu, preset: 'standard', stationary, sampleSeconds: 16, windows: sample.rows.length, meanFPS: mean('fps'),
    minimumFPS: range('fps')[0], under30: sample.rows.filter(row => row.fps < 30).length,
    meanFrameMs: mean('ms'), calls: range('calls'), triangles: range('triangles'),
    memory: sample.rows.at(-1).memory, greenPose: sample.greenPose, end: sample.end, errors,
  }));
} finally {
  ws.close();
}
