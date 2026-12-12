import assert from 'node:assert/strict';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { ws, send, run, until, delay, initialize } from './chrome.mjs';

const prefix = `http://127.0.0.1:${process.env.CV_PREVIEW_PORT ?? '4412'}`;
const stage = process.env.CV_M6B1_STAGE;
const fixture = '/tests/browser/milestone7-1.html';
const query = '?mount=1&presentation=1&performance=1';
let outstanding = new Set(), maxOutstanding = 0, api = [], errors = [], caches = [], assets = new Map();
ws.addEventListener('message', ({ data }) => {
  const { method, params } = JSON.parse(data);
  if (method === 'Network.requestWillBeSent') {
    outstanding.add(params.requestId);
    maxOutstanding = Math.max(maxOutstanding, outstanding.size);
    const pathname = new URL(params.request.url).pathname;
    if (/^\/api\b/.test(pathname)) api.push(pathname);
    if (/^\/models\//.test(pathname)) assets.set(pathname, (assets.get(pathname) ?? 0) + 1);
  }
  if (method === 'Network.loadingFinished' || method === 'Network.loadingFailed') outstanding.delete(params.requestId);
  if (method === 'Runtime.exceptionThrown') errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
  if (method === 'Page.backForwardCacheNotUsed') caches.push(params.notRestoredExplanations);
});

const probe = `
  window.m71 = { created:0, contexts:[], pageEvents:[], disposals:{} };
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...args) {
    const context = getContext.call(this, type, ...args);
    if (type.startsWith('webgl') && context && !m71.contexts.some(entry => entry.deref() === context)) {
      m71.created++;
      m71.contexts.push(new WeakRef(context));
    }
    return context;
  };
  for (const name of ['pageshow','pagehide']) addEventListener(name, e => {
    m71.pageEvents.push({ name, persisted:e.persisted });
    try { sessionStorage.setItem('m71-'+name, JSON.stringify({path:location.pathname,persisted:e.persisted})); } catch { /* storage optional */ }
  });
`;

function machine() {
  const memory = readFileSync('/proc/meminfo', 'utf8');
  const value = key => Number(memory.match(new RegExp('^'+key+':\\s+(\\d+)', 'm'))?.[1] ?? 0) / 1024;
  let chromePss = 0, measured = 0;
  for (const name of readdirSync('/proc')) {
    if (!/^\d+$/.test(name)) continue;
    try {
      if (readFileSync(`/proc/${name}/comm`, 'utf8').trim() !== 'chrome') continue;
      const row = readFileSync(`/proc/${name}/smaps_rollup`, 'utf8').match(/^Pss:\s+(\d+)/m);
      if (row) { chromePss += Number(row[1]) / 1024; measured++; }
    } catch { /* Process exited or OS restricts memory accounting. */ }
  }
  return { availableMiB:value('MemAvailable'), swapMiB:value('SwapTotal')-value('SwapFree'),
    psi:readFileSync('/proc/pressure/memory','utf8').trim(), chromePssMiB:measured ? chromePss : null, measured };
}

async function snapshot(cycle, phase) {
  const web = await run(`(() => {
    const scene=typeof twin==='function' && twin();
    return {pathname:location.pathname, canvases:document.querySelectorAll('canvas').length,
      created:m71.created, contextsLive:m71.contexts.filter(ref=>{const gl=ref.deref();return gl&&!gl.isContextLost()}).length,
      resources:scene ? {...scene.gl.info.memory} : null, disposals:{...m71.disposals},
      retired:JSON.parse(sessionStorage.getItem('m71-pagehide') ?? 'null')};
  })()`);
  const counts=await send('Memory.getDOMCounters');
  const {metrics}=await send('Performance.getMetrics');
  await send('Runtime.releaseObjectGroup', {objectGroup:'m71'});
  console.log(JSON.stringify({cycle,phase,web,counts,heap:metrics.find(m=>m.name==='JSHeapUsedSize')?.value,
    machine:machine(),outstanding:outstanding.size,maxOutstanding, modelRequests:Object.fromEntries(assets)}));
  return web;
}

async function changeMount(on) {
  await run(`history.pushState(null,'',${JSON.stringify(fixture+(on?query:''))}); dispatchEvent(new PopStateEvent('popstate'));`);
}

async function load(path) {
  await send('Page.navigate',{url:prefix+path});
  await until(`location.pathname === ${JSON.stringify(path.split('?')[0])} && document.readyState === 'complete'`);
}

async function ready() {
  await until("!!document.querySelector('.dt-controls select') && !!twin()");
  await run("quality('ultra'); document.querySelector('.dt-viewport').scrollIntoView()");
  await until("model('P-08') && model('C-05') && document.querySelector('.dt-quality-value').textContent === 'ultra' && twin().gl.info.render.calls > 0");
  await delay(1600);
}

try {
  for (const domain of ['Page','Runtime','Network','Performance']) await send(`${domain}.enable`);
  await send('Page.bringToFront');
  await send('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false});
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await send('Page.addScriptToEvaluateOnNewDocument',{source:initialize+probe});
  if (stage==='control') {
    await load('/asset-credits.html');
    for(let i=1;i<=10;i++) {
      await send('Page.reload');
      await delay(420);
      assert.equal((await snapshot(i,'static-reload')).canvases,0);
    }
  } else if (['same-document','recovery','collectability'].includes(stage)) {
    await load(fixture);
    for(let i=1;i<=10;i++) {
      await changeMount(true);
      await ready();
      const mounted=await snapshot(i,'mounted');
      assert.equal(mounted.canvases,1);
      assert.equal(mounted.contextsLive,1);
      if (stage==='recovery' && i<=3) {
        await run("twin().gl.domElement.dispatchEvent(new Event('webglcontextlost',{cancelable:true}))");
        await until("!!document.querySelector('.dt-schematic')");
        await run("button('Retry 3D')");
        await ready();
        assert.equal((await snapshot(i,'recovered')).contextsLive,1);
      }
      await changeMount(false);
      await until("!!document.querySelector('[data-fixture-idle]')");
      await delay(2100);
      const idle=await snapshot(i,'retired');
      assert.equal(idle.canvases,0);
      assert.equal(idle.contextsLive,0);
    }
    if (stage==='collectability') {
      // Acceptance samples above use normal GC timing. This separate probe
      // tests whether detached nodes are collectable after the scene retires.
      await delay(5000);
      await snapshot(10,'spaced-before-collection');
      await send('HeapProfiler.collectGarbage');
      await delay(1500);
      await snapshot(10,'diagnostic-after-collection');
    }
  } else if (stage==='back') {
    await load('/digital-twin?presentation=1&performance=1');
    await ready();
    await run("button('Overhead')");
    await delay(300);
    const destination=(await send('Page.getNavigationHistory'));
    const entryId=destination.entries[destination.currentIndex].id;
    await load('/asset-credits.html');
    await delay(2300);
    await send('Page.navigateToHistoryEntry',{entryId});
    await until("location.pathname === '/digital-twin' && !!twin()");
    const state=await snapshot(1,'back-restored');
    const history=await run("m71.pageEvents");
    const restored=history.some(event=>event.name==='pageshow' && event.persisted);
    assert.equal(restored,true);
    assert.equal(state.contextsLive,1);
    assert.equal(state.created,2);
    assert.ok(await run("twin().camera.position.y > 55 && document.querySelector('.dt-controls select').value === 'ultra'"));
    console.log(JSON.stringify({stage,history}));
  } else if (stage==='overhead') {
    const assetMode = process.env.CV_M7_ASSET_MODE;
    const comparison = assetMode ? `&assets=${encodeURIComponent(assetMode)}` : '';
    await load(`/digital-twin?presentation=1&performance=1${comparison}`);
    await ready();
    await run("button('Overhead')");
    await delay(4200);
    const pose=await run(`(() => {
      const {camera, gl, size, scene}=twin();
      return {position:camera.position.toArray(), projection:camera.projectionMatrix.toArray(),
        size, dpr:gl.getPixelRatio(), counters:{...gl.info.memory},
        actors:scene.children.filter(node=>/^[CTP]-[0-9]/.test(node.name)).map(node=>[node.name,node.position.toArray(),model(node.name)?.userData.trackingAsset??null])};
    })()`);
    for (const mode of ['paused','moving']) {
      if(mode==='moving') await run("button('Resume')");
      const windows=await run(`new Promise(resolve=>{
        let start,last,count=0;
        const rows=[];
        function frame(now){
          start??=now;last??=now;
          if(now-last>=1000){
            const {render,memory}=twin().gl.info;
            rows.push({fps:count*1000/(now-last),calls:render.calls,triangles:render.triangles,...memory});
            last=now;count=0;
          }
          count++;
          if(now-start<22500)requestAnimationFrame(frame);else resolve(rows);
        }
        requestAnimationFrame(frame);
      })`);
      console.log(JSON.stringify({mode,pose,windows}));
    }
  } else if (stage==='reload') {
    await load('/digital-twin?presentation=1&performance=1');
    for (let i=1;i<=3;i++) {
      await ready();
      await snapshot(i,'full-reload');
      if(i<3) {
        const origin=await run('performance.timeOrigin');
        await send('Page.reload');
        await until(`performance.timeOrigin !== ${origin} && document.readyState === 'complete'`);
        await delay(1800);
      }
    }
  } else if (stage==='inventory') {
    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
    await load('/digital-twin?presentation=1&performance=1');
    await until('!!twin()');
    const uses=await run(`new Promise(resolve=>{
      const {gl}=twin(), original=gl.renderBufferDirect, used={};
      function record(path) {
        if(path?.startsWith('/')) used[path]??=performance.now();
      }
      gl.renderBufferDirect=function(camera, scene, geometry, material, object) {
        if (!this.getRenderTarget()) {
          for(let node=object;node;node=node.parent) record(node.userData.trackingAsset);
          for(const key of ['map','normalMap','roughnessMap']){
            const src=material[key]?.image?.src;
            if(src?.startsWith(location.origin+'/')) record(new URL(src).pathname);
          }
        }
        return original.apply(this, arguments);
      };
      setTimeout(()=>{
        gl.renderBufferDirect=original;
        resolve({uses:used, resources:performance.getEntriesByType('resource').map(r=>({
          path:new URL(r.name).pathname, bytes:r.transferSize, start:r.startTime, end:r.responseEnd
        }))});
      },12000);
    })`);
    writeFileSync(`${process.env.CV_M6B1_CAPTURE}/first-draw-inventory.json`,JSON.stringify(uses));
  } else if (stage==='quality-resources') {
    await load('/digital-twin?presentation=1&performance=1');
    await until('!!twin()');
    await run("quality('standard')");
    await until("document.querySelector('.dt-quality-value').textContent === 'standard' && !!model('P-08') && !!model('C-05')");
    await delay(1700);
    const activation=await run(`new Promise(resolve=>{
      const {scene,gl}=twin(), beforeResources=performance.getEntriesByType('resource').length;
      function capture(){
        const geometries=new Set(), materials=new Map(), models={}, groups={}, textures=new Map();
        scene.traverse(node=>{
          if(node.isMesh){
            geometries.add(node.geometry.uuid);
            const group=node.parent?.name||'(unnamed)';
            groups[group]=(groups[group]??0)+1;
            for(const material of Array.isArray(node.material)?node.material:[node.material]){
              materials.set(material.uuid,[material.type,material.name]);
              for(const name of ['map','normalMap','roughnessMap']){
                const tex=material[name];
                if(tex)textures.set(tex.uuid,[name,tex.image?.src||tex.name||'embedded bitmap']);
              }
            }
          }
          if(node.userData.trackingAsset)models[node.parent.name]=node.userData.trackingAsset;
        });
        const shadow=scene.children.find(node=>node.isDirectionalLight)?.shadow;
        return {geometries:[...geometries],materials:[...materials],textures:[...textures],models,groups,
          graphics:{...gl.info.memory}, shadow:shadow ? {size:shadow.mapSize.toArray(), allocated:shadow.map?.width??null}:null,
          programs:gl.info.programs.map(p=>[p.type,p.name,p.cacheKey])};
      }
      const before=capture();
      const rows=[];
      let previous=performance.now(), start=previous;
      const tasks=[];
      const long=new PerformanceObserver(list=>tasks.push(...list.getEntries().map(e=>[e.startTime,e.duration])));
      long.observe({type:'longtask'});
      performance.mark('m71-request-high');
      quality('high');
      function tick(now){
        rows.push({at:now,frameMs:now-previous,quality:document.querySelector('.dt-quality-value').textContent,
          programs:gl.info.programs.length,...gl.info.memory});
        previous=now;
        if(now-start < 8500)requestAnimationFrame(tick);
        else{
          long.disconnect();
          resolve({before,after:capture(),rows,tasks,resources:performance.getEntriesByType('resource').slice(beforeResources)
            .map(e=>[e.name,e.startTime,e.responseEnd,e.transferSize])});
        }
      }
      requestAnimationFrame(tick);
    })`);
    writeFileSync(`${process.env.CV_M6B1_CAPTURE}/quality-resources.json`,JSON.stringify(activation));
    console.log(JSON.stringify({stage,maxFrameMs:Math.max(...activation.rows.map(r=>r.frameMs)),resources:activation.resources.length}));
  } else {
    await load('/digital-twin?presentation=1&performance=1');
    for(let i=1;i<=3;i++) {
      await ready();
      await snapshot(i,'full-navigation-active');
      await load('/asset-credits.html');
      await delay(5500);
      await snapshot(i,'separate-document');
      if(i<3) await load('/digital-twin?presentation=1&performance=1');
    }
  }
  assert.deepEqual(api,[]);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({stage,caches,result:'pass'}));
} finally {
  ws.close();
}
