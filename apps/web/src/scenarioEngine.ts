import { getScenario } from "./data/catalog";
import { evaluationFor } from "./data/evaluations";
import type { DemoState, Evaluation, LearningSession, ScenarioId } from "./types";

export const initialState = (): DemoState => ({
  version: 2,
  sessions: [],
  activeSessionId: null,
  selectedScenarioId: "misconception",
  selectedConceptId: "acid",
});

const now = () => new Date().toISOString();
const id = () => crypto.randomUUID();

export function createSession(
  scenarioId: ScenarioId,
  conceptId?: string,
  mode: "guided" | "free" = "guided",
): LearningSession {
  const scenario = getScenario(scenarioId);
  const timestamp = now();
  return {
    id: id(),
    scenarioId,
    conceptId: conceptId ?? scenario.conceptId,
    stepIndex: 0,
    status: "WAITING_INPUT",
    hintLevel: 0,
    draft: "",
    selfScore: null,
    mode,
    origin: "user",
    learningStatus: "NOT_STARTED",
    attempts: [],
    startedAt: timestamp,
    updatedAt: timestamp,
  };
}

export function submit(
  session: LearningSession,
  answer: string,
  selfScore: number | null,
  liveEvaluation?: Evaluation,
): LearningSession {
  if (session.status !== "WAITING_INPUT")
    throw new Error("현재 답변을 제출할 수 없습니다.");
  if (!answer.trim()) throw new Error("설명을 입력해 주세요.");
  if (selfScore !== null && (!Number.isFinite(selfScore) || selfScore < 0 || selfScore > 100))
    throw new Error("자기평가는 0~100 사이여야 합니다.");
  const scenario = getScenario(session.scenarioId);
  const step = scenario.steps[session.stepIndex];
  if (!step) throw new Error("시나리오 단계가 없습니다.");
  if (session.attempts.some(attempt => attempt.stepIndex === session.stepIndex))
    throw new Error("같은 질문에 이미 답변을 제출했습니다.");
  const attemptId = id();
  const evaluation = liveEvaluation ? { ...liveEvaluation, id: `${attemptId}-evaluation` } : evaluationFor(
    step.evaluationKey,
    attemptId,
    session.conceptId,
    step.sampleAnswer,
  );
  const attempt = {
    id: attemptId,
    stepIndex: session.stepIndex,
    phase: step.phase,
    question: step.question,
    answer: answer.trim(),
    evaluatedAnswer: liveEvaluation ? answer.trim() : step.sampleAnswer ?? "",
    isSampleAnswer: liveEvaluation ? true : answer.trim() === step.sampleAnswer?.trim(),
    selfScore,
    assisted: session.hintLevel > 0,
    hintCount: session.hintLevel,
    submittedAt: now(),
    evaluation,
  };
  return {
    ...session,
    draft: answer,
    selfScore,
    attempts: [...session.attempts, attempt],
    status: evaluation.passed === null ? "REVIEW_REQUIRED" : "SHOWING_RESULT",
    learningStatus: evaluation.passed === null ? "REVIEW_REQUIRED" : evaluation.passed === false ? "NEEDS_CORRECTION" : step.phase === "TRANSFER" ? "TRANSFER_PASSED" : step.phase === "REVISE" ? "REVISION_PASSED" : "EXPLANATION_PASSED",
    updatedAt: now(),
  };
}

export function advance(session: LearningSession): LearningSession {
  if (session.status !== "SHOWING_RESULT")
    throw new Error("다음 단계로 이동할 수 없습니다.");
  const scenario = getScenario(session.scenarioId);
  const nextIndex = session.stepIndex + 1;
  return {
    ...session,
    stepIndex: nextIndex,
    status: nextIndex < scenario.steps.length ? "WAITING_INPUT" : "COMPLETED",
    hintLevel: 0,
    draft: "",
    selfScore: null,
    updatedAt: now(),
  };
}

export function pause(session: LearningSession): LearningSession {
  if (session.status === "COMPLETED" || session.status === "REVIEW_REQUIRED")
    return session;
  return { ...session, status: "PAUSED", updatedAt: now() };
}

export function resume(session: LearningSession): LearningSession {
  if (session.status !== "PAUSED") return session;
  const hasResult = session.attempts.some(
    (attempt) => attempt.stepIndex === session.stepIndex,
  );
  return {
    ...session,
    status: hasResult ? "SHOWING_RESULT" : "WAITING_INPUT",
    updatedAt: now(),
  };
}

export function currentStep(session: LearningSession) {
  return getScenario(session.scenarioId).steps[session.stepIndex];
}
