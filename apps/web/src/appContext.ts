import { useOutletContext } from "react-router";
import type { LocalAiConnectionState } from "./components/layout/DesktopNavigation";
import type { TextScale } from "./features/accessibility";
import type { AiMode } from "./services/learningService";
import type { PendingIndexDelete } from "./services/LocalAIService";
import type {
  Attempt,
  DemoState,
  LearningMode,
  ReviewSessionOptions,
  ScenarioId,
  SessionStartContext,
  WorkflowEvent,
  WorkspaceState,
} from "./types";

export interface AppOutletContext {
  state: DemoState;
  workspace: WorkspaceState;
  refreshWorkspace: () => void;
  pendingIndexDeletes: PendingIndexDelete[];
  refreshPendingIndexDeletes: () => void;
  aiMode: AiMode;
  setAiMode: (mode: AiMode) => void;
  localAiConnection: LocalAiConnectionState;
  refreshLocalAiConnection: () => Promise<void>;
  activeRunId: string | null;
  workflowEvents: WorkflowEvent[];
  cancelActiveEvaluation: () => Promise<void>;
  textScale: TextScale;
  toggleTextScale: () => void;
  reducedMotion: boolean;
  toggleReducedMotion: () => void;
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
    context?: SessionStartContext,
  ) => Promise<void>;
  chooseScenario: (id: ScenarioId) => Promise<void>;
  chooseConcept: (id: string) => Promise<void>;
  reset: () => Promise<void>;
  loadSamples: () => Promise<void>;
  clearSamples: () => Promise<void>;
  saveSelfCheck: (
    sessionId: string,
    attemptId: string,
    items: NonNullable<Attempt["selfCheckItems"]>,
    note?: string,
  ) => Promise<void>;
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
