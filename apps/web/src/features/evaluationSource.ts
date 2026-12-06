import type {
  Attempt,
  DataFilter,
  Evaluation,
  EvaluationSource,
  LearningSession,
  LiveEvaluation,
  MockEvaluation,
  RubricScope,
  SessionSourceSummary,
} from "../types";

const VALID_SOURCES: EvaluationSource[] = [
  "live_user",
  "mock_sample",
  "mock_free_ungraded",
  "legacy_unverified",
];

function isLiveEvalObject(ev: Evaluation | null | undefined): ev is LiveEvaluation {
  return Boolean(ev && ev.origin === "live");
}

function isMockEvalObject(ev: Evaluation | null | undefined): ev is MockEvaluation {
  return Boolean(ev && ev.origin !== "live");
}

/**
 * Centralized, conservative evaluation source classifier for a single Attempt.
 * Never trusts a single field alone; conflicting metadata always degrades to `legacy_unverified`.
 */
export function getAttemptSource(attempt: Attempt): EvaluationSource {
  const declared = attempt.evaluationSource;
  if (!declared || !VALID_SOURCES.includes(declared)) {
    return "legacy_unverified";
  }

  const userEval = attempt.userEvaluation;
  const demoEval = attempt.demoEvaluation;
  const legacyEval = attempt.evaluation;

  if (declared === "legacy_unverified") {
    return "legacy_unverified";
  }

  if (declared === "live_user") {
    if (attempt.isSampleAnswer === true) return "legacy_unverified";
    if (
      attempt.verificationStatus === "ungraded_free" ||
      attempt.verificationStatus === "demo_simulated" ||
      attempt.verificationStatus === "legacy_unverified"
    ) {
      return "legacy_unverified";
    }
    const effectiveLive = isLiveEvalObject(userEval)
      ? userEval
      : isLiveEvalObject(legacyEval)
        ? legacyEval
        : null;
    if (!effectiveLive) return "legacy_unverified";
    if (legacyEval && !isLiveEvalObject(legacyEval)) return "legacy_unverified";
    return "live_user";
  }

  if (declared === "mock_sample") {
    if (attempt.isSampleAnswer === false) return "legacy_unverified";
    if (userEval !== null && userEval !== undefined) return "legacy_unverified";
    if (isLiveEvalObject(legacyEval)) return "legacy_unverified";
    if (
      attempt.verificationStatus === "verified_live" ||
      attempt.verificationStatus === "ungraded_free" ||
      attempt.verificationStatus === "legacy_unverified"
    ) {
      return "legacy_unverified";
    }
    const effectiveDemo = isMockEvalObject(demoEval)
      ? demoEval
      : isMockEvalObject(legacyEval)
        ? legacyEval
        : null;
    if (!effectiveDemo) return "legacy_unverified";
    return "mock_sample";
  }

  // declared === "mock_free_ungraded"
  if (userEval !== null && userEval !== undefined) return "legacy_unverified";
  if (isLiveEvalObject(legacyEval)) return "legacy_unverified";
  if (attempt.verificationStatus === "verified_live") return "legacy_unverified";
  return "mock_free_ungraded";
}

/**
 * Returns the evaluation that actually applies to the attempt's own source.
 * - `live_user` -> `userEvaluation`
 * - `mock_sample` -> `demoEvaluation`
 * - `mock_free_ungraded` / `legacy_unverified` -> `null` (NEVER returns demo scores!)
 */
export function getEffectiveEvaluation(attempt: Attempt): Evaluation | null {
  const source = getAttemptSource(attempt);
  if (source === "live_user") {
    if (isLiveEvalObject(attempt.userEvaluation)) return attempt.userEvaluation;
    if (isLiveEvalObject(attempt.evaluation)) return attempt.evaluation;
    return null;
  }
  if (source === "mock_sample") {
    if (isMockEvalObject(attempt.demoEvaluation)) return attempt.demoEvaluation;
    if (isMockEvalObject(attempt.evaluation)) return attempt.evaluation;
    return null;
  }
  return null;
}

/**
 * Returns the reference demo evaluation for display or demo walkthrough flow ONLY.
 * Must NEVER be used for real analytics, mastery, review generation, or instructor score averages.
 */
export function getDemoReferenceEvaluation(
  attempt: Attempt,
): MockEvaluation | null {
  if (isMockEvalObject(attempt.demoEvaluation)) return attempt.demoEvaluation;
  if (isMockEvalObject(attempt.evaluation)) return attempt.evaluation;
  return null;
}

/**
 * Returns the evaluation driving demo/live step progression (`scenarioEngine.resolveNextTransition`).
 */
export function getFlowEvaluation(attempt: Attempt): Evaluation | null {
  return getEffectiveEvaluation(attempt) ?? getDemoReferenceEvaluation(attempt);
}

export function canUseForLiveAnalytics(attempt: Attempt): boolean {
  const source = getAttemptSource(attempt);
  if (source !== "live_user") return false;
  return getEffectiveEvaluation(attempt) !== null;
}

