import { Component, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { AnimationMixer, Sphere } from 'three';
import { loadModel } from './assetLoading';
import { cloneModel, pedestrianClips } from './pedestrianAnimation';
import { modelAnimationTime, normalizeModel } from './modelAssets';
import { pedestrianDistance, pedestrianWalkWeight } from './pedestrianBehavior';
import { walkGroundOffset } from './pedestrianWalk';

class ModelBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function LoadedModel({ asset, simulation, actor, gltf, castsShadow }) {
  const { scene, animations } = gltf;
  const animation = useRef(null);
  const [animationFailed, setAnimationFailed] = useState(false);
  const { instance, model, mixer, clips, skeletons } = useMemo(() => {
    const clips = asset.character ? pedestrianClips(scene, animations, asset) : null;
    const { model, skeletons } = cloneModel(scene);
    const instance = normalizeModel(model, asset);
    model.traverse(child => {
      if (child.isMesh) child.receiveShadow = true;
      if (child.isSkinnedMesh && asset.walkBounds) {
        child.boundingBox = asset.walkBounds.clone();
        child.boundingSphere = child.boundingBox.getBoundingSphere(new Sphere());
      }
    });
    return { instance, model, mixer: clips ? new AnimationMixer(model) : null, clips, skeletons };
  }, [animations, asset, scene]);

  useLayoutEffect(() => {
    model.traverse(child => {
      if (child.isMesh) child.castShadow = castsShadow;
    });
  }, [model, castsShadow]);

  useLayoutEffect(() => {
    if (mixer) {
      animation.current = {
        pivot: model.parent, idle: mixer.clipAction(clips.idle), walk: mixer.clipAction(clips.walk),
        current: null, lastTime: null, onScreen: false,
      };
    }
    return () => {
      animation.current = null;
      mixer?.stopAllAction();
      mixer?.uncacheRoot(model);
      for (const skeleton of skeletons.values()) skeleton.dispose();
    };
  }, [clips, mixer, model, skeletons]);

  useFrame(() => {
    const state = animation.current;
    if (!actor.active || !state || animationFailed) return;
    if (!instance.parent) return;
    const { onScreen, reducedMotionRate } = instance.parent.userData;
    const enteredView = onScreen && !state.onScreen;
    state.onScreen = onScreen;
    const interval = !onScreen ? 1 / 12 : reducedMotionRate ? 1 / 30 : 0;
    if (!onScreen && !castsShadow) return;
    const idle = actor.speed <= 0;
    const action = idle ? state.idle : state.walk;
    const duration = idle ? clips.idle.duration : clips.walk.duration;
    const time = actor.pedestrian || idle
      ? simulation.renderTime : modelAnimationTime(asset, actor, simulation.renderTime, duration, instance.scale.x);
    if ((actor.pedestrian || action === state.current) && !enteredView &&
        (time === state.lastTime || Math.abs(time - state.lastTime) < interval)) return;
    try {
      if (actor.pedestrian) {
        const walkWeight = pedestrianWalkWeight(actor, simulation.alpha);
        const walkTime = pedestrianDistance(actor, simulation.alpha) / (asset.strideSpeed * instance.scale.x)
          + actor.index / 18 * clips.walk.duration;
        if (!state.current) {
          state.idle.play();
          state.walk.play();
          state.current = state.walk;
        }
        state.idle.time = time % clips.idle.duration;
        state.walk.time = walkTime % clips.walk.duration;
        state.idle.setEffectiveWeight(1 - walkWeight);
        state.walk.setEffectiveWeight(walkWeight);
        mixer.update(0);
        const standing = 0.0011 - asset.idleSole;
        const walking = walkGroundOffset(walkTime, clips.walk.duration, asset.walkSoles);
        state.pivot.position.y = standing + (walking - standing) * walkWeight;
        state.lastTime = time;
        return;
      }
      if (action !== state.current) {
        state.current?.stop();
        action.play();
        state.current = action;
      }
      mixer.setTime(time);
      state.pivot.position.y = idle ? 0.0011 - asset.idleSole : walkGroundOffset(time, duration, asset.walkSoles);
      state.lastTime = time;
    } catch {
      mixer.stopAllAction();
      setAnimationFailed(true);
    }
  });

  if (animationFailed) throw new Error('Pedestrian animation failed');
  return <primitive object={instance} dispose={null} />;
}

function AssetLoader({ asset, simulation, actor, fallback, castsShadow }) {
  const renderer = useThree(state => state.gl);
  const [loaded, setLoaded] = useState(null);
  useEffect(() => {
    let active = true;
    loadModel(asset, renderer).then(gltf => {
      if (active) setLoaded(previous => gltf ? { gltf, asset } : previous);
    });
    return () => { active = false; };
  }, [asset, renderer]);

  if (!loaded) return fallback;
  return <ModelBoundary key={loaded.asset.url} fallback={fallback}>
    <LoadedModel asset={loaded.asset} simulation={simulation} actor={actor}
      gltf={loaded.gltf} castsShadow={castsShadow} />
  </ModelBoundary>;
}

export default function ModelAsset({ asset, simulation, actor, fallback, castsShadow }) {
  if (!asset) return fallback;
  return (
    <AssetLoader key={asset.character ?? asset.url} asset={asset} simulation={simulation} actor={actor}
      fallback={fallback} castsShadow={castsShadow} />
  );
}
