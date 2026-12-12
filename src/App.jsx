import { lazy, Suspense } from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  useLocation,
} from "react-router-dom";

import "./styles/index.css";
import "./styles/v44-system-cleanup.css";

import InteractiveLaunch from "./pages/InteractiveLaunch";
import { landingMode } from "./pages/landingModes";

const LaunchPage = lazy(() => import("./pages/Launch"));
const AppShell = lazy(() => import("./DashboardRoutes"));
const DigitalTwin = lazy(() => import("./components/digital-twin/DigitalTwin"));

function Homepage() {
  const { search } = useLocation();
  const { enabled, layout } = landingMode(search);
  return enabled ? <InteractiveLaunch layout={layout} /> : <Suspense fallback={null}><LaunchPage /></Suspense>;
}

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Homepage />} />
        <Route path="/digital-twin" element={
          <Suspense fallback={<div>Loading 3D scene…</div>}>
            <DigitalTwin />
          </Suspense>
        } />
        <Route path="*" element={<Suspense fallback={null}><AppShell /></Suspense>} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;