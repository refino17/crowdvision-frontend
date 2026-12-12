import assert from 'node:assert/strict';
import { ws, send, run, delay, until, initialize, navigate } from './chrome.mjs';

const errors = [];
const apiRequests = [];
let missing = false;
const before = ws.onmessage;
ws.onmessage = event => {
  before(event);
  const { method, params } = JSON.parse(event.data);
  if (method==='Fetch.requestPaused') send('Fetch.failRequest',{requestId:params.requestId,errorReason:'Failed'});
  if (method==='Runtime.exceptionThrown') errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
  if (method==='Network.requestWillBeSent' && new URL(params.request.url).pathname.startsWith('/api/')) {
    apiRequests.push(params.request.url);
  }
};
try {
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.enable');
  await send('Network.setCacheDisabled',{cacheDisabled:true});
  await send('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false});
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await send('Page.addScriptToEvaluateOnNewDocument',{source:initialize});
  await navigate('&pedestrians=0&smoke=1');
  await until("twin().scene.children.filter(o=>o.children.some(c=>c.userData.trackingBounds)).length===12");
  await until("twin().scene.children.filter(o=>o.visible && o.children.some(c=>c.userData.trackingBounds)).every(o=>o.position.y === 0.04)");
  const initial = await run(`(() => {
    const groups = [['C-04','C-08','C-09','C-12'],['C-02','C-03','C-07'],['C-05','C-10']];
    const resourceEntries=performance.getEntriesByType('resource');
    return { glbs:resourceEntries.filter(e=>e.name.endsWith('.glb')).map(e=>e.name.split('/').at(-1)).sort(),
      duplicates:groups.every(ids=>ids.slice(1).every(id=>{
        const first=mesh(ids[0]), other=mesh(id);
        return first!==other && first.geometry===other.geometry && first.material===other.material &&
          ['map','metalnessMap','normalMap'].every(slot=>first.material[slot]===other.material[slot]);
      })),
      bounds:['C-04','C-02','C-05','T-06','T-01','T-11'].map(id=>[id,model(id).userData.trackingBounds]),
      vehicles:twin().scene.children.filter(o=>/^[CT]-\\d+$/.test(o.name)).length,
      pedestrians:twin().scene.children.filter(o=>/^P-\\d+$/.test(o.name)).length,
      counts:[...document.querySelectorAll('.dt-count strong')].map(e=>+e.textContent),
      canvasSelect:getComputedStyle(twin().gl.domElement).userSelect,
      bodySelect:getComputedStyle(document.querySelector('h1')).userSelect
    };
  })()`);
  console.log('Fleet audit:',initial);
  assert.deepEqual(initial.glbs,['bus.glb','pickup.glb','sedan.glb','suv.glb','truck.glb','van.glb']);
  assert.equal(initial.duplicates,true);
  assert.equal(initial.vehicles,12);
  assert.equal(initial.pedestrians,18);
  assert.deepEqual(initial.counts,[8,2,16]);
  assert.equal(initial.canvasSelect,'none');
  assert.notEqual(initial.bodySelect,'none');
  assert.deepEqual(initial.bounds.map(([,b])=>+b[2].toFixed(2)),[2.5,2.8,3.05,3.25,5,3.5]);
  await run(`(() => {
    const {camera,controls}=twin(), p=actor('C-04').position;
    camera.position.set(p.x+4,p.y+2.1,p.z+3.2);
    controls.target.set(p.x,p.y+0.38,p.z);
    controls.update();
  })()`);
  await delay(300);
  const point = await run(`(() => {
    const {camera,gl}=twin(), p=actor('C-04').position.clone();
    p.y+=0.5;p.project(camera);const rect=gl.domElement.getBoundingClientRect();
    return {x:rect.left+(1+p.x)*rect.width/2,y:rect.top+(1-p.y)*rect.height/2};
  })()`);
  await send('Input.dispatchMouseEvent',{type:'mousePressed',...point,button:'left',clickCount:1});
  await send('Input.dispatchMouseEvent',{type:'mouseReleased',...point,button:'left',clickCount:1});
  await until("document.body.textContent.includes('Selected: C-04')");
  await until("getComputedStyle(document.querySelector('.is-selected span')).visibility === 'visible'");
  await run(`(() => {
    const {camera,controls}=twin(), p=actor('C-04').position;
    camera.position.set(-17,2,27); controls.target.set(p.x,p.y+0.4,p.z); controls.update();
  })()`);
  await until("document.querySelector('.is-selected')?.style.display === 'none'");
  for (const name of ['Overhead','Street level','Reset camera']) {
    await run('button('+JSON.stringify(name)+')');
    await delay(200);
    assert.ok(await run("[...document.querySelectorAll('.dt-screen-marker')].some(n=>n.style.display==='block')"));
  }
  const labels = await run(`(() => {
    const tags=[...document.querySelectorAll('.dt-screen-marker span')].filter(n=>n.getClientRects().length&&getComputedStyle(n).visibility==='visible');
    const rects=tags.map(n=>n.getBoundingClientRect());
    return { count:tags.length, noWrap:tags.every(n=>getComputedStyle(n).whiteSpace==='nowrap'),
      collisions:rects.reduce((count,a,i)=>count+rects.slice(i+1).filter(b=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>0.5 &&
        Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>0.5).length,0) };
  })()`);
  assert.ok(labels.count>0);
  assert.equal(labels.noWrap,true);
  assert.equal(labels.collisions,0);
  await run("button('Tracking overlays')");
  await until("!document.querySelector('.dt-overlay')");
  assert.match(await run("document.body.textContent"), /Selected: C-04/);
  await run("button('Tracking overlays')");
  await until("!!document.querySelector('.dt-overlay')");

  const center = await run(`(() => {
    const rect=twin().gl.domElement.getBoundingClientRect();
    return {x:rect.left+rect.width/2,y:rect.top+rect.height/2};
  })()`);
  const cameraPose = () => run("twin().camera.position.toArray()");
  const beforeOrbit = await cameraPose();
  await send('Input.dispatchMouseEvent',{type:'mousePressed',...center,button:'left',buttons:1,clickCount:1});
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:center.x+90,y:center.y+15,button:'left',buttons:1});
  await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:center.x+90,y:center.y+15,button:'left',clickCount:1});
  await until(`twin().camera.position.distanceTo(twin().camera.position.clone().fromArray(${JSON.stringify(beforeOrbit)})) > 1`);
  const distance = await run("twin().camera.position.distanceTo(twin().controls.target)");
  await send('Input.dispatchMouseEvent',{type:'mouseWheel',...center,deltaX:0,deltaY:-160});
  await until(`twin().camera.position.distanceTo(twin().controls.target) < ${distance-0.1}`);
  for (const preset of ['low','standard','high','ultra','auto']) {
    await run('quality('+JSON.stringify(preset)+')');
    if (preset!=='auto') await until("document.querySelector('.dt-quality-value')?.textContent==="+JSON.stringify(preset));
    assert.deepEqual(await run("[...document.querySelectorAll('.dt-count strong')].map(e=>+e.textContent)"),initial.counts);
  }
  await run("twin().gl.getContext().getExtension('WEBGL_lose_context').loseContext()");
  await until("!!document.querySelector('.dt-viewport > .dt-schematic')");
  assert.deepEqual(await run("[...document.querySelectorAll('.dt-count strong')].map(e=>+e.textContent)"),initial.counts);
  await run("button('Retry 3D')");
  await until("twin()?.scene.children.filter(o=>o.children.some(c=>c.userData.trackingBounds)).length===12");
  await delay(16000);
  assert.deepEqual(apiRequests,[]);
  await send('Fetch.enable',{patterns:[{urlPattern:'*/models/bus.glb'}]});
  missing = true;
  await navigate('&pedestrians=0&smoke=blocked');
  await until("twin().scene.children.filter(o=>o.children.some(c=>c.userData.trackingBounds)).length===11");
  assert.equal(await run("!!model('T-01')"),false);
  assert.equal(await run("actor('T-01').children.filter(o=>o.isMesh).length"),4);
  await send('Fetch.disable');
  assert.deepEqual(errors,[]);
  console.log('Passed all quality modes, label layout, priority, click selection, occlusion, orbit and zoom, context loss/retry, 16s API isolation and failed-bus fallback',labels);
} finally {
  if (missing) await send('Fetch.disable').catch(()=>{});
  ws.close();
}
