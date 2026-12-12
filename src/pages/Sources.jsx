import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import PageHeader from "../components/common/PageHeader";
import SectionHead from "../components/common/SectionHead";
import Status from "../components/common/Status";
import Feedback from "../components/common/Feedback";
import StatCard from "../components/common/StatCard";
import DetailList from "../components/operations/DetailList";
import OperationDialog from "../components/operations/OperationDialog";
import RemotePreview from "../components/operations/RemotePreview";
import { API_BASE_URL } from "../config/constants";
import { formatSourceLabel } from "../utils/display";
import { hasFrame, isInternalTestCamera, remoteConnection } from "../utils/operations";
import "../styles/workspace/operations.css";

const CAMERA_REFRESH_MS = 5000;
const CAMERA_PREVIEW_REFRESH_MS = 1000;

function formatAge(value) {
  if (!hasFrame(value)) return "Unknown";
  if (value < 1) return "Less than a second ago";
  if (value < 60) return `${Math.round(value)}s ago`;
  if (value < 3600) return `${Math.round(value / 60)}m ago`;
  return `${Math.round(value / 3600)}h ago`;
}

function operatorCameraLabel(worker) {
  const location = String(worker?.location || "").trim();

  if (location && location.toLowerCase() !== "unassigned") {
    return location;
  }

  return "Remote Camera";
}

function operatorCameraMessage(camera) {
  let text = String(
    camera?.message ||
    camera?.camera_health?.message ||
    "Waiting for camera status."
  );

  const replacements = [
    ["Edge worker process", "Camera connection"],
    ["edge worker process", "camera connection"],
    ["Managed edge worker", "Camera"],
    ["managed edge worker", "camera"],
    ["Edge worker", "Remote camera"],
    ["edge worker", "remote camera"],
    ["Edge telemetry", "Camera status"],
    ["edge telemetry", "camera status"],
    ["Edge source", "Camera source"],
    ["edge source", "camera source"]
  ];

  replacements.forEach(([oldText, newText]) => {
    text = text.replaceAll(oldText, newText);
  });

  return text;
}

const LEGACY_MAIN_SOURCE_KEYS = new Set(["webcam", "crowd_video"]);

function mainSourceSignature(profile = {}) {
  const source = String(profile?.source ?? "").trim();
  const sourceType = String(profile?.source_type || "camera").toLowerCase();

  if (/^-?\d+$/.test(source) || ["webcam", "usb_camera"].includes(sourceType)) {
    return `device:${source}`;
  }

  if (["phone_camera", "ip_camera", "rtsp_camera", "drone_stream"].includes(sourceType)) {
    return `stream:${source.replace(/\/+$/, "").toLowerCase()}`;
  }

  return `source:${source.toLowerCase()}`;
}

function operatorMainSources(profiles = [], activeProfile = "") {
  const groups = new Map();

  (profiles || []).forEach((profile) => {
    const signature = mainSourceSignature(profile);
    const items = groups.get(signature) || [];
    items.push(profile);
    groups.set(signature, items);
  });

  const visible = [];

  groups.forEach((items) => {
    const sorted = [...items].sort((left, right) => {
      const leftActive = Boolean(left?.active || left?.key === activeProfile);
      const rightActive = Boolean(right?.active || right?.key === activeProfile);

      if (leftActive !== rightActive) return leftActive ? -1 : 1;

      const leftLegacy = LEGACY_MAIN_SOURCE_KEYS.has(String(left?.key || ""));
      const rightLegacy = LEGACY_MAIN_SOURCE_KEYS.has(String(right?.key || ""));

      if (leftLegacy !== rightLegacy) return leftLegacy ? 1 : -1;

      return String(right?.created_at || "").localeCompare(String(left?.created_at || ""));
    });

    const selected = sorted[0];
    const selectedActive = Boolean(selected?.active || selected?.key === activeProfile);

    // The original built-in webcam and crowd-video presets remain available
    // internally as fallbacks, but operators should not see unused presets
    // after saved sources have been created.
    if (
      LEGACY_MAIN_SOURCE_KEYS.has(String(selected?.key || "")) &&
      !selectedActive
    ) {
      return;
    }

    visible.push(selected);
  });

  return visible.sort((left, right) => {
    const leftActive = Boolean(left?.active || left?.key === activeProfile);
    const rightActive = Boolean(right?.active || right?.key === activeProfile);

    if (leftActive !== rightActive) return leftActive ? -1 : 1;

    return String(left?.name || "").localeCompare(String(right?.name || ""));
  });
}

