# CrowdVision AI · Final frontend review

## Six phases

| Phase | Completed work |
| --- | --- |
| 1 · Audit | Reviewed all operational routes and identified accessibility, hierarchy, state and responsive issues while establishing the public-route baseline. |
| 2 · Design system | Introduced workspace-scoped tokens and a consistent shell, navigation, status treatment and shared layout primitives. |
| 3 · Operations | Reworked the overview, live monitoring and camera-source configuration around operating state and source availability. |
| 4 · Records | Reworked the event, incident, anomaly and audit workspaces. Added consistent record filters, tables and detail dialogs. |
| 5 · Investigation | Reworked Analytics, Evidence and Reports. Clarified recorded and predicted measurements, preserved media provenance and exposed saved report details. |
| 6 · Utilities and appearance | Reworked Exports and Settings, introduced local dark, light and system preferences, and consolidated the appearance of shared workspace components. |

## Operational routes

| Page | Current UI |
| --- | --- |
| Dashboard | Monitoring state, recent activity, recorded occupancy and density, camera network and service scope. |
| Live Monitoring | Engine and source state, saved image fallback, active source context and monitoring controls. |
| Camera Sources | Source management, source validation, previews and network worker information. |
| Events | Scoped stored records, filter controls, local table scrolling and full record details. |
| Incidents | Current incident state separated from stored history and paged filters. |
| Anomalies | Rule-based scores, original record details and current versus stored status. |
| Analytics | Recorded observations, density breakdowns, forecasts and timestamp or record-order spacing. |
| Evidence | Saved-image gallery, original image inspection and file metadata. |
| Reports | Searchable registry, explicit report preview and saved TXT and PDF links. |
| Exports | Four datasets and CSV or Excel actions with request feedback. |
| Audit | Readable audit history and masked access and delivery configuration. |
| Settings | Local appearance preferences, monitoring commands and performance configuration. |

The interactive homepage remains the ordinary development default. The classic homepage remains available through `/?landing=0`. The independent Digital Twin retains its own rendering, scene materials, controls and styles. Workspace appearance is scoped to the operational shell.

## Existing service capabilities and limitations

The local service supplies monitoring state, source and host details, recorded events, forecasts, alerts, saved evidence, reports and audit metadata. It generates CSV and Excel exports in memory from the event log. The reporting service generates operational reports during monitoring and writes an audit entry for explicit preview. Engine and performance writes have side effects and depend on the configured environment. Frontend masking limits what is presented and has no effect on backend authorization.

Records reflect separate endpoint scopes and can differ in coverage. Historical timestamps may lack an offset. Historical peaks and predictions remain distinct from current monitoring measurements. Export availability depends on the stored dataset at the time of the request. The browser export flow buffers the response and hands it to the browser, whose save and prompt behavior depends on browser preferences. See the Phase 6 report for the verified browser downloads and the exact limits of foreground verification.

## Future backend requirements

- Return stable record and file IDs, explicit measurement availability and timestamp offsets.
- Expose independent date and dataset filters, predictable pagination, and export metadata for larger workloads.
- Provide deployment-configurable static origins and a read-only report preview model where appropriate.
- Document remote infrastructure, source availability and server-side authorization semantics.
- Define a separate authorization and test plan for live monitoring, report generation and operational writes.

These are future requirements. The frontend phases used the existing contracts.

## Project-owner acceptance

The project owner visually and technically approved Phase 6 and accepted all six planned frontend UI/UX phases for the current development scope. The approval covers the Exports and Settings redesigns and the Dark, Light and System appearances.

The accepted frontend includes the interactive homepage as the ordinary default, the classic homepage fallback, the independent Digital Twin, all twelve operational pages, the shared workspace design system, persistent appearance preferences, the 119 passing regression tests and the 36 approved original 3D assets.

The original Phase 6 verification recorded 28 PASS and two REQUIRES HUMAN REVIEW results. The two visual composition checks covered Exports and Settings. Project-owner approval was granted after that run and is recorded here separately.

Acceptance applies to the verified frontend development scope. Production readiness and complete functional validation remain outside that scope. Live camera activation and streaming, successful engine and performance writes, notification delivery, audited report preview and automatic report generation remain unverified. Chrome completed Events CSV and Excel saves in isolated storage. End-to-end browser saves for the other export datasets, report downloads and evidence downloads remain unverified.

The next stage begins after the complete CrowdVision AI product vision, feature requirements and backend architecture are established.

## Remaining verification limits

The historical verification used isolated populated and empty data, emulated viewports and sampled accessibility checks. Physical-device behavior and full accessibility conformance remain unverified. The historical repository-wide frontend lint findings remain in the backup source trees, and the build retains its large-bundle advisory. Legacy styles remain in use where needed. Export responses are buffered in the browser, and cross-origin downloads use a dataset-based filename when the response does not expose the server filename. Endpoint scopes and timestamp availability continue to depend on the existing backend contracts.
