import { canSubmit, currentStep, isSelfCheckSession, submit } from "../scenarioEngine";
import { liveRubricFor } from "../data/liveRubrics";
import {
  canUseForLiveAnalytics,
  getEffectiveEvaluation,
  getRubricScope,
} from "../features/evaluationSource";
import { readState, writeState } from "../storage";
import type { LearningService, LearningSession, RubricScope } from "../types";
import { evaluateLive } from "./LiveAIService";
import { mockService } from "./mockService";

export type AiMode = "mock" | "live";

/**
 * Counts consecutive unresolved Live AI RETRY attempts for the same concept & rubric scope
 * AFTER the latest Live AI PASS for that (conceptId, scope).
 * Previously resolved failures in earlier sessions do NOT penalize new learning (Spec 9.4).
 */
export function countConsecutiveLiveRetries(
  sessions: LearningSession[],
  conceptId: string,
  targetScope: RubricScope,
): number {
  const liveAttempts = sessions
    .filter((s) => s.origin !== "sample" && s.conceptId === conceptId)
    .flatMap((s) => s.attempts)
    .filter(
      (a) =>
        canUseForLiveAnalytics(a) && getRubricScope(a) === targetScope,
    )
    .sort((a, b) => a.submittedAt.localeCompare(b.submittedAt));

  let retriesSincePass = 0;
  for (const attempt of liveAttempts) {
    const ev = getEffectiveEvaluation(attempt);
    if (!ev || ev.origin !== "live") continue;
    if (ev.decision === "PASS") {
      retriesSincePass = 0;
    } else if (ev.decision === "RETRY") {
      retriesSincePass += 1;
    }
  }
  return retriesSincePass;
}

export function createLearningService(getMode: () => AiMode): LearningService {
  return {
    ...mockService,
    async submitAnswer(sessionId, answer, selfScore) {
      const state = readState();
      const session = state.sessions.find((value) => value.id === sessionId);
      if (!session) throw new Error("학습 기록을 찾을 수 없습니다.");
      const step = currentStep(session);
      // Phase 5: User-authored and expanded curated concepts without verified Live AI service support
      // ALWAYS run local self-explanation & self-check (NEVER invoke paid external AI or fake AI grading).
      if (getMode() === "mock" || isSelfCheckSession(session))
        return mockService.submitAnswer(sessionId, answer, selfScore);

      const targetScope: RubricScope =
        step?.rubricScope ??
        (session.learningMode === "quick_check"
          ? "quick_check"
          : step?.phase === "TRANSFER"
            ? "transfer"
            : "full_explanation");

      if (
        !step ||
        !liveRubricFor(session.conceptId, step.phase, {
          rubricId: step.rubricId,
          scope: targetScope,
        })
      ) {
        throw new Error(
          "이 단계는 Live AI 지원 대상이 아닙니다. Mock 모드로 전환해 주세요.",
        );
      }
      if (!canSubmit(session) || !answer.trim())
        throw new Error("현재 답변을 제출할 수 없습니다.");

      const priorRetries = countConsecutiveLiveRetries(
        state.sessions,
        session.conceptId,
        targetScope,
      );

      const previousAttempt =
        step.phase === "REVISE" ? session.attempts.at(-1) : undefined;
      const previousEval = previousAttempt
        ? getEffectiveEvaluation(previousAttempt)
        : null;
      const revisionFocusCriterionIds =
        step.phase === "REVISE" && previousEval
          ? previousEval.judgments
              .filter(
                (j) => j.verdict === "MISCONCEPTION" || j.verdict === "MISSING",
              )
              .map((j) => j.criterionId || j.code)
          : undefined;

      const evaluation = await evaluateLive(
        session.conceptId,
        step.phase,
        answer,
        selfScore,
        priorRetries + 1,
        undefined,
        {
          question: step.question,
          questionId: step.questionId,
          rubricId: step.rubricId,
          rubricScope: targetScope,
          revisionFocusCriterionIds,
        },
      );

      const latest = readState();
      const index = latest.sessions.findIndex(
        (value) => value.id === sessionId,
      );
      if (
        index < 0 ||
        latest.sessions[index].stepIndex !== session.stepIndex ||
        (latest.sessions[index].stepRound ?? 0) !== (session.stepRound ?? 0) ||
        latest.sessions[index].status !== "WAITING_INPUT"
      )
        throw new Error("학습 상태가 변경되었습니다. 다시 확인해 주세요.");
      const next = submit(
        latest.sessions[index],
        answer,
        selfScore,
        evaluation,
      );
      latest.sessions[index] = next;
      latest.activeSessionId =
        next.status === "REVIEW_REQUIRED" ? null : next.id;
      writeState(latest);
      return next;
    },
  };
}