function RemoteCameraCard({ camera, busyAction, onStopCamera, onOpenPreview, previewTick, stale }) {
  const [label, tone] = stale ? ["Status unknown", "neutral"] : remoteConnection(camera);
  const health = camera.camera_health;
  const live = !stale && camera.online === true;
  return (
    <article className="ops-source-record">
      <div className="ops-row-head">
        <div><p className="ops-meta">{operatorCameraLabel(camera)}</p><h3>{camera.name || "Remote camera"}</h3></div>
        <Status label={label} tone={tone} />
      </div>
      <RemotePreview url={camera.preview_url} live={live && camera.preview_live} tick={previewTick} />
      <DetailList entries={[
        ["Source type", formatSourceLabel(camera.source_type || "Remote camera")],
        [live ? "People detected" : "Last reported people", camera.people ?? camera.total_people],
        [live ? "Crowd level" : "Last reported crowd level", camera.density],
        ["Analysis", camera.metadata?.detect_enabled ? live ? "Active" : "Configured" : "Status only"],
        [live ? "Signal" : "Last reported signal", health?.tamper_detected ? health.tamper_type ?? "Warning" : health?.signal_quality ?? camera.health],
        ["Record age at sync", formatAge(camera.age_seconds)], ["Privacy", "Anonymous monitoring"],
      ]} />
      <p className="ops-meta">{operatorCameraMessage(camera)}</p>
      <div className="ops-actions">
        <button type="button" className="ws-button" disabled={!camera.preview_url} onClick={(event) => onOpenPreview(camera, event.currentTarget)}>
          {camera.preview_url ? "Open preview" : "Preview unavailable"}
        </button>
        {camera.managed_by_api ? <button type="button" className="ws-button" data-variant="danger"
          disabled={stale || !camera.process_running || !camera.edge_id || Boolean(busyAction)}
          onClick={() => onStopCamera(camera.edge_id)}>{busyAction === `stop:${camera.edge_id}` ? "Stopping…" : "Stop camera"}</button>
          : <Status label="Managed remotely" />}
      </div>
    </article>
  );
}

