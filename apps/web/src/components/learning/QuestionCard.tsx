import { SituationDiagram } from "../../features/transfer/SituationDiagram";
import type { Phase } from "../../types";
import { Icon } from "../Icon";
import { Badge, phaseName } from "../UiPrimitives";

export interface QuestionCardProps {
  question: string;
  phase: Phase;
  stepNumber: number;
  canSpeak: boolean;
  speaking: boolean;
  onToggleSpeak: () => void;
  contractSourceLabel?: string;
}

export function QuestionCard({
  question,
  phase,
  stepNumber,
  canSpeak,
  speaking,
  onToggleSpeak,
  contractSourceLabel,
}: QuestionCardProps) {
  return (
    <section className="v36-question-card" aria-label="학습 질문">
      <div className="v36-question-top">
        <div className="v36-inline-actions">
          <Badge tone={phase === "TRANSFER" ? "teal" : "violet"}>
            {phaseName[phase]}
          </Badge>
          <Badge tone="slate">질문 {String(stepNumber).padStart(2, "0")}</Badge>
          {contractSourceLabel && (
            <Badge tone="teal">{contractSourceLabel}</Badge>
          )}
        </div>
        {canSpeak && (
          <button
            type="button"
            className={`tts-btn ${speaking ? "active" : ""}`}
            onClick={onToggleSpeak}
          >
            <Icon name={speaking ? "volumeOff" : "volume"} size={15} />
            {speaking ? "읽기 멈춤" : "질문 듣기"}
          </button>
        )}
      </div>

      <h2>{question}</h2>
      <SituationDiagram question={question} />

      <p className="v36-question-guide">
        <Icon name="shield" size={15} />
        {phase === "TRANSFER"
          ? "응용 확인 단계에서는 힌트가 제공되지 않아요. 배운 원리를 새로운 상황에 직접 적용해 보세요."
          : phase === "REVISE"
            ? "방금 진단에서 부족했던 부분을 중심으로 내 말로 다시 정리해 보세요."
            : "완벽하지 않아도 괜찮아요. 정답을 보지 않고 지금 이해한 만큼만 편하게 설명해 보세요."}
      </p>
    </section>
  );
}
