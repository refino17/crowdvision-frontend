# CrowdVision AI · Phase 5 Investigation and Intelligence

## Design and existing workflows

### Analytics

The workspace leads with the recorded people chart and a paired density breakdown. A compact summary shows means, the High or Critical density share, and historical peaks. Separate panels cover tracked occupancy, the recorded running occupancy peak, rule-based anomaly scores, and saved forecasts. A chart window control slices the loaded response by record count. The legend counts measured values per series, the chart footer shows the reported range, and an expandable table exposes each plotted value. Points remain individual observations across both long gaps and consecutive records.

### Evidence

The gallery shows up to 80 saved snapshots in the service’s order. The displayed category comes from the filename convention. The storage directory identifies file provenance. The reported timestamp is file modification time. The source contract supplies neither a capture timestamp nor a camera ID. Native lazy loading defers offscreen thumbnails. Each frame distinguishes loading, missing URL, failed request, and loaded media.

The native dialog identifies the selected file by storage directory and filename. Arrow keys and the previous and next buttons navigate the displayed gallery in its existing order. A record that leaves the gallery during a refresh can remain inspectable as a saved selection. The full image is contained within the media frame. Image state is scoped to the file and URL. The dialog opens on Close, supports Escape, and restores focus to the opening tile while that tile remains mounted. The original-image download link is retained.

### Reports

A searchable, filterable registry sits beside a document preview on desktop and above it on narrow displays. The registry keeps the response order and shows up to 250 matching files. The loaded total and matching count remain visible. Selection sets the preview and TXT/PDF link scope. The system already generates reports during monitoring. The available frontend controls configure the registry view.

The newest returned file is initially selected. Preview now requires an explicit action because the existing endpoint logs access. The preview request is scoped to the selected file and cancels on a selection change or unmount. Busy, empty, and failed previews have distinct messages. The document shows existing findings, reported severity, the recorded recommendation, and original text. Missing fields are labeled unavailable. Report and evidence file timestamps are presented as returned.

## Analytical contracts

| Data | Scope and interpretation |
| --- | --- |
| Event summary and intelligence | Stored CSV rows across recorded sources. Means are the backend averages of recorded detections, tracked occupancy, and zone counts. Alert rate is the share of rows labeled High or Critical density. Historical people peak is the maximum recorded people count. Historical occupancy peak is the maximum reported running occupancy peak. |
| Chart window | The chart-data endpoint returns up to the last 50 stored rows. The local control limits it to the last 20 or 10 entries. Per-series sample counts exclude missing and non-numeric values. The figures describe saved observations. |
| Density | The default breakdown groups all stored rows as returned by the alert-distribution endpoint. A reduced chart window groups only its chart records by reported density label. |
| Occupancy and anomaly score | Occupancy counts tracked IDs without a capacity percentage denominator. Anomaly score is a rule-based 0–100 index. Reports retain the percent sign when the original saved text uses one. |
| Prediction | The predictor adds six times mean growth across up to 20 history updates, rounds and clamps to zero. Six refers to updates, and the implementation provides no fixed elapsed-time horizon. Forecasts appear as hollow points at their logged timestamp. The latest observed and predicted values refer to the last saved row. The risk trend is a threshold-based occupancy growth label. |
| Timestamps | Explicit offsets remain in reported values and tooltips. Comparable offset timestamps use an elapsed-time axis labeled in UTC. Comparable timezone-free strings use the spacing of their reported times without local timezone conversion. Mixed or unsupported forms use record order. |
| Missing values | Missing, blank and non-numeric fields render as unavailable. A numerical zero remains visible. The backend can fill missing CSV cells with zero before returning them. The frontend cannot recover the distinction from that response. |

## Shared components and CSS

The three pages use the workspace heading, action, status, metric, feedback, detail list, chart frame, local table scroll, and native dialog primitives. The workspace investigation stylesheet owns the route layouts, series, gallery, and document styles. The old Evidence and Reports stylesheet imports were retired from their route owners. The workspace polling interval remains 15 seconds. An in-flight guard coalesces refresh calls, and the last successful dataset stays visible during refresh or a later failure. Preview cancellation uses a per-request abort signal. The gallery adds no polling or dependencies.

## Verification

Visible Chrome reported ANGLE on Intel HD Graphics 620. The final run completed with zero uncaught browser exceptions, 3,130 MiB minimum available RAM and 0.59% peak 10-second full memory PSI. Viewports were emulated at 1920 × 1080, 1366 × 768, 1280 × 720, 820 × 1180, 390 × 844 and 844 × 390. The browser measured all three pages at each size. Navigation reached a heading in a median of 529 ms and successful sync in 1058 ms. The browser observed these events using 100 ms polling. Reduced motion was emulated and the charts have animation disabled.

All 115 Node tests passed, including the 108 baseline tests and seven Phase 5 regressions. Scoped and frontend source ESLint passed. The baseline had one hook dependency warning in Evidence and one synchronous effect-state error in Reports. Both were resolved. Ordinary, release-candidate and local backend preview builds passed with the existing large-chunk advisory. The 36 approved asset hashes matched source and build outputs.

The Phase 4 comparison labels now identify the Phase 3 baseline and Phase 4 redesign. Only comparison captions and their checksum entries were updated in the Phase 4 evidence and ZIP.

