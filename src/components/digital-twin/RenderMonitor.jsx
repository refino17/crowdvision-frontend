import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';

export function ContextWatch({ onLost }) {
  const canvas = useThree(state => state.gl.domElement);

  useEffect(() => {
    function lost(event) {
      event.preventDefault();
      onLost();
    }
    canvas.addEventListener('webglcontextlost', lost);
    return () => canvas.removeEventListener('webglcontextlost', lost);
  }, [canvas, onLost]);
  return null;
}

export function FirstSceneFrame({ onReady }) {
  // At priority zero these counters describe the previous completed draw.
  useFrame(({ gl }) => {
    if (gl.info.render.calls > 0) onReady();
  });
  return null;
}

export default function RenderMonitor({ onSample }) {
  const window = useRef({ frames: 0, seconds: 0 });

  useFrame(({ gl }, delta) => {
    const sample = window.current;
    if (document.hidden || delta > 1) {
      sample.frames = 0;
      sample.seconds = 0;
      return;
    }
    sample.frames++;
    sample.seconds += delta;
    if (sample.seconds < 1) return;
    onSample({
      fps: sample.frames / sample.seconds,
      frameTime: sample.seconds * 1000 / sample.frames,
      calls: gl.info.render.calls,
      triangles: gl.info.render.triangles,
    });
    sample.frames = 0;
    sample.seconds = 0;
  });
  return null;
}

export function LandingSceneFrame({ vehicles, pedestrians, buildings, onReady }) {
  const previous = useRef(false);
  useFrame(({ gl, scene }) => {
    if (!gl.info.render.calls) return;
    const actors = scene.children.filter(node => node.children.some(child => child.userData.trackingBounds));
    const street = scene.getObjectByName('Street infrastructure');
    const complete = actors.filter(node => /^[CT]-/.test(node.name)).length >= vehicles &&
      actors.filter(node => node.name.startsWith('P-')).length >= pedestrians &&
      scene.children.filter(node => node.name.includes('Office')).length >= buildings &&
      Boolean(street?.children[0]?.material.map && street.children[1]?.material.map);
    if (complete && previous.current) onReady();
    previous.current = complete;
  });
  return null;
}
