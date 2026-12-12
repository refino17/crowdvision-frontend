import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { Link } from "react-router-dom";
import { useState, useEffect } from "react";
import cityImage from "../assets/city-hero.jpeg";
import cityVideo from "../assets/city-hero.mp4";
import { compactSourceLabel } from "../utils/display";
import "../styles/landing.css";

const iconPaths = {
  arrow: (
    <>
      <path d="M7 17 17 7" />
      <path d="M7 7h10v10" />
    </>
  ),
  scan: (
    <>
      <path d="M8 3H5a2 2 0 0 0-2 2v3" />
      <path d="M16 3h3a2 2 0 0 1 2 2v3" />
      <path d="M21 16v3a2 2 0 0 1-2 2h-3" />
      <path d="M8 21H5a2 2 0 0 1-2-2v-3" />
      <circle cx="12" cy="12" r="4" />
    </>
  ),
  people: (
    <>
      <circle cx="9" cy="7" r="3" />
      <path d="M3 21v-3a6 6 0 0 1 12 0v3" />
      <path d="M16 4a3 3 0 0 1 0 6" />
      <path d="M18 14a5 5 0 0 1 3 5v2" />
    </>
  ),
  activity: (
    <path d="M2 12h5l3-8 4 16 3-8h5" />
  ),
  camera: (
    <>
      <rect x="3" y="5" width="13" height="14" rx="2" />
      <path d="m16 10 5-3v10l-5-3" />
    </>
  ),
  shield: (
    <>
      <path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6z" />
      <path d="m9 12 2 2 4-4" />
    </>
  ),
  layers: (
    <>
      <path d="m12 3 9 5-9 5-9-5z" />
      <path d="m3 12 9 5 9-5" />
      <path d="m3 16 9 5 9-5" />
    </>
  ),
  menu: (
    <>
      <path d="M4 6h16M4 12h16M4 18h16" />
    </>
  ),
  close: (
    <path d="m6 6 12 12M18 6 6 18" />
  ),
};

function Icon({ name, size = 20 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {iconPaths[name]}
    </svg>
  );
}

const capabilities = [
  {
    number: "01",
    icon: "people",
    title: "Understand movement",
    description:
      "Detect people, track anonymous identities and monitor entry and exit activity across defined spaces.",
  },
  {
    number: "02",
    icon: "activity",
    title: "Recognize emerging risks",
    description:
      "Monitor occupancy, crowd density, unusual activity and emerging operational incidents.",
  },
  {
    number: "03",
    icon: "camera",
    title: "Connect camera intelligence",
    description:
      "Bring supported camera sources and distributed edge workers into a centralized monitoring environment.",
  },
];

function Brand() {
  return (
    <Link to="/" className="cv-landing-brand">
      <span className="cv-landing-brand-icon">
        <Icon name="scan" size={25} />
      </span>
      <span>
        CrowdVision<span className="cv-landing-brand-ai"> AI</span>
      </span>
    </Link>
  );
}

function StatusItem({ label, value, tone }) {
  return (
    <div className="cv-landing-status-item">
      <span>{label}</span>
      <strong>
        {tone && (
          <i className={`cv-landing-dot ${tone}`} />
        )}
        {value}
      </strong>
    </div>
  );
}

function IntelligencePanel({ data }) {
  const rows = (Array.isArray(data?.chartData) ? data.chartData : [])
    .filter(row => row.total_people != null && row.total_people !== "" && Number.isFinite(Number(row.total_people)))
    .map(row => ({ ...row, total_people: Number(row.total_people) }));
  return <aside className="cv-demo-panel">
    <div className="cv-demo-heading"><Icon name="scan" /><span>Scene intelligence</span></div>
    <small>Illustrative object counts · not measured</small>
    {[["People",48,"#5eead4"],["Cars",24,"#60a5fa"],["Trucks",3,"#fbbf24"]].map(([label,count,color]) => <div className="cv-demo-count" key={label}><i style={{background:color}}/><span>{label}</span><strong>{count}</strong></div>)}
    <div className="cv-demo-chart-title">Recorded people over time</div>
    <small>{data?.apiStatus === "online" ? "Backend event history" : "Open the Command Center for event history"}</small>
    {rows.length ? <div className="cv-demo-chart"><ResponsiveContainer width="100%" height="100%"><AreaChart data={rows} margin={{top:12,right:8,bottom:0,left:0}}><CartesianGrid vertical={false} stroke="#334650" strokeDasharray="3 4"/><XAxis dataKey="timestamp" hide/><YAxis width={30} allowDecimals={false} tick={{fill:"#b6c6cf",fontSize:10}}/><Tooltip contentStyle={{background:"#172a35",border:"1px solid #49616e",color:"#fff"}} itemStyle={{color:"#5eead4"}}/><Area type="monotone" dataKey="total_people" name="People" stroke="#5eead4" fill="#134e4a" strokeWidth={2} isAnimationActive={false}/></AreaChart></ResponsiveContainer></div> : <p className="cv-demo-empty">No recorded people data available yet.</p>}
    <small>Recorded samples, not counts from the city animation.</small>
  </aside>;
}

