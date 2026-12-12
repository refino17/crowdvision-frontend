import TrackingCapture from './TrackingCapture';
import { createTrackingCapture } from './trackingCapture';
import { watchCachedPage } from './cachedPage';
import TrackingDiagnostic from './TrackingDiagnostic';
import { wantsIntelligentPedestrians } from './pedestrianBehavior';
import { wantsIntelligentTraffic } from './vehicleBehavior';
import { wantsEnvironment } from './environmentLayout';
import { wantsPresentation } from './presentation';
import { wantsExpandedDistrict } from './districtLayout';
import { Component, memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Canvas } from '@react-three/fiber';
import { flushSync } from 'react-dom';
import { Link, useLocation } from 'react-router-dom';
import CityScene from './CityScene';
import RenderMonitor, { ContextWatch, FirstSceneFrame, LandingSceneFrame } from './RenderMonitor';
import { createSimulation } from './simulation';
import { getBuildingCount } from './buildingAsset';
import { wantsImprovedStreet } from './streetMaterials';
import { wantsTrafficInfrastructure } from './trafficLayout';
import { registerTrackingMarker } from './trackingLabels';
import { getPedestrianCount, getPedestrianLod } from './modelAssets';
import { nextQuality, PRESETS } from './quality';
import { DAYLIGHT_RENDERER, LEGACY_RENDERER, wantsCinematicDaylight } from './lighting';
import '../../styles/digital-twin.css';

class RenderBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

const markerColors = { Car: '#087f76', Truck: '#94600b', Person: '#245ca5' };
const cameraDefaults = { fov: 48, near: 0.2, far: 220 };
const cameraOptions = { reset: 'Reset camera', overhead: 'Overhead', street: 'Street level' };

function useSimulationClock(simulation, paused) {
  useEffect(() => {
    if (paused) return;
    let previous = null;
    let request;
    function tick(now) {
      if (!document.hidden && previous !== null) simulation.advance((now - previous) / 1000);
      previous = document.hidden ? null : now;
      request = requestAnimationFrame(tick);
    }
    function resetClock() {
      previous = null;
    }
    request = requestAnimationFrame(tick);
    document.addEventListener('visibilitychange', resetClock);
    return () => {
      cancelAnimationFrame(request);
      document.removeEventListener('visibilitychange', resetClock);
    };
  }, [simulation, paused]);
}

function Schematic({ simulation, onRetry }) {
  // The fallback subscribes to the same simulation as the counters.
  const snapshot = useSyncExternalStore(simulation.subscribe, simulation.getSnapshot);
  const actors = simulation.actors.filter(actor => actor.active);
  return (
    <div className="dt-schematic">
      <svg viewBox="-34 -34 68 68" role="img" aria-label="Top-down map of simulated traffic and pedestrians">
        <path d="M-34 0H34M0-34V34" stroke="#56656d" strokeWidth="9" />
        {actors.map(actor => (
          <circle key={actor.id} cx={actor.x} cy={actor.z} r={actor.id === snapshot.selectedId ? 1.4 : 0.8}
            fill={markerColors[actor.kind]} stroke="white" strokeWidth="0.2" />
        ))}
      </svg>
      <div>
        <p>3D rendering unavailable. The simulation is running in map view.</p>
        <label>Inspect object <select value={actors.some(actor => actor.id === snapshot.selectedId) ? snapshot.selectedId : ''}
          onChange={event => simulation.select(event.target.value || null)}>
          <option value="">None</option>
          {actors.map(actor => <option key={actor.id}>{actor.id}</option>)}
        </select></label>
        <button type="button" onClick={onRetry}>Retry 3D</button>
      </div>
    </div>
  );
}

