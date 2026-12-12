# CrowdVision AI · Phase 4 Operational Records and Incident Intelligence

## Design decisions

The four routes use the approved workspace shell and give records visual priority. Compact headings, scoped counts and labeled filters communicate what each page is showing. Tables use the established dark surfaces, sticky headers, numeric alignment and local scrolling. The recorded timestamp opens a detail dialog without adding a column or moving the record list.

## Changes by route

- **Events.** The original eleven columns remain and the newest 50 records from the service response are available in the explorer. Search covers the loaded timestamps, source IDs, anomaly types, density and recorded alert text. Density filtering is local and the matching count is shown beside the loaded scope. Refresh still uses the existing workspace request. Missing values are presented as unavailable.
- **Incidents.** The current assessment, all-stored record totals and current filtered page have separate labels. Existing server-side density and source filters and 20-record pages are retained. The detail dialog includes the reported zone, duration, recommendation, recorded alert and other available measurements. No incident-to-evidence field was returned by the existing contract, so there is no inferred attachment or new investigation action.
- **Anomalies.** The rule score, reported severity, source, zone and automated recommendation are shown as separate fields. A meter distribution groups the latest returned records by the exact reported type. Counts reflect the loaded set. Stored totals and the current assessment are separate. The 0–100 score comes from rule-based thresholds and bounded calculations. It is unrelated to probability or detection confidence.
- **Audit.** The log appears before configuration, retains all seven columns and keeps the server category and outcome filters. The summary counts describe the returned filtered response, with its 250-row limit. Access and delivery configuration show status and masked availability for keys, tokens and chat identifiers. Existing test-alert functionality remains available where configured. Frontend masking controls presentation and provides no backend access control.

## Shared components and contracts

RecordTable composes the existing TablePanel, TableScroll, Feedback, DetailList and OperationDialog. It sets column scope and opens one native modal with a direct return focus target. The original time string remains available there. TableScroll now makes vertical as well as horizontal overflow keyboard accessible. Workspace record CSS owns spacing and responsive table and toolbar behavior. The old Events checkpoint table block and Audit-specific stylesheet import are retired. The existing stylesheet file remains in source.

Separate severity maps retain reported density, anomaly severity and Audit severity rather than assigning them a common meaning. Unknown labels are shown with neutral styling. Audit outcome text remains separate from severity, which is displayed in the details. Standard record time strings are displayed as emitted. The backend provides wall-clock text without a stated timezone in these responses. Explicit offsets, where supplied, are preserved. Duration formatting preserves seconds while grouping longer intervals into hours and minutes. Phase 3 Monitoring now reuses that formatting for frame age at last sync.

Incident and Audit reads abort on unmount and when superseded. Previously retrieved rows remain visible during refresh and failure, with a scope notice if results belong to earlier filters. Workspace, incident and Audit endpoint contracts are unchanged. The existing workspace interval remains 15 seconds and Audit remains 20 seconds. Event filtering and anomaly distributions issue no additional requests. The original Phase 3 compositions and independent public routes remain in place.

## Verification

Guarded visible Chrome used ANGLE on the Intel HD Graphics 620. All twelve routes mounted against the actual local backend. Populated captures used a private copy of the stored records. Empty verification started with a separate, empty data directory. Nine direct API checks returned HTTP 200 with zero entries or counts. The empty browser run separately confirmed six empty HTTP 200 bodies and visible no-records feedback across the four target routes. Neither runtime used fabricated records. The previously outstanding Phase 3 empty-data scenario was exercised on Dashboard, Monitoring and Sources. Physical live-camera workflows remain unverified.

The populated browser driver reported exit 0 and wrote complete evidence. Its outer chained wrapper later exited 143 before starting the empty stage. Final layout and separate empty runs completed independently. The initial browser wait timed out while an existing user Chrome session remained open. The approved process and memory guards were preserved. Across the populated, final-layout and empty stages, minimum available RAM was 3,684 MiB and peak 10-second full memory PSI was 0.00%. Browser logs recorded zero uncaught page exceptions and zero API mutation requests.

The final layout was measured at 1920 × 1080, 1366 × 768, 1280 × 720, 820 × 1180, 390 × 844 and 844 × 390 CSS pixels. All 24 document and body widths matched the available client width. Tablet and mobile were viewport emulation. Median heading observation was 448 ms and workspace sync observation 964 ms across the target samples on the local backend. Observation polls were 100 ms. Solid surface contrast ranged from 6.12:1 to 17.16:1 across sampled headings, controls, labels and semantic text. Escape restored focus to the opening row. Reduced-motion emulation was used and the record layouts add no continuous animation.

All 108 Node tests passed, including the 102 existing tests and six regressions. Scoped ESLint passed, resolving the two pre-existing errors and one warning in Audit and Incidents. Ordinary, release-candidate and local-backend preview builds passed. All 36 original asset hashes matched the source and each final build.