function CapabilityVisual({ index }) {
  return <svg className="cv-cap-visual" viewBox="0 0 320 150" role="img" aria-label={["Illustrative anonymous tracking diagram","Illustrative density zones","Illustrative camera network"][index]}>
    <rect width="320" height="150" rx="8" fill="#132630"/>
    {index === 0 ? [55,135,215].map((x,i)=><g key={x}><rect x={x} y={28+i*8} width="48" height="84" rx="3" fill="none" stroke="#5eead4" strokeDasharray="5 3"/><circle cx={x+24} cy={48+i*8} r="8" fill="#a9c7cc"/><path d={`M${x+24} ${60+i*8}v22m-13 -13h26m-13 13l-10 16m10 -16l10 16`} stroke="#a9c7cc" strokeWidth="3" fill="none"/><text x={x} y={22+i*8} fill="#5eead4" fontSize="10">ID 0{i+1}</text></g>) : index === 1 ? <g>{[0,1,2,3,4,5,6,7,8,9,10,11].map(i=><rect key={i} x={28+(i%4)*67} y={22+Math.floor(i/4)*37} width="62" height="32" rx="4" fill={["#17685e","#21877b","#c28b36","#a84e42"][ [0,1,2,0,1,3,2,1,0,1,1,0][i]]}/> )}</g> : <g>{[60,160,260].map(x=><g key={x}><path d={`M${x} 54L160 110`} stroke="#5eead4" strokeDasharray="4 4"/><rect x={x-22} y="25" width="44" height="29" rx="5" fill="#294653" stroke="#8ba9b8"/><circle cx={x} cy="39" r="7" fill="none" stroke="#5eead4"/></g>)}<rect x="113" y="100" width="94" height="30" rx="5" fill="#17685e"/><text x="160" y="119" textAnchor="middle" fill="white" fontSize="10">Command center</text></g>}
  </svg>;
}

