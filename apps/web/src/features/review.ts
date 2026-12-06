import { concepts, scenarios } from "../data/catalog";
import {
  canonicalCriterionId,
  selectReviewQuestionForCriteria,
} from "../data/reviewQuestions";
import type {
  Attempt,
  DataFilter,
  Evaluation,
  LearningSession,
  RubricScope,
  ScenarioId,
  Verdict,
} from "../types";
import {
  canUseForDemoAnalytics,
  getAttemptSource,
  getEffectiveEvaluation,
  getRubricScope,
  isIndependentAttempt,
} from "./evaluationSource";

export type ReviewReasonKind =
  | "MISCONCEPTION"
  | "MISSING_CORE"
  | "TRANSFER_FAILED"
  | "HOLD_REVIEW"
  | "DUE_FOR_REVIEW"
  | "COMPLETED";

export type ReviewSource = "live" | "local_ai" | "mock_experience";

export interface CriterionStatusRecord {
  criterionId: string;
  title: string;
  verdict: Verdict;
  attemptId: string;
  sessionId: string;
  submittedAt: string;
  scope: RubricScope;
}

export interface ReviewRecommendation {
  conceptId: string;
  scenarioId: ScenarioId;
  parentSessionId: string;
  basisAttemptIds: string[];
  targetCriterionIds: string[];
  reviewQuestionId?: string;
  targetedReviewAvailable?: boolean;
  source: ReviewSource;
  /** Alias preserved for UI/test readability; always identical to `source`. */
  basis: ReviewSource;
  priority: number;
  reasonKind: ReviewReasonKind;
  reasonText: string;
  intervalDays: number | null;
  dueAt: string | null;
  basisEvaluatedAt: string;
  isDue: boolean;
  weakItems: string[];
}

export const REVIEW_INTERVAL_DAYS = {
  FAILED_OR_MISCONCEPTION: 0,
  REVISION_PASSED: 1,
  UNASSISTED_TRANSFER_PASSED: 3,
  INDEPENDENT_REVIEW_PASSED: 7,
} as const;

const DAY_MS = 24 * 60 * 60 * 1000;

const REVIEW_SCENARIO_BY_CONCEPT: Record<string, ScenarioId> = {
  acid: "misconception",
  isolation: "hold",
  rollback: "missing",
  index: "weak_concept",
};

function scenarioForReview(conceptId: string): ScenarioId {
  return (
    REVIEW_SCENARIO_BY_CONCEPT[conceptId] ??
    scenarios.find((s) => s.conceptId === conceptId)?.id ??
    "misconception"
  );
}

interface SourcedAttemptEntry {
  session: LearningSession;
  attempt: Attempt;
  evaluation: Evaluation;
  order: number;
}

function collectSourceAttemptsForConcept(
  sessions: LearningSession[],
  conceptId: string,
  source: ReviewSource,
): SourcedAttemptEntry[] {
  const entries: SourcedAttemptEntry[] = [];
  let order = 0;

  for (const session of sessions) {
    if (session.origin === "sample" || session.conceptId !== conceptId) continue;
    for (const attempt of session.attempts) {
      // FIX-01 & FIX-03: Sample-assisted Live attempts cannot resolve or override independent Live mastery/review state.
      const src = getAttemptSource(attempt);
      const eligible =
        source === "live"
          ? src === "live_user" && isIndependentAttempt(attempt)
          : source === "local_ai"
            ? src === "local_ai_user" && isIndependentAttempt(attempt)
            : canUseForDemoAnalytics(attempt);
      if (!eligible) continue;
      const evaluation = getEffectiveEvaluation(attempt);
      if (!evaluation) continue;
      entries.push({ session, attempt, evaluation, order: order++ });
    }
  }

  return entries.sort(
    (a, b) =>
      a.attempt.submittedAt.localeCompare(b.attempt.submittedAt) ||
      a.attempt.stepIndex - b.attempt.stepIndex ||
      (a.attempt.round ?? 0) - (b.attempt.round ?? 0) ||
      a.order - b.order,
  );
}

/**
 * Tracks per-criterion verification state strictly within a single evaluation source pool.
 * Passing a targeted review updates ONLY its target criteria without claiming full concept mastery.
 */
