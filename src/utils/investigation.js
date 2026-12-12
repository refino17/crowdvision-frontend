const numberFormat = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });
const timestampPattern = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2}(?:\.\d+)?)(Z|[+-]\d{2}:?\d{2})?$/;

export function measurement(value) {
  return (typeof value === "number" || (typeof value === "string" && value.trim())) && Number.isFinite(Number(value))
    ? Number(value) : null;
}

export function formatMeasurement(value, suffix = "") {
  const number = measurement(value);
  return number === null ? "Unavailable" : numberFormat.format(number) + suffix;
}

export function chartTimeline(records, order = false) {
  const parsed = records.map(({ timestamp }) => {
    const match = timestampPattern.exec(timestamp);
    return match ? { offset: Boolean(match[3]), time: Date.parse(`${match[1]}T${match[2]}${match[3] || "Z"}`) } : null;
  });
  const timed = !order && parsed.length > 0 && parsed.every((point) => point && Number.isFinite(point.time) && point.offset === parsed[0]?.offset);
  const mode = timed ? (parsed[0].offset ? "absolute" : "wall-clock") : "order";
  const rows = records.map((record, index) => ({ ...record, chartPosition: timed ? parsed[index].time : index + 1 }));
  if (timed) rows.sort((a, b) => a.chartPosition - b.chartPosition);
  return { rows, mode };
}

export function densityBreakdown(rows) {
  const counts = new Map();
  for (const row of rows) {
    const label = typeof row.density_level === "string" && row.density_level.trim() ? row.density_level : "Unavailable";
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

export function evidenceKey({ directory, filename, url }) {
  return JSON.stringify([directory ?? "", filename || url || ""]);
}

export function moveEvidence(items, selected, direction) {
  const index = items.findIndex((item) => evidenceKey(item) === evidenceKey(selected));
  if (items.length < 2) return selected;
  if (index < 0) return direction > 0 ? items[0] : items.at(-1);
  return items[(index + direction + items.length) % items.length];
}

export function hasInvestigationData({ dataStatus, lastUpdated }) {
  return dataStatus === "ready" || Boolean(lastUpdated);
}
