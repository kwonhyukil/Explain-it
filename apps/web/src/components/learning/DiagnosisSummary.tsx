import type { Judgment } from "../../types";
import { Icon } from "../Icon";

export interface DiagnosisSummaryProps {
  matchedItems: Judgment[];
  misconceptionItems: Judgment[];
  missingItems: Judgment[];
  holdItems: Judgment[];
  onSelectCriterion: (code: string) => void;
}

/**
 * 3-block visual diagnosis breakdown:
 * Block A: 정확하게 이해한 개념 (Success Green)
 * Block B: 다르게 이해한 개념 (Muted Red, empathetic tone)
 * Block C: 설명에 빠진 개념 (Amber Warning)
 * Separate neutral callout for any HOLD items so HOLD is never conflated with pass or fail.
 */
function DiagnosisItemCard({
  j,
  onSelect,
}: {
  j: Judgment;
  onSelect: (code: string) => void;
}) {
  const firstEvidence = j.evidence[0];
  return (
    <li className="v36-diag-item" key={j.code}>
      <button
        type="button"
        className="breakdown-jump"
        style={{ textAlign: "left", width: "100%" }}
        onClick={() => onSelect(j.code)}
      >
        <strong>{j.title}</strong>
      </button>
      {j.highlight && (
        <div className="v41-student-quote-chip">
          <strong>내 문장</strong>“{j.highlight}”
        </div>
      )}
      <p>{j.reason}</p>
      {firstEvidence && (
        <small className="citation-badge">
          근거 · {firstEvidence.locator}
        </small>
      )}
    </li>
  );
}

export function DiagnosisSummary({
  matchedItems,
  misconceptionItems,
  missingItems,
  holdItems,
  onSelectCriterion,
}: DiagnosisSummaryProps) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
      <div
        className={holdItems.length > 0 ? "v36-diagnosis-3grid v41-diagnosis-4grid" : "v36-diagnosis-3grid"}
        aria-label="이해한 개념, 다르게 이해한 개념, 빠진 개념, 판정 보류 요약"
      >
        <section className="v36-diag-col match">
          <div className="v36-diag-col-head">
            <Icon name="check" size={16} />
            <span>정확하게 이해한 개념 ({matchedItems.length})</span>
          </div>
          {matchedItems.length > 0 ? (
            <ul className="v36-diag-list">
              {matchedItems.map((j) => (
                <DiagnosisItemCard
                  key={j.code}
                  j={j}
                  onSelect={onSelectCriterion}
                />
              ))}
            </ul>
          ) : (
            <p className="v36-subcopy" style={{ margin: 0 }}>
              아직 정확하게 확인된 항목이 없어요.
            </p>
          )}
        </section>

        <section className="v36-diag-col misconception">
          <div className="v36-diag-col-head">
            <Icon name="xCircle" size={16} />
            <span>다르게 이해한 개념 ({misconceptionItems.length})</span>
          </div>
          {misconceptionItems.length > 0 ? (
            <ul className="v36-diag-list">
              {misconceptionItems.map((j) => (
                <DiagnosisItemCard
                  key={j.code}
                  j={j}
                  onSelect={onSelectCriterion}
                />
              ))}
            </ul>
          ) : (
            <p className="v36-subcopy" style={{ margin: 0 }}>
              다르게 이해한 개념은 발견되지 않았어요.
            </p>
          )}
        </section>

        <section className="v36-diag-col missing">
          <div className="v36-diag-col-head">
            <Icon name="alert" size={16} />
            <span>설명에 빠진 개념 ({missingItems.length})</span>
          </div>
          {missingItems.length > 0 ? (
            <ul className="v36-diag-list">
              {missingItems.map((j) => (
                <DiagnosisItemCard
                  key={j.code}
                  j={j}
                  onSelect={onSelectCriterion}
                />
              ))}
            </ul>
          ) : (
            <p className="v36-subcopy" style={{ margin: 0 }}>
              설명에서 빠진 핵심 개념이 없어요.
            </p>
          )}
        </section>

        {holdItems.length > 0 && (
          <section
            className="v36-diag-col v41-diagnosis-card-hold"
            role="status"
            aria-label="판정 보류 항목"
          >
            <div className="v36-diag-col-head">
              <Icon name="info" size={16} />
              <span>판정 보류 ({holdItems.length})</span>
            </div>
            <ul className="v36-diag-list">
              {holdItems.map((j) => (
                <DiagnosisItemCard
                  key={j.code}
                  j={j}
                  onSelect={onSelectCriterion}
                />
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
