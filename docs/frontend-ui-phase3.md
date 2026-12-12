# CrowdVision AI · Phase 3 Operational Command Center

## Design and implementation

Phase 3 uses the approved Phase 2 workspace shell, Inter-first type and restrained turquoise accent. The three pages now prioritize different operator tasks. Dashboard supports orientation and escalation, Monitoring prioritizes the selected camera, and Sources supports configuration and remote worker administration. The homepage, Digital Twin, other route layouts, backend code and approved assets were preserved.

### Dashboard

The Command Center starts with four recorded metrics and a direct link to Live Monitoring. The occupancy chart leads the intelligence section. It shows people counts, the actual sample interval, the sample count and named series. Horizontal spacing is by record, so a gap between dates does not imply continuous collection. The adjacent snapshot names its record time and source. Active alerts require current monitoring data. Recent activity retains severity, source, record time and links to existing operational routes. Incident, anomaly, prediction, distribution and history details remain available below. Camera Network distinguishes the selected main source from remote worker counts and links to both relevant pages.

### Live Monitoring

The camera surface has a dedicated viewing toolbar and room for the video at desktop and narrow widths. The live view retains the existing MJPEG endpoint and overlays. Stopped monitoring displays the saved image when the service reports one. A missing or failed frame has an explicit message. Frame age is labeled relative to the most recent sync and event timestamps retain their own scope. API health, engine state and source readiness remain distinct.

Clean View and Full Screen preserve Command/Clean, Fit/Fill, Refresh and the existing keyboard shortcuts. The presentation shares a native modal with Sources preview. The inline viewer is removed while the presentation is open to avoid a duplicate stream in that view. Engine controls remain outside the viewing toolbar and show pending actions for the existing start, stop and restart commands. Current tracking and camera integrity values require an available source. Recorded data remains separately labeled. Camera profile selection and the source status board remain available.

### Camera Sources

Main-source selection and source availability are independent. Configured devices, stream URLs and uploaded video keep their existing actions and backend routes. Form labels are associated with controls, field help follows the selected type, and submissions show busy state. The file branch explains missing-file validation and clears the native picker after a successful upload. Source removal is visually distinct from selection. Raw source paths are omitted from the summary cards. Remote records preserve worker controls, preview, recorded counts, signal and last reported age. Existing saved images are labeled as saved. Live preview refresh runs only while an eligible preview exists. The remote dialog presents the existing image and data in a keyboard-accessible modal.

## Shared components and CSS

PageHeader accepts actions while retaining its route title contract. StatCard, SectionHead, Status, Badge and Feedback use the Phase 2 tokens. LinePanel accepts series labels and retains the previous unlabeled chart treatment for other consumers. A reusable frame, remote preview, description list and native dialog support the operational pages. The old route imports for `edge-workers-v40.css` and `monitoring-v40.css` were retired after their component classes were replaced. The files remain available in source. `workspace/operations.css` owns the operational grids, form, presentation and camera surface. The Phase 2 shared button specificity fix makes primary and danger variants visible. No new dependencies or continuous visual effects were added.

## Verification and safeguards

Visible Chrome reported ANGLE on the Intel HD Graphics 620. The final guarded run exited with status 0, recorded 3,701 MiB minimum available RAM and 0.18% peak full memory PSI (10-second average), and encountered zero uncaught page exceptions. All twelve routes mounted. The three targets were measured at 1920 × 1080, 1366 × 768, 1280 × 720, 820 × 1180, 390 × 844 and 844 × 390. All 18 document widths equaled the client width. Mobile and tablet sizes used viewport emulation.

The median time from browser navigation command to detected page heading was 452 ms across the 18 samples. Median time to successful workspace sync was 910 ms. These are local smoke measurements with 100 ms observation polling. The workspace issued 22 API requests during a 15.5-second Dashboard observation. The homepage and Digital Twin issued zero API requests in the recorded public-route window. The workspace resumed reads on return.

Actual computed page headings measured 17.16:1. Sampled solid operational text surfaces ranged from 6.12:1 to 17.16:1. The source primary action measured 11.17:1. Native modal entry, Escape and focus restoration were retested after the first browser pass exposed missing focus restoration for programmatic opening. The final driver captured the stopped Monitoring, saved remote preview, form validation and failed request states. The reduced-motion browser preference was emulated and the operational pages add no animated charts or continuous decorative motion.

All 102 Node tests passed, including the 99 existing tests and three new state regressions. Scoped ESLint passed. Ordinary, release-candidate and local-verification builds passed. All 36 original asset hashes matched the source and each build.

The backend ran with actual service code and a private copy of existing records. The monitoring engine was stopped. Captures suppress private imagery without fabricating camera frames. An explicit browser-side request block exercised API failures after the live reads. No state-changing requests, physical camera activation or destructive actions were performed. The read-only browser checks were separate from the application’s existing command handlers.

