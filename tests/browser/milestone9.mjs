import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { ws, send, run, until, delay, initialize } from './chrome.mjs';

const path = process.env.CV_M6B1_CAPTURE;
const stage = process.env.CV_M6B1_STAGE;
const origin = `http://127.0.0.1:${process.env.CV_PREVIEW_PORT}`;
const save = (name, data) => writeFile(`${path}/${name}.json`, JSON.stringify(data, null, 2));
const requests = [];
const failures = [];
const fixture = Buffer.from(JSON.stringify({
  status: 'online', running: false, events: [], reports: [], notifications: [], incidents: [],
  anomalies: [], evidence: [], camera_profiles: [], cameras: [], profiles: [], chart_data: [],
})).toString('base64');
ws.addEventListener('message', ({ data }) => {
  const { method, params } = JSON.parse(data);
  if (method === 'Network.requestWillBeSent') requests.push(new URL(params.request.url).pathname);
  if (method === 'Runtime.exceptionThrown') failures.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
  if (method === 'Fetch.requestPaused') {
    void send('Fetch.fulfillRequest', {
      requestId: params.requestId, responseCode: 200, body: fixture,
      responseHeaders: [{name:'Content-Type', value:'application/json'}, {name:'Access-Control-Allow-Origin',value:'*'}],
    });
  }
});

async function open(route, ready) {
  await send('Page.navigate', { url: origin+route });
  await until(`location.pathname+location.search===${JSON.stringify(route)} && (${ready})`);
}

const landing = "!!document.querySelector('.cv8')";
const classic = "!!document.querySelector('.cv-landing')";
const ready = "!!document.querySelector('[data-scene-ready=true]') && !!twin()";
const alive = "cv9Contexts.filter(ref=>{const gl=ref.deref();return gl&&!gl.isContextLost()}).length";
const headings = () => run("[...document.querySelectorAll('main h1,main h2')].slice(0,8).map(n=>n.textContent.trim())");
async function screenshot(name) {
  const {data} = await send('Page.captureScreenshot',{format:'png'});
  await writeFile(`${path}/${name}.png`,Buffer.from(data,'base64'));
}
const probe = `
  window.cv9Contexts = [];
  const native = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function(type,...rest) {
    const context=native.call(this,type,...rest);
    if(context && type.startsWith('webgl') && !cv9Contexts.some(r=>r.deref()===context)) cv9Contexts.push(new WeakRef(context));
    return context;
  };
`;

