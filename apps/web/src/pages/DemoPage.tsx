import { useEffect, useState } from "react";
import { useAppContext } from "../appContext";
import { Icon } from "../components/Icon";
import { Badge, Button, Heading } from "../components/UiPrimitives";
import { getConcept, scenarios } from "../data/catalog";

export default function DemoPage() {
  const { start, reset, loadSamples, clearSamples } = useAppContext();
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    if (!confirm) return;
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const dialog = document.querySelector<HTMLElement>(".dialog");
    const buttons = Array.from(
      dialog?.querySelectorAll<HTMLButtonElement>("button") ?? [],
    );
    buttons[0]?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setConfirm(false);
      if (event.key !== "Tab" || buttons.length === 0) return;
      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      previous?.focus();
    };
  }, [confirm]);

  return (
    <>
      <Heading
        eyebrow="DEMO CONTROL ROOM"
        title="시연 시나리오"
        detail="원하는 학습 흐름을 바로 시작하고, 로컬 데모 데이터를 초기화할 수 있습니다."
      />
      <div className="demo-intro">
        <Icon name="spark" size={25} />
        <span>
          <strong>정해진 흐름을 안전하게 시연하세요</strong>
          <p>
            답변은 자유롭게 입력하지만 진단과 분기는 사전 정의됩니다. 외부 AI나
            인증 서버에 연결하지 않습니다.
          </p>
        </span>
      </div>
      <div className="presentation-actions">
        <Button onClick={() => void start("misconception")}>
          대표 시나리오 바로 시작
        </Button>
        <Button
          kind="secondary"
          onClick={() => {
            if (!document.fullscreenElement)
              void document.documentElement.requestFullscreen();
            else void document.exitFullscreen();
          }}
        >
          전체 화면 전환
        </Button>
        <Button kind="secondary" onClick={() => void loadSamples()}>
          샘플 학습 이력 불러오기
        </Button>
        <Button kind="secondary" onClick={() => void clearSamples()}>
          샘플 기록 삭제
        </Button>
      </div>
      <div className="demo-grid">
        {scenarios.map((s) => (
          <div className="demo-card" key={s.id}>
            <span className="demo-index">{s.demoId}</span>
            <Badge
              tone={
                s.tag === "보류"
                  ? "slate"
                  : s.tag === "교정"
                    ? "amber"
                    : "violet"
              }
            >
              {s.tag}
            </Badge>
            <h2>{s.title}</h2>
            <p>{s.description}</p>
            <div>
              <small>
                {s.steps.length}단계 · {getConcept(s.conceptId).title}
              </small>
              <Button kind="secondary" onClick={() => void start(s.id)}>
                시작 <Icon name="arrow" size={15} />
              </Button>
            </div>
          </div>
        ))}
      </div>
      <div className="reset-section">
        <span>
          <span className="eyebrow">LOCAL DEMO DATA</span>
          <h2>처음부터 다시 시연하기</h2>
          <p>이 브라우저에 저장된 세션, 답변, 진단 기록을 모두 삭제합니다.</p>
        </span>
        <Button kind="danger" onClick={() => setConfirm(true)}>
          <Icon name="reset" size={16} /> 데모 데이터 초기화
        </Button>
      </div>
      {confirm && (
        <div className="dialog-scrim">
          <div
            className="dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="reset-title"
          >
            <span>
              <Icon name="alert" size={25} />
            </span>
            <h2 id="reset-title">데모 데이터를 초기화할까요?</h2>
            <p>이 브라우저의 모든 학습 기록이 삭제되며 되돌릴 수 없습니다.</p>
            <div>
              <Button kind="secondary" onClick={() => setConfirm(false)}>
                취소
              </Button>
              <Button
                kind="danger"
                onClick={() => {
                  setConfirm(false);
                  void reset();
                }}
              >
                초기화하기
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
