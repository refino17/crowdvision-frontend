# CrowdVision AI monitoring fullscreen refinement

## Reproduction and root cause

The baseline ran in visible Chrome against an isolated instance of the real backend. At a 1366 × 768 fullscreen viewport, Full Screen targeted the HTML document. The modal measured 1317 × 744 and its camera surface measured about 928 × 522. Opening it disconnected the original inline camera surface. Before entry, the stopped engine with no saved file showed a 386-pixel-tall inline placeholder. That condition did not reproduce a literal zero-height collapse.

The baseline presentation explicitly removed the inline frame and created another frame inside a native modal. Dialog padding, the 16:9 frame constraint, the 68dvh height cap and the space reserved for measurements limited footage. Removing the original image also discarded its MJPEG connection. Media was keyed by URL, so changes in the reported API/media state and manual refresh could reconstruct the entire frame. Missing frame metadata produced a placeholder, and an image error removed the image. Background API failure could clear media eligibility even when the last confirmed stream was still delivering frames. The stopped and missing-media cases explain missing footage and media replacement. A literal viewport collapse remains unreproduced.

Phase 3, Phase 6 and the final frontend review established the approved workspace layout and appearance. Inspection covered Monitoring, CameraFrame, OperationDialog, RemotePreview, DashboardRoutes, workspace layout and operational styles. The API contract still uses the existing multipart `/api/video-feed`, static `/live/latest_frame.jpg`, and engine and camera health reads. The backend reads the latest image from disk and can repeat its last frame. Camera/source freshness is assessed separately from frame age.

## Implementation

- The dedicated camera viewer requests native fullscreen and retains its image element and URL through entry and exit. When the API is unavailable or rejects the request, a fixed viewport presentation identifies itself as **Immersive mode (browser window)**.
- Fit defaults to aspect-preserving containment. Fill uses aspect-preserving cover and identifies cropping. Clean View hides the frontend measurements. Annotated View restores available measurements from the original data, with recorded metrics labeled when the source is inactive. Markings embedded in media pixels remain when switching views.
- The overlay exposes source status, Refresh, Fit, Fill, both viewing modes and Exit. It hides after three seconds of inactivity and responds to pointer, touch and keyboard interaction. Focused or hovered controls remain visible, and styling uses the workspace reduced-motion preference. Entry brings focus to the viewer. Exit restores the initiating button when it is still connected.
- Missing, loading and failed media render inside a stable frame. Saved media carries historical provenance, frame age at the last sync, and the existing last-recorded event timestamp. The UI labels a feed stale after a failed sync or when its reported frame age exceeds the backend's 20-second camera freshness window. A failed workspace sync can retain the last confirmed MJPEG connection with stale labeling.
- The existing workspace owns polling. Fullscreen events only affect presentation and focus. An explicit Refresh keeps the existing behavior of syncing workspace data and retrying the image. The approved normal monitoring panels and appearance wiring remain available.

## Foreground verification

Visible Chrome used hardware-accelerated ANGLE on Intel HD Graphics 620. The single-browser guard enforced a 1,600 MiB available RAM minimum and a 5% 10-second full memory PSI threshold. The guard recorded 2,923 MiB minimum available RAM and 2.53% peak 10-second full memory PSI. The verification used the real backend from an isolated temporary working directory with the engine stopped. The fixture updated JPEG files in that directory and the actual backend served them through MJPEG. Browser interception supplied simulated running/source status for playback tests and blocked non-GET API requests. The fixture supplied no monitoring measurements. No camera, inference engine, operational storage writes or external notification requests were exercised.

The corrected browser suite ran from the built local-backend preview. GNOME reported the physical 1366 × 768 display mode. The final fullscreen DOM viewer, viewport and OS window each measured 1366 × 768 with the window at the screen origin. XWayland exposed a 1360 × 768 value through `screen.width` and `screen.height`. GNOME denied whole-compositor screenshot access. The evidence includes an independent OS-level capture of the real fullscreen Chrome window, along with browser captures. Fixture and empty-storage captures contain no operational imagery or source identifiers.

