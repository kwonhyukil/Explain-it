import { getRubricById } from "../data/rubrics";
import type {
  Attempt,
  DataFilter,
  Evaluation,
  EvaluationSource,
  LearningSession,
  LearningVerificationStatus,
  LiveEvaluation,
  MockEvaluation,
  RubricScope,
  SessionSourceSummary,
} from "../types";

const VALID_SOURCES: EvaluationSource[] = [
  "live_user",
  "local_ai_user",
  "mock_sample",
  "mock_free_ungraded",
  "self_check",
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

  if (declared === "live_user" || declared === "local_ai_user") {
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
    return declared;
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

  if (declared === "self_check") {
    if (userEval !== null && userEval !== undefined) return "legacy_unverified";
    if (isLiveEvalObject(legacyEval)) return "legacy_unverified";
    if (attempt.verificationStatus === "verified_live") return "legacy_unverified";
    return "self_check";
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
  if (source === "live_user" || source === "local_ai_user") {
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
  if (source !== "live_user" && source !== "local_ai_user") return false;
  return getEffectiveEvaluation(attempt) !== null;
}

export function isLocalAiAttempt(attempt: Attempt): boolean {
  return getAttemptSource(attempt) === "local_ai_user";
}

export function canUseForDemoAnalytics(attempt: Attempt): boolean {
  const source = getAttemptSource(attempt);
  if (source !== "mock_sample") return false;
  return getEffectiveEvaluation(attempt) !== null;
}

export function isSampleAssistedAttempt(attempt: Attempt): boolean {
  return Boolean(attempt.usedSampleAnswer || attempt.isSampleAnswer);
}

export function isIndependentAttempt(attempt: Attempt): boolean {
  return !isSampleAssistedAttempt(attempt);
}

export function canUseForLearningMastery(attempt: Attempt): boolean {
  if (!canUseForLiveAnalytics(attempt)) return false;
  if (!isIndependentAttempt(attempt)) return false;
  const ev = getEffectiveEvaluation(attempt);
  return Boolean(ev && ev.passed === true && !isHoldAttempt(attempt));
}

export function canUseForDemoMastery(attempt: Attempt): boolean {
  if (!canUseForDemoAnalytics(attempt)) return false;
  const ev = getEffectiveEvaluation(attempt);
  return Boolean(ev && ev.passed === true && !isHoldAttempt(attempt));
}

export function isSelfCheckAttempt(attempt: Attempt): boolean {
  return getAttemptSource(attempt) === "self_check";
}

export function isUngradedAttempt(attempt: Attempt): boolean {
  const source = getAttemptSource(attempt);
  return source === "mock_free_ungraded" || source === "legacy_unverified";
}

export function isHoldAttempt(attempt: Attempt): boolean {
  const ev = getEffectiveEvaluation(attempt);
  return ev !== null && (
    ev.passed === null || ev.decision === "HOLD" || ev.nextAction === "REQUEST_REVIEW" ||
    ev.total === null || attempt.verificationStatus === "hold" ||
    ev.judgments.some((item) => item.verdict === "HOLD")
  );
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
 * Enforces non-empty identical concept (checked across caller, attempt snapshot, and rubric registry),
 * evaluation source, rubricId, rubricVersion, rubricScope, criteria set, and non-null valid scores.
 */
export function areAttemptsScoreComparable(
  before: Attempt,
  after: Attempt,
  beforeConceptId: string,
  afterConceptId: string,
): boolean {
  const normBefore = beforeConceptId.trim();
  const normAfter = afterConceptId.trim();
  if (!normBefore || !normAfter || normBefore !== normAfter) return false;
  if (before.conceptId && before.conceptId !== normBefore) return false;
  if (after.conceptId && after.conceptId !== normAfter) return false;

  const srcA = getAttemptSource(before);
  const srcB = getAttemptSource(after);
  if (srcA !== srcB) return false;
  if (
    srcA !== "live_user" &&
    srcA !== "local_ai_user" &&
    srcA !== "mock_sample"
  ) {
    return false;
  }

  // CT-07 & P1-03: Never directly compare scores across different models, digests, providers, contracts, or policy versions!
  if (srcA === "live_user" || srcA === "local_ai_user") {
    if ((before.provider ?? "") !== (after.provider ?? "")) return false;
    if ((before.modelName ?? "") !== (after.modelName ?? "")) return false;
    if (
      before.modelDigest &&
      after.modelDigest &&
      before.modelDigest !== after.modelDigest
    ) {
      return false;
    }
    if ((before.contractId ?? "") !== (after.contractId ?? "")) return false;
    if ((before.contractVersion ?? 0) !== (after.contractVersion ?? 0)) {
      return false;
    }
    if (before.documentVersions || after.documentVersions ||
        [before, after].some((a) => a.contractTrustLevel === "auto_verified_from_pdf" ||
          a.contractTrustLevel === "user_reviewed_material")) {
      if (![before, after].every((a) => a.contractId?.trim() && a.contractVersion &&
          a.documentVersions?.length && a.documentVersions.every((v) =>
            v.documentId?.trim() && v.version > 0 && v.contentHash?.trim()))) return false;
      const versionKeys = (attempt: Attempt) => (attempt.documentVersions ?? [])
        .map(({ documentId, version, contentHash }) => JSON.stringify([documentId, version, contentHash])).sort();
      if (!before.questionId || before.questionId !== after.questionId ||
          JSON.stringify(versionKeys(before)) !== JSON.stringify(versionKeys(after))) return false;
    }
    if (
      before.policyVersion &&
      after.policyVersion &&
      before.policyVersion !== after.policyVersion
    ) {
      return false;
    }
  }

  const evA = getEffectiveEvaluation(before);
  const evB = getEffectiveEvaluation(after);
  if (!evA || !evB || isHoldAttempt(before) || isHoldAttempt(after)) return false;
  if ((evA.maxScore ?? 10) !== (evB.maxScore ?? 10)) return false;
  if (!evA.rubricVersion?.trim() || !(before.rubricId || evA.rubricId)?.trim() ||
      !(after.rubricId || evB.rubricId)?.trim() || evA.rubricId !== evB.rubricId) return false;
  if (
    evA.total === null ||
    evB.total === null ||
    !Number.isFinite(evA.total) ||
    !Number.isFinite(evB.total)
  ) {
    return false;
  }

  const rubricIdA = getEffectiveRubricId(before);
  const rubricIdB = getEffectiveRubricId(after);
  if (rubricIdA !== rubricIdB) return false;
  if (evA.rubricVersion !== evB.rubricVersion) return false;

  // Cross-check rubric registry concept ownership whenever the rubric is registered
  const defA = getRubricById(rubricIdA);
  const defB = getRubricById(rubricIdB);
  if (defA && defA.conceptId !== normBefore) return false;
  if (defB && defB.conceptId !== normAfter) return false;

  const scopeA = getRubricScope(before);
  const scopeB = getRubricScope(after);
  if (scopeA !== scopeB) return false;

  const keys = (ev: Evaluation) => ev.judgments.map((j) => j.criterionId || j.code).sort();
  const criteriaA = keys(evA);
  const criteriaB = keys(evB);
  if (!criteriaA.length || criteriaA.some((id) => !id?.trim()) ||
      new Set(criteriaA).size !== criteriaA.length ||
      JSON.stringify(criteriaA) !== JSON.stringify(criteriaB)) return false;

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
    (srcA !== "live_user" &&
      srcA !== "local_ai_user" &&
      srcA !== "mock_sample") ||
    !evA ||
    !evB ||
    evA.passed === null ||
    evB.passed === null ||
    !areAttemptsScoreComparable(before, after, conceptId, conceptId)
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
  let hasLocalAi = false;
  let hasMockSample = false;
  let hasUngraded = false;
  let hasSelfCheck = false;

  for (const attempt of session.attempts) {
    const src = getAttemptSource(attempt);
    if (src === "live_user") hasLive = true;
    else if (src === "local_ai_user") hasLocalAi = true;
    else if (src === "mock_sample") hasMockSample = true;
    else if (src === "self_check") hasSelfCheck = true;
    else hasUngraded = true;
  }

  const aiPools = (hasLive ? 1 : 0) + (hasLocalAi ? 1 : 0);
  if (
    aiPools > 1 ||
    (aiPools === 1 && (hasMockSample || hasUngraded || hasSelfCheck))
  ) {
    return "mixed";
  }
  if (hasLive) return "live_only";
  if (hasLocalAi) return "local_ai_only";
  if (hasMockSample) return "mock_only";
  return "ungraded_only";
}

export type StageVerificationState =
  | "live_verified"
  | "live_sample_assisted"
  | "live_failed"
  | "live_hold"
  | "mock_demo"
  | "self_check"
  | "ungraded"
  | "not_attempted";

export interface SessionStageVerification {
  explain: StageVerificationState;
  revise: StageVerificationState;
  transfer: StageVerificationState;
  verifiedStages: string[];
  unverifiedStages: string[];
}

function classifyPhaseState(
  attempts: Attempt[],
  phase: "EXPLAIN" | "REVISE" | "TRANSFER",
): StageVerificationState {
  const phaseAttempts = attempts.filter((a) => a.phase === phase);
  if (phaseAttempts.length === 0) return "not_attempted";

  // Check for independent live pass first
  const independentLivePass = phaseAttempts.find(
    (a) =>
      canUseForLiveAnalytics(a) &&
      isIndependentAttempt(a) &&
      getEffectiveEvaluation(a)?.passed === true,
  );
  if (independentLivePass) return "live_verified";

  const latest = phaseAttempts[phaseAttempts.length - 1];
  const src = getAttemptSource(latest);
  const ev = getEffectiveEvaluation(latest);

  if (src === "live_user" || src === "local_ai_user") {
    if (!ev || ev.passed === null) return "live_hold";
    if (!isIndependentAttempt(latest)) return "live_sample_assisted";
    return ev.passed ? "live_verified" : "live_failed";
  }
  if (src === "mock_sample") return "mock_demo";
  if (src === "self_check") return "self_check";
  return "ungraded";
}

function stageLabel(
  phaseLabel: string,
  state: StageVerificationState,
): string | null {
  switch (state) {
    case "live_verified":
      return `${phaseLabel} (실제 AI 기준 통과)`;
    case "live_sample_assisted":
      return `${phaseLabel} (예시 참고 · 독립 검증 제외)`;
    case "live_failed":
      return `${phaseLabel} (실제 AI 미통과)`;
    case "live_hold":
      return `${phaseLabel} (판정 보류)`;
    case "mock_demo":
      return `${phaseLabel} (체험 모드 · 실제 미검증)`;
    case "self_check":
      return `${phaseLabel} (자기점검 · AI 미채점)`;
    case "ungraded":
      return `${phaseLabel} (미평가 자유 입력)`;
    case "not_attempted":
      return null;
  }
}

export function getSessionStageVerification(
  session: LearningSession,
  attempts: Attempt[] = session.attempts,
): SessionStageVerification {
  const explain = classifyPhaseState(attempts, "EXPLAIN");
  const revise = classifyPhaseState(attempts, "REVISE");
  const transfer = classifyPhaseState(attempts, "TRANSFER");

  const entries: [string, StageVerificationState][] = [
    ["최초 설명", explain],
    ["자기 교정", revise],
    ["응용 검증", transfer],
  ];

  const verifiedStages: string[] = [];
  const unverifiedStages: string[] = [];

  for (const [label, state] of entries) {
    const desc = stageLabel(label, state);
    if (!desc) continue;
    if (state === "live_verified") {
      verifiedStages.push(desc);
    } else {
      unverifiedStages.push(desc);
    }
  }

  return { explain, revise, transfer, verifiedStages, unverifiedStages };
}

/**
 * Granular session verification status classifier (v3.0 FIX-02).
 * Clearly distinguishes:
 * - unlearned (미학습)
 * - ungraded (미평가)
 * - self_checked (자기점검)
 * - partial_verified (부분 검증)
 * - explanation_verified (전체 설명 검증)
 * - transfer_verified (응용 검증)
 * - full_journey_verified (전체 학습 여정 검증)
 * - hold (판정 보류)
 * - demo_completed (체험 완료)
 * - failed (교정 필요)
 */
export function deriveSessionVerificationStatus(
  session: LearningSession,
  attempts: Attempt[] = session.attempts,
): LearningVerificationStatus {
  if (attempts.length === 0) return "unlearned";

  const liveAttempts = attempts.filter((a) => canUseForLiveAnalytics(a));
  const independentLiveAttempts = liveAttempts.filter((a) =>
    isIndependentAttempt(a),
  );
  const mockSampleAttempts = attempts.filter((a) => canUseForDemoAnalytics(a));
  const selfCheckAttempts = attempts.filter((a) => isSelfCheckAttempt(a));

  if (liveAttempts.length === 0) {
    if (mockSampleAttempts.length > 0) {
      if (
        session.status === "REVIEW_REQUIRED" ||
        mockSampleAttempts.some((a) => getEffectiveEvaluation(a)?.passed === null)
      ) {
        return "hold";
      }
      if (session.status === "COMPLETED") return "demo_completed";
      const lastMock = mockSampleAttempts[mockSampleAttempts.length - 1];
      const lastMockEv = getEffectiveEvaluation(lastMock);
      if (lastMockEv?.passed === false) return "failed";
      return "demo_completed";
    }
    if (selfCheckAttempts.length > 0) return "self_checked";
    return "ungraded";
  }

  // At least one Live AI attempt exists (pure Live or mixed session)
  const latestLive = liveAttempts[liveAttempts.length - 1];
  const latestLiveEv = getEffectiveEvaluation(latestLive);
  if (
    session.status === "REVIEW_REQUIRED" ||
    (latestLiveEv !== null && latestLiveEv.passed === null)
  ) {
    return "hold";
  }

  const hasIndependentFullExplainPass = independentLiveAttempts.some(
    (a) =>
      (a.phase === "EXPLAIN" || a.phase === "REVISE") &&
      getRubricScope(a) === "full_explanation" &&
      getEffectiveEvaluation(a)?.passed === true,
  );
  const hasIndependentTransferPass = independentLiveAttempts.some(
    (a) =>
      a.phase === "TRANSFER" &&
      !a.assisted &&
      getEffectiveEvaluation(a)?.passed === true,
  );
  const hasIndependentQuickOrReviewPass = independentLiveAttempts.some(
    (a) =>
      (getRubricScope(a) === "quick_check" ||
        getRubricScope(a) === "targeted_review") &&
      getEffectiveEvaluation(a)?.passed === true,
  );

  // Full journey verified ONLY when BOTH full explanation (or live revision) AND unassisted transfer passed independently via Live AI
  if (hasIndependentFullExplainPass && hasIndependentTransferPass) {
    return "full_journey_verified";
  }

  // Transfer verified ONLY (e.g. Mock EXPLAIN -> Mock REVISE -> Live TRANSFER pass):
  // Acknowledges real transfer pass without claiming full explanation/revision verification!
  if (hasIndependentTransferPass && !hasIndependentFullExplainPass) {
    return "transfer_verified";
  }

  // Full explanation verified without transfer yet
  if (hasIndependentFullExplainPass) {
    return "explanation_verified";
  }

  // Partial verification: quick check pass, targeted review pass, or sample-assisted live pass
  if (
    hasIndependentQuickOrReviewPass ||
    liveAttempts.some((a) => getEffectiveEvaluation(a)?.passed === true)
  ) {
    return "partial_verified";
  }

  // Live attempts exist, none passed and not hold -> failed (needs correction)
  return "failed";
}

export function verificationStatusLabel(
  status: LearningVerificationStatus | undefined,
): string {
  switch (status) {
    case "unlearned":
    case undefined:
      return "미학습";
    case "ungraded":
      return "미평가";
    case "self_checked":
      return "자기점검";
    case "partial_verified":
      return "부분 검증";
    case "explanation_verified":
      return "전체 설명 검증";
    case "transfer_verified":
      return "응용 검증";
    case "full_journey_verified":
    case "passed":
      return "전체 학습 여정 검증";
    case "hold":
      return "판정 보류";
    case "demo_completed":
      return "체험 완료";
    case "failed":
      return "교정 필요";
  }
}

export function sessionSourceSummaryLabel(summary: SessionSourceSummary): string {
  switch (summary) {
    case "live_only":
      return "실제 AI 평가 (Gemini)";
    case "local_ai_only":
      return "로컬 AI 평가 (Ollama)";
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
      return "실제 AI (Gemini)";
    case "local_ai_user":
      return "로컬 AI (Ollama)";
    case "mock_sample":
      return "체험 예시";
    case "mock_free_ungraded":
      return "미평가 자유 입력";
    case "self_check":
      return "자기점검";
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
  if (filter === "local_ai") return getAttemptSource(attempt) === "local_ai_user";
  const src = getAttemptSource(attempt);
  return src !== "live_user" && src !== "local_ai_user";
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
  if (filter === "local_ai") {
    return session.attempts.some((a) => getAttemptSource(a) === "local_ai_user");
  }
  // filter === "mock"
  if (session.attempts.length === 0) return true;
  return session.attempts.some((a) => {
    const src = getAttemptSource(a);
    return src !== "live_user" && src !== "local_ai_user";
  });
}