export function computeConceptCriterionStates(
  sessions: LearningSession[],
  conceptId: string,
  source: ReviewSource,
): Map<string, CriterionStatusRecord> {
  const entries = collectSourceAttemptsForConcept(sessions, conceptId, source);
  const map = new Map<string, CriterionStatusRecord>();

  for (const { session, attempt, evaluation } of entries) {
    const scope = getRubricScope(attempt);
    if (evaluation.passed === null) {
      // HOLD does NOT overwrite previously verified MATCH states as passed, nor fabricate misconceptions.
      for (const j of evaluation.judgments) {
        if (j.verdict === "HOLD") {
          const cid = j.criterionId || j.code;
          map.set(cid, {
            criterionId: cid,
            title: j.title,
            verdict: "HOLD",
            attemptId: attempt.id,
            sessionId: session.id,
            submittedAt: attempt.submittedAt,
            scope,
          });
        }
      }
      continue;
    }

    if (
      scope === "targeted_review" &&
      attempt.targetCriterionIds &&
      attempt.targetCriterionIds.length > 0
    ) {
      // Targeted review updates ONLY its target criteria (and direct quick/transfer aliases of that criterion).
      const targetVerdict: Verdict = evaluation.passed
        ? "MATCH"
        : evaluation.judgments.some((j) => j.verdict === "MISCONCEPTION")
          ? "MISCONCEPTION"
          : "MISSING";
      const canonicalTargets = new Set(
        attempt.targetCriterionIds.map(canonicalCriterionId),
      );
      for (const targetId of attempt.targetCriterionIds) {
        const prev = map.get(targetId);
        map.set(targetId, {
          criterionId: targetId,
          title:
            prev?.title ??
            evaluation.judgments[0]?.title ??
            targetId,
          verdict: targetVerdict,
          attemptId: attempt.id,
          sessionId: session.id,
          submittedAt: attempt.submittedAt,
          scope,
        });
      }
      // Also update any previously recorded quick/transfer alias of the same canonical criterion
      for (const [existingId, prev] of map.entries()) {
        if (
          !attempt.targetCriterionIds.includes(existingId) &&
          canonicalTargets.has(canonicalCriterionId(existingId))
        ) {
          map.set(existingId, {
            ...prev,
            verdict: targetVerdict,
            attemptId: attempt.id,
            sessionId: session.id,
            submittedAt: attempt.submittedAt,
            scope,
          });
        }
      }
      continue;
    }

    for (const j of evaluation.judgments) {
      const cid = j.criterionId || j.code;
      map.set(cid, {
        criterionId: cid,
        title: j.title,
        verdict: j.verdict,
        attemptId: attempt.id,
        sessionId: session.id,
        submittedAt: attempt.submittedAt,
        scope,
      });
    }
  }

  return map;
}

