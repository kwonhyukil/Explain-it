import {
  areAttemptsScoreComparable,
  compareMisconceptionsByCriterion,
  getAttemptSource,
  getDemoReferenceEvaluation,
  getEffectiveEvaluation,
  isUngradedAttempt,
} from "../../features/evaluationSource";
import { buildHighlightSegments } from "../../features/highlightSegments";
import type { Attempt, Evaluation, Verdict } from "../../types";
import { Icon } from "../Icon";
import { Badge } from "../UiPrimitives";
import { CriterionTransition } from "./CriterionTransition";

const highlightMarker: Record<Verdict, string> = {
  MATCH: "✓ ",
  MISSING: "! ",
  MISCONCEPTION: "✕ ",
  HOLD: "? ",
};

function splitKoreanSentences(text: string): string[] {
  const raw = text
    .split(/(?<=[.!?。\n])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return raw.length > 0 ? raw : text.trim() ? [text.trim()] : [];
}

function sentenceNormKey(s: string): string {
  return s.toLowerCase().replace(/[\s.,!?'"`·•\-—()[\]{}]+/g, "");
}

function HighlightedText({
  text,
  evaluation,
  otherText,
  diffMode,
}: {
  text: string;
  evaluation: Evaluation;
  otherText?: string;
  diffMode?: "before" | "after";
}) {
  const segments = buildHighlightSegments(text, evaluation.judgments);
  const hasVerdictHighlights = segments.some(
    (seg) => seg.judgments.length > 0 && seg.primaryVerdict,
  );

  if (!hasVerdictHighlights && otherText && diffMode) {
    const mySentences = splitKoreanSentences(text);
    const otherKeys = new Set(
      splitKoreanSentences(otherText).map(sentenceNormKey),
    );
    return (
      <p>
        {mySentences.map((sentence, idx) => {
          const isUnique = !otherKeys.has(sentenceNormKey(sentence));
          const cls =
            isUnique && diffMode === "after"
              ? "v41-diff-sentence-added"
              : isUnique && diffMode === "before"
                ? "v41-diff-sentence-changed"
                : undefined;
          return (
            <span key={`sent-${idx}`} className={cls}>
              {sentence}
              {idx < mySentences.length - 1 ? " " : ""}
            </span>
          );
        })}
      </p>
    );
  }

  return (
    <p>
      {segments.map((seg) => {
        if (seg.judgments.length === 0 || !seg.primaryVerdict) {
          if (otherText && diffMode === "after" && seg.text.trim().length >= 8) {
            const otherNorm = sentenceNormKey(otherText);
            const segNorm = sentenceNormKey(seg.text);
            if (segNorm.length >= 8 && !otherNorm.includes(segNorm)) {
              return (
                <span
                  key={`added-${seg.start}-${seg.end}`}
                  className="v41-diff-sentence-added"
                >
                  {seg.text}
                </span>
              );
            }
          }
          return <span key={`plain-${seg.start}-${seg.end}`}>{seg.text}</span>;
        }
        return (
          <mark
            key={`mark-${seg.start}-${seg.end}`}
            className={`sentence-highlight ${seg.primaryVerdict.toLowerCase()}`}
            style={{ cursor: "default" }}
          >
            <em className="highlight-tag" aria-hidden="true">
              {highlightMarker[seg.primaryVerdict]}
            </em>
            {seg.text}
          </mark>
        );
      })}
    </p>
  );
}

export interface BeforeAfterComparisonProps {
  before: Attempt;
  after: Attempt;
  revisionCount: number;
  conceptId: string;
  beforeConceptId?: string;
  afterConceptId?: string;
}

/**
 * Flagship Before/After comparison screen component.
 * Enforces strict comparability (`areAttemptsScoreComparable`) across source, model, digest,
 * contract version, rubric scope, and policy version so incompatible evaluations are never compared.
 */
export function BeforeAfterComparison({
  before,
  after,
  revisionCount,
  conceptId,
  beforeConceptId,
  afterConceptId,
}: BeforeAfterComparisonProps) {
  const beforeUngraded = isUngradedAttempt(before);
  const afterUngraded = isUngradedAttempt(after);
  const anyUngraded = beforeUngraded || afterUngraded;

  const beforeEval =
    getEffectiveEvaluation(before) ?? getDemoReferenceEvaluation(before);
  const afterEval =
    getEffectiveEvaluation(after) ?? getDemoReferenceEvaluation(after);

  if (!beforeEval || !afterEval) return null;

  const resolvedBeforeConcept =
    beforeConceptId ?? before.conceptId ?? conceptId;
  const resolvedAfterConcept = afterConceptId ?? after.conceptId ?? conceptId;
  const sameSource = getAttemptSource(before) === getAttemptSource(after);

  const comparable = areAttemptsScoreComparable(
    before,
    after,
    resolvedBeforeConcept,
    resolvedAfterConcept,
  );
  const change =
    comparable && beforeEval.total !== null && afterEval.total !== null
      ? Number((afterEval.total - beforeEval.total).toFixed(1))
      : null;

  const misconceptionDelta = compareMisconceptionsByCriterion(
    before,
    after,
    conceptId,
  );

  const beforeMisconceptionsList = beforeEval.judgments.filter(
    (item) => item.verdict === "MISCONCEPTION",
  );
  const afterMisconceptionsList = afterEval.judgments.filter(
    (item) => item.verdict === "MISCONCEPTION",
  );
  const refResolved = beforeMisconceptionsList.filter((b) =>
    afterEval.judgments.some(
      (a) =>
        (a.criterionId || a.code) === (b.criterionId || b.code) &&
        a.verdict === "MATCH",
    ),
  );
  const refNewlyIntroduced = afterMisconceptionsList.filter(
    (a) =>
      !beforeMisconceptionsList.some(
        (b) => (b.criterionId || b.code) === (a.criterionId || a.code),
      ),
  );

  const resolvedCount = comparable
    ? misconceptionDelta.resolvedCriterionIds.length
    : anyUngraded
      ? refResolved.length
      : 0;
  const newlyIntroducedTitles = comparable
    ? misconceptionDelta.newlyIntroducedTitles
    : anyUngraded
      ? refNewlyIntroduced.map((j) => j.title)
      : [];

  const beforeMax = beforeEval.maxScore ?? 10;
  const afterMax = afterEval.maxScore ?? 10;
  const beforeSource = getAttemptSource(before);
  const afterSource = getAttemptSource(after);
  const isBeforeRealAi =
    beforeSource === "live_user" || beforeSource === "local_ai_user";
  const isAfterRealAi =
    afterSource === "live_user" || afterSource === "local_ai_user";

  const beforeText = isBeforeRealAi
    ? before.evaluatedAnswer || before.answer
    : before.demoSampleAnswer || before.evaluatedAnswer || before.answer;
  const afterText = isAfterRealAi
    ? after.evaluatedAnswer || after.answer
    : after.demoSampleAnswer || after.evaluatedAnswer || after.answer;

  const missingResolvedCount = beforeEval.judgments.filter(
    (b) =>
      b.verdict === "MISSING" &&
      afterEval.judgments.some(
        (a) =>
          (a.criterionId || a.code) === (b.criterionId || b.code) &&
          a.verdict === "MATCH",
      ),
  ).length;
  const remainingWeakItems = afterEval.judgments.filter(
    (j) =>
      j.verdict === "MISCONCEPTION" ||
      j.verdict === "MISSING" ||
      j.verdict === "HOLD",
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
      {/* 1. Score Before/After Visual Card */}
      <section className="v36-score-compare-card" aria-label="교정 전후 점수 비교">
        <div className="v36-card-head" style={{ marginBottom: "8px" }}>
          <div>
            <span className="eyebrow">
              {anyUngraded
                ? "참고 예시 교정 비교 · 내 자유 입력 미평가"
                : "교정 전후 비교"}
            </span>
            <h2>처음 설명과 다시 쓴 설명의 변화</h2>
          </div>
          <div className="v36-inline-actions">
            {resolvedCount > 0 &&
              afterMisconceptionsList.length === 0 &&
              newlyIntroducedTitles.length === 0 && (
                <Badge tone="green" icon="check">
                  오개념 교정 확인
                </Badge>
              )}
            {missingResolvedCount > 0 && (
              <Badge tone="teal" icon="check">
                누락 {missingResolvedCount}건 보완
              </Badge>
            )}
            <Badge tone="slate">
              {after.assisted ? "힌트 참고 수정" : "독립 수정"}
            </Badge>
            <Badge tone="slate">재설명 {revisionCount}회</Badge>
          </div>
        </div>

        <div className="v36-score-compare-row">
          <div className="v36-score-box">
            <small>최초 설명 (Before)</small>
            <strong>
              {beforeUngraded
                ? "미평가"
                : beforeEval.total === null
                  ? "보류"
                  : `${beforeEval.total}/${beforeMax}`}
            </strong>
            <small style={{ marginTop: "6px" }}>
              {beforeUngraded && beforeEval.total !== null
                ? `참고 예시 ${beforeEval.total}/${beforeMax} · `
                : ""}
              다르게 이해 {beforeMisconceptionsList.length} · 빠짐{" "}
              {beforeEval.judgments.filter((j) => j.verdict === "MISSING").length}
            </small>
          </div>

          <div style={{ textAlign: "center" }}>
            {comparable && change !== null ? (
              <div
                className="v36-score-delta-pill"
                style={
                  change > 0
                    ? undefined
                    : change === 0
                      ? {
                          background: "var(--color-neutral-bg)",
                          borderColor: "var(--color-border)",
                          color: "var(--color-text-secondary)",
                        }
                      : {
                          background: "var(--color-warning-bg)",
                          borderColor: "var(--color-warning-border)",
                          color: "var(--color-warning)",
                        }
                }
              >
                <span>
                  {change > 0
                    ? `+${change}점 성장`
                    : change === 0
                      ? "변화 없음"
                      : `${change}점`}
                </span>
                <Icon name="arrow" size={16} />
              </div>
            ) : (
              <Badge tone="slate">
                {!sameSource
                  ? "출처 불일치 · 비교 불가"
                  : anyUngraded
                    ? "미평가 · 비교 제외"
                    : "비교 불가"}
              </Badge>
            )}
          </div>

          <div className="v36-score-box after">
            <small>다시 쓴 설명 (After)</small>
            <strong>
              {afterUngraded
                ? "미평가"
                : afterEval.total === null
                  ? "보류"
                  : `${afterEval.total}/${afterMax}`}
            </strong>
            <small style={{ marginTop: "6px" }}>
              {afterUngraded && afterEval.total !== null
                ? `참고 예시 ${afterEval.total}/${afterMax} · `
                : ""}
              교정 확인 {resolvedCount} · 남은 오개념{" "}
              {afterMisconceptionsList.length}
            </small>
          </div>
        </div>

        <div className="v36-dev-meta-strip" style={{ marginTop: "16px" }}>
          {(before.selfScore !== null || after.selfScore !== null) && (
            <>
              <span>
                최초 자기평가:{" "}
                <strong>
                  {before.selfScore === null ? "미선택" : `${before.selfScore}%`}
                </strong>
              </span>
              <span>
                재설명 자기평가:{" "}
                <strong>
                  {after.selfScore === null ? "미선택" : `${after.selfScore}%`}
                </strong>
              </span>
            </>
          )}
          <span>
            사용한 힌트:{" "}
            <strong>
              {after.hintCount ?? (after.assisted ? 1 : 0)}회 (
              {after.assisted ? "도움 사용" : "독립 작성"})
            </strong>
          </span>
        </div>

        <p
          className="before-after-note"
          style={{
            margin: "14px 0 0",
            fontSize: "13px",
            color: "var(--color-text-secondary)",
          }}
        >
          {comparable && isBeforeRealAi && isAfterRealAi
            ? "동일한 평가 기준(출처·모델·평가 계약·정책)으로 비교한 결과예요."
            : !comparable
              ? "두 학습 결과의 평가 기준이 달라 직접 비교할 수 없어요."
              : "체험 모드 시연 예시의 교정 전후 비교예요."}
        </p>
      </section>

      {/* 2. Criterion-by-Criterion State Transition */}
      <CriterionTransition
        beforeJudgments={beforeEval.judgments}
        afterJudgments={afterEval.judgments}
        comparable={comparable}
      />

      {/* 3. Side-by-Side (Desktop) / Stacked (Mobile) Answer Comparison with Sentence Change Highlights */}
      <section className="v36-card" aria-label="처음 설명과 다시 쓴 설명 문장 비교">
        <div className="v36-card-head" style={{ marginBottom: "14px" }}>
          <div>
            <span className="eyebrow">설명 문장 비교</span>
            <h3>내 설명이 이렇게 달라졌어요</h3>
          </div>
          <div className="v41-diff-legend">
            <span>
              <span className="v41-diff-sentence-added">보완·추가된 문장</span>
            </span>
            <span>✓ 정확히 이해 · ✕ 교정 대상</span>
          </div>
        </div>
        <div className="v36-answer-compare-grid">
          <div className="v36-answer-box">
            <h3>처음 쓴 설명 (Before)</h3>
            <HighlightedText
              text={beforeText}
              evaluation={beforeEval}
              otherText={afterText}
              diffMode="before"
            />
          </div>
          <div className="v36-answer-box after">
            <h3>다시 쓴 설명 (After)</h3>
            <HighlightedText
              text={afterText}
              evaluation={afterEval}
              otherText={beforeText}
              diffMode="after"
            />
          </div>
        </div>
        {remainingWeakItems.length > 0 && (
          <div className="pre-submit-warning" role="status" style={{ marginTop: "14px" }}>
            <Icon name="alert" size={16} />
            <span>
              남은 취약·확인 필요 개념:{" "}
              <strong>
                {remainingWeakItems.map((item) => item.title).join(", ")}
              </strong>{" "}
              — 학습 기록에서 다시 복습할 수 있어요.
            </span>
          </div>
        )}
      </section>
    </div>
  );
}
