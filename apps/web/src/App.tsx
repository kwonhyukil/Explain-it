import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Outlet } from "react-router";
import type { AppOutletContext } from "./appContext";
import { Icon } from "./components/Icon";
import { AppShell, isFocusModePath } from "./components/layout/AppShell";
import type { LocalAiConnectionState } from "./components/layout/DesktopNavigation";
import {
  applyReducedMotion,
  applyTextScale,
  readReducedMotion,
  readTextScale,
  saveReducedMotion,
  saveTextScale,
  type TextScale,
} from "./features/accessibility";
import { useAppNavigate, usePath } from "./navigation";
import { createLearningService, type AiMode } from "./services/learningService";
import {
  cancelWorkflowRun,
  getLocalStatus,
  readLocalAiSettings,
  readPendingIndexDeletes,
  resolvePreferredLocalModels,
  retryPendingIndexDeletes,
  writeLocalAiSettings,
  type PendingIndexDelete,
} from "./services/LocalAIService";
import { recoverPendingMaterialOperations } from "./services/materialOperationService";
import { mockService } from "./services/mockService";
import { readWorkspaceState } from "./services/workspaceService";
import type {
  Attempt,
  LearningMode,
  ReviewSessionOptions,
  ScenarioId,
  SessionStartContext,
  WorkflowEvent,
  WorkspaceState,
} from "./types";

const AI_MODE_SESSION_KEY = "explain-it-ai-mode-v1";
const AI_MODE_EXPLICIT_KEY = "explain-it-ai-mode-explicit-v1";
const LEGACY_OLLAMA_ENABLED = import.meta.env.VITE_LEGACY_OLLAMA === "true";

function readTabAiMode(): AiMode {
  try {
    const raw = sessionStorage.getItem(AI_MODE_SESSION_KEY);
    if (raw === "live" || raw === "mock") return raw;
    if (raw === "local_ai" && LEGACY_OLLAMA_ENABLED) return raw;
  } catch {
    // Use the build default when sessionStorage is unavailable.
  }
  return LEGACY_OLLAMA_ENABLED ? "mock" : "live";
}

function hasExplicitTabAiMode(): boolean {
  try {
    return sessionStorage.getItem(AI_MODE_EXPLICIT_KEY) === "1";
  } catch {
    return false;
  }
}