function buildSingleSourceRecommendation(
  sessions: LearningSession[],
  conceptId: string,
  source: ReviewSource,
  now: Date,
): ReviewRecommendation | null {
  const entries = collectSourceAttemptsForConcept(sessions, conceptId, source);
  if (entries.length === 0) return null;

  const latestEntry = entries[entries.length - 1];
  const { session: latestSession, attempt: lastAttempt, evaluation: lastEval } =
    latestEntry;
  const lastScope = getRubricScope(lastAttempt);

  const criterionStates = computeConceptCriterionStates(
    sessions,
    conceptId,
    source,
  );

  // Determine unresolved issues from consistent criterion states (same source only!)
  const unresolvedMisconceptionItems = [...criterionStates.values()].filter(
    (c) => c.verdict === "MISCONCEPTION",
  );
  const unresolvedMissingItems = [...criterionStates.values()].filter(
    (c) => c.verdict === "MISSING",
  );

  const basisAttemptIdSet = new Set<string>([lastAttempt.id]);
  for (const item of [
    ...unresolvedMisconceptionItems,
    ...unresolvedMissingItems,
  ]) {
    basisAttemptIdSet.add(item.attemptId);
  }

  const targetCriterionIds = [
    ...unresolvedMisconceptionItems.map((c) => c.criterionId),
    ...unresolvedMissingItems.map((c) => c.criterionId),
  ];
  const weakItems = [
    ...unresolvedMisconceptionItems.map((c) => c.title),
    ...unresolvedMissingItems.map((c) => c.title),
  ].slice(0, 3);

  // Effective evaluation timestamp (NEVER session.updatedAt, so draft edits/reloads cannot shift dueAt!)
  const basisEvaluatedAt = lastAttempt.submittedAt;
  const baseTime = new Date(basisEvaluatedAt).getTime();

  // HOLD handling (Spec 6.5 & TC-07): distinct from fail/pass/ungraded, never gets pass-based review interval!
  if (lastEval.passed === null) {
    return {
      conceptId,
      scenarioId: scenarioForReview(conceptId),
      parentSessionId: latestSession.id,
      basisAttemptIds: [lastAttempt.id],
      targetCriterionIds: lastEval.judgments
        .filter((j) => j.verdict === "HOLD")
        .map((j) => j.criterionId || j.code),
      source,
      basis: source,
      priority: source === "live" ? 78 : source === "local_ai" ? 76 : 68,
      reasonKind: "HOLD_REVIEW",
      reasonText:
        "근거 부족 또는 충돌로 판정이 보류되었어요. 근거를 확인한 뒤 다시 평가해 보세요.",
      intervalDays: null,
      dueAt: null,
      basisEvaluatedAt,
      isDue: false,
      weakItems: lastEval.judgments
        .filter((j) => j.verdict === "HOLD")
        .map((j) => j.title),
    };
  }

  const transferFailed =
    lastAttempt.phase === "TRANSFER" && lastEval.passed === false;

  const hasUnresolvedWeakness =
    unresolvedMisconceptionItems.length > 0 || unresolvedMissingItems.length > 0;

  const isFullIndependentReviewPass =
    latestSession.learningMode === "review" &&
    lastEval.passed === true &&
    !lastAttempt.assisted &&
    !hasUnresolvedWeakness;

  const isPartialTargetedReviewPass =
    latestSession.learningMode === "review" &&
    lastScope === "targeted_review" &&
    lastEval.passed === true &&
    hasUnresolvedWeakness;

  const isUnassistedTransferPass =
    !hasUnresolvedWeakness &&
    entries.some(
      (e) =>
        e.session.id === latestSession.id &&
        e.attempt.phase === "TRANSFER" &&
        getRubricScope(e.attempt) === "transfer" &&
        e.evaluation.passed === true &&
        !e.attempt.assisted,
    );

  const isQuickCheckPass =
    lastScope === "quick_check" && lastEval.passed === true;

  const isRevisionPass =
    lastAttempt.phase === "REVISE" && lastEval.passed === true;

  let intervalDays: number = REVIEW_INTERVAL_DAYS.FAILED_OR_MISCONCEPTION;
  let reasonKind: ReviewReasonKind = "COMPLETED";
  let reasonText = "학습을 마친 개념이에요. 주기적으로 다시 설명해 보세요.";
  let basePriority = 10;

  if (unresolvedMisconceptionItems.length > 0) {
    intervalDays = REVIEW_INTERVAL_DAYS.FAILED_OR_MISCONCEPTION;
    reasonKind = "MISCONCEPTION";
    reasonText =
      source === "live" || source === "local_ai"
        ? `미해결 오개념(${unresolvedMisconceptionItems[0].title})이 있어 당일 재설명을 권장해요.`
        : `시연 예시에서 오개념(${unresolvedMisconceptionItems[0].title})이 확인된 체험용 복습 항목이에요.`;
    basePriority = 100;
  } else if (transferFailed) {
    intervalDays = REVIEW_INTERVAL_DAYS.FAILED_OR_MISCONCEPTION;
    reasonKind = "TRANSFER_FAILED";
    reasonText =
      source === "live" || source === "local_ai"
        ? "새 상황 응용에서 막힌 부분이 있어 당일 복습을 권장해요."
        : "시연 응용 단계에서 막힌 부분이 있어 체험용 복습으로 다시 연습해 볼 수 있어요.";
    basePriority = 85;
  } else if (
    unresolvedMissingItems.length > 0 ||
    lastEval.passed === false ||
    isPartialTargetedReviewPass
  ) {
    intervalDays = REVIEW_INTERVAL_DAYS.FAILED_OR_MISCONCEPTION;
    reasonKind = "MISSING_CORE";
    reasonText = unresolvedMissingItems.length
      ? source === "live" || source === "local_ai"
        ? `보완이 필요한 항목(${unresolvedMissingItems[0].title})이 남아 있어 당일 맞춤형 복습을 권장해요.`
        : `시연 기록에 누락 항목(${unresolvedMissingItems[0].title})이 남아 있는 체험용 복습이에요.`
      : "통과 기준에 못 미쳐 당일 재설명을 권장해요.";
    basePriority = 90;
  } else if (isFullIndependentReviewPass) {
    intervalDays = REVIEW_INTERVAL_DAYS.INDEPENDENT_REVIEW_PASSED;
    reasonKind = "COMPLETED";
    reasonText =
      lastScope === "targeted_review"
        ? "선택한 취약 항목의 독립 복습을 통과했어요. 7일 뒤 다시 점검해 보세요."
        : "독립 복습을 통과했어요. 7일 뒤 다시 점검해 보세요.";
    basePriority = 15;
  } else if (isUnassistedTransferPass) {
    intervalDays = REVIEW_INTERVAL_DAYS.UNASSISTED_TRANSFER_PASSED;
    reasonKind = "COMPLETED";
    reasonText = "도움 없이 응용을 통과했어요. 3일 뒤 복습을 권장해요.";
    basePriority = 20;
  } else if (isQuickCheckPass) {
    intervalDays = REVIEW_INTERVAL_DAYS.REVISION_PASSED;
    reasonKind = "COMPLETED";
    reasonText =
      "빠른 이해도 확인을 통과했어요. 내일 집중 학습으로 전체 설명과 응용까지 점검해 보세요.";
    basePriority = 35;
  } else if (isRevisionPass || lastEval.passed === true) {
    intervalDays = REVIEW_INTERVAL_DAYS.REVISION_PASSED;
    reasonKind = "COMPLETED";
    reasonText = "교정 통과 후 다음 날 복습으로 기억을 굳혀 보세요.";
    basePriority = 35;
  }

  const dueTime = baseTime + intervalDays * DAY_MS;
  const isDue = now.getTime() >= dueTime;

  if (isDue && reasonKind === "COMPLETED") {
    reasonKind = "DUE_FOR_REVIEW";
    reasonText = `권장 복습일(${intervalDays}일 주기)이 지났어요. 지금 다시 설명해 보세요.`;
    basePriority = 70;
  }

  // Prefer Live/Local AI recommendations ahead of mock_experience when both appear under filter="all"
  const sourceBonus = source === "live" ? 10 : source === "local_ai" ? 9 : 0;
  const matchedReviewQuestion =
    targetCriterionIds.length > 0
      ? selectReviewQuestionForCriteria(conceptId, targetCriterionIds)
      : undefined;

  return {
    conceptId,
    scenarioId: scenarioForReview(conceptId),
    parentSessionId: latestSession.id,
    basisAttemptIds: [...basisAttemptIdSet],
    targetCriterionIds,
    reviewQuestionId: matchedReviewQuestion?.id,
    targetedReviewAvailable: Boolean(matchedReviewQuestion),
    source,
    basis: source,
    priority: basePriority + sourceBonus + (isDue ? 5 : 0),
    reasonKind,
    reasonText,
    intervalDays,
    dueAt: new Date(dueTime).toISOString(),
    basisEvaluatedAt,
    isDue,
    weakItems,
  };
}

