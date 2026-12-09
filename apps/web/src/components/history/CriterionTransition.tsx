import type { Judgment, Verdict } from "../../types";
import { Icon } from "../Icon";
import { Badge, verdictName } from "../UiPrimitives";

export interface CriterionTransitionProps {
  beforeJudgments: Judgment[];
  afterJudgments: Judgment[];
  comparable: boolean;
}

function verdictTone(v: Verdict): string {
  if (v === "MATCH") return "green";
  if (v === "MISCONCEPTION") return "red";
  if (v === "MISSING") return "amber";
  return "slate";
}

function describeTransition(
  before: Verdict,
  after: Verdict,
): { label: string; tone: string; improved: boolean } {
  if (before === "HOLD" || after === "HOLD") {
    return { label: "확인 필요", tone: "slate", improved: false };
  }
  if (before === "MISCONCEPTION" && after === "MATCH") {
    return { label: "오개념 → 교정 확인", tone: "green", improved: true };
  }
  if (before === "MISSING" && after === "MATCH") {
    return { label: "누락 → 보완 완료", tone: "green", improved: true };
  }
  if (before === "MATCH" && after === "MATCH") {
    return { label: "이해 유지", tone: "green", improved: false };
  }
  if (before === "MATCH" && after === "MISCONCEPTION") {
    return { label: "새 오개념 발생", tone: "red", improved: false };
  }
  if (before === "MISCONCEPTION" && after === "MISCONCEPTION") {
    return { label: "추가 교정 필요", tone: "red", improved: false };
  }
  if (before === "MISSING" && after === "MISSING") {
    return { label: "추가 보완 필요", tone: "amber", improved: false };
  }
  return {
    label: `${verdictName[before]} → ${verdictName[after]}`,
    tone: verdictTone(after),
    improved: after === "MATCH",
  };
}

/**
 * Per-criterion Before -> After visual transition list.
 * Strictly paired by criterionId/code; blocks comparison cleanly when `!comparable`.
 */
export function CriterionTransition({
  beforeJudgments,
  afterJudgments,
  comparable,
}: CriterionTransitionProps) {
  if (!comparable) {
    return (
      <div
        className="v36-card"
        style={{
          padding: "16px 20px",
          background: "var(--color-surface-subtle)",
        }}
        role="status"
      >
        <p className="v36-subcopy" style={{ margin: 0 }}>
          두 학습 결과의 평가 기준이 달라 항목별 점수 변화를 직접 비교할 수
          없어요.
        </p>
      </div>
    );
  }

  const afterByKey = new Map<string, Judgment>();
  for (const j of afterJudgments) {
    afterByKey.set(j.criterionId || j.code, j);
  }

  const pairs = beforeJudgments
    .map((b) => {
      const key = b.criterionId || b.code;
      const a = afterByKey.get(key);
      return a ? { key, title: b.title, before: b, after: a } : null;
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  if (pairs.length === 0) return null;

  return (
    <section className="v36-card" aria-label="항목별 이해 상태 변화">
      <div className="v36-card-head" style={{ marginBottom: "14px" }}>
        <div>
          <span className="eyebrow">항목별 변화</span>
          <h3>평가 기준별 이해 변화</h3>
        </div>
        <Badge tone="violet">
          교정·보완{" "}
          {
            pairs.filter(
              (p) =>
                (p.before.verdict === "MISCONCEPTION" ||
                  p.before.verdict === "MISSING") &&
                p.after.verdict === "MATCH",
            ).length
          }
          개
        </Badge>
      </div>

      <div className="v36-transition-list">
        {pairs.map((pair) => {
          const meta = describeTransition(
            pair.before.verdict,
            pair.after.verdict,
          );
          return (
            <div
              key={pair.key}
              className={`v36-transition-row ${meta.improved ? "improved" : ""}`}
            >
              <strong style={{ fontSize: "14.5px", color: "var(--color-text-primary)" }}>
                {pair.title}
              </strong>
              <div className="v36-transition-badges">
                <Badge tone={verdictTone(pair.before.verdict)}>
                  {verdictName[pair.before.verdict]}
                </Badge>
                <Icon name="arrow" size={14} />
                <Badge tone={verdictTone(pair.after.verdict)}>
                  {verdictName[pair.after.verdict]}
                </Badge>
                <Badge tone={meta.tone}>{meta.label}</Badge>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
