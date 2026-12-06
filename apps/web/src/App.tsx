import { Suspense, useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Outlet } from "react-router";
import type { AppOutletContext } from "./appContext";
import { Icon } from "./components/Icon";
import { Shell } from "./components/Shell";
import {
  applyTextScale,
  readTextScale,
  saveTextScale,
  type TextScale,
} from "./features/accessibility";
import { useAppNavigate, usePath } from "./navigation";
import { createLearningService, type AiMode } from "./services/learningService";
import { recoverPendingMaterialOperations } from "./services/materialOperationService";
import { mockService } from "./services/mockService";
import { readWorkspaceState } from "./services/workspaceService";
import type {
  Attempt,
  LearningMode,
  ReviewSessionOptions,
  ScenarioId,
  SessionStartContext,
  WorkspaceState,
} from "./types";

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
  const [aiMode, setAiModeState] = useState<AiMode>("mock");
  const [modeSwitchNotice, setModeSwitchNotice] = useState("");
  const [textScale, setTextScale] = useState<TextScale>(() => readTextScale());
  const [workspace, setWorkspace] = useState<WorkspaceState>(() =>
    readWorkspaceState(),
  );
  const refreshWorkspace = () => setWorkspace(readWorkspaceState());

  useEffect(() => {
    applyTextScale(textScale);
  }, [textScale]);

  useEffect(() => {
    let active = true;
    void recoverPendingMaterialOperations().then((summary) => {
      if (active && summary.recoveredCount > 0) {
        setWorkspace(readWorkspaceState());
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const setAiMode = (next: AiMode) => {
    setAiModeState((prev) => {
      if (prev !== next && path.startsWith("/session/")) {
        setModeSwitchNotice(
          next === "live"
            ? "진행 중인 학습에서 '실제 AI' 모드로 전환했어요. 이전 체험 모드 기록과 실제 AI 평가 점수는 같은 성장 지표로 합산하지 않습니다."
            : "진행 중인 학습에서 '체험 모드'로 전환했어요. 이후 제출은 시연용 예시 진단으로 안내되며 실제 이해도 통계에는 포함되지 않습니다.",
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

  const learningService = useMemo(
    () => createLearningService(() => aiMode),
    [aiMode],
  );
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
      navigate(`/session/${s.id}`);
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
        await new Promise((r) => setTimeout(r, 550));
        await learningService.submitAnswer(
          sessionId,
          answer ?? "",
          score === undefined ? null : score,
        );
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
    document.title = "Explain-It · AI 역설명 개념 학습";
  }, []);

  if (isPending || !state)
    return (
      <div className="app-loading">
        <i />
        <strong>학습 공간을 준비하고 있어요</strong>
      </div>
    );

  const outletContext: AppOutletContext = {
    state,
    workspace,
    refreshWorkspace,
    aiMode,
    setAiMode,
    textScale,
    toggleTextScale,
    busy,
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

  return (
    <Shell
      path={path}
      state={state}
      aiMode={aiMode}
      setAiMode={setAiMode}
      textScale={textScale}
      toggleTextScale={toggleTextScale}
    >
      {aiMode === "live" && (
        <div className="live-notice" role="status">
          실제 AI 모드: 작성한 답변이 서버를 통해 AI로 전달됩니다. 개인정보는
          입력하지 마세요.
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
      {error && (
        <div className="global-error" role="alert">
          <Icon name="alert" size={17} /> {error}
          {aiMode === "live" && (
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
    </Shell>
  );
}
