import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { ws, send, run, until, delay, initialize, navigate } from './chrome.mjs';
import { Vector3 } from 'three';
import { BUILDINGS } from '../../src/components/digital-twin/cityLayout.js';
import { createBuildingOccluders } from '../../src/components/digital-twin/tracking.js';
import { districtCollisionBounds } from '../../src/components/digital-twin/districtGeometry.js';
import { transitionPath } from '../../src/components/digital-twin/presentation.js';

const folder = process.env.CV_M6B1_CAPTURE ?? '/tmp/cv-6c-evidence';
const stage = process.env.CV_M6B1_STAGE;
const errors = [], api = [];
const views = [['Reset camera', 'reset'], ['Overhead', 'overhead'], ['Street level', 'street']];
ws.addEventListener('message', ({ data }) => {
  const { method, params } = JSON.parse(data);
  if (method === 'Runtime.exceptionThrown') errors.push(params.exceptionDetails.text);
  if (method === 'Network.loadingFailed' && !params.canceled) errors.push(params.errorText);
  if (method === 'Network.responseReceived' && params.response.status >= 400) errors.push(params.response.url);
  if (method === 'Network.requestWillBeSent' && /^\/api(?:\/|$)/.test(new URL(params.request.url).pathname)) {
    api.push(params.request.url);
  }
});

async function media(reduce) {
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: reduce ? 'reduce' : 'no-preference' }] });
}

async function viewport(width, height, mobile = false) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
}

async function shot(name, scene = true) {
  const options = { format: 'png', captureBeyondViewport: true };
  if (scene) {
    options.clip = await run(`(() => {
      const r = document.querySelector('.dt-viewport').getBoundingClientRect();
      return {x:r.x+scrollX,y:r.y+scrollY,width:r.width,height:r.height,scale:1};
    })()`);
  }
  const { data } = await send('Page.captureScreenshot', options);
  await writeFile(`${folder}/${name}.png`, Buffer.from(data, 'base64'));
}

async function snapshot(name) {
  const old = await run("document.querySelector('.dt-tracking-diagnostic pre')?.textContent");
  await run("dispatchEvent(new KeyboardEvent('keydown', {altKey:true,shiftKey:true,code:'KeyD'}))");
  const data = JSON.parse(await until(`(() => {
    const value = document.querySelector('.dt-tracking-diagnostic pre')?.textContent;
    return value && value !== ${JSON.stringify(old ?? null)} && value;
  })()`));
  await writeFile(`${folder}/${name}.json`, JSON.stringify(data, null, 2));
  assert.equal(data.actorMarkers, 30);
  assert.deepEqual(data.duplicateIds, []);
  assert.equal(data.actors.filter(actor => actor.id.startsWith('P-')).length, 18);
  assert.ok(data.actors.every(actor => actor.markerOwners === 1));
  return data;
}

async function switchQuery(key, value) {
  await run(`(() => {
    const url = new URL(location.href);
    url.searchParams.set(${JSON.stringify(key)}, ${JSON.stringify(value)});
    history.replaceState(history.state, '', url);
    dispatchEvent(new PopStateEvent('popstate', {state:history.state}));
  })()`);
  await delay(550);
}

async function focus(name) {
  await run(`button(${JSON.stringify(name)})`);
  await delay(2250);
}

async function injectPose(position, target, fov) {
    await run(`(() => {
      const {camera,controls,internal} = twin(), store = internal.subscribers[0].store;
      const saved = [camera.position.clone(), controls.target.clone(), camera.fov];
      const restore = () => { camera.position.copy(saved[0]); controls.target.copy(saved[1]); camera.fov=saved[2]; camera.updateProjectionMatrix(); camera.lookAt(controls.target); };
      const a = internal.subscribe({current:restore}, -2, store);
      const b = internal.subscribe({current:() => {
        camera.position.set(...${JSON.stringify(position)}); controls.target.set(...${JSON.stringify(target)});
        camera.fov=${fov}; camera.updateProjectionMatrix(); camera.lookAt(controls.target);
      }}, -0.625, store);
      window.restore = () => { a(); b(); restore(); };
    })()`);
}

