import { verifiedQuote } from "./diagnostic43";
import type {
  Evidence,
  Judgment,
  LiveEvaluation,
  MetacognitiveRisk,
  Phase,
} from "../types";
import type { LiveRubric } from "../data/liveRubrics";

export const PASS_SCORE_THRESHOLD = 80;

function citedEvidence(
  source: LiveRubric["approvedSources"][number],
  item: LiveRubric["rubricItems"][number],
  label: string,
  kind: "fixture" | "verified",
): Evidence {
  const evidence: Evidence = {
    id: source.id, source: source.materialTitle || label, locator: source.page,
    quote: source.text, kind, groundingKind: item.groundingKind,
  };
  if (kind === "fixture") return evidence;
  const snippet = typeof item.sourceQuote === "string" ? item.sourceQuote.trim() : "";
  // Grounding is evaluated across all allowed chunks, but the model selects one.
  // Preserve legacy metadata when sourceQuote was absent; the reader remains conservative.
  if (item.groundingKind === "verbatim_quote" && snippet && source.text.includes(snippet)) {
    evidence.quote = snippet;
  } else if (item.groundingKind === "ai_summary" && snippet) {
    evidence.quote = snippet;
  } else if (item.sourceQuote !== undefined && item.groundingKind !== "unverified") {
    evidence.groundingKind = "related_excerpt";
  }
  return {
    ...evidence, chunkId: source.id, documentId: source.documentId,
    documentVersion: source.documentVersion, criterionTitle: item.keyword,
    sourcePassage: snippet && (evidence.groundingKind === "verbatim_quote" ||
      evidence.groundingKind === "ai_summary") ? source.text : undefined,
  };
}

export interface CandidateItem {
  rubricId: string;
  status: "MATCHED" | "MISCONCEPTION" | "MISSING";
  evidenceId: string | null;
  detail: string;
  studentQuote?: string | null;
}

export interface Candidate {
  rubricResults: CandidateItem[];
  hasUnsupportedClaim: boolean;
  evidenceConflict: boolean;
  hintForNextStep: string;
}

export interface PolicyInput {
  candidate: Candidate;
  rubric: LiveRubric;
  answerLength: number;
  answer?: string;
  forcedHold?: boolean;
  selfScore: number | null;
  phase: Phase;
  attemptCount?: number;
  evidenceSourceLabel?: string;
  evidenceKind?: "fixture" | "verified";
}

export function classifyMetacognitiveGap(gap: number): MetacognitiveRisk {
  if (gap >= 25) return "OVERCONFIDENT";
  if (gap <= -20) return "UNDERCONFIDENT";
  return "CALIBRATED";
}

