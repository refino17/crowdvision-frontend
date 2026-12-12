import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import PageHeader from "../components/common/PageHeader";
import SectionHead from "../components/common/SectionHead";
import Status from "../components/common/Status";
import StatCard from "../components/common/StatCard";
import Feedback from "../components/common/Feedback";
import NotificationCenter from "../components/notifications/NotificationCenter";
import ChartPanel from "../components/charts/ChartPanel";
import LinePanel from "../components/charts/LinePanel";
import DetailList from "../components/operations/DetailList";
import CameraFrame from "../components/operations/CameraFrame";
import { API_BASE_URL, VIDEO_STREAM_URL } from "../config/constants";
import { formatSourceLabel } from "../utils/display";
import { hasFrame, isInternalTestCamera, monitoringState } from "../utils/operations";
import "../styles/workspace/operations.css";

const CAMERA_NETWORK_REFRESH_MS = 10000;
const numeric = (value) => value ?? "—";
const withUnit = (value, unit) => value == null ? "—" : `${value}${unit}`;

function CameraNetworkSummary({ data }) {
  const [network, setNetwork] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    async function refresh() {
      try {
        const response = await fetch(`${API_BASE_URL}/api/edge/status`, { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("Remote camera status unavailable");
        const result = await response.json();
        if (!controller.signal.aborted) {
          setNetwork(result);
          setFailed(false);
        }
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    refresh();
    const interval = setInterval(refresh, CAMERA_NETWORK_REFRESH_MS);
    return () => { clearInterval(interval); controller.abort(); };
  }, []);

  const cameras = network?.workers?.filter((camera) => !isInternalTestCamera(camera)) ?? [];
  const source = data.cameraProfiles?.find((profile) => profile.key === data.activeCameraProfile);
  return (
    <section className="panel">
      <SectionHead title="Camera network" badge={<Status label={failed ? "Status unavailable" : !network ? "Loading" : network.enabled ? "Remote service available" : "Remote service disabled"} tone={failed ? "warning" : "neutral"} />} />
      <DetailList entries={[
        ["Main source", source?.name ?? (data.activeCameraProfile ? formatSourceLabel(data.activeCameraProfile) : "Unavailable")],
        ["Main source status", data.dataStatus !== "ready" ? "Unknown" : data.cameraHealth?.active_online ? "Available" : "Unavailable"],
        ["Registered remote sources", network ? cameras.length : "—"],
        ["Connected", network && !failed ? cameras.filter((camera) => camera.online === true).length : "—"],
        ["Worker sessions", network && !failed ? cameras.filter((camera) => camera.process_running).length : "—"],
        ["Remote camera warnings", network && !failed ? cameras.filter((camera) => camera.online && camera.camera_health?.tamper_detected).length : "—"],
      ]} />
      <div className="ops-actions"><Link className="ws-button" to="/monitoring">Open monitoring</Link><Link className="ws-button" to="/sources">Manage sources</Link></div>
    </section>
  );
}

export default function DashboardPage({ data }) {
  const { summary, intelligence, prediction, latestEvent, latestIncident, latestAnomaly, incidentSummary, anomalySummary, alertDistribution, chartData, dataStatus } = data;
  const [refreshing, setRefreshing] = useState(false);
  const state = monitoringState(data);
  const live = state === "live";
  const incident = live ? latestIncident : null;
  const anomaly = live ? latestAnomaly : null;
  const scope = !live ? "Current assessment unavailable" : null;
  const frame = hasFrame(data.cameraHealth?.latest_frame_age_seconds);
  async function refresh() {
    setRefreshing(true);
    try { await data.fetchDashboardData(); } finally { setRefreshing(false); }
  }

  return (
    <div className="ops-page">
      <PageHeader page="dashboard" actions={<>
        <button className="ws-button" disabled={refreshing} onClick={refresh} type="button">{refreshing ? "Refreshing…" : "Refresh"}</button>
        <Link className="ws-button" data-variant="primary" to="/monitoring">Live Monitoring</Link>
      </>}>Review recorded crowd activity and current monitoring conditions.</PageHeader>
      {dataStatus === "loading" && <Feedback>Loading command data…</Feedback>}
      {dataStatus === "error" && <Feedback tone="critical">{summary ? "Refresh failed. Previously retrieved records are still shown." : "Command data is unavailable."}</Feedback>}
      <section className="ops-metrics" aria-label="Recorded metrics">
        <StatCard label="Recorded events" value={numeric(summary?.total_events)} />
        <StatCard label="Historical peak people" value={numeric(summary?.peak_people)} />
        <StatCard label="Historical peak occupancy" value={numeric(summary?.peak_occupancy)} />
        <StatCard label="Recorded critical alerts" value={numeric(summary?.critical_alerts)} variant="danger" />
      </section>
      <div className="ops-split">
        <LinePanel title="Recorded occupancy" data={chartData} lines={["occupancy", "peak_occupancy"]}
          labels={{ occupancy: "Occupancy", peak_occupancy: "Recorded peak" }} units="People · equally spaced recorded samples" />
        <section className="panel">
          <SectionHead title={live ? "Monitoring snapshot" : "Last recorded snapshot"} badge={<Status label={live ? "Source online" : state === "stopped" ? "Monitoring stopped" : "Current data unavailable"} tone={live ? "success" : "neutral"} />} />
          {latestEvent ? <DetailList entries={[
            ["Recorded at", latestEvent.timestamp],
            ["Source", formatSourceLabel(latestEvent.camera_profile)],
            ["People detected", latestEvent.total_people],
            ["Occupancy (people)", latestEvent.occupancy],
            ["Density", latestEvent.density_level],
            ["Recorded alert", latestEvent.alert_message],
          ]} /> : <Feedback>No recorded snapshot available.</Feedback>}
        </section>
      </div>
      <div className="ops-split">
        <NotificationCenter notifications={data.notifications} monitoring={live} state={dataStatus}
          unavailableLabel={state === "stopped" ? "Monitoring stopped" : "Current alerts unavailable"} />
        <CameraNetworkSummary data={data} />
      </div>
      <div className="ops-split">
        <section className="panel">
          <SectionHead title="Incident and anomaly response" badge={<Status label={scope ?? (incident || anomaly ? "Attention required" : "No active flags reported")} tone={incident || anomaly ? "warning" : "neutral"} />} />
          <DetailList entries={[
            ["Incident", incident ? incident.danger_zone : scope ?? "No active incident reported"],
            ["Duration", incident ? withUnit(incident.incident_duration, " s") : "—"],
            ["Incident density", incident?.density_level],
            ["Recommendation", incident?.recommendation],
            ["Anomaly", anomaly ? anomaly.anomaly_type : scope ?? "No active anomaly reported"],
            ["Anomaly score", anomaly ? withUnit(anomaly.anomaly_score, "%") : "—"],
            ["Anomaly severity", anomaly?.anomaly_severity],
            ["Anomaly zone", anomaly?.anomaly_zone],
          ]} />
          <div className="ops-actions"><Link className="ws-button" to="/incidents">Incident history</Link><Link className="ws-button" to="/anomalies">Anomaly history</Link></div>
        </section>
        <ChartPanel title="Recorded density distribution" data={alertDistribution} />
      </div>
      <div className="ops-split">
        <section className="panel">
          <SectionHead title={live ? "Crowd forecast" : "Last recorded forecast"} />
          <DetailList entries={[
            ["People at input", prediction?.current_people],
            ["Predicted people", prediction?.predicted_people],
            ["Occupancy at input (people)", prediction?.current_occupancy],
            ["Predicted occupancy (people)", prediction?.predicted_occupancy],
            ["Reported risk trend", prediction?.risk_trend],
            ["Forecast message", prediction?.forecast_message],
            ["Highest recorded risk time", intelligence?.highest_risk_time],
            ["Highest recorded risk density", intelligence?.highest_risk_density],
            ["Latest recorded profile", intelligence?.latest_camera_profile ? formatSourceLabel(intelligence.latest_camera_profile) : null],
            ["Recorded high alerts", summary?.high_alerts],
          ]} />
        </section>
        <section className="panel">
          <SectionHead title="Camera frame" badge={<Status label={live ? "Live source" : frame ? "Historical frame" : "Frame unavailable"} />} />
          <CameraFrame src={data.apiStatus === "online" ? live ? VIDEO_STREAM_URL : frame ? `${API_BASE_URL}/live/latest_frame.jpg` : null : null} live={live}
            status="No camera image available" detail={!live ? "Open Live Monitoring for source and engine controls." : null} />
        </section>
      </div>
      <div className="ops-even">
        <section className="panel"><SectionHead title="Recorded incident summary" />
          <DetailList entries={[["Events", incidentSummary?.total_incident_events], ["Longest duration", withUnit(incidentSummary?.longest_incident_duration, " s")], ["Last zone", incidentSummary?.latest_danger_zone], ["Last recorded", incidentSummary?.latest_recorded_at]]} />
        </section>
        <section className="panel"><SectionHead title="Recorded anomaly summary" />
          <DetailList entries={[["Anomalies", anomalySummary?.total_anomalies], ["Highest score", withUnit(anomalySummary?.highest_anomaly_score, "%")], ["Last type", anomalySummary?.latest_anomaly_type], ["Last recorded", anomalySummary?.latest_recorded_at]]} />
        </section>
      </div>
    </div>
  );
}
