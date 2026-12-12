import assert from "node:assert/strict";
import test from "node:test";
import { workspaceGroups, workspaceRoutes } from "../src/config/workspaceRoutes.js";
import { badgeTone, workspaceStatus } from "../src/utils/workspaceStatus.js";

test("workspace navigation covers the twelve canonical operational routes", () => {
  assert.deepEqual(Object.keys(workspaceRoutes).sort(),
    "analytics anomalies audit dashboard events evidence exports incidents monitoring reports settings sources".split(" "));
  const routes = workspaceGroups.flatMap((group) => group.routes);
  assert.equal(new Set(routes.map(({ path }) => path)).size, 12);
  for (const route of routes) {
    assert.equal(route.path, `/${route.id}`);
    assert.ok(route.name && route.icon && route.heading);
  }
});

test("API availability cannot imply active monitoring or preserve stale engine state", () => {
  assert.deepEqual(workspaceStatus("online", { running: false }), {
    api: ["API connected", "success"], engine: ["Monitoring stopped", "neutral"],
  });
  assert.equal(workspaceStatus("online", { running: true }).engine[0], "Monitoring running");
  assert.equal(workspaceStatus("offline", { running: true }).engine[0], "Engine status unknown");
  assert.equal(workspaceStatus("checking", null).api[0], "Checking API");
  assert.equal(workspaceStatus("online", null).engine[0], "Engine status unknown");
});

test("semantic badges fall back to neutral for statuses with no severity", () => {
  assert.equal(badgeTone("critical"), "critical");
  assert.equal(badgeTone("Warning"), "warning");
  assert.equal(badgeTone("running"), "success");
  assert.equal(badgeTone("loading"), "info");
  assert.equal(badgeTone("stopped"), "neutral");
  assert.equal(badgeTone("source"), "neutral");
});
