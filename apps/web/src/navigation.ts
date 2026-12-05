import { useCallback } from "react";
import { useLocation, useNavigate } from "react-router";

export function useAppNavigate() {
  const nav = useNavigate();
  return useCallback(
    (path: string) => {
      void nav(path);
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [nav],
  );
}

export function usePath() {
  return useLocation().pathname;
}
