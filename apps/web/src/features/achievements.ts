import type { IconName } from "../components/Icon";
import { concepts, scenarios } from "../data/catalog";
import { isLiveConceptSupported } from "../data/liveRubrics";
import type { Concept, LearningSession, ScenarioId } from "../types";
import {
  areAttemptsScoreComparable,
  canUseForDemoMastery,
  canUseForLearningMastery,
  canUseForLiveAnalytics,
  compareMisconceptionsByCriterion,
  deriveSessionVerificationStatus,
  getAttemptSource,
  getEffectiveEvaluation,
  getEvaluationScorePercent,
  getSessionSourceSummary,
  getSessionStageVerification,
  isIndependentAttempt,
  isSelfCheckAttempt,
  isUngradedAttempt,
} from "./evaluationSource";

export type MilestoneCategory = "behavior" | "experience" | "live_verified";

export interface Milestone {
  id: string;
  title: string;
  description: string;
  nextHint: string;
  icon: IconName;
  category: MilestoneCategory;
  achieved: boolean;
}

export interface MasterySummary {
  totalConcepts: number;
  /** Concepts that actually support Live AI evaluation (FIX-05: dynamic denominator, never hardcoded). */
  liveSupportedConceptIds: string[];
  liveSupportedCount: number;
  /** Strictly Live-AI verified independent unassisted transfer mastery (NEVER includes Mock, sample-assisted, or ungraded). */
  masteredConceptIds: string[];
  masteredCount: number;
  liveMasteredCount: number;
  liveMasteryPercent: number;
  /** Mock demo flow completions (kept strictly separate from real mastery). */
  demoCompletedConceptIds: string[];
  demoCompletedCount: number;
  /** Self-check completions on user/expanded concepts (kept strictly separate from Live AI mastery). */
  selfCheckedConceptIds: string[];
  selfCheckedCount: number;
  experiencedConceptIds: string[];
  experiencedCount: number;
  milestones: Milestone[];
  achievedMilestoneCount: number;
  liveMilestoneCount: number;
  experienceMilestoneCount: number;
  nextConceptId: string;
  nextScenarioId: ScenarioId;
}

export interface SessionGrowthSummary {
  firstScore: number | null;
  finalScore: number | null;
  delta: number | null;
  maxScore: number;
  sameRubricCompared: boolean;
  isLiveEvaluated: boolean;
  isMixedSource: boolean;
  hasUngradedOnly: boolean;
  hasSampleAssistedLive: boolean;
  verificationStatus: import("../types").LearningVerificationStatus;
  verifiedStages: string[];
  unverifiedStages: string[];
  isQuickCheck: boolean;
  isTargetedReview: boolean;
  revisedWithHint: boolean;
  verifiedItems: string[];
  correctedItems: string[];
  resolvedMisconceptionItems: string[];
  newlyIntroducedMisconceptionItems: string[];
  correctedMisconceptions: number;
  remainingMisconceptions: number;
  passedTransferUnassisted: boolean;
  liveTransferPassed: boolean;
  demoTransferPassed: boolean;
  transferAttempted: boolean;
  transferPassed: boolean;
  attemptCount: number;
}