export function evaluatePolicy({
  candidate,
  rubric,
  answerLength,
  answer,
  forcedHold,
  selfScore,
  phase,
  attemptCount = 1,
  evidenceSourceLabel = "시연용 개념 카드 fixture",
  evidenceKind = "fixture",
}: PolicyInput): LiveEvaluation {
  if (
    !rubric ||
    !Array.isArray(rubric.rubricItems) ||
    rubric.rubricItems.length === 0 ||
    !Array.isArray(rubric.approvedSources) ||
    !Number.isInteger(answerLength) ||
    answerLength < 0 ||
    !Number.isInteger(attemptCount) ||
    attemptCount < 1 ||
    (selfScore !== null &&
      (!Number.isFinite(selfScore) || selfScore < 0 || selfScore > 100))
  ) {
    throw new Error("정책 입력이 올바르지 않습니다.");
  }

  // Validate variable-length rubric integrity (unique IDs, positive weights, sum === 100).
  const uniqueItemIds = new Set(rubric.rubricItems.map((item) => item.id));
  if (uniqueItemIds.size !== rubric.rubricItems.length) {
    throw new Error("루브릭 항목 ID가 중복되었습니다.");
  }
  const totalWeight = rubric.rubricItems.reduce((sum, item) => {
    if (!Number.isFinite(item.weight) || item.weight <= 0) {
      throw new Error("루브릭 항목 배점이 올바르지 않습니다.");
    }
    return sum + item.weight;
  }, 0);
  if (totalWeight !== 100) {
    throw new Error("루브릭 배점 합계가 100이어야 합니다.");
  }

  if (
    !Array.isArray(candidate.rubricResults) ||
    candidate.rubricResults.length !== rubric.rubricItems.length ||
    new Set(candidate.rubricResults.map((item) => item.rubricId)).size !==
      rubric.rubricItems.length ||
    typeof candidate.hasUnsupportedClaim !== "boolean" ||
    typeof candidate.evidenceConflict !== "boolean" ||
    typeof candidate.hintForNextStep !== "string"
  ) {
    throw new Error("AI 평가 항목 형식이 올바르지 않습니다.");
  }

  const sourceById = new Map(
    rubric.approvedSources.map((source) => [source.id, source]),
  );
  let invalidMatchedEvidence = false;

  const judgments: Judgment[] = rubric.rubricItems.map((item) => {
    const found = candidate.rubricResults.find(
      (value) => value.rubricId === item.id,
    );
    if (
      !found ||
      !["MATCHED", "MISCONCEPTION", "MISSING"].includes(found.status) ||
      typeof found.detail !== "string" ||
      (found.evidenceId !== null && typeof found.evidenceId !== "string")
    ) {
      throw new Error("AI 평가의 루브릭 또는 근거 ID가 올바르지 않습니다.");
    }
    const source =
      found.evidenceId && item.evidenceIds.includes(found.evidenceId)
        ? sourceById.get(found.evidenceId)
        : undefined;
    const invalidEvidence = found.status === "MATCHED" && !source;
    if (invalidEvidence) invalidMatchedEvidence = true;
    const evidence = source
      ? [citedEvidence(source, item, evidenceSourceLabel, evidenceKind)]
      : [];
    const itemMaxScore = Number((item.weight / 10).toFixed(1));
    const trimmedStudentQuote = found.status === "MISSING" || invalidEvidence
      ? undefined : verifiedQuote(answer ?? "", found.studentQuote);
    return {
      code: item.id,
      criterionId: item.id,
      title: item.keyword,
      verdict: invalidEvidence
        ? "HOLD"
        : found.status === "MATCHED"
          ? "MATCH"
          : found.status,
      score: invalidEvidence
        ? null
        : found.status === "MATCHED"
          ? itemMaxScore
          : 0,
      maxScore: itemMaxScore,
      weight: item.weight,
      reason: found.detail,
      evidence,
      highlight: trimmedStudentQuote,
    };
  });

  const insufficient = answerLength < 15;
  const hasMisconception = candidate.rubricResults.some(
    (item) => item.status === "MISCONCEPTION",
  );
  const primaryHoldReason = forcedHold
    ? "평가 근거 또는 응답의 신뢰성을 확인하기 어려워 판정을 보류했어요."
    : candidate.evidenceConflict
    ? "근거가 서로 충돌합니다."
    : insufficient
      ? "답변이 너무 짧아 판단할 수 없습니다."
      : invalidMatchedEvidence
        ? "충족 판정의 근거 ID가 승인 자료에 없거나 누락되었습니다."
        : undefined;

  const score = rubric.rubricItems.reduce(
    (sum, item) =>
      sum +
      (judgments.find((j) => j.code === item.id)?.verdict === "MATCH"
        ? item.weight
        : 0),
    0,
  );
  const requiredMissing = rubric.rubricItems.some(
    (item) =>
      item.required &&
      judgments.find((j) => j.code === item.id)?.verdict !== "MATCH",
  );
  const retry =
    hasMisconception || score < PASS_SCORE_THRESHOLD || requiredMissing;
  const unsupportedHoldReason =
    candidate.hasUnsupportedClaim && !hasMisconception
      ? "강의자료로 뒷받침되지 않는 주장이 있습니다."
      : undefined;
  const escalationReason =
    !primaryHoldReason && !unsupportedHoldReason && retry && attemptCount >= 3
      ? "3회 이상 재설명에도 핵심 오개념이 해소되지 않아 교수자 검토가 필요합니다."
      : undefined;
  const holdReason =
    primaryHoldReason ?? unsupportedHoldReason ?? escalationReason;
  const decision = holdReason ? "HOLD" : retry ? "RETRY" : "PASS";
  const metacognitiveGap =
    decision === "HOLD" || selfScore === null ? undefined : selfScore - score;
  const citations = judgments.flatMap((j) =>
    j.evidence.map((source) => ({
      sourceId: source.id,
      page: source.locator,
      excerpt: source.groundingKind === "ai_summary" ? source.sourcePassage ?? source.quote : source.quote,
    })),
  );

  const isSingleStepScope =
    rubric.scope === "quick_check" || rubric.scope === "targeted_review";

  return {
    id: "pending-evaluation",
    phase,
    rubricId: rubric.rubricId,
    rubricScope: rubric.scope,
    rubricVersion: rubric.version,
    maxScore: 10,
    scorePercent: decision === "HOLD" ? null : score,
    total: decision === "HOLD" ? null : Number((score / 10).toFixed(1)),
    passed: decision === "HOLD" ? null : decision === "PASS",
    judgments,
    summary:
      decision === "HOLD"
        ? holdReason!
        : decision === "PASS"
          ? "루브릭 기준을 충족했습니다."
          : "필수 항목 또는 점수를 다시 확인해 주세요.",
    nextAction:
      decision === "HOLD"
        ? "REQUEST_REVIEW"
        : decision === "PASS"
          ? phase === "TRANSFER" || isSingleStepScope
            ? "FINISH"
            : "CONTINUE"
          : "REVISE",
    decision,
    citations,
    holdReason,
    metacognitiveGap,
    metacognitiveRisk:
      metacognitiveGap === undefined
        ? undefined
        : classifyMetacognitiveGap(metacognitiveGap),
    hintForNextStep: candidate.hintForNextStep.trim() || undefined,
    origin: "live",
  };
}
