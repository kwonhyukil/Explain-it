const EASY_CONFIDENCE_OPTIONS = [
  {
    value: 20,
    label: "아직 잘 모르겠어요",
    caption: "헷갈리는 부분이 많아요",
  },
  {
    value: 60,
    label: "어느 정도 이해했어요",
    caption: "큰 흐름은 설명할 수 있어요",
  },
  {
    value: 90,
    label: "다른 사람에게 설명할 수 있어요",
    caption: "핵심 원리까지 자신 있어요",
  },
] as const;

export interface ConfidenceSelectorProps {
  score: number | null;
  onChange: (next: number | null) => void;
}

/**
 * 3 easy student-friendly confidence choices + optional 5% slider.
 * Unselected stays `null` — never forces a default score.
 */
export function ConfidenceSelector({
  score,
  onChange,
}: ConfidenceSelectorProps) {
  return (
    <section
      className="v36-confidence-card"
      aria-label="자기 이해도 예상 (선택)"
    >
      <div className="v36-card-head" style={{ marginBottom: "6px" }}>
        <div>
          <span className="eyebrow">자기평가 · 선택</span>
          <h3 style={{ fontSize: "16px", marginTop: "2px" }}>
            지금 이 개념을 얼마나 이해했다고 느끼나요?
          </h3>
        </div>
        <strong
          style={{
            fontSize: "15px",
            fontWeight: 750,
            color:
              score === null
                ? "var(--color-text-muted)"
                : "var(--color-primary-dark)",
          }}
        >
          {score === null ? "선택 안 함" : `${score}%`}
        </strong>
      </div>

      <div
        className="v36-confidence-grid"
        role="group"
        aria-label="자기 이해도 3단계 선택"
      >
        {EASY_CONFIDENCE_OPTIONS.map((opt) => {
          const selected = score === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={selected}
              className={`v36-confidence-btn ${selected ? "selected" : ""}`}
              onClick={() => onChange(selected ? null : opt.value)}
            >
              <strong>{opt.label}</strong>
              <small>{opt.caption}</small>
            </button>
          );
        })}
      </div>

      <details className="confidence-fine" style={{ marginTop: "12px" }}>
        <summary>점수를 5% 단위로 직접 조절하기</summary>
        <div className="confidence-fine-body">
          <label className="confidence-toggle">
            <input
              type="checkbox"
              checked={score !== null}
              onChange={(e) => onChange(e.target.checked ? 60 : null)}
            />
            <span>직접 퍼센트 입력</span>
          </label>
          <input
            type="range"
            min="0"
            max="100"
            step="5"
            value={score ?? 60}
            disabled={score === null}
            aria-label="자기 이해도 퍼센트"
            onChange={(e) => onChange(Number(e.target.value))}
          />
          <div className="confidence-scale">
            <span>아직 잘 모르겠어요 (0%)</span>
            <span>자신 있게 설명 가능 (100%)</span>
          </div>
        </div>
      </details>
    </section>
  );
}