export default function App() {
  const path = usePath();
  const navigate = useAppNavigate();
  const client = useQueryClient();
  const { data: state, isPending } = useQuery({
    queryKey: ["demo"],
    queryFn: mockService.getState,
    staleTime: 0,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [aiMode, setAiModeState] = useState<AiMode>(() => readTabAiMode());
  const [localAiConnection, setLocalAiConnection] =
    useState<LocalAiConnectionState>("checking");
  const [modeSwitchNotice, setModeSwitchNotice] = useState("");
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [workflowEvents, setWorkflowEvents] = useState<WorkflowEvent[]>([]);
  const abortControllerRef = useRef<AbortController | null>(null);
  const activeRunIdRef = useRef<string | null>(null);
  const [textScale, setTextScale] = useState<TextScale>(() => readTextScale());
  const [reducedMotion, setReducedMotion] = useState<boolean>(() =>
    readReducedMotion(),
  );
  const [workspace, setWorkspace] = useState<WorkspaceState>(() =>
    readWorkspaceState(),
  );
  const [pendingIndexDeletes, setPendingIndexDeletes] = useState<
    PendingIndexDelete[]
  >(() => readPendingIndexDeletes());

  const refreshWorkspace = () => setWorkspace(readWorkspaceState());
  const refreshPendingIndexDeletes = () =>
    setPendingIndexDeletes(readPendingIndexDeletes());

  useEffect(() => {
    applyTextScale(textScale);
  }, [textScale]);

  useEffect(() => {
    applyReducedMotion(reducedMotion);
  }, [reducedMotion]);

  const probeLocalAiConnection = async (isStillMounted: () => boolean) => {
    if (!LEGACY_OLLAMA_ENABLED) {
      if (isStillMounted()) setLocalAiConnection("offline");
      return;
    }
    setLocalAiConnection("checking");
    try {
      const status = await getLocalStatus();
      if (!isStillMounted()) return;
      if (!status.ollama.available) {
        setLocalAiConnection("offline");
        return;
      }
      const installed = status.ollama.installed_models ?? [];
      if (installed.length === 0) {
        setLocalAiConnection("no_model");
        return;
      }
      const resolved = resolvePreferredLocalModels(status, readLocalAiSettings());
      writeLocalAiSettings(resolved);
      if (!resolved.selectedChatModel.trim()) {
        setLocalAiConnection("no_model");
        return;
      }
      setLocalAiConnection("connected");
      // P0-01: Auto-enable Local AI when loopback Ollama + chat model are ready and
      // the user has not explicitly picked another mode in this tab. NEVER auto-enables paid Gemini.
      if (!hasExplicitTabAiMode()) {
        try {
          sessionStorage.setItem(AI_MODE_SESSION_KEY, "local_ai");
        } catch {
          // Best-effort
        }
        setAiModeState("local_ai");
      }
    } catch {
      if (!isStillMounted()) return;
      // Local AI unreachable: keep explicit user choice (NEVER silently substitute Mock if local_ai was chosen)
      setLocalAiConnection("offline");
    }
  };

  useEffect(() => {
    let active = true;
    void recoverPendingMaterialOperations().then((summary) => {
      if (active && summary.recoveredCount > 0) {
        setWorkspace(readWorkspaceState());
      }
    });
    if (readPendingIndexDeletes().length > 0) {
      void retryPendingIndexDeletes().then((res) => {
        if (active) setPendingIndexDeletes(res.remaining);
      });
    }
    void probeLocalAiConnection(() => active);
    return () => {
      active = false;
    };
  }, []);

  const refreshLocalAiConnection = async () => {
    await probeLocalAiConnection(() => true);
  };

  const setAiMode = (next: AiMode) => {
    if (next === "local_ai" && !LEGACY_OLLAMA_ENABLED) return;
    try {
      sessionStorage.setItem(AI_MODE_SESSION_KEY, next);
      sessionStorage.setItem(AI_MODE_EXPLICIT_KEY, "1");
    } catch {
      // Best-effort tab persistence
    }
    setAiModeState((prev) => {
      if (prev !== next && isFocusModePath(path)) {
        setModeSwitchNotice(
          next === "live"
            ? "외부 AI(Gemini) 모드로 전환했어요. 이전 기록과 다른 평가 출처의 점수는 합산하거나 직접 비교하지 않아요."
            : next === "local_ai"
              ? "로컬 AI(Ollama) 모드로 전환했어요. 내 PC 로컬 모델과 확정된 자료로 분석해요."
              : "시연 체험 모드로 전환했어요. 실제 AI 평가와 분리되어 안내돼요.",
        );
      }
      return next;
    });
  };

  const toggleTextScale = () => {
    setTextScale((prev) => {
      const next: TextScale = prev === "large" ? "normal" : "large";
      saveTextScale(next);
      return next;
    });
  };

  const toggleReducedMotion = () => {
    setReducedMotion((prev) => {
      const next = !prev;
      saveReducedMotion(next);
      return next;
    });
  };

  const learningService = useMemo(
    () =>
      createLearningService(() => aiMode, {
        onRunStarted: (runId, controller) => {
          activeRunIdRef.current = runId;
          abortControllerRef.current = controller;
          setActiveRunId(runId);
          setWorkflowEvents([]);
        },
        onEventsUpdated: (runId, incoming) => {
          if (activeRunIdRef.current && activeRunIdRef.current !== runId) {
            return;
          }
          setWorkflowEvents((prev) => {
            const bySeq = new Map<number, WorkflowEvent>();
            for (const ev of prev) bySeq.set(ev.sequence, ev);
            for (const ev of incoming) bySeq.set(ev.sequence, ev);
            return [...bySeq.values()].sort((a, b) => a.sequence - b.sequence);
          });
        },
        onRunFinished: (runId) => {
          if (activeRunIdRef.current === runId) {
            activeRunIdRef.current = null;
            abortControllerRef.current = null;
            setActiveRunId(null);
          }
        },
      }),
    [aiMode],
  );

  const cancelActiveEvaluation = async () => {
    const runId = activeRunIdRef.current;
    abortControllerRef.current?.abort();
    if (runId) {
      await cancelWorkflowRun(runId);
    }
  };
  const refresh = () => client.invalidateQueries({ queryKey: ["demo"] });

  const start = async (
    id: ScenarioId,
    conceptId?: string,
    mode: "guided" | "free" = "guided",
    learningMode: LearningMode = "deep",
    parentSessionId?: string,
    reviewOptions?: ReviewSessionOptions,
    context?: SessionStartContext,
  ) => {
    try {
      setError("");
      setModeSwitchNotice("");
      const s = await mockService.startSession(
        id,
        conceptId,
        mode,
        learningMode,
        parentSessionId,
        reviewOptions,
        context,
      );
      await refresh();
      navigate(`/learn/session/${s.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const saveSelfCheck = async (
    sessionId: string,
    attemptId: string,
    items: NonNullable<Attempt["selfCheckItems"]>,
    note?: string,
  ) => {
    try {
      await mockService.updateSelfCheck?.(sessionId, attemptId, items, note);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const chooseScenario = async (id: ScenarioId) => {
    await mockService.chooseScenario(id);
    await refresh();
  };

  const chooseConcept = async (id: string) => {
    await mockService.chooseConcept(id);
    await refresh();
  };

  const reset = async () => {
    await mockService.reset();
    setError("");
    setModeSwitchNotice("");
    await refresh();
    navigate("/");
  };

  const loadSamples = async () => {
    await mockService.loadSampleHistory();
    await refresh();
  };

  const clearSamples = async () => {
    await mockService.clearSampleHistory();
    await refresh();
  };

  const action = async (
    sessionId: string,
    kind: string,
    answer?: string,
    score?: number | null,
  ) => {
    setBusy(true);
    setError("");
    try {
      if (kind === "submit") {
        if (aiMode === "mock") {
          await new Promise((r) => setTimeout(r, 420));
        }
        await learningService.submitAnswer(
          sessionId,
          answer ?? "",
          score === undefined ? null : score,
        );
      } else if (kind === "submit_self_check") {
        await (
          mockService.submitSelfCheckAnswer ?? mockService.submitAnswer
        )(sessionId, answer ?? "", score === undefined ? null : score);
      } else if (kind === "hint") {
        await mockService.requestHint(sessionId);
      } else if (kind === "continue") {
        await mockService.continueSession(sessionId);
      } else if (kind === "continue_skip_self_check") {
        await mockService.continueSession(sessionId, { skipSelfCheck: true });
      } else if (kind === "pause") {
        await mockService.saveDraft(
          sessionId,
          answer ?? "",
          score === undefined ? null : score,
        );
        await mockService.pauseSession(sessionId);
      } else if (kind === "resume") {
        await mockService.resumeSession(sessionId);
      }
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "작업을 완료하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    document.title = "Explain-It · 읽었다고, 이해한 것은 아닙니다";
  }, []);

  if (isPending || !state) {
    return (
      <div className="app-loading">
        <i />
        <strong>학습 공간을 준비하고 있어요</strong>
      </div>
    );
  }

  const outletContext: AppOutletContext = {
    state,
    workspace,
    refreshWorkspace,
    pendingIndexDeletes,
    refreshPendingIndexDeletes,
    aiMode,
    setAiMode,
    localAiConnection,
    refreshLocalAiConnection,
    textScale,
    toggleTextScale,
    reducedMotion,
    toggleReducedMotion,
    busy,
    activeRunId,
    workflowEvents,
    cancelActiveEvaluation,
    error,
    clearError: () => setError(""),
    modeSwitchNotice,
    clearModeSwitchNotice: () => setModeSwitchNotice(""),
    start,
    chooseScenario,
    chooseConcept,
    reset,
    loadSamples,
    clearSamples,
    saveSelfCheck,
    action,
  };

  const inFocus = isFocusModePath(path);

  return (
    <AppShell path={path} aiMode={aiMode} localAiConnection={localAiConnection}>
      {LEGACY_OLLAMA_ENABLED && !inFocus && aiMode === "live" && (
        <div className="v36-notice-bar warning" role="status">
          <Icon name="info" size={16} />
          <span>
            외부 AI(Gemini) 모드가 켜져 있어요. 답변이 외부 서버로 전달되니
            개인정보는 입력하지 마세요.
          </span>
        </div>
      )}
      {modeSwitchNotice && (
        <div className="mode-switch-banner" role="status">
          <Icon name="info" size={16} />
          <span>{modeSwitchNotice}</span>
          <button
            type="button"
            onClick={() => setModeSwitchNotice("")}
            aria-label="안내 닫기"
          >
            <Icon name="close" size={14} />
          </button>
        </div>
      )}
      {error && !isFocusModePath(path) && (
        <div className="global-error" role="alert">
          <Icon name="alert" size={17} /> <span>{error}</span>
          {(aiMode === "live" || aiMode === "local_ai") && (
            <button
              type="button"
              className="fallback-button"
              onClick={() => {
                setAiMode("mock");
                setError("");
              }}
            >
              체험 모드로 전환
            </button>
          )}
          {aiMode === "local_ai" && (
            <button
              type="button"
              className="fallback-button"
              onClick={() => {
                setError("");
                navigate("/settings?tab=ai");
              }}
            >
              AI 설정 열기
            </button>
          )}
          <button
            type="button"
            onClick={() => setError("")}
            aria-label="오류 닫기"
          >
            <Icon name="close" size={15} />
          </button>
        </div>
      )}
      <Suspense
        fallback={
          <div className="app-loading">
            <i />
            <strong>화면을 불러오고 있어요</strong>
          </div>
        }
      >
        <Outlet context={outletContext} />
      </Suspense>
    </AppShell>
  );
}
