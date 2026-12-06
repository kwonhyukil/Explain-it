import type { Evaluation, Judgment, Phase, Verdict } from "../types";
import {
  evidenceById,
  getRubricById,
  rubrics,
  scoreJudgmentsDetailed,
  transferRubrics,
} from "./rubrics";
import { highlightTextFor } from "./highlights";

interface Fixture {
  phase: Phase;
  verdicts: Verdict[];
  missingScores?: Record<number, number>;
  summary: string;
  nextAction: Evaluation["nextAction"];
  highlight?: { criterion: number; text: string };
}

const fixtures: Record<string, Fixture> = {
  explain_pass: {
    phase: "EXPLAIN",
    verdicts: ["MATCH", "MATCH", "MATCH", "MATCH", "MATCH"],
    summary: "다섯 학습 목표를 포함한 시연 답변입니다.",
    nextAction: "CONTINUE",
  },
  misconception: {
    phase: "EXPLAIN",
    verdicts: ["MATCH", "MATCH", "MISSING", "MISCONCEPTION", "MISSING"],
    missingScores: { 2: 0, 4: 0 },
    summary: "격리성을 원자성과 혼동하고 일관성·지속성 설명이 부족한 예시입니다.",
    nextAction: "REVISE",
    highlight: {
      criterion: 3,
      text: "격리성은 실패한 이체를 모두 되돌리는 성질이다.",
    },
  },
  missing: {
    phase: "EXPLAIN",
    verdicts: ["MATCH", "MATCH", "MATCH", "MISSING", "MISSING"],
    missingScores: { 4: 0 },
    summary: "확정·취소 조건과 상황 적용이 부족한 예시입니다.",
    nextAction: "REVISE",
  },
  index_missing: {
    phase: "EXPLAIN",
    verdicts: ["MATCH", "MATCH", "MISSING", "MISSING", "MISSING"],
    missingScores: { 3: 0, 4: 0 },
    summary:
      "조회 이점은 언급했지만 인덱스 쓰기 갱신 비용과 설계 균형이 부족한 예시입니다.",
    nextAction: "REVISE",
  },
  gap_sample: {
    phase: "EXPLAIN",
    verdicts: ["MATCH", "MISSING", "MISSING", "MISSING", "MISSING"],
    missingScores: { 1: 1, 2: 1, 3: 0, 4: 0 },
    summary: "높은 자기평가와 낮은 시연 점수를 비교하는 예시입니다.",
    nextAction: "REVISE",
  },
  hold: {
    phase: "EXPLAIN",
    verdicts: ["MATCH", "MATCH", "HOLD", "MATCH", "MATCH"],
    summary: "근거 fixture가 없는 항목이 있어 전체 판정을 보류합니다.",
    nextAction: "REQUEST_REVIEW",
  },
  revise_pass: {
    phase: "REVISE",
    verdicts: ["MATCH", "MATCH", "MATCH", "MATCH", "MATCH"],
    summary: "수정된 예시 답변은 루브릭 항목을 충족합니다.",
    nextAction: "CONTINUE",
  },
  transfer_revise: {
    phase: "REVISE",
    verdicts: ["MATCH", "MATCH", "MATCH", "MATCH", "MATCH"],
    summary: "응용 실패의 원리를 다시 정리한 예시입니다.",
    nextAction: "CONTINUE",
  },
  transfer_fail: {
    phase: "TRANSFER",
    verdicts: ["MATCH", "MISSING", "MISSING", "MISCONCEPTION", "MISSING"],
    summary: "부분 처리 판단이 잘못된 응용 예시입니다.",
    nextAction: "REVISE",
  },
  transfer_pass: {
    phase: "TRANSFER",
    verdicts: ["MATCH", "MATCH", "MATCH", "MATCH", "MATCH"],
    summary: "도움 없는 새 상황 응용 예시가 기준을 충족합니다.",
    nextAction: "FINISH",
  },
  // Dedicated 3-criterion Quick-Check fixtures
  quick_pass: {
    phase: "EXPLAIN",
    verdicts: ["MATCH", "MATCH", "MATCH"],
    summary: "빠른 이해도 확인 질문의 핵심 항목을 정확히 설명한 예시입니다.",
    nextAction: "FINISH",
  },
  quick_misconception: {
    phase: "EXPLAIN",
    verdicts: ["MATCH", "MISCONCEPTION", "MISSING"],
    missingScores: { 2: 0 },
    summary:
      "부분 실패 상황에서 출금만 확정해도 된다고 판단한 원자성 오개념 예시입니다.",
    nextAction: "REVISE",
  },
  quick_missing: {
    phase: "EXPLAIN",
    verdicts: ["MATCH", "MATCH", "MISSING"],
    missingScores: { 2: 0 },
    summary:
      "핵심 판단은 맞았지만 이유나 균형 기준 설명이 빠진 빠른 확인 예시입니다.",
    nextAction: "REVISE",
  },
  quick_hold: {
    phase: "EXPLAIN",
    verdicts: ["MATCH", "HOLD", "MATCH"],
    summary:
      "빠른 확인 항목 중 근거가 부족한 부분이 있어 전체 판정을 보류합니다.",
    nextAction: "REQUEST_REVIEW",
  },
  // Dedicated Targeted-Review fixtures (variable 2-3 criteria)
  review_pass: {
    phase: "EXPLAIN",
    verdicts: ["MATCH", "MATCH"],
    summary: "선택한 취약 평가 항목의 맞춤형 복습 기준을 충족한 예시입니다.",
    nextAction: "FINISH",
  },
  review_missing: {
    phase: "EXPLAIN",
    verdicts: ["MATCH", "MISSING"],
    missingScores: { 1: 0 },
    summary: "맞춤형 복습 항목의 이유나 상황 연결이 부족한 예시입니다.",
    nextAction: "REVISE",
  },
};

