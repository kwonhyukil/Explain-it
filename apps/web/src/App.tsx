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
import { mockService } from "./services/mockService";
import type { ScenarioId } from "./types";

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
  const [aiMode, setAiMode] = useState<AiMode>("mock");
  const [textScale, setTextScale] = useState<TextScale>(() => readTextScale());

  useEffect(() => {
    applyTextScale(textScale);
  }, [textScale]);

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
  ) => {
    try {
      const s = await mockService.startSession(id, conceptId, mode);
      await refresh();
      navigate(`/session/${s.id}`);
    } catch (e) {
      setError(String(e));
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
    aiMode,
    setAiMode,
    busy,
    start,
    chooseScenario,
    chooseConcept,
    reset,
    loadSamples,
    clearSamples,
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
