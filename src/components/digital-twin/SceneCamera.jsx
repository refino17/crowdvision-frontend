import { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { Vector3 } from 'three';
import { cameraClearance, createCameraConstraint } from './cameraCollision';
import { cameraComposition, transitionPath, transitionProgress } from './presentation';

export default function SceneCamera({ view, bounds, presentation, motion, reducedMotion, landing = false }) {
  const controls = useRef();
  const viewport = useThree(state => state.size);
  const composition = useMemo(() => cameraComposition(view.name, presentation, viewport.width / Math.max(1, viewport.height)),
    [view.name, presentation, viewport.width, viewport.height]);
  const constrain = useMemo(() => createCameraConstraint(), []);
  const state = useRef(null);
  if (state.current === null) state.current = {
    pending: true, initialized: false, transition: null, drift: null, interacted: false,
    anchor: new Vector3(), pointerAngle: 0,
  };
  const interrupt = useCallback(() => {
    state.current.transition = null;
    state.current.drift = null;
    state.current.interacted = true;
  }, []);

  useLayoutEffect(() => {
    state.current.pending = true;
    state.current.interacted = false;
  }, [view, presentation]);

  useFrame(({ camera, pointer }, delta) => {
    const current = state.current;
    const orbit = controls.current;
    const { target } = orbit;
    let fov = current.interacted && current.lastComposition === composition ? camera.fov : composition.fov;
    current.lastComposition = composition;
    let cut = false;
    if (current.pending) {
      current.pending = false;
      const damping = orbit.enableDamping;
      orbit.enableDamping = false;
      orbit.update();
      orbit.enableDamping = damping;
      const end = new Vector3(...composition.position);
      const endTarget = new Vector3(...composition.target);
      // Preflight with the wider endpoint lens so the near plane stays
      // clear throughout the lens change as well as the camera movement.
      const vertical = Math.tan(Math.max(camera.fov, fov) * Math.PI / 360) / camera.zoom;
      const transitionClearance = camera.near * Math.hypot(1, vertical * camera.aspect, vertical) + 0.02;
      const path = presentation && current.initialized && !reducedMotion
        ? transitionPath(camera.position, end, bounds, transitionClearance) : null;
      current.drift = null;
      current.transition = null;
      if (path) {
        current.transition = {
          path, endTarget, startFov: camera.fov, startTarget: target.clone(), start: camera.position.clone(),
          elapsed: 0, total: path.length === 1 ? 0.95 : 2.1,
        };
      } else {
        camera.position.copy(end);
        target.copy(endTarget);
        orbit.update();
        cut = true;
      }
      current.initialized = true;
    }
    const transition = current.transition;
    if (transition && reducedMotion) {
      camera.position.copy(transition.path.at(-1));
      target.copy(transition.endTarget);
      current.transition = null;
      cut = true;
    } else if (transition) {
      const duration = transition.total / transition.path.length;
      transition.elapsed = Math.min(transition.total, transition.elapsed + delta);
      const index = Math.min(transition.path.length - 1, Math.floor(transition.elapsed / duration));
      const from = index ? transition.path[index - 1] : transition.start;
      camera.position.lerpVectors(from, transition.path[index],
        transitionProgress(transition.elapsed - index * duration, duration));
      const progress = transitionProgress(transition.elapsed, transition.total);
      target.lerpVectors(transition.startTarget, transition.endTarget, progress);
      fov = transition.startFov + (composition.fov - transition.startFov) * progress;
      if (transition.elapsed >= transition.total) current.transition = null;
    }

    if (!motion || reducedMotion || !presentation || view.name !== 'cinematic') {
      current.drift = null;
    } else if (!current.transition && !current.interacted && !transition) {
      if (current.drift === null) {
        current.anchor.copy(camera.position);
        current.drift = 0;
        current.pointerAngle = 0;
      }
      current.drift += delta;
      if (landing) {
        const desired = Math.max(-1, Math.min(1, pointer.x)) * 0.018;
        current.pointerAngle += (desired - current.pointerAngle) * (1 - Math.exp(-delta * 4));
      }
      const angle = 0.026 * Math.sin(current.drift * 0.55) + current.pointerAngle;
      const x = current.anchor.x - target.x, z = current.anchor.z - target.z;
      camera.position.set(target.x + x * Math.cos(angle) - z * Math.sin(angle),
        current.anchor.y, target.z + x * Math.sin(angle) + z * Math.cos(angle));
    }

    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    const corrected = constrain(camera.position, target, cameraClearance(camera), cut, bounds);
    if (corrected) interrupt();
    if (cut || transition || current.drift !== null || corrected) camera.lookAt(target);
  }, -0.75);

  return <OrbitControls ref={controls} makeDefault enableDamping minDistance={3} onStart={interrupt}
    enableZoom={!landing} enablePan={!landing} maxDistance={100} minPolarAngle={0.025} maxPolarAngle={Math.PI / 2 - 0.015} />;
}
