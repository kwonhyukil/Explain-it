import type { Attempt } from "../../types";

export function BeforeAfter({
  before,
  after,
  revisionCount,
}: {
  before: Attempt;
  after: Attempt;
  revisionCount: number;
}) {
  const beforeMisconceptions = before.evaluation.judgments.filter(
    (item) => item.verdict === "MISCONCEPTION",
  ).length;
  const afterMisconceptions = after.evaluation.judgments.filter(
    (item) => item.verdict === "MISCONCEPTION",
  ).length;
  const corrected = Math.max(0, beforeMisconceptions - afterMisconceptions);
  const beforeMissing = before.evaluation.judgments
    .filter((item) => item.verdict === "MISSING")
    .map((item) => item.title);
  const afterMissing = after.evaluation.judgments
    .filter((item) => item.verdict === "MISSING")
    .map((item) => item.title);
  const sameRubric =
    before.evaluation.rubricVersion === after.evaluation.rubricVersion;
  const change =
    sameRubric &&
    before.evaluation.total !== null &&
    after.evaluation.total !== null
      ? after.evaluation.total - before.evaluation.total
      : null;

  return (
    <section className="surface before-after">
      <div className="surface-head">
        <div>
          <span className="eyebrow">BEFORE / AFTER · GROWTH</span>
          <h2>최초 설명과 수정 설명 비교</h2>
        </div>
        <div className="growth-pills">
          {change !== null && change > 0 && (
            <span className="badge badge-green">+{change}점 성장</span>
          )}
          {corrected > 0 && afterMisconceptions === 0 && (
            <span className="badge badge-teal">오개념 완전 해소</span>
          )}
        </div>
      </div>
      <div className="comparison">
        <div>
          <strong>Before · {before.evaluation.total ?? "보류"}/10</strong>
          <p>{before.evaluatedAnswer || before.answer}</p>
          <small>
            오개념 {beforeMisconceptions}개 · 누락 {beforeMissing.length}개
          </small>
          {beforeMissing.length > 0 && (
            <p>누락: {beforeMissing.join(", ")}</p>
          )}
        </div>
        <div className="after-box">
          <strong>After · {after.evaluation.total ?? "보류"}/10</strong>
          <p>{after.evaluatedAnswer || after.answer}</p>
          <small>
            교정된 오개념 {corrected}개 · 남은 오개념 {afterMisconceptions}개
          </small>
          {afterMissing.length > 0 && (
            <p>남은 누락: {afterMissing.join(", ")}</p>
          )}
        </div>
      </div>
      <div className="comparison-metrics">
        <span>
          동일 루브릭 점수 변화{" "}
          <strong>
            {change === null
              ? "비교 불가"
              : `${change >= 0 ? "+" : ""}${change}점`}
          </strong>
        </span>
        <span>
          사용한 힌트{" "}
          <strong>{after.hintCount ?? (after.assisted ? 1 : 0)}회</strong>
        </span>
        <span>
          재설명 <strong>{revisionCount}회</strong>
        </span>
        <span>
          다음 단계{" "}
          <strong>
            {after.evaluation.nextAction === "CONTINUE"
              ? "응용 검증"
              : "추가 교정"}
          </strong>
        </span>
      </div>
      <p className="before-after-note">
        사전 정의된 예시 답변의 비교이며 실제 학습 효과를 입증하지 않습니다.
      </p>
    </section>
  );
}
