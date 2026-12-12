import { currentStep } from "../scenarioEngine";
import type { LearningSession } from "../types";
import { getEffectiveEvaluation, isHoldAttempt } from "./evaluationSource";

/** Reject a repeated explanation prompt even when the server adds a concept prefix. */
export function distinctTransfer(question: string | undefined, original: string, title?: string) {
  const normalize = (value: string) => value.trim().replace(/^\[[^\]]+\]\s*/, "").replace(/\s+/g," ").toLowerCase();
  const candidate = question?.trim();
  if (!candidate || !normalize(candidate) || normalize(candidate) === normalize(original)) return;
  return title && !candidate.toLowerCase().includes(title.toLowerCase()) ? "[" + title + "] " + candidate : candidate;
}

export const transferLabels = {
  not_started: "미실시",
  unavailable: "응용 문항 준비 실패 · 미실시",
  in_progress: "응용 진행 중",
  passed: "응용 통과",
  retry: "미통과 · 같은 문항 재도전",
  hold: "판정 보류",
  ungraded: "기록만 저장 · 미평가",
} as const;

export function transferStatus(session: LearningSession): keyof typeof transferLabels {
  const attempt = session.attempts.filter((item) => item.phase === "TRANSFER").at(-1);
  if (attempt) {
    const evaluation = getEffectiveEvaluation(attempt);
    if (!evaluation) return "ungraded";
    if (isHoldAttempt(attempt)) return "hold";
    return evaluation.passed ? "passed" : "retry";
  }
  if (session.transferPreparationFailed) return "unavailable";
  if ((session.status === "WAITING_INPUT" || session.status === "PAUSED")
    && currentStep(session)?.phase === "TRANSFER") return "in_progress";
  return "not_started";
}
