import { initialState } from "./scenarioEngine";
import { scenarios } from "./data/catalog";
import { isDbDemoConcept } from "./services/workspaceService";
import {
  deriveSessionVerificationStatus,
  getAttemptSource,
  getEffectiveEvaluation,
} from "./features/evaluationSource";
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
  RubricScope,
  VerificationStatus,
} from "./types";

const KEY = "explain-it-demo-v1";
const BACKUP_KEY = "explain-it-demo-v1-backup";

let lastValidRaw: string | null = null;

function isValidEvalObject(ev: unknown): ev is Evaluation {
  if (!ev || typeof ev !== "object") return false;
  const obj = ev as Partial<Evaluation>;
  return (
    Array.isArray(obj.judgments) &&
    [null, true, false].includes(obj.passed as boolean | null) &&
    (obj.total === null ||
      (typeof obj.total === "number" && Number.isFinite(obj.total)))
  );
}

function hasConflictingSourceMetadata(attempt: Partial<Attempt>): boolean {
  const declared = attempt.evaluationSource;
  if (!declared) return false;
  const evalOrigin = attempt.evaluation?.origin;
  const userOrigin = attempt.userEvaluation?.origin;

  if (declared === "live_user" || declared === "local_ai_user") {
    if (attempt.isSampleAnswer === true) return true;
    if (
      attempt.verificationStatus &&
      ["ungraded_free", "demo_simulated", "legacy_unverified"].includes(
        attempt.verificationStatus,
      )
    ) {
      return true;
    }
    if (attempt.evaluation && evalOrigin !== "live") return true;
    if (attempt.userEvaluation && userOrigin !== "live") return true;
    if (!attempt.userEvaluation && evalOrigin !== "live") return true;
  }

  if (declared === "mock_sample") {
    if (attempt.isSampleAnswer === false) return true;
    if (attempt.userEvaluation !== null && attempt.userEvaluation !== undefined) {
      return true;
    }
    if (evalOrigin === "live") return true;
    if (
      attempt.verificationStatus &&
      ["verified_live", "verified_local_ai", "ungraded_free", "legacy_unverified"].includes(
        attempt.verificationStatus,
      )
    ) {
      return true;
    }
  }

  if (declared === "mock_free_ungraded") {
    if (attempt.userEvaluation !== null && attempt.userEvaluation !== undefined) {
      return true;
    }
    if (evalOrigin === "live") return true;
    if (
      attempt.verificationStatus === "verified_live" ||
      attempt.verificationStatus === "verified_local_ai"
    ) {
      return true;
    }
  }

  return false;
}

function inferEvaluationSource(
  attempt: Partial<Attempt>,
  legacyVersion: number,
  sampleAnswer?: string,
): EvaluationSource {
  if (hasConflictingSourceMetadata(attempt)) {
    return "legacy_unverified";
  }

  if (
    attempt.evaluationSource &&
    [
      "live_user",
      "local_ai_user",
      "mock_sample",
      "mock_free_ungraded",
      "self_check",
      "legacy_unverified",
    ].includes(attempt.evaluationSource)
  ) {
    return attempt.evaluationSource;
  }

  // Legacy v1/v2 without explicit evaluationSource: be conservative.
  const rawEval = attempt.userEvaluation ?? attempt.evaluation;
  if (rawEval?.origin === "live" && attempt.isSampleAnswer !== true) {
    return "live_user";
  }
  if (
    sampleAnswer &&
    typeof attempt.answer === "string" &&
    attempt.answer.trim() === sampleAnswer.trim()
  ) {
    return "mock_sample";
  }
  if (legacyVersion === 1 && attempt.isSampleAnswer === undefined) {
    return "legacy_unverified";
  }
  if (attempt.isSampleAnswer === true) {
    return "mock_sample";
  }
  if (attempt.isSampleAnswer === false) {
    return "mock_free_ungraded";
  }
  return "legacy_unverified";
}