| # | Check | Result | Evidence |
| --- | --- | --- | --- |
| 1 | Events visual hierarchy | REQUIRES HUMAN REVIEW | See the desktop and responsive comparisons. |
| 2 | All eleven Events columns | PASS | The rendered table and record dialog each expose eleven fields. |
| 3 | Event filtering and loaded scope | PASS | The local query produced a no-match state, then clearing it restored rows. The visible scope identifies the newest 50 records. |
| 4 | Event detail inspection | PASS | The recorded timestamp opens and closes its eleven-field detail dialog. |
| 5 | Incidents visual composition | REQUIRES HUMAN REVIEW | Context, filters and records are shown in the comparative captures. |
| 6 | Incident record accuracy | PASS | Displayed source, people, density, zone and recommendations matched the service response for the first server page. |
| 7 | Incident detail inspection | PASS | The dialog opened an existing record with duration, reported recommendation and context. |
| 8 | Current and historical incident distinction | PASS | The stopped engine showed current assessment unavailable. Recorded history remained accessible. |
| 9 | Anomalies visual composition | REQUIRES HUMAN REVIEW | Recorded scores and the type distribution are shown in the comparative captures. |
| 10 | Anomaly score and severity accuracy | PASS | Every displayed score matched the actual API as an index. Severity uses the separate reported field. |
| 11 | Anomaly distribution and scope | PASS | Displayed bucket counts add up to the loaded records. |
| 12 | Audit visual composition | REQUIRES HUMAN REVIEW | The log and configuration sections are shown in the comparative captures. |
| 13 | Audit filters and refresh | PASS | Engine category and Stopped outcome reached the backend. Refresh issued a new audit read. |
| 14 | Sensitive configuration masking | PASS | Configuration fields rendered only status or masked availability. Audit evidence further redacts actors, sources and details. |
| 15 | Shared record component consistency | PASS | The four routes share table, feedback, local scrolling and detail behavior. |
| 16 | Timestamp and duration presentation | PASS | Record times retain reported offsets where present, and incident durations are readable with original seconds available in details. |
| 17 | Successful empty-data scenario | PASS | The private runtime returned successful empty responses and all four record routes rendered no-records feedback. Phase 3 routes also rendered in this runtime. |
| 18 | Loading and request failure feedback | PASS | Browser throttling exercised initial and background loading. Blocked requests exercised unavailable and retained-data failure states. |
| 19 | Keyboard navigation and focus restoration | PASS | Native modal entry, Escape return focus, visible outline and local horizontal keyboard scrolling were verified. |
| 20 | Responsive layouts and local scrolling | PASS | All 24 final measurements fit their client widths. On narrow displays, table columns remain reachable through local scrolling. |
| 21 | Actual rendered contrast | PASS | Sampled solid surface text pairs met at least 4.5:1. |
| 22 | Polling lifecycle | PASS | A workspace interval issued 21 requests, and the Audit interval issued 1 log request during a 20.5-second observation. Public routes issued no API requests. |
| 23 | Preservation of Phase 3 and public routes | PASS | Dashboard, Monitoring and Sources mounted. Homepage and independent Digital Twin rendered without the workspace CSS boundary. |
| 24 | Rendering responsiveness | PASS | Observed on guarded hardware-accelerated Chrome. Local navigation timings are recorded without a throughput claim. |

## Limitations and next phase

The monitored engine stayed stopped and the verification harness issued no state-changing requests. Physical-camera operation, live inference, Telegram delivery, change operations, active incident transitions and physical-device accessibility are unverified. The browser observations are limited accessibility checks. Repository-wide lint findings from unrelated pages and the existing build size advisory remain.

Potential backend work includes immutable record identifiers, explicit timestamp offsets, related evidence links and authorized acknowledgement, assignment or resolution. Phase 4 adds none of these operations. After visual approval, the next frontend phase can apply the investigation patterns to Analytics, Evidence, Reports and Exports.

Run the documented local backend with the camera engine stopped. Run `npm run dev` in `frontend` and visit `/events`, `/incidents`, `/anomalies` or `/audit`. Set `VITE_API_BASE_URL` to the local backend origin if it differs from the application default.

Evidence directory `~/Desktop/crowdvision-ai-verification/frontend-ui-phase4/`  
Verified ZIP `~/Desktop/crowdvision-ai-frontend-ui-phase4.zip`

## Exact Phase 4 files

- `src/pages/Events.jsx`
- `src/pages/Incidents.jsx`
- `src/pages/Anomalies.jsx`
- `src/pages/Audit.jsx`
- `src/pages/Monitoring.jsx`
- `src/components/operations/RecordSeverity.jsx`
- `src/components/operations/RecordTable.jsx`
- `src/components/tables/TablePanel.jsx`
- `src/components/tables/TableScroll.jsx`
- `src/styles/workspace/checkpoints.css`
- `src/styles/workspace/records.css`
- `src/utils/records.js`
- `src/utils/useRecordRequest.js`
- `tests/records.test.js`
- `docs/frontend-ui-phase4.md`
