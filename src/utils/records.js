export const recordValue = (value) => value === "" || value == null ? "Unavailable" : String(value);

// The service normally emits local wall-clock strings without a timezone.
export function recordTime(value) {
  const text = recordValue(value);
  return text.replace(/^(\d{4}-\d{2}-\d{2})T(?=\d{2}:\d{2})/, "$1 ");
}

export function recordDuration(value) {
  if ((typeof value !== "number" && typeof value !== "string") || String(value).trim() === "") return "Unavailable";
  const seconds = Number(value);
  if (!Number.isFinite(seconds) || seconds < 0) return "Unavailable";
  if (seconds < 60) return `${seconds} s`;
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const remainder = Number((seconds % 60).toPrecision(12));
  return [hours ? `${hours} h` : "", minutes ? `${minutes} min` : "", remainder ? `${remainder} s` : ""].filter(Boolean).join(" ");
}

const tones = {
  density: { high: "warning", critical: "critical", moderate: "info", medium: "info", low: "neutral", normal: "neutral" },
  anomaly: { critical: "critical", high: "warning", medium: "info", normal: "neutral" },
  audit: { critical: "critical", high: "warning", warning: "warning", info: "info", normal: "neutral" },
};

export function recordTone(kind, value) {
  const key = String(value ?? "").trim().toLowerCase();
  return Object.hasOwn(tones[kind] ?? {}, key) ? tones[kind][key] : "neutral";
}

export function filterRecords(rows, { query = "", field, value = "" } = {}, searchFields = []) {
  const term = query.trim().toLowerCase();
  return rows.filter((row) =>
    (!value || String(row[field] ?? "") === value) &&
    (!term || searchFields.some((key) => String(row[key] ?? "").toLowerCase().includes(term))));
}

export function countRecords(rows, field) {
  const counts = new Map();
  for (const row of rows) {
    const label = recordValue(row[field]);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

export function recordFeedback({ loading, failed, loaded, visible, filtered = false, name }) {
  if (failed) return loaded
    ? { tone: "critical", text: `Refresh failed. Showing previously retrieved ${name}.` }
    : { tone: "critical", text: `Unable to load ${name}.` };
  if (loading) return { text: loaded ? `Refreshing ${name}… Previous records remain visible.` : `Loading ${name}…` };
  if (visible === 0) return { text: filtered ? `No ${name} match these filters.` : `No ${name} returned.` };
  return null;
}

// The configuration endpoints emit this sentinel in place of an absent secret.
export function configurationLabel(value, available) {
  if (!available) return "Unavailable";
  const configured = typeof value === "string" && value.trim() && value.trim().toLowerCase() !== "not configured";
  return configured ? "Configured (hidden)" : "Not configured";
}