function inferRubricScope(
  attempt: Partial<Attempt>,
  learningMode: LearningMode,
): RubricScope {
  if (
    attempt.rubricScope &&
    ["quick_check", "full_explanation", "transfer", "targeted_review"].includes(
      attempt.rubricScope,
    )
  ) {
    return attempt.rubricScope;
  }
  const rubricId = attempt.rubricId ?? attempt.evaluation?.rubricId ?? "";
  if (rubricId.includes("quick")) return "quick_check";
  if (rubricId.includes("review")) return "targeted_review";
  if (attempt.phase === "TRANSFER" || rubricId.includes("transfer")) {
    return "transfer";
  }
  if (learningMode === "quick_check" && attempt.stepIndex === 0) {
    return "quick_check";
  }
  return "full_explanation";
}

function migrateAttemptToV4(
  rawAttempt: Attempt,
  legacyVersion: number,
  session: LearningSession,
): Attempt {
  const step = scenarios.find((s) => s.id === session.scenarioId)?.steps[
    rawAttempt.stepIndex
  ];
  const learningMode: LearningMode = session.learningMode ?? "deep";
  let source = inferEvaluationSource(rawAttempt, legacyVersion, step?.sampleAnswer);
  const scope = inferRubricScope(rawAttempt, learningMode);

  const rawLiveEval: LiveEvaluation | null =
    rawAttempt.userEvaluation?.origin === "live"
      ? rawAttempt.userEvaluation
      : rawAttempt.evaluation?.origin === "live"
        ? (rawAttempt.evaluation as LiveEvaluation)
        : null;

  const rawMockEval: MockEvaluation | undefined =
    rawAttempt.demoEvaluation &&
    (rawAttempt.demoEvaluation as Evaluation).origin !== "live"
      ? { ...rawAttempt.demoEvaluation, origin: "mock" }
      : rawAttempt.evaluation && rawAttempt.evaluation.origin !== "live"
        ? { ...(rawAttempt.evaluation as MockEvaluation), origin: "mock" }
        : undefined;

  if ((source === "live_user" || source === "local_ai_user") && !rawLiveEval) {
    source = "legacy_unverified";
  }
  if (source === "mock_sample" && !rawMockEval) {
    source = "legacy_unverified";
  }

  let userEvaluation: LiveEvaluation | null = null;
  let demoEvaluation: MockEvaluation | undefined;
  let effectiveEvaluation: Evaluation | null = null;
  let verificationStatus: VerificationStatus;
  let evaluatedAnswer: string;
  let demoSampleAnswer: string | undefined;
  let isSampleAnswer: boolean;

  if ((source === "live_user" || source === "local_ai_user") && rawLiveEval) {
    userEvaluation = rawLiveEval;
    demoEvaluation = undefined;
    effectiveEvaluation = rawLiveEval;
    verificationStatus =
      rawLiveEval.passed === null
        ? "hold"
        : source === "local_ai_user"
          ? "verified_local_ai"
          : "verified_live";
    evaluatedAnswer = rawAttempt.evaluatedAnswer || rawAttempt.answer;
    demoSampleAnswer = undefined;
    isSampleAnswer = false;
  } else if (source === "mock_sample" && rawMockEval) {
    userEvaluation = null;
    demoEvaluation = rawMockEval;
    effectiveEvaluation = rawMockEval;
    verificationStatus =
      rawMockEval.passed === null ? "hold" : "demo_simulated";
    evaluatedAnswer = rawAttempt.evaluatedAnswer || step?.sampleAnswer || "";
    demoSampleAnswer =
      rawAttempt.demoSampleAnswer ||
      rawAttempt.evaluatedAnswer ||
      step?.sampleAnswer ||
      "";
    isSampleAnswer = true;
  } else if (source === "self_check") {
    userEvaluation = null;
    demoEvaluation = undefined;
    effectiveEvaluation = null;
    verificationStatus = "self_checked";
    evaluatedAnswer = rawAttempt.answer;
    demoSampleAnswer = undefined;
    isSampleAnswer = false;
  } else {
    // mock_free_ungraded or legacy_unverified: strictly isolate reference demoEvaluation from effective evaluation!
    userEvaluation = null;
    demoEvaluation = rawMockEval;
    effectiveEvaluation = null;
    verificationStatus =
      source === "legacy_unverified" ? "legacy_unverified" : "ungraded_free";
    demoSampleAnswer =
      rawAttempt.demoSampleAnswer ||
      rawAttempt.evaluatedAnswer ||
      step?.sampleAnswer ||
      "";
    evaluatedAnswer = "";
    isSampleAnswer = false;
  }

  // Task 13 (LEARN-11): Conservative migration of legacy pre-v5 self_check `partial` defaults.
  // Because v3.0 initialized items to `partial`, we cannot tell whether the user explicitly chose `partial`
  // or left the default untouched; preserve original items & answer while flagging `legacyDefaultUncertain`.
  let migratedSelfCheckItems = rawAttempt.selfCheckItems;
  let selfCheckCompleted = rawAttempt.selfCheckCompleted;
  if (source === "self_check" && Array.isArray(rawAttempt.selfCheckItems)) {
    const isPreV5 = legacyVersion < 5 && rawAttempt.selfCheckCompleted === undefined;
    migratedSelfCheckItems = rawAttempt.selfCheckItems.map((item) => {
      const legacyUncertain =
        isPreV5 && item.status === "partial"
          ? true
          : Boolean(item.legacyDefaultUncertain);
      return {
        ...item,
        required: item.required ?? true,
        legacyDefaultUncertain: legacyUncertain,
      };
    });
    if (isPreV5) {
      const hasUncertain = migratedSelfCheckItems.some(
        (i) => i.legacyDefaultUncertain || i.status === "unchecked",
      );
      selfCheckCompleted = !hasUncertain;
    }
  }

  return {
    ...rawAttempt,
    conceptId: rawAttempt.conceptId ?? session.conceptId,
    questionId: rawAttempt.questionId ?? step?.questionId,
    rubricId: rawAttempt.rubricId ?? step?.rubricId,
    rubricScope: scope,
    questionSnapshot: rawAttempt.questionSnapshot ?? {
      questionId: rawAttempt.questionId ?? step?.questionId,
      questionText: rawAttempt.question,
      rubricId: rawAttempt.rubricId ?? step?.rubricId,
      rubricScope: scope,
      rubricVersion: effectiveEvaluation?.rubricVersion ?? demoEvaluation?.rubricVersion,
    },
    evaluatedAnswer,
    demoSampleAnswer,
    isSampleAnswer,
    usedSampleAnswer: Boolean(rawAttempt.usedSampleAnswer ?? isSampleAnswer),
    evaluationSource: source,
    verificationStatus,
    hintCount: rawAttempt.hintCount ?? (rawAttempt.assisted ? 1 : 0),
    ...(migratedSelfCheckItems !== undefined
      ? {
          selfCheckItems: migratedSelfCheckItems,
          selfCheckCompleted,
        }
      : {}),
    userEvaluation,
    demoEvaluation,
    evaluation: effectiveEvaluation,
  };
}

