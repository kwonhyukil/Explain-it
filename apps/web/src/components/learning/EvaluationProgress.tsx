import type { AiMode } from "../../services/learningService";
import type { WorkflowEvent } from "../../types";
import { Icon } from "../Icon";
import { Badge, Button } from "../UiPrimitives";

export interface EvaluationProgressProps {
  busy: boolean;
  aiMode: AiMode;
  activeRunId: string | null;
  workflowEvents: WorkflowEvent[];
  onCancel?: () => void;
}

const CALM_STEPS = [
  {
    id: "check",
    label: "설명을 확인하고 있어요.",
    stages: ["input_guard", "load_contract", "prepare"],
  },
  {
    id: "retrieve",
    label: "강의자료에서 관련 내용을 확인하고 있어요.",
    stages: ["retrieve_evidence", "rerank", "evidence"],
  },
  {
    id: "diagnose",
    label: "이해한 개념과 부족한 개념을 정리하고 있어요.",
    stages: ["llm_evaluate", "validate_candidate", "policy_evaluate", "finalize"],
  },
];

function resolveCalmStepIndex(events: WorkflowEvent[]): number {
  if (events.length === 0) return 0;
  const latestStage = events.at(-1)?.stage ?? "";
  for (let i = CALM_STEPS.length - 1; i >= 0; i--) {
    if (CALM_STEPS[i].stages.some((s) => latestStage.includes(s))) {
      return i;
    }
  }
  return Math.min(CALM_STEPS.length - 1, Math.floor(events.length / 2));
}

/**
 * Calm, honest evaluation in-flight UI (NO fake percentage bars or ETAs).
 * Maps real workflow events to student-friendly Korean status copy and
 * provides a real cancel action preserving the student's draft.
 */
export function EvaluationProgress({
  busy,
  aiMode,
  activeRunId,
  workflowEvents,
  onCancel,
}: EvaluationProgressProps) {
  if (!busy && workflowEvents.length === 0) return null;

  const activeIdx = resolveCalmStepIndex(workflowEvents);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "12px", marginTop: "16px" }}>
      {busy && (
        <section
          className="v36-eval-progress"
          role="status"
          aria-live="polite"
          aria-label="AI 진단 진행 중"
        >
          <div className="v36-eval-progress-head">
            <span className="v36-pulse-dot" aria-hidden="true" />
            <div style={{ flex: 1 }}>
              <strong style={{ display: "block", fontSize: "16px" }}>
                {CALM_STEPS[activeIdx]?.label ?? "설명을 확인하고 있어요."}
              </strong>
              <p className="v36-subcopy" style={{ marginTop: "2px" }}>
                {aiMode === "local_ai"
                  ? "내 PC 로컬 AI가 강의자료 근거를 확인하며 분석하고 있어요. 잠시만 기다려 주세요."
                  : aiMode === "live"
                    ? "AI 서버가 평가 기준과 근거를 확인하고 있어요."
                    : "시연용 진단 결과를 정리하고 있어요."}
              </p>
            </div>
            {aiMode === "local_ai" && activeRunId && onCancel && (
              <Button kind="secondary" onClick={onCancel}>
                취소하기
              </Button>
            )}
          </div>

          <ul className="v36-eval-steps-list">
            {CALM_STEPS.map((s, idx) => {
              const state =
                idx < activeIdx
                  ? "done"
                  : idx === activeIdx
                    ? "active"
                    : "pending";
              return (
                <li key={s.id} className={state}>
                  <Icon
                    name={state === "done" ? "check" : "clock"}
                    size={15}
                  />
                  <span>{s.label}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {workflowEvents.length > 0 && (
        <details className="surface workflow-events-panel">
          <summary>
            <span>
              <Icon name="sliders" size={15} /> 실행 상세 정보 (
              {workflowEvents.length}단계)
            </span>
            <Badge tone="slate">
              {workflowEvents.at(-1)?.stage ?? "진행 기록"}
            </Badge>
          </summary>
          <ol className="workflow-events-list">
            {workflowEvents.map((ev) => (
              <li
                key={`${ev.runId}-${ev.sequence}`}
                className={`wf-ev wf-${ev.status}`}
              >
                <div className="wf-ev-head">
                  <b>#{ev.sequence}</b>
                  <code>{ev.stage}</code>
                  <Badge
                    tone={
                      ev.status === "completed"
                        ? "green"
                        : ev.status === "failed" || ev.status === "cancelled"
                          ? "amber"
                          : ev.status === "skipped"
                            ? "slate"
                            : "violet"
                    }
                  >
                    {ev.status}
                  </Badge>
                  {typeof ev.elapsedMs === "number" && (
                    <small>{Math.round(ev.elapsedMs)}ms</small>
                  )}
                </div>
                <p>{ev.summary || ev.stageLabel || ev.stage}</p>
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}
