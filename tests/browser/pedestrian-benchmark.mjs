import { ws, send, run, delay, until, initialize, navigate } from './chrome.mjs';

const scenarios = [[0,1],[1,1],[1,0],[3,1],[3,0]];
const cameras = ['Reset camera', 'Overhead', 'Street level'];
const groupedCases = cameras.flatMap(view => [[view,'standard'], [view,'auto']]);

const resourceStats = `(() => {
  const context=twin().gl.getContext();
  const debug=context.getExtension('WEBGL_debug_renderer_info');
  return {
    renderer: context.getParameter(debug?.UNMASKED_RENDERER_WEBGL ?? context.RENDERER),
    readyMs: performance.now(),
    assets: performance.getEntriesByType('resource')
      .filter(entry=>entry.name.endsWith('.glb') || /basis_transcoder/.test(entry.name))
      .map(({name,duration,transferSize})=>[new URL(name).pathname,Math.round(duration),transferSize]),
  };
})()`;

async function collect(duration) {
  return run(`new Promise(resolve => {
    const totals=window.skinning;
    totals.calls=totals.ms=0;
    let start, last, frames=0;
    const windows=[];
    function frame(t) {
      start ??= t; last ??= t; frames++;
      if (t-last >= 1000) {
        const renderer=twin().gl;
        windows.push({
          fps:(frames-1)*1000/(t-last), ms:(t-last)/(frames-1),
          calls:renderer.info.render.calls, triangles:renderer.info.render.triangles,
          memory:{...renderer.info.memory},
          quality:document.querySelector('.dt-quality-value').textContent,
        });
        last=t; frames=1;
      }
      if (t-start < ${duration}) requestAnimationFrame(frame);
      else resolve({windows, skinning:{...totals}});
    }
    requestAnimationFrame(frame);
  })`);
}

try {
  await send('Page.enable');
  await send('Performance.enable');
  await send('Network.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: initialize + `
    window.walkers = () => twin().scene.children.filter(o=>o.name.startsWith('P-') && mesh(o.name)?.isSkinnedMesh);
    window.vehicleCount = () => twin().scene.children.filter(o=>/^[CT]-/.test(o.name) && model(o.name)).length;
  ` });
  for (const [count, lod] of scenarios) {
    await navigate(`&pedestrians=${count}&pedestrianLod=${lod}`);
    await until(`walkers().length === ${count} && vehicleCount() === 12`);
    const load = await run(resourceStats);
    await run(`(() => {
      const totals=window.skinning={calls:0,ms:0};
      for (const actor of walkers()) {
        const skeleton=mesh(actor.name).skeleton;
        const update=skeleton.update;
        skeleton.update=function () {
          const start=performance.now();
          update.call(this);
          totals.calls++;
          totals.ms+=performance.now()-start;
        };
      }
    })()`);
    const cases = count === 1 && lod === 1
      ? [...groupedCases, ['Reset camera','high'], ['Reset camera','ultra']]
      : groupedCases;
    for (const [view, preset] of cases) {
      await run(`button(${JSON.stringify(view)}); quality(${JSON.stringify(preset)});`);
      if (preset !== 'auto') {
        await until(`document.querySelector('.dt-quality-value')?.textContent === ${JSON.stringify(preset)}`);
      }
      await run("button('Resume')");
      const warmup = preset === 'auto' ? 12000 : 4000;
      await delay(warmup);
      const sustained = count === 1 && lod === 1 && view === 'Reset camera' && preset === 'auto';
      const { windows, skinning } = await collect(sustained ? 62000 : 12000);
      await run("button('Pause')");
      const range = key => [
        Math.min(...windows.map(sample=>sample[key])),
        Math.max(...windows.map(sample=>sample[key])),
      ];
      const mean = key => +(windows.reduce((sum, sample)=>sum+sample[key],0)/windows.length).toFixed(2);
      const { metrics } = await send('Performance.getMetrics');
      console.log(JSON.stringify({
        count, lod: count ? lod : null, view, preset, samples: windows.length,
        fps: mean('fps'), min: +range('fps')[0].toFixed(2), ms: mean('ms'),
        under30: windows.filter(sample=>sample.fps<30).length,
        calls: range('calls'), triangles: range('triangles'), memory: windows.at(-1).memory,
        heap: metrics.find(metric=>metric.name==='JSHeapUsedSize').value,
        active: [...new Set(windows.map(sample=>sample.quality))],
        boneUpdates: skinning.calls, boneUpdateMs: +skinning.ms.toFixed(2),
        boneUpdateUs: skinning.calls ? +(1000*skinning.ms/skinning.calls).toFixed(2) : null,
        load,
      }));
    }
  }
} finally {
  ws.close();
}
