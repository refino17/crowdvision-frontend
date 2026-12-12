import assert from "node:assert/strict";
import test from "node:test";
import { hasFrame, monitoringMedia, monitoringState, remoteConnection } from "../src/utils/operations.js";

const ready = { apiStatus: "online", dataStatus: "ready" };

test("a running engine and available source are both required for a live surface", () => {
  assert.equal(monitoringState({ ...ready, engineStatus: { running: false }, cameraHealth: { active_online: true } }), "stopped");
  assert.equal(monitoringState({ ...ready, engineStatus: { running: true }, cameraHealth: { active_online: false } }), "waiting");
  assert.equal(monitoringState({ ...ready, engineStatus: { running: true }, cameraHealth: { active_online: true } }), "live");
  assert.equal(monitoringState({ ...ready, dataStatus: "error", engineStatus: { running: true } }), "unknown");
  assert.equal(monitoringState({ ...ready, apiStatus: "offline" }), "offline");
});

test("a zero frame age is valid while missing ages remain unknown", () => {
  assert.equal(hasFrame(0), true);
  for (const invalid of [null, undefined, "", -1, Infinity]) assert.equal(hasFrame(invalid), false);
});

test("worker configuration does not establish connectivity", () => {
  assert.deepEqual(remoteConnection({ managed_by_api: true }), ["Status unknown", "neutral"]);
  assert.deepEqual(remoteConnection({ online: false, process_running: true }), ["Connecting", "info"]);
  assert.deepEqual(remoteConnection({ online: false }), ["Offline", "neutral"]);
  assert.deepEqual(remoteConnection({ online: true }), ["Connected", "success"]);
});

test("stopped monitoring presents saved frames as historical, with stale provenance", () => {
  const cameraHealth = { active_online: true, active_profile: "recording", latest_frame_age_seconds: 0 };
  const data = { ...ready, engineStatus: { running: false }, cameraHealth };
  assert.deepEqual(monitoringMedia(data, monitoringState(data)), {
    live: false, saved: true, stale: false, label: "Stopped · Saved historical frame", profile: "recording",
  });
  const aged = { ...data, cameraHealth: { ...cameraHealth, latest_frame_age_seconds: 60 } };
  assert.equal(monitoringMedia(aged, monitoringState(aged)).label, "Stopped · Stale saved frame");
});

test("a failed workspace sync retains the last confirmed stream identity with a stale label", () => {
  const data = { ...ready, engineStatus: { running: true }, cameraHealth: { active_online: true, latest_frame_age_seconds: 1, active_profile: "fixture" } };
  const failed = { ...data, dataStatus: "error", apiStatus: "offline" };
  const before = monitoringMedia(data, monitoringState(data));
  const after = monitoringMedia(failed, monitoringState(failed));
  assert.equal(after.profile, before.profile);
  assert.equal(after.live, true);
  assert.equal(after.saved, false);
  assert.equal(after.label, "Stale camera feed");
});

test("loading and missing media do not infer a stream or a saved file", () => {
  for (const data of [{ apiStatus: "checking" }, { ...ready, engineStatus: { running: false } }]) {
    const media = monitoringMedia(data, monitoringState(data));
    assert.equal(media.live, false);
    assert.equal(media.saved, false);
    assert.equal(media.label, null);
  }
});
