import { concepts, scenarios } from "../data/catalog";
import type { LearningSession, ScenarioId } from "../types";
import { isLiveAttempt, sessionSourceKind } from "./analytics";

export type ReviewReasonKind =
  | "MISCONCEPTION"
  | "MISSING_CORE"
  | "TRANSFER_FAILED"
  | "DUE_FOR_REVIEW"
  | "COMPLETED";

export interface ReviewRecommendation {
  conceptId: string;
  scenarioId: ScenarioId;
  parentSessionId: string;
  priority: number;
  reasonKind: ReviewReasonKind;
  reasonText: string;
  intervalDays: number;
  dueAt: string;
  isDue: boolean;
  basis: "live" | "mock_experience";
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

/**
 * Rule-based MVP review recommendation engine.
 * - Excludes pre-loaded sample history (`origin === "sample"`).
 * - Never fabricates weak concepts when no user attempts exist.
 * - Clearly labels whether recommendations come from Live AI or Mock experience records.
 */
export function buildReviewRecommendations(
  sessions: LearningSession[],
  now = new Date(),
): ReviewRecommendation[] {
  const userSessions = sessions.filter(
    (s) => s.origin !== "sample" && s.attempts.length > 0,
  );
  if (!userSessions.length) return [];

  const recommendations: ReviewRecommendation[] = [];

  for (const concept of concepts) {
    const conceptSessions = userSessions
      .filter((s) => s.conceptId === concept.id)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    if (!conceptSessions.length) continue;

    const latest = conceptSessions[0];
    const lastAttempt = latest.attempts.at(-1);
    if (!lastAttempt) continue;

    const hasLive = conceptSessions.some((s) => sessionSourceKind(s) === "live");
    const basis: ReviewRecommendation["basis"] = hasLive
      ? "live"
      : "mock_experience";

    const latestJudgments = lastAttempt.evaluation.judgments;
    const unresolvedMisconceptions = latestJudgments
      .filter((j) => j.verdict === "MISCONCEPTION")
      .map((j) => j.title);
    const unresolvedMissing = latestJudgments
      .filter((j) => j.verdict === "MISSING")
      .map((j) => j.title);
    const transferFailed =
      lastAttempt.phase === "TRANSFER" &&
      lastAttempt.evaluation.passed === false;
    const isIndependentReviewPass =
      latest.learningMode === "review" &&
      lastAttempt.evaluation.passed === true &&
      !lastAttempt.assisted;
    const isUnassistedTransferPass =
      latest.attempts.some(
        (a) =>
          a.phase === "TRANSFER" &&
          a.evaluation.passed === true &&
          !a.assisted &&
          (hasLive ? isLiveAttempt(a) : true),
      );
    const isRevisionPass =
      latest.learningStatus === "REVISION_PASSED" ||
      (lastAttempt.phase === "REVISE" && lastAttempt.evaluation.passed === true);

    let intervalDays: number = REVIEW_INTERVAL_DAYS.FAILED_OR_MISCONCEPTION;
    let reasonKind: ReviewReasonKind = "COMPLETED";
    let reasonText = "학습을 마친 개념이에요. 주기적으로 다시 설명해 보세요.";
    let basePriority = 10;

    if (unresolvedMisconceptions.length > 0) {
      intervalDays = REVIEW_INTERVAL_DAYS.FAILED_OR_MISCONCEPTION;
      reasonKind = "MISCONCEPTION";
      reasonText = `미해결 오개념(${unresolvedMisconceptions[0]})이 있어 당일 재설명을 권장해요.`;
      basePriority = 100;
    } else if (transferFailed) {
      intervalDays = REVIEW_INTERVAL_DAYS.FAILED_OR_MISCONCEPTION;
      reasonKind = "TRANSFER_FAILED";
      reasonText = "새 상황 응용에서 막힌 부분이 있어 당일 복습을 권장해요.";
      basePriority = 85;
    } else if (
      unresolvedMissing.length > 0 ||
      lastAttempt.evaluation.passed === false
    ) {
      intervalDays = REVIEW_INTERVAL_DAYS.FAILED_OR_MISCONCEPTION;
      reasonKind = "MISSING_CORE";
      reasonText = unresolvedMissing.length
        ? `핵심 항목(${unresolvedMissing[0]})이 빠져 당일 보완을 권장해요.`
        : "통과 기준에 못 미쳐 당일 재설명을 권장해요.";
      basePriority = 90;
    } else if (isIndependentReviewPass) {
      intervalDays = REVIEW_INTERVAL_DAYS.INDEPENDENT_REVIEW_PASSED;
      reasonKind = "COMPLETED";
      reasonText = "독립 복습을 통과했어요. 7일 뒤 다시 점검해 보세요.";
      basePriority = 15;
    } else if (isUnassistedTransferPass) {
      intervalDays = REVIEW_INTERVAL_DAYS.UNASSISTED_TRANSFER_PASSED;
      reasonKind = "COMPLETED";
      reasonText = "도움 없이 응용을 통과했어요. 3일 뒤 복습을 권장해요.";
      basePriority = 20;
    } else if (isRevisionPass || lastAttempt.evaluation.passed === true) {
      intervalDays = REVIEW_INTERVAL_DAYS.REVISION_PASSED;
      reasonKind = "COMPLETED";
      reasonText =
        latest.learningMode === "quick_check"
          ? "빠른 진단을 마쳤어요. 내일 집중 학습이나 복습으로 응용까지 확인해 보세요."
          : "교정 통과 후 다음 날 복습으로 기억을 굳혀 보세요.";
      basePriority = 35;
    }

    const baseTime = new Date(latest.updatedAt).getTime();
    const dueTime = baseTime + intervalDays * DAY_MS;
    const isDue = now.getTime() >= dueTime;

    if (isDue && reasonKind === "COMPLETED") {
      reasonKind = "DUE_FOR_REVIEW";
      reasonText = `권장 복습일(${intervalDays}일 주기)이 지났어요. 지금 다시 설명해 보세요.`;
      basePriority = 70;
    }

    recommendations.push({
      conceptId: concept.id,
      scenarioId: scenarioForReview(concept.id),
      parentSessionId: latest.id,
      priority: basePriority + (isDue ? 5 : 0),
      reasonKind,
      reasonText,
      intervalDays,
      dueAt: new Date(dueTime).toISOString(),
      isDue,
      basis,
      weakItems: [...unresolvedMisconceptions, ...unresolvedMissing].slice(0, 3),
    });
  }

  return recommendations.sort((a, b) => b.priority - a.priority);
}
