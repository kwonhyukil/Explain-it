export type TextScale = "normal" | "large";

const STORAGE_KEY = "explain-it-text-scale";

export function readTextScale(): TextScale {
  try {
    return localStorage.getItem(STORAGE_KEY) === "large" ? "large" : "normal";
  } catch {
    return "normal";
  }
}

export function applyTextScale(scale: TextScale): void {
  if (typeof document !== "undefined") {
    document.documentElement.dataset.textScale = scale;
  }
}

export function saveTextScale(scale: TextScale): void {
  applyTextScale(scale);
  try {
    localStorage.setItem(STORAGE_KEY, scale);
  } catch {
    // Ignore storage failures in restricted browser environments.
  }
}