| # | Acceptance check | Result | Evidence |
| --- | --- | --- | --- |
| 1 | True browser fullscreen | PASS | The Fullscreen API selected the dedicated camera viewer. |
| 2 | Fullscreen dimensions | PASS | Viewer, viewport and OS window matched the 1366 × 768 physical display mode. |
| 3 | Sidebar and topbar hidden | PASS | Both computed as hidden. OS window capture showed no workspace chrome. |
| 4 | Maximum camera viewing area | PASS | The image box measured 1366 × 768. Fit used the largest uncropped size. |
| 5 | Landscape aspect ratio | PASS | 960 × 540 fixture, with approximately 1365 × 768 content in Fit. |
| 6 | Portrait aspect ratio | PASS | 540 × 960 fixture, with 432 × 768 content in Fit. |
| 7 | Fit and Fill | PASS | Landscape, portrait and 640 × 640 square measured with containment and cover. Captures show frame edges and cropping. |
| 8 | Clean and annotated mode preservation | PASS | Mode selection persisted on re-entry and preserved media identity. Actual inference annotations were outside this run. |
| 9 | Controls and inactivity | PASS | Timed hide, pointer reveal and keyboard focus retention were observed. Touch behavior is wired and awaits physical touchscreen review. |
| 10 | Escape and explicit exit | PASS | Escape, explicit exit, browser fullscreen exit event and route removal were exercised. Rejected fullscreen used the labeled fallback and exited on Escape. |
| 11 | Focus restoration | PASS | The initiating Clean View or Full Screen button regained focus. |
| 12 | Ten fullscreen cycles | PASS | All ten succeeded with the same image node. |
| 13 | Active media continuity | PASS | The fixture changed visible pixels over the actual MJPEG endpoint while the fullscreen viewer retained the original image node. Actual live inference remains unverified. |
| 14 | Stopped monitoring and saved media | PASS | Stopped historical frame and missing-file placeholder were exercised with isolated storage. |
| 15 | Missing media and request failure | PASS | Missing file and blocked image request retained the same frame container. Failed health sync kept the active stream and displayed stale provenance. |
| 16 | Request and polling lifecycle | PASS | Ten cycles emitted zero requests. A 31.8-second fullscreen sample showed health reads 15 seconds apart and zero replacement media requests. Recorded API traffic was GET-only. |
| 17 | Dark and Light appearance | PASS | Both normal and native fullscreen views were captured. |
| 18 | Responsive normal monitoring | PASS | Emulated 390px Dark and Light layouts kept a 191px-high camera surface without document overflow. |
| 19 | Twelve operational routes | PASS | All routes mounted and rendered their expected page headings against the local built preview. |
| 20 | Homepage and Digital Twin | PASS | Interactive and classic homepages rendered outside the workspace. The independent Digital Twin rendered one canvas. |

## Regressions and advisories

- All 122 Node tests passed, including the existing 119 and three media-state regressions. Command used `node --test --test-isolation=none tests/*.test.js` from the frontend directory.
- Frontend source ESLint passed. Repository-wide lint reported the existing 14 errors and four warnings in the backup source trees.
- Ordinary, release-candidate and local-backend preview builds passed. Each retained the existing Vite advisory for minified chunks larger than 500 kB. Building into temporary directories also raised Vite's out-of-project output advisory.
- All 36 approved original 3D asset hashes matched the source and each build.
- This is Chrome desktop verification with emulated narrow layouts. Browser behavior on physical touch devices, screen readers and other browser engines requires human review. Actual live inference requires an authorized isolated engine run.

## Exact files modified

- `frontend/src/pages/Monitoring.jsx`
- `frontend/src/components/operations/MonitoringViewer.jsx`
- `frontend/src/components/operations/CameraFrame.jsx`
- `frontend/src/styles/workspace/operations.css`
- `frontend/src/utils/operations.js`
- `frontend/tests/operations.test.js`
- `frontend/docs/monitoring-fullscreen-refinement.md`

## Evidence

Evidence directory `~/Desktop/crowdvision-ai-verification/monitoring-fullscreen/`

Archive `~/Desktop/crowdvision-ai-monitoring-fullscreen.zip`

## Project-owner acceptance

The project owner visually and technically approved the Live Monitoring fullscreen refinement for the current frontend development scope. All twenty foreground acceptance checks are accepted within the verification boundaries documented above. The original verification results stand as recorded.

The accepted frontend includes the approved design, interactive homepage, independent Digital Twin, 122 passing regression tests and all 36 approved original 3D assets.

Actual live inference and physical touchscreen behavior remain unverified. The originally reported zero-height collapse was not reproduced. Annotations embedded in backend-generated media remain visible in both viewing modes because they are part of the source image. The existing unrelated lint findings and build advisories remain as documented above.
