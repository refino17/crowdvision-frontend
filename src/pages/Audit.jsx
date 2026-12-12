import { useMemo, useState } from "react";
import PageHeader from "../components/common/PageHeader";
import Status from "../components/common/Status";
import Feedback from "../components/common/Feedback";
import RecordTable from "../components/operations/RecordTable";
import DetailList from "../components/operations/DetailList";
import { API_BASE_URL } from "../config/constants";
import { configurationLabel, recordFeedback, recordTime, recordTone, recordValue } from "../utils/records";
import useRecordRequest from "../utils/useRecordRequest";
import "../styles/workspace/records.css";

const initial = { category: "all", status: "all" };
const categories = ["all", "engine", "camera_source", "camera_network", "security", "telegram", "reports", "system"];
const statuses = ["all", "Info", "Started", "Stopped", "Updated", "Created", "Deleted", "Connected", "Disconnected", "Sent", "Failed", "Rejected", "Viewed"];

function prettyCategory(value) {
  return value ? value.replace(/_/g, " ").replace(/\b\w/g, (char) => char.toUpperCase()) : recordValue(value);
}

const columns = [
  { key: "time", label: "Recorded time", format: recordTime },
  { key: "actor", label: "Actor" },
  { key: "action", label: "Action" },
  { key: "category", label: "Category", format: prettyCategory },
  { key: "source", label: "Source" },
  { key: "status", label: "Outcome", render: (value, row) => <Status label={recordValue(value)} tone={recordTone("audit", row.severity)} /> },
  { key: "details", label: "Details" },
];

async function requestAudit(query, signal) {
  const params = new URLSearchParams({ limit: "250", ...query });
  const read = (path) => fetch(`${API_BASE_URL}/api/${path}`, { signal });
  const [logs, access, delivery] = await Promise.all([
    read(`audit/logs?${params}`), read("security/status"), read("telegram/status"),
  ]);
  if (!logs.ok) throw new Error("Audit records unavailable");
  const [result, security, telegram] = await Promise.all([
    logs.json(),
    access.ok ? access.json() : null,
    delivery.ok ? delivery.json() : null,
  ]);
  return { ...result, query, security, telegram: telegram ?? security?.telegram ?? null };
}

export default function AuditPage() {
  const [filters, setFilters] = useState(initial);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState(null);
  const request = useRecordRequest(requestAudit, initial, 20000);
  const { data } = request;
  const rows = data?.logs;
  const { security, telegram, summary } = data ?? {};
  const previousScope = data && (data.query.category !== filters.category || data.query.status !== filters.status);
  const options = useMemo(() => ({
    categories: [...new Set([...categories, filters.category, ...(rows ?? []).map((item) => item.category).filter(Boolean)])],
    statuses: [...new Set([...statuses, filters.status, ...(rows ?? []).map((item) => item.status).filter(Boolean)])],
  }), [rows, filters]);
  const feedback = recordFeedback({ loading: request.loading, failed: request.failed, loaded: rows?.length, visible: rows?.length ?? 0,
    filtered: filters.category !== "all" || filters.status !== "all", name: "audit records" });

  function filter(field, value) {
    const next = { ...filters, [field]: value };
    setFilters(next);
    request.refresh(next);
  }

  async function sendTelegramTest() {
    setSending(true);
    setMessage(null);
    try {
      const response = await fetch(`${API_BASE_URL}/api/telegram/test`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "CrowdVision Telegram Test", message: "Telegram alert delivery has been verified from the Audit Center.", severity: "warning" }),
      });
      setMessage(response.ok ? { text: "Telegram test alert sent successfully." } : { tone: "critical", text: "Unable to send Telegram test alert." });
    } catch {
      setMessage({ tone: "critical", text: "Unable to send Telegram test alert." });
    } finally {
      setSending(false);
      request.refresh();
    }
  }

  return (
    <div className="record-page record-audit">
      <PageHeader page="audit">Review operational activity, remote access configuration and notification delivery.</PageHeader>
      <RecordTable title="Operational audit records" columns={columns} rows={rows ?? []} rowKey={(row) => row.id}
        refreshing={request.loading} onRefresh={() => request.refresh()} feedback={feedback}
        scope={previousScope ? "Showing the last retrieved filters while the current selection is unavailable."
          : summary ? `${summary.total_records} returned · ${summary.warnings} warnings · ${summary.rejections} failed, blocked or rejected · up to 250 filtered records`
          : "Up to 250 filtered records · timestamps as reported"}
        detailFields={[{ key: "severity", label: "Recorded severity" }]}
        filters={<div className="record-filters">
          <label>Action category<select value={filters.category} onChange={(event) => filter("category", event.target.value)}>
            {options.categories.map((category) => <option value={category} key={category}>{category === "all" ? "All categories" : prettyCategory(category)}</option>)}
          </select></label>
          <label>Recorded outcome<select value={filters.status} onChange={(event) => filter("status", event.target.value)}>
            {options.statuses.map((status) => <option value={status} key={status}>{status === "all" ? "All outcomes" : status}</option>)}
          </select></label>
        </div>} />
      <div className="record-config">
        <section className="panel">
          <h2>Access configuration</h2>
          <p className="record-scope">Remote camera authorization settings reported by the service.</p>
          <DetailList entries={[
            ["Remote camera key", security ? security.edge_api_key_enabled ? "Enabled" : "Not configured" : "Unavailable"],
            ["Header", security?.edge_security_header],
            ["Stored value", configurationLabel(security?.edge_api_key, security)],
            ["Storage mode", security?.storage_mode],
          ]} />
        </section>
        <section className="panel">
          <h2>Delivery configuration</h2>
          <p className="record-scope">Telegram configuration values are hidden in this view.</p>
          <DetailList entries={[
            ["Alerts", telegram ? telegram.enabled ? "Enabled" : "Disabled" : "Unavailable"],
            ["Bot token", configurationLabel(telegram?.bot_token, telegram)],
            ["Chat identifier", configurationLabel(telegram?.chat_id, telegram)],
            ["Minimum severity", telegram?.min_severity],
          ]} />
          <button type="button" className="ws-button" onClick={sendTelegramTest} disabled={!telegram?.configured || request.failed || sending}>
            {sending ? "Sending…" : "Send test alert"}
          </button>
          {message && <div role="status"><Feedback tone={message.tone}>{message.text}</Feedback></div>}
        </section>
      </div>
    </div>
  );
}