/**
 * Source-consistent rule-based review recommendation engine.
 * - Strictly separates `live` (Live AI) and `mock_experience` (Mock sample) pools; NEVER mixes them.
 * - Excludes pre-loaded sample history (`origin === "sample"`).
 * - Excludes ungraded free inputs (`mock_free_ungraded`) and `legacy_unverified` records.
 * - Anchors `dueAt` to `attempt.submittedAt` (effective evaluation time), never `session.updatedAt`.
 */
export function buildReviewRecommendations(
  sessions: LearningSession[],
  now = new Date(),
  filter: DataFilter = "all",
): ReviewRecommendation[] {
  if (filter === "sample") return [];

  const recommendations: ReviewRecommendation[] = [];
  const sourcesToCompute: ReviewSource[] =
    filter === "live"
      ? ["live"]
      : filter === "local_ai"
        ? ["local_ai"]
        : filter === "mock"
          ? ["mock_experience"]
          : ["live", "local_ai", "mock_experience"];

  const conceptIds = new Set<string>(concepts.map((c) => c.id));
  for (const s of sessions) {
    if (s.origin !== "sample" && s.conceptId) {
      conceptIds.add(s.conceptId);
    }
  }

  for (const conceptId of conceptIds) {
    for (const source of sourcesToCompute) {
      const rec = buildSingleSourceRecommendation(
        sessions,
        conceptId,
        source,
        now,
      );
      if (rec) recommendations.push(rec);
    }
  }

  return recommendations.sort((a, b) => b.priority - a.priority);
}
