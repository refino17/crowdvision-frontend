import { useState } from "react";
import PageHeader from "../components/common/PageHeader";
import Status from "../components/common/Status";
import RecordTable from "../components/operations/RecordTable";
import RecordSeverity from "../components/operations/RecordSeverity";
import { API_BASE_URL } from "../config/constants";
import { monitoringState } from "../utils/operations";
import { recordDuration, recordFeedback, recordTime, recordValue } from "../utils/records";
import useRecordRequest from "../utils/useRecordRequest";
import "../styles/workspace/records.css";

const PAGE_SIZE = 20;
const initial = { page: 1, density: "all", source: "all" };
const columns = [
  { key: "timestamp", label: "Recorded time", format: recordTime },
  { key: "camera_profile", label: "Source ID" },
  { key: "total_people", label: "People", align: "numeric" },
  { key: "density_level", label: "Recorded density", render: (value) => <RecordSeverity kind="density" value={value} /> },
  { key: "incident_duration", label: "Duration", format: recordDuration, align: "numeric" },
  { key: "danger_zone", label: "Affected zone" },
  { key: "recommendation", label: "Recorded recommendation" },
];
const detailFields = [
  { key: "incident_duration", label: "Original duration (seconds)" },
  { key: "alert_message", label: "Recorded alert" },
  { key: "occupancy", label: "Occupancy" },
  { key: "zone_count", label: "Zone count" },
];

async function requestIncidents(query, signal) {
  const params = new URLSearchParams({ ...query, page_size: PAGE_SIZE });
  const response = await fetch(`${API_BASE_URL}/api/incidents?${params}`, { cache: "no-store", signal });
  if (!response.ok) throw new Error("Incident history unavailable");
  return { ...await response.json(), query };
}

export default function IncidentsPage({ data }) {
  const [filters, setFilters] = useState(initial);
  const history = useRecordRequest(requestIncidents, initial);
  const rows = history.data?.incidents ?? [];
  const pagination = history.data?.pagination;
  const previousScope = history.data && (history.data.query.density !== filters.density || history.data.query.source !== filters.source);
  const state = monitoringState(data);
  const active = state === "live" ? data.latestIncident : null;
  const summary = data.incidentSummary;
  const feedback = recordFeedback({ loading: history.loading, failed: history.failed, loaded: rows.length, visible: rows.length,
    filtered: filters.density !== "all" || filters.source !== "all", name: "incident records" });

  function filter(field, value) {
    const next = { ...filters, [field]: value };
    setFilters(next);
    history.refresh(next);
  }
  function goTo(page) { history.refresh({ ...filters, page }); }

  return (
    <div className="record-page record-incidents">
      <PageHeader page="incidents">Investigate recorded incidents and distinguish them from current activity.</PageHeader>
      <section className="panel record-context" aria-label="Incident context">
        <div><strong>Current assessment</strong><Status label={active ? "Active incident reported" : state === "live" ? "No active incident reported" : "Current assessment unavailable"} tone={active ? "critical" : "neutral"} />
          {active && <p>Affected zone · {recordValue(active.danger_zone)}. Duration · {recordDuration(active.incident_duration)}. {recordValue(active.recommendation)}</p>}</div>
        <div><strong>All recorded incident events</strong><span>{recordValue(summary?.total_incident_events)}</span></div>
        <div><strong>Longest recorded duration</strong><span>{summary?.total_incident_events ? recordDuration(summary.longest_incident_duration) : "Unavailable"}</span></div>
        <div><strong>Most recent recorded incident</strong><span>{recordTime(summary?.latest_recorded_at)}</span></div>
      </section>
      <RecordTable title="Incident history" columns={columns} detailFields={detailFields} rows={rows} refreshing={history.loading}
        onRefresh={() => { data.fetchDashboardData(); goTo(pagination?.page ?? 1); }} feedback={feedback}
        scope={previousScope ? "Showing the last retrieved filters while the current selection is unavailable." : pagination
          ? `${pagination.total} matching stored records · showing ${rows.length} on this page · timestamps as reported`
          : "Server-filtered incident history · 20 records per page"}
        filters={<div className="record-filters">
          <label>Recorded density<select value={filters.density} onChange={(event) => filter("density", event.target.value)}>
            <option value="all">All density values</option><option value="High">High</option><option value="Critical">Critical</option>
          </select></label>
          <label>Camera source<select value={filters.source} onChange={(event) => filter("source", event.target.value)}>
            <option value="all">All sources</option>
            {data.cameraProfiles.map((profile) => <option key={profile.key} value={profile.key}>{profile.name}</option>)}
          </select></label>
        </div>}
        footer={<nav className="record-pagination" aria-label="Incident pages">
          <button className="ws-button" type="button" onClick={() => goTo(pagination.page - 1)} disabled={history.loading || previousScope || !(pagination?.page > 1)}>Previous</button>
          <span>Page {pagination?.page ?? 1} of {pagination?.pages ?? 1}</span>
          <button className="ws-button" type="button" onClick={() => goTo(pagination.page + 1)} disabled={history.loading || previousScope || !(pagination?.page < pagination?.pages)}>Next</button>
        </nav>} />
    </div>
  );
}
