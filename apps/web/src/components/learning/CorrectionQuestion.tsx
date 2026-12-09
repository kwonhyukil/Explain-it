import type { RevisionCoach } from "../../features/followUp";
import { Icon } from "../Icon";

export interface CorrectionQuestionProps {
  coach: RevisionCoach;
  previousAnswer?: string;
  canSpeak: boolean;
  onSpeakQuestion: (text: string) => void;
}

/**
 * Step 3 Socratic self-correction card.
 * Highlights the exact misconception/missing focus, presents the guiding question
 * without spoiling the full answer, and lets students expand their previous explanation.
 */
export function CorrectionQuestion({
  coach,
  previousAnswer,
  canSpeak,
  onSpeakQuestion,
}: CorrectionQuestionProps) {
  return (
    <section
      className="v36-card revision-coach"
      aria-label="다시 생각해 볼 질문"
      style={{ marginBottom: "20px", borderColor: "var(--color-primary)" }}
    >
      <div className="v36-card-head" style={{ marginBottom: "12px" }}>
        <div>
          <span className="eyebrow">자기 교정 질문</span>
          <h3 style={{ marginTop: "2px" }}>
            이 부분을 중심으로 다시 설명해 볼까요?
          </h3>
        </div>
        {canSpeak && (
          <button
            type="button"
            className="tts-btn"
            onClick={() => onSpeakQuestion(coach.followUpQuestion)}
          >
            <Icon name="volume" size={15} /> 질문 듣기
          </button>
        )}
      </div>

      <div className="coach-tags" style={{ marginBottom: "14px" }}>
        {coach.misconceptions.map((item) => (
          <span className="coach-tag misconception" key={item.code}>
            ✕ 바로잡아 볼 개념: {item.title}
          </span>
        ))}
        {coach.missing.map((item) => (
          <span className="coach-tag missing" key={item.code}>
            ! 보충해 볼 개념: {item.title}
          </span>
        ))}
      </div>

      <p className="coach-question" style={{ margin: "0 0 8px" }}>
        <strong>생각해 볼 질문:</strong> {coach.followUpQuestion}
      </p>

      {coach.liveHint && (
        <p className="coach-live-hint" style={{ margin: "6px 0 0" }}>
          <strong>보완 방향:</strong> {coach.liveHint}
        </p>
      )}

      {previousAnswer && previousAnswer.trim().length > 0 && (
        <details
          className="user-answer-details"
          style={{ marginTop: "14px", paddingTop: "12px", borderTop: "1px solid var(--color-border)" }}
        >
          <summary style={{ cursor: "pointer", fontWeight: 600, fontSize: "13.5px", color: "var(--color-text-secondary)" }}>
            이전 답변 확인하기
          </summary>
          <p
            style={{
              margin: "10px 0 0",
              padding: "12px 14px",
              borderRadius: "10px",
              background: "var(--color-surface-subtle)",
              fontSize: "14px",
              lineHeight: 1.6,
              whiteSpace: "pre-wrap",
            }}
          >
            {previousAnswer}
          </p>
        </details>
      )}
    </section>
  );
}
