import type { IconName } from "../components/Icon";
import { concepts, scenarios } from "../data/catalog";
import type { LearningSession, ScenarioId } from "../types";
import { isLiveAttempt } from "./analytics";

export interface Milestone {
  id: string;
  title: string;
  description: string;
  nextHint: string;
  icon: IconName;
  achieved: boolean;
}

export interface MasterySummary {
  totalConcepts: number;
  masteredConceptIds: string[];
  masteredCount: number;
  liveMasteredCount: number;
  experiencedCount: number;
  milestones: Milestone[];
  achievedMilestoneCount: number;
  nextConceptId: string;
  nextScenarioId: ScenarioId;
}

export interface SessionGrowthSummary {
  firstScore: number | null;
  finalScore: number | null;
  delta: number | null;
  sameRubricCompared: boolean;
  isLiveEvaluated: boolean;
  isQuickCheck: boolean;
  verifiedItems: string[];
  correctedItems: string[];
  correctedMisconceptions: number;
  remainingMisconceptions: number;
  passedTransferUnassisted: boolean;
  transferAttempted: boolean;
  transferPassed: boolean;
  attemptCount: number;
}

export function masterySummary(sessions: LearningSession[]): MasterySummary {
  const actual = sessions.filter((s) => s.origin !== "sample");
  const allAttempts = actual.flatMap((s) => s.attempts);

  // Quick Check (1-step explain only) MUST NOT be counted as full transfer-verified concept mastery.
  const isTransferMasteredSession = (s: LearningSession) =>
    s.learningMode !== "quick_check" &&
    (s.learningStatus === "TRANSFER_PASSED" ||
      (s.status === "COMPLETED" &&
        s.attempts.some(
          (a) => a.phase === "TRANSFER" && a.evaluation.passed === true,
        )));

  const masteredSet = new Set(
    actual.filter(isTransferMasteredSession).map((s) => s.conceptId),
  );

  const liveMasteredSet = new Set(
    actual
      .filter(
        (s) =>
          isTransferMasteredSession(s) &&
          s.attempts.some(
            (a) =>
              a.phase === "TRANSFER" &&
              a.evaluation.passed === true &&
              isLiveAttempt(a),
          ),
      )
      .map((s) => s.conceptId),
  );

  const experiencedSet = new Set(
    actual.filter((s) => s.attempts.length > 0).map((s) => s.conceptId),
  );

  const hasFirstExplain = allAttempts.some((a) => a.phase === "EXPLAIN");

  const hasFixedMisconception = actual.some((session) => {
    const hadMisconception = session.attempts.some((a) =>
      a.evaluation.judgments.some((j) => j.verdict === "MISCONCEPTION"),
    );
    const passedRevision = session.attempts.some(
      (a) => a.phase === "REVISE" && a.evaluation.passed === true,
    );
    return hadMisconception && passedRevision;
  });

  const hasUnassistedTransfer = allAttempts.some(
    (a) =>
      a.phase === "TRANSFER" &&
      a.evaluation.passed === true &&
      !a.assisted,
  );

  const hasCalibratedMeta = allAttempts.some(
    (a) =>
      a.selfScore !== null &&
      a.evaluation.total !== null &&
      Math.abs(a.selfScore - a.evaluation.total * 10) <= 15,
  );

  const hasMultiConcept = experiencedSet.size >= 2;

  const milestones: Milestone[] = [
    {
      id: "first-explain",
      title: "첫 목소리",
      description: "전공 개념을 내 말로 처음 설명했어요",
      nextHint: "아무 개념이나 첫 설명을 제출해 보세요",
      icon: "book",
      achieved: hasFirstExplain,
    },
    {
      id: "misconception-fixed",
      title: "오개념 격파",
      description: "오개념 근거를 확인하고 교정 통과했어요",
      nextHint: "오개념을 수정해 재설명 통과를 달성해 보세요",
      icon: "shield",
      achieved: hasFixedMisconception,
    },
    {
      id: "transfer-clear",
      title: "응용 돌파",
      description: "힌트 없이 새 상황 응용 검증을 통과했어요",
      nextHint: "마지막 응용 단계를 도움 없이 통과해 보세요",
      icon: "target",
      achieved: hasUnassistedTransfer,
    },
    {
      id: "calibrated-mind",
      title: "정확한 메타인지",
      description: "예상 이해도와 진단 격차를 ±15%p 이내로 맞췄어요",
      nextHint: "자기평가 점수를 입력해 격차 ±15%p 이내를 달성해 보세요",
      icon: "trend",
      achieved: hasCalibratedMeta,
    },
    {
      id: "concept-explorer",
      title: "개념 탐험가",
      description: "서로 다른 2개 이상의 전공 개념을 체험했어요",
      nextHint: "다른 전공 개념도 하나 더 도전해 보세요",
      icon: "trophy",
      achieved: hasMultiConcept,
    },
  ];

  const nextConcept =
    concepts.find((c) => !masteredSet.has(c.id)) ?? concepts[0];
  const recommendedScenario =
    scenarios.find((s) => s.conceptId === nextConcept.id && s.id !== "hold") ??
    scenarios.find((s) => s.conceptId === nextConcept.id) ??
    scenarios[0];

  return {
    totalConcepts: concepts.length,
    masteredConceptIds: [...masteredSet],
    masteredCount: masteredSet.size,
    liveMasteredCount: liveMasteredSet.size,
    experiencedCount: experiencedSet.size,
    milestones,
    achievedMilestoneCount: milestones.filter((m) => m.achieved).length,
    nextConceptId: nextConcept.id,
    nextScenarioId: recommendedScenario.id,
  };
}

