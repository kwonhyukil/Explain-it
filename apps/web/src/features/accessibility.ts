export type TextScale = "normal" | "large";

const STORAGE_KEY = "explain-it-text-scale";
const REDUCED_MOTION_KEY = "explain-it-reduced-motion";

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

export function readReducedMotion(): boolean {
  try {
    return localStorage.getItem(REDUCED_MOTION_KEY) === "true";
  } catch {
    return false;
  }
}

export function applyReducedMotion(reduced: boolean): void {
  if (typeof document !== "undefined") {
    document.documentElement.dataset.reducedMotion = reduced ? "true" : "false";
  }
}

export function saveReducedMotion(reduced: boolean): void {
  applyReducedMotion(reduced);
  try {
    localStorage.setItem(REDUCED_MOTION_KEY, reduced ? "true" : "false");
  } catch {
    // Ignore storage failures in restricted browser environments.
  }
}