export function masterySummary(
  sessions: LearningSession[],
  conceptCatalog: Concept[] = concepts,
): MasterySummary {
  const actual = sessions.filter((s) => s.origin !== "sample");
  const allAttempts = actual.flatMap((s) => s.attempts);
  const liveSupportedConceptIds = conceptCatalog
    .filter((c) => isLiveConceptSupported(c.id))
    .map((c) => c.id);
  const liveSupportedSet = new Set(liveSupportedConceptIds);

  // Real mastery: ONLY Live AI verified independent unassisted TRANSFER pass in non-quick-check session.
  const isLiveTransferMastered = (s: LearningSession) =>
    s.learningMode !== "quick_check" &&
    liveSupportedSet.has(s.conceptId) &&
    s.attempts.some(
      (a) =>
        a.phase === "TRANSFER" &&
        !a.assisted &&
        isIndependentAttempt(a) &&
        canUseForLearningMastery(a),
    );

  // Demo experience completion: Mock sample TRANSFER pass (never counted as real mastery).
  const isDemoTransferCompleted = (s: LearningSession) =>
    s.learningMode !== "quick_check" &&
    s.attempts.some(
      (a) => a.phase === "TRANSFER" && canUseForDemoMastery(a),
    );

  const liveMasteredSet = new Set(
    actual.filter(isLiveTransferMastered).map((s) => s.conceptId),
  );
  const demoCompletedSet = new Set(
    actual.filter(isDemoTransferCompleted).map((s) => s.conceptId),
  );
  const selfCheckedSet = new Set(
    actual
      .filter((s) => s.attempts.some((a) => isSelfCheckAttempt(a)))
      .map((s) => s.conceptId),
  );
  const experiencedSet = new Set(
    actual.filter((s) => s.attempts.length > 0).map((s) => s.conceptId),
  );

  // Behavior-based: user wrote their own first explanation (auto-filled or sample-assisted answers do NOT count).
  const hasIndependentFirstExplain = allAttempts.some(
    (a) =>
      a.phase === "EXPLAIN" &&
      isIndependentAttempt(a) &&
      a.answer.trim().length > 0,
  );

  // Experience-based: completed a full demo learning flow in Mock mode.
  const hasCompletedDemoFlow = actual.some(
    (s) =>
      s.status === "COMPLETED" &&
      s.learningMode !== "quick_check" &&
      s.attempts.some((a) => getAttemptSource(a) === "mock_sample") &&
      getSessionSourceSummary(s) !== "live_only",
  );

  // Live-verified: independently resolved a real Live AI misconception criterion (MISCONCEPTION -> MATCH) and passed revision.
  const hasRealFixedMisconception = actual.some((session) => {
    const liveExplains = session.attempts.filter(
      (a) =>
        a.phase === "EXPLAIN" &&
        canUseForLiveAnalytics(a) &&
        isIndependentAttempt(a),
    );
    const liveRevises = session.attempts.filter(
      (a) =>
        a.phase === "REVISE" &&
        canUseForLiveAnalytics(a) &&
        isIndependentAttempt(a),
    );
    for (const before of liveExplains) {
      for (const after of liveRevises) {
        const afterEv = getEffectiveEvaluation(after);
        if (!afterEv || afterEv.passed !== true) continue;
        const delta = compareMisconceptionsByCriterion(
          before,
          after,
          session.conceptId,
        );
        if (
          delta.resolvedCriterionIds.length > 0 &&
          delta.newlyIntroducedCriterionIds.length === 0
        ) {
          return true;
        }
      }
    }
    return false;
  });

  // Live-verified: passed TRANSFER independently without hints or sample-assistance using Live AI.
  const hasRealUnassistedTransfer = allAttempts.some(
    (a) =>
      a.phase === "TRANSFER" &&
      !a.assisted &&
      isIndependentAttempt(a) &&
      canUseForLearningMastery(a),
  );

  // Live-verified: independent self-assessment within ±15%p of comparable Live AI score.
  const hasRealCalibratedMeta = allAttempts.some((a) => {
    if (!canUseForLiveAnalytics(a) || !isIndependentAttempt(a) || a.selfScore === null) {
      return false;
    }
    const scorePct = getEvaluationScorePercent(getEffectiveEvaluation(a));
    return scorePct !== null && Math.abs(a.selfScore - scorePct) <= 15;
  });

  const milestones: Milestone[] = [
    {
      id: "first-explain",
      title: "첫 목소리",
      description: "예시 자동 입력 없이 내 말로 첫 설명을 작성했어요 (행동 성취)",
      nextHint: "직접 내 말로 첫 설명을 작성해 제출해 보세요",
      icon: "book",
      category: "behavior",
      achieved: hasIndependentFirstExplain,
    },
    {
      id: "demo-flow",
      title: "체험 흐름 완주",
      description: "체험 모드에서 설명·교정·응용 여정을 완주했어요 (체험 성취)",
      nextHint: "집중 학습 체험 여정을 끝까지 완주해 보세요",
      icon: "trophy",
      category: "experience",
      achieved: hasCompletedDemoFlow,
    },
    {
      id: "misconception-fixed",
      title: "실제 오개념 교정",
      description: "실제 AI 진단에서 발견된 오개념 항목을 근거와 함께 바로잡았어요",
      nextHint: "실제 AI 모드에서 오개념을 수정해 재설명 통과를 달성해 보세요",
      icon: "shield",
      category: "live_verified",
      achieved: hasRealFixedMisconception,
    },
    {
      id: "transfer-clear",
      title: "실제 응용 통과",
      description: "실제 AI 평가에서 힌트 없이 새 상황 응용을 통과했어요",
      nextHint: "실제 AI 모드에서 마지막 응용 단계를 도움 없이 통과해 보세요",
      icon: "target",
      category: "live_verified",
      achieved: hasRealUnassistedTransfer,
    },
    {
      id: "calibrated-mind",
      title: "정확한 자기평가",
      description: "실제 AI 평가와 예상 이해도 격차를 ±15%p 이내로 맞췄어요",
      nextHint: "실제 AI 평가에서 자기평가 격차 ±15%p 이내를 달성해 보세요",
      icon: "trend",
      category: "live_verified",
      achieved: hasRealCalibratedMeta,
    },
  ];

  const nextConcept =
    conceptCatalog.find((c) => !liveMasteredSet.has(c.id)) ??
    conceptCatalog[0] ??
    concepts[0];
  const recommendedScenario =
    scenarios.find((s) => s.conceptId === nextConcept.id && s.id !== "hold") ??
    scenarios.find((s) => s.conceptId === nextConcept.id) ??
    scenarios[0];

  const liveSupportedCount = liveSupportedConceptIds.length;
  const liveMasteryPercent =
    liveSupportedCount > 0
      ? Math.round((liveMasteredSet.size / liveSupportedCount) * 100)
      : 0;

  return {
    totalConcepts: conceptCatalog.length,
    liveSupportedConceptIds,
    liveSupportedCount,
    masteredConceptIds: [...liveMasteredSet],
    masteredCount: liveMasteredSet.size,
    liveMasteredCount: liveMasteredSet.size,
    liveMasteryPercent,
    demoCompletedConceptIds: [...demoCompletedSet],
    demoCompletedCount: demoCompletedSet.size,
    selfCheckedConceptIds: [...selfCheckedSet],
    selfCheckedCount: selfCheckedSet.size,
    experiencedConceptIds: [...experiencedSet],
    experiencedCount: experiencedSet.size,
    milestones,
    achievedMilestoneCount: milestones.filter((m) => m.achieved).length,
    liveMilestoneCount: milestones.filter(
      (m) => m.category === "live_verified" && m.achieved,
    ).length,
    experienceMilestoneCount: milestones.filter(
      (m) => m.category !== "live_verified" && m.achieved,
    ).length,
    nextConceptId: nextConcept.id,
    nextScenarioId: recommendedScenario.id,
  };
}

