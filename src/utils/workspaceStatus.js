export function workspaceStatus(api, engine) {
  const connected = api === "online";
  return {
    api: connected ? ["API connected", "success"]
      : api === "offline" ? ["API unavailable", "critical"] : ["Checking API", "info"],
    engine: !connected || typeof engine?.running !== "boolean" ? ["Engine status unknown", "neutral"]
      : engine.running ? ["Monitoring running", "success"] : ["Monitoring stopped", "neutral"],
  };
}

export function badgeTone(type) {
  const key = String(type ?? "").toLowerCase();
  if (["critical", "danger", "failed", "rejected", "disconnected"].includes(key)) return "critical";
  if (["warning", "high", "medium", "crowded"].includes(key)) return "warning";
  if (["running", "success", "connected", "normal", "low", "safe"].includes(key)) return "success";
  if (["info", "loading"].includes(key)) return "info";
  return "neutral";
}