export function canUseForDemoAnalytics(attempt: Attempt): boolean {
  const source = getAttemptSource(attempt);
  if (source !== "mock_sample") return false;
  return getEffectiveEvaluation(attempt) !== null;
}

export function canUseForLearningMastery(attempt: Attempt): boolean {
  if (!canUseForLiveAnalytics(attempt)) return false;
  const ev = getEffectiveEvaluation(attempt);
  return Boolean(ev && ev.passed === true && !attempt.isSampleAnswer);
}

export function canUseForDemoMastery(attempt: Attempt): boolean {
  if (!canUseForDemoAnalytics(attempt)) return false;
  const ev = getEffectiveEvaluation(attempt);
  return Boolean(ev && ev.passed === true);
}

export function isUngradedAttempt(attempt: Attempt): boolean {
  const source = getAttemptSource(attempt);
  return source === "mock_free_ungraded" || source === "legacy_unverified";
}

export function isHoldAttempt(attempt: Attempt): boolean {
  const ev = getEffectiveEvaluation(attempt);
  return ev !== null && ev.passed === null;
}

export function getEvaluationScorePercent(
  evaluation: Evaluation | null,
): number | null {
  if (!evaluation || evaluation.total === null) return null;
  if (
    typeof evaluation.scorePercent === "number" &&
    Number.isFinite(evaluation.scorePercent)
  ) {
    return evaluation.scorePercent;
  }
  const max = evaluation.maxScore && evaluation.maxScore > 0 ? evaluation.maxScore : 10;
  return Math.round((evaluation.total / max) * 100);
}

export function getRubricScope(attempt: Attempt): RubricScope {
  if (attempt.rubricScope) return attempt.rubricScope;
  const ev = getEffectiveEvaluation(attempt) ?? getDemoReferenceEvaluation(attempt);
  if (ev?.rubricScope) return ev.rubricScope;
  const rubricId = attempt.rubricId ?? ev?.rubricId ?? "";
  if (rubricId.includes("quick")) return "quick_check";
  if (rubricId.includes("review")) return "targeted_review";
  if (attempt.phase === "TRANSFER" || rubricId.includes("transfer")) {
    return "transfer";
  }
  return "full_explanation";
}

export function getEffectiveRubricId(attempt: Attempt): string {
  const ev = getEffectiveEvaluation(attempt) ?? getDemoReferenceEvaluation(attempt);
  return attempt.rubricId ?? ev?.rubricId ?? ev?.rubricVersion ?? `${attempt.phase}-unknown`;
}

/**
 * Checks whether two attempts can have their scores validly compared as growth (Before -> After).
 * Enforces identical concept, evaluation source, rubricId, rubricVersion, rubricScope, criteria set, and non-null valid scores.
 */
export function areAttemptsScoreComparable(
  before: Attempt,
  after: Attempt,
  beforeConceptId: string,
  afterConceptId: string,
): boolean {
  if (beforeConceptId !== afterConceptId) return false;
  const srcA = getAttemptSource(before);
  const srcB = getAttemptSource(after);
  if (srcA !== srcB) return false;
  if (srcA !== "live_user" && srcA !== "mock_sample") return false;

  const evA = getEffectiveEvaluation(before);
  const evB = getEffectiveEvaluation(after);
  if (!evA || !evB) return false;
  if (evA.total === null || evB.total === null) return false;

  if (evA.rubricVersion !== evB.rubricVersion) return false;
  if (getEffectiveRubricId(before) !== getEffectiveRubricId(after)) return false;

  const scopeA = getRubricScope(before);
  const scopeB = getRubricScope(after);
  if (scopeA !== scopeB) return false;

  const criteriaA = evA.judgments
    .map((j) => j.criterionId || j.code)
    .sort()
    .join("|");
  const criteriaB = evB.judgments
    .map((j) => j.criterionId || j.code)
    .sort()
    .join("|");
  if (!criteriaA || criteriaA !== criteriaB) return false;

  return true;
}

export interface MisconceptionDelta {
  resolvedCriterionIds: string[];
  resolvedTitles: string[];
  newlyIntroducedCriterionIds: string[];
  newlyIntroducedTitles: string[];
  persistingCriterionIds: string[];
  persistingTitles: string[];
  comparable: boolean;
}

/**
 * Computes criterion-level misconception transitions instead of naive total count subtraction.
 * Prevents a misconception migrating from criterion A to criterion B from looking "resolved".
 */
