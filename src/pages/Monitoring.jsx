import { useState } from "react";
import { Link } from "react-router-dom";
import PageHeader from "../components/common/PageHeader";
import SectionHead from "../components/common/SectionHead";
import Status from "../components/common/Status";
import Feedback from "../components/common/Feedback";
import CameraHealthGrid from "../components/camera/CameraHealthGrid";
import MonitoringViewer from "../components/operations/MonitoringViewer";
import DetailList from "../components/operations/DetailList";
import { API_BASE_URL, VIDEO_STREAM_URL } from "../config/constants";
import { formatSourceLabel } from "../utils/display";
import { recordDuration } from "../utils/records";
import { monitoringMedia, monitoringState } from "../utils/operations";
import "../styles/workspace/operations.css";

const stateCopy = {
  loading: ["Loading camera status", "Waiting for the first monitoring response."],
  offline: ["API unavailable", "Refresh to reconnect to the monitoring service."],
  unknown: ["Monitoring status unavailable", "The latest workspace refresh did not complete."],
  stopped: ["Monitoring stopped", "Start monitoring from Engine controls when you are ready."],
  waiting: ["Waiting for camera frames", "The engine is running and the source has not reported as available."],
  live: ["Live source", "Waiting for an image from the selected camera."],
};

const count = (value) => typeof value === "number" && Number.isFinite(value) ? value.toLocaleString(undefined, { maximumFractionDigits: 2 }) : value;

