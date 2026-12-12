import { concepts as dbCatalogConcepts, getScenario, quickCheckStepFor } from "./data/catalog";
import { evaluationFor } from "./data/evaluations";
import {
  expandedRubrics,
  getCuratedConceptSpec,
  getCuratedQuestionForScope,
} from "./data/expandedContent";
import { sampleAnswerFor } from "./data/fixtures";
import {
  canonicalCriterionId,
  getReviewQuestionById,
  selectReviewQuestionForCriteria,
} from "./data/reviewQuestions";
import { rubrics, transferRubrics } from "./data/rubrics";
import {
  deriveSessionVerificationStatus,
  getAttemptSource,
  getFlowEvaluation,
} from "./features/evaluationSource";
import {
  buildDefaultUserSelfCheckCriteria,
  buildTemplateQuestionDraft,
  isDbDemoConcept,
  readWorkspaceState,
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
  SelfCheckItem,
  SessionStartContext,
  VerificationStatus,
} from "./types";

export const initialState = (): DemoState => ({
  version: 5,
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
  if (session.sessionEvaluationMode === "live_ai") {
    return false;
  }
  return (
    session.sessionEvaluationMode === "self_check" ||
    !isDbDemoConcept(session.conceptId)
  );
}

/**
 * Resolves per-question self-check items initialized strictly to `"unchecked"` (Tasks 13 & 14).
 * Priority:
 * 1. Matching user-authored custom question (`customQuestionId` or `(conceptId, scope)`)
 * 2. Matching curated expanded question (`quick_check` / `full_explanation` / `transfer`)
 * 3. Scope-aware default self-check criteria template
 */
export function defaultSelfCheckItemsForStep(
  conceptId: string,
  scope: RubricScope = "full_explanation",
  questionId?: string,
): SelfCheckItem[] {
  const ws = readWorkspaceState();
  const customQ =
    (questionId
      ? ws.customQuestions.find((q) => q.id === questionId)
      : undefined) ??
    ws.customQuestions.find(
      (q) => q.conceptId === conceptId && q.scope === scope,
    );

  if (customQ?.selfCheckCriteria && customQ.selfCheckCriteria.length > 0) {
    return customQ.selfCheckCriteria.map((c) => ({
      criterionId: c.id,
      title: c.description && c.description !== c.title ? `${c.title} — ${c.description}` : c.title,
      description: c.description,
      required: c.required,
      evidenceIds: [...c.evidenceIds],
      version: c.version,
      status: "unchecked" as const,
    }));
  }

  const curatedScope: RubricScope =
    scope === "targeted_review" ? "full_explanation" : scope;
  const curatedQ = getCuratedQuestionForScope(conceptId, curatedScope);
  if (curatedQ?.selfCheckCriteria && curatedQ.selfCheckCriteria.length > 0) {
    return curatedQ.selfCheckCriteria.map((c) => ({
      criterionId: c.id,
      title: `${c.title} — ${c.description}`,
      description: c.description,
      required: c.required,
      evidenceIds: [...c.evidenceIds],
      version: c.version,
      status: "unchecked" as const,
    }));
  }

  const concept = resolveConcept(conceptId, ws);
  const fallbackCriteria = buildDefaultUserSelfCheckCriteria(
    questionId ?? `${conceptId}-${scope}-Q1`,
    concept.title,
    scope,
    concept.linkedChunkIds ?? [],
    "USER-SC-R1",
  );
  return fallbackCriteria.map((c) => ({
    criterionId: c.id,
    title: `${c.title} — ${c.description}`,
    description: c.description,
    required: c.required,
    evidenceIds: [...c.evidenceIds],
    version: c.version,
    status: "unchecked" as const,
  }));
}

export function defaultSelfCheckItemsForConcept(
  conceptId: string,
): SelfCheckItem[] {
  return defaultSelfCheckItemsForStep(conceptId, "full_explanation");
}

export interface SelfCheckReadiness {
  ready: boolean;
  uncheckedRequiredCount: number;
  uncheckedTotalCount: number;
  hasCorrectionNeeded: boolean;
  hasLegacyUncertain: boolean;
  skipped: boolean;
}

/**
 * Evaluates self-check completion & correction need (Task 13).
 * - `unchecked` on any required item is NEVER considered understood/ready unless explicitly skipped.
 * - BOTH `partial` and `needs_review` require entering REVISE (correction).
 */
export function getSelfCheckReadiness(
  attempt: Attempt | undefined,
): SelfCheckReadiness {
  if (!attempt || getAttemptSource(attempt) !== "self_check") {
    return {
      ready: true,
      uncheckedRequiredCount: 0,
      uncheckedTotalCount: 0,
      hasCorrectionNeeded: false,
      hasLegacyUncertain: false,
      skipped: false,
    };
  }
  const items = attempt.selfCheckItems ?? [];
  const uncheckedTotalCount = items.filter(
    (item) => item.status === "unchecked",
  ).length;
  const uncheckedRequiredCount = items.filter(
    (item) => item.required !== false && item.status === "unchecked",
  ).length;
  const hasCorrectionNeeded = items.some(
    (item) => item.status === "partial" || item.status === "needs_review",
  );
  const hasLegacyUncertain = items.some((item) =>
    Boolean(item.legacyDefaultUncertain),
  );
  const skipped = Boolean(attempt.selfCheckSkipped);

  return {
    ready: uncheckedRequiredCount === 0 || skipped,
    uncheckedRequiredCount,
    uncheckedTotalCount,
    hasCorrectionNeeded,
    hasLegacyUncertain,
    skipped,
  };
}

export function updateAttemptSelfCheck(
  session: LearningSession,
  attemptId: string,
  items: SelfCheckItem[],
  note?: string,
): LearningSession {
  const normalizedItems: SelfCheckItem[] = items.map((item) => ({
    ...item,
    legacyDefaultUncertain:
      item.status === "unchecked" ? item.legacyDefaultUncertain : false,
  }));
  const allRequiredChecked = normalizedItems.every(
    (item) => item.required === false || item.status !== "unchecked",
  );
  const nextAttempts = session.attempts.map((a) =>
    a.id === attemptId
      ? {
          ...a,
          selfCheckItems: normalizedItems,
          selfCheckCompleted: allRequiredChecked,
          selfCheckSkipped: allRequiredChecked ? false : a.selfCheckSkipped,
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

export interface SubmitProvenance {
  evaluationSource?: "live_user" | "local_ai_user";
  provider?: "gemini" | "ollama";
  modelName?: string;
  modelDigest?: string;
  contractId?: string;
  contractVersion?: number;
  contractTrustLevel?: "static_db" | "auto_verified_from_pdf" | "user_reviewed_material";
  evaluatedQuestionText?: string;
  evaluatedQuestionId?: string;
  evidenceSnapshotId?: string;
  documentVersions?: Attempt["documentVersions"];
  policyVersion?: string;
  retrievalMode?: import("./types").RetrievalExecutionMode;
  evaluatedAt?: string;
  forceSelfCheck?: boolean;
}

export function submit(
  session: LearningSession,
  answer: string,
  selfScore: number | null,
  liveEvaluation?: Evaluation,
  provenance?: SubmitProvenance,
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

  // Phase 5: Self-explanation & Self-check flow for expanded curated concepts and user-authored concepts
  // unless a verified Local/Live AI evaluation was produced against a confirmed contract.
  if ((isSelfCheckSession(session) || provenance?.forceSelfCheck) && !liveEvaluation) {
    const scope: RubricScope =
      step.rubricScope ??
      (learningMode === "quick_check"
        ? "quick_check"
        : step.phase === "TRANSFER"
          ? "transfer"
          : "full_explanation");
    const selfCheckItems = defaultSelfCheckItemsForStep(
      session.conceptId,
      scope,
      step.questionId,
    );
    const criteriaVersion = selfCheckItems[0]?.version;
    const selfCheckAttempt: Attempt = {
      id: attemptId,
      conceptId: session.conceptId,
      stepIndex: session.stepIndex,
      round,
      phase: step.phase,
      questionId: step.questionId,
      rubricId: step.rubricId,
      rubricScope: scope,
      targetCriterionIds: selfCheckItems.map((i) => i.criterionId),
      question: step.question,
      questionSnapshot: {
        questionId: step.questionId,
        questionText: step.question,
        rubricId: step.rubricId,
        rubricScope: scope,
        criteriaVersion,
      },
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
      selfCheckItems,
      selfCheckCompleted: false,
      selfCheckSkipped: false,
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
    ? (provenance?.evaluationSource ?? "live_user")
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
      userEvaluation.passed === null
        ? "hold"
        : evaluationSource === "local_ai_user"
          ? "verified_local_ai"
          : "verified_live";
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

  const effectiveQuestionId =
    provenance?.evaluatedQuestionId ?? step.questionId;
  const effectiveQuestionText =
    provenance?.evaluatedQuestionText ?? step.question;

  const attempt: Attempt = {
    id: attemptId,
    conceptId: session.conceptId,
    stepIndex: session.stepIndex,
    round,
    phase: step.phase,
    questionId: effectiveQuestionId,
    rubricId: flowEval.rubricId ?? step.rubricId,
    rubricScope: scope,
    targetCriterionIds: step.targetCriterionIds,
    question: effectiveQuestionText,
    questionSnapshot: {
      questionId: effectiveQuestionId,
      questionText: effectiveQuestionText,
      rubricId: flowEval.rubricId ?? step.rubricId,
      rubricScope: scope,
      rubricVersion: flowEval.rubricVersion,
    },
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
    provider:
      isLive
        ? (provenance?.provider ??
          (evaluationSource === "local_ai_user" ? "ollama" : "gemini"))
        : "mock",
    modelName: provenance?.modelName,
    modelDigest: provenance?.modelDigest,
    contractId: provenance?.contractId,
    contractVersion: provenance?.contractVersion,
    contractTrustLevel: provenance?.contractTrustLevel,
    evidenceSnapshotId: provenance?.evidenceSnapshotId,
    documentVersions: provenance?.documentVersions?.map((reference) => ({ ...reference })),
    policyVersion: isLive ? (provenance?.policyVersion ?? "policy-v3.5") : undefined,
    retrievalMode: provenance?.retrievalMode,
    evaluatedAt: isLive ? (provenance?.evaluatedAt ?? now()) : undefined,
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
  kind: "COMPLETE" | "ADVANCE" | "RETRY_SAME_STEP" | "AWAIT_SELF_CHECK";
  nextStepIndex: number;
  nextPhase: Phase | null;
  uncheckedRequiredCount?: number;
}

/**
 * Returns the effective scenario steps for a non-self-check session.
 * Decouples normal Live AI deep learning for `isolation` (EXPLAIN -> REVISE -> TRANSFER)
 * from the preserved 1-step Mock DEMO-04 HOLD scenario (`hold`).
 */
export function effectiveScenarioSteps(session: LearningSession): ScenarioStep[] {
  const scenario = getScenario(session.scenarioId);
  const isStaticDbConcept = dbCatalogConcepts.some(
    (c) => c.id === session.conceptId,
  );

  // PDF concepts can include a separate transfer question supplied by the contract.
  const isUserPdfLocalAi =
    !isStaticDbConcept &&
    (session.sessionEvaluationMode === "live_ai" ||
      session.attempts.some((a) => getAttemptSource(a) === "local_ai_user"));
  if (isUserPdfLocalAi) {
    const explainQ =
      session.customQuestionText?.trim() ||
      `'${session.conceptTitleSnapshot ?? session.conceptId}'의 핵심 원리를 자신의 언어로 설명해 주세요.`;
    const transferQ = session.customTransferQuestionText?.trim();
    const steps: ScenarioStep[] = [
      {
        questionId: `${session.conceptId}-pdf-explain`,
        rubricId: `${session.conceptId}-pdf-rubric`,
        rubricScope: "full_explanation",
        targetCriterionIds: [],
        phase: "EXPLAIN",
        question: explainQ,
        sampleAnswer: "",
        evaluationKey: "misconception",
        nextPhase: "REVISE",
      },
      {
        questionId: `${session.conceptId}-pdf-revise`,
        rubricId: `${session.conceptId}-pdf-rubric`,
        rubricScope: "full_explanation",
        targetCriterionIds: [],
        phase: "REVISE",
        question:
          "앞선 AI 진단과 원문 근거를 바탕으로, 다르게 이해했거나 빠뜨린 핵심 개념을 보완해 다시 설명해 주세요.",
        sampleAnswer: "",
        evaluationKey: "revise_pass",
        nextPhase: transferQ ? "TRANSFER" : undefined,
      },
    ];
    if (transferQ) {
      steps.push({
        questionId: session.conceptId + "-pdf-transfer",
        rubricId: session.conceptId + "-pdf-rubric-transfer",
        rubricScope: "transfer",
        targetCriterionIds: [],
        phase: "TRANSFER",
        question: transferQ,
        sampleAnswer: "",
        evaluationKey: "transfer_pass",
      });
    }
    return steps;
  }

  const isIsolationLiveJourney =
    session.conceptId === "isolation" &&
    session.scenarioId === "hold" &&
    (session.sessionEvaluationMode === "live_ai" ||
      session.attempts.some((a) => {
        const src = getAttemptSource(a);
        return src === "live_user" || src === "local_ai_user";
      }));

  if (!isIsolationLiveJourney) {
    return scenario.steps;
  }

  const isoConcept = dbCatalogConcepts.find((c) => c.id === "isolation");
  const explainText =
    isoConcept?.explainQuestion ?? scenario.steps[0].question;
  const transferText =
    isoConcept?.transferQuestion ??
    "온라인 수강신청에서 정원이 1명 남은 강좌에 두 학생이 동시에 신청했습니다. 트랜잭션 격리성과 격리 수준 선택 시 고려 사항을 설명해 주세요.";
  return [
    {
      questionId: "isolation-explain-Q1",
      rubricId: "isolation-explain",
      rubricScope: "full_explanation",
      targetCriterionIds: rubrics.isolation.criteria.map((c) => c.criterionId),
      phase: "EXPLAIN",
      question: explainText,
      sampleAnswer: sampleAnswerFor("isolation", "hold", explainText),
      evaluationKey: "hold",
      nextPhase: "REVISE",
    },
    {
      questionId: "isolation-revise-Q1",
      rubricId: "isolation-explain",
      rubricScope: "full_explanation",
      targetCriterionIds: rubrics.isolation.criteria.map((c) => c.criterionId),
      phase: "REVISE",
      question:
        "이전 진단을 바탕으로 동시 예약 충돌과 트랜잭션 격리성, 격리 수준에 따른 차이를 다시 설명해 주세요.",
      sampleAnswer: sampleAnswerFor("isolation", "revise_pass", explainText),
      evaluationKey: "revise_pass",
      nextPhase: "TRANSFER",
    },
    {
      questionId: "isolation-transfer-Q1",
      rubricId: "isolation-transfer",
      rubricScope: "transfer",
      targetCriterionIds: transferRubrics.isolation.criteria.map(
        (c) => c.criterionId,
      ),
      phase: "TRANSFER",
      question: transferText,
      sampleAnswer: sampleAnswerFor("isolation", "transfer_pass", transferText),
      evaluationKey: "transfer_pass",
    },
  ];
}

export function resolveNextTransition(
  session: LearningSession,
): NextTransition {
  const latest = latestAttemptForCurrentStep(session);
  const current = currentStep(session);

  if (
    isSelfCheckSession(session) &&
    (!latest || getAttemptSource(latest) === "self_check")
  ) {
    const steps = buildSelfCheckSteps(session);
    const readiness = getSelfCheckReadiness(latest);
    if (!readiness.ready) {
      return {
        kind: "AWAIT_SELF_CHECK",
        nextStepIndex: session.stepIndex,
        nextPhase: current?.phase ?? null,
        uncheckedRequiredCount: readiness.uncheckedRequiredCount,
      };
    }

    if (session.learningMode === "quick_check") {
      return {
        kind: "COMPLETE",
        nextStepIndex: Math.max(1, session.stepIndex + 1),
        nextPhase: null,
      };
    }
    // Task 13: BOTH `partial` and `needs_review` route into REVISE!
    const needsRevision = readiness.hasCorrectionNeeded;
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

  const steps = effectiveScenarioSteps(session);
  const flowEval = latest ? getFlowEvaluation(latest) : null;
  const nextAction = flowEval?.nextAction;

  if (!flowEval || !nextAction) {
    throw new Error("현재 설명의 평가 결과를 확인할 수 없어요. 제출 상태를 다시 확인해 주세요.");
  }
  if (nextAction === "REQUEST_REVIEW" || flowEval.passed === null ||
      flowEval.decision === "HOLD" || flowEval.judgments.some((item) => item.verdict === "HOLD")) {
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
      nextStepIndex: steps.length,
      nextPhase: null,
    };
  }

  if (nextAction === "REVISE") {
    const nextStep = steps[session.stepIndex + 1];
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
    const immediateNext = steps[session.stepIndex + 1];
    if (immediateNext?.phase === "REVISE") {
      const transferIndex = steps.findIndex(
        (step, idx) => idx > session.stepIndex && step.phase === "TRANSFER",
      );
      if (transferIndex >= 0) {
        return {
          kind: "ADVANCE",
          nextStepIndex: transferIndex,
          nextPhase: steps[transferIndex].phase,
        };
      }
      // Passed EXPLAIN and no TRANSFER step follows -> complete cleanly to Before/After Result!
      return {
        kind: "COMPLETE",
        nextStepIndex: steps.length,
        nextPhase: null,
      };
    }
  }

  const nextIndex = session.stepIndex + 1;
  if (nextIndex < steps.length) {
    return {
      kind: "ADVANCE",
      nextStepIndex: nextIndex,
      nextPhase: steps[nextIndex].phase,
    };
  }
  return {
    kind: "COMPLETE",
    nextStepIndex: nextIndex,
    nextPhase: null,
  };
}

export function advance(
  session: LearningSession,
  options?: { skipSelfCheck?: boolean },
): LearningSession {
  if (session.status !== "SHOWING_RESULT")
    throw new Error("다음 단계로 이동할 수 없습니다.");

  let workingSession = session;
  let transition = resolveNextTransition(workingSession);

  if (transition.kind === "AWAIT_SELF_CHECK") {
    if (!options?.skipSelfCheck) {
      throw new Error(
        `필수 자기점검 항목 ${transition.uncheckedRequiredCount ?? 1}개를 먼저 선택해 주세요. 점검을 건너뛰려면 '건너뛰고 미완료로 기록'을 선택해야 합니다.`,
      );
    }
    // Explicitly record skipped self-check as incomplete (NEVER understood/passed!)
    const latest = latestAttemptForCurrentStep(workingSession);
    if (latest) {
      workingSession = {
        ...workingSession,
        attempts: workingSession.attempts.map((a) =>
          a.id === latest.id
            ? { ...a, selfCheckSkipped: true, selfCheckCompleted: false }
            : a,
        ),
      };
    }
    transition = resolveNextTransition(workingSession);
  }

  if (transition.kind === "COMPLETE") {
    const completedSession: LearningSession = {
      ...workingSession,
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
      ...workingSession,
      stepIndex: transition.nextStepIndex,
      stepRound: (workingSession.stepRound ?? 0) + 1,
      status: "WAITING_INPUT",
      draft: "",
      draftUsedSampleAnswer: false,
      selfScore: null,
      updatedAt: now(),
    };
  }

  return {
    ...workingSession,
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
  const ws = readWorkspaceState();
  const spec = getCuratedConceptSpec(session.conceptId);
  const concept = resolveConcept(session.conceptId, ws, {
    title: session.conceptTitleSnapshot,
    course: session.subjectTitleSnapshot,
    subjectId: session.subjectId,
  });

  const findQuestionFor = (scope: RubricScope) =>
    (session.customQuestionId
      ? ws.customQuestions.find(
          (q) => q.id === session.customQuestionId && q.scope === scope,
        )
      : undefined) ??
    ws.customQuestions.find(
      (q) => q.conceptId === session.conceptId && q.scope === scope,
    ) ??
    getCuratedQuestionForScope(session.conceptId, scope);

  if (session.learningMode === "quick_check") {
    const quickQObj = findQuestionFor("quick_check");
    const q =
      session.customQuestionText ||
      quickQObj?.question ||
      spec?.quickQuestion ||
      concept.quickQuestion ||
      buildTemplateQuestionDraft(concept.title, "real_case");
    return [
      {
        questionId:
          session.customQuestionId ??
          quickQObj?.id ??
          `${session.conceptId}-quick-Q1`,
        rubricId:
          quickQObj?.rubricId ??
          (spec ? `${spec.id}-quick_check` : `${session.conceptId}-self-quick_check`),
        rubricScope: "quick_check",
        targetCriterionIds: quickQObj?.targetCriterionIds ?? [],
        phase: "EXPLAIN",
        question: q,
        evaluationKey: "self_check",
      },
    ];
  }

  const explainQObj = findQuestionFor("full_explanation");
  const transferQObj = findQuestionFor("transfer");
  const explainQ =
    session.customQuestionText ||
    explainQObj?.question ||
    spec?.explainQuestion ||
    concept.explainQuestion ||
    buildTemplateQuestionDraft(concept.title, "definition");
  const reviseQ = `방금 확인한 근거 자료와 자기점검에서 보완이 필요하다고 표시한 항목을 중심으로 '${concept.title}'을(를) 자신의 말로 다시 설명해 주세요.`;
  const transferQ =
    session.customTransferQuestionText ||
    transferQObj?.question ||
    spec?.transferQuestion ||
    concept.transferQuestion;

  const steps: ScenarioStep[] = [
    {
      questionId:
        session.customQuestionId ??
        explainQObj?.id ??
        `${session.conceptId}-explain-Q1`,
      rubricId:
        explainQObj?.rubricId ??
        (spec ? `${spec.id}-explain` : `${session.conceptId}-self-full_explanation`),
      rubricScope: "full_explanation",
      targetCriterionIds:
        explainQObj?.targetCriterionIds ??
        expandedRubrics[session.conceptId]?.criteria.map(
          (c) => c.criterionId,
        ) ??
        [],
      phase: "EXPLAIN",
      question: explainQ,
      evaluationKey: "self_check",
      nextPhase: "REVISE",
    },
    {
      questionId: `${session.conceptId}-revise-Q1`,
      rubricId:
        explainQObj?.rubricId ??
        (spec ? `${spec.id}-explain` : `${session.conceptId}-self-full_explanation`),
      rubricScope: "full_explanation",
      targetCriterionIds:
        explainQObj?.targetCriterionIds ??
        expandedRubrics[session.conceptId]?.criteria.map(
          (c) => c.criterionId,
        ) ??
        [],
      phase: "REVISE",
      question: reviseQ,
      evaluationKey: "self_check",
      nextPhase: transferQ ? "TRANSFER" : undefined,
    },
  ];

  if (transferQ) {
    steps.push({
      questionId: transferQObj?.id ?? `${session.conceptId}-transfer-Q1`,
      rubricId:
        transferQObj?.rubricId ??
        (spec ? `${spec.id}-transfer` : `${session.conceptId}-self-transfer`),
      rubricScope: "transfer",
      targetCriterionIds: transferQObj?.targetCriterionIds ?? [],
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
  return effectiveScenarioSteps(session).length;
}

export function currentStep(session: LearningSession): ScenarioStep | undefined {
  if (isSelfCheckSession(session)) {
    return buildSelfCheckSteps(session)[session.stepIndex];
  }
  const step = effectiveScenarioSteps(session)[session.stepIndex];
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
