import { canSubmit, currentStep, submit } from "../scenarioEngine";
import { liveRubricFor } from "../data/liveRubrics";
import { readState, writeState } from "../storage";
import type { LearningService } from "../types";
import { evaluateLive } from "./LiveAIService";
import { mockService } from "./mockService";

export type AiMode = "mock" | "live";

export function createLearningService(getMode: () => AiMode): LearningService {
  return {
    ...mockService,
    async submitAnswer(sessionId, answer, selfScore) {
      const state = readState();
      const session = state.sessions.find((value) => value.id === sessionId);
      if (!session) throw new Error("학습 기록을 찾을 수 없습니다.");
      const step = currentStep(session);
      if (getMode() === "mock")
        return mockService.submitAnswer(sessionId, answer, selfScore);
      if (!step || !liveRubricFor(session.conceptId, step.phase))
        throw new Error(
          "이 단계는 Live AI 지원 대상이 아닙니다. Mock 모드로 전환해 주세요.",
        );
      if (!canSubmit(session) || !answer.trim())
        throw new Error("현재 답변을 제출할 수 없습니다.");
      const priorRetries = state.sessions
        .filter(
          (value) =>
            value.conceptId === session.conceptId && value.origin !== "sample",
        )
        .flatMap((value) => value.attempts)
        .filter(
          (value) =>
            value.evaluation.origin === "live" &&
            value.evaluation.decision === "RETRY",
        ).length;
      const evaluation = await evaluateLive(
        session.conceptId,
        step.phase,
        answer,
        selfScore,
        priorRetries + 1,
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
