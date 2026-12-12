import { useMemo, useState } from "react";
import PageHeader from "../components/common/PageHeader";
import Feedback from "../components/common/Feedback";
import Status from "../components/common/Status";
import PlatformIcon from "../components/common/PlatformIcon";
import DetailList from "../components/operations/DetailList";
import OperationDialog from "../components/operations/OperationDialog";
import InvestigationStatus from "../components/investigation/InvestigationStatus";
import { evidenceKey, hasInvestigationData, measurement, moveEvidence } from "../utils/investigation";
import "../styles/workspace/investigation.css";

function fileSize(value) {
  const bytes = measurement(value);
  if (bytes === null || bytes < 0) return "Unavailable";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
}

function category(filename) {
  const prefix = filename?.match(/^(critical|high)(?:_|\b)/i)?.[1].toLowerCase();
  if (prefix === "critical") return ["Critical filename", "critical"];
  if (prefix === "high") return ["High filename", "warning"];
  return ["Snapshot", "neutral"];
}

function EvidenceImage({ item, thumbnail = false }) {
  const [phase, setPhase] = useState("loading");
  const message = !item.url ? "Image URL unavailable" : phase === "error" ? "Image request failed" : "Loading image…";
  return (
    <span className="ops-frame investigation-media" data-media={item.url ? phase : "missing"}>
      {item.url && phase !== "error" && <img src={item.url} decoding="async" loading={thumbnail ? "lazy" : "eager"}
        alt={thumbnail ? "" : `Saved evidence image: ${item.filename || "snapshot"}`}
        onLoad={() => setPhase("ready")} onError={() => setPhase("error")} />}
      {(!item.url || phase !== "ready") && <span className="ops-frame-message" role={thumbnail ? undefined : "status"}>
        <PlatformIcon name="monitoring" size={22} />{message}
      </span>}
    </span>
  );
}

export default function EvidencePage({ data }) {
  const { evidence, fetchDashboardData, refreshing } = data;
  const [selected, setSelected] = useState(null);
  const gallery = useMemo(() => evidence.filter(Boolean).slice(0, 80), [evidence]);
  const index = selected ? gallery.findIndex((item) => evidenceKey(item) === evidenceKey(selected.item)) : -1;
  const active = index >= 0 ? gallery[index] : selected?.item;
  const move = (direction) => setSelected((current) => ({ ...current, item: moveEvidence(gallery, current.item, direction) }));

  return (
    <div className="ops-page investigation-page">
      <PageHeader page="evidence" actions={<button type="button" className="ws-button" disabled={refreshing} onClick={fetchDashboardData}>Refresh</button>}>
        Inspect saved snapshots and their original file metadata.
      </PageHeader>
      <InvestigationStatus data={data} subject="evidence records" />
      {hasInvestigationData(data) && <section aria-labelledby="evidence-gallery">
        <div className="ops-row-head investigation-scope">
          <div><h2 id="evidence-gallery">Snapshot gallery</h2>
            <p className="ops-meta">Showing {gallery.length} of {evidence.length} returned snapshots · newest file records first</p></div>
        </div>
        {gallery.length ? <div className="investigation-gallery">
          {gallery.map((item) => {
            const key = evidenceKey(item);
            const [label, tone] = category(item.filename);
            return (
              <button key={key} type="button" className="investigation-tile" data-selected={active && evidenceKey(active) === key ? "true" : undefined}
                onClick={(event) => { setSelected({ item, opener: event.currentTarget }); }} aria-haspopup="dialog">
                <EvidenceImage key={item.url} item={item} thumbnail />
                <span className="investigation-tile-details">
                  <Status tone={tone} label={label} />
                  <strong>{item.filename || "Saved snapshot"}</strong>
                  <span>{item.directory || "Storage source unavailable"}</span>
                  <span>{item.created || "File timestamp unavailable"} · {fileSize(item.size)}</span>
                </span>
              </button>
            );
          })}
        </div> : <Feedback>No saved evidence snapshots were returned.</Feedback>}
      </section>}
      {active && <OperationDialog className="investigation-dialog" label="Inspect saved evidence" onDismiss={() => setSelected(null)} returnFocus={selected.opener}>
        <div onKeyDown={(event) => {
          if (gallery.length < 2 || !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
          event.preventDefault();
          move(event.key === "ArrowLeft" ? -1 : 1);
        }}>
          <header className="ops-row-head">
            <div><h2>Saved evidence</h2>
              <p className="ops-meta" aria-live="polite">{index < 0 ? "Selected snapshot is outside the current gallery." : `${index + 1} of ${gallery.length} displayed snapshots`}</p>
            </div>
            <button type="button" className="ws-button" data-dialog-focus onClick={() => setSelected(null)}>Close preview</button>
          </header>
          <div className="investigation-inspector">
            <EvidenceImage key={`${evidenceKey(active)}:${active.url}`} item={active} />
            <div>
              <h3>File details</h3>
              <DetailList entries={[
                ["Filename", active.filename],
                ["Storage source", active.directory],
                ["File timestamp", active.created],
                ["File size", fileSize(active.size)],
                ["Type", active.type],
                ["Category", category(active.filename)[0]],
              ]} />
              <p className="ops-meta">The service reports file modification time. Capture time and camera identity are unavailable.</p>
              {active.url && <a className="ws-button" href={active.url} download={active.filename} target="_blank" rel="noreferrer">Download image</a>}
            </div>
          </div>
          <footer className="ops-actions investigation-dialog-footer">
            <button className="ws-button" type="button" onClick={() => move(-1)} disabled={gallery.length < 2}>← Previous</button>
            <button className="ws-button" type="button" onClick={() => move(1)} disabled={gallery.length < 2}>Next →</button>
          </footer>
        </div>
      </OperationDialog>}
    </div>
  );
}
