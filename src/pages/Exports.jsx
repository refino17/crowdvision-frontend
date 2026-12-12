import { useEffect, useRef, useState } from "react";
import PageHeader from "../components/common/PageHeader";
import Feedback from "../components/common/Feedback";
import { API_BASE_URL } from "../config/constants";
import { exportDatasets, exportFormats } from "../utils/exports";
import "../styles/workspace/utilities.css";

export default function ExportsPanel({ data }) {
  const [status, setStatus] = useState(null);
  const request = useRef(null);
  useEffect(() => () => request.current?.abort(), []);
  const unavailable = data.apiStatus === "offline";
  const empty = data.dataStatus === "ready" && data.summary?.total_events === 0;

  async function download(dataset, format) {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    const label = `${dataset.label} ${format.label}`;
    setStatus({ busy: true, message: `Preparing ${label}…` });
    try {
      const response = await fetch(`${API_BASE_URL}/api/export/${dataset.id}/${format.id}`, { signal: controller.signal });
      if (response.status === 404) {
        setStatus({ message: `No matching records are available for ${label}.` });
        return;
      }
      if (!response.ok) throw new Error("Export request failed");
      const file = await response.blob();
      if (controller.signal.aborted) return;
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      const filename = response.headers.get("content-disposition")?.match(/filename="?([^";]+)/i)?.[1];
      link.href = url;
      link.download = filename || `crowdvision_${dataset.id}.${format.extension}`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
      setStatus({ message: `${label} is ready. Check your browser’s downloads.` });
    } catch {
      if (!controller.signal.aborted) setStatus({ error: true, message: `Could not prepare ${label}. Try again.` });
    } finally {
      request.current = null;
    }
  }

  return (
    <div className="ops-page utility-page">
      <PageHeader page="exports">Download operational data in CSV or Excel for offline analysis and reporting.</PageHeader>
      <section className="panel utility-panel" aria-labelledby="exports-datasets">
        <h2 id="exports-datasets">Export datasets</h2>
        <p className="ops-meta">Exports use the stored event log at request time, across its full available date range.</p>
        <div role="status">
          {unavailable ? <Feedback tone="critical">The API is unavailable. Reconnect to export.</Feedback>
            : empty ? <Feedback>No stored events are available to export.</Feedback>
            : status && <Feedback tone={status.error ? "critical" : undefined}>{status.message}</Feedback>}
        </div>
        <ul className="utility-list">
          {exportDatasets.map((dataset) => (
            <li key={dataset.id} className="utility-row">
              <div><h3>{dataset.label}</h3><p>{dataset.scope}</p></div>
              <div className="ops-actions">
                {exportFormats.map((format) => <button key={format.id} type="button" className="ws-button"
                  aria-label={`Download ${dataset.label} as ${format.label}`} disabled={unavailable || empty || status?.busy}
                  onClick={() => download(dataset, format)}>{format.label} <span className="utility-extension">.{format.extension}</span></button>)}
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
