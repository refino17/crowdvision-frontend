import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { ws, send, run, delay, until, initialize, navigate } from './chrome.mjs';

const views = ['Reset camera', 'Overhead', 'Street level'];
const allCases = ['standard', 'low', 'high', 'ultra', 'auto'].flatMap(preset =>
  (preset === 'standard' ? views : views.slice(0, 1)).flatMap(view =>
    [0, 1].map(enabled => ({ enabled, view, preset }))));

const cases = process.env.PHASE3_CASE
  ? allCases.filter(({ enabled, view, preset }) => `${enabled}:${view}:${preset}` === process.env.PHASE3_CASE)
  : allCases;
assert.ok(cases.length, 'No matching environment benchmark case');
const comparison = process.env.PHASE3_PROCEDURAL === '1' ? '&sedans=0&pedestrians=0&buildings=0' : '';

const errors = [];
ws.addEventListener('message', ({ data }) => {
  const event = JSON.parse(data);
  if (event.method === 'Runtime.exceptionThrown') errors.push(event.params.exceptionDetails.text);
  if (event.method === 'Log.entryAdded' && event.params.entry.level === 'error') {
    errors.push(event.params.entry.text);
  }
  if (event.method === 'Network.responseReceived' && event.params.response.status >= 400) {
    errors.push(`${event.params.response.status} ${event.params.response.url}`);
  }
  if (event.method === 'Network.loadingFailed' && !event.params.canceled) errors.push(event.params.errorText);
});

try {
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Network.enable');
  await send('Performance.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: initialize });
  for (const { enabled, view, preset } of cases) {
    const firstError = errors.length;
    await navigate(`&landscaping=${enabled}&case=${encodeURIComponent(view + preset)}${comparison}`);
    await run(`button(${JSON.stringify(view)}); quality('${preset}');`);
    await until(`document.querySelector('.dt-controls select').value === '${preset}'`);
    assert.equal(await run("Boolean(twin().scene.getObjectByName('Urban landscaping'))"), Boolean(enabled));
    if (enabled && ['high', 'ultra'].includes(preset)) {
      await until(`(() => {
        const plaza = twin().scene.getObjectByName('Urban landscaping').children[1];
        return ['oak', 'poplar', 'shrub', 'bench', 'bin', 'rack'].every(kind => plaza.getObjectByName(kind)?.material.map)
          && !!plaza.children[0].material.normalMap;
      })()`);
      await run("performance.mark('environment-ready')");
    }
    const renderer = await run(`(() => {
      const gl = twin().gl.getContext();
      const extension = gl.getExtension('WEBGL_debug_renderer_info');
      return extension && gl.getParameter(extension.UNMASKED_RENDERER_WEBGL);
    })()`);
    await delay(8000);
    const samples = await run(`new Promise(resolve => {
      let start, last, frames = 0;
      const rows = [];
      function frame(now) {
        start ??= now;
        last ??= now;
        if (now - last >= 1000) {
          const gl = twin().gl;
          const labels = Array.from(document.querySelectorAll('.dt-screen-marker'));
          rows.push({fps: frames * 1000 / (now - last), ms: (now - last) / frames,
            calls: gl.info.render.calls, triangles: gl.info.render.triangles, memory: {...gl.info.memory},
            quality: document.querySelector('.dt-quality-value')?.textContent,
            labels: labels.length, uniqueIds: new Set(labels.map(label => label.dataset.actorId)).size});
          frames = 0;
          last = now;
        }
        frames++;
        if (now - start < 15000) requestAnimationFrame(frame); else resolve(rows);
      }
      requestAnimationFrame(frame);
    })`);
    assert.ok(samples.length >= 10);
    assert.ok(samples.every(row => row.labels === 30 && row.uniqueIds === 30));
    const load = await run(`({
      readyMs: performance.getEntriesByName('environment-ready')[0]?.startTime,
      assets: performance.getEntriesByType('resource')
        .filter(entry => /models\\/environment|textures\\/grass/.test(entry.name))
        .map(entry => [entry.name.split('/').at(-1), Math.round(entry.duration), entry.transferSize]),
    })`);
    if (!enabled) assert.deepEqual(load.assets, []);
    const range = key => [Math.min(...samples.map(row => row[key])), Math.max(...samples.map(row => row[key]))];
    const mean = key => +(samples.reduce((sum, row) => sum + row[key], 0) / samples.length).toFixed(2);
    const { metrics } = await send('Performance.getMetrics');
    console.log(JSON.stringify({
      enabled, view, preset, comparison, renderer, windows: samples.length, fps: mean('fps'), min: +range('fps')[0].toFixed(2),
      ms: mean('ms'), under30: samples.filter(row => row.fps < 30).length, calls: range('calls'),
      triangles: range('triangles'), active: samples.map(row => row.quality).filter((value, i, all) => value !== all[i - 1]),
      memory: samples.at(-1).memory, heap: metrics.find(metric => metric.name === 'JSHeapUsedSize')?.value,
      load, errors: errors.slice(firstError),
    }));
  }
  if (process.env.PHASE3_SMOKE === '1') {
    await run("button('Pause')");
    await until("!!Array.from(document.querySelectorAll('button')).find(b => b.textContent === 'Resume')");
    await delay(200);
    const pausedState = `JSON.stringify({
      positions: twin().scene.children.filter(group => /^(P|C|T)-/.test(group.name))
        .map(group => [group.name, ...group.position.toArray()]),
      counts: [...document.querySelectorAll('.dt-count')].map(node => node.textContent),
    })`;
    const before = await run(pausedState);
    for (const preset of ['ultra', 'low', 'standard', 'high', 'auto']) {
      await run(`quality('${preset}')`);
      await until(`document.querySelector('.dt-controls select').value === '${preset}'`);
      await delay(100);
      assert.equal(await run(pausedState), before);
    }
    const cameraPositions = {};
    for (const view of views) {
      await run(`button(${JSON.stringify(view)})`);
      await delay(450);
      cameraPositions[view] = await run('twin().camera.position.toArray()');
    }
    assert.ok(cameraPositions.Overhead[1] > 70);
    assert.ok(cameraPositions['Street level'][1] < 3);
    await run("button('Reset camera'); quality('high')");
    await delay(500);
    if (process.env.PHASE3_SCREENSHOT) {
      const screenshot = await send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(process.env.PHASE3_SCREENSHOT, Buffer.from(screenshot.data, 'base64'));
    }
    console.log(JSON.stringify({ smoke: 'paused actor poses and counts across five modes', cameraPositions, errors }));
  }
} finally {
  ws.close();
}
