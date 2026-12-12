import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { ws, send, run, until, delay, initialize, navigate as navigateTwin } from './chrome.mjs';
import { getModelAsset, getPedestrianAsset, getPedestrianCount } from '../../src/components/digital-twin/modelAssets.js';

const directory = process.env.CV_M6B1_CAPTURE ?? '/tmp/cv-7-evidence';
const stage = process.env.CV_M6B1_STAGE;
const assetMode = process.env.CV_M7_ASSET_MODE;
const navigate = suffix => navigateTwin(assetMode ? `${suffix}&assets=${encodeURIComponent(assetMode)}` : suffix);
const errors = [], api = [], requests = [];
ws.addEventListener('message', ({ data }) => {
  const { method, params } = JSON.parse(data);
  if (method === 'Runtime.exceptionThrown') errors.push(params.exceptionDetails.text);
  if (method === 'Network.loadingFailed' && !params.canceled) errors.push(params.errorText);
  if (method === 'Network.responseReceived' && params.response.status >= 400) errors.push(params.response.url);
  if (method === 'Network.requestWillBeSent') {
    const path = new URL(params.request.url).pathname;
    requests.push(path);
    if (/^\/api(?:\/|$)/.test(path)) api.push(path);
  }
});

const identityIds = [
  ...['T-01','C-02','C-03','C-04','C-05','T-06','C-07','C-08','C-09','C-10','T-11','C-12'],
  ...Array.from({length:18},(_,index)=>`P-${String(index+1).padStart(2,'0')}`),
];
const requiredByQuality = Object.fromEntries(['low','standard','high','ultra'].map(preset=>[
  preset, identityIds.filter(id=>id.startsWith('P-')
    ? getPedestrianAsset(id,getPedestrianCount(null,preset,true),1,true) : getModelAsset(id,null))
]));
const observe = `
  const requiredByQuality = ${JSON.stringify(requiredByQuality)};
  const measures = window.startup = {};
  const mark = (name, ready, now) => { if (ready && measures[name] === undefined) measures[name] = now; };
  function observe(now) {
    mark('interfaceMs', document.querySelector('.dt-controls'), now);
    mark('loadingStatusMs', document.querySelector('.dt-scene-loading'), now);
    if (typeof twin === 'function' && twin()) {
      const {scene, gl, camera, controls} = twin();
      const identities = scene.children.filter(node => /^(C|T|P)-\\d\\d$/.test(node.name));
      const markers = [...document.querySelectorAll('[data-actor-id]')];
      const preset = document.querySelector('.dt-quality-value')?.textContent;
      const required = requiredByQuality[preset];
      const roads = scene.getObjectByName('Street infrastructure');
      const roadMaterial = roads?.children[0]?.material;
      const buildingCount = scene.children.filter(node=>/Office/.test(node.name)).length;
      const surfacesReady = preset === 'low' || Boolean(roadMaterial?.map && (preset==='standard' || roadMaterial.normalMap));
      if (required?.every(id=>model(id)) && surfacesReady && (preset==='low' || buildingCount>=4)) {
        mark('currentTierAssetsMs', true, now);
        measures.assetReadyTier ??= preset;
      }
      const active = identities.filter(group => group.visible);
      mark('firstDrawMs', gl.info.render.calls > 0, now);
      mark('loadingStatusClearedMs', Boolean(measures.loadingStatusMs) && !document.querySelector('.dt-scene-loading'), now);
      mark('vehicleMs', identities.some(group => /^[CT]-/.test(group.name) && model(group.name)), now);
      mark('animatedRepresentationMs', identities.some(group => /^P-/.test(group.name) && model(group.name)), now);
      mark('monitorMs', identities.length === 30 && Boolean(scene.getObjectByName('Expanded district')) && gl.info.render.calls, now);
      mark('trackingMs', markers.length === 30 && markers.some(marker => marker.style.display === 'block'), now);
      mark('interactiveMs', Boolean(controls?.enabled) && camera.position.length() > 1 && !!measures.firstDrawMs, now);
      mark('activeModelsMs', active.length > 0 && active.every(group => model(group.name)), now);
      mark('animatedPedestrianMs', identities.some(group => {
        const node = /^P-/.test(group.name) ? model(group.name) : null;
        const skinned = node && node.getObjectByProperty('isSkinnedMesh', true);
        return skinned?.skeleton?.bones.some(bone => {
          const old = bone.userData.m7Rotation;
          bone.userData.m7Rotation = bone.quaternion.toArray();
          return old && old.some((value, i) => value !== bone.userData.m7Rotation[i]);
        });
      }), now);
    }
    if (now < 18000) requestAnimationFrame(observe);
  }
  requestAnimationFrame(observe);
`;

