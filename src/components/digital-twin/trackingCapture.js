import { Vector2 } from 'three';
import { STEP_SECONDS } from './simulation.js';

export function createTrackingCapture() {
  let ready = false;
  let pending = null;
  const events = [];
  return {
    events,
    connect() {
      ready = true;
      return () => { ready = false; pending = null; };
    },
    request(request) {
      if (!ready) return false;
      pending = request;
      return true;
    },
    take() {
      const request = pending;
      pending = null;
      return request;
    },
    cancel() { pending = null; },
  };
}

export function watchSceneRender(scene, render) {
  const previous = scene.onAfterRender;
  function afterRender(...args) {
    previous.apply(this, args);
    render(...args);
  }
  scene.onAfterRender = afterRender;
  return () => {
    if (scene.onAfterRender === afterRender) scene.onAfterRender = previous;
  };
}

export function rememberTrackingEvent(events, event) {
  events.push(event);
  if (events.length > 96) events.shift();
}

const rectangle = node => {
  const { x, y, width, height } = node.getBoundingClientRect();
  return [x, y, width, height];
};

function styleState(node) {
  const { contain, willChange, transform, opacity, position, isolation, overflow, zIndex } = getComputedStyle(node);
  return { contain, willChange, transform, opacity, position, isolation, overflow, zIndex };
}

function overlayState(viewport, markers, makeImage) {
  const overlay = viewport.querySelector('.dt-overlay');
  if (!overlay) return { entries: [], style: null, rect: null, image: null };
  const rect = rectangle(overlay);
  const relative = node => rectangle(node).map((value, index) => index < 2 ? value - rect[index] : value);
  const entries = [...overlay.querySelectorAll('[data-actor-id]')].map(marker => {
    const [box, tag] = marker.children;
    const visible = getComputedStyle(marker).display !== 'none';
    const tagStyle = getComputedStyle(tag);
    return {
      id: marker.dataset.actorId, tag: tag.textContent, owner: markers.get(marker.dataset.actorId) === marker,
      box: visible ? relative(box) : null,
      label: visible && tagStyle.visibility === 'visible' ? relative(tag) : null,
      transform: tagStyle.transform,
      color: tagStyle.backgroundColor,
      selected: marker.classList.contains('is-selected'),
    };
  });

  let image = null;
  if (makeImage && rect[2] > 0 && rect[3] > 0) {
    // Reconstruct from layout coordinates independently of Chrome's overlay paint.
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(rect[2]);
    canvas.height = Math.ceil(rect[3]);
    const context = canvas.getContext('2d');
    if (context) {
      for (const entry of [...entries].sort((a, b) => Number(a.selected) - Number(b.selected))) {
        if (!entry.box) continue;
        const [x, y, width, height] = entry.box;
        const line = entry.selected ? 2 : 1;
        context.strokeStyle = entry.selected ? 'white' : entry.color;
        context.lineWidth = line;
        context.strokeRect(x + line / 2, y + line / 2, width - line, height - line);
      }
      context.font = '600 10px monospace';
      context.textBaseline = 'top';
      for (const { label, color, tag } of entries) {
        if (!label) continue;
        context.fillStyle = color;
        context.fillRect(...label);
        context.fillStyle = 'white';
        context.fillText(tag, label[0] + 3, label[1] + 2);
      }
      image = canvas.toDataURL('image/png');
    }
  }
  return { entries, style: styleState(overlay), rect, image };
}

