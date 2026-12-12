import { test } from "node:test";
import assert from "node:assert/strict";
import { appearanceKey, persistAppearance, readAppearance } from "../src/utils/appearance.js";
import { chartTimeline } from "../src/utils/investigation.js";
import { exportDatasets, exportFormats } from "../src/utils/exports.js";

test("appearance defaults to dark and retains only supported preferences", () => {
  const values = new Map();
  const host = { localStorage: { getItem: (key) => values.get(key), setItem: (key, value) => values.set(key, value) } };
  assert.equal(readAppearance(host), "dark");
  for (const appearance of ["light", "system", "dark"]) {
    assert.equal(persistAppearance(host, appearance), true);
    assert.equal(readAppearance(host), appearance);
  }
  assert.equal(persistAppearance(host, "invalid"), false);
  values.set(appearanceKey, "invalid");
  assert.equal(readAppearance(host), "dark");
});

test("restricted browser storage does not prevent rendering", () => {
  const host = { get localStorage() { throw new Error("Storage unavailable"); } };
  assert.equal(readAppearance(host), "dark");
  assert.equal(persistAppearance(host, "light"), false);
});

test("record-order plotting preserves original observations across a time gap", () => {
  const rows = [{ timestamp: "2026-01-01 00:00:00" }, { timestamp: "2026-04-01 00:00:00" }];
  assert.equal(chartTimeline(rows).mode, "wall-clock");
  assert.deepEqual(chartTimeline(rows, true), { mode: "order", rows: rows.map((row, i) => ({ ...row, chartPosition: i + 1 })) });
});

test("only supported export datasets and formats are exposed", () => {
  assert.deepEqual(exportDatasets.map(({ id }) => id), ["events", "incidents", "anomalies", "summary"]);
  assert.deepEqual(exportFormats.map(({ id }) => id), ["csv", "excel"]);
});
