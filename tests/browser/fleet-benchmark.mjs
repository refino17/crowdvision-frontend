import { ws, send, run, delay, until, initialize, navigate } from './chrome.mjs';

const mode = process.argv[2] || 'full';
const views = ['reset', 'Overhead', 'Street level'];
const cases = mode === 'matched'
  ? [
    ['reset', 'standard', true, 0],
    ['reset', 'standard', true, 1],
    ...views.map(view => [view, 'standard', true, 3]),
  ]
  : views.flatMap(view => [
    [view, 'standard', true],
    [view, 'standard', false],
    [view, 'auto', true],
    [view, 'auto', false],
    [view, 'high', true],
    [view, 'ultra', true],
  ]);

try {
  await send('Page.enable');
  await send('Performance.enable');
  await send('Network.enable');
  await send('Network.setCacheDisabled',{cacheDisabled:true});
  await send('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false});
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
  await send('Page.addScriptToEvaluateOnNewDocument',{source:initialize});
  let previous;
  for (const [view, preset, tracking, sedans] of cases) {
    const expected = sedans ?? 12;
    if (previous !== expected) {
      await navigate('&pedestrians=0&run='+Math.random()+(sedans === undefined ? '' : '&sedans='+sedans));
      if (expected) await until(`twin()?.scene.children.filter(o=>o.children.some(c=>c.userData.trackingBounds)).length === ${expected}`);
      if (expected) await run("performance.mark('fleet-ready')");
      previous = expected;
    }
    const cameraButton = view === 'reset' ? 'Reset camera' : view;
    await run(`button(${JSON.stringify(cameraButton)})`);
    if (Boolean(await run("document.querySelector('button[aria-pressed]')?.getAttribute('aria-pressed') === 'true'")) !== tracking) {
      await run("button('Tracking overlays')");
    }
    await run(`quality(${JSON.stringify(preset)})`);
    const load = await run(`(() => ({
      renderer: (() => {const gl=twin().gl.getContext();return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL);})(),
      ready:performance.getEntriesByName('fleet-ready')[0]?.startTime,
      assets:performance.getEntriesByType('resource').filter(e=>e.name.endsWith('.glb')).map(e=>[e.name.split('/').at(-1),Math.round(e.duration),e.transferSize]),
    }))()`);
    const trackingWithAuto = preset === 'auto' && tracking;
    await delay(trackingWithAuto ? 15000 : 5000);
    const sustained = view === 'reset' && trackingWithAuto;
    const duration = mode === 'matched' ? 14000 : sustained ? 62000 : 15000;
    const samples = await run(`new Promise(resolve=>{
      let start, last, frames=0; const out=[];
      function frame(t){
        start??=t; last??=t; frames++;
        if(t-last>=1000){
          const gl=twin().gl;
          out.push({fps:(frames-1)*1000/(t-last),ms:(t-last)/(frames-1),calls:gl.info.render.calls,triangles:gl.info.render.triangles,
          memory:{...gl.info.memory},quality:document.querySelector('.dt-quality-value')?.textContent});
          frames=1;last=t;
        }
        if(t-start<${duration}) requestAnimationFrame(frame);else resolve(out);
      }
      requestAnimationFrame(frame);
    })`);
    const mean = key => +(samples.reduce((sum,row)=>sum+row[key],0)/samples.length).toFixed(2);
    const range = key => [Math.min(...samples.map(row=>row[key])),Math.max(...samples.map(row=>row[key]))];
    const { metrics } = await send('Performance.getMetrics');
    const heap = metrics.find(metric => metric.name === 'JSHeapUsedSize').value;
    console.log(JSON.stringify({
      view, preset, tracking, sedans: sedans ?? 'fleet', samples: samples.length,
      fps: mean('fps'), min: +range('fps')[0].toFixed(2),
      under30: samples.filter(window => window.fps < 30).length, ms: mean('ms'),
      calls: range('calls'), triangles: range('triangles'),
      memory: samples.at(-1).memory, heap,
      active: [...new Set(samples.map(sample => sample.quality))], load,
    }));
  }
} finally { ws.close(); }
