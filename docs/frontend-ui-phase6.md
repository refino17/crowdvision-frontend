# CrowdVision AI · Phase 6 Utilities, Appearance and Final Polish

## Exports

The dataset list exposes Events, Incidents, Anomalies and Summary in CSV and Excel. Events use the stored log, Incidents and Anomalies use the respective event flags, and Summary derives one aggregate row. Each request uses the existing GET URL and full applicable stored range. The UI describes the scope and reports preparation, empty results and request failures. The service generates attachments in memory without an audit write. The browser receives the generated response and handles the save. The frontend uses the server filename when the response exposes it to JavaScript and uses a dataset-based filename when the header is unavailable cross-origin.

## Settings

Appearance applies locally as soon as the operator chooses an option. Monitoring commands retain their existing POST endpoints. Performance exposes the saved, recommended and resolved modes and the existing host fields. The selected mode remains a draft until Apply mode runs. Discard change restores the saved mode. The UI distinguishes pending requests, failed operations and confirmed API responses. Engine actions require a known engine state, and failed HTTP responses preserve the last confirmed state. No new settings or secret values were added. The existing Audit configuration masking remains a frontend presentation control.

## Workspace appearance and consistency

The shell reads and validates the local preference during its initial render. Dark is the default. System follows the browser media query. The shell listens for device changes and exposes the effective palette to Settings. Local storage failures keep the active choice usable for the current workspace session. The theme uses paired color tokens for canvas, panels, text, controls, borders, selection, semantic states, charts, media frames, scrollbars, focus and overlays. CSS resolves those tokens inside the existing workspace boundary. Public pages and the Digital Twin keep their existing rendering paths. The workspace and its request effects retain identity on appearance changes.

Utility layouts reuse the shared heading, panel, button, status, feedback and detail primitives. Source IDs are shortened in record tables and remain available in the record dialog. Analytics now offers record-order spacing alongside reported time. The view preserves original timestamps and observations in either mode, and the record-order axis represents sample order. Approved gallery and registry scrolling patterns remain available.

## Foreground verification

Visible Chrome used ANGLE on Intel HD Graphics 620. The guarded run measured 3,485 MiB minimum available RAM and 0.00% peak 10-second full memory PSI. It recorded 0 uncaught application exceptions and 1 browser-driver interception errors. The matrix measured 1920 × 1080, 1366 × 768, 1280 × 720, 820 × 1180, 390 × 844 and 844 × 390. Foreground contrast sampled 298 pairs from 5.56:1 to 17.16:1, with 0 samples below 4.5:1. Chrome used viewport emulation and reduced-motion mode.

All 119 Node tests passed, including the 115 existing tests and four Phase 6 regressions. Frontend source ESLint passed. Repository-wide frontend ESLint reported 14 errors and four warnings in the two pre-existing backup source trees. Ordinary, release-candidate and isolated local-backend preview builds passed. The 36 approved original assets matched their source and build hashes.

