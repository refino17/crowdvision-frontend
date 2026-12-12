import { Link } from "react-router-dom";
import PlatformIcon from "../components/common/PlatformIcon";
import Status from "../components/common/Status";
import { compactSourceLabel } from "../utils/display";
import { workspaceStatus } from "../utils/workspaceStatus";

export default function Topbar({ apiStatus, engineStatus, sourceProfile, cameraHealth, lastUpdated, route, menu, onOpenNavigation, navigationOpen }) {
  const { api, engine } = workspaceStatus(apiStatus, engineStatus);
  const source = engineStatus?.active_profile || sourceProfile;
  const sourceState = cameraHealth?.active_online === true ? "Source available"
    : cameraHealth?.active_online === false ? "Source unavailable" : "Source status unknown";
  return (
    <header className="ws-topbar">
      <div className="ws-topbar-leading">
        <button ref={menu} type="button" className="ws-button ws-icon ws-menu-trigger" aria-label="Open navigation"
          aria-controls="crowdvision-navigation" aria-expanded={navigationOpen} onClick={onOpenNavigation}>
          <PlatformIcon name="menu" />
        </button>
        <nav className="ws-breadcrumb" aria-label="Breadcrumb">
          <Link to="/dashboard">Workspace</Link>
          <PlatformIcon name="chevron" size={14} />
          <strong aria-current="page">{route.name}</strong>
        </nav>
        <Link className="ws-button ws-icon ws-home" to="/" aria-label="Return to homepage" title="Homepage"><PlatformIcon name="home" size={18} /></Link>
      </div>
      <div className="ws-topbar-context">
        <div className="ws-topbar-status">
          <Status label={api[0]} tone={api[1]} />
          <Status label={engine[0]} tone={engine[1]} />
        </div>
        {apiStatus === "online" && source && <span className="ws-context-item" title={`${sourceState}: ${source}`}><PlatformIcon name="camera" size={15} />{compactSourceLabel(source, 24)} · {sourceState}</span>}
        {lastUpdated && <span className="ws-context-item" title={`Last successful workspace sync: ${lastUpdated}`}><PlatformIcon name="clock" size={15} />Synced {lastUpdated}</span>}
      </div>
    </header>
  );
}