async function foreground() {
  await media(true);
  await navigate('&trackingDebug=1&presentation=0');
  await run("quality('ultra'); document.querySelector('.dt-viewport').scrollIntoView()");
  await until("!!model('P-08') && !!model('C-05') && document.querySelector('.dt-quality-value').textContent === 'ultra'");
  await until("!!twin().scene.getObjectByName('Expanded district')");
  await delay(900);
  await run("window.owners = [...document.querySelectorAll('[data-actor-id]')]; window.initialCanvas = twin().gl.domElement; void 0;");
  await switchQuery('environment', '0');
  assert.equal(await run("Boolean(twin().scene.getObjectByName('Expanded district'))"), false);
  await switchQuery('environment', '1');
  for (const [button, name] of views) {
    await focus(button);
    await shot(`original-${name}`);
  }
  await switchQuery('presentation', '1');
  await until("!!document.querySelector('.dt-presentation')");
  assert.ok(await run("initialCanvas === twin().gl.domElement && owners.every((node, i) => node === document.querySelectorAll('[data-actor-id]')[i])"));
  for (const [button, name] of views) {
    await focus(button);
    await shot(`improved-${name}`);
  }
  await focus('Cinematic');
  await shot('final-cinematic');
  const initial = await snapshot('final-cinematic');
  assert.match(initial.renderer.gpu, /Intel/i);
  assert.equal(initial.tick, 0);
  assert.ok(await run("Array.from(document.querySelectorAll('button')).find(b => b.textContent === 'Camera drift').disabled"));

  // Inject authored framing alternatives after camera constraints, only in
  // this paused browser comparison. Each candidate stays outside buildings.
  const alternatives = [
    ['avenue', [10, 25, 33], [0, 1, -1], 43],
    ['diagonal', [25, 23, 13], [0, 0.7, 0], 46],
    ['low', [29, 12, 4], [0, 0.7, 0], 48],
  ];
  for (const [name, position, target, fov] of alternatives) {
    await injectPose(position, target, fov);
    await delay(250);
    await shot(`candidate-${name}`);
    await snapshot(`candidate-${name}`);
    await run('restore()');
  }
  await media(false);
  await until("!Array.from(document.querySelectorAll('button')).find(b => b.textContent === 'Camera drift').disabled");
  const transition = await run(`new Promise(resolve => {
    const rows = [];
    const start = performance.now();
    button('Street level');
    function sample(now) {
      const {camera, controls} = twin();
      rows.push({ms:now-start,position:camera.position.toArray(),target:controls.target.toArray()});
      if(now-start < 2400) requestAnimationFrame(sample); else resolve(rows);
    }
    requestAnimationFrame(sample);
  })`);
  const distance = (a, b) => Math.hypot(...a.map((value, i) => value - b[i]));
  assert.ok(transition.filter((row, i) => i && distance(row.position, transition[i - 1].position) > 0.04).length > 6);
  assert.ok(distance(transition.at(-1).position, [-14, 2.65, 3.9]) < 0.05);
  const actualBounds = [...createBuildingOccluders(BUILDINGS), ...districtCollisionBounds(3)];
  for (let i = 1; i < transition.length; i++) {
    const from = new Vector3(...transition[i - 1].position), to = new Vector3(...transition[i].position);
    assert.equal(transitionPath(from, to, actualBounds, 0.2)?.length, 1, JSON.stringify({ from, to }));
  }
  const street = await snapshot('transition-street');
  assert.equal(street.tick, 0);
  await run("button('Overhead')");
  await delay(180);
  const cursor = await run(`(() => {
    const r = twin().gl.domElement.getBoundingClientRect();
    return {x:Math.round(r.left+r.width/2), y:Math.round(Math.max(0,r.top)+150)};
  })()`);
  await send('Input.dispatchMouseEvent', {type:'mousePressed', button:'left', clickCount:1, ...cursor});
  await send('Input.dispatchMouseEvent', {type:'mouseMoved', button:'left', buttons:1, x:cursor.x+45, y:cursor.y+20});
  await send('Input.dispatchMouseEvent', {type:'mouseReleased', button:'left', x:cursor.x+45, y:cursor.y+20});
  await delay(2600);
  const interrupted = await snapshot('transition-interrupted');
  assert.ok(distance(interrupted.camera.position, [0, 64, 3]) > 5);
  await writeFile(`${folder}/transition-samples.json`, JSON.stringify({ transition, interrupted: interrupted.camera }, null, 2));

  await focus('Overhead');
  const selection = await run(`(() => {
    const {camera,gl} = twin();
    const p = actor('C-03').position.clone();
    p.y+=0.55; p.project(camera);
    const r = gl.domElement.getBoundingClientRect();
    return {x:r.left+(p.x+1)*r.width/2,y:r.top+(1-p.y)*r.height/2};
  })()`);
  await send('Input.dispatchMouseEvent', {type:'mouseMoved', ...selection});
  await send('Input.dispatchMouseEvent', {type:'mousePressed', button:'left', clickCount:1, ...selection});
  await send('Input.dispatchMouseEvent', {type:'mouseReleased', button:'left', clickCount:1, ...selection});
  await until("document.body.textContent.includes('Selected: C-03')");
  await shot('tracking-selection');
  await focus('Cinematic');
  for (const [name, w, h, mobile] of [
    ['desktop-1366', 1366, 768], ['desktop-1920', 1920, 1080], ['desktop-1280',1280,720],
    ['tablet',820,1180,true], ['mobile-portrait',390,844,true], ['mobile-landscape',844,390,true],
  ]) {
    await viewport(w, h, mobile);
    await delay(450);
    await run("window.scrollTo(0, 0)");
    const data = await snapshot(name);
    assert.equal(data.tick, 0);
    assert.ok(await run("initialCanvas === twin().gl.domElement && owners.every((node, i) => node === document.querySelectorAll('[data-actor-id]')[i])"));
    data.viewport.canvasRect.forEach((value, i) => assert.ok(Math.abs(value - data.viewport.overlayRect[i]) < 1));
    assert.ok(await run("document.documentElement.scrollWidth <= innerWidth + 1 && !!document.querySelector('[aria-label=\"Simulated population history\"]')"));
    await shot(name, false);
    await shot(`${name}-scene`);
  }
  await viewport(1366, 768);
  await injectPose([-31, 4, -56], [0, 0.8, 0], 48);
  await delay(350);
  const forced = await snapshot('forced-presentation-occlusion');
  assert.equal(forced.tick, 0);
  assert.deepEqual(forced.camera.position, [-31, 4, -56]);
  for (const id of ['P-04', 'P-17', 'C-03']) {
    const record = forced.actors.find(actor => actor.id === id);
    assert.equal(record.markers[0].box, null);
    assert.equal(record.markers[0].label, null);
    assert.equal(await run(`document.querySelector('[data-actor-id="${id}"]').getClientRects().length`), 0);
  }
  await shot('forced-presentation-occlusion');
  await run('restore()');
  for (const name of ['low', 'standard', 'high', 'ultra', 'auto']) {
    await run(`quality('${name}')`);
    await until(`document.querySelector('.dt-controls select').value === '${name}'`);
    if (name !== 'auto') await until(`document.querySelector('.dt-quality-value').textContent === '${name}'`);
  }
  await run("button('Camera drift')");
  const before = await run('twin().camera.position.toArray()');
  await delay(700);
  const drifting = await run('twin().camera.position.toArray()');
  assert.ok(distance(before, drifting) > 0.05);
  await media(true);
  await delay(400);
  const reduced = await run('twin().camera.position.toArray()');
  await delay(450);
  assert.deepEqual(await run('twin().camera.position.toArray()'), reduced);
  await run("button('Street level')");
  await delay(150);
  assert.ok(distance(await run('twin().camera.position.toArray()'), [-14, 2.65, 3.9]) < 0.05);
  await snapshot('reduced-motion');
  await run("button('Resume')");
  await delay(450);
  assert.ok((await snapshot('resumed')).tick > 0);
  await run("document.querySelector('.dt-viewport canvas').dispatchEvent(new Event('webglcontextlost',{cancelable:true}))");
  await until("!!document.querySelector('.dt-schematic')");
  await run("button('Retry 3D')");
  await until("!!twin() && !!actor('P-04')");
}

