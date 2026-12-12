import { useEffect, useRef, useState } from "react";
import CameraFrame from "./CameraFrame";
import DetailList from "./DetailList";

const controlsIdleMs = 3000;

export default function MonitoringViewer({ source, status, provenance, metrics, refreshing, onRefresh, frame }) {
  const viewer = useRef(null);
  const opener = useRef(null);
  const idle = useRef(null);
  const restoreFocus = useRef(null);
  const [display, setDisplay] = useState("");
  const [clean, setClean] = useState(false);
  const [fit, setFit] = useState("fit");
  const [controlsVisible, setControlsVisible] = useState(true);

  function revealControls() {
    setControlsVisible(true);
    clearTimeout(idle.current);
    idle.current = setTimeout(() => setControlsVisible(false), controlsIdleMs);
  }

  function finish() {
    clearTimeout(idle.current);
    const button = opener.current;
    opener.current = null;
    setDisplay("");
    // Restore focus after the normal workspace controls become visible.
    restoreFocus.current = requestAnimationFrame(() => {
      if (button?.isConnected && !opener.current) button.focus({ preventScroll: true });
    });
  }

  async function open(event, cleanView) {
    const element = viewer.current;
    opener.current = event.currentTarget;
    if (cleanView) setClean(true);
    setDisplay("opening");
    revealControls();
    if (document.fullscreenEnabled && !document.fullscreenElement && element.requestFullscreen) {
      try {
        await element.requestFullscreen();
        return;
      } catch {
        if (!element.isConnected || !opener.current) return;
      }
    }
    setDisplay("immersive");
    element.focus({ preventScroll: true });
  }

  async function exit() {
    if (document.fullscreenElement === viewer.current) {
      try { await document.exitFullscreen(); }
      catch { /* Keep the controls available while the browser remains fullscreen. */ }
    } else {
      finish();
    }
  }

  useEffect(() => {
    const element = viewer.current;
    function syncFullscreen() {
      if (document.fullscreenElement === element) {
        setDisplay("fullscreen");
        element.focus({ preventScroll: true });
      } else if (element.dataset.display === "fullscreen") {
        finish();
      }
    }
    function fullscreenError() {
      if (opener.current && element.dataset.display === "opening") {
        setDisplay("immersive");
        element.focus({ preventScroll: true });
      }
    }
    document.addEventListener("fullscreenchange", syncFullscreen);
    element.addEventListener("fullscreenerror", fullscreenError);
    return () => {
      document.removeEventListener("fullscreenchange", syncFullscreen);
      element.removeEventListener("fullscreenerror", fullscreenError);
      clearTimeout(idle.current);
      cancelAnimationFrame(restoreFocus.current);
      if (document.fullscreenElement === element) void document.exitFullscreen().catch(() => {});
    };
  }, []);

  function shortcuts(event) {
    if (!display || event.ctrlKey || event.altKey || event.metaKey) return;
    revealControls();
    switch (event.key.toLowerCase()) {
      case "escape": void exit(); break;
      case "c": setClean(true); break;
      case "m": setClean(false); break;
      case "f": setFit((value) => value === "fit" ? "fill" : "fit"); break;
      case "r": if (!refreshing) void onRefresh(); break;
      default: return;
    }
    event.preventDefault();
  }

  const expanded = display === "fullscreen" || display === "immersive";
  const refresh = <button className="ws-button" type="button" onClick={onRefresh} disabled={refreshing}>{refreshing ? "Refreshing…" : "Refresh"}</button>;

  return (
    <>
      <div className="ops-video-toolbar monitoring-inline-toolbar">
        <div><strong>{source}</strong><small>{status}</small></div>
        <div className="ops-actions">
          <button className="ws-button" type="button" onClick={(event) => open(event, true)}>Clean View</button>
          <button className="ws-button" type="button" onClick={(event) => open(event, false)}>Full Screen</button>
          {refresh}
        </div>
      </div>
      <div ref={viewer} className="monitoring-viewer" data-display={display} tabIndex={expanded ? 0 : -1}
        role="region" aria-label={display === "immersive" ? "Immersive camera view" : "Camera viewer"}
        onPointerMove={expanded ? revealControls : undefined} onPointerDown={expanded ? revealControls : undefined} onTouchStart={expanded ? revealControls : undefined}
        onKeyDown={shortcuts}>
        <CameraFrame {...frame} className={expanded && fit === "fill" ? "ops-frame-fill" : ""} />
        {expanded && provenance && <div className="monitoring-provenance">{provenance}</div>}
        {expanded && (
          <div className="monitoring-overlay" data-visible={controlsVisible} onFocus={revealControls} onBlur={revealControls}>
            <div className="monitoring-overlay-bar">
              <div className="monitoring-source">
                <strong>{source}</strong>
                <small>{status}{display === "immersive" && " · Immersive mode (browser window)"}</small>
              </div>
              <div className="ops-actions" aria-label="Camera viewing controls">
                <button className="ws-button" type="button" aria-pressed={clean} onClick={() => setClean(true)}>Clean View</button>
                <button className="ws-button" type="button" aria-pressed={!clean} onClick={() => setClean(false)}>Annotated View</button>
                <button className="ws-button" type="button" aria-pressed={fit === "fit"} onClick={() => setFit("fit")}>Fit</button>
                <button className="ws-button" type="button" aria-pressed={fit === "fill"} aria-label="Fill (may crop footage)" title="Fill may crop footage" onClick={() => setFit("fill")}>Fill</button>
                {refresh}
                <button className="ws-button" type="button" onClick={exit}>{display === "immersive" ? "Exit immersive mode" : "Exit fullscreen"}</button>
              </div>
            </div>
            {fit === "fill" && <small>Fill may crop footage.</small>}
            {!clean && metrics.length > 0 && <DetailList entries={metrics} />}
          </div>
        )}
      </div>
    </>
  );
}
