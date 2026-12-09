import type { AiMode } from "../../services/learningService";
import { Icon } from "../Icon";
import { Button } from "../UiPrimitives";

export interface ExplanationEditorProps {
  draft: string;
  onChange: (value: string) => void;
  onSubmitShortcut: () => void;
  onSaveDraft: () => void;
  canListen: boolean;
  listening: boolean;
  interimVoice: string;
  voiceError: string;
  onToggleVoice: () => void;
  autoSaved: boolean;
  savedNotice: string;
  aiMode: AiMode;
  busy: boolean;
  showSampleFill: boolean;
  onFillSample?: () => void;
  draftUsedSample: boolean;
  onClearSampleDraft: () => void;
  helperNote?: string;
}

export function ExplanationEditor({
  draft,
  onChange,
  onSubmitShortcut,
  onSaveDraft,
  canListen,
  listening,
  interimVoice,
  voiceError,
  onToggleVoice,
  autoSaved,
  savedNotice,
  aiMode,
  busy,
  showSampleFill,
  onFillSample,
  draftUsedSample,
  onClearSampleDraft,
  helperNote,
}: ExplanationEditorProps) {
  const trimmedLen = draft.trim().length;
  const isRealAi = aiMode === "live" || aiMode === "local_ai";
  const tooShortForAi = isRealAi && trimmedLen > 0 && trimmedLen < 15;

  return (
    <section className="v36-editor-card" aria-label="내 설명 작성">
      <div className="v36-editor-head">
        <label htmlFor="answer">나의 설명</label>
        <div className="v36-inline-actions">
          {canListen && (
            <button
              type="button"
              className={`voice-btn ${listening ? "listening" : ""}`}
              aria-pressed={listening}
              onClick={onToggleVoice}
            >
              <Icon name={listening ? "micOff" : "mic"} size={15} />
              {listening ? "말하기 멈춤" : "말로 입력"}
            </button>
          )}
          {autoSaved && <span className="autosave-pill">자동 저장됨</span>}
          <small style={{ color: "var(--color-text-secondary)", fontWeight: 600 }}>
            {draft.length}자
          </small>
        </div>
      </div>

      {listening && (
        <div className="voice-banner" role="status">
          <i /> 듣고 있어요. 친구에게 말하듯 천천히 설명해 주세요.
          {interimVoice && <span> “{interimVoice}”</span>}
        </div>
      )}

      {voiceError && (
        <div className="char-guide" role="alert">
          <Icon name="alert" size={15} /> {voiceError}
        </div>
      )}

      <textarea
        id="answer"
        className="v36-editor-textarea"
        value={draft}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (
            (e.ctrlKey || e.metaKey) &&
            e.key === "Enter" &&
            !busy &&
            draft.trim()
          ) {
            e.preventDefault();
            onSubmitShortcut();
          }
        }}
        rows={7}
        placeholder="이 개념을 친구에게 설명하듯 자신의 말로 적어 보세요."
      />

      {tooShortForAi && (
        <div className="char-guide" role="status" style={{ marginTop: "10px" }}>
          <Icon name="info" size={15} /> AI가 정확하게 진단하려면 최소 15자 이상
          작성해 주세요. (현재 {trimmedLen}/15자)
        </div>
      )}

      {/* UX-17: Warn whenever a mock-sample-filled draft is about to be submitted in real AI (live or local_ai) */}
      {isRealAi && draftUsedSample && (
        <div
          className="pre-submit-warning"
          role="alert"
          style={{ marginTop: "12px" }}
        >
          <Icon name="alert" size={17} />
          <div>
            <strong>시연 예시 답변을 바탕으로 작성 중인 초안이에요</strong>
            <p>
              체험 모드에서 자동 입력한 예시 답변은 AI 평가에서 독립 학습 성취로
              인정되지 않아요. 비우고 직접 설명해 보세요.
            </p>
          </div>
          <Button kind="secondary" onClick={onClearSampleDraft}>
            비우고 직접 쓰기
          </Button>
        </div>
      )}

      <div className="editor-actions" style={{ marginTop: "14px" }}>
        <Button kind="ghost" onClick={onSaveDraft}>
          초안 저장
        </Button>

        {/* STRICTLY Mock-mode only — never rendered in live or local_ai */}
        {showSampleFill && aiMode === "mock" && onFillSample && (
          <Button kind="secondary" onClick={onFillSample}>
            예시 답변 자동 입력
          </Button>
        )}

        {helperNote && (
          <small className="editor-live-note">{helperNote}</small>
        )}
        {savedNotice && (
          <small role="status" style={{ color: "var(--color-success)" }}>
            {savedNotice}
          </small>
        )}
      </div>
    </section>
  );
}
