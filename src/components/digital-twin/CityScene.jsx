import { pedestrianDistance, pedestrianWalkWeight } from './pedestrianBehavior';
import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Box3, BoxGeometry, CylinderGeometry, Frustum, Matrix4, MeshStandardMaterial, Sphere, SphereGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import ModelAsset from './ModelAsset';
import { getModelAsset, getPedestrianAsset, pedestrianGround, VEHICLE_ASSETS } from './modelAssets';
import { placeTrackingLabel, snapTrackingRectangle, updateTrackingBox, updateTrackingTag } from './trackingLabels';
import Environment from './Environment';
import DaylightSky from './DaylightSky';
import ExpandedDistrict from './ExpandedDistrict';
import DistrictReflections from './DistrictReflections';
import { DISTRICT_DETAIL } from './districtLayout';
import { districtCollisionBounds } from './districtGeometry';
import SceneCamera from './SceneCamera';
import { districtOccluders } from './districtOcclusion';
import { DAYLIGHT, daylightShadowRadius } from './lighting';
import StaticCity from './StaticCity';
import TrafficInfrastructure from './TrafficInfrastructure';
import { STREET, streetPedestrianGround } from './streetGeometry';
import { useBuildings } from './useBuildings';
import { BUILDINGS } from './cityLayout';
import { createBuildingOccluders, createTracker } from './tracking';

const colors = ['#237a91', '#d5a13c', '#b54c42', '#e8e9e5', '#405363'];
const occluders = createBuildingOccluders(BUILDINGS);
const proceduralCollision = occluders.map(box => {
  const bounds = box.clone().expandByScalar(0.2);
  bounds.max.y = box.max.y + 0.3;
  return bounds;
});
const boxGeometry = new BoxGeometry();
const wheelGeometry = new CylinderGeometry(0.29, 0.29, 0.19, 12);
const vehicleLengths = new Set([2.5, 3.8, ...Object.values(VEHICLE_ASSETS).map(asset => asset.size)]);
const vehicleDetails = new Map([...vehicleLengths].map(length => {
  const wheels = [-0.63, 0.63].flatMap(x => [-length * 0.31, length * 0.31].map(z =>
    wheelGeometry.clone().rotateZ(Math.PI / 2).translate(x, 0.28, z)));
  const lights = [-0.38, 0.38].map(x =>
    boxGeometry.clone().scale(0.22, 0.14, 0.05).translate(x, 0.5, length / 2 + 0.02));
  return [length, { wheels: mergeGeometries(wheels), lights: mergeGeometries(lights) }];
}));
const headGeometry = new SphereGeometry(0.14, 12, 8);
const materials = new Map([...colors, '#344c59', '#252b30', '#fff6c5', '#a97856', '#d1a182', '#34424d']
  .map(color => [color, new MeshStandardMaterial({ color, roughness: 0.65 })]));

function Block({ position, size, color, shadow = false }) {
  return <mesh geometry={boxGeometry} material={materials.get(color)} position={position} scale={size} castShadow={shadow} dispose={null} />;
}

function Vehicle({ actor }) {
  const truck = actor.kind === 'Truck';
  const length = actor.vehicle?.length ?? (truck ? 3.8 : 2.5);
  const { wheels, lights } = vehicleDetails.get(length);
  return (
    <>
      <Block position={[0, 0.48, 0]} size={[1.18, 0.62, length]} color={colors[actor.index % colors.length]} shadow />
      <Block position={[0, 0.96, truck ? -0.95 : 0]} size={[1.03, 0.55, truck ? 1.15 : 1.35]} color="#344c59" />
      <mesh geometry={wheels} material={materials.get('#252b30')} dispose={null} />
      <mesh geometry={lights} material={materials.get('#fff6c5')} dispose={null} />
    </>
  );
}

function Person({ actor, simulation, castShadow }) {
  const body = useRef();
  const leftLeg = useRef();
  const rightLeg = useRef();
  const leftArm = useRef();
  const rightArm = useRef();
  const shirt = colors[actor.index % colors.length];
  useFrame(() => {
    if (!actor.active) return;
    const phase = actor.pedestrian
      ? pedestrianDistance(actor, simulation.alpha) * 7 / 0.95 : simulation.renderTime * 7;
    const weight = actor.pedestrian ? pedestrianWalkWeight(actor, simulation.alpha) : 1;
    const swing = Math.sin(phase + actor.index) * 0.48 * weight;
    // Ground the lowest corner of the swinging leg boxes.
    body.current.position.y = 0.64 * Math.cos(swing) + 0.08 * Math.abs(Math.sin(swing)) - 0.78;
    leftLeg.current.rotation.x = rightArm.current.rotation.x = swing;
    rightLeg.current.rotation.x = leftArm.current.rotation.x = -swing;
  });
  return (
    <group ref={body}>
      <mesh geometry={headGeometry} material={materials.get(actor.index % 2 ? '#a97856' : '#d1a182')}
        position={[0, 1.48, 0]} dispose={null} />
      <Block position={[0, 1.05, 0]} size={[0.36, 0.54, 0.22]} color={shirt} shadow={castShadow} />
      {[-1, 1].map(side => (
        <group key={side}>
          <group ref={side < 0 ? leftLeg : rightLeg} position={[side * 0.1, 0.78, 0]}>
            <Block position={[0, -0.32, 0]} size={[0.14, 0.64, 0.16]} color="#34424d" />
          </group>
          <group ref={side < 0 ? leftArm : rightArm} position={[side * 0.24, 1.25, 0]}>
            <Block position={[0, -0.22, 0]} size={[0.12, 0.44, 0.13]} color={shirt} />
          </group>
        </group>
      ))}
    </group>
  );
}

