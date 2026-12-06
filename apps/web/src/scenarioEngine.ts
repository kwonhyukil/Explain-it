import { getConcept, getScenario } from "./data/catalog";
import { evaluationFor } from "./data/evaluations";
import type {
  Attempt,
  DemoState,
  Evaluation,
  EvaluationSource,
  LearningMode,
  LearningSession,
  Phase,
  ScenarioId,
  VerificationStatus,
} from "./types";

export const initialState = (): DemoState => ({
  version: 3,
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
  learningMode: LearningMode = "deep",
  parentSessionId?: string,
): LearningSession {
  const scenario = getScenario(scenarioId);
  const timestamp = now();
  return {
    id: id(),
    scenarioId,
    conceptId: conceptId ?? scenario.conceptId,
    learningMode,
    parentSessionId,
    stepIndex: 0,
    stepRound: 0,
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

export function latestAttemptForCurrentStep(
  session: LearningSession,
): Attempt | undefined {
  for (let i = session.attempts.length - 1; i >= 0; i--) {
    if (session.attempts[i].stepIndex === session.stepIndex) {
      return session.attempts[i];
    }
  }
  return undefined;
}

export function canSubmit(session: LearningSession): boolean {
  if (session.status !== "WAITING_INPUT") return false;
  const round = session.stepRound ?? 0;
  return !session.attempts.some(
    (attempt) =>
      attempt.stepIndex === session.stepIndex && (attempt.round ?? 0) === round,
  );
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
  if (
    selfScore !== null &&
    (!Number.isFinite(selfScore) || selfScore < 0 || selfScore > 100)
  )
    throw new Error("자기평가는 0~100 사이여야 합니다.");
  const step = currentStep(session);
  if (!step) throw new Error("시나리오 단계가 없습니다.");
  const round = session.stepRound ?? 0;
  if (
    session.attempts.some(
      (attempt) =>
        attempt.stepIndex === session.stepIndex &&
        (attempt.round ?? 0) === round,
    )
  )
    throw new Error("같은 질문에 이미 답변을 제출했습니다.");

  const attemptId = id();
  const trimmedAnswer = answer.trim();
  const isLive = Boolean(liveEvaluation);
  const isExactSample = trimmedAnswer === step.sampleAnswer?.trim();
  const evaluationSource: EvaluationSource = isLive
    ? "live_user"
    : isExactSample
      ? "mock_sample"
      : "mock_free_ungraded";

  const evaluation: Evaluation = liveEvaluation
    ? { ...liveEvaluation, id: `${attemptId}-evaluation` }
    : evaluationFor(
        step.evaluationKey,
        attemptId,
        session.conceptId,
        step.sampleAnswer,
      );

  const verificationStatus: VerificationStatus =
    evaluation.passed === null
      ? "hold"
      : isLive
        ? "verified_live"
        : isExactSample
          ? "demo_simulated"
          : "ungraded_free";

  const attempt: Attempt = {
    id: attemptId,
    stepIndex: session.stepIndex,
    round,
    phase: step.phase,
    question: step.question,
    answer: trimmedAnswer,
    evaluatedAnswer: isLive ? trimmedAnswer : step.sampleAnswer ?? "",
    isSampleAnswer: isLive ? false : isExactSample,
    evaluationSource,
    rubricId: step.rubricId,
    verificationStatus,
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
    learningStatus:
      evaluation.passed === null
        ? "REVIEW_REQUIRED"
        : evaluation.passed === false
          ? "NEEDS_CORRECTION"
          : step.phase === "TRANSFER"
            ? "TRANSFER_PASSED"
            : step.phase === "REVISE"
              ? "REVISION_PASSED"
              : "EXPLANATION_PASSED",
    updatedAt: now(),
  };
}

export interface NextTransition {
  kind: "COMPLETE" | "ADVANCE" | "RETRY_SAME_STEP";
  nextStepIndex: number;
  nextPhase: Phase | null;
}

export function resolveNextTransition(
  session: LearningSession,
): NextTransition {
  const scenario = getScenario(session.scenarioId);
  const latest = latestAttemptForCurrentStep(session);
  const nextAction = latest?.evaluation.nextAction;
  const current = scenario.steps[session.stepIndex];

  if (nextAction === "REQUEST_REVIEW" || latest?.evaluation.passed === null) {
    throw new Error("판정 보류 상태에서는 다음 단계로 이동할 수 없습니다.");
  }

  if (session.learningMode === "quick_check") {
    return {
      kind: "COMPLETE",
      nextStepIndex: Math.max(1, session.stepIndex + 1),
      nextPhase: null,
    };
  }

  if (nextAction === "FINISH") {
    return {
      kind: "COMPLETE",
      nextStepIndex: scenario.steps.length,
      nextPhase: null,
    };
  }

  if (nextAction === "REVISE") {
    const nextStep = scenario.steps[session.stepIndex + 1];
    if (nextStep && nextStep.phase === "REVISE") {
      return {
        kind: "ADVANCE",
        nextStepIndex: session.stepIndex + 1,
        nextPhase: nextStep.phase,
      };
    }
    return {
      kind: "RETRY_SAME_STEP",
      nextStepIndex: session.stepIndex,
      nextPhase: current?.phase ?? null,
    };
  }

  if (nextAction === "CONTINUE" && current?.phase === "EXPLAIN") {
    const immediateNext = scenario.steps[session.stepIndex + 1];
    if (immediateNext?.phase === "REVISE") {
      const transferIndex = scenario.steps.findIndex(
        (step, idx) => idx > session.stepIndex && step.phase === "TRANSFER",
      );
      if (transferIndex >= 0) {
        return {
          kind: "ADVANCE",
          nextStepIndex: transferIndex,
          nextPhase: scenario.steps[transferIndex].phase,
        };
      }
    }
  }

  const nextIndex = session.stepIndex + 1;
  if (nextIndex < scenario.steps.length) {
    return {
      kind: "ADVANCE",
      nextStepIndex: nextIndex,
      nextPhase: scenario.steps[nextIndex].phase,
    };
  }
  return {
    kind: "COMPLETE",
    nextStepIndex: nextIndex,
    nextPhase: null,
  };
}

export function advance(session: LearningSession): LearningSession {
  if (session.status !== "SHOWING_RESULT")
    throw new Error("다음 단계로 이동할 수 없습니다.");

  const transition = resolveNextTransition(session);

  if (transition.kind === "COMPLETE") {
    return {
      ...session,
      stepIndex: transition.nextStepIndex,
      stepRound: 0,
      status: "COMPLETED",
      hintLevel: 0,
      draft: "",
      selfScore: null,
      updatedAt: now(),
    };
  }

  if (transition.kind === "RETRY_SAME_STEP") {
    return {
      ...session,
      stepIndex: transition.nextStepIndex,
      stepRound: (session.stepRound ?? 0) + 1,
      status: "WAITING_INPUT",
      draft: "",
      selfScore: null,
      updatedAt: now(),
    };
  }

  return {
    ...session,
    stepIndex: transition.nextStepIndex,
    stepRound: 0,
    status: "WAITING_INPUT",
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
  const round = session.stepRound ?? 0;
  const hasResult = session.attempts.some(
    (attempt) =>
      attempt.stepIndex === session.stepIndex &&
      (attempt.round ?? 0) === round,
  );
  return {
    ...session,
    status: hasResult ? "SHOWING_RESULT" : "WAITING_INPUT",
    updatedAt: now(),
  };
}

export function currentStep(session: LearningSession) {
  const step = getScenario(session.scenarioId).steps[session.stepIndex];
  if (!step) return undefined;
  if (
    session.learningMode === "quick_check" &&
    session.stepIndex === 0 &&
    step.phase === "EXPLAIN"
  ) {
    const quickQuestion = getConcept(session.conceptId).quickQuestion;
    if (quickQuestion) {
      return { ...step, question: quickQuestion };
    }
  }
  return step;
}