export function sessionGrowthSummary(
  session: LearningSession,
): SessionGrowthSummary {
  const sourceSummary = getSessionSourceSummary(session);
  const isLiveEvaluated =
    sourceSummary === "live_only" || sourceSummary === "local_ai_only";
  const isMixedSource = sourceSummary === "mixed";
  const hasUngradedOnly = sourceSummary === "ungraded_only";

  const evaluatedAttempts = session.attempts.filter(
    (a) => getEffectiveEvaluation(a) !== null && !isUngradedAttempt(a),
  );

  const firstExplain = evaluatedAttempts.find((a) => {
    const ev = getEffectiveEvaluation(a);
    return a.phase === "EXPLAIN" && ev !== null && ev.total !== null;
  });
  const latestRevise = [...evaluatedAttempts].reverse().find((a) => {
    const ev = getEffectiveEvaluation(a);
    return a.phase === "REVISE" && ev !== null && ev.total !== null;
  });
  const latestTransfer = [...session.attempts]
    .reverse()
    .find((a) => a.phase === "TRANSFER");

  const sameRubricCompared = Boolean(
    firstExplain &&
      latestRevise &&
      areAttemptsScoreComparable(
        firstExplain,
        latestRevise,
        session.conceptId,
        session.conceptId,
      ),
  );

  const firstEval = firstExplain ? getEffectiveEvaluation(firstExplain) : null;
  const reviseEval = latestRevise ? getEffectiveEvaluation(latestRevise) : null;

  const firstScore = firstEval?.total ?? null;
  const finalScore = sameRubricCompared
    ? (reviseEval?.total ?? null)
    : firstScore;
  const maxScore = firstEval?.maxScore ?? reviseEval?.maxScore ?? 10;
  const delta =
    sameRubricCompared && firstScore !== null && finalScore !== null
      ? Number((finalScore - firstScore).toFixed(1))
      : null;

  const compareAfter =
    (sameRubricCompared ? latestRevise : undefined) ??
    [...evaluatedAttempts].reverse()[0] ??
    firstExplain;
  const compareAfterEval = compareAfter
    ? getEffectiveEvaluation(compareAfter)
    : null;

  const misconceptionDelta = compareMisconceptionsByCriterion(
    firstExplain,
    sameRubricCompared ? latestRevise : undefined,
    session.conceptId,
  );

  const afterMisconceptions = (compareAfterEval?.judgments ?? []).filter(
    (j) => j.verdict === "MISCONCEPTION",
  );

  const verifiedItems = (compareAfterEval?.judgments ?? [])
    .filter((j) => j.verdict === "MATCH")
    .map((j) => j.title);

  const correctedItems =
    sameRubricCompared && firstEval && reviseEval
      ? firstEval.judgments
          .filter(
            (beforeJ) =>
              (beforeJ.verdict === "MISCONCEPTION" ||
                beforeJ.verdict === "MISSING") &&
              reviseEval.judgments.some(
                (afterJ) =>
                  (afterJ.criterionId || afterJ.code) ===
                    (beforeJ.criterionId || beforeJ.code) &&
                  afterJ.verdict === "MATCH",
              ),
          )
          .map((j) => j.title)
      : [];

  const liveTransferPassed = session.attempts.some(
    (a) =>
      a.phase === "TRANSFER" &&
      !a.assisted &&
      isIndependentAttempt(a) &&
      canUseForLearningMastery(a),
  );
  const demoTransferPassed = session.attempts.some(
    (a) =>
      a.phase === "TRANSFER" &&
      !a.assisted &&
      canUseForDemoMastery(a),
  );
  const latestTransferEval = latestTransfer
    ? getEffectiveEvaluation(latestTransfer)
    : null;
  const hasSampleAssistedLive = session.attempts.some(
    (a) => canUseForLiveAnalytics(a) && !isIndependentAttempt(a),
  );
  const stageVerification = getSessionStageVerification(session);
  const verificationStatus = deriveSessionVerificationStatus(session);

  return {
    firstScore,
    finalScore,
    delta,
    maxScore,
    sameRubricCompared,
    isLiveEvaluated,
    isMixedSource,
    hasUngradedOnly,
    hasSampleAssistedLive,
    verificationStatus,
    verifiedStages: stageVerification.verifiedStages,
    unverifiedStages: stageVerification.unverifiedStages,
    isQuickCheck: session.learningMode === "quick_check",
    isTargetedReview: Boolean(
      session.learningMode === "review" &&
        session.reviewTargetCriterionIds &&
        session.reviewTargetCriterionIds.length > 0,
    ),
    revisedWithHint: Boolean(latestRevise?.assisted),
    verifiedItems,
    correctedItems,
    resolvedMisconceptionItems: misconceptionDelta.resolvedTitles,
    newlyIntroducedMisconceptionItems: misconceptionDelta.newlyIntroducedTitles,
    correctedMisconceptions: misconceptionDelta.resolvedCriterionIds.length,
    remainingMisconceptions: afterMisconceptions.length,
    passedTransferUnassisted: liveTransferPassed,
    liveTransferPassed,
    demoTransferPassed,
    transferAttempted: Boolean(latestTransfer),
    transferPassed:
      latestTransfer !== undefined &&
      (getAttemptSource(latestTransfer) === "live_user" ||
        getAttemptSource(latestTransfer) === "local_ai_user") &&
      isIndependentAttempt(latestTransfer) &&
      latestTransferEval?.passed === true,
    attemptCount: session.attempts.length,
  };
}
