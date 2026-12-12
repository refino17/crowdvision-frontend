import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { ws, send, run, until, delay, initialize } from './chrome.mjs';

const directory = process.env.CV_M6B1_CAPTURE;
const stage = process.env.CV_M6B1_STAGE;
const base = `http://127.0.0.1:${process.env.CV_PREVIEW_PORT}`;
const api = [];
const requests = [];
ws.addEventListener('message', ({ data }) => {
  const { method, params } = JSON.parse(data);
  if (method !== 'Network.requestWillBeSent') return;
  const path = new URL(params.request.url).pathname;
  requests.push(path);
  if (path.startsWith('/api/')) api.push(path);
});

const save = (name, data) => writeFile(`${directory}/${name}.json`, JSON.stringify(data, null, 2));
const ready = () => until("document.querySelector('[data-scene-ready=true]') && !!twin()");
const viewport = (width, height, mobile = false) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
const preferences = value => send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value }] });
async function navigate(query) {
  await send('Page.navigate', { url: base+query });
  await until(`location.search === ${JSON.stringify(new URL(query, base).search)} && location.pathname === ${JSON.stringify(new URL(query, base).pathname)} && !!document.querySelector('main')`);
}
async function screenshot(name, selector, fullPage = false) {
  const clip = selector ? await run(`(() => {
    const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
    return {x:r.x+scrollX,y:r.y+scrollY,width:r.width,height:r.height,scale:1};
  })()`) : fullPage ? await run('({x:0,y:0,width:document.documentElement.clientWidth,height:document.documentElement.scrollHeight,scale:1})') : undefined;
  const { data } = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip, captureBeyondViewport: true } : {}) });
  await writeFile(`${directory}/${name}.png`, Buffer.from(data, 'base64'));
}
const browserProbe = `
  window.cv8Contexts = [];
  window.cv8PageEvents = [];
  for (const type of ['pagehide','pageshow']) addEventListener(type, event => cv8PageEvents.push({ type, persisted:event.persisted }));
  const native = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function(type, ...args) {
    if (location.search.includes('no-webgl') && type.startsWith('webgl')) return null;
    const context = native.call(this,type,...args);
    if (context && type.startsWith('webgl') && !cv8Contexts.some(ref=>ref.deref() === context)) cv8Contexts.push(new WeakRef(context));
    return context;
  };
  window.cv8Perf = {};
  for(const type of ['paint','largest-contentful-paint','layout-shift','longtask']) {
    const rows=cv8Perf[type]=[];
    new PerformanceObserver(list=>rows.push(...list.getEntries().map(e=>({name:e.name,at:e.startTime,value:e.value,duration:e.duration,recent:e.hadRecentInput})))).observe({type,buffered:true});
  }
  new MutationObserver(()=>{
    if (!cv8Perf.usable && document.querySelector('.cv8-primary')) cv8Perf.usable=performance.now();
    if (!cv8Perf.ready && document.querySelector('[data-scene-ready=true]')) cv8Perf.ready=performance.now();
  }).observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['data-scene-ready']});
`;
async function metrics(name) {
  await save(name, await run(`({
    events:cv8Perf,
    resources:performance.getEntriesByType('resource').map(e=>({path:new URL(e.name).pathname,start:e.startTime,end:e.responseEnd,bytes:e.transferSize})),
    navigation:performance.getEntriesByType('navigation')[0]?.toJSON(),
    canvas:document.querySelectorAll('canvas').length,
    contexts:cv8Contexts.filter(ref=>{const g=ref.deref();return g&&!g.isContextLost()}).length
  })`));
}
async function layout(name) {
  await screenshot(name, null, true);
  const result=await run(`({
    width:innerWidth, height:innerHeight, scrollWidth:document.documentElement.scrollWidth,
    poster:!document.querySelector('.cv8-poster-away'), controls:!!document.querySelector('.cv8-primary'),
    shell:!!document.querySelector('.app-shell')
  })`);
  assert.ok(result.scrollWidth<=result.width);
  assert.ok(result.controls);
  await save(name,result);
}
try {
  for (const domain of ['Page','Runtime','Network','Performance']) await send(`${domain}.enable`);
  await send('Page.bringToFront');
  await viewport(1366,768);
  await send('Page.addScriptToEvaluateOnNewDocument',{source:initialize+browserProbe});
  if (stage === 'poster') {
    await viewport(1920,1080);
    await preferences('reduce');
    await navigate('/?landing=1');
    await run("document.querySelector('.cv8-primary').click()");
    await ready();
    const gpu=await run(`(()=>{const gl=twin().gl.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');return gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)})()`);
    assert.match(gpu,/Intel/i);
    await run("button('Tracking')");
    await delay(300);
    await run("document.querySelector('.cv8-live-panel').style.visibility='hidden';document.querySelector('.cv8-caption').style.visibility='hidden'");
    await screenshot('poster-source','.dt-viewport');
    await save('poster-source',{gpu,camera:await run('twin().camera.position.toArray()')});
  } else if (stage === 'design') {
    await preferences('reduce');
    await navigate('/?landing=0');
    await screenshot('existing-landing');
    await navigate('/?landing=1');
    await until("document.querySelector('.cv8-poster').complete");
    assert.ok(!requests.some(p=>p.includes('DigitalTwin') || p.startsWith('/models/')));
    await screenshot('poster-only');
    for (const design of ['split','wide','floating']) {
      if(design !== 'split') {
        const query='/?landing=1&hero='+design;
        await run(`location.replace(${JSON.stringify(query)})`);
        await until(`document.querySelector('.cv8-${design}') && !!document.querySelector('.cv8-primary')`);
      }
      await run("document.querySelector('.cv8-primary').click()");
      await ready();
      await screenshot('candidate-'+design);
      if(design==='split') await layout('desktop-full-page');
    }
  } else if (stage === 'responsive') {
    await preferences('reduce');
    await navigate('/?landing=1');
    for (const [name,width,height,mobile] of [
      ['desktop-1920',1920,1080,false],['desktop-1366',1366,768,false],['desktop-1280',1280,720,false],
      ['tablet-portrait',820,1180,true],['tablet-landscape',1180,820,true],
      ['mobile-portrait',390,844,true],['mobile-landscape',844,390,true],
    ]) {
      await viewport(width,height,mobile);
      await delay(200);
      await layout(name);
    }
    await viewport(390,844,true);
    await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
    await run("document.querySelector('.cv8-primary').click()");
    await ready();
    await screenshot('mobile-interactive');
    const canvas=await run(`(()=>{const r=document.querySelector('canvas').getBoundingClientRect();return {x:Math.round(r.x+20),y:Math.round(r.y+Math.min(210,r.height-20)),scroll:scrollY}})()`);
    await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:canvas.x,y:canvas.y}]});
    for(let i=1;i<=8;i++) {
      await send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:canvas.x,y:canvas.y-12*i}]});
      await delay(20);
    }
    await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await delay(350);
    const scroll=await run('scrollY');
    assert.ok(scroll>canvas.scroll,'a vertical touch gesture over the city must scroll the page');
    await save('touch-scroll',{start:canvas.scroll,end:scroll});
  } else if (stage === 'fallback') {
    await preferences('reduce');
    await navigate('/?landing=1&no-webgl=1');
    await run("document.querySelector('.cv8-primary').click()");
    await until("document.querySelector('.cv8-scene-message')?.textContent.includes('unavailable')");
    assert.ok(await run("!document.querySelector('.cv8-poster-away')"));
    await screenshot('unsupported-webgl');
    await send('Network.setBlockedURLs',{urls:['*://*/models/suv.glb']});
    await navigate('/?landing=1&failed-asset=1');
    await run("document.querySelector('.cv8-primary').click()");
    await until("!!document.querySelector('.dt-scene-loading')");
    await screenshot('loading-state');
    await delay(36000);
    await until("document.querySelector('.cv8-scene-message')?.textContent.includes('unavailable')");
    assert.ok(await run("!document.querySelector('.cv8-poster-away') && !document.querySelector('canvas')"));
    await screenshot('failed-asset-fallback');
    if (process.env.CV_LANDING_RETRY_ASSET === '1') {
      await send('Network.setBlockedURLs',{urls:[]});
      await run("button('Retry 3D')");
      await ready();
      await metrics('asset-retry');
      await screenshot('asset-retry');
    }
  } else if (stage === 'network') {
    await preferences('reduce');
    await send('Network.emulateNetworkConditions',{offline:false,latency:150,downloadThroughput:200000,uploadThroughput:93750,connectionType:'cellular3g'});
    await send('Emulation.setCPUThrottlingRate',{rate:4});
    await navigate('/?landing=1');
    await until("document.querySelector('.cv8-poster').complete && document.querySelector('.cv8-poster').naturalWidth > 0");
    await delay(1200);
    assert.ok(!requests.some(path=>path.includes('DigitalTwin') || path.startsWith('/models/')));
    await metrics('throttled-poster');
    await screenshot('throttled-static');
    await run("document.querySelector('.cv8-primary').click()");
    await until("!!document.querySelector('.dt-scene-loading')");
    await screenshot('throttled-scene-loading');
    assert.ok(await run("!!document.querySelector('.cv8-secondary') && !document.querySelector('.cv8-poster-away')"));
    await metrics('throttled-after-activation');
  } else if (stage === 'lifecycle') {
    await preferences('reduce');
    await navigate('/?landing=1');
    await run("document.querySelector('.cv8-primary').click()");
    await ready();
    await viewport(1366,480);
    await delay(300);
    await run("scrollTo(0,document.documentElement.scrollHeight)");
    await until("!!document.querySelector('[data-scene-active=false]')");
    assert.equal(await run('twin().frameloop'),'never');
    await metrics('offscreen');
    await run('scrollTo(0,0)');
    await until("!!document.querySelector('[data-scene-active=true]')");
    assert.equal(await run('twin().frameloop'),'always');
    await viewport(1366,768);
    await run("twin().gl.domElement.dispatchEvent(new Event('webglcontextlost',{cancelable:true}))");
    await until("document.querySelector('.cv8-scene-message')?.textContent.includes('unavailable')");
    assert.ok(await run("!document.querySelector('.cv8-poster-away')"));
    await run("button('Retry 3D')");
    await ready();
    await metrics('recovered');
    await run("document.querySelector('.cv8-secondary').click()");
    await until("location.pathname==='/digital-twin' && !!twin()");
    await delay(600);
    assert.equal(await run('cv8Contexts.filter(ref=>{const g=ref.deref();return g&&!g.isContextLost()}).length'),1);
    await metrics('workspace-navigation');
  } else if (stage === 'visibility') {
    await preferences('reduce');
    await navigate('/?landing=1');
    await run("document.querySelector('.cv8-primary').click()");
    await ready();
    const own = await send('Target.getTargetInfo');
    const auxiliary = await send('Target.createTarget',{url:'about:blank'});
    try {
      await send('Target.activateTarget',{targetId:auxiliary.targetId});
      await until("document.hidden && !!document.querySelector('[data-scene-active=false]')");
      assert.equal(await run('twin().frameloop'),'never');
      await metrics('background');
    } finally {
      await send('Target.closeTarget',{targetId:auxiliary.targetId});
    }
    await send('Target.activateTarget',{targetId:own.targetInfo.targetId});
    await until("!document.hidden && !!document.querySelector('[data-scene-active=true]')");
    const history=await send('Page.getNavigationHistory');
    const id=history.entries[history.currentIndex].id;
    await send('Page.navigate',{url:base+'/asset-credits.html'});
    await until("location.pathname==='/asset-credits.html'");
    await delay(1000);
    await send('Page.navigateToHistoryEntry',{entryId:id});
    await until("location.search==='?landing=1'");
    await ready();
    const result=await run(`({events:cv8PageEvents,
      created:cv8Contexts.length,
      live:cv8Contexts.filter(ref=>{const g=ref.deref();return g&&!g.isContextLost()}).length})`);
    assert.ok(result.events.some(e=>e.type==='pageshow'&&e.persisted));
    assert.equal(result.live,1);
    await save('restored',result);
  } else if (stage === 'interactive') {
    await preferences('no-preference');
    for (const name of ['cold','warm']) {
      if(name==='cold') await navigate('/?landing=1');
      else await send('Page.reload');
      if (process.env.CV_LANDING_START_PROBE === '1') {
        await until("document.querySelector('.cv8-poster')?.complete");
        await delay(950);
        const gate=await run(`({
          button:document.querySelector('.cv8-primary').textContent.trim(),
          effectiveType:navigator.connection?.effectiveType,
          saveData:navigator.connection?.saveData,
          coarse:matchMedia('(pointer: coarse)').matches,
          reduced:matchMedia('(prefers-reduced-motion: reduce)').matches,
          hidden:document.hidden,poster:document.querySelector('.cv8-poster').naturalWidth,
          canvas:!!twin(),assets:performance.getEntriesByType('resource').map(e=>({path:new URL(e.name).pathname,at:e.startTime}))
        })`);
        await save(name+'-gate',gate);
        if (gate.button.startsWith('Start simulation')) await run("document.querySelector('.cv8-primary').click()");
      }
      await ready();
      await metrics(name);
    }
    const gpu=await run(`(()=>{const gl=twin().gl.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');return gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)})()`);
    assert.match(gpu,/Intel/i);
    await screenshot('interactive');
    const center = await run(`(() => {
      const r=document.querySelector('canvas').getBoundingClientRect();
      return {x:Math.floor(r.left+r.width*.67),y:Math.floor(r.top+r.height*.52)};
    })()`);
    const pointer = async (type,x,y,buttons=0) => send('Input.dispatchMouseEvent',{
      type,x,y,buttons,button:type==='mouseMoved'?'none':'left',clickCount:type==='mouseMoved'?0:1,
    });
    const before=await run('twin().camera.position.toArray()');
    await pointer('mouseMoved',center.x,center.y);
    await delay(450);
    await pointer('mousePressed',center.x,center.y,1);
    await pointer('mouseMoved',center.x+32,center.y+12,1);
    await pointer('mouseReleased',center.x+32,center.y+12);
    await delay(700);
    const after=await run('twin().camera.position.toArray()');
    assert.notDeepEqual(before,after);
    await run("button('Reset view');button('Pause')");
    await delay(1300);
    const rects=await run(`[...document.querySelectorAll('[data-actor-id]')].filter(node=>node.style.display==='block')
      .map(node=>{const r=node.firstElementChild.getBoundingClientRect();return {id:node.dataset.actorId,x:r.x+r.width/2,y:r.y+r.height/2}})`);
    for(const {x,y} of rects) {
      if(x<0||x>1366||y<0||y>720) continue;
      await pointer('mousePressed',x,y,1);
      await pointer('mouseReleased',x,y);
      if(await run("!!document.querySelector('.cv8-selection')")) break;
    }
    assert.ok(await run("!!document.querySelector('.cv8-selection')"),'clicking a simulated object selects it');
    await screenshot('selected-actor');
    await screenshot('tracking-detail','.dt-viewport');
    await run("button('Resume')");
    await save('interaction',{before,after});
    const identities=await run(`(() => {
      const markers=[...document.querySelectorAll('[data-actor-id]')];
      const scene=twin().scene;
      return {vehicles:scene.children.filter(o=>/^[CT]-/.test(o.name)).length,pedestrians:scene.children.filter(o=>/^P-/.test(o.name)).length,
       markerIds:[...new Set(markers.map(o=>o.dataset.actorId))],shown:markers.filter(o=>o.style.display==='block').length};
    })()`);
    assert.equal(identities.markerIds.length,30);
    assert.equal(identities.vehicles,12);
    assert.equal(identities.pedestrians,18);
    assert.ok(identities.shown>0);
    await save('identities',{...identities,gpu});
    const windows=await run(`new Promise(resolve=>{
      let start,last,prior,count=0;const rows=[],frames=[];
      function sample(now){
        start??=now;last??=now;prior??=now;
        frames.push(now-prior);prior=now;
        if(now-last>=1000){rows.push({fps:count*1000/(now-last),frame:now-last,calls:twin().gl.info.render.calls});last=now;count=0}count++;
        if(now-start<61500)requestAnimationFrame(sample);else resolve({duration:now-start,rows,frames});
      }
      requestAnimationFrame(sample);
    })`);
    await save('sustained',windows);

  }
  await save('requests',{api,requests});
  assert.deepEqual(api,[]);
} finally {
  ws.close();
}