async function screenshot(name) {
  const clip = await run(`(() => {
    const rect = document.querySelector('.dt-viewport').getBoundingClientRect();
    return {x:rect.x+scrollX,y:rect.y+scrollY,width:rect.width,height:rect.height,scale:1};
  })()`);
  const result = await send('Page.captureScreenshot', { format: 'png', clip, captureBeyondViewport: true });
  await writeFile(`${directory}/${name}.png`, Buffer.from(result.data, 'base64'));
}

async function choose(preset) {
  await run(`quality('${preset}')`);
  await until(`document.querySelector('.dt-quality-value').textContent === '${preset}'`);
}

async function sample(ms, switchAt = null) {
  return run(`new Promise(resolve => {
    const {gl, internal} = twin(), store = internal.subscribers[0].store;
    const phases = [[-.76,-.74],[-.51,-.49]];
    const costs = phases.map(() => ({at:0, total:0, frames:0}));
    const unsub = phases.flatMap(([before,after],i) => [
      internal.subscribe({current:()=>{costs[i].at=performance.now()}},before,store),
      internal.subscribe({current:()=>{costs[i].total+=performance.now()-costs[i].at;costs[i].frames++}},after,store)
    ]);
    const windows = [], frames = [], longTasks = [];
    const observer = new PerformanceObserver(list => longTasks.push(...list.getEntries().map(e=>({start:e.startTime,duration:e.duration}))));
    observer.observe({type:'longtask'});
    let start, last, previous, count=0, changed=false;
    function frame(now) {
      start ??= now; last ??= now; previous ??= now;
      const quality = document.querySelector('.dt-quality-value').textContent;
      frames.push({at:now,ms:now-previous,quality});
      previous=now;
      if (!changed && ${switchAt !== null} && now-start >= ${switchAt ?? 0}) {
        changed=true; performance.mark('m7-quality-request'); window.quality('high');
      }
      if (now-last >= 1000) {
        windows.push({fps:count*1000/(now-last), frameMs:(now-last)/count, quality,
          calls:gl.info.render.calls, triangles:gl.info.render.triangles, programs:gl.info.programs.length, ...gl.info.memory});
        last=now; count=0;
      }
      count++;
      if (now-start < ${ms}) requestAnimationFrame(frame);
      else {
        unsub.forEach(stop=>stop()); observer.disconnect();
        resolve({start,duration:now-start,windows,frames,longTasks, phasesMs:costs.map(c=>c.total/c.frames)});
      }
    }
    requestAnimationFrame(frame);
  })`);
}

async function drawDistribution() {
  return run(`new Promise(resolve => {
    const {gl, scene, internal} = twin();
    const store=internal.subscribers[0].store;
    const remove=internal.subscribe({current:()=>{
      remove();
      const previous=gl.renderBufferDirect, after=scene.onAfterRender, totals={};
      gl.renderBufferDirect=function(camera, scene, geometry, material, object, group) {
        let category='core infrastructure';
        for(let node=object;node;node=node.parent){
          if (/^P-[0-9]/.test(node.name)) { category='pedestrians'; break; }
          if (/^[CT]-[0-9]/.test(node.name)) { category='vehicles'; break; }
          if (node.name==='Expanded district') { category='expanded architecture and streets'; break; }
          if (/Office/.test(node.name)) { category='core model buildings'; break; }
          if (node.name==='Street infrastructure') { category='core road surfaces'; break; }
        }
        if(this.getRenderTarget()) category='offscreen '+category;
        const entry=totals[category]??={calls:0,triangles:0};
        const range=geometry.drawRange;
        const count=geometry.index?.count??geometry.attributes.position.count;
        const start=Math.max(range.start,group?.start??0);
        const end=Math.min(count,range.start+range.count,group?group.start+group.count:Infinity);
        entry.calls++;
        if(object.isMesh) entry.triangles+=Math.max(0,end-start)/3*(object.isInstancedMesh?object.count:1);
        return previous.apply(this,arguments);
      };
      scene.onAfterRender=function(...args){
        after.apply(this,args);
        if(gl.getRenderTarget()) return;
        gl.renderBufferDirect=previous;
        scene.onAfterRender=after;
        resolve(totals);
      };
    }},-.1,store);
  })`);
}

