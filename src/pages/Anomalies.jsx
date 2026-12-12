import { useMemo, useState } from "react";
import PageHeader from "../components/common/PageHeader";
import Status from "../components/common/Status";
import RecordTable from "../components/operations/RecordTable";
import RecordSeverity from "../components/operations/RecordSeverity";
import { monitoringState } from "../utils/operations";
import { countRecords, recordFeedback, recordTime, recordValue } from "../utils/records";
import "../styles/workspace/records.css";

const columns = [
  { key: "timestamp", label: "Recorded time", format: recordTime },
  { key: "camera_profile", label: "Source ID" },
  { key: "anomaly_type", label: "Anomaly type" },
  { key: "anomaly_score", label: "Score (0–100)", align: "numeric" },
  { key: "anomaly_severity", label: "Recorded severity", render: (value) => <RecordSeverity kind="anomaly" value={value} /> },
  { key: "anomaly_zone", label: "Affected zone" },
  { key: "anomaly_recommendation", label: "Automated recommendation" },
];

export default function AnomaliesPage({ data }) {
  const [refreshing, setRefreshing] = useState(false);
  const rows = useMemo(() => data.anomalies.slice(-50).reverse(), [data.anomalies]);
  const distribution = useMemo(() => countRecords(rows, "anomaly_type"), [rows]);
  const state = monitoringState(data);
  const active = state === "live" ? data.latestAnomaly : null;
  const summary = data.anomalySummary;
  const feedback = recordFeedback({ loading: refreshing || data.dataStatus === "loading", failed: data.dataStatus === "error",
    loaded: rows.length, visible: rows.length, name: "anomaly records" });

  async function refresh() {
    setRefreshing(true);
    try { await data.fetchDashboardData(); } finally { setRefreshing(false); }
  }

  return (
    <div className="record-page record-anomalies">
      <PageHeader page="anomalies">Review unusual activity and how the monitoring rules scored each recorded event.</PageHeader>
      <section className="panel record-context" aria-label="Anomaly context">
        <div><strong>Current assessment</strong>
          <Status label={active ? "Anomaly reported" : state === "live" ? "No active anomaly reported" : "Current assessment unavailable"} tone={active ? "warning" : "neutral"} />
          {active && <p>{recordValue(active.anomaly_type)} · score {recordValue(active.anomaly_score)} · {recordValue(active.anomaly_zone)}</p>}</div>
        <div><strong>All recorded anomalies</strong><span>{recordValue(summary?.total_anomalies)}</span></div>
        <div><strong>Highest stored score</strong><span>{summary?.total_anomalies ? recordValue(summary.highest_anomaly_score) : "Unavailable"}</span></div>
        <div><strong>Most recent recorded anomaly</strong><span>{recordTime(summary?.latest_recorded_at)}</span></div>
      </section>
      <div className="record-investigation">
        <RecordTable title="Anomaly records" columns={columns} rows={rows} refreshing={refreshing} onRefresh={refresh} feedback={feedback}
          scope={`${rows.length} loaded records · latest 50 returned · timestamps as reported`}
          detailFields={[{ key: "alert_message", label: "Recorded alert" }, { key: "total_people", label: "People" }, { key: "occupancy", label: "Occupancy" }]} />
        <aside className="panel record-distribution">
          <h2>Anomalies by type</h2>
          <p className="record-scope">Counts from the {rows.length} loaded records.</p>
          {distribution.length > 0 ? <ul>{distribution.map(([type, count]) => (
            <li key={type}><div><span>{type}</span><strong>{count}</strong></div>
              <meter min={0} max={rows.length} value={count} aria-label={`${type}: ${count} of ${rows.length} loaded records`} />
            </li>
          ))}</ul> : <p className="record-scope">No loaded records to summarize.</p>}
          <p className="record-scope">The rule-based score is a 0–100 index. It does not measure probability or detection confidence. Recommendations are automated.</p>
        </aside>
      </div>
    </div>
  );
}
