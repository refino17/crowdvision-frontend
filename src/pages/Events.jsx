import { useMemo, useState } from "react";
import PageHeader from "../components/common/PageHeader";
import RecordTable from "../components/operations/RecordTable";
import RecordSeverity from "../components/operations/RecordSeverity";
import { recordFeedback, recordTime, filterRecords, countRecords } from "../utils/records";
import "../styles/workspace/records.css";

const columns = [
  { key: "timestamp", label: "Recorded time", format: recordTime },
  { key: "camera_profile", label: "Source ID" },
  { key: "total_people", label: "People", align: "numeric" },
  { key: "zone_count", label: "Zone count", align: "numeric" },
  { key: "occupancy", label: "Occupancy", align: "numeric" },
  { key: "predicted_people", label: "Predicted people", align: "numeric" },
  { key: "predicted_occupancy", label: "Predicted occupancy", align: "numeric" },
  { key: "anomaly_type", label: "Anomaly type" },
  { key: "anomaly_score", label: "Anomaly score", align: "numeric" },
  { key: "density_level", label: "Density", render: (value) => <RecordSeverity kind="density" value={value} /> },
  { key: "alert_message", label: "Recorded alert" },
];

const searchFields = ["timestamp", "camera_profile", "anomaly_type", "density_level", "alert_message"];

export default function EventsPage({ data }) {
  const { events, fetchDashboardData, dataStatus } = data;
  const [query, setQuery] = useState("");
  const [density, setDensity] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const loaded = useMemo(() => events.slice(-50).reverse(), [events]);
  const levels = useMemo(() => countRecords(loaded.filter((row) => row.density_level), "density_level"), [loaded]);
  const rows = useMemo(() => filterRecords(loaded, { query, field: "density_level", value: density }, searchFields), [loaded, query, density]);
  const feedback = recordFeedback({ loading: refreshing || dataStatus === "loading", failed: dataStatus === "error", loaded: loaded.length,
    visible: rows.length, filtered: Boolean(query.trim() || density), name: "event records" });

  async function refresh() {
    setRefreshing(true);
    try { await fetchDashboardData(); } finally { setRefreshing(false); }
  }

  return (
    <div className="record-page record-events">
      <PageHeader page="events">Inspect recorded crowd measurements, alerts and forecast values.</PageHeader>
      <RecordTable title="Event records" columns={columns} rows={rows} refreshing={refreshing} onRefresh={refresh} feedback={feedback}
        scope={`Showing ${rows.length} of ${loaded.length} loaded records · newest 50 of the service response · timestamps as reported`}
        filters={<div className="record-filters">
          <label>Search loaded events<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Time, source, anomaly or alert" /></label>
          <label>Recorded density<select value={density} onChange={(event) => setDensity(event.target.value)}>
            <option value="">All density values</option>
            {density && !levels.some(([value]) => value === density) && <option value={density}>{density}</option>}
            {levels.map(([level]) => <option key={level}>{level}</option>)}
          </select></label>
          {(query || density) && <button className="ws-button" data-variant="text" type="button" onClick={() => { setQuery(""); setDensity(""); }}>Clear filters</button>}
        </div>} />
    </div>
  );
}