export default function LaunchPage({ data }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );

  useEffect(() => {
    const query = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    );

    const handleChange = (event) =>
      setReduceMotion(event.matches);

    query.addEventListener("change", handleChange);

    return () =>
      query.removeEventListener("change", handleChange);
  }, []);

  const online = data?.apiStatus === "online";
  const running = Boolean(data?.engineStatus?.running);

  const systemStatus = online
    ? "Ready"
    : data?.apiStatus === "offline"
      ? "Offline"
      : "Open Command Center";

  const source = compactSourceLabel(
    data?.engineStatus?.active_profile ||
      data?.activeCameraProfile ||
      "No Source",
    28
  );

  return (
    <main className="cv-landing" id="cv-home">

      {/* Navigation */}
      <header className="cv-landing-header">
        <div className="cv-landing-nav">
          <Brand />

          <nav
            aria-label="Main navigation"
            className={`cv-landing-nav-links ${
              menuOpen ? "is-open" : ""
            }`}
          >
            <a href="#cv-platform" onClick={() => setMenuOpen(false)}>
              Platform
            </a>
            <a href="#cv-technology" onClick={() => setMenuOpen(false)}>
              Technology
            </a>
            <a href="#cv-status" onClick={() => setMenuOpen(false)}>
              System status
            </a>
          </nav>

          <Link
            to="/dashboard"
            className="cv-landing-button cv-landing-nav-cta"
          >
            Launch Console
            <Icon name="arrow" size={16} />
          </Link>

          <button
            type="button"
            className="cv-landing-menu"
            aria-label="Toggle navigation"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(!menuOpen)}
          >
            <Icon name={menuOpen ? "close" : "menu"} />
          </button>
        </div>
      </header>

      {/* Hero */}
      <section className="cv-landing-hero">
        <div className="cv-landing-hero-content">
          <p className="cv-landing-eyebrow">
            COMPUTER VISION & SPATIAL INTELLIGENCE
          </p>

          <h1>
            Understand crowds.
            <br />
            <span>See beyond the visible.</span>
          </h1>

          <p className="cv-landing-description">
            Transform ordinary camera feeds into actionable
            crowd intelligence. Understand movement, monitor
            occupancy and identify emerging risks in real time.
          </p>

          <div className="cv-landing-actions">
            <Link to="/dashboard" className="cv-landing-button">
              Explore Platform
              <Icon name="arrow" size={18} />
            </Link>

            <a
              href="#cv-technology"
              className="cv-landing-button cv-landing-outline"
            >
              View Technology
            </a>
          </div>
        </div>

        {/* Architectural 3D visual */}
        <div className="cv-demo-shell">
        <figure className="cv-landing-visual">
          <img
            src={cityImage}
            alt="Architectural 3D visualization of an urban environment with pedestrians and vehicles"
            className="cv-landing-city-image"
            fetchPriority="high"
          />

          {!videoFailed && !reduceMotion && (
            <video
              className="cv-landing-city-video"
              src={cityVideo}
              poster={cityImage}
              autoPlay
              muted
              loop
              playsInline
              preload="metadata"
              onError={() => setVideoFailed(true)}
              aria-hidden="true"
            />
          )}

          <div className="cv-landing-visual-label">
            <Icon name="layers" size={17} />
            Spatial intelligence
          </div>

          <figcaption className="cv-landing-visual-caption">
            Concept visualization · Not a live camera feed
          </figcaption>
        </figure>
        <IntelligencePanel data={data} />
        </div>

        <div className="cv-landing-hero-strip">
          <div>
            <Icon name="scan" size={23} />
            <span>Real-time detection</span>
          </div>
          <div>
            <Icon name="shield" size={23} />
            <span>Anonymous tracking</span>
          </div>
          <div>
            <Icon name="camera" size={23} />
            <span>Distributed intelligence</span>
          </div>
        </div>
      </section>

      {/* Platform capabilities */}
      <section
        className="cv-landing-section"
        id="cv-platform"
      >
        <div className="cv-landing-section-heading">
          <div>
            <p className="cv-landing-eyebrow">
              THE PLATFORM
            </p>
            <h2>From observation<br />to understanding.</h2>
          </div>

          <p>
            A unified computer vision platform designed to
            turn visual activity into meaningful operational
            information.
          </p>
        </div>

        <div className="cv-landing-capabilities">
          {capabilities.map((item, index) => (
            <article
              className="cv-landing-capability"
              key={item.number}
            >
              <div className="cv-landing-capability-top">
                <Icon name={item.icon} size={28} />
                <span>{item.number}</span>
              </div>
              <CapabilityVisual index={index} />
              <small className="cv-cap-caption">Concept diagram</small>
              <h3>{item.title}</h3>
              <p>{item.description}</p>
            </article>
          ))}
        </div>
      </section>

      {/* Technology */}
      <section
        className="cv-landing-technology"
        id="cv-technology"
      >
        <div className="cv-landing-tech-copy">
          <p className="cv-landing-eyebrow">
            ENGINEERED FOR INTELLIGENCE
          </p>

          <h2>More than a camera feed.</h2>

          <p>
            CrowdVision AI combines computer vision,
            anonymous identity tracking and operational
            analytics without relying on facial recognition.
          </p>

          <Link
            to="/monitoring"
            className="cv-landing-button"
          >
            Open Live Monitoring
            <Icon name="arrow" size={18} />
          </Link>
        </div>

        <div className="cv-landing-pipeline">
          {[
            ["camera", "01", "Camera input", "Video and supported camera sources"],
            ["scan", "02", "Computer vision", "YOLO detection and anonymous tracking"],
            ["activity", "03", "Crowd intelligence", "Occupancy, density and risk analysis"],
            ["layers", "04", "Command center", "Operational monitoring and reporting"],
          ].map(([icon, number, title, description]) => (
            <div className="cv-landing-pipeline-row" key={number}>
              <div className="cv-landing-pipeline-icon">
                <Icon name={icon} size={24} />
              </div>
              <div>
                <h3>{title}</h3>
                <p>{description}</p>
              </div>
              <span>{number}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Real system statistics */}
      <section
        className="cv-landing-section"
        id="cv-status"
      >
        <div className="cv-landing-section-heading">
          <div>
            <p className="cv-landing-eyebrow">
              SYSTEM OVERVIEW
            </p>
            <h2>Intelligence in operation.</h2>
          </div>
          <p>
            Open the Command Center for current system information.
          </p>
        </div>

        <div className="cv-landing-status-grid">
          <StatusItem
            label="System"
            value={systemStatus}
            tone={online ? "green" : "amber"}
          />
          <StatusItem
            label="Monitoring"
            value={!online ? "Unavailable" : running ? "Live" : "Paused"}
            tone={online && running ? "green" : "amber"}
          />
          <StatusItem label="Active source" value={source} />
          <StatusItem
            label="Last synchronization"
            value={data?.lastUpdated || "—"}
          />
        </div>

        <div className="cv-landing-metrics">
          <div>
            <span>Total events</span>
            <strong>{data?.summary?.total_events ?? "—"}</strong>
          </div>
          <div>
            <span>Peak people</span>
            <strong>{data?.summary?.peak_people ?? "—"}</strong>
          </div>
          <div>
            <span>Critical alerts</span>
            <strong>{data?.summary?.critical_alerts ?? "—"}</strong>
          </div>
        </div>

        {!online && data?.lastUpdated && (
          <p className="cv-landing-stale">
            Showing last synchronized data.
          </p>
        )}
      </section>

      {/* Final call to action */}
      <section className="cv-landing-final">
        <p className="cv-landing-eyebrow">
          CROWDVISION AI
        </p>
        <h2>See the bigger picture.</h2>
        <p>
          Explore the CrowdVision AI command center.
        </p>
        <Link to="/dashboard" className="cv-landing-button">
          Launch Command Center
          <Icon name="arrow" size={18} />
        </Link>
      </section>

      {/* Footer */}
      <footer className="cv-landing-footer">
        <Brand />
        <span>
          An independently developed crowd intelligence platform.
        </span>
        <span>© {new Date().getFullYear()} CrowdVision AI</span>
      </footer>

    </main>
  );
}