const STANDARD_SHADOW_INTERVAL = 1 / 30;

function CityLight({ shadowSize, cinematic, quality }) {
  const light = useRef();
  const elapsed = useRef(STANDARD_SHADOW_INTERVAL);
  const throttleShadows = shadowSize === 1024;
  useLayoutEffect(() => {
    const { shadow } = light.current;
    shadow.camera.updateProjectionMatrix();
    shadow.needsUpdate = true;
  }, [cinematic]);
  useFrame((_, delta) => {
    if (!throttleShadows || !light.current) return;
    elapsed.current += delta;
    if (elapsed.current < STANDARD_SHADOW_INTERVAL) return;
    elapsed.current %= STANDARD_SHADOW_INTERVAL;
    light.current.shadow.needsUpdate = true;
  });
  const extent = cinematic ? DAYLIGHT.shadowExtent : 35;
  return (
    <directionalLight ref={light} position={cinematic ? DAYLIGHT.sunPosition : [18, 35, 12]}
      color={cinematic ? DAYLIGHT.sunColor : '#ffffff'} intensity={cinematic ? DAYLIGHT.sunIntensity : 2.4}
      castShadow={shadowSize > 0} shadow-autoUpdate={!throttleShadows}
      shadow-mapSize={shadowSize ? [shadowSize, shadowSize] : undefined}
      shadow-camera-left={-extent} shadow-camera-right={extent}
      shadow-camera-top={extent} shadow-camera-bottom={-extent}
      shadow-camera-near={cinematic ? DAYLIGHT.shadowNear : 0.5}
      shadow-camera-far={cinematic ? DAYLIGHT.shadowFar : 500}
      shadow-bias={cinematic ? DAYLIGHT.shadowBias : 0}
      shadow-normalBias={cinematic ? DAYLIGHT.shadowNormalBias : 0}
      shadow-radius={cinematic ? daylightShadowRadius[quality] : 1} />
  );
}