function RemoteCameraNetwork({ fetchDashboardData }) {
  const [cameraStatus, setCameraStatus] = useState({
    enabled: true,
    workers: []
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [lastCameraUpdate, setLastCameraUpdate] = useState("");
  const [operationMessage, setOperationMessage] = useState(null);
  const [busyAction, setBusyAction] = useState("");
  const [previewTick, setPreviewTick] = useState(0);
  const [preview, setPreview] = useState(null);
  const selectedCamera = preview?.camera;

  const lifecycle = useRef(null);
  const tasks = useRef([]);
  const [refreshing, setRefreshing] = useState(false);

  const fetchCameraStatus = useCallback(() => {
    const signal = lifecycle.current?.signal;
    if (!signal || signal.aborted) return;
    return fetch(`${API_BASE_URL}/api/edge/status`, { cache: "no-store", signal })
      .then((response) => {
        if (!response.ok) throw new Error(`Camera status request failed: ${response.status}`);
        return response.json();
      })
      .then((result) => {
        if (signal.aborted) return;
        setError("");
        setCameraStatus({ enabled: result.enabled === true, workers: Array.isArray(result.workers) ? result.workers : [] });
        setLastCameraUpdate(new Date().toLocaleTimeString());
      })
      .catch(() => { if (!signal.aborted) setError("Unable to refresh remote cameras."); })
      .finally(() => { if (!signal.aborted) setLoading(false); });
  }, []);

  async function refreshCameras() {
    setRefreshing(true);
    try { await fetchCameraStatus(); } finally { setRefreshing(false); }
  }

  async function postCameraCommand(endpoint, label, body = {}) {
    setBusyAction(label);
    setOperationMessage(null);

    const signal = lifecycle.current?.signal;
    try {
      const response = await fetch(`${API_BASE_URL}${endpoint}`, {
        signal,
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(body)
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(result?.detail || result?.message || "Camera command failed");
      }

      if (signal?.aborted) return;
      setOperationMessage({ text: result?.message || "Camera command completed successfully.", tone: "neutral" });

      tasks.current.push(setTimeout(fetchCameraStatus, 1200));

      if (typeof fetchDashboardData === "function") {
        tasks.current.push(setTimeout(fetchDashboardData, 1500));
      }
    } catch (commandError) {
      if (!signal?.aborted) setOperationMessage({ text: commandError.message || "Camera command failed.", tone: "critical" });
    } finally {
      if (!signal?.aborted) setBusyAction("");
    }
  }

  function startDemoCamera() {
    postCameraCommand("/api/edge/workers/start-demo", "start-demo", {
      detect: true,
      model: "yolov8n.pt",
      timeout: 15,
      interval: 10,
      process_every: 10,
      preview: true,
      preview_interval: 1,
      preview_width: 640,
      preview_quality: 68
    });
  }

  function startLaptopCamera() {
    postCameraCommand("/api/edge/workers/start-webcam", "start-webcam", {
      detect: true,
      model: "yolov8n.pt",
      timeout: 15,
      interval: 5,
      process_every: 10,
      preview: true,
      preview_interval: 1,
      preview_width: 640,
      preview_quality: 68
    });
  }

  function stopAllCameras() {
    postCameraCommand("/api/edge/workers/stop-all", "stop-all");
  }

  function stopCamera(cameraId) {
    postCameraCommand(`/api/edge/workers/${cameraId}/stop`, `stop:${cameraId}`);
  }

  useEffect(() => {
    const controller = new AbortController();
    lifecycle.current = controller;
    fetchCameraStatus();
    const interval = setInterval(fetchCameraStatus, CAMERA_REFRESH_MS);
    const pending = tasks.current;
    return () => {
      controller.abort();
      clearInterval(interval);
      pending.forEach(clearTimeout);
      pending.length = 0;
    };
  }, [fetchCameraStatus]);

  const cameras = useMemo(() => {
    return (cameraStatus.workers || []).filter((camera) => !isInternalTestCamera(camera));
  }, [cameraStatus.workers]);

  const livePreview = !error && cameras.some((camera) => camera.online && camera.preview_live && camera.preview_url);
  useEffect(() => {
    if (!livePreview) return;
    const timer = setInterval(() => setPreviewTick(Date.now()), CAMERA_PREVIEW_REFRESH_MS);
    return () => clearInterval(timer);
  }, [livePreview]);

  const available = !loading && !error;
  const selected = selectedCamera ? cameras.find((camera) => camera.edge_id === selectedCamera.edge_id) ?? selectedCamera : null;
  const selectedLive = Boolean(available && selected?.online && selected?.preview_live);
  const onlineCount = cameras.filter((camera) => camera.online === true).length;
  const count = (value) => available ? value : "—";
  return (
    <section className="panel ops-remote">
      <SectionHead title="Remote sources" badge={<Status label={loading ? "Loading" : error ? "Status unavailable" : cameraStatus.enabled ? "Remote service available" : "Remote service disabled"} />} />
      <p className="ops-meta">Remote workers report independently of the main monitoring source.</p>
      <div className="ops-actions">
        <button type="button" className="ws-button" onClick={refreshCameras} disabled={refreshing}>{refreshing ? "Refreshing…" : "Refresh cameras"}</button>
        <button type="button" className="ws-button" onClick={fetchDashboardData}>Refresh dashboard</button>
      </div>
      <div className="ops-metrics ops-remote-metrics">
        <StatCard label="Registered" value={count(cameras.length)} />
        <StatCard label="Connected" value={count(onlineCount)} />
        <StatCard label="Offline" value={count(cameras.filter((camera) => camera.online === false).length)} />
        <StatCard label="Worker sessions" value={count(cameras.filter((camera) => camera.process_running).length)} />
        <StatCard label="Analysis configured" value={count(cameras.filter((camera) => camera.metadata?.detect_enabled).length)} />
        <StatCard label="Active warnings" value={count(cameras.filter((camera) => camera.online && camera.camera_health?.tamper_detected).length)} />
      </div>
      {lastCameraUpdate && <p className="ops-meta">Last successful sync: {lastCameraUpdate}</p>}
      {loading && <Feedback>Loading remote sources…</Feedback>}
      {error && <Feedback tone="critical">{error} {cameras.length > 0 && "Showing the last retrieved records."}</Feedback>}
      {available && cameras.length === 0 && <Feedback>No remote sources have reported.</Feedback>}
      {cameras.length > 0 && <div className="ops-even">
        {cameras.map((camera) => <RemoteCameraCard key={camera.edge_id || camera.name} camera={camera} onStopCamera={stopCamera}
          onOpenPreview={(camera, trigger) => setPreview({ camera, trigger })} previewTick={previewTick} stale={!available} busyAction={busyAction} />)}
      </div>}
      <div className="ops-command-group">
        <h3>Worker controls</h3>
        <p className="ops-meta">Use the laptop camera in one monitoring session at a time.</p>
        <div className="ops-actions">
          <button type="button" className="ws-button" onClick={startDemoCamera} disabled={Boolean(busyAction)}>{busyAction === "start-demo" ? "Starting…" : "Start demo camera"}</button>
          <button type="button" className="ws-button" onClick={startLaptopCamera} disabled={Boolean(busyAction)}>{busyAction === "start-webcam" ? "Starting…" : "Start laptop camera"}</button>
          <button type="button" className="ws-button" data-variant="danger" onClick={stopAllCameras} disabled={Boolean(busyAction)}>{busyAction === "stop-all" ? "Stopping…" : "Stop all cameras"}</button>
        </div>
        {operationMessage && <div role="status"><Feedback tone={operationMessage.tone}>{operationMessage.text}</Feedback></div>}
      </div>
      {selected && <OperationDialog label={`${selected.name || "Remote camera"} preview`} onDismiss={() => setPreview(null)} returnFocus={preview.trigger}>
        <div className="ops-row-head">
          <div><p className="ops-meta">{operatorCameraLabel(selected)}</p><h2>{selected.name || "Remote camera"}</h2></div>
          <button className="ws-button" type="button" data-dialog-focus onClick={() => setPreview(null)}>Close preview</button>
        </div>
        <RemotePreview url={selected.preview_url} live={selectedLive} tick={previewTick} />
        <DetailList entries={[
          [selectedLive ? "People detected" : "Last reported people", selected.people],
          ["Crowd level", selected.density], ["Signal", selected.camera_health?.signal_quality], ["Record age at sync", formatAge(selected.age_seconds)],
        ]} />
      </OperationDialog>}
    </section>
  );
}

export default function SourcesPage({ data = {} }) {
  const {
    cameraProfiles = [],
    activeCameraProfile,
    profileMessage,
    sourceMessage,
    newSourceType,
    setNewSourceType,
    newSourceName,
    setNewSourceName,
    deviceIndex,
    setDeviceIndex,
    streamUrl,
    setStreamUrl,
    setVideoFile,
    switchCameraProfile,
    createDeviceSource,
    createStreamSource,
    uploadVideoSource,
    deleteSource,
    fetchDashboardData,
  } = data;

  const [busy, setBusy] = useState("");
  const [fileSelected, setFileSelected] = useState(false);
  const [validation, setValidation] = useState("");
  const form = useRef(null);

  async function perform(label, operation) {
    setBusy(label);
    try { return await operation(); } finally { setBusy(""); }
  }

  const visibleCameraProfiles = useMemo(
    () => operatorMainSources(cameraProfiles, activeCameraProfile),
    [cameraProfiles, activeCameraProfile]
  );

  function updateSourceType(value) {
    setNewSourceType?.(value);
    setValidation("");
    setFileSelected(false);
    setVideoFile?.(null);

    const defaultNames = {
      webcam: "Laptop Webcam",
      usb_camera: "USB Camera",
      uploaded_video: "Uploaded Video",
      phone_camera: "Phone Camera",
      ip_camera: "IP Camera",
      rtsp_camera: "CCTV / RTSP Camera",
      drone_stream: "Drone Stream",
    };

    setNewSourceName?.(defaultNames[value] || "Camera Source");
  }

  const type = newSourceType || "webcam";
  const device = type === "webcam" || type === "usb_camera";
  const upload = type === "uploaded_video";
  const active = visibleCameraProfiles.find((profile) => profile.key === activeCameraProfile);
  const sourceStates = data.dataStatus === "ready" ? data.cameraHealth?.cameras ?? [] : [];

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    if (upload && !fileSelected) {
      setValidation("Choose a video file to continue.");
      form.current?.querySelector('#source-file')?.focus();
      return;
    }
    setValidation("");
    const uploaded = await perform("add", upload ? uploadVideoSource : device ? createDeviceSource : createStreamSource);
    if (upload && uploaded) {
      const file = form.current?.querySelector("#source-file");
      if (file) file.value = "";
      setFileSelected(false);
    }
  }

  return (
    <div className="ops-page">
      <PageHeader page="sources" actions={<Link className="ws-button" to="/monitoring">Open Live Monitoring</Link>}>
        Select a main monitoring source and manage independent remote cameras.
      </PageHeader>
      <div className="ops-split ops-sources">
        <section className="panel">
          <SectionHead title="Main source" badge={<Status label={active?.name ? `Selected: ${active.name}` : "No selection reported"} />} />
          <p className="ops-meta">Only the selected source is used by the main monitoring engine.</p>
          {data.dataStatus === "loading" && <Feedback>Loading configured sources…</Feedback>}
          {data.dataStatus === "error" && <Feedback tone="critical">Source refresh failed. Availability is unknown.</Feedback>}
          {data.dataStatus === "ready" && !visibleCameraProfiles.length && <Feedback>No configured sources.</Feedback>}
          {profileMessage && <div role="status"><Feedback>{profileMessage}</Feedback></div>}
          <div className="ops-stack">
            {visibleCameraProfiles.map((profile) => {
              const selected = profile.key === activeCameraProfile || profile.active;
              const observed = sourceStates.find((camera) => camera.key === profile.key);
              const availability = observed?.online === true ? ["Available", "success"]
                : observed?.online === false && selected ? ["Unavailable", "neutral"] : ["Availability unknown", "neutral"];
              return (
                <article className="ops-source-record" data-selected={selected} key={profile.key}>
                  <div className="ops-row-head">
                    <div><p className="ops-meta">{formatSourceLabel(profile.source_type || "camera")}</p><h3>{profile.name}</h3></div>
                    <Status label={availability[0]} tone={availability[1]} />
                  </div>
                  <DetailList entries={[["Monitoring zones", profile.zones], ["Selection", selected ? "Main source" : "Configured"], ["Preview", observed?.preview_url ? "Image reported in Monitoring" : "No preview reported"]]} />
                  <div className="ops-actions">
                    <button type="button" className="ws-button" onClick={() => perform(profile.key, () => switchCameraProfile(profile.key))}
                      disabled={selected || Boolean(busy)}>{selected ? "Selected" : busy === profile.key ? "Selecting…" : "Use as main source"}</button>
                    {!LEGACY_MAIN_SOURCE_KEYS.has(profile.key) && <button type="button" className="ws-button" data-variant="danger"
                      onClick={() => perform(`remove:${profile.key}`, () => deleteSource(profile.key))}
                      disabled={Boolean(busy)} aria-label={`Remove ${profile.name}`}>{busy === `remove:${profile.key}` ? "Removing…" : "Remove"}</button>}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
        <section className="panel">
          <SectionHead title="Add a configured source" />
          <form className="ops-form" ref={form} onSubmit={submit}>
            <label htmlFor="source-type">Source type</label>
            <select id="source-type" value={type} onChange={(event) => updateSourceType(event.target.value)} disabled={Boolean(busy)}>
              <option value="webcam">Laptop webcam</option><option value="usb_camera">USB camera</option>
              <option value="uploaded_video">Video file</option><option value="phone_camera">Phone camera URL</option>
              <option value="ip_camera">IP camera URL</option><option value="rtsp_camera">CCTV / RTSP camera</option>
              <option value="drone_stream">Drone stream</option>
            </select>
            <label htmlFor="source-name">Camera name</label>
            <input id="source-name" type="text" value={newSourceName || ""} disabled={Boolean(busy)}
              onChange={(event) => setNewSourceName(event.target.value)} />
            {device ? <>
              <label htmlFor="source-index">Device index</label>
              <input id="source-index" type="number" step="1" value={deviceIndex ?? 0} disabled={Boolean(busy)}
                aria-describedby="source-help" onChange={(event) => setDeviceIndex(event.target.value)} />
              <p id="source-help" className="ops-meta">Use the device index reported by the host. The laptop webcam usually uses 0.</p>
            </> : upload ? <>
              <label htmlFor="source-file">Video file</label>
              <input id="source-file" type="file" accept="video/mp4,video/x-msvideo,video/quicktime,video/x-matroska,video/webm"
                disabled={Boolean(busy)} aria-describedby="source-help" aria-invalid={Boolean(validation)}
                onChange={(event) => { const file = event.target.files?.[0]; setVideoFile(file ?? null); setFileSelected(Boolean(file)); setValidation(""); }} />
              <p id="source-help" className="ops-meta">Choose an MP4, AVI, QuickTime, Matroska or WebM file.</p>
            </> : <>
              <label htmlFor="source-url">Camera stream URL</label>
              <input id="source-url" type="text" inputMode="url" value={streamUrl || ""} disabled={Boolean(busy)} required
                aria-describedby="source-help" onChange={(event) => setStreamUrl(event.target.value)} />
              <p id="source-help" className="ops-meta">Use the stream URL supplied by your camera, recorder or device.</p>
            </>}
            {validation && <div role="alert"><Feedback tone="critical">{validation}</Feedback></div>}
            <button className="ws-button" data-variant="primary" type="submit" disabled={Boolean(busy)}>
              {busy === "add" ? "Saving…" : device ? "Add camera device" : upload ? "Upload and select video" : "Add camera stream"}
            </button>
            {sourceMessage && <div role="status"><Feedback>{sourceMessage}</Feedback></div>}
          </form>
        </section>
      </div>
      <RemoteCameraNetwork fetchDashboardData={fetchDashboardData} />
    </div>
  );
}
