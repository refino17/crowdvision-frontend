export const workspaceGroups = [
  { label: "Workspace", routes: [["dashboard", "Overview", "dashboard", "Command Center"]] },
  { label: "Monitoring", routes: [
    ["monitoring", "Live Monitoring", "monitoring", "Live Monitoring"],
    ["sources", "Camera Sources", "camera", "Camera Sources"],
    ["incidents", "Incidents", "incident", "Incident Response"],
    ["anomalies", "Anomalies", "activity", "Anomaly Detection"],
  ] },
  { label: "Analysis & Intelligence", routes: [
    ["analytics", "Analytics", "analytics", "Analytics & Trends"],
    ["events", "Event Stream", "events", "Recent Crowd Events"],
    ["evidence", "Evidence", "evidence", "Evidence Snapshots"],
    ["reports", "Reports", "reports", "Report Intelligence Center"],
    ["exports", "Exports", "exports", "Export Analytics"],
  ] },
  { label: "System", routes: [
    ["audit", "Audit Logs", "audit", "Audit Center"],
    ["settings", "Settings", "settings", "Engine & Performance"],
  ] },
].map(({ label, routes }) => ({
  label,
  routes: routes.map(([id, name, icon, heading]) => ({ id, path: `/${id}`, name, icon, heading })),
}));

export const workspaceRoutes = Object.fromEntries(
  workspaceGroups.flatMap(({ routes }) => routes.map((route) => [route.id, route])),
);