export function captureTrackingFrame({ simulation, scene, gl, camera, controls, size, viewport, markers, settings, events, images }) {
  const timestamp = new Date().toISOString();
  const families = new Map(simulation.actors.map(actor => [actor.id, []]));
  scene.traverse(node => families.get(node.name)?.push(node));
  const overlay = overlayState(viewport, markers, images);
  const ids = overlay.entries.map(entry => entry.id);
  const context = gl.getContext();
  const gpu = context.getExtension('WEBGL_debug_renderer_info');
  const bounds = new Vector2();
  const browserViewport = window.visualViewport;
  const snapshot = {
    timestamp, tick: Math.round(simulation.time / STEP_SECONDS), time: simulation.time,
    renderTime: simulation.renderTime, alpha: simulation.alpha,
    ...settings,
    dpr: window.devicePixelRatio, userAgent: navigator.userAgent,
    viewport: {
      scene: { ...size }, canvasRect: rectangle(gl.domElement), overlayRect: overlay.rect,
      scroll: [window.scrollX, window.scrollY], window: [window.innerWidth, window.innerHeight],
      visual: browserViewport && [browserViewport.offsetLeft, browserViewport.offsetTop,
        browserViewport.width, browserViewport.height, browserViewport.scale],
    },
    camera: {
      position: camera.position.toArray(), rotation: camera.quaternion.toArray(),
      target: controls?.target?.toArray() ?? null, fov: camera.fov, near: camera.near, far: camera.far,
      projection: camera.projectionMatrix.toArray(),
    },
    renderer: {
      autoClear: gl.autoClear, autoClearColor: gl.autoClearColor, autoClearDepth: gl.autoClearDepth,
      autoClearStencil: gl.autoClearStencil, context: context.getContextAttributes(),
      toneMapping: gl.toneMapping, exposure: gl.toneMappingExposure, outputColorSpace: gl.outputColorSpace,
      fog: scene.fog && { color: scene.fog.color.getHexString(), near: scene.fog.near, far: scene.fog.far },
      districtReflection: scene.userData.districtReflection ?? null,
      pixelRatio: gl.getPixelRatio(), buffer: gl.getDrawingBufferSize(bounds).toArray(),
      scissorTest: gl.getScissorTest(),
      capturePass: 'main scene after render', target: null,
      shadow: { enabled: gl.shadowMap.enabled, type: gl.shadowMap.type },
      counters: { ...gl.info.render },
      gpu: gpu && context.getParameter(gpu.UNMASKED_RENDERER_WEBGL),
    },
    compositing: { overlay: overlay.style, viewport: styleState(viewport), canvas: styleState(gl.domElement) },
    actorMarkers: ids.length,
    duplicateIds: [...new Set(ids.filter((id, index) => ids.indexOf(id) !== index))],
    duplicateSimulationIds: simulation.actors.map(actor => actor.id)
      .filter((id, index, all) => all.indexOf(id) !== index),
    visibleLabels: overlay.entries.filter(entry => entry.label).length,
    recentEvents: [...events],
    reportedIds: ['C-10', 'C-03', 'P-16', 'C-04', 'C-02', 'P-08', 'P-18'],
    actors: simulation.actors.map(actor => {
      const groups = families.get(actor.id);
      const representations = groups.flatMap(group => {
        const models = group.children.filter(node => node.userData.trackingBounds);
        const fallbacks = group.children.filter(node => !node.userData.trackingBounds);
        return [...models.map(node => ({ node, fallback: false })),
          ...(fallbacks.length ? [{ node: group, fallback: true, roots: fallbacks }] : [])].map(({ node, fallback, roots }) => {
          let visibleMeshes = 0;
          if (group.visible) {
            for (const root of roots ?? [node]) root.traverseVisible(child => {
              if (child.isMesh && child.layers.test(camera.layers)) visibleMeshes++;
            });
          }
          return { uuid: node.uuid, fallback, visibleMeshes, asset: node.userData.trackingAsset ?? null };
        });
      });
      const markerEntries = overlay.entries.filter(entry => entry.id === actor.id);
      const scenePosition = groups[0]?.matrixWorld.elements.slice(12, 15) ?? null;
      return {
        id: actor.id, active: actor.active, world: [actor.x, actor.y, actor.z],
        previous: [actor.previousX, actor.y, actor.previousZ],
        // Hidden groups retain their last assigned transform until reactivation.
        interpolated: groups[0]?.visible && actor.active ? scenePosition : null,
        scenePosition,
        sceneInstances: groups.length, representations,
        visibleMeshes: representations.reduce((sum, representation) => sum + representation.visibleMeshes, 0),
        fallbackInstances: representations.filter(representation => representation.fallback).length,
        markerOwners: markerEntries.filter(entry => entry.owner).length,
        markers: markerEntries, transform: markerEntries[0]?.transform ?? 'none',
      };
    }),
  };
  return { snapshot, overlayImage: overlay.image };
}
