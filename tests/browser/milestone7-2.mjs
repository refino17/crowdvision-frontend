import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { ws, send, run, until, delay, initialize } from './chrome.mjs';

const stage = process.env.CV_M6B1_STAGE;
const directory = process.env.CV_M6B1_CAPTURE;
const origin = `http://127.0.0.1:${process.env.CV_PREVIEW_PORT}`;
const modes = ['original', 'optimized'];
const errors = [];
const api = [];
ws.addEventListener('message', ({ data }) => {
  const { method, params } = JSON.parse(data);
  if (method === 'Runtime.exceptionThrown') errors.push(params.exceptionDetails);
  if (method === 'Network.requestWillBeSent' && new URL(params.request.url).pathname.startsWith('/api/')) api.push(params.request.url);
});
const save = (name, data) => writeFile(`${directory}/${name}.json`, JSON.stringify(data, null, 2));
async function screenshot(name) {
  const clip = await run(`(() => {
    const r=document.querySelector('.dt-viewport').getBoundingClientRect();
    return {x:r.x+scrollX,y:r.y+scrollY,width:r.width,height:r.height,scale:1};
  })()`);
  const result = await send('Page.captureScreenshot', { format: 'png', clip, captureBeyondViewport: true });
  await writeFile(`${directory}/${name}.png`, Buffer.from(result.data, 'base64'));
}

async function load(mode) {
  await send('Page.navigate', { url: `${origin}/digital-twin?presentation=1&performance=1&trackingDebug=1&assets=${mode}` });
  await until("typeof twin==='function' && !!twin() && !!window.__cv72Probe");
  await run("quality('ultra'); document.querySelector('.dt-viewport').scrollIntoView()");
  await until("!!model('C-05') && !!model('P-08') && twin().scene.children.filter(node=>/Office/.test(node.name)).length>=4");
}

try {
  for (const domain of ['Page', 'Runtime', 'Network', 'Performance']) await send(`${domain}.enable`);
  await send('Page.bringToFront');
  await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setEmulatedMedia', { features: [{name:'prefers-reduced-motion', value:'reduce'}] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: initialize });
  await load('original');
  const renderer = await run(`(() => {
    const gl=twin().gl.getContext(), ext=gl.getExtension('WEBGL_debug_renderer_info');
    return {name:gl.getParameter(ext.UNMASKED_RENDERER_WEBGL), extensions:gl.getSupportedExtensions()};
  })()`);
  assert.match(renderer.name, /Intel/i);
  await save('gpu', renderer);
  if (stage === 'asset-probe') {
    const file = '/models/buildings/office-building.glb';
    const variants = [[file, 'plain'], [file+'-optimized.glb', 'meshopt'], ['/experiment/office-building-draco.glb', 'draco']];
    const images = ['diff_1k', 'nor_gl_1k', 'rough_1k'].flatMap(name =>
      ['basis-lz', 'uastc'].map(format => [`/experiment/${name}-${format}.ktx2`, 'texture']));
    const samples = [];
    for (const [url, kind] of [...variants, ...images]) {
      for (let trial=0; trial<3; trial++) {
        const result = await run(`window.__cv72Probe(${JSON.stringify(url)}, ${JSON.stringify(kind)}, twin().gl)`);
        samples.push({ url, kind, trial, ...result });
      }
    }
    assert.deepEqual(samples[0].meshes, samples[3].meshes);
    const network = await run("performance.getEntriesByType('resource').map(e=>({path:new URL(e.name).pathname,transfer:e.transferSize,size:e.encodedBodySize,duration:e.duration}))");
    await save('asset-probe', { samples, network });
  } else if (stage === 'quality-phases') {
    const outcomes = {};
    for (const phase of ['full','actors','architecture','surfaces','shadow','furniture','staged']) {
      const url = `${origin}/digital-twin?presentation=1&performance=1&phase=${phase}`;
      // Each probe uses a fresh JS scene while retiring the previous history entry.
      await run(`location.replace(${JSON.stringify(url)})`);
      await until(`new URLSearchParams(location.search).get('phase')===${JSON.stringify(phase)} &&
        typeof twin==='function' && !!twin() && !!window.__cv72Phases`);
      await run("quality('standard'); document.querySelector('.dt-viewport').scrollIntoView()");
      await until("!!model('C-05') && !!model('P-08')");
      await delay(1800);
      outcomes[phase] = await run(`new Promise(resolve => {
        const frames=[], tasks=[], resources=[];
        const observe=new PerformanceObserver(list=>tasks.push(...list.getEntries().map(({startTime,duration})=>({startTime,duration}))));
        observe.observe({type:'longtask'});
        let start,last,activated=false;
        function sample(now) {
          start??=now;last??=now;
          const {gl}=twin();
          frames.push({at: now-start,ms:now-last,phases:{...window.__cv72Phases},...gl.info.memory});
          last=now;
          if (!activated && now-start>=1800) {
            activated=true;
            resources.push(performance.getEntriesByType('resource').length);
            quality('high');
          }
          if (now-start<6500) requestAnimationFrame(sample);
          else {
            observe.disconnect();
            resolve({frames,tasks,resources:performance.getEntriesByType('resource').slice(resources[0])
              .map(e=>({url:e.name,bytes:e.transferSize,start:e.startTime,end:e.responseEnd}))});
          }
        }
        requestAnimationFrame(sample);
      })`);
      await save('quality-phases', outcomes);
    }
  } else if (stage === 'compare') {
    const views = [['Reset camera','reset'],['Overhead','overhead'],['Street level','street'],['Cinematic','cinematic']];
    const data = {};
    for (const mode of modes) {
      if (mode === 'optimized') {
        await load(mode);
        await until("window.__cv72Loaded.length===3");
      }
      await delay(3800);
      data[mode] = {};
      for (const [button, name] of views) {
        await run(`window.button(${JSON.stringify(button)})`);
        await delay(1200);
        data[mode][name] = await run(`(() => {
          const {camera,gl,scene}=twin();
          return {position:camera.position.toArray(),projection:camera.projectionMatrix.toArray(),dpr:gl.getPixelRatio(),
            resources:{...gl.info.memory},render:{...gl.info.render},
            actors:scene.children.filter(node=>/^[CTP]-[0-9]/.test(node.name)).map(node=>[node.name,node.position.toArray()])};
        })()`);
        await screenshot(`${mode}-${name}`);
      }
    }
    for (const [,name] of views) {
      for (const key of ['position','projection','dpr','actors']) {
        assert.deepEqual(data.original[name][key],data.optimized[name][key]);
      }
    }
    const requests = await run("performance.getEntriesByType('resource').map(e=>new URL(e.name).pathname)");
    const urls = await run("window.__cv72Loaded");
    assert.equal(urls.length, 3);
    for (const url of urls) {
      assert.ok(requests.includes(url+'-optimized.glb'));
      assert.ok(!requests.includes(url));
    }
    await save('matched-scenes', { ...data, loadedOptimized: urls, requests });
  } else {
    throw new Error(`Unknown experiment stage ${stage}`);
  }
  await save('browser-events', { errors, api });
  assert.deepEqual(errors, []);
  assert.deepEqual(api, []);
} finally {
  ws.close();
}
