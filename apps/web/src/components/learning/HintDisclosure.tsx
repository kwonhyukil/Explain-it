import { hintsFor } from "../../data/catalog";
import { Icon } from "../Icon";
import { Button } from "../UiPrimitives";

const HINT_STAGE_LABELS = [
  "1단계 · 생각의 방향",
  "2단계 · 핵심 단서",
  "3단계 · 구체 안내",
] as const;

export interface HintDisclosureProps {
  conceptId: string;
  hintLevel: number;
  busy: boolean;
  onRequestHint: () => void;
}

/**
 * Progressive optional hints — strictly rendered ONLY during REVISE phase.
 * Never rendered in EXPLAIN (initial explanation) or TRANSFER (application).
 */
export function HintDisclosure({
  conceptId,
  hintLevel,
  busy,
  onRequestHint,
}: HintDisclosureProps) {
  const hints = hintsFor(conceptId);

  return (
    <section
      className="v36-card"
      aria-label="선택 힌트"
      style={{ marginBottom: "20px" }}
    >
      <div
        className="v36-card-head"
        style={{ marginBottom: hintLevel > 0 ? "14px" : "0" }}
      >
        <div>
          <span className="eyebrow">도움이 필요할 때만</span>
          <h3 style={{ fontSize: "16px", marginTop: "2px" }}>
            단계별 힌트 ({hintLevel}/3)
          </h3>
          <p className="v36-subcopy">
            스스로 떠올리기 어려울 때만 한 단계씩 펼쳐 볼 수 있어요.
          </p>
        </div>
        <Button
          kind="secondary"
          disabled={hintLevel >= 3 || busy}
          onClick={onRequestHint}
        >
          <Icon name="light" size={16} />
          {hintLevel >= 3 ? "모든 힌트를 확인했어요" : "힌트 보기"}
        </Button>
      </div>

      {hintLevel > 0 && (
        <div className="hints inline-hints-list">
          {hints.slice(0, hintLevel).map((h, i) => (
            <div key={h} className="shown">
              <b>{i + 1}</b>
              <span>
                <em className="hint-stage-tag">
                  {HINT_STAGE_LABELS[i] ?? `${i + 1}단계`}
                </em>{" "}
                {h}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
