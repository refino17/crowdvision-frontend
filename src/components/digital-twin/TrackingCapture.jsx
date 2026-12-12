import { useEffectEvent, useLayoutEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { captureTrackingFrame, rememberTrackingEvent, watchSceneRender } from './trackingCapture.js';

export default function TrackingCapture({ diagnostic, simulation, viewport, markers, settings }) {
  const { scene, gl, camera, controls, size } = useThree();
  const observed = useRef(new Map());
  const explicitClear = settings.explicitClear;

  useFrame(() => {
    if (explicitClear && gl.getRenderTarget() === null) gl.clear(true, true, true);
  }, -0.25);

  const finishCapture = useEffectEvent(request => {
    const { snapshot, overlayImage } = captureTrackingFrame({
      simulation, scene, gl, camera, controls, size, viewport: viewport.current,
      markers: markers.current, settings, events: diagnostic.events, images: request.images,
    });
    // Read before returning to the browser, while the default framebuffer is valid.
    let canvasImage = null;
    if (request.images) {
      try {
        canvasImage = gl.domElement.toDataURL('image/png');
      } catch (error) {
        snapshot.canvasCaptureError = String(error);
      }
    }
    request.finish({ snapshot, canvasImage, overlayImage });
  });

  useLayoutEffect(() => {
    const disconnect = diagnostic.connect();
    const actors = new Map(simulation.actors.map(actor => [actor.id, actor]));
    const history = observed.current;
    const unwatch = watchSceneRender(scene, () => {
      if (gl.getRenderTarget() !== null) return;
      for (const group of scene.children) {
        const actor = actors.get(group.name);
        if (!actor) continue;
        const model = group.children.find(child => child.userData.trackingBounds);
        const representation = model?.uuid ?? group.children[0]?.uuid ?? null;
        const old = history.get(actor.id);
        if (old && old.progress - actor.progress > actor.span / 2) {
          rememberTrackingEvent(diagnostic.events, { type: 'recycle', id: actor.id,
            from: old.progress, to: actor.progress, time: simulation.time });
        }
        if (old && old.representation !== representation) {
          rememberTrackingEvent(diagnostic.events, { type: 'representation', id: actor.id,
            from: old.representation, to: representation, asset: model?.userData.trackingAsset ?? null,
            time: simulation.time });
        }
        history.set(actor.id, { progress: actor.progress, representation });
      }
      const request = diagnostic.take();
      if (!request) return;
      finishCapture(request);
    });
    return () => {
      unwatch();
      disconnect();
    };
  }, [diagnostic, simulation, scene, gl]);

  return null;
}