async function performanceCheck() {
  await media(false);
  const start = performance.now();
  await navigate(stage === 'matched' ? '&presentation=0' : '&presentation=1');
  await until('twin().gl.info.render.calls > 0');
  const firstDrawMs = performance.now() - start;
  await until("!!model('P-08') && !!model('C-05') && document.querySelector('.dt-quality-value').textContent !== '—'");
  const sampleModelsMs = performance.now() - start;
  const gpu = await run(`(() => {
    const gl=twin().gl.getContext(), info=gl.getExtension('WEBGL_debug_renderer_info');
    return gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
  })()`);
  assert.match(gpu, /Intel/i);
  console.log(JSON.stringify({kind:'cold', gpu, firstDrawMs, sampleModelsMs}));
  await run("document.querySelector('.dt-viewport').scrollIntoView()");
  let configurations = stage === 'matched' ? views : [...views, ['Cinematic','cinematic'],
    ['Cinematic','drift'], ['Cinematic','tracking-off'], ['Cinematic','transitions']];
  if (stage === 'warm') {
    const selected = (process.env.CV_6C_WARM_VIEWS ?? 'reset,overhead,street').split(',');
    configurations = views.filter(([, name]) => selected.includes(name));
    assert.ok(configurations.length, 'Expected a primary view for the warm recheck');
  }
  for (const [button, name] of configurations) {
    await focus(button);
    if (stage === 'warm') {
      // Use the production quality control to warm the tiers before testing
      // Auto again. Leave the renderer, scene and simulation session mounted.
      for (const preset of ['low', 'standard', 'high', 'ultra']) {
        await run(`quality('${preset}')`);
        await until(`document.querySelector('.dt-quality-value').textContent === '${preset}'`);
        await delay(1800);
      }
      await run("quality('auto')");
      await until("document.querySelector('.dt-controls select').value === 'auto'");
      await delay(2200);
    }
    if (name === 'drift') await run("button('Camera drift')");
    if (name === 'tracking-off') await run("button('Camera drift'); button('Tracking overlays')");
    if (name === 'transitions') await run("button('Tracking overlays')");
    const duration = ['reset', 'overhead', 'street'].includes(name) && stage !== 'matched' ? 61500 : 13000;
    const stats = await run(`new Promise(resolve => {
      let start, last, frames=0, phaseStart, phase=0, measured=0, switchAt=0;
      const rows=[], {internal}=twin(), store=internal.subscribers[0].store;
      const stop1=internal.subscribe({current:()=>{phaseStart=performance.now()}},-.76,store);
      const stop2=internal.subscribe({current:()=>{phase+=performance.now()-phaseStart;measured++}},-.74,store);
      function frame(now) {
        start??=now;last??=now;
        const elapsed=now-last;
        if (${name === 'transitions'} && now-start>=switchAt) {
          button(['Reset camera','Street level','Overhead','Cinematic'][Math.floor(switchAt/1800)%4]);
          switchAt+=1800;
        }
        if(elapsed>=1000){
          const {render,memory}=twin().gl.info;
          rows.push({fps:frames*1000/elapsed,frameMs:elapsed/frames,calls:render.calls,
            triangles:render.triangles,quality:document.querySelector('.dt-quality-value').textContent,...memory});
          last=now;frames=0;
        }
        frames++;
        if(now-start<${duration}) requestAnimationFrame(frame);
        else {stop1();stop2();resolve({rows,duration:now-start,cameraPhaseMs:phase/measured});}
      }
      requestAnimationFrame(frame);
    })`);
    assert.ok(stats.rows.length >= (duration > 60000 ? 60 : 11));
    console.log(JSON.stringify({kind:'performance', name, ...stats}));
  }
}

