import { getScenario } from "./data/catalog";
import { evaluationFor } from "./data/evaluations";
import type { DemoState, LearningSession, ScenarioId } from "./types";

export const initialState = (): DemoState => ({
  version: 1,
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
    selfScore: 70,
    attempts: [],
    startedAt: timestamp,
    updatedAt: timestamp,
  };
}

export function submit(
  session: LearningSession,
  answer: string,
  selfScore: number,
): LearningSession {
  if (session.status !== "WAITING_INPUT")
    throw new Error("현재 답변을 제출할 수 없습니다.");
  if (!answer.trim()) throw new Error("설명을 입력해 주세요.");
  if (!Number.isFinite(selfScore) || selfScore < 0 || selfScore > 100)
    throw new Error("자기평가는 0~100 사이여야 합니다.");
  const scenario = getScenario(session.scenarioId);
  const step = scenario.steps[session.stepIndex];
  if (!step) throw new Error("시나리오 단계가 없습니다.");
  const attemptId = id();
  const evaluation = evaluationFor(
    step.evaluationKey,
    attemptId,
    session.conceptId,
  );
  const attempt = {
    id: attemptId,
    stepIndex: session.stepIndex,
    phase: step.phase,
    question: step.question,
    answer: answer.trim(),
    selfScore,
    assisted: session.hintLevel > 0,
    submittedAt: now(),
    evaluation,
  };
  return {
    ...session,
    draft: answer,
    selfScore,
    attempts: [...session.attempts, attempt],
    status: evaluation.passed === null ? "REVIEW_REQUIRED" : "SHOWING_RESULT",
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
    selfScore: 70,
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
