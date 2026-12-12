import SectionHead from "../common/SectionHead";
import Status from "../common/Status";
import Feedback from "../common/Feedback";
import DetailList from "../operations/DetailList";
import CameraFrame from "../operations/CameraFrame";
import { API_BASE_URL } from "../../config/constants";
import { formatSourceLabel } from "../../utils/display";
import { hasFrame } from "../../utils/operations";

const LEGACY_MAIN_SOURCE_KEYS = new Set(["webcam", "crowd_video"]);

function sourceSignature(camera = {}) {
  const source = String(camera?.source ?? "").trim();
  const sourceType = String(camera?.source_type || "camera").toLowerCase();

  if (/^-?\d+$/.test(source) || ["webcam", "usb_camera"].includes(sourceType)) {
    return `device:${source}`;
  }

  if (["phone_camera", "ip_camera", "rtsp_camera", "drone_stream"].includes(sourceType)) {
    return `stream:${source.replace(/\/+$/, "").toLowerCase()}`;
  }

  return `source:${source.toLowerCase()}`;
}

function operatorCameraSources(cameras = [], activeProfile = "") {
  const groups = new Map();

  (cameras || []).forEach((camera) => {
    const signature = sourceSignature(camera);
    const items = groups.get(signature) || [];
    items.push(camera);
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

      return String(left?.name || "").localeCompare(String(right?.name || ""));
    });

    const selected = sorted[0];
    const selectedActive = Boolean(selected?.active || selected?.key === activeProfile);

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

export default function CameraHealthGrid({ cameraHealth, activeCameraProfile, switchCameraProfile }) {
  const cameras = operatorCameraSources(cameraHealth?.cameras, activeCameraProfile);
  const activeCamera = cameras.find((camera) => camera.active || camera.key === activeCameraProfile);
  const activeTracking = activeCamera?.tracking;
  const activeIntegrity = activeCamera?.camera_health;
  return (
    <section className="panel">
      <SectionHead title="Source status board" badge={<Status label={cameraHealth?.active_online ? "Available" : cameraHealth ? "Source unavailable" : "Status unknown"} tone={cameraHealth?.active_online ? "success" : "neutral"} />} />
      <DetailList entries={[
        ["Selected source", activeCamera?.name ?? (activeCameraProfile ? formatSourceLabel(activeCameraProfile) : null)],
        ["Online sources", cameraHealth ? cameras.filter((camera) => camera.online === true).length : null],
        ["Configured sources", cameraHealth ? cameras.length : null],
        ["Duplicates prevented", cameraHealth?.active_online ? activeTracking?.duplicates_prevented : null],
        ["Current integrity", cameraHealth?.active_online ? activeIntegrity?.tamper_detected ? "Warning" : activeIntegrity?.signal_quality : null],
      ]} />
      {!cameras.length && <Feedback>{cameraHealth ? "No configured camera sources." : "Waiting for camera source status."}</Feedback>}
      <div className="ops-camera-grid">
        {cameras.slice(0, 8).map((camera) => {
          const selected = camera.active || camera.key === activeCameraProfile;
          const frame = selected && hasFrame(camera.frame_age_seconds);
          return (
            <article className="ops-source-record" data-selected={selected} key={camera.key}>
              <div className="ops-row-head">
                <div><p className="ops-meta">{formatSourceLabel(camera.source_type || camera.key)}</p><h3>{camera.name || "Camera source"}</h3></div>
                <Status label={camera.online ? "Available" : camera.health || "Status unknown"} tone={camera.online ? "success" : "neutral"} />
              </div>
              {!camera.online && frame && <CameraFrame src={`${API_BASE_URL}/live/latest_frame.jpg`} status="Saved frame unavailable" />}
              <DetailList entries={[
                ["People", camera.online ? camera.people : null], ["Density", camera.online ? camera.density : null],
                ["Capture FPS", camera.online ? camera.fps : null], ["Integrity", camera.online ? camera.camera_health?.signal_quality : null],
                ["Tamper", camera.online ? camera.camera_health?.tamper_type : null],
              ]} />
              {selected ? <Status label="Selected main source" /> : <button className="ws-button" type="button" onClick={() => switchCameraProfile(camera.key)}>Use camera</button>}
            </article>
          );
        })}
      </div>
    </section>
  );
}