function PerformancePanel({ metrics, activeQuality }) {
  return (
    <details className="dt-performance" open>
      <summary>Rendering performance</summary>
      <dl>
        <dt>FPS</dt><dd>{metrics ? metrics.fps.toFixed(1) : '—'}</dd>
        <dt>Frame time</dt><dd>{metrics ? `${metrics.frameTime.toFixed(1)} ms` : '—'}</dd>
        <dt>Draw calls</dt><dd>{metrics?.calls ?? '—'}</dd>
        <dt>Triangles</dt><dd>{metrics?.triangles.toLocaleString() ?? '—'}</dd>
        <dt>Active quality</dt><dd className="dt-quality-value">{metrics ? activeQuality : '—'}</dd>
      </dl>
    </details>
  );
}

const TrackingMarker = memo(function TrackingMarker({ actor, selected, markers }) {
  const id = actor.id;
  const attach = useCallback(element => {
    if (element) return registerTrackingMarker(markers.current, id, element);
  }, [id, markers]);

  return <div data-actor-id={id} ref={attach}
    className={`dt-screen-marker${selected ? ' is-selected' : ''}`}
    style={{ '--marker': markerColors[actor.kind] }}><div className="dt-marker-box" /><span>{id}</span></div>;
});

export default function DigitalTwin({ landing = false, foreground = true, onReveal }) {
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  const landingParams = new URLSearchParams();
  if (params.get('trackingDebug') === '1') landingParams.set('trackingDebug', '1');
  if (landing) return <DigitalTwinSession params={landingParams} intelligentTraffic intelligentPedestrians
    landing foreground={foreground} onReveal={onReveal} />;
  const intelligentTraffic = wantsIntelligentTraffic(params.get('trafficBehavior'));
  const intelligentPedestrians = wantsIntelligentPedestrians(params.get('pedestrianBehavior'));
  return <DigitalTwinSession key={`${intelligentTraffic}/${intelligentPedestrians}/${params.get('trackingDebug') === '1'}`} params={params}
    intelligentTraffic={intelligentTraffic} intelligentPedestrians={intelligentPedestrians} />;
}

