import { workspaceRoutes } from "../../config/workspaceRoutes";

export default function PageHeader({ page, actions, children }) {
  return (
    <header className="ws-page-header">
      <div>
        <h1>{workspaceRoutes[page].heading}</h1>
        {children && <p>{children}</p>}
      </div>
      {actions && <div className="ops-actions">{actions}</div>}
    </header>
  );
}
