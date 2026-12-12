import { useState } from "react";
import PlatformIcon from "../common/PlatformIcon";

export default function CameraFrame({ src, status, detail, live = false, className = "" }) {
  return (
    <div className={`ops-frame ${className}`}>
      <FrameMedia key={src} src={src} status={status} detail={detail} live={live} />
    </div>
  );
}

function FrameMedia({ src, status, detail, live }) {
  const [phase, setPhase] = useState("loading");
  const available = src && phase === "ready";

  return (
    <>
      {src && phase !== "error" && (
        <img src={src} alt={live ? "Live camera image" : "Recorded or last available camera image"} decoding="async"
          onLoad={() => setPhase("ready")} onError={() => setPhase("error")} />
      )}
      {!available && (
        <div className="ops-frame-message" role="status">
          <PlatformIcon name="monitoring" size={30} />
          <strong>{!src ? status : phase === "error" ? "Camera image unavailable" : "Loading camera image"}</strong>
          <p>{phase === "error" ? "The image request failed. Refresh to try again." : detail}</p>
        </div>
      )}
    </>
  );
}