function DigitalTwinSession({ params, intelligentTraffic, intelligentPedestrians, landing = false, foreground = true, onReveal }) {
  const showPerformance = import.meta.env.DEV || params.get('performance') === '1';
  const sedanScenario = showPerformance ? params.get('sedans') : null;
  const sedanCount = ['0', '1', '3'].includes(sedanScenario) ? Number(sedanScenario) : null;
  const pedestrianScenario = params.get('pedestrians');
  const [simulation] = useState(() => createSimulation({ intelligentTraffic, intelligentPedestrians }));
  const { counts, history, selectedId } = useSyncExternalStore(simulation.subscribe, simulation.getSnapshot);
  const [paused, setPaused] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [motion, setMotion] = useState(landing);
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  const [tracking, setTracking] = useState(true);
  const [quality, setQuality] = useState('auto');
  const [autoQuality, setAutoQuality] = useState('standard');
  const [view, setView] = useState(() => ({ name: landing ? 'cinematic' : 'reset' }));
  const [metrics, setMetrics] = useState(null);
  const [sceneReady, setSceneReady] = useState(false);
  const [parked, setParked] = useState(false);
  const markSceneReady = useCallback(() => setSceneReady(true), [setSceneReady]);
  const [timedOut, setTimedOut] = useState(false);
  const [lost, setLost] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const markers = useRef(new Map());
  const viewport = useRef(null);
  const [diagnostic] = useState(() => params.get('trackingDebug') === '1' ? createTrackingCapture() : null);
  const windows = useRef({ slow: 0, fast: 0, recovering: false });
  const activeQuality = quality === 'auto' ? autoQuality : quality;
  const preset = PRESETS[activeQuality];
  const improvedSurfaces = wantsImprovedStreet(params.get('surfaces'));
  const trafficInfrastructure = wantsTrafficInfrastructure(params.get('infrastructure'));
  const environment = wantsEnvironment(params.get('landscaping'));
  const expanded = wantsExpandedDistrict(params.get('environment'));
  const presentation = landing || wantsPresentation(params.get('presentation'));
  const reflections = params.get('reflections') !== '0';
  const cinematic = wantsCinematicDaylight(params.get('cinematic'));
  const pedestrianCount = getPedestrianCount(pedestrianScenario, activeQuality, environment);
  const buildingCount = getBuildingCount(params.get('buildings'), activeQuality);
  const requestedLod = params.get('pedestrianLod');
  const pedestrianLod = getPedestrianLod(requestedLod, pedestrianScenario !== null, activeQuality, view.name);
  const adaptivePedestrianLod = requestedLod !== '0' && requestedLod !== '1' && pedestrianScenario === null;
  const debug = diagnostic !== null;
  const [explicitClear, setExplicitClear] = useState(() => debug && params.get('trackingClear') === '1');
  const [containment, setContainment] = useState(() => !debug || params.get('trackingContain') !== '0');
  const diagnosticSettings = useMemo(() => ({
    view: view.name, presentation, motion: presentation && motion && !reducedMotion && view.name === 'cinematic', reducedMotion, quality: activeQuality, requestedQuality: quality, paused, tracking,
    explicitClear, containment, pedestrianLod, adaptivePedestrianLod, pedestrianCount, cinematic, expanded, reflections,
  }), [view, presentation, motion, reducedMotion, activeQuality, quality, paused, tracking, explicitClear, containment,
    pedestrianLod, adaptivePedestrianLod, pedestrianCount, cinematic, expanded, reflections]);
  const revealed = sceneReady && !lost && !parked && !timedOut;
  useSimulationClock(simulation, paused || parked || (landing && (!revealed || !foreground)));
  useEffect(() => {
    onReveal?.(revealed);
  }, [onReveal, revealed]);
  useEffect(() => {
    if (!landing || revealed || !foreground || lost || parked || timedOut) return;
    const timer = setTimeout(() => setTimedOut(true), 35000);
    return () => clearTimeout(timer);
  }, [landing, revealed, foreground, lost, parked, timedOut, attempt]);

  useEffect(() => watchCachedPage(window, () => {
    // Keep the cached session and its models, while retiring the Canvas
    // through the normal React/R3F ownership path before the page freezes.
    flushSync(() => {
      setParked(true);
      setSceneReady(false);
      setMetrics(null);
    });
  }, () => setParked(false)), [setMetrics, setParked, setSceneReady]);

  const loseContext = useCallback(() => {
    windows.current = { slow: 0, fast: 0, recovering: false };
    setLost(true);
    setMetrics(null);
  }, [setLost, setMetrics]);

  function retry() {
    windows.current = { slow: 0, fast: 0, recovering: false };
    setLost(false);
    setTimedOut(false);
    setSceneReady(false);
    setMetrics(null);
    setAttempt(value => value + 1);
  }

  function monitor(sample) {
    if (showPerformance) setMetrics(sample);
    if (quality !== 'auto' || (landing && !revealed)) return;
    const streak = windows.current;
    streak.slow = sample.fps < 29 ? streak.slow + 1 : 0;
    streak.fast = sample.fps >= 55 ? streak.fast + 1 : 0;
    const next = nextQuality(autoQuality, sample.fps, streak.slow, streak.fast, streak.recovering);
    if (next === autoQuality) return;
    windows.current = { slow: 0, fast: 0, recovering: streak.recovering || streak.slow >= 2 };
    setAutoQuality(next);
  }

  const fallback = landing
    ? <div className="cv8-scene-message" role="status"><span>Interactive preview unavailable.</span> <button type="button" onClick={retry}>Retry 3D</button></div>
    : <Schematic simulation={simulation} onRetry={retry} />;
  const selectedMovement = simulation.actors.find(actor => actor.id === selectedId)?.pedestrian?.state;
  const peak = Math.max(1, ...history);

  const scene = (
    <div className="dt-viewport" ref={viewport}>
            {parked ? null : (lost || timedOut) ? fallback : (
              <RenderBoundary key={attempt} fallback={fallback}>
                <Canvas frameloop={landing && !foreground ? 'never' : 'always'} shadows={preset.shadowSize > 0} dpr={preset.dpr} gl={cinematic ? DAYLIGHT_RENDERER : LEGACY_RENDERER}
                  camera={cameraDefaults} fallback={fallback}
                  onPointerMissed={() => simulation.select(null)}>
                  <ContextWatch onLost={loseContext} />
                  {!sceneReady && (landing
                    ? <LandingSceneFrame vehicles={12} pedestrians={pedestrianCount} buildings={buildingCount} onReady={markSceneReady} />
                    : <FirstSceneFrame onReady={markSceneReady} />)}
                  {debug && <TrackingCapture diagnostic={diagnostic} simulation={simulation}
                    viewport={viewport} markers={markers} settings={diagnosticSettings} />}
                  <CityScene simulation={simulation} tracking={tracking} markers={markers} cinematic={cinematic} expanded={expanded} reflections={reflections} presentation={presentation} motion={motion && (!landing || revealed)} reducedMotion={reducedMotion} landing={landing}
                    buildingCount={buildingCount} improvedSurfaces={improvedSurfaces} trafficInfrastructure={trafficInfrastructure} environment={environment} quality={activeQuality} shadowSize={preset.shadowSize} view={view} sedanCount={sedanCount} selectedId={selectedId}
                    pedestrianCount={pedestrianCount} adaptivePedestrianCount={environment && pedestrianScenario === null} pedestrianLod={pedestrianLod} adaptivePedestrianLod={adaptivePedestrianLod} />
                  {(showPerformance || quality === 'auto') && <RenderMonitor key={activeQuality} onSample={monitor} />}
                </Canvas>
                {!sceneReady && <div className="dt-scene-loading" role="status">
                  <span>Preparing the 3D scene…</span>
                </div>}
                {tracking && (
                  <div className="dt-overlay" style={containment ? undefined : { contain: 'none' }} aria-hidden="true">
                    {simulation.actors.map(actor => (
                      <TrackingMarker key={actor.id} actor={actor} markers={markers} selected={selectedId === actor.id} />
                    ))}
                  </div>
                )}
              </RenderBoundary>
            )}
          </div>
  );

  if (landing) return (
    <div className="cv8-engine dt-presentation" data-scene-ready={revealed} data-scene-active={foreground && !parked}>
      {scene}
      {revealed && <div className="cv8-live-panel" id="city-controls">
        <div className="cv8-stats" aria-label="Simulated actors in the monitoring bounds">
          <span className="cv8-running">{!foreground ? 'Suspended' : paused ? 'Paused' : 'Running'}</span>
          <span title="Vehicles in the monitored area"><b>{counts.cars + counts.trucks}</b> vehicles</span>
          <span title="Pedestrians in the monitored area"><b>{counts.people}</b> pedestrians</span>
          <svg viewBox="0 0 80 28" role="img" aria-label="Simulated pedestrian population history">
            {history.length === 1
              ? <circle cx="76" cy={26 - history[0] * 22 / peak} r="2" fill="currentColor" />
              : <polyline points={history.map((value, i) => `${2 + i * 76 / (history.length - 1)},${26 - value * 22 / peak}`).join(' ')}
                fill="none" stroke="currentColor" strokeWidth="1.5" />}
          </svg>
        </div>
        <div className="cv8-controls">
          <button type="button" onClick={() => setPaused(value => !value)}>{paused ? 'Resume' : 'Pause'}</button>
          <button type="button" onClick={() => setView({ name: 'cinematic' })}>Reset view</button>
          <button type="button" aria-pressed={tracking} onClick={() => setTracking(value => !value)}>Tracking</button>
          <button type="button" aria-pressed={motion && !reducedMotion} disabled={reducedMotion} onClick={() => setMotion(value => !value)}>Camera motion</button>
          {selectedId && <span className="cv8-selection">Selected {selectedId}</span>}
        </div>
        {debug && <TrackingDiagnostic diagnostic={diagnostic} simulation={simulation}
          explicitClear={explicitClear} setExplicitClear={setExplicitClear}
          containment={containment} setContainment={setContainment} />}
      </div>}
    </div>
  );

  return (
    <main className={presentation ? "dt-page dt-presentation" : "dt-page"}>
      <header><Link to="/">← CrowdVision AI</Link><span>Digital twin / Development preview</span></header>
      <h1>Spatial intelligence</h1>
      <p>Interactive city simulation. Objects and counts are generated by the simulation.</p>
      <div className="dt-grid">
        <section className="dt-scene" aria-label="City simulation">
          {scene}
          <div className="dt-controls">
            <button type="button" onClick={() => setPaused(value => !value)}>{paused ? 'Resume' : 'Pause'}</button>
            <button type="button" aria-pressed={tracking} onClick={() => setTracking(value => !value)}>Tracking overlays</button>
            {Object.entries(presentation ? { ...cameraOptions, cinematic: 'Cinematic' } : cameraOptions).map(([name, label]) => (
              <button key={name} type="button" onClick={() => {
                if (view.name !== name) windows.current = { slow: 0, fast: 0, recovering: false };
                setView({ name });
              }}>{label}</button>
            ))}
            {presentation && <button type="button" aria-pressed={motion && !reducedMotion}
              disabled={reducedMotion} onClick={() => setMotion(value => !value)}>Camera drift</button>}
            <label>Quality <select value={quality} onChange={event => {
              windows.current = { slow: 0, fast: 0, recovering: false };
              setQuality(event.target.value);
            }}>
              <option value="auto">Auto</option>
              {['Low', 'Standard', 'High', 'Ultra'].map(level => (
                <option key={level} value={level.toLowerCase()}>{level}</option>
              ))}
            </select></label>
          </div>
        </section>
        <aside>
          <h2>Scene intelligence</h2>
          <p className="dt-asset-credits"><a href="/asset-credits.html">3D asset credits</a></p>
          <small>Simulated objects within monitoring bounds</small>
          <p><small>{intelligentTraffic
            ? trafficInfrastructure ? 'Vehicles follow traffic signals and queue in their lanes.'
              : 'Vehicles queue and follow the signal cycle. Infrastructure is hidden.'
            : 'Vehicles use scripted routes.'} {intelligentPedestrians
            ? intelligentTraffic ? 'Pedestrians follow walk signals and wait for crossing clearance.'
              : 'Pedestrians wait for walk signals and a safe gap in scripted traffic.'
            : 'Pedestrians use scripted routes.'}</small></p>
          <p><small>Cars include SUVs and pickups. Trucks include the delivery van, bus, and food truck.</small></p>
          {Object.entries(counts).map(([kind, count]) => (
            <div className="dt-count" key={kind}><span>{kind}</span><strong>{count}</strong></div>
          ))}
          <h3>Population trend</h3>
          <svg viewBox="0 0 240 100" role="img" aria-label="Simulated population history">
            <path d="M0 25H240M0 50H240M0 75H240" stroke="#344a55" fill="none" />
            <polyline points={history.map((value, i) => `${i * 240 / 39},${90 - value * 80 / peak}`).join(' ')}
              fill="none" stroke="#5eead4" strokeWidth="2" />
          </svg>
          <p>Selected: {selectedId ?? 'None'}{selectedMovement && ` · ${selectedMovement}`}</p>
          <small>Drag to orbit · Right-drag to pan · Scroll to zoom · Click an object to inspect</small>
          {debug &&
            <TrackingDiagnostic diagnostic={diagnostic} simulation={simulation}
              explicitClear={explicitClear} setExplicitClear={setExplicitClear}
              containment={containment} setContainment={setContainment} />}
          {showPerformance && <PerformancePanel metrics={metrics} activeQuality={activeQuality} />}
        </aside>
      </div>
    </main>
  );
}
