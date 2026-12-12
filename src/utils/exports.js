export const exportDatasets = [
  { id: "events", label: "Events", scope: "All rows in the stored event log." },
  { id: "incidents", label: "Incidents", scope: "Stored event rows marked as active incidents at the time they were recorded." },
  { id: "anomalies", label: "Anomalies", scope: "Stored event rows marked as detected anomalies." },
  { id: "summary", label: "Summary", scope: "One row with totals, peaks and averages for the stored event log." },
];

export const exportFormats = [
  { id: "csv", label: "CSV", extension: "csv" },
  { id: "excel", label: "Excel", extension: "xlsx" },
];