export function evaluationFor(
  key: string,
  attemptId: string,
  conceptId: string,
  sampleAnswer = "",
  rubricId?: string,
): Evaluation {
  const fixture = fixtures[key];
  if (!fixture) throw new Error(`Unknown demo evaluation: ${key}`);

  const resolvedDef = rubricId ? getRubricById(rubricId) : undefined;
  const fallbackRaw = (
    fixture.phase === "TRANSFER" ? transferRubrics : rubrics
  )[conceptId];
  const rubricVersion = resolvedDef?.version ?? fallbackRaw?.version;
  const criteria = resolvedDef?.criteria ?? fallbackRaw?.criteria;
  const resolvedRubricId =
    resolvedDef?.id ??
    `${conceptId}-${fixture.phase === "TRANSFER" ? "transfer" : "explain"}`;
  const resolvedScope =
    resolvedDef?.scope ??
    (fixture.phase === "TRANSFER" ? "transfer" : "full_explanation");

  if (!criteria || !rubricVersion) {
    throw new Error(`Unknown demo rubric: ${rubricId ?? conceptId}`);
  }

  const judgments: Judgment[] = criteria.map((criterion, index) => {
    const verdict =
      fixture.verdicts[index] ??
      fixture.verdicts[fixture.verdicts.length - 1] ??
      "MATCH";
    const evidence =
      verdict === "HOLD"
        ? []
        : criterion.evidenceIds.map((id) => evidenceById[id]);
    if (verdict !== "HOLD" && evidence.some((item) => !item)) {
      throw new Error(`Missing evidence for ${criterion.criterionId}`);
    }
    const defaultPartial =
      criterion.maxScore > 1 ? Math.min(1, criterion.maxScore - 1) : 0;
    const score =
      verdict === "HOLD"
        ? null
        : verdict === "MATCH"
          ? criterion.maxScore
          : verdict === "MISSING"
            ? (fixture.missingScores?.[index] ?? defaultPartial)
            : 0;
    const highlight =
      highlightTextFor(conceptId, key, index) ??
      (fixture.highlight?.criterion === index
        ? fixture.highlight.text
        : undefined);
    const start = highlight ? sampleAnswer.indexOf(highlight) : -1;
    if (highlight && sampleAnswer && start < 0) {
      throw new Error(`Invalid highlight for ${key}`);
    }
    return {
      code: criterion.criterionId,
      criterionId: criterion.criterionId,
      title: criterion.title,
      verdict,
      score,
      maxScore: criterion.maxScore,
      weight: criterion.weight,
      reason:
        verdict === "MATCH"
          ? `${criterion.description}을 포함한 시연 답변입니다.`
          : verdict === "MISSING"
            ? `${criterion.description} 설명이 누락되거나 부분적입니다.`
            : verdict === "MISCONCEPTION"
              ? `${criterion.description}과 다른 뜻으로 설명한 시연 답변입니다.`
              : "이 항목에 충분한 근거 fixture가 없습니다.",
      evidence,
      highlight,
      highlightRange:
        start >= 0 && highlight
          ? { start, end: start + highlight.length }
          : undefined,
    };
  });

  const { total, passed, maxScore, scorePercent } = scoreJudgmentsDetailed(
    judgments,
    criteria,
    resolvedDef?.passThreshold ?? 80,
  );

  return {
    id: `${attemptId}-evaluation`,
    phase: fixture.phase,
    rubricId: resolvedRubricId,
    rubricScope: resolvedScope,
    rubricVersion,
    maxScore,
    scorePercent,
    total,
    passed,
    judgments,
    summary: fixture.summary,
    nextAction: fixture.nextAction,
  };
}