| # | Check | Result | Evidence |
| --- | --- | --- | --- |
| 1 | Dashboard visual hierarchy | REQUIRES HUMAN REVIEW | Metrics, primary chart and snapshot are visible in the desktop comparison. |
| 2 | Metric accuracy and scope labels | PASS | All four recorded figures matched the corresponding live API summary fields. |
| 3 | Chart readability | PASS | Occupancy chart rendered with named series, explicit units, timestamps, actual range and sample count. |
| 4 | Current and historical activity distinction | PASS | Stopped engine showed current activity unavailable while existing records remained in Recent Activity. |
| 5 | Camera network overview | PASS | Live remote status supplied counts and existing workspace destinations. |
| 6 | Monitoring surface composition | REQUIRES HUMAN REVIEW | Camera-first layout is shown at all sizes. Private image pixels were masked. |
| 7 | Monitoring toolbar | PASS | Clean View and Command presentations opened and exited. Physical live video remained unverified. |
| 8 | Engine and source status distinction | PASS | The live API was connected while the monitoring engine was stopped and the source unavailable. |
| 9 | Monitoring stopped and unavailable states | PASS | Saved-frame labeling and the browser-blocked API state were observed. |
| 10 | Camera Sources layout | REQUIRES HUMAN REVIEW | Configuration and remote sections are shown in the before-and-after sheets. |
| 11 | Source configuration form usability | PASS | Label associations, stream field requirements and file validation passed. No submission reached the backend. |
| 12 | Source action hierarchy | PASS | Viewing and refresh actions are separate from existing source and worker commands. Commands were not executed. |
| 13 | Existing preview and detail behaviour | PASS | An existing saved remote preview opened with details and closed on Escape. Live remote preview unverified. |
| 14 | Keyboard and focus behaviour | PASS | Initial focus and Escape return focus were verified for both dialogs after explicitly restoring the opener. |
| 15 | Responsive layouts | PASS | All 18 samples fit their available width with no detected document overflow. |
| 16 | Actual rendered contrast | PASS | All three page headings measured 17.16:1. Shared solid surface samples met text contrast targets. |
| 17 | Polling lifecycle | PASS | Observed the workspace poll and no API traffic on the homepage and Digital Twin. |
| 18 | Loading, empty and failure feedback | REQUIRES HUMAN REVIEW | Loading and no-record branches were inspected in source. Blocked requests exercised both Monitoring and Sources failure views. A successful all-empty dataset was unavailable. |
| 19 | Homepage and Digital Twin preservation | PASS | Homepage rendered independently. Digital Twin rendered one Canvas. Workspace styles did not mount on either route. |
| 20 | Rendering responsiveness | PASS | Observed real browser navigation timing and responsive layout on hardware acceleration. No frame-rate guarantee was inferred. |

## Lint and unverified functions

Phase 2 recorded one effect-related error in Dashboard and two findings in Sources (effect state update and an impure render initializer). Monitoring had no findings. Scoped Phase 3 ESLint passed. The prior repository-wide findings in unrelated files were outside this cleanup, and the existing Vite large-chunk advisory remains.

The live camera path, device provisioning and selection, creating or removing a source, upload completion against the backend, worker start/stop, engine operations, live inference and physical-device accessibility remain unverified. Existing saved remote preview behaviour was safe to exercise. Browser verification was Chrome desktop with viewport emulation for tablet and mobile. This is limited accessibility testing, with no full conformance claim.

## Preview and next phase

With the documented local backend started and the monitoring engine stopped, run `npm run dev` in `frontend`. Open `/dashboard`, `/monitoring` and `/sources`. Set `VITE_API_BASE_URL` to the local backend origin if it differs from the frontend default. The ordinary and existing release-candidate modes were built locally for regression verification only.

Future work could expose server-provided per-source measurement timestamps and provenance, and provide an approved live-camera verification fixture. These require backend or operational input. After owner approval, the next frontend phase can apply the existing record and severity patterns to Events, Incidents, Anomalies and Audit.

Evidence directory `~/Desktop/crowdvision-ai-verification/frontend-ui-phase3/`  
Verified archive `~/Desktop/crowdvision-ai-frontend-ui-phase3.zip`

## Exact Phase 3 changes

- `src/DashboardRoutes.jsx`
- `src/config/workspaceRoutes.js`
- `src/pages/Dashboard.jsx`
- `src/pages/Monitoring.jsx`
- `src/pages/Sources.jsx`
- `src/utils/operations.js`
- `src/components/camera/CameraHealthGrid.jsx`
- `src/components/charts/LinePanel.jsx`
- `src/components/common/PageHeader.jsx`
- `src/components/notifications/NotificationCenter.jsx`
- `src/components/operations/CameraFrame.jsx`
- `src/components/operations/DetailList.jsx`
- `src/components/operations/OperationDialog.jsx`
- `src/components/operations/RemotePreview.jsx`
- `src/styles/workspace/components.css`
- `src/styles/workspace/operations.css`
- `tests/operations.test.js`
- `docs/frontend-ui-phase3.md`
