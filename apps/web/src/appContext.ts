import { useOutletContext } from "react-router";
import type { TextScale } from "./features/accessibility";
import type { AiMode } from "./services/learningService";
import type {
  DemoState,
  LearningMode,
  ReviewSessionOptions,
  ScenarioId,
} from "./types";

export interface AppOutletContext {
  state: DemoState;
  aiMode: AiMode;
  setAiMode: (mode: AiMode) => void;
  textScale: TextScale;
  toggleTextScale: () => void;
  busy: boolean;
  error: string;
  clearError: () => void;
  modeSwitchNotice: string;
  clearModeSwitchNotice: () => void;
  start: (
    id: ScenarioId,
    conceptId?: string,
    mode?: "guided" | "free",
    learningMode?: LearningMode,
    parentSessionId?: string,
    reviewOptions?: ReviewSessionOptions,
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