export default function MonitoringPage({ data }) {
  const [busy, setBusy] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [imageVersion, setImageVersion] = useState(0);
  const state = monitoringState(data);
  const engineKnown = ["live", "waiting", "stopped"].includes(state);
  const running = engineKnown && data.engineStatus.running;
  const live = state === "live";
  const health = data.cameraHealth;
  const activeCamera = health?.cameras?.find((camera) => camera.active);
  const profile = health?.active_profile || data.activeCameraProfile;
  const event = data.latestEvent;
  const tracking = activeCamera?.tracking || health?.tracking || event?.tracking;
  const integrity = activeCamera?.camera_health || health?.camera_health;
  const frameAge = health?.latest_frame_age_seconds;
  const source = activeCamera?.name ?? (profile ? formatSourceLabel(profile) : "No source configured");
  const media = monitoringMedia(data, state);
  const previewUrl = media.live ? VIDEO_STREAM_URL : media.saved ? `${API_BASE_URL}/live/latest_frame.jpg` : null;
  const src = previewUrl ? `${previewUrl}?view=${imageVersion}&source=${encodeURIComponent(media.profile)}` : null;
  const [status, detail] = engineKnown && !profile ? ["No configured source", "Select a main source in Camera Sources."] : stateCopy[state];
  const incident = live ? data.latestIncident : null;
  const anomaly = live ? data.latestAnomaly : null;
  const people = live ? activeCamera?.people ?? health?.people : event?.total_people;
  const occupancy = live ? activeCamera?.occupancy ?? health?.occupancy : event?.occupancy;
  const density = live ? activeCamera?.density ?? health?.density : event?.density_level;
  const refresh = data.fetchDashboardData;

  async function refreshView() {
    setRefreshing(true);
    try { await refresh(); setImageVersion((version) => version + 1); }
    finally { setRefreshing(false); }
  }

  async function runEngine(label, action) {
    setBusy(label);
    try { await action(); } finally { setBusy(""); }
  }

  const snapshot = [
    ["People detected", people], ["Occupancy (people)", occupancy], ["Density", density],
    ["Capture FPS", live ? count(activeCamera?.fps ?? health?.fps) : null],
    ["Inference FPS", live ? count(health?.ai_fps ?? activeCamera?.ai_fps) : null],
    [live ? "Reported alert" : "Recorded alert", live ? health?.alert ?? activeCamera?.alert : event?.alert_message],
  ];
  const frameStatus = media.label ?? status;
  const timestamp = event?.timestamp ? `Last recorded event: ${event.timestamp}` : "No event timestamp reported.";
  const frameAgeLabel = media.saved ? `Frame age at last sync: ${recordDuration(frameAge)}.` : "";
  const provenance = media.saved ? `${frameStatus} · ${frameAgeLabel} ${timestamp}` : media.stale ? frameStatus : "";
  const metrics = [
    ...snapshot.slice(0, 5),
    ["Unique seen", live ? tracking?.session_unique_people : null],
    ["Duplicates prevented", live ? tracking?.duplicates_prevented : null],
    ["Integrity", live ? integrity?.signal_quality : null],
  ].filter(([, value]) => value != null && value !== "").map(([label, value]) => [live ? label : `Recorded ${label.toLowerCase()}`, value]);

  return (
    <div className="ops-page">
      <PageHeader page="monitoring" actions={<Link className="ws-button" to="/sources">Camera Sources</Link>}>Inspect the selected camera, its signal and anonymous tracking.</PageHeader>
      <div className="ops-split ops-monitoring">
        <section className="panel ops-video-panel">
          <SectionHead title="Camera view" badge={<Status label={frameStatus} tone={live && !media.stale ? "success" : "neutral"} />} />
          <MonitoringViewer source={source} status={frameStatus} provenance={provenance} metrics={metrics}
            refreshing={refreshing} onRefresh={refreshView}
            frame={{ src, live: media.live && !media.stale, status, detail }} />
          <p className="ops-meta">{frameAgeLabel} {timestamp}</p>
        </section>
        <aside className="ops-stack">
          <section className="panel">
            <SectionHead title="Engine controls" badge={<Status label={!engineKnown ? "Engine state unknown" : running ? "Running" : "Stopped"} tone={running ? "success" : "neutral"} />} />
            <p className="ops-meta">Commands can change the selected source’s monitoring session.</p>
            <div className="ops-actions">
              <button type="button" className="ws-button" data-variant="primary" onClick={() => runEngine("start", data.startEngine)} disabled={!engineKnown || running || Boolean(busy)}>{busy === "start" ? "Starting…" : "Start monitoring"}</button>
              <button type="button" className="ws-button" data-variant="danger" onClick={() => runEngine("stop", data.stopEngine)} disabled={!running || Boolean(busy)}>{busy === "stop" ? "Stopping…" : "Stop monitoring"}</button>
              <button type="button" className="ws-button" onClick={() => runEngine("restart", data.restartEngine)} disabled={!engineKnown || Boolean(busy)}>{busy === "restart" ? "Restarting…" : "Restart monitoring"}</button>
            </div>
            {data.profileMessage && <Feedback>{data.profileMessage}</Feedback>}
          </section>
          <section className="panel">
            <SectionHead title={live ? "Live measurements" : "Recorded snapshot"} />
            <DetailList entries={snapshot} />
          </section>
        </aside>
      </div>
      <div className="ops-even">
        <section className="panel">
          <SectionHead title="Anonymous tracking" badge={<Status label={live ? "Source online" : "Current metrics unavailable"} tone={live ? "success" : "neutral"} />} />
          <DetailList entries={(live ? [
            ["Unique people", tracking?.session_unique_people], ["Active tracks", tracking?.active_tracks], ["Memory tracks", tracking?.memory_tracks],
            ["Reidentified tracks", tracking?.reidentified_people], ["Duplicates prevented", tracking?.duplicates_prevented],
            ["Continuity", tracking?.raw_tracker_continuity], ["Tracking quality", tracking?.tracking_quality],
          ] : [["Recorded unique people", event?.tracking?.session_unique_people], ["Recorded duplicates prevented", event?.tracking?.duplicates_prevented]])
            .concat([["Privacy mode", tracking?.privacy_mode ?? "Anonymous body tracking"]])} />
        </section>
        <section className="panel">
          <SectionHead title="Camera integrity" badge={<Status label={!live ? "Current signal unavailable" : integrity?.tamper_detected ? "Tamper warning" : integrity?.status || "Status unknown"} tone={live && integrity?.tamper_detected ? "warning" : "neutral"} />} />
          {live ? <DetailList entries={[
            ["Signal", integrity?.signal_quality], ["Tamper type", integrity?.tamper_type], ["Brightness", count(integrity?.brightness)],
            ["Blur score", count(integrity?.blur_score)], ["Frozen duration (s)", count(integrity?.frozen_seconds)], ["Reported detail", integrity?.message],
          ]} /> : <Feedback>Signal and tamper checks require an available source.</Feedback>}
        </section>
        <section className="panel">
          <SectionHead title="Incident response" />
          <DetailList entries={[["Current assessment", !live ? "Unavailable" : incident ? "Incident reported" : "No active incident reported"],
            ["Zone", incident?.danger_zone], ["Duration (s)", incident?.incident_duration], ["Recommended action", incident?.recommendation]]} />
        </section>
        <section className="panel">
          <SectionHead title="Anomaly assessment" />
          <DetailList entries={[["Current assessment", !live ? "Unavailable" : anomaly ? "Anomaly reported" : "No active anomaly reported"],
            ["Type", anomaly?.anomaly_type], ["Score (%)", anomaly?.anomaly_score], ["Forecast message", live ? data.prediction?.forecast_message : null]]} />
        </section>
      </div>
      <CameraHealthGrid cameraHealth={data.dataStatus === "ready" && data.apiStatus === "online" ? health : null} activeCameraProfile={data.activeCameraProfile} switchCameraProfile={data.switchCameraProfile} />
    </div>
  );
}