export function sessionGrowthSummary(
  session: LearningSession,
): SessionGrowthSummary {
  const firstExplain = session.attempts.find(
    (a) => a.phase === "EXPLAIN" && a.evaluation.total !== null,
  );
  const latestRevise = [...session.attempts]
    .reverse()
    .find((a) => a.phase === "REVISE" && a.evaluation.total !== null);
  const latestTransfer = [...session.attempts]
    .reverse()
    .find((a) => a.phase === "TRANSFER");

  // Only compare score deltas when EXPLAIN and REVISE use the exact same rubric version and origin.
  const sameRubricCompared = Boolean(
    firstExplain &&
      latestRevise &&
      firstExplain.evaluation.rubricVersion ===
        latestRevise.evaluation.rubricVersion &&
      isLiveAttempt(firstExplain) === isLiveAttempt(latestRevise),
  );

  const firstScore = firstExplain?.evaluation.total ?? null;
  const finalScore = sameRubricCompared
    ? (latestRevise?.evaluation.total ?? null)
    : firstScore;
  const delta =
    sameRubricCompared && firstScore !== null && finalScore !== null
      ? finalScore - firstScore
      : null;

  const firstMisconceptions =
    firstExplain?.evaluation.judgments.filter(
      (j) => j.verdict === "MISCONCEPTION",
    ) ?? [];
  const compareAfter = latestRevise ?? latestTransfer ?? firstExplain;
  const afterMisconceptions =
    compareAfter?.evaluation.judgments.filter(
      (j) => j.verdict === "MISCONCEPTION",
    ) ?? [];

  const verifiedItems = (compareAfter?.evaluation.judgments ?? [])
    .filter((j) => j.verdict === "MATCH")
    .map((j) => j.title);

  const correctedItems =
    latestRevise && firstExplain
      ? firstExplain.evaluation.judgments
          .filter(
            (beforeJ) =>
              (beforeJ.verdict === "MISCONCEPTION" ||
                beforeJ.verdict === "MISSING") &&
              latestRevise.evaluation.judgments.some(
                (afterJ) =>
                  afterJ.code === beforeJ.code && afterJ.verdict === "MATCH",
              ),
          )
          .map((j) => j.title)
      : [];

  return {
    firstScore,
    finalScore,
    delta,
    sameRubricCompared,
    isLiveEvaluated: session.attempts.some(isLiveAttempt),
    isQuickCheck: session.learningMode === "quick_check",
    verifiedItems,
    correctedItems,
    correctedMisconceptions: Math.max(
      0,
      firstMisconceptions.length - afterMisconceptions.length,
    ),
    remainingMisconceptions: afterMisconceptions.length,
    passedTransferUnassisted: session.attempts.some(
      (a) =>
        a.phase === "TRANSFER" &&
        a.evaluation.passed === true &&
        !a.assisted,
    ),
    transferAttempted: Boolean(latestTransfer),
    transferPassed: latestTransfer?.evaluation.passed === true,
    attemptCount: session.attempts.length,
  };
}