function deriveSessionDemoFlowStatus(session: LearningSession): DemoFlowStatus {
  if (session.demoFlowStatus) return session.demoFlowStatus;
  if (session.learningStatus) return session.learningStatus;
  if (session.status === "REVIEW_REQUIRED") return "REVIEW_REQUIRED";
  if (session.status === "COMPLETED") {
    return session.learningMode === "quick_check"
      ? "EXPLANATION_PASSED"
      : "TRANSFER_PASSED";
  }
  return "NOT_STARTED";
}

function deriveSessionLearningStatus(
  session: LearningSession,
  attempts: Attempt[],
): DemoFlowStatus {
  const evaluatedAttempts = attempts.filter((a) => {
    const src = getAttemptSource(a);
    return src === "live_user" || src === "local_ai_user" || src === "mock_sample";
  });
  if (evaluatedAttempts.length === 0) return "NOT_STARTED";
  const last = evaluatedAttempts.at(-1)!;
  const ev = getEffectiveEvaluation(last);
  if (!ev) return "NOT_STARTED";
  if (ev.passed === null) return "REVIEW_REQUIRED";
  if (ev.passed === false) return "NEEDS_CORRECTION";
  if (session.learningMode === "quick_check") return "EXPLANATION_PASSED";
  if (last.phase === "TRANSFER") return "TRANSFER_PASSED";
  if (last.phase === "REVISE") return "REVISION_PASSED";
  return "EXPLANATION_PASSED";
}

