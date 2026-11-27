import { useLocation } from "react-router";

let routerNavigate: ((path: string) => void) | null = null;

export function bindNavigate(fn: (path: string) => void) {
  routerNavigate = fn;
}

export function navigate(path: string) {
  if (!routerNavigate) throw new Error("Router is not ready.");
  routerNavigate(path);
  window.scrollTo({ top: 0, behavior: "smooth" });
}

export function usePath() {
  return useLocation().pathname;
}
