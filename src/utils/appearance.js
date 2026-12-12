export const appearanceKey = "crowdvision.appearance";
export const appearanceOptions = ["dark", "light", "system"];
export const systemAppearanceQuery = "(prefers-color-scheme: light)";

export function readAppearance(host) {
  try {
    const value = host.localStorage.getItem(appearanceKey);
    return appearanceOptions.includes(value) ? value : "dark";
  } catch {
    return "dark";
  }
}

export function persistAppearance(host, value) {
  if (!appearanceOptions.includes(value)) return false;
  try {
    host.localStorage.setItem(appearanceKey, value);
    return true;
  } catch {
    return false;
  }
}