try {
  for (const domain of ['Page','Runtime','Network','Performance']) await send(`${domain}.enable`);
  await send('Page.bringToFront');
  await send('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false});
  await send('Page.addScriptToEvaluateOnNewDocument',{source:initialize+probe});
  if (stage === 'extended') {
    await open('/',landing);
    await delay(1500);
    if (!await run('!!twin()')) await run("document.querySelector('.cv8-primary').click()");
    await until(ready);
    const gpu=await run(`(()=>{const gl=twin().gl.getContext(),e=gl.getExtension('WEBGL_debug_renderer_info');return gl.getParameter(e.UNMASKED_RENDERER_WEBGL)})()`);
    assert.match(gpu,/Intel/i);
    for(let minute=1;minute<=15;minute++) {
      const data=await run(`new Promise(resolve=>{
        let start,last,count=0,previous,max=0;const windows=[];
        function frame(now){
          start??=now;last??=now;previous??=now;max=Math.max(max,now-previous);previous=now;
          if(now-last>=1000){windows.push(count*1000/(now-last));last=now;count=0}count++;
          if(now-start<60000) requestAnimationFrame(frame);
          else resolve({duration:now-start,max,windows,resources:{...twin().gl.info.memory},
            draws:{...twin().gl.info.render},live:${alive}});
        }
        requestAnimationFrame(frame);
      })`);
      assert.equal(data.live,1);
      await save('minute-'+minute,data);
      console.log(JSON.stringify({minute,min:Math.min(...data.windows),resources:data.resources}));
    }
    await screenshot('extended-final');
    assert.ok(!requests.some(p=>p.startsWith('/api/')));
  } else {
    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    if (stage === 'routes') {
      await send('Fetch.enable',{patterns:[{urlPattern:'*/api/*'}]});
      await open('/',landing);
      assert.equal(await run('document.querySelectorAll("canvas").length'),0);
      await screenshot('candidate-default');
      await open('/?landing=0',classic);
      await open('/?landing=1',landing);
      await open('/digital-twin',"!!document.querySelector('.dt-page')");
      await screenshot('digital-twin');
      const checks=[];
      for(const route of ['dashboard','monitoring','sources','events','incidents','analytics','anomalies','evidence','reports','exports','audit','settings']) {
        const mount="!!document.querySelector('main h1, main h2') && !document.querySelector('.cv8,.dt-page')";
        await run(`location.replace(${JSON.stringify(origin+'/'+route)})`);
        await until(`location.pathname===${JSON.stringify('/'+route)} && (${mount})`);
        const first=await headings();
        const time=await run('performance.timeOrigin');
        await send('Page.reload');
        await until(`performance.timeOrigin!==${time} && (${mount})`);
        const refreshed=await headings();
        assert.deepEqual(refreshed,first);
        checks.push({route,first,refreshed});
        if(route==='dashboard'||route==='monitoring') await screenshot(route);
      }
      await open('/dashboard',"!!document.querySelector('main h1, main h2')");
      await delay(1000);
      const start=requests.filter(p=>p==='/api/summary').length;
      await delay(14800);
      assert.ok(requests.filter(p=>p==='/api/summary').length>start);
      await run("window.history.back()");
      await until("location.pathname==='/settings'");
      await run("window.history.forward()");
      await until("location.pathname==='/dashboard'");
      await open('/',landing);
      await run("document.querySelector('.cv8-top-action').click()");
      await until("location.pathname==='/dashboard' && !!document.querySelector('main h1, main h2')");
      await screenshot('homepage-to-dashboard');
      await run("history.back()");
      await until(`location.pathname==='/' && ${landing}`);
      const before=requests.filter(p=>p.startsWith('/api/')).length;
      await delay(15800);
      assert.equal(requests.filter(p=>p.startsWith('/api/')).length,before);
      await save('routes',{checks,api:requests.filter(p=>p.startsWith('/api/')),failures,fixture:true});
    } else if (stage === 'navigation') {
      await open('/',landing);
      await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
      await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
      assert.ok(await run("document.activeElement.matches(':focus-visible')"));
      await screenshot('keyboard-focus');
      const samples=[];
      for(let cycle=1;cycle<=10;cycle++) {
        await run("document.querySelector('.cv8-primary').click()");
        await until(ready);
        assert.equal(await run(alive),1);
        if(cycle===1) {
          const stats=await run(`(() => {
            const items=[...document.querySelectorAll('.cv8-stats b')].map(x=>+x.textContent);
            return {status:document.querySelector('.cv8-running').textContent,items,
              v:twin().scene.children.filter(x=>/^[CT]-/.test(x.name)&&x.visible).length,
              p:twin().scene.children.filter(x=>/^P-/.test(x.name)&&x.visible).length,
              unique:new Set([...document.querySelectorAll('[data-actor-id]')].map(n=>n.dataset.actorId)).size};
          })()`);
          assert.deepEqual(stats.items,[stats.v,stats.p]);
          assert.equal(stats.status,'Paused');
          assert.equal(stats.unique,30);
          await save('intelligence',stats);
          await screenshot('intelligence-panel');
        }
        if(cycle%2===1) {
          await run("document.querySelector('.cv8-secondary').click()");
          await until("location.pathname==='/digital-twin' && !!twin()");
          await delay(600);
          assert.equal(await run(alive),1);
          await run("document.querySelector('.dt-page header a').click()");
        } else {
          await run("document.querySelector('.cv8-footer a:last-child').click()");
          await until(classic);
          await run("history.back()");
        }
        await until(landing);
        await delay(550);
        assert.equal(await run(alive),0);
        samples.push({cycle,retired:await run(alive),requestCount:requests.length});
      }
      await save('navigation',samples);
      assert.ok(!requests.some(p=>p.startsWith('/api/')));
    } else if (stage === 'classic-default') {
      await open('/',classic);
      const initial=requests.length;
      await open('/?landing=1',landing);
      assert.ok(!requests.some(p=>p.startsWith('/api/')));
      await save('default',{initial,requests});
    }
  }
} finally {
  ws.close();
}
