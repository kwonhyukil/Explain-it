import type React from "react";
import type { TextScale } from "../features/accessibility";
import type { AiMode } from "../services/learningService";
import type { DemoState } from "../types";
import { AppShell } from "./layout/AppShell";

export function Shell({
  path,
  aiMode,
  children,
}: {
  path: string;
  state: DemoState;
  children: React.ReactNode;
  aiMode: AiMode;
  setAiMode: (mode: AiMode) => void;
  textScale: TextScale;
  toggleTextScale: () => void;
}) {
  return (
    <AppShell path={path} aiMode={aiMode}>
      {children}
    </AppShell>
  );
}