export default memo(function CityScene({
  simulation, markers, tracking, shadowSize, view, sedanCount, selectedId, pedestrianCount, pedestrianLod, adaptivePedestrianLod, adaptivePedestrianCount, buildingCount, improvedSurfaces, trafficInfrastructure, environment, quality, cinematic, expanded, reflections, presentation, motion, reducedMotion, landing,
}) {
  const objects = useRef(new Map());
  const actorRefs = useMemo(() => new Map(simulation.actors.map(({ id }) => [id, node => {
    if (node) {
      objects.current.set(id, node);
      return () => {
        if (objects.current.get(id) === node) objects.current.delete(id);
      };
    }
  }])), [simulation]);
  useLayoutEffect(() => {
    const registry = markers.current;
    return () => {
      for (const marker of registry.values()) updateTrackingBox(marker, null);
    };
  }, [markers]);
  const culling = useRef(null);
  if (culling.current === null) {
    culling.current = { frustum: new Frustum(), projection: new Matrix4(), coverage: new Sphere(undefined, 1.2),
      labels: [], vehicleRectangles: [], occupied: [], districtBoxes: [] };
  }
  const [walkerNear, setWalkerNear] = useState(false);
  const walkerNearRef = useRef(false);
  const lod = adaptivePedestrianLod && !walkerNear ? 1 : pedestrianLod;
  const buildings = useBuildings(buildingCount);
  const detail = DISTRICT_DETAIL[quality].facade;
  const coreBounds = useMemo(() => BUILDINGS.map((lot, i) => {
    const model = buildings.get(lot);
    return model ? new Box3().setFromObject(model.instance) : proceduralCollision[i];
  }), [buildings]);
  const cameraBounds = useMemo(() => expanded ? [...coreBounds, ...districtCollisionBounds(detail)] : coreBounds,
    [coreBounds, detail, expanded]);
  const getRectangle = useMemo(() => createTracker(BUILDINGS.flatMap((lot, index) =>
    buildings.get(lot)?.occluders ?? occluders[index])), [buildings]);
  const assets = useMemo(() => new Map(simulation.actors.map(actor => [
    actor.id,
    actor.kind === 'Person'
      ? getPedestrianAsset(actor.id, pedestrianCount, lod, adaptivePedestrianLod)
      : getModelAsset(actor.id, sedanCount),
  ])), [simulation, pedestrianCount, lod, adaptivePedestrianLod, sedanCount]);
  useFrame(({ camera, size }) => {
    const { frustum, projection, coverage, labels, vehicleRectangles, occupied, districtBoxes } = culling.current;
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    labels.length = vehicleRectangles.length = occupied.length = 0;
    const outerOccluders = expanded && tracking ? districtOccluders(camera.position, districtBoxes) : undefined;
    let walkerDistanceSquared = Infinity;
    for (const actor of simulation.actors) {
      const person = actor.kind === 'Person';
      const object = objects.current.get(actor.id);
      const marker = markers.current.get(actor.id);
      if (!object) {
        if (marker) updateTrackingBox(marker, null);
        continue;
      }
      const asset = assets.get(actor.id);
      const model = asset && object.children.find(child => child.userData.trackingBounds);
      object.visible = actor.active;
      if (actor.active) {
        const { alpha } = simulation;
        const x = actor.previousX + (actor.x - actor.previousX) * alpha;
        const z = actor.previousZ + (actor.z - actor.previousZ) * alpha;
        const y = person
          ? (improvedSurfaces ? streetPedestrianGround(x, z) : pedestrianGround(x))
          : model ? asset.groundY : improvedSurfaces ? STREET.roadY + 0.01 : actor.y;
        object.position.set(x, y, z);
        if (adaptivePedestrianLod && pedestrianLod === 0 && actor.id === 'P-08') {
          walkerDistanceSquared = object.position.distanceToSquared(camera.position);
        }
        if (person && model) {
          coverage.center.copy(object.position);
          coverage.center.y += 0.9;
          object.userData.onScreen = frustum.intersectsSphere(coverage);
          object.userData.reducedMotionRate = actor.id !== selectedId &&
            object.position.distanceToSquared(camera.position) > 35 ** 2;
        }
      }
      if (!marker) continue;
      if (tracking && actor.active) object.updateWorldMatrix(false, false);
      const bounds = model?.userData.trackingBounds ?? actor.bounds;
      const projected = tracking && actor.active ? getRectangle(object, bounds, camera, size, outerOccluders, detail) : null;
      const rect = projected && snapTrackingRectangle(projected, size);
      updateTrackingBox(marker, rect);
      if (!rect) continue;
      const entry = { marker, rect, avoidVehicles: person && actor.id !== selectedId };
      if (!person) vehicleRectangles.push(entry.rect);
      if (actor.id === selectedId) labels.unshift(entry);
      else labels.push(entry);
    }
    // Hold the current LOD across small orbit and route movements.
    const near = walkerDistanceSquared < (walkerNearRef.current ? 24 : 18) ** 2;
    if (near !== walkerNearRef.current) {
      walkerNearRef.current = near;
      setWalkerNear(near);
    }
    for (const { marker, rect, avoidVehicles } of labels) {
      const position = placeTrackingLabel(rect, size, occupied, avoidVehicles ? vehicleRectangles : undefined, true);
      updateTrackingTag(marker, position);
    }
  }, -0.5);

  return (
    <>
      <color attach="background" args={[cinematic ? DAYLIGHT.horizon : '#d9e2e3']} />
      {cinematic ? <>
        <DaylightSky enhanced={quality === 'high' || quality === 'ultra'} />
        <hemisphereLight color={DAYLIGHT.skyLight} groundColor={DAYLIGHT.groundLight}
          intensity={DAYLIGHT.hemisphereIntensity} />
      </> : <ambientLight intensity={0.65} />}
      {(expanded || (cinematic && quality !== 'low')) && <fog attach="fog"
        args={[cinematic ? DAYLIGHT.horizon : '#d9e2e3', DAYLIGHT.fogNear, DAYLIGHT.fogFar]} />}
      <DistrictReflections intensity={expanded && reflections ? DISTRICT_DETAIL[quality].reflections : 0} />
      {expanded && <ExpandedDistrict quality={quality} />}
      <CityLight key={shadowSize} shadowSize={shadowSize} cinematic={cinematic} quality={quality} />
      <StaticCity buildings={buildings} improvedSurfaces={improvedSurfaces} quality={quality} />
      {environment && <Environment quality={quality} />}
      {trafficInfrastructure && <TrafficInfrastructure simulation={simulation} quality={quality} improvedSurfaces={improvedSurfaces} />}
      {simulation.actors.map(actor => {
        const asset = assets.get(actor.id);
        const supplemental = adaptivePedestrianCount && actor.kind === 'Person' && !getPedestrianAsset(actor.id, 6, 1);
        const castsShadow = !asset?.character || (!supplemental && (asset.compressed || shadowSize > 1024));
        return (
          <group key={actor.id} name={actor.id} ref={actorRefs.get(actor.id)}
            rotation-y={actor.yaw} onClick={event => {
              if (!actor.active) return;
              event.stopPropagation();
              simulation.select(actor.id);
            }}>
            <ModelAsset asset={asset} simulation={simulation} actor={actor} castsShadow={castsShadow}
              fallback={actor.kind === 'Person'
                ? <Person actor={actor} simulation={simulation} castShadow={!supplemental} />
                : <Vehicle actor={actor} />} />
          </group>
        );
      })}
      <SceneCamera landing={landing} view={view} bounds={cameraBounds} presentation={presentation} motion={motion} reducedMotion={reducedMotion} />
    </>
  );
});
