import { Component, lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { mayStartHero } from './landingModes';
import '../styles/interactive-landing.css';

const CityPreview = lazy(() => import('../components/digital-twin/DigitalTwin'));
const sections = [
  ['Monitor crowds in real time', 'Count anonymous people across configured camera sources. Review entry and exit activity, occupancy and density.', '/monitoring', 'Open monitoring'],
  ['Review risk and incidents', 'Inspect detected anomalies and incident records. Review crowd forecasts alongside current conditions in the Command Center.', '/dashboard', 'Open Command Center'],
  ['Explore the Digital Twin', 'Observe traffic signals, crossings and pedestrian flow in an interactive simulation.', '/digital-twin', 'Open simulation'],
];

class PreviewBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed
      ? <p className="cv8-scene-message" role="status">3D preview unavailable. The city poster is still available.</p>
      : this.props.children;
  }
}

function usePreviewVisibility(target) {
  const [visible, setVisible] = useState(false);
  const [hidden, setHidden] = useState(() => document.hidden);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.05 });
    observer.observe(target.current);
    const sync = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', sync);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', sync);
    };
  }, [target]);
  return { visible, hidden };
}

export default function InteractiveLaunch({ layout }) {
  const hero = useRef(null);
  const { visible, hidden } = usePreviewVisibility(hero);
  const [posterReady, setPosterReady] = useState(false);
  const [started, setStarted] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!posterReady || started || !mayStartHero({
      visible, hidden, reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
      compact: matchMedia('(max-width: 760px), (pointer: coarse)').matches,
      saveData: navigator.connection?.saveData, connection: navigator.connection?.effectiveType,
    })) return;
    const task = setTimeout(() => setStarted(true), 450);
    return () => clearTimeout(task);
  }, [posterReady, started, visible, hidden]);

  return (
    <main className="cv8">
      <header className="cv8-nav">
        <Link to="/" className="cv8-brand"><span className="cv8-logo" aria-hidden="true">◈</span> CrowdVision <b>AI</b></Link>
        <nav aria-label="Main navigation">
          <a href="#capabilities">Capabilities</a>
          <Link to="/digital-twin">Digital Twin</Link>
        </nav>
        <Link to="/dashboard" className="cv8-top-action">Command Center <span aria-hidden="true">↗</span></Link>
      </header>
      <section className={`cv8-hero cv8-${layout}`} aria-labelledby="cv8-title">
        <div className="cv8-copy">
          <p className="cv8-kicker">Spatial intelligence</p>
          <h1 id="cv8-title">See beyond<br />the crowd<span>.</span></h1>
          <p>Understand how people and vehicles move through a space. Explore the patterns, crossings and moments that shape what happens next.</p>
          <div className="cv8-actions">
            {ready
              ? <a className="cv8-primary" href="#city-controls">Explore simulation <span aria-hidden="true">↓</span></a>
              : <button className="cv8-primary" type="button" onClick={() => { setStarted(true); hero.current.scrollIntoView({ block: 'nearest' }); }}>
                {started ? 'View preview' : 'Start simulation'} <span aria-hidden="true">↘</span>
              </button>}
            <Link className="cv8-secondary" to="/digital-twin">Open Digital Twin <span aria-hidden="true">↗</span></Link>
          </div>
        </div>
        <div className="cv8-city" ref={hero} id="city-preview">
          <div className="cv8-scene">
            <img className={`cv8-poster${ready ? ' cv8-poster-away' : ''}`}
              src="/landing/city-diagonal.webp" srcSet="/landing/city-diagonal-small.webp 640w, /landing/city-diagonal.webp 1019w"
              sizes="(max-width: 760px) 100vw, (min-width: 1500px) 55vw, 53vw" fetchPriority="high" onLoad={() => setPosterReady(true)}
              alt="Rendered view of the simulated intersection from the diagonal Digital Twin camera" />
            {started && <PreviewBoundary>
              <Suspense fallback={<p className="cv8-scene-message" role="status">Preparing interactive preview…</p>}>
                <CityPreview landing foreground={visible && !hidden} onReveal={setReady} />
              </Suspense>
            </PreviewBoundary>}
            <div className="cv8-caption"><i aria-hidden="true" /> Interactive simulation</div>
          </div>
          {!started && <div className="cv8-idle">City preview <span>12 vehicle identities · 18 pedestrian identities</span></div>}
        </div>
      </section>
      <section id="capabilities" className="cv8-capabilities">
        <div className="cv8-section-intro"><p className="cv8-kicker">Platform capabilities</p><h2>From movement<br />to understanding.</h2></div>
        <div className="cv8-feature-list">{sections.map(([name, description, to, label]) => (
          <article key={name}><h3>{name}</h3><p>{description}</p><Link to={to}>{label} <span aria-hidden="true">↗</span></Link></article>
        ))}</div>
      </section>
      <section className="cv8-next"><h2>Explore the monitoring workspace.</h2><Link className="cv8-primary" to="/dashboard">Launch Command Center ↗</Link></section>
      <footer className="cv8-footer"><span>CrowdVision AI</span><a href="/asset-credits.html">3D asset credits</a><Link to="/?landing=0">Classic homepage</Link></footer>
    </main>
  );
}