| # | Check | Result | Evidence |
| --- | --- | --- | --- |
| 1 | Exports composition | REQUIRES HUMAN REVIEW | Desktop and mobile comparisons show the four dataset rows and labeled format actions. |
| 2 | Export options and scope | PASS | The eight API responses matched the four supported datasets and two supported formats. Scope labels distinguish the filtered subsets. |
| 3 | Export controls | PASS | Completion and an intercepted network failure presented distinct feedback. The empty workspace disables export actions. |
| 4 | Export action preservation | PASS | All eight GET responses contained CSV or XLSX data. Chrome completed both Events downloads. The CSV contained 1,014 data rows and the Excel file was a valid workbook archive. Browser saves for the other datasets were outside this run. |
| 5 | Settings composition | REQUIRES HUMAN REVIEW | Desktop and mobile comparisons show appearance, monitoring and performance sections. |
| 6 | Configuration fields | PASS | Engine status, process and source information, five performance options, and host capacity fields were available from the existing endpoints. |
| 7 | Settings validation and feedback | PASS | Draft selection and discard were exercised. The intercepted save displayed a failure without a confirmed change. |
| 8 | Sensitive configuration masking | PASS | Audit displays key, bot token and chat identifier availability. Screenshot redaction covers audit identifiers and private media. |
| 9 | Dark appearance consistency | PASS | All twelve dark routes rendered with the expected canvas and shared controls. The dark contact sheet records their appearance. |
| 10 | Light appearance consistency | PASS | All twelve light routes rendered with the expected canvas and shared controls. The light contact sheet records their appearance. |
| 11 | Appearance selector accessibility | PASS | Arrow navigation selected Light in the labeled radio group. The effective appearance was announced in the status text. |
| 12 | Dark default | PASS | A fresh profile with the device emulated as light opened in Dark. |
| 13 | Preference persistence | PASS | Light remained selected after a reload and further route navigation. |
| 14 | System resolution | PASS | System resolved to both device appearances using the browser media query. |
| 15 | Live system changes | PASS | Changing device appearance while an evidence dialog was open kept the selected file and the same dialog. |
| 16 | Workspace instance preservation | PASS | Appearance selection kept the same workspace and settings DOM. The isolated switch issued zero requests. |
| 17 | Chart readability | PASS | Both palettes displayed chart ticks, legends and a keyboard tooltip. Record-order spacing was exercised. |
| 18 | Status and severity contrast | PASS | Sampled foreground and background pairs were measured from rendered styles. Status labels carry meaning in text. |
| 19 | Form and dialog contrast | PASS | Measurement includes labeled radio choices, forms and record dialog text and controls. |
| 20 | Keyboard and focus return | PASS | Keyboard navigation, visible focus, dialog close focus, Escape and focus restoration were exercised. |
| 21 | Responsive matrix | PASS | 144 combinations measured with 0 document overflow observations. The six viewport sizes were emulated in Chrome. |
| 22 | Local table scrolling | PASS | The mobile Events table remained focusable and scrolled horizontally with the keyboard in both appearances. |
| 23 | Populated data | PASS | The isolated service returned 1,014 stored events, 98 evidence files and 266 reports. |
| 24 | Successful empty data | PASS | Successful empty responses were exercised on Analytics, Evidence, Reports and Exports. |
| 25 | Loading and failure feedback | PASS | Delayed Analytics data and blocked Analytics, export and performance requests exercised feedback. |
| 26 | Polling and request lifecycle | PASS | Appearance added zero immediate requests. The existing interval issued 21 requests within 16.5 seconds. Public routes issued zero operational API requests. |
| 27 | Operational routes | PASS | All twelve operational routes mounted in both appearances. |
| 28 | Interactive and classic homepages | PASS | The default homepage and the explicit classic fallback rendered outside the workspace boundary. |
| 29 | Independent Digital Twin | PASS | The independent route rendered its canvas outside the workspace theme boundary. |
| 30 | Rendering responsiveness | PASS | Median heading time was 522 ms and the sampled appearance switch completed in 52 ms, including browser observation overhead. |

## Limits and technical debt

The verification runtime used a private copy of the Phase 5 populated records and a separate empty directory. Chrome request interception blocked engine and settings mutations, live feed requests and audited report preview calls to the actual endpoint. Physical camera activation, operational writes, audit-producing report preview and automatic report generation remain unverified. The production frontend retains those existing actions. Browser-side masking in screenshots preserves private imagery and identifiers. Sampled accessibility results cover tested elements and interactions.

The existing legacy styles remain imported where they serve other routes. The large bundle advisory remains. Export preparation currently buffers the response in the browser, so unusually large files may need a server-side export capability in a future phase. System mode follows the device preference while the workspace is open.

## Local preview

From `frontend`, run `npm run dev` with the local backend available. Set `VITE_API_BASE_URL` if the backend uses a different origin. Open `/exports` or `/settings`. The ordinary homepage is `/`, the classic fallback is `/?landing=0`, and the independent viewer is `/digital-twin`.

## Project-owner acceptance

The project owner visually and technically approved Phase 6 and accepted all six planned frontend UI/UX phases for the current development scope. The approval covers the Exports and Settings redesigns and the Dark, Light and System appearances.

The accepted frontend includes the interactive homepage as the ordinary default, the classic homepage fallback, the independent Digital Twin, all twelve operational pages, the shared workspace design system, persistent appearance preferences, the 119 passing regression tests and the 36 approved original 3D assets.

The original Phase 6 verification recorded 28 PASS and two REQUIRES HUMAN REVIEW results. The two visual composition checks covered Exports and Settings. Project-owner approval was granted after that run and is recorded here separately.

Acceptance applies to the verified frontend development scope. Production readiness and complete functional validation remain outside that scope. Live camera activation and streaming, successful engine and performance writes, notification delivery, audited report preview and automatic report generation remain unverified. Chrome completed Events CSV and Excel saves in isolated storage. End-to-end browser saves for the other export datasets, report downloads and evidence downloads remain unverified.

The next stage begins after the complete CrowdVision AI product vision, feature requirements and backend architecture are established.