function parseState(raw: string | null): DemoState | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as DemoState & { version: number };
    const validScenario = (id: unknown) =>
      typeof id === "string" && scenarios.some((s) => s.id === id);
    const validConcept = (id: unknown) =>
      typeof id === "string" && id.trim().length > 0;
    const validScore = (score: unknown) =>
      score === null ||
      (typeof score === "number" &&
        Number.isFinite(score) &&
        score >= 0 &&
        score <= 100);
    const validLearningMode = (mode: unknown): mode is LearningMode =>
      mode === undefined ||
      ["quick_check", "deep", "review"].includes(String(mode));

    const validAttempt = (
      attempt: DemoState["sessions"][number]["attempts"][number],
    ) => {
      if (
        !attempt ||
        typeof attempt.id !== "string" ||
        !Number.isInteger(attempt.stepIndex) ||
        attempt.stepIndex < 0 ||
        (attempt.round !== undefined &&
          (!Number.isInteger(attempt.round) || attempt.round < 0)) ||
        !["EXPLAIN", "REVISE", "TRANSFER"].includes(attempt.phase) ||
        typeof attempt.question !== "string" ||
        typeof attempt.answer !== "string" ||
        !validScore(attempt.selfScore)
      ) {
        return false;
      }

      if (value.version < 4) {
        return isValidEvalObject(attempt.evaluation);
      }

      // v4+ validation: allow evaluation === null ONLY for ungraded/self_check/legacy sources
      const src = attempt.evaluationSource;
      if (
        src === "mock_free_ungraded" ||
        src === "legacy_unverified" ||
        src === "self_check"
      ) {
        if (attempt.evaluation !== null && !isValidEvalObject(attempt.evaluation)) {
          return false;
        }
        if (
          attempt.demoEvaluation !== undefined &&
          !isValidEvalObject(attempt.demoEvaluation)
        ) {
          return false;
        }
        return true;
      }
      if (src === "live_user" || src === "local_ai_user") {
        return (
          isValidEvalObject(attempt.userEvaluation ?? attempt.evaluation) &&
          (attempt.evaluation === null || isValidEvalObject(attempt.evaluation))
        );
      }
      if (src === "mock_sample") {
        return isValidEvalObject(attempt.demoEvaluation ?? attempt.evaluation);
      }
      return isValidEvalObject(attempt.evaluation);
    };

    const validSession = (s: DemoState["sessions"][number]) =>
      s &&
      typeof s.id === "string" &&
      validScenario(s.scenarioId) &&
      validConcept(s.conceptId) &&
      validLearningMode(s.learningMode) &&
      Number.isInteger(s.stepIndex) &&
      s.stepIndex >= 0 &&
      s.stepIndex <=
        Math.max(
          3,
          scenarios.find((item) => item.id === s.scenarioId)!.steps.length,
        ) &&
      (s.stepRound === undefined ||
        (Number.isInteger(s.stepRound) && s.stepRound >= 0)) &&
      [
        "WAITING_INPUT",
        "SHOWING_RESULT",
        "REVIEW_REQUIRED",
        "COMPLETED",
        "PAUSED",
      ].includes(s.status) &&
      typeof s.draft === "string" &&
      validScore(s.selfScore) &&
      Number.isInteger(s.hintLevel) &&
      s.hintLevel >= 0 &&
      s.hintLevel <= 3 &&
      Array.isArray(s.attempts) &&
      s.attempts.every(validAttempt);

    if (
      ![1, 2, 3, 4, 5].includes(value.version) ||
      !Array.isArray(value.sessions) ||
      !validScenario(value.selectedScenarioId) ||
      !validConcept(value.selectedConceptId) ||
      !value.sessions.every(validSession)
    ) {
      return null;
    }

    if (
      value.activeSessionId !== null &&
      !value.sessions.some((s) => s.id === value.activeSessionId)
    ) {
      value.activeSessionId = null;
    }

    // Always normalize through idempotent v4 migration so v1/v2/v3 AND any inconsistent v4 metadata are safely normalized.
    const migratedSessions: LearningSession[] = value.sessions.map((session) => {
      const migratedAttempts = session.attempts.map((attempt) =>
        migrateAttemptToV4(attempt, value.version, session),
      );
      const demoFlowStatus = deriveSessionDemoFlowStatus(session);
      const learningStatus = deriveSessionLearningStatus(
        session,
        migratedAttempts,
      );
      const learningVerificationStatus = deriveSessionVerificationStatus(
        session,
        migratedAttempts,
      );
      return {
        ...session,
        learningMode: session.learningMode ?? "deep",
        mode: session.mode ?? ("free" as const),
        origin: session.origin ?? ("user" as const),
        draftUsedSampleAnswer: Boolean(session.draftUsedSampleAnswer),
        demoFlowStatus,
        learningStatus,
        learningVerificationStatus,
        attempts: migratedAttempts,
      };
    });

    return {
      ...value,
      version: 5,
      sessions: migratedSessions,
    };
  } catch {
    return null;
  }
}

