import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { ws, send, run, delay, until, initialize, navigate } from './chrome.mjs';

const api = [];
const errors = [];
const receive = ws.onmessage;
let blocked;
let rejectedWalker = false;
ws.onmessage = event => {
  receive(event);
  const { method, params } = JSON.parse(event.data);
  if (method === 'Network.requestWillBeSent' && new URL(params.request.url).pathname.startsWith('/api/')) {
    api.push(params.request.url);
  }
  if (method === 'Runtime.exceptionThrown') errors.push(params.exceptionDetails.text);
  if (method === 'Fetch.requestPaused') {
    rejectedWalker = true;
    send('Fetch.failRequest', { requestId: params.requestId, errorReason: 'Failed' });
  }
};

async function load(suffix, count) {
  await navigate(suffix);
  await until(`walkers().length === ${count} && vehicles().length === 12`);
  return run(`({
    ids: walkers().map(o=>o.name),
    people: actors(/^P-/).length,
    counts: [...document.querySelectorAll('.dt-count strong')].map(node=>Number(node.textContent)),
    files: performance.getEntriesByType('resource').filter(entry=>entry.name.endsWith('.glb')).map(entry=>new URL(entry.name).pathname),
  })`);
}

const verifyModel = `(() => {
  const body = mesh('P-08'), obj = actor('P-08'), root = model('P-08');
  const vertex = obj.position.clone();
  let lowest = Infinity;
  body.updateWorldMatrix(true,false);
  for (let i=0; i<body.geometry.attributes.position.count; i++) {
    body.getVertexPosition(i,vertex).applyMatrix4(body.matrixWorld);
    lowest = Math.min(lowest,vertex.y);
  }
  const forward = obj.position.clone().set(0,0,1).applyQuaternion(obj.quaternion).toArray();
  return {
    skin: body.isSkinnedMesh, bones: body.skeleton.bones.length,
    triangles: body.geometry.index.count/3,
    textureWidths: [body.material.map,body.material.normalMap,body.material.roughnessMap].map(t=>t.image.width),
    bounds: root.userData.trackingBounds, ground: obj.position.y, lowest, forward,
  };
})()`;

function confirmPopulation(data, ids, lod) {
  assert.deepEqual(data.ids, ids);
  assert.equal(data.people, 18);
  assert.deepEqual(data.counts, [8, 2, 16]);
  assert.deepEqual(data.files.filter(url=>url.includes('/pedestrians/')), ids.length ?
    [`/models/pedestrians/casual-walker-lod${lod}.glb`] : []);
  assert.deepEqual(data.files.filter(url=>!url.includes('/pedestrians/')).sort(),
    ['bus','pickup','sedan','suv','truck','van'].map(vehicle=>`/models/${vehicle}.glb`));
}

