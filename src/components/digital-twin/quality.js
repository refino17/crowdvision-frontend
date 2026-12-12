export const PRESETS = {
  low: { dpr: [0.75, 0.75], shadowSize: 0 },
  standard: { dpr: [1, 1], shadowSize: 1024 },
  high: { dpr: [1, 1.5], shadowSize: 2048 },
  ultra: { dpr: [1, 2], shadowSize: 4096 },
};

const levels = Object.keys(PRESETS);

export function nextQuality(level, fps, slowWindows, fastWindows, recovering = false) {
  const index = levels.indexOf(level);
  if (fps < 29 && slowWindows >= 2) return levels[Math.max(0, index - 1)];
  if (fps >= 55 && fastWindows >= (recovering ? 15 : 6)) return levels[Math.min(levels.length - 1, index + 1)];
  return level;
}
