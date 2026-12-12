import assert from "node:assert/strict";
import test from "node:test";
import { configurationLabel, countRecords, filterRecords, recordDuration, recordFeedback, recordTime, recordTone, recordValue } from "../src/utils/records.js";

test("record times preserve reported offsets and never infer a timezone", () => {
  assert.equal(recordTime("2026-12-08 21:14:32"), "2026-12-08 21:14:32");
  assert.equal(recordTime("2026-12-08T21:14:32+01:00"), "2026-12-08 21:14:32+01:00");
  assert.equal(recordTime(null), "Unavailable");
  assert.equal(recordValue(0), "0");
});

test("long durations retain reported precision and missing values remain unavailable", () => {
  assert.equal(recordDuration(3901), "1 h 5 min 1 s");
  assert.equal(recordDuration("3600"), "1 h");
  assert.equal(recordDuration(61.25), "1 min 1.25 s");
  assert.equal(recordDuration(0), "0 s");
  assert.equal(recordDuration(null), "Unavailable");
});

test("record concepts keep separate severity semantics and unknown values stay neutral", () => {
  assert.equal(recordTone("density", "critical"), "critical");
  assert.equal(recordTone("audit", "Medium"), "neutral");
  assert.equal(recordTone("anomaly", "Medium"), "info");
  assert.equal(recordTone("anomaly", "future value"), "neutral");
  assert.equal(recordTone("anomaly", "__proto__"), "neutral");
});

test("search and distributions operate only on passed records without rewriting values", () => {
  const first = Object.freeze({ source: "entry_a", density: "Critical" });
  const second = Object.freeze({ source: "Entry_B", density: "Low" });
  assert.deepEqual(filterRecords([first, second], { query: "ENTRY", field: "density", value: "Critical" }, ["source"]), [first]);
  assert.deepEqual(countRecords([first, second, first], "density"), [["Critical", 2], ["Low", 1]]);
  assert.equal(second.source, "Entry_B");
});

test("empty, filter miss, refresh and failed states are distinguishable", () => {
  const empty = { visible: 0, name: "records" };
  assert.equal(recordFeedback(empty).text, "No records returned.");
  assert.equal(recordFeedback({ ...empty, filtered: true }).text, "No records match these filters.");
  assert.match(recordFeedback({ ...empty, failed: true, loaded: 3 }).text, /previously retrieved/);
  assert.match(recordFeedback({ ...empty, loading: true, loaded: 3 }).text, /remain visible/);
  assert.equal(recordFeedback({ ...empty, visible: 3 }), null);
});

test("masked configuration state respects the backend's absent-value sentinel", () => {
  assert.equal(configurationLabel("Not configured", true), "Not configured");
  assert.equal(configurationLabel("••••", true), "Configured (hidden)");
  assert.equal(configurationLabel("••••", false), "Unavailable");
});