| # | Check | Result | Evidence |
| --- | --- | --- | --- |
| 1 | Analytics visual composition | REQUIRES HUMAN REVIEW | Desktop and responsive comparisons show the lead trend and paired density breakdown. |
| 2 | Analytical metric accuracy | PASS | Four metrics matched the API exactly. Historical peaks were 11 people and 10 tracked IDs. |
| 3 | Chart hierarchy and readability | PASS | The lead chart showed separate observations, time ticks, a range, a keyboard tooltip and a focusable data table. |
| 4 | Dataset scope and sample counts | PASS | The service returned 1,014 stored rows in the summary, 100 event rows, and 50 chart records. |
| 5 | Observed and predicted values | PASS | The latest saved observation and forecast matched the returned values. Filled observations remain visible through hollow forecast markers. |
| 6 | Analytical controls | PASS | Changing the loaded sample window updated the chart and disclosure. Refresh retained the prior result while loading. |
| 7 | Distribution accuracy | PASS | The four stored density buckets and all four buckets in the selected 10-record window matched their sources. |
| 8 | Evidence visual composition | REQUIRES HUMAN REVIEW | The desktop and responsive screenshots show the gallery with private imagery masked. |
| 9 | Evidence record and metadata accuracy | PASS | The displayed filename, directory and timestamp matched the first returned file. Six detail fields were visible. |
| 10 | Evidence image inspection | PASS | The original image loaded in the contained frame and its download link remained available. |
| 11 | Evidence keyboard behaviour | PASS | The close button received initial focus. ArrowRight moved to the following file, Escape dismissed the dialog, and focus returned to the opener. |
| 12 | Media loading and failure feedback | PASS | A real image loaded. Controlled media blocking and URL omission exercised the error and missing-URL branches. |
| 13 | Evidence selection and refresh | PASS | The selected filename remained in place across a 21-request workspace poll. |
| 14 | Reports visual composition | REQUIRES HUMAN REVIEW | The comparisons show the registry, filters, detail sections, and original report text. |
| 15 | Report configuration controls | PASS | The labeled type and search controls updated the registry. The no-match state and Clear filters were exercised. |
| 16 | Report preview accuracy | PASS | Original preview text matched the saved TXT response byte for byte. Browser interception supplied the read-only response. |
| 17 | Existing report actions | PASS | TXT and PDF links resolved on the isolated static service with HTTP 200 and the expected content types. Audited preview and browser file save completion were deferred. |
| 18 | Successful empty data | PASS | The empty backend returned zero records and all three routes showed their empty views. |
| 19 | Loading and request failure feedback | PASS | Delayed and blocked requests exercised initial loading, background refresh, retained results, fresh-load failure, and failed report preview. |
| 20 | Responsive layouts | PASS | All 18 measurements fit the available document width. The evidence dialog fit mobile and landscape with local scrolling as needed. |
| 21 | Actual rendered contrast | PASS | Computed text and background pairs measured 6.12:1 to 17.16:1. The samples include chart ticks and registry filenames. |
| 22 | Polling and request lifecycle | PASS | The 15-second poll refreshed the workspace. Browser logs recorded zero public-route API requests, audited preview requests to the backend, and mutation methods. |
| 23 | Prior phases, homepage and Digital Twin | PASS | All twelve operational routes mounted. The homepage and Digital Twin rendered outside the workspace boundary. |
| 24 | Rendering responsiveness | PASS | Chart window response took 102 ms and image inspection loaded in 288 ms on the guarded machine. |

## Scope awaiting approval

Physical live-camera and inference paths, audited preview on the actual endpoint, automatic generation, and browser file save completion remain unverified. The preview used exact bytes from the isolated static TXT endpoint via browser interception. The successful populated and empty data came from unmodified backend code. Media and request failures used controlled browser interception. Screenshots mask private images and sensitive identifiers in the browser. Frontend masking provides no backend authorization. Accessibility results describe the tested interactions and sampled color combinations.

Future backend work could expose immutable IDs, timezone-aware capture and generation timestamps, explicit missing measurements, separately scoped analytics queries, a read-only preview option, and configurable static asset origins. Phase 6 can apply the approved workspace system to Exports and Settings, with verification matched to each action’s side effects.

For local preview, use the documented Uvicorn procedure with the engine stopped, then run `npm run dev` from `frontend` and open `/analytics`, `/evidence`, and `/reports`. Set `VITE_API_BASE_URL` before starting Vite when the API uses a different origin. Build checks used `npm run build`, `VITE_API_BASE_URL="" npm run build -- --mode release-candidate`, and an ordinary build with the isolated API origin. The capture harness redirected the backend’s fixed local static URLs to the isolated service.

Evidence directory `~/Desktop/crowdvision-ai-verification/frontend-ui-phase5/`  
Evidence archive `~/Desktop/crowdvision-ai-frontend-ui-phase5.zip`

## Exact frontend files

- `src/DashboardRoutes.jsx`
- `src/components/charts/ChartFrame.jsx`
- `src/components/investigation/InvestigationStatus.jsx`
- `src/components/investigation/ObservationChart.jsx`
- `src/pages/Analytics.jsx`
- `src/pages/Evidence.jsx`
- `src/pages/Reports.jsx`
- `src/styles/workspace/investigation.css`
- `src/utils/investigation.js`
- `src/utils/reportPreview.js`
- `tests/investigation.test.js`
- `docs/frontend-ui-phase5.md`
