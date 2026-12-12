import { NavLink } from "react-router-dom";
import PlatformIcon from "../components/common/PlatformIcon";
import { workspaceGroups } from "../config/workspaceRoutes";

export default function Sidebar({ drawer, compact, mobileOpen, isMobile, onToggleCollapse, onClose }) {
  return (
    <aside
      ref={drawer}
      id="crowdvision-navigation"
      className={`ws-sidebar${mobileOpen ? " ws-drawer-open" : ""}`}
      role={mobileOpen ? "dialog" : undefined}
      aria-modal={mobileOpen || undefined}
      aria-label="Primary navigation"
      inert={isMobile && !mobileOpen || undefined}
    >
      <div className="ws-brand-row">
        <NavLink to="/" className="ws-brand" title="CrowdVision AI home" aria-label="CrowdVision AI home">
          <span className="ws-mark"><PlatformIcon name="brand" size={22} /></span>
          {!compact && <span><strong>CrowdVision AI</strong><small>Spatial intelligence</small></span>}
        </NavLink>
        {isMobile && <button type="button" className="ws-button ws-icon" aria-label="Close navigation" onClick={onClose}><PlatformIcon name="close" /></button>}
      </div>
      <nav aria-label="Workspace">
        {workspaceGroups.map(({ label, routes }) => (
          <div className="ws-nav-group" key={label} role="group" aria-label={label}>
            {!compact && <p>{label}</p>}
            {routes.map(({ path, name, icon }) => (
              <NavLink key={path} to={path} end title={compact ? name : undefined} aria-label={name} onClick={mobileOpen ? onClose : undefined}>
                <PlatformIcon name={icon} size={18} />
                {!compact && <span>{name}</span>}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
      {!isMobile && (
        <button type="button" className="ws-button ws-collapse" onClick={onToggleCollapse}
          aria-expanded={!compact} aria-controls="crowdvision-navigation" aria-label={compact ? "Expand sidebar" : "Collapse sidebar"}
          title={compact ? "Expand sidebar" : "Collapse sidebar"}>
          <PlatformIcon name={compact ? "expand" : "collapse"} size={18} />
          {!compact && "Collapse sidebar"}
        </button>
      )}
    </aside>
  );
}
