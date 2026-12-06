import { getScenario, quickCheckStepFor } from "./data/catalog";
import { evaluationFor } from "./data/evaluations";
import {
  expandedRubrics,
  getCuratedConceptSpec,
} from "./data/expandedContent";
import {
  canonicalCriterionId,
  getReviewQuestionById,
  selectReviewQuestionForCriteria,
} from "./data/reviewQuestions";
import {
  deriveSessionVerificationStatus,
  getAttemptSource,
  getFlowEvaluation,
} from "./features/evaluationSource";
import {
  buildTemplateQuestionDraft,
  isDbDemoConcept,
  resolveConcept,
} from "./services/workspaceService";
import type {
  Attempt,
  DemoFlowStatus,
  DemoState,
  Evaluation,
  EvaluationSource,
  LearningMode,
  LearningSession,
  LiveEvaluation,
  MockEvaluation,
  Phase,
  ReviewSessionOptions,
  RubricScope,
  ScenarioId,
  ScenarioStep,
  SessionStartContext,
  VerificationStatus,
} from "./types";

export const initialState = (): DemoState => ({
  version: 4,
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
  reviewOptions?: ReviewSessionOptions,
  context?: SessionStartContext,
): LearningSession {
  const scenario = getScenario(scenarioId);
  const resolvedConceptId = conceptId ?? scenario.conceptId;
  const resolvedConcept = resolveConcept(resolvedConceptId);
  const isDbDemo = isDbDemoConcept(resolvedConceptId);
  const sessionEvaluationMode =
    context?.sessionEvaluationMode ?? (isDbDemo ? "demo_scenario" : "self_check");
  const timestamp = now();
  return {
    id: id(),
    scenarioId,
    conceptId: resolvedConceptId,
    subjectId: context?.subjectId ?? resolvedConcept.subjectId,
    subjectTitleSnapshot: context?.subjectTitleSnapshot ?? resolvedConcept.course,
    conceptTitleSnapshot: context?.conceptTitleSnapshot ?? resolvedConcept.title,
    materialId: context?.materialId,
    materialTitleSnapshot: context?.materialTitleSnapshot,
    customQuestionId: context?.customQuestionId,
    customQuestionText: context?.customQuestionText,
    customTransferQuestionText: context?.customTransferQuestionText,
    sessionEvaluationMode,
    learningMode,
    parentSessionId,
    reviewTargetCriterionIds: reviewOptions?.targetCriterionIds,
    reviewQuestionId: reviewOptions?.reviewQuestionId,
    reviewBasisSource: reviewOptions?.basisSource,
    reviewReasonText: reviewOptions?.reasonText,
    stepIndex: 0,
    stepRound: 0,
    status: "WAITING_INPUT",
    hintLevel: 0,
    draft: "",
    draftUsedSampleAnswer: false,
    selfScore: null,
    mode: sessionEvaluationMode === "self_check" ? "free" : mode,
    origin: "user",
    learningStatus: "NOT_STARTED",
    demoFlowStatus: "NOT_STARTED",
    learningVerificationStatus: "unlearned",
    attempts: [],
    startedAt: timestamp,
    updatedAt: timestamp,
  };
}

export function isSelfCheckSession(session: LearningSession): boolean {
  return (
    session.sessionEvaluationMode === "self_check" ||
    !isDbDemoConcept(session.conceptId)
  );
}

export function defaultSelfCheckItemsForConcept(
  conceptId: string,
): NonNullable<Attempt["selfCheckItems"]> {
  const rubric = expandedRubrics[conceptId];
  if (rubric) {
    return rubric.criteria.map((c) => ({
      criterionId: c.criterionId,
      title: `${c.title} — ${c.description}`,
      status: "partial" as const,
    }));
  }
  return [
    {
      criterionId: "SC-1",
      title: "핵심 정의와 개념의 목적을 내 말로 설명했나요?",
      status: "partial",
    },
    {
      criterionId: "SC-2",
      title: "작동 원리나 이유를 빠뜨리지 않고 연결했나요?",
      status: "partial",
    },
    {
      criterionId: "SC-3",
      title: "강의자료 원문 근거 또는 구체적 사례와 일치하나요?",
      status: "partial",
    },
  ];
}

export function updateAttemptSelfCheck(
  session: LearningSession,
  attemptId: string,
  items: NonNullable<Attempt["selfCheckItems"]>,
  note?: string,
): LearningSession {
  const nextAttempts = session.attempts.map((a) =>
    a.id === attemptId
      ? {
          ...a,
          selfCheckItems: items,
          selfCheckNote: note ?? a.selfCheckNote,
        }
      : a,
  );
  return {
    ...session,
    attempts: nextAttempts,
    updatedAt: now(),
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

function deriveFlowStatus(
  ev: Evaluation,
  phase: Phase,
  learningMode: LearningMode,
): DemoFlowStatus {
  if (ev.passed === null) return "REVIEW_REQUIRED";
  if (ev.passed === false) return "NEEDS_CORRECTION";
  if (learningMode === "quick_check") return "EXPLANATION_PASSED";
  if (phase === "TRANSFER") return "TRANSFER_PASSED";
  if (phase === "REVISE") return "REVISION_PASSED";
  return "EXPLANATION_PASSED";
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
  const learningMode: LearningMode = session.learningMode ?? "deep";

  // Phase 5: Self-explanation & Self-check flow for expanded curated concepts and user-authored concepts.
  // NEVER attaches fake AI evaluation scores or DB mock evaluations!
  if (isSelfCheckSession(session)) {
    const scope: RubricScope =
      step.rubricScope ??
      (learningMode === "quick_check"
        ? "quick_check"
        : step.phase === "TRANSFER"
          ? "transfer"
          : "full_explanation");
    const selfCheckAttempt: Attempt = {
      id: attemptId,
      stepIndex: session.stepIndex,
      round,
      phase: step.phase,
      questionId: step.questionId,
      rubricId: step.rubricId,
      rubricScope: scope,
      targetCriterionIds: step.targetCriterionIds,
      question: step.question,
      answer: trimmedAnswer,
      evaluatedAnswer: trimmedAnswer,
      isSampleAnswer: false,
      usedSampleAnswer: false,
      evaluationSource: "self_check",
      verificationStatus: "self_checked",
      selfScore,
      assisted: session.hintLevel > 0,
      hintCount: session.hintLevel,
      submittedAt: now(),
      selfCheckItems: defaultSelfCheckItemsForConcept(session.conceptId),
      selfCheckNote: "",
      userEvaluation: null,
      demoEvaluation: undefined,
      evaluation: null,
    };
    const nextAttempts = [...session.attempts, selfCheckAttempt];
    const nextSession: LearningSession = {
      ...session,
      draft: answer,
      selfScore,
      attempts: nextAttempts,
      status: "SHOWING_RESULT",
      learningStatus: session.learningStatus ?? "NOT_STARTED",
      demoFlowStatus: session.demoFlowStatus ?? "NOT_STARTED",
      updatedAt: now(),
    };
    return {
      ...nextSession,
      learningVerificationStatus: deriveSessionVerificationStatus(
        nextSession,
        nextAttempts,
      ),
    };
  }

  const isLive = Boolean(liveEvaluation && liveEvaluation.origin === "live");
  const matchesStepSampleText =
    Boolean(step.sampleAnswer?.trim()) &&
    trimmedAnswer === step.sampleAnswer!.trim();
  const isExactSample = !isLive && matchesStepSampleText;
  // FIX-01: Track sample usage independently of evaluation source.
  // Even if edited after auto-fill in Mock and switched to Live, draftUsedSampleAnswer remains true.
  const usedSampleAnswer =
    Boolean(session.draftUsedSampleAnswer) || matchesStepSampleText;
  const evaluationSource: EvaluationSource = isLive
    ? "live_user"
    : isExactSample
      ? "mock_sample"
      : "mock_free_ungraded";

  const scope: RubricScope =
    step.rubricScope ??
    (learningMode === "quick_check"
      ? "quick_check"
      : step.phase === "TRANSFER"
        ? "transfer"
        : "full_explanation");

  let userEvaluation: LiveEvaluation | null = null;
  let demoEvaluation: MockEvaluation | undefined;
  let effectiveEvaluation: Evaluation | null = null;
  let verificationStatus: VerificationStatus;

  if (isLive && liveEvaluation && liveEvaluation.origin === "live") {
    userEvaluation = {
      ...liveEvaluation,
      id: `${attemptId}-evaluation`,
      rubricId: liveEvaluation.rubricId ?? step.rubricId,
      rubricScope: liveEvaluation.rubricScope ?? scope,
    };
    effectiveEvaluation = userEvaluation;
    verificationStatus =
      userEvaluation.passed === null ? "hold" : "verified_live";
  } else {
    const simulated = evaluationFor(
      step.evaluationKey,
      attemptId,
      session.conceptId,
      step.sampleAnswer,
      step.rubricId,
    );
    demoEvaluation = {
      ...simulated,
      origin: "mock",
      rubricId: simulated.rubricId ?? step.rubricId,
      rubricScope: simulated.rubricScope ?? scope,
    };
    if (isExactSample) {
      effectiveEvaluation = demoEvaluation;
      verificationStatus =
        demoEvaluation.passed === null ? "hold" : "demo_simulated";
    } else {
      // Ungraded free input: NEVER attach demo evaluation as userEvaluation or effective evaluation.
      effectiveEvaluation = null;
      verificationStatus = "ungraded_free";
    }
  }

  const flowEval = effectiveEvaluation ?? demoEvaluation!;

  const attempt: Attempt = {
    id: attemptId,
    stepIndex: session.stepIndex,
    round,
    phase: step.phase,
    questionId: step.questionId,
    rubricId: step.rubricId ?? flowEval.rubricId,
    rubricScope: scope,
    targetCriterionIds: step.targetCriterionIds,
    question: step.question,
    answer: trimmedAnswer,
    evaluatedAnswer: isLive
      ? trimmedAnswer
      : isExactSample
        ? (step.sampleAnswer ?? "")
        : "",
    demoSampleAnswer: isLive ? undefined : (step.sampleAnswer ?? ""),
    isSampleAnswer: isExactSample,
    usedSampleAnswer,
    evaluationSource,
    verificationStatus,
    selfScore,
    assisted: session.hintLevel > 0,
    hintCount: session.hintLevel,
    submittedAt: now(),
    userEvaluation,
    demoEvaluation,
    evaluation: effectiveEvaluation,
  };

  const nextDemoFlowStatus = deriveFlowStatus(flowEval, step.phase, learningMode);
  const nextLearningStatus: DemoFlowStatus =
    evaluationSource === "mock_free_ungraded"
      ? (session.learningStatus ?? "NOT_STARTED")
      : deriveFlowStatus(effectiveEvaluation!, step.phase, learningMode);

  const nextAttempts = [...session.attempts, attempt];
  const nextStatus: LearningSession["status"] =
    flowEval.passed === null ? "REVIEW_REQUIRED" : "SHOWING_RESULT";
  const draftSession: LearningSession = {
    ...session,
    draft: answer,
    selfScore,
    attempts: nextAttempts,
    status: nextStatus,
    learningStatus: nextLearningStatus,
    demoFlowStatus: nextDemoFlowStatus,
    updatedAt: now(),
  };

  return {
    ...draftSession,
    learningVerificationStatus: deriveSessionVerificationStatus(
      draftSession,
      nextAttempts,
    ),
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
  const latest = latestAttemptForCurrentStep(session);
  const current = currentStep(session);

  if (isSelfCheckSession(session)) {
    const steps = buildSelfCheckSteps(session);
    if (session.learningMode === "quick_check") {
      return {
        kind: "COMPLETE",
        nextStepIndex: Math.max(1, session.stepIndex + 1),
        nextPhase: null,
      };
    }
    const needsRevision = Boolean(
      latest &&
        getAttemptSource(latest) === "self_check" &&
        latest.selfCheckItems?.some((item) => item.status === "needs_review"),
    );
    if (current?.phase === "EXPLAIN" && needsRevision) {
      const reviseIndex = steps.findIndex((s) => s.phase === "REVISE");
      if (reviseIndex >= 0) {
        return {
          kind: "ADVANCE",
          nextStepIndex: reviseIndex,
          nextPhase: "REVISE",
        };
      }
    }
    if (current?.phase === "EXPLAIN" && !needsRevision) {
      const transferIndex = steps.findIndex((s) => s.phase === "TRANSFER");
      if (transferIndex >= 0) {
        return {
          kind: "ADVANCE",
          nextStepIndex: transferIndex,
          nextPhase: "TRANSFER",
        };
      }
      return {
        kind: "COMPLETE",
        nextStepIndex: steps.length,
        nextPhase: null,
      };
    }
    const nextIdx = session.stepIndex + 1;
    if (nextIdx < steps.length) {
      return {
        kind: "ADVANCE",
        nextStepIndex: nextIdx,
        nextPhase: steps[nextIdx].phase,
      };
    }
    return {
      kind: "COMPLETE",
      nextStepIndex: steps.length,
      nextPhase: null,
    };
  }

  const scenario = getScenario(session.scenarioId);
  const flowEval = latest ? getFlowEvaluation(latest) : null;
  const nextAction = flowEval?.nextAction;

  if (nextAction === "REQUEST_REVIEW" || flowEval?.passed === null) {
    throw new Error("판정 보류 상태에서는 다음 단계로 이동할 수 없습니다.");
  }

  if (session.learningMode === "quick_check") {
    return {
      kind: "COMPLETE",
      nextStepIndex: Math.max(1, session.stepIndex + 1),
      nextPhase: null,
    };
  }

  if (
    session.learningMode === "review" &&
    current?.rubricScope === "targeted_review"
  ) {
    if (nextAction === "REVISE") {
      return {
        kind: "RETRY_SAME_STEP",
        nextStepIndex: session.stepIndex,
        nextPhase: current.phase,
      };
    }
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
    const completedSession: LearningSession = {
      ...session,
      stepIndex: transition.nextStepIndex,
      stepRound: 0,
      status: "COMPLETED",
      hintLevel: 0,
      draft: "",
      draftUsedSampleAnswer: false,
      selfScore: null,
      updatedAt: now(),
    };
    return {
      ...completedSession,
      learningVerificationStatus: deriveSessionVerificationStatus(
        completedSession,
        completedSession.attempts,
      ),
    };
  }

  if (transition.kind === "RETRY_SAME_STEP") {
    return {
      ...session,
      stepIndex: transition.nextStepIndex,
      stepRound: (session.stepRound ?? 0) + 1,
      status: "WAITING_INPUT",
      draft: "",
      draftUsedSampleAnswer: false,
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
    draftUsedSampleAnswer: false,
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

export function buildSelfCheckSteps(session: LearningSession): ScenarioStep[] {
  const spec = getCuratedConceptSpec(session.conceptId);
  const concept = resolveConcept(session.conceptId, undefined, {
    title: session.conceptTitleSnapshot,
    course: session.subjectTitleSnapshot,
    subjectId: session.subjectId,
  });

  if (session.learningMode === "quick_check") {
    const q =
      session.customQuestionText ||
      spec?.quickQuestion ||
      concept.quickQuestion ||
      buildTemplateQuestionDraft(concept.title, "real_case");
    return [
      {
        questionId: session.customQuestionId ?? `${session.conceptId}-quick-Q1`,
        rubricId: spec ? `${spec.id}-explain` : `${session.conceptId}-self-check`,
        rubricScope: "quick_check",
        targetCriterionIds:
          expandedRubrics[session.conceptId]?.criteria.map(
            (c) => c.criterionId,
          ) ?? [],
        phase: "EXPLAIN",
        question: q,
        evaluationKey: "self_check",
      },
    ];
  }

  const explainQ =
    session.customQuestionText ||
    spec?.explainQuestion ||
    concept.explainQuestion ||
    buildTemplateQuestionDraft(concept.title, "definition");
  const reviseQ = `방금 확인한 근거 자료와 자기점검에서 부족하다고 표시한 항목을 보완해 '${concept.title}'을(를) 자신의 말로 다시 설명해 주세요.`;
  const transferQ =
    session.customTransferQuestionText ||
    spec?.transferQuestion ||
    concept.transferQuestion;

  const steps: ScenarioStep[] = [
    {
      questionId: session.customQuestionId ?? `${session.conceptId}-explain-Q1`,
      rubricId: spec ? `${spec.id}-explain` : `${session.conceptId}-self-check`,
      rubricScope: "full_explanation",
      targetCriterionIds:
        expandedRubrics[session.conceptId]?.criteria.map(
          (c) => c.criterionId,
        ) ?? [],
      phase: "EXPLAIN",
      question: explainQ,
      evaluationKey: "self_check",
      nextPhase: "REVISE",
    },
    {
      questionId: `${session.conceptId}-revise-Q1`,
      rubricId: spec ? `${spec.id}-explain` : `${session.conceptId}-self-check`,
      rubricScope: "full_explanation",
      targetCriterionIds:
        expandedRubrics[session.conceptId]?.criteria.map(
          (c) => c.criterionId,
        ) ?? [],
      phase: "REVISE",
      question: reviseQ,
      evaluationKey: "self_check",
      nextPhase: transferQ ? "TRANSFER" : undefined,
    },
  ];

  if (transferQ) {
    steps.push({
      questionId: `${session.conceptId}-transfer-Q1`,
      rubricId: spec ? `${spec.id}-explain` : `${session.conceptId}-self-check`,
      rubricScope: "transfer",
      targetCriterionIds:
        expandedRubrics[session.conceptId]?.criteria.map(
          (c) => c.criterionId,
        ) ?? [],
      phase: "TRANSFER",
      question: transferQ,
      evaluationKey: "self_check",
    });
  }

  return steps;
}

export function totalStepsForSession(session: LearningSession): number {
  if (isSelfCheckSession(session)) {
    return buildSelfCheckSteps(session).length;
  }
  const learningMode = session.learningMode ?? "deep";
  if (learningMode === "quick_check") return 1;
  const step = currentStep(session);
  if (learningMode === "review" && step?.rubricScope === "targeted_review") {
    return 1;
  }
  return getScenario(session.scenarioId).steps.length;
}

export function currentStep(session: LearningSession): ScenarioStep | undefined {
  if (isSelfCheckSession(session)) {
    return buildSelfCheckSteps(session)[session.stepIndex];
  }
  const step = getScenario(session.scenarioId).steps[session.stepIndex];
  if (!step) return undefined;
  if (
    session.learningMode === "quick_check" &&
    session.stepIndex === 0 &&
    step.phase === "EXPLAIN"
  ) {
    const quickStep = quickCheckStepFor(session.conceptId, session.scenarioId);
    if (quickStep) return quickStep;
  }
  if (
    session.learningMode === "review" &&
    session.stepIndex === 0 &&
    (session.reviewQuestionId ||
      (session.reviewTargetCriterionIds &&
        session.reviewTargetCriterionIds.length > 0))
  ) {
    const reviewQuestion =
      (session.reviewQuestionId
        ? getReviewQuestionById(session.reviewQuestionId)
        : undefined) ??
      selectReviewQuestionForCriteria(
        session.conceptId,
        session.reviewTargetCriterionIds ?? [],
      );
    if (reviewQuestion) {
      const targetIds = new Set(reviewQuestion.targetCriterionIds);
      for (const reqId of session.reviewTargetCriterionIds ?? []) {
        if (
          reviewQuestion.targetCriterionIds.includes(
            canonicalCriterionId(reqId),
          )
        ) {
          targetIds.add(reqId);
        }
      }
      return {
        questionId: reviewQuestion.id,
        rubricId: reviewQuestion.rubricId,
        rubricScope: "targeted_review",
        targetCriterionIds: [...targetIds],
        phase: "EXPLAIN",
        question: reviewQuestion.question,
        sampleAnswer: reviewQuestion.sampleAnswer,
        evaluationKey: reviewQuestion.evaluationKey ?? "review_pass",
      };
    }
  }
  return step;
}
