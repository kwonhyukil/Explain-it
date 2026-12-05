import { useOutletContext } from "react-router";
import type { AiMode } from "./services/learningService";
import type { DemoState, ScenarioId } from "./types";

export interface AppOutletContext {
  state: DemoState;
  aiMode: AiMode;
  setAiMode: (mode: AiMode) => void;
  busy: boolean;
  start: (
    id: ScenarioId,
    conceptId?: string,
    mode?: "guided" | "free",
  ) => Promise<void>;
  chooseScenario: (id: ScenarioId) => Promise<void>;
  chooseConcept: (id: string) => Promise<void>;
  reset: () => Promise<void>;
  loadSamples: () => Promise<void>;
  clearSamples: () => Promise<void>;
  action: (
    sessionId: string,
    kind: string,
    answer?: string,
    score?: number | null,
  ) => Promise<void>;
}

export function useAppContext() {
  return useOutletContext<AppOutletContext>();
}