try {
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: initialize + `
    window.actors = pattern => twin().scene.children.filter(o=>pattern.test(o.name));
    window.walkers = () => actors(/^P-/).filter(o=>mesh(o.name)?.isSkinnedMesh);
    window.vehicles = () => actors(/^[CT]-/).filter(o=>model(o.name));
    window.pose = id => [actor(id).position.x, ...mesh(id).skeleton.getBoneByName('thigh_L').quaternion.toArray()];
  ` });
  confirmPopulation(await load('&pedestrians=1&smoke=walker-legacy', 1), ['P-08'], 1);
  await until("actor('P-08').position.y === 0.13");
  const lod1 = await run(verifyModel);
  assert.equal(lod1.skin, true);
  assert.equal(lod1.bones, 55);
  assert.equal(lod1.triangles, 8999);
  assert.deepEqual(lod1.textureWidths, [1024,512,256]);
  assert.equal(lod1.bounds[1], 1.7);
  assert.ok(lod1.lowest >= lod1.ground - 0.001 && lod1.lowest < lod1.ground + 0.004);
  assert.ok(lod1.forward[0] > 0.999);
  console.log('LOD1 model', lod1);

  const paused = await run("pose('P-08')");
  await delay(250);
  assert.deepEqual(await run("pose('P-08')"), paused);
  await run("button('Resume')");
  await until(`pose('P-08')[0] > ${paused[0] + 0.3}`);
  assert.notDeepEqual((await run("pose('P-08')")).slice(1), paused.slice(1));
  await run("button('Pause')");
  await delay(100);
  const stopped = await run("pose('P-08')");
  await delay(250);
  assert.deepEqual(await run("pose('P-08')"), stopped);

  const click = await run(`(() => {
    const {camera,controls,gl}=twin(), p=actor('P-08').position;
    camera.position.set(p.x+4,2.0,p.z+2);
    controls.target.set(p.x,1,p.z);
    controls.update();
    camera.updateMatrixWorld();
    const center=p.clone();center.y+=1.05;center.project(camera);
    const rect=gl.domElement.getBoundingClientRect();
    return {x:rect.left+(1+center.x)*rect.width/2,y:rect.top+(1-center.y)*rect.height/2};
  })()`);
  await delay(100);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...click, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...click, button: 'left', clickCount: 1 });
  await until("document.body.textContent.includes('Selected: P-08')");
  await until("document.querySelector('.is-selected')?.style.display === 'block'");
  if (process.env.CV_PEDESTRIAN_SCREENSHOT) {
    const image = await send('Page.captureScreenshot', { format: 'png' });
    await writeFile(process.env.CV_PEDESTRIAN_SCREENSHOT, Buffer.from(image.data, 'base64'));
  }
  await run(`(() => {
    const {camera,controls}=twin(), p=actor('P-08').position;
    camera.position.set(-17,2,27);
    controls.target.set(p.x,1,p.z);
    controls.update();
  })()`);
  await until("document.querySelector('.is-selected')?.style.display === 'none'");
  for (const preset of ['low','standard','high','ultra','auto']) {
    await run(`quality(${JSON.stringify(preset)})`);
    if (preset !== 'auto') await until(`document.querySelector('.dt-quality-value').textContent === ${JSON.stringify(preset)}`);
    assert.ok(await run("mesh('P-08').isSkinnedMesh && vehicles().length === 12"));
  }
  await run("twin().gl.getContext().getExtension('WEBGL_lose_context').loseContext()");
  await until("!!document.querySelector('.dt-viewport > .dt-schematic')");
  await run("button('Retry 3D')");
  await until("typeof twin === 'function' && !!twin() && walkers().length === 1 && vehicles().length === 12");

  confirmPopulation(await load('&pedestrians=1&pedestrianLod=0', 1), ['P-08'], 0);
  await until("actor('P-08').position.y === 0.13");
  const lod0 = await run(verifyModel);
  assert.equal(lod0.triangles, 27997);
  assert.deepEqual(lod0.textureWidths, [2048,1024,512]);
  assert.ok(lod0.lowest >= lod0.ground - 0.001 && lod0.lowest < lod0.ground + 0.004);
  console.log('LOD0 model', lod0);

  for (const lod of [1,0]) {
    confirmPopulation(await load(`&pedestrians=3&pedestrianLod=${lod}`, 3), ['P-08','P-09','P-10'], lod);
    const sharing = await run(`(() => {
      const [first, ...others]=walkers().map(o=>mesh(o.name));
      return others.every(other=>first.geometry===other.geometry && first.material===other.material &&
        ['map','normalMap','roughnessMap'].every(slot=>first.material[slot]===other.material[slot]) &&
        first.skeleton!==other.skeleton &&
        first.skeleton.bones.every((bone,index)=>bone!==other.skeleton.bones[index]));
    })()`);
    assert.ok(sharing);
    await until("pose('P-08').slice(1).join(',') !== pose('P-09').slice(1).join(',')");
  }
  confirmPopulation(await load('&pedestrians=0', 0), [], 1);

  await send('Fetch.enable', { patterns: [{ urlPattern: '*/pedestrians/casual-walker-lod1.glb' }] });
  blocked = true;
  await navigate('&pedestrians=1&smoke=blocked-walker');
  await until("vehicles().length === 12");
  assert.equal(rejectedWalker, true);
  assert.equal(await run("walkers().length"), 0);
  assert.ok(await run(`(() => {
    const fallback = actor('P-08');
    let meshes = 0;
    fallback.traverse(child => { if (child.isMesh) meshes++; });
    return !model('P-08') && meshes === 6;
  })()`));
  await send('Fetch.disable');
  blocked = false;
  await delay(16000);
  assert.deepEqual(api, []);
  assert.deepEqual(errors, []);
  console.log('Passed pedestrian animation, pose and movement pause, selection, occlusion, all presets, WebGL recovery, sharing, fallback and API isolation');
} finally {
  if (blocked) await send('Fetch.disable').catch(()=>{});
  ws.close();
}
