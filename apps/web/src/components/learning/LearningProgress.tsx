import type { LearningSession, Phase } from "../../types";
import { Icon } from "../Icon";
import { Badge } from "../UiPrimitives";

export interface LearningProgressProps {
  session: LearningSession;
  currentPhase?: Phase;
  isQuickCheck?: boolean;
  isTargetedReview?: boolean;
}

interface StepItem {
  id: string;
  label: string;
  state: "done" | "current" | "upcoming";
}

/**
 * 4-step user-facing learning progress bar:
 * 1. 설명하기 -> 2. AI 진단 -> 3. 다시 설명하기 -> 4. 결과 확인
 * Honestly indicates when an additional 응용 확인 (TRANSFER) step remains
 * so we never prematurely imply completion.
 */
export function LearningProgress({
  session,
  currentPhase,
  isQuickCheck = false,
  isTargetedReview = false,
}: LearningProgressProps) {
  const isCompleted = session.status === "COMPLETED";
  const isShowingResult =
    session.status === "SHOWING_RESULT" || session.status === "REVIEW_REQUIRED";
  const hasExplainAttempt = session.attempts.some((a) => a.phase === "EXPLAIN");
  const hasReviseAttempt = session.attempts.some((a) => a.phase === "REVISE");
  const isTransferPhase = currentPhase === "TRANSFER" && !isCompleted;

  if (isQuickCheck || isTargetedReview) {
    const quickSteps: StepItem[] = [
      {
        id: "explain",
        label: "설명하기",
        state:
          isCompleted || isShowingResult || hasExplainAttempt
            ? "done"
            : "current",
      },
      {
        id: "diagnosis",
        label: "AI 진단",
        state: isCompleted
          ? "done"
          : isShowingResult
            ? "current"
            : "upcoming",
      },
      {
        id: "result",
        label: "결과 확인",
        state: isCompleted ? "current" : "upcoming",
      },
    ];

    return (
      <nav
        className="v36-progress-steps"
        style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}
        aria-label="학습 진행 단계"
      >
        {quickSteps.map((item, idx) => (
          <div
            key={item.id}
            className={`v36-progress-step ${item.state}`}
            aria-current={item.state === "current" ? "step" : undefined}
          >
            <span className="v36-progress-dot">
              {item.state === "done" ? <Icon name="check" size={13} /> : idx + 1}
            </span>
            <span>{item.label}</span>
          </div>
        ))}
      </nav>
    );
  }

  let activeIndex = 0;
  if (isCompleted) {
    activeIndex = 3;
  } else if (isTransferPhase) {
    activeIndex = 2;
  } else if (currentPhase === "REVISE") {
    activeIndex = 2;
  } else if (currentPhase === "EXPLAIN" && isShowingResult) {
    activeIndex = 1;
  } else {
    activeIndex = 0;
  }

  const steps: StepItem[] = [
    {
      id: "explain",
      label: "설명하기",
      state:
        activeIndex > 0 || hasExplainAttempt
          ? "done"
          : activeIndex === 0
            ? "current"
            : "upcoming",
    },
    {
      id: "diagnose",
      label: "AI 진단",
      state:
        activeIndex > 1
          ? "done"
          : activeIndex === 1
            ? "current"
            : "upcoming",
    },
    {
      id: "revise",
      label: isTransferPhase ? "응용 확인" : "다시 설명하기",
      state:
        isCompleted
          ? "done"
          : activeIndex === 2
            ? "current"
            : hasReviseAttempt && activeIndex > 2
              ? "done"
              : "upcoming",
    },
    {
      id: "result",
      label: "결과 확인",
      state: isCompleted ? "current" : "upcoming",
    },
  ];

  return (
    <div style={{ marginBottom: "24px" }}>
      <nav
        className="v36-progress-steps"
        style={{ marginBottom: isTransferPhase ? "8px" : "0" }}
        aria-label="학습 진행 4단계"
      >
        {steps.map((item, idx) => (
          <div
            key={item.id}
            className={`v36-progress-step ${item.state}`}
            aria-current={item.state === "current" ? "step" : undefined}
          >
            <span className="v36-progress-dot">
              {item.state === "done" ? <Icon name="check" size={13} /> : idx + 1}
            </span>
            <span>{item.label}</span>
          </div>
        ))}
      </nav>
      {isTransferPhase && (
        <div className="v36-inline-actions">
          <Badge tone="teal">추가 확인 · 새 상황 응용</Badge>
          <span className="v36-subcopy" style={{ margin: 0 }}>
            배운 개념을 새로운 상황에 적용한 뒤 최종 결과를 확인해요.
          </span>
        </div>
      )}
    </div>
  );
}
