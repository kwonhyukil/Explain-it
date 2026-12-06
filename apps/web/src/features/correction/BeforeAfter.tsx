import type { Attempt } from "../../types";
import {
  areAttemptsScoreComparable,
  compareMisconceptionsByCriterion,
  getAttemptSource,
  getDemoReferenceEvaluation,
  getEffectiveEvaluation,
  isUngradedAttempt,
} from "../evaluationSource";

export function BeforeAfter({
  before,
  after,
  revisionCount,
  conceptId,
  beforeConceptId,
  afterConceptId,
}: {
  before: Attempt;
  after: Attempt;
  revisionCount: number;
  conceptId: string;
  beforeConceptId?: string;
  afterConceptId?: string;
}) {
  const beforeUngraded = isUngradedAttempt(before);
  const afterUngraded = isUngradedAttempt(after);
  const anyUngraded = beforeUngraded || afterUngraded;

  const beforeEval =
    getEffectiveEvaluation(before) ?? getDemoReferenceEvaluation(before);
  const afterEval =
    getEffectiveEvaluation(after) ?? getDemoReferenceEvaluation(after);

  if (!beforeEval || !afterEval) {
    return null;
  }

  const resolvedBeforeConcept =
    beforeConceptId ?? before.conceptId ?? conceptId;
  const resolvedAfterConcept =
    afterConceptId ?? after.conceptId ?? conceptId;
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

  // Reference-only demo comparison when both are ungraded mock demo walkthroughs
  const beforeMisconceptionsList = beforeEval.judgments.filter(
    (item) => item.verdict === "MISCONCEPTION",
  );
  const afterMisconceptionsList = afterEval.judgments.filter(
    (item) => item.verdict === "MISCONCEPTION",
  );
  const refResolved = beforeMisconceptionsList.filter((b) =>
    afterEval.judgments.some(
      (a) => (a.criterionId || a.code) === (b.criterionId || b.code) && a.verdict === "MATCH",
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

  const beforeMissing = beforeEval.judgments
    .filter((item) => item.verdict === "MISSING")
    .map((item) => item.title);
  const afterMissing = afterEval.judgments
    .filter((item) => item.verdict === "MISSING")
    .map((item) => item.title);

  const beforeMax = beforeEval.maxScore ?? 10;
  const afterMax = afterEval.maxScore ?? 10;
  const demoChange =
    anyUngraded &&
    beforeEval.rubricVersion === afterEval.rubricVersion &&
    beforeEval.total !== null &&
    afterEval.total !== null
      ? Number((afterEval.total - beforeEval.total).toFixed(1))
      : null;

  const beforeText =
    getAttemptSource(before) === "live_user"
      ? before.evaluatedAnswer || before.answer
      : before.demoSampleAnswer || before.evaluatedAnswer || before.answer;
  const afterText =
    getAttemptSource(after) === "live_user"
      ? after.evaluatedAnswer || after.answer
      : after.demoSampleAnswer || after.evaluatedAnswer || after.answer;

  return (
    <section className="surface before-after">
      <div className="surface-head">
        <div>
          <span className="eyebrow">
            {anyUngraded
              ? "참고 예시 교정 비교 · 내 자유 입력 미검증"
              : "교정 전후 비교"}
          </span>
          <h2>최초 설명과 수정 설명 비교</h2>
        </div>
        <div className="growth-pills">
          {change !== null && change > 0 && (
            <span className="badge badge-green">+{change}점 성장</span>
          )}
          {!comparable && demoChange !== null && demoChange > 0 && (
            <span className="badge badge-slate">
              참고 예시 +{demoChange}점
            </span>
          )}
          {resolvedCount > 0 &&
            afterMisconceptionsList.length === 0 &&
            newlyIntroducedTitles.length === 0 && (
              <span className="badge badge-teal">오개념 완전 해소</span>
            )}
          <span className="badge badge-slate">
            {after.assisted ? "힌트 활용 수정" : "독립 수정"}
          </span>
        </div>
      </div>
      <div className="comparison">
        <div>
          <strong>
            Before ·{" "}
            {beforeUngraded
              ? `미검증 (예시 ${beforeEval.total ?? "보류"}/${beforeMax})`
              : `${beforeEval.total ?? "보류"}/${beforeMax}`}
          </strong>
          <p>{beforeText}</p>
          <small>
            {beforeUngraded ? "참고 예시 " : ""}오개념{" "}
            {beforeMisconceptionsList.length}개 · 누락 {beforeMissing.length}개
          </small>
          {beforeMissing.length > 0 && (
            <p>누락: {beforeMissing.join(", ")}</p>
          )}
        </div>
        <div className="after-box">
          <strong>
            After ·{" "}
            {afterUngraded
              ? `미검증 (예시 ${afterEval.total ?? "보류"}/${afterMax})`
              : `${afterEval.total ?? "보류"}/${afterMax}`}
          </strong>
          <p>{afterText}</p>
          <small>
            교정된 오개념 {resolvedCount}개 · 남은 오개념{" "}
            {afterMisconceptionsList.length}개
          </small>
          {newlyIntroducedTitles.length > 0 && (
            <p>새로 발생한 오개념: {newlyIntroducedTitles.join(", ")}</p>
          )}
          {afterMissing.length > 0 && (
            <p>남은 누락: {afterMissing.join(", ")}</p>
          )}
        </div>
      </div>
      <div className="comparison-metrics">
        <span>
          동일 기준 점수 변화{" "}
          <strong>
            {change !== null
              ? `${change >= 0 ? "+" : ""}${change}점`
              : !sameSource
                ? "출처 불일치 · 비교 불가"
                : anyUngraded
                  ? "미검증 · 비교 제외"
                  : "비교 불가"}
          </strong>
        </span>
        <span>
          사용한 힌트{" "}
          <strong>
            {after.hintCount ?? (after.assisted ? 1 : 0)}회 (
            {after.assisted ? "도움 사용" : "독립 작성"})
          </strong>
        </span>
        <span>
          재설명 <strong>{revisionCount}회</strong>
        </span>
        <span>
          다음 단계{" "}
          <strong>
            {afterEval.nextAction === "CONTINUE" ? "응용 검증" : "추가 교정"}
          </strong>
        </span>
      </div>
      <p className="before-after-note">
        {getAttemptSource(before) === "live_user" &&
        getAttemptSource(after) === "live_user"
          ? "동일한 평가 출처·루브릭·범위 기준으로 비교한 결과입니다."
          : !sameSource
            ? "서로 다른 평가 출처(실제 AI ↔ 체험 모드)의 점수는 성장량으로 단순 비교하지 않습니다."
            : "사전 정의된 예시 답변의 비교이며 실제 학습 효과를 입증하지 않습니다."}
      </p>
    </section>
  );
}
