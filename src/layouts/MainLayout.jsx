import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { workspaceRoutes } from "../config/workspaceRoutes";
import { AppearanceContext } from "./AppearanceContext";
import { persistAppearance, readAppearance, systemAppearanceQuery } from "../utils/appearance";
import Sidebar from "./Sidebar";
import Topbar from "./Topbar";
import "../styles/workspace/index.css";

const preferenceKey = "crowdvision.sidebar.collapsed.v45";
const mobileQuery = "(max-width: 900px)";
const compactQuery = "(max-width: 1240px)";

function savedPreference() {
  try {
    const saved = localStorage.getItem(preferenceKey);
    return saved === "true" ? true : saved === "false" ? false : null;
  } catch {
    return null;
  }
}

function useMediaQuery(query) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [query]);
  return matches;
}

export default function MainLayout({ apiStatus, engineStatus, sourceProfile, cameraHealth, lastUpdated, children }) {
  const { pathname, key } = useLocation();
  const route = workspaceRoutes[pathname.split("/")[1].toLowerCase()] ?? workspaceRoutes.dashboard;
  const [appearance, setAppearance] = useState(() => readAppearance(window));
  const [appearanceSaved, setAppearanceSaved] = useState(true);
  const systemLight = useMediaQuery(systemAppearanceQuery);
  const effectiveAppearance = appearance === "system" ? (systemLight ? "light" : "dark") : appearance;
  function updateAppearance(value) {
    setAppearance(value);
    setAppearanceSaved(persistAppearance(window, value));
  }
  const [preference, setPreference] = useState(savedPreference);
  const isMobile = useMediaQuery(mobileQuery);
  const compactDefault = useMediaQuery(compactQuery);
  const compact = !isMobile && (preference ?? compactDefault);
  const [openAt, setOpenAt] = useState(null);
  const mobileOpen = isMobile && openAt === key;
  const drawer = useRef(null);
  const menu = useRef(null);

  useEffect(() => {
    const previousTitle = document.title;
    document.title = `CrowdVision AI | ${route.name}`;
    return () => { document.title = previousTitle; };
  }, [route]);

  useEffect(() => {
    if (!mobileOpen) return;
    const previousOverflow = document.body.style.overflow;
    const trigger = menu.current;
    const panel = drawer.current;
    document.body.style.overflow = "hidden";
    panel.querySelector("button").focus();
    function handleKey(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpenAt(null);
      } else if (event.key === "Tab") {
        const controls = [...panel.querySelectorAll("a[href], button:not(:disabled)")];
        const first = controls[0];
        const last = controls.at(-1);
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }
    const viewport = window.matchMedia(mobileQuery);
    const closeOnDesktop = (event) => { if (!event.matches) setOpenAt(null); };
    viewport.addEventListener("change", closeOnDesktop);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKey);
      viewport.removeEventListener("change", closeOnDesktop);
      trigger?.focus();
    };
  }, [mobileOpen]);

  function toggleCompact() {
    const next = !compact;
    setPreference(next);
    try { localStorage.setItem(preferenceKey, String(next)); } catch { /* Optional preference. */ }
  }

  return (
    <div data-workspace data-appearance={appearance} data-theme={effectiveAppearance} className={`ws-shell page-${route.id}${compact ? " ws-compact" : ""}`}>
      {mobileOpen && <div className="ws-backdrop" aria-hidden="true" onClick={() => setOpenAt(null)} />}
      <Sidebar drawer={drawer} compact={compact} isMobile={isMobile} mobileOpen={mobileOpen}
        onClose={() => setOpenAt(null)} onToggleCollapse={toggleCompact} />
      <div className="ws-main" inert={mobileOpen || undefined}>
        <Topbar apiStatus={apiStatus} engineStatus={engineStatus} sourceProfile={sourceProfile} cameraHealth={cameraHealth} lastUpdated={lastUpdated}
          route={route} menu={menu} navigationOpen={mobileOpen} onOpenNavigation={() => setOpenAt(key)} />
        <main className="ws-content dashboard"><AppearanceContext.Provider value={{ appearance, effectiveAppearance, updateAppearance, appearanceSaved }}>
          {children}
        </AppearanceContext.Provider></main>
      </div>
    </div>
  );
}
