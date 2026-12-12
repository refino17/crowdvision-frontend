const typeMatchers = [
  ["Camera Integrity", /camera[ _]?(?:health|integrity)|tamper/i],
  ["Incident", /incident/i],
  ["Anomaly", /anomaly/i],
];
export const reportTypes = [...typeMatchers.map(([type]) => type), "General"];

export function reportType({ filename = "", type = "" }) {
  const match = (value) => typeMatchers.find(([, pattern]) => pattern.test(value));
  return (match(filename) ?? match(type))?.[0] ?? "General";
}

export function reportMatches(report, type, query) {
  const category = reportType(report);
  if (type !== "All" && category !== type) return false;
  const search = query.trim().toLowerCase();
  return !search || [report.filename, report.created, report.type, category].some((value) => value?.toLowerCase().includes(search));
}

export function parseReport(content) {
  const fields = new Map();
  let current;
  for (const line of content.split(/\r?\n/)) {
    const field = /^([\w][\w /_-]*):\s*(.*)$/.exec(line.trim());
    if (field) {
      current = field[1].toLowerCase();
      fields.set(current, field[2]);
    } else if (current && line.trim()) {
      fields.set(current, [fields.get(current), line.trim()].filter(Boolean).join("\n"));
    }
  }
  return fields;
}
