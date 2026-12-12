import { Link } from "react-router-dom";
import Badge from "../common/Badge";
import SectionHead from "../common/SectionHead";

function normalizeSeverity(value) {
  const severity = String(value || "normal").toLowerCase();
  if (["critical", "high", "medium", "warning", "normal", "info"].includes(severity)) {
    return severity;
  }
  return "normal";
}

function formatMeta(note) {
  const source = note?.source || note?.camera_profile || "CrowdVision AI";
  const category = note?.category || note?.type || "system";
  return `${String(category).replaceAll("_", " ")} • ${source}`;
}

const related = {
  incident: ["/incidents", "View incidents"],
  anomaly: ["/anomalies", "View anomalies"],
  camera: ["/monitoring", "Open monitoring"],
  crowd: ["/events", "View events"],
};

function NotificationItem({ note }) {
  const severity = normalizeSeverity(note?.severity);
  const link = related[note?.category];

  return (
    <div
      className={`notification-item ${severity}`}
    >
      <div>
        <div className="notification-title-row">
          <strong>{note?.title || "CrowdVision Alert"}</strong>
          <Badge value={severity} />
          <em>{formatMeta(note)}</em>
        </div>
        <p>{note?.message || "No extra detail supplied."}</p>
        {note?.action && note.action !== "Monitor" && (
          <small>Action: {note.action}</small>
        )}
        {link && <Link className="ops-note-link" to={link[0]}>{link[1]}</Link>}
      </div>
      <span>{note?.time || "Time unavailable"}</span>
    </div>
  );
}

export default function NotificationCenter({ notifications, monitoring, state, unavailableLabel = "Monitoring stopped" }) {
  const items = Array.isArray(notifications) ? notifications : [];
  const activeItems = monitoring ? items.filter((item) => item?.is_active === true) : [];
  const recentItems = items.filter((item) => !monitoring || item?.is_active !== true).slice(0, 4);

  return (
    <section className="panel notification-panel enterprise-notification-center v44-notification-center ws-notifications">
      <SectionHead
        title="Alerts & Recent Activity"
        badge={
          <Badge
            value={activeItems.length ? `${activeItems.length} active` : monitoring ? "No active alerts" : state === "loading" ? "Loading" : state === "error" ? "Current alerts unavailable" : unavailableLabel}
            type={activeItems.length ? "critical" : "neutral"}
          />
        }
      />

      <div className="v44-notification-columns">
        <section className="v44-notification-group active-group">
          <div className="v44-notification-group-head">
            <span>Active Alerts</span>
            {monitoring && <strong>{activeItems.length}</strong>}
          </div>

          <div className="notification-list compact-list">
            {activeItems.length === 0 ? (
              <div className="notification-item normal quiet-state">
                <div>
                  <strong>{monitoring ? "No active alerts" : "Current activity unavailable"}</strong>
                  <p>{monitoring ? "There are no active alerts in the latest response." : "Recent records are shown separately."}</p>
                </div>
              </div>
            ) : (
              activeItems.map((note, index) => (
                <NotificationItem note={note} key={note.id || index} />
              ))
            )}
          </div>
        </section>

        <section className="v44-notification-group recent-group">
          <div className="v44-notification-group-head">
            <span>Recent Activity</span>
            <strong>{recentItems.length}</strong>
          </div>

          <div className="notification-list compact-list">
            {recentItems.length === 0 ? (
              <div className="notification-item normal quiet-state">
                <div>
                  <strong>No recent activity</strong>
                  <p>New monitoring, camera, and safety events will appear here.</p>
                </div>
                <span>History</span>
              </div>
            ) : (
              recentItems.map((note, index) => (
                <NotificationItem note={note} key={note.id || index} />
              ))
            )}
          </div>
        </section>
      </div>
    </section>
  );
}