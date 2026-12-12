export function monitoringState(data) {
  if (data.apiStatus === "checking" || data.dataStatus === "loading") return "loading";
  if (data.apiStatus !== "online") return "offline";
  if (data.dataStatus !== "ready" || typeof data.engineStatus?.running !== "boolean") return "unknown";
  if (!data.engineStatus.running) return "stopped";
  return data.cameraHealth?.active_online === true ? "live" : "waiting";
}

export function hasFrame(age) {
  return typeof age === "number" && Number.isFinite(age) && age >= 0;
}

// Match the backend camera freshness window. Frame age is sampled at workspace sync.
const frameStaleAfterSeconds = 20;

export function monitoringMedia(data, state) {
  const age = data.cameraHealth?.latest_frame_age_seconds;
  const knownRefreshFailure = state === "unknown" || state === "offline";
  const retainedLive = knownRefreshFailure &&
    data.engineStatus?.running === true && data.cameraHealth?.active_online === true;
  const live = state === "live" || retainedLive;
  const oldFrame = hasFrame(age) && age > frameStaleAfterSeconds;
  const stale = live && (knownRefreshFailure || oldFrame);
  const saved = !live && hasFrame(age);
  const profile = data.cameraHealth?.active_profile || data.activeCameraProfile || "";
  const savedLabel = oldFrame || knownRefreshFailure ? "Stale saved frame" : "Saved historical frame";
  const label = live ? (stale ? "Stale camera feed" : "Source reporting live") :
    saved ? (state === "stopped" ? `Stopped · ${savedLabel}` : savedLabel) : null;
  return { live, saved, stale, label, profile };
}

export function remoteConnection(camera) {
  if (camera?.online === true) return ["Connected", "success"];
  if (camera?.process_running === true) return ["Connecting", "info"];
  return camera?.online === false ? ["Offline", "neutral"] : ["Status unknown", "neutral"];
}

export function isInternalTestCamera(camera) {
  return String(camera?.edge_id ?? "").toLowerCase() === "manual_test" ||
    String(camera?.name ?? "").toLowerCase() === "manual test" ||
    String(camera?.source ?? "").toLowerCase() === "test";
}
