import { useContext, useRef, useState } from "react";
import PageHeader from "../components/common/PageHeader";
import Status from "../components/common/Status";
import DetailList from "../components/operations/DetailList";
import Feedback from "../components/common/Feedback";
import { AppearanceContext } from "../layouts/AppearanceContext";
import { appearanceOptions } from "../utils/appearance";
import { formatSourceLabel, formatModeLabel } from "../utils/display";
import "../styles/workspace/utilities.css";

const modes = ["AUTO", "LOW", "BALANCED", "HIGH", "ULTRA"];
const labels = { dark: "Dark", light: "Light", system: "System" };

function AppearancePanel() {
  const { appearance, effectiveAppearance, updateAppearance, appearanceSaved } = useContext(AppearanceContext);
  return (
    <section className="panel utility-panel" aria-labelledby="appearance-heading">
      <h2 id="appearance-heading">Appearance</h2>
      <p className="ops-meta" id="appearance-description">This browser’s workspace preference. System follows your device’s appearance.</p>
      <fieldset className="utility-appearance" aria-describedby="appearance-description">
        <legend>Workspace appearance</legend>
        {appearanceOptions.map((value) => (
          <label key={value}><input type="radio" name="appearance" value={value} checked={appearance === value}
            onChange={() => updateAppearance(value)} />{labels[value]}</label>
        ))}
      </fieldset>
      <p className="ops-meta" role="status">Current appearance · {labels[effectiveAppearance]}{appearanceSaved ? "" : " · Browser storage unavailable"}</p>
    </section>
  );
}

export default function SettingsPage({ data }) {
  const { engineStatus, engineKnown, performanceStatus, performanceMessage, updatePerformanceMode, startEngine, stopEngine, restartEngine, profileMessage } = data;
  const [pending, setPending] = useState(null);
  const [choice, setChoice] = useState(null);
  const lock = useRef(false);
  const engineReady = engineKnown && data.apiStatus === "online";
  const running = engineReady ? engineStatus.running : null;
  const mode = performanceStatus?.selected_mode ?? (engineKnown ? engineStatus.selected_mode : null);
  const system = performanceStatus?.system ?? engineStatus.system;
  const selected = choice ?? mode ?? "";
  const formatRam = (value) => value == null ? null : `${value} GB`;
  const canApply = data.apiStatus === "online" && performanceStatus && modes.includes(selected) && selected !== mode;

  async function apply(label, action) {
    if (lock.current) return;
    lock.current = true;
    setPending(label);
    try {
      await action();
    } finally {
      lock.current = false;
      setPending(null);
    }
  }

  return (
    <div className="ops-page utility-page">
      <PageHeader page="settings">Manage workspace appearance, monitoring controls, and performance settings.</PageHeader>
      <AppearancePanel />
      <div className="utility-settings-grid">
        <section className="panel utility-panel" aria-labelledby="monitoring-heading">
          <div className="ops-row-head"><h2 id="monitoring-heading">Monitoring engine</h2>
            <Status tone={running ? "success" : "neutral"} label={running == null ? "Status unavailable" : running ? "Running" : "Stopped"} /></div>
          <DetailList entries={[
            ["Process ID", engineKnown && engineStatus.pid ? engineStatus.pid : running === false ? "None" : null],
            ["Active source", engineKnown ? formatSourceLabel(engineStatus.active_profile) : null],
            ["Resolved mode", engineKnown && engineStatus.mode ? formatModeLabel(engineStatus.mode) : null],
          ]} />
          <p className="ops-meta">Start and restart can activate the configured source.</p>
          <div className="ops-actions">
            <button type="button" className="ws-button" data-variant="primary" disabled={pending !== null || running !== false} onClick={() => apply("Starting monitoring…", startEngine)}>Start monitoring</button>
            <button type="button" className="ws-button" data-variant="danger" disabled={pending !== null || !running} onClick={() => apply("Stopping monitoring…", stopEngine)}>Stop monitoring</button>
            <button type="button" className="ws-button" disabled={pending !== null || !engineReady} onClick={() => apply("Restarting monitoring…", restartEngine)}>Restart monitoring</button>
          </div>
          <div role="status">{(pending && pending !== "Saving performance mode…" || profileMessage) && <Feedback>{pending && pending !== "Saving performance mode…" ? pending : profileMessage}</Feedback>}</div>
        </section>
        <section className="panel utility-panel" aria-labelledby="performance-heading">
          <h2 id="performance-heading">Performance</h2>
          <DetailList entries={[
            ["Saved mode", mode || null],
            ["Recommended mode", performanceStatus?.recommended_mode ?? (engineKnown ? engineStatus.recommended_mode : null)],
            ["Resolved mode", performanceStatus?.resolved_mode ?? (engineKnown ? engineStatus.mode : null)],
            ["RAM", formatRam(system?.ram_gb)],
            ["Available RAM", formatRam(system?.available_ram_gb)],
            ["CPU cores", system?.cpu_cores],
            ["GPU", system?.gpu_available == null ? null : system.gpu_available ? "Detected" : "Not detected"],
            ["GPU name", system?.gpu_name || null],
          ]} />
          <form className="utility-form" onSubmit={(event) => {
            event.preventDefault();
            if (canApply) apply("Saving performance mode…", () => updatePerformanceMode(selected));
          }}>
            <label htmlFor="performance-mode">Performance mode</label>
            <select id="performance-mode" value={selected} disabled={!performanceStatus || pending !== null}
              aria-describedby="performance-help" onChange={(event) => setChoice(event.target.value)}>
              <option value="" disabled>Unavailable</option>
              {modes.map((value) => <option key={value}>{value}</option>)}
            </select>
            <p className="ops-meta" id="performance-help">AUTO uses the system recommendation. The saved mode applies when monitoring starts or restarts.</p>
            <div className="ops-actions">
              <button type="submit" className="ws-button" data-variant="primary" disabled={!canApply || pending !== null}>Apply mode</button>
              {choice && choice !== mode && <button type="button" className="ws-button" disabled={pending !== null} onClick={() => setChoice(null)}>Discard change</button>}
            </div>
            <div role="status">{pending === "Saving performance mode…" || performanceMessage || choice && choice !== mode
              ? <Feedback tone={performanceMessage?.startsWith("Unable") && !pending ? "critical" : undefined}>{pending === "Saving performance mode…" ? pending : performanceMessage || "Unsaved change"}</Feedback> : null}</div>
          </form>
        </section>
      </div>
    </div>
  );
}