async function measureStartup(label, warm) {
  const begin = requests.length;
  if (warm) await send('Page.reload');
  else await navigate('&presentation=1');
  await until("Boolean(window.startup?.firstDrawMs)");
  await delay(17750);
  const data = await run(`(() => ({
    marks:startup, fcp:performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null,
    assets:performance.getEntriesByType('resource').filter(e=>/\\.(glb|jpg|js|css)(\\?|$)/.test(e.name))
      .map(e=>({path:new URL(e.name).pathname,start:e.startTime,end:e.responseEnd,bytes:e.transferSize,encoded:e.encodedBodySize})),
    localTransfer:[...performance.getEntriesByType('navigation'),...performance.getEntriesByType('resource')]
      .filter(e=>e.name.startsWith(location.origin+'/')).map(e=>({path:new URL(e.name).pathname,
        start:e.startTime,end:e.responseEnd,bytes:e.transferSize,encoded:e.encodedBodySize,responseStatus:e.responseStatus})),
    activeQuality:document.querySelector('.dt-quality-value').textContent
  }))()`);
  const paths = requests.slice(begin);
  await save(label, { ...data, requests: paths });
  console.log(JSON.stringify({kind:'startup', label, marks:data.marks, fcp:data.fcp, activeQuality:data.activeQuality, requests:paths.length}));
}

async function save(name, object) {
  await writeFile(`${directory}/${name}.json`, JSON.stringify(object));
}

async function diagnostic(name) {
  const old = await run("document.querySelector('.dt-tracking-diagnostic pre')?.textContent");
  await run("dispatchEvent(new KeyboardEvent('keydown',{altKey:true,shiftKey:true,code:'KeyD'}))");
  const data = JSON.parse(await until(`(() => {
    const current=document.querySelector('.dt-tracking-diagnostic pre')?.textContent;
    return current && current !== ${JSON.stringify(old ?? null)} && current;
  })()`));
  await save(name,data);
  assert.equal(data.actorMarkers,30);
  assert.deepEqual(data.duplicateIds,[]);
  assert.equal(data.actors.filter(actor=>actor.id.startsWith('P-')).length,18);
  assert.ok(data.actors.every(actor=>actor.markerOwners===1));
  return data;
}

