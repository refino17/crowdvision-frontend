import { useState } from "react";
import { API_BASE_URL } from "../../config/constants";
import Status from "../common/Status";
import PlatformIcon from "../common/PlatformIcon";

export default function RemotePreview({ url, live = false, tick = 0 }) {
  const [loaded, setLoaded] = useState(null);
  const [failed, setFailed] = useState(null);
  const absolute = url?.startsWith("http") ? url : url ? `${API_BASE_URL}${url}` : null;
  const src = absolute && live ? `${absolute}${absolute.includes("?") ? "&" : "?"}v=${tick}` : absolute;
  return (
    <div className="ops-frame ops-remote-frame">
      {src && <img src={src} alt={live ? "Live remote preview" : "Saved remote preview"} decoding="async"
        onLoad={() => { setLoaded(absolute); setFailed(null); }} onError={() => setFailed(src)} />}
      {loaded === absolute && src && failed !== src ?
        <div className="ops-frame-caption"><Status label={live ? "Live preview" : "Saved image"} tone={live ? "success" : "neutral"} /></div> :
        <div className="ops-frame-message"><PlatformIcon name="camera" size={26} />
          <strong>{!src || failed === src ? "Preview unavailable" : "Loading preview"}</strong>
        </div>}
    </div>
  );
}