async function matchedOverhead() {
  // Keep the project, actor tick, viewport and quality fixed while comparing
  // the two cameras. Let both modes load their models and shaders first.
  await media(true);
  await navigate('&presentation=0');
  await run("quality('ultra'); document.querySelector('.dt-viewport').scrollIntoView()");
  await until("!!model('P-08') && !!model('C-05') && document.querySelector('.dt-quality-value').textContent === 'ultra'");
  await focus('Overhead');
  await switchQuery('presentation', '1');
  await focus('Overhead');
  for (const mode of ['0', '1', '0', '1']) {
    await switchQuery('presentation', mode);
    await focus('Overhead');
    const measurement = await run(`new Promise(resolve => {
      const rows = [];
      let start, last, frames = 0;
      function frame(now) {
        start ??= now; last ??= now;
        if (now - last >= 1000) {
          const {render, memory} = twin().gl.info;
          rows.push({fps:frames*1000/(now-last),calls:render.calls,triangles:render.triangles,...memory});
          last=now; frames=0;
        }
        frames++;
        if (now - start < 18500) requestAnimationFrame(frame); else resolve(rows);
      }
      requestAnimationFrame(frame);
    })`);
    assert.ok(measurement.length >= 17);
    console.log(JSON.stringify({kind:'overhead-ultra', mode, rows:measurement,
      viewport:await run('twin().size'), paused:await run("[...document.querySelectorAll('button')].some(b=>b.textContent==='Resume')")}));
  }
}

try {
  for (const domain of ['Page', 'Runtime', 'Network']) await send(`${domain}.enable`);
  await send('Page.bringToFront');
  await viewport(1366, 768);
  await send('Page.addScriptToEvaluateOnNewDocument', { source: initialize });
  if (stage === 'performance' || stage === 'matched' || stage === 'warm') await performanceCheck();
  else if (stage === 'overhead-match') await matchedOverhead();
  else await foreground();
  assert.deepEqual(errors, []);
  assert.deepEqual(api, []);
  console.log(JSON.stringify({kind:'result', stage, errors, api}));
} finally {
  ws.close();
}