export function compareMisconceptionsByCriterion(
  before: Attempt | undefined,
  after: Attempt | undefined,
  conceptId: string,
): MisconceptionDelta {
  if (!before || !after) {
    return {
      resolvedCriterionIds: [],
      resolvedTitles: [],
      newlyIntroducedCriterionIds: [],
      newlyIntroducedTitles: [],
      persistingCriterionIds: [],
      persistingTitles: [],
      comparable: false,
    };
  }
  const srcA = getAttemptSource(before);
  const srcB = getAttemptSource(after);
  const evA = getEffectiveEvaluation(before);
  const evB = getEffectiveEvaluation(after);
  if (
    srcA !== srcB ||
    (srcA !== "live_user" && srcA !== "mock_sample") ||
    !evA ||
    !evB ||
    evA.passed === null ||
    evB.passed === null
  ) {
    return {
      resolvedCriterionIds: [],
      resolvedTitles: [],
      newlyIntroducedCriterionIds: [],
      newlyIntroducedTitles: [],
      persistingCriterionIds: [],
      persistingTitles: [],
      comparable: false,
    };
  }
  void conceptId;
  const beforeMap = new Map(
    evA.judgments.map((j) => [j.criterionId || j.code, j]),
  );
  const afterMap = new Map(
    evB.judgments.map((j) => [j.criterionId || j.code, j]),
  );

  const resolvedCriterionIds: string[] = [];
  const resolvedTitles: string[] = [];
  const persistingCriterionIds: string[] = [];
  const persistingTitles: string[] = [];
  const newlyIntroducedCriterionIds: string[] = [];
  const newlyIntroducedTitles: string[] = [];

  for (const [cid, jBefore] of beforeMap) {
    if (jBefore.verdict !== "MISCONCEPTION") continue;
    const jAfter = afterMap.get(cid);
    if (!jAfter) continue;
    if (jAfter.verdict === "MATCH") {
      resolvedCriterionIds.push(cid);
      resolvedTitles.push(jBefore.title);
    } else if (jAfter.verdict === "MISCONCEPTION") {
      persistingCriterionIds.push(cid);
      persistingTitles.push(jBefore.title);
    }
  }

  for (const [cid, jAfter] of afterMap) {
    if (jAfter.verdict !== "MISCONCEPTION") continue;
    const jBefore = beforeMap.get(cid);
    if (!jBefore || jBefore.verdict !== "MISCONCEPTION") {
      newlyIntroducedCriterionIds.push(cid);
      newlyIntroducedTitles.push(jAfter.title);
    }
  }

  return {
    resolvedCriterionIds,
    resolvedTitles,
    newlyIntroducedCriterionIds,
    newlyIntroducedTitles,
    persistingCriterionIds,
    persistingTitles,
    comparable: true,
  };
}

/**
 * Computes session-level metadata describing the composition of attempt sources.
 * NOTE: Use this ONLY for displaying session provenance to the user; NEVER use it
 * to decide whether an individual attempt belongs in Live or Demo statistics.
 */
export function getSessionSourceSummary(
  session: LearningSession,
): SessionSourceSummary {
  if (session.origin === "sample") return "sample";
  if (session.attempts.length === 0) return "empty";

  let hasLive = false;
  let hasMockSample = false;
  let hasUngraded = false;

  for (const attempt of session.attempts) {
    const src = getAttemptSource(attempt);
    if (src === "live_user") hasLive = true;
    else if (src === "mock_sample") hasMockSample = true;
    else hasUngraded = true;
  }

  if (hasLive && (hasMockSample || hasUngraded)) return "mixed";
  if (hasLive) return "live_only";
  if (hasMockSample) return "mock_only";
  return "ungraded_only";
}

export function sessionSourceSummaryLabel(summary: SessionSourceSummary): string {
  switch (summary) {
    case "live_only":
      return "실제 AI 평가";
    case "mock_only":
      return "체험 평가";
    case "mixed":
      return "혼합 평가";
    case "ungraded_only":
      return "미평가 기록";
    case "sample":
      return "샘플 이력";
    case "empty":
      return "미제출";
  }
}

export function attemptSourceLabel(source: EvaluationSource): string {
  switch (source) {
    case "live_user":
      return "실제 AI";
    case "mock_sample":
      return "체험 예시";
    case "mock_free_ungraded":
      return "미평가 자유 입력";
    case "legacy_unverified":
      return "출처 미상";
  }
}

export function attemptMatchesFilter(
  session: LearningSession,
  attempt: Attempt,
  filter: DataFilter,
): boolean {
  if (filter === "all") return true;
  if (filter === "sample") return session.origin === "sample";
  if (session.origin === "sample") return false;
  if (filter === "live") return getAttemptSource(attempt) === "live_user";
  return getAttemptSource(attempt) !== "live_user";
}

export function sessionMatchesFilter(
  session: LearningSession,
  filter: DataFilter,
): boolean {
  if (filter === "all") return true;
  if (filter === "sample") return session.origin === "sample";
  if (session.origin === "sample") return false;
  if (filter === "live") {
    return session.attempts.some((a) => getAttemptSource(a) === "live_user");
  }
  // filter === "mock"
  if (session.attempts.length === 0) return true;
  return session.attempts.some((a) => getAttemptSource(a) !== "live_user");
}
