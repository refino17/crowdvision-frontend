const targets = await (await fetch(`http://127.0.0.1:${process.env.CV_CHROME_PORT ?? 9225}/json/list`)).json();
const target = targets.find(candidate => candidate.type === 'page');
if (!target) throw new Error('No Chrome page found on the local DevTools port');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise(resolve => ws.addEventListener('open', resolve, { once: true }));
const pending = new Map();
let id = 0;
ws.onmessage = ({ data }) => {
  const msg = JSON.parse(data);
  if (!msg.id) return;
  const { resolve, reject } = pending.get(msg.id);
  pending.delete(msg.id);
  if (msg.error) reject(new Error(JSON.stringify(msg.error)));
  else resolve(msg.result);
};
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    pending.set(++id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function run(expression) {
  const reply = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (reply.exceptionDetails) throw Error(JSON.stringify(reply.exceptionDetails));
  return reply.result.value;
}

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(expr) {
  for (let i = 0; i < 300; i++) {
    const value = await run(expr);
    if (value) return value;
    await delay(100);
  }
  throw Error('Timed out: ' + expr);
}
const initialize = `
  window.twin = () => {
    const canvas = document.querySelector('canvas');
    if (!canvas) return;
    let fiber = canvas[Object.keys(canvas).find(k=> k.startsWith('__reactFiber'))];
    while (fiber) {
      for(let hook = fiber.memoizedState; hook && typeof hook === 'object'; hook = hook.next) {
        const state = hook.memoizedState?.current;
        if (state?.gl?.domElement === canvas && state.scene?.isScene) return state.get();
      }
      fiber = fiber.return;
    }
  };
  window.actor = id => twin()?.scene.getObjectByName(id);
  window.model = id => actor(id)?.children.find(child => child.userData.trackingBounds);
  window.mesh = id => model(id)?.getObjectByProperty('isMesh', true);
  window.button = name => Array.from(document.querySelectorAll('button')).find(b => b.textContent === name)?.click();
  window.quality = value => {
    const el = document.querySelector('.dt-controls select');
    el.value = value;
    el.dispatchEvent(new Event('change', {bubbles: true}));
  };
`;
const url = `http://127.0.0.1:${process.env.CV_PREVIEW_PORT ?? 4282}/digital-twin?performance=1`;
async function navigate(suffix) {
  const navigation = await send('Page.navigate', {url:url+suffix});
  if (navigation.errorText) throw Error(navigation.errorText);
  await until("typeof twin === 'function' && !!twin()");
}

export { ws, send, run, delay, until, initialize, navigate };