try {
  for (const domain of ['Page','Runtime','Network','Performance']) await send(`${domain}.enable`);
  await send('Page.bringToFront');
  await send('Emulation.setDeviceMetricsOverride', {width:1366,height:768,deviceScaleFactor:1,mobile:false});
  await send('Emulation.setEmulatedMedia', {features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
  await send('Page.addScriptToEvaluateOnNewDocument', {source:initialize});
  if (stage === 'startup') {
    await send('Page.addScriptToEvaluateOnNewDocument', {source:observe});
    await measureStartup('cold',false);
    await measureStartup('warm',true);
  } else if (stage === 'auto' || stage === 'warm-auto') {
    await navigate('&presentation=1');
    await until("!!model('P-08') && !!model('C-05')");
    await run("document.querySelector('.dt-viewport').scrollIntoView()");
    const views=[['Reset camera','reset'],['Overhead','overhead'],['Street level','street'],['Cinematic','cinematic']];
    if (stage === 'warm-auto') {
      for (const preset of ['low','standard','high','ultra']) {
        await choose(preset);
        await delay(preset === 'ultra' ? 4500 : 1400);
      }
      await run("quality('auto')");
      await delay(2300);
    }
    for (const [button,name] of stage === 'warm-auto' ? views.slice(0,2) : views) {
      await run(`button('${button}')`);
      await delay(2400);
      const data = await sample(61500);
      assert.ok(data.windows.length >= 60);
      await save(`auto-${name}`,data);
      await save(`draw-distribution-${name}`,await drawDistribution());
      console.log(JSON.stringify({view:name,windows:data.windows,duration:data.duration,phasesMs:data.phasesMs}));
    }
  } else if (stage === 'match-overhead') {
    await send('Emulation.setEmulatedMedia', {features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    await navigate('&presentation=1');
    await choose('ultra');
    await until("!!model('P-08') && !!model('C-05')");
    await run("button('Overhead'); document.querySelector('.dt-viewport').scrollIntoView()");
    await delay(3600);
    for (let i=1; i<=2; i++) {
      await save(`overhead-ultra-${i}`,await sample(14500));
    }
  } else if (stage === 'lifecycle') {
    await send('Emulation.setEmulatedMedia', {features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    const origin = `http://127.0.0.1:${process.env.CV_PREVIEW_PORT ?? 4282}`;
    for (let mount=1; mount<=3; mount++) {
      await navigate('&presentation=1&trackingDebug=1');
      await choose('ultra');
      await until("!!model('C-05') && !!model('P-08')");
      await delay(2600);
      const data = await diagnostic(`spaced-mount-${mount}`);
      const resources = await run("({ geometries:twin().gl.info.memory.geometries,textures:twin().gl.info.memory.textures })");
      const counters = await send('Memory.getDOMCounters');
      console.log(JSON.stringify({mount, tick:data.tick, resources, counters}));
      await send('Page.navigate',{url:`${origin}/asset-credits.html`});
      await until("location.pathname === '/asset-credits.html' && document.querySelectorAll('canvas').length === 0");
      await delay(8000);
      console.log(JSON.stringify({retiredMount:mount,counters:await send('Memory.getDOMCounters')}));
    }
  } else if (stage === 'stability') {
    await navigate('&presentation=1&trackingDebug=1');
    await until("!!model('P-08') && !!model('C-05')");
    await run("document.querySelector('.dt-viewport').scrollIntoView()");
    for(let minute=0; minute<15; minute++) {
      await run(`button(${JSON.stringify(['Reset camera','Overhead','Street level','Cinematic'][minute%4])})`);
      if (minute%3===1) {
        await choose('standard');
        await delay(900);
        await choose('ultra');
        await delay(900);
        await run("quality('auto')");
      }
      const data=await sample(60000);
      await save(`minute-${minute+1}`,data);
      const metrics=await send('Performance.getMetrics');
      const snap=await diagnostic(`stability-${minute+1}`);
      if ([0,7,14].includes(minute)) await screenshot(`stability-${minute+1}`);
      console.log(JSON.stringify({minute:minute+1, tick:snap.tick, events:snap.recentEvents.length,
        fps:Math.min(...data.windows.map(w=>w.fps)), metrics:metrics.metrics.filter(metric=>
          ['JSHeapUsedSize','Nodes','JSEventListeners','Documents'].includes(metric.name))}));
      if (minute%4===0) {
        await send('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false});
        await delay(750);
        await run('scrollBy(0,100)');
        await send('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false});
        await run("document.querySelector('.dt-viewport').scrollIntoView()");
      }
    }
    for(let cycle=0;cycle<(process.env.CV_M7_CONTINUOUS_ONLY === '1' ? 0 : 3);cycle++) {
      await run("dispatchEvent(new PopStateEvent('popstate'))");
      await send('Page.navigate',{url:`http://127.0.0.1:${process.env.CV_PREVIEW_PORT ?? 4282}/asset-credits.html`});
      await until("location.pathname === '/asset-credits.html' && document.querySelectorAll('canvas').length === 0");
      await navigate('&presentation=1&trackingDebug=1');
      await until("!!actor('P-08')");
      await delay(1000);
      await diagnostic(`remount-${cycle+1}`);
    }
  } else {
    await send('Emulation.setEmulatedMedia', {features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    await navigate('&presentation=1');
    await choose('standard');
    await until("!!model('P-08') && !!model('C-05')");
    await run("document.querySelector('.dt-viewport').scrollIntoView()");
    await delay(1500);
    const gpu = await run(`(() => {
      const gl=twin().gl.getContext(), ext=gl.getExtension('WEBGL_debug_renderer_info');
      return gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
    })()`);
    assert.match(gpu,/Intel/i);
    console.log(JSON.stringify({kind:'gpu',gpu}));
    await send('Tracing.start',{categories:'devtools.timeline,v8,blink.user_timing,cc,gpu,disabled-by-default-devtools.timeline',transferMode:'ReturnAsStream'});
    const traceEnd = new Promise(resolve=>ws.addEventListener('message',({data})=>{
      const event=JSON.parse(data);
      if(event.method==='Tracing.tracingComplete')resolve(event.params.stream);
    }));
    const first = await sample(7500,2200);
    await save('first-quality-transition',first);
    await send('Tracing.end');
    const stream=await traceEnd;
    let trace='';
    for (;;) {
      const chunk=await send('IO.read',{handle:stream,size:65536});
      trace+=chunk.base64Encoded?Buffer.from(chunk.data,'base64').toString():chunk.data;
      if(chunk.eof)break;
    }
    await send('IO.close',{handle:stream});
    await writeFile(`${directory}/quality-trace.json`,trace);
    await choose('standard');
    await delay(1200);
    await save('repeat-quality-transition',await sample(6500,1700));
    await choose('ultra');
    await run("button('Cinematic')");
    await delay(2900);
    for (const [i,on] of [true,false,true,false].entries()) {
      await run(`if (!!document.querySelector('.dt-overlay') !== ${on}) button('Tracking overlays')`);
      await delay(950);
      await save(`tracking-${i+1}-${on?'on':'off'}`,await sample(7000));
    }
    await run("button('Tracking overlays')");
    await delay(500);
    await save('draw-distribution-matched-cinematic',await drawDistribution());
    for (const [button,name] of [['Reset camera','reset'],['Overhead','overhead'],['Street level','street'],['Cinematic','cinematic']]) {
      await run(`button('${button}')`);
      await delay(1250);
      await screenshot(name);
    }
    for (const quality of ['low','standard','high','ultra']) {
      await choose(quality);
      await delay(1000);
      await save(`manual-${quality}`,await sample(4500));
    }
  }
  assert.deepEqual(errors,[]);
  assert.deepEqual(api,[]);
  console.log(JSON.stringify({stage,errors,api}));
} finally {
  ws.close();
}