export function readState(): DemoState {
  try {
    const primaryRaw = localStorage.getItem(KEY);
    const primary = parseState(primaryRaw);
    if (primary) {
      lastValidRaw = primaryRaw;
    }
    const value = primary ?? parseState(localStorage.getItem(BACKUP_KEY));
    if (!value) return initialState();
    if (!isDbDemoConcept(value.selectedConceptId)) {
      return value;
    }
    const scenarioConcept = scenarios.find(
      (item) => item.id === value.selectedScenarioId,
    )!.conceptId;
    return value.selectedConceptId === scenarioConcept
      ? value
      : { ...value, selectedConceptId: scenarioConcept };
  } catch {
    return initialState();
  }
}

export interface WriteStateOptions {
  skipBackup?: boolean;
}

export function writeState(
  state: DemoState,
  options: WriteStateOptions = {},
): void {
  const serialized = JSON.stringify(state);
  try {
    if (!options.skipBackup) {
      const previous = localStorage.getItem(KEY);
      if (
        previous &&
        (previous === lastValidRaw || parseState(previous) !== null)
      ) {
        try {
          localStorage.setItem(BACKUP_KEY, previous);
        } catch {
          // Best-effort backup: never block primary state write if backup exceeds quota.
        }
      }
    }
    localStorage.setItem(KEY, serialized);
    lastValidRaw = serialized;
  } catch {
    try {
      localStorage.removeItem(BACKUP_KEY);
      localStorage.setItem(KEY, serialized);
      lastValidRaw = serialized;
    } catch {
      throw new Error(
        "브라우저 저장 공간이 부족하거나 저장이 차단되었습니다.",
      );
    }
  }
}

export function clearState(): void {
  lastValidRaw = null;
  try {
    localStorage.removeItem(KEY);
    localStorage.removeItem(BACKUP_KEY);
  } catch {
    // Ignore storage access errors during explicit reset.
  }
}
