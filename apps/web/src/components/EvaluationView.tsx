import { useEffect, useState } from "react";
import { BeforeAfter } from "../features/correction/BeforeAfter";
import {
  speakKorean,
  stopSpeaking,
  supportsSpeechSynthesis,
} from "../features/speech";
import type { Attempt, Verdict } from "../types";
import { Icon } from "./Icon";
import { Badge, verdictName } from "./UiPrimitives";

const highlightMarker: Record<Verdict, string> = {
  MATCH: "✓ ",
  MISSING: "! ",
  MISCONCEPTION: "✕ ",
  HOLD: "? ",
};

export function EvaluationView({
  attempt,
  before,
  revisionCount = 1,
}: {
  attempt: Attempt;
  before?: Attempt;
  revisionCount?: number;
}) {
  const e = attempt.evaluation;
  const firstPriorityIssue =
    e.judgments.find(
      (j) => j.verdict === "MISCONCEPTION" || j.verdict === "HOLD",
    )?.code ?? null;
  const [open, setOpen] = useState<string | null>(firstPriorityIssue);
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    setOpen(firstPriorityIssue);
    stopSpeaking();
    setSpeaking(false);
  }, [attempt.id, firstPriorityIssue]);

  useEffect(() => () => stopSpeaking(), []);

  const live = e.origin === "live";
  const canSpeak = supportsSpeechSynthesis();
  const isUngradedFreeInput =
    attempt.evaluationSource === "mock_free_ungraded" ||
    (!live && !attempt.isSampleAnswer);
  const counts = { MATCH: 0, MISSING: 0, MISCONCEPTION: 0, HOLD: 0 };
  e.judgments.forEach((j) => counts[j.verdict]++);
  const mood = e.passed === null ? "hold" : e.passed ? "pass" : "revise";
  const gap =
    e.total === null || attempt.selfScore === null
      ? null
      : attempt.selfScore - e.total * 10;

  const bannerHeadline =
    mood === "pass"
      ? "설명이 명확해졌어요"
      : mood === "hold"
        ? "판정을 보류합니다"
        : "다시 설명해 볼까요?";

  const toggleSpeakSummary = () => {
    if (speaking) {
      stopSpeaking();
      setSpeaking(false);
      return;
    }
    const scoreText =
      e.total === null ? "점수는 보류되었습니다." : `진단 점수는 10점 만점에 ${e.total}점입니다.`;
    const ok = speakKorean(`${bannerHeadline}. ${e.summary} ${scoreText}`, () =>
      setSpeaking(false),
    );
    setSpeaking(ok);
  };

  return (
    <div className="evaluation">
      <div className={`result-banner ${mood}`}>
        <span className="result-icon">
          <Icon
            name={
              mood === "pass" ? "check" : mood === "hold" ? "info" : "alert"
            }
            size={27}
          />
        </span>
        <div>
          <small>
            {live
              ? "실제 AI가 내 답변에서 추출한 진단 · 시연용 근거 카드 기준"
              : "사전 등록된 예시 답변의 시연 진단 · 내 입력의 평가가 아닙니다"}
          </small>
          <h2>{bannerHeadline}</h2>
          <p>{e.summary}</p>
          {e.decision === "HOLD" && (
            <p role="alert">
              근거 부족/충돌로 판정이 보류되었습니다. {e.holdReason}
            </p>
          )}
          {live && e.decision === "RETRY" && e.hintForNextStep && (
            <p>
              <strong>다음 단계 안내:</strong> {e.hintForNextStep}
            </p>
          )}
          {canSpeak && (
            <button
              type="button"
              className={`tts-btn result-tts ${speaking ? "active" : ""}`}
              onClick={toggleSpeakSummary}
            >
              <Icon name={speaking ? "volumeOff" : "volume"} size={15} />
              {speaking ? "읽기 멈춤" : "진단 결과 듣기"}
            </button>
          )}
        </div>
        <div className="result-number">
          <strong>
            {e.total === null ? "—" : e.total}
            <small>{e.total === null ? "" : "/10"}</small>
          </strong>
          <span>{e.total === null ? "점수 보류" : "진단 점수"}</span>
        </div>
      </div>

      <div className="result-counts">
        {(["MATCH", "MISSING", "MISCONCEPTION", "HOLD"] as Verdict[]).map(
          (v) => (
            <div key={v}>
              <strong>{counts[v]}</strong>
              <span>{verdictName[v]}</span>
            </div>
          ),
        )}
      </div>

      {before && attempt.phase === "REVISE" && (
        <BeforeAfter
          before={before}
          after={attempt}
          revisionCount={revisionCount}
        />
      )}

      <div className="comparison">
        <section className="surface">
          <div className="surface-head">
            <div>
              <span className="eyebrow">내 답변 확인</span>
              <h2>{live ? "진단 대상 내 답변" : "진단 대상 예시 답변"}</h2>
            </div>
            <Badge tone={attempt.assisted ? "amber" : "slate"}>
              {attempt.assisted ? "힌트 사용" : "도움 없이 작성"}
            </Badge>
          </div>
          <p className="answer-copy">
            {(() => {
              const source = attempt.evaluatedAnswer || attempt.answer;
              const marked = e.judgments
                .filter((j) => j.highlightRange)
                .sort(
                  (a, b) => a.highlightRange!.start - b.highlightRange!.start,
                );
              if (!marked.length) return source;
              let cursor = 0;
              return (
                <>
                  {marked.map((j) => {
                    const range = j.highlightRange!;
                    if (range.start < cursor) return null;
                    const beforeText = source.slice(cursor, range.start);
                    cursor = range.end;
                    return (
                      <span key={j.code}>
                        {beforeText}
                        <button
                          type="button"
                          className={`sentence-highlight ${j.verdict.toLowerCase()}`}
                          onClick={() => setOpen(j.code)}
                          aria-label={`${j.title} 근거 보기`}
                        >
                          <em className="highlight-tag" aria-hidden="true">
                            {highlightMarker[j.verdict]}
                          </em>
                          {source.slice(range.start, range.end)}
                        </button>
                      </span>
                    );
                  })}
                  {source.slice(cursor)}
                </>
              );
            })()}
          </p>
          {e.judgments
            .filter((j) => j.verdict === "MISSING")
            .map((j) => (
              <div className="missing-note" key={j.code}>
                누락 · {j.title}: {j.reason}
              </div>
            ))}
          {isUngradedFreeInput && (
            <div className="caution">
              내가 작성한 답변은 이 진단의 대상이 아닙니다. 아래에 별도로
              보존됩니다.
            </div>
          )}
          {isUngradedFreeInput && (
            <details>
              <summary>내가 작성한 답변 보기</summary>
              <p className="answer-copy">{attempt.answer}</p>
            </details>
          )}
          <small className="keyword-note">
            {live
              ? "실제 AI 진단의 근거 ID와 형식을 검증했습니다."
              : "표시된 문장(✓ 맞음 · ✕ 오개념)을 누르면 아래 근거가 펼쳐집니다."}
          </small>
        </section>

        <section className="surface">
          <div className="surface-head">
            <div>
              <span className="eyebrow">예상과 실제 비교</span>
              <h2>생각과 진단의 차이</h2>
            </div>
          </div>
          <div className="gap-values">
            <span>
              <small>예상한 이해도</small>
              <strong>
                {attempt.selfScore === null ? "미입력" : `${attempt.selfScore}%`}
              </strong>
            </span>
            <span>
              <small>진단 점수</small>
              <strong>
                {e.total === null ? "보류" : `${e.total * 10}%`}
              </strong>
            </span>
          </div>
          <div className="gap-note">
            {gap === null
              ? "판정 보류 또는 자기평가 미입력으로 격차를 계산하지 않습니다."
              : gap === 0
                ? "예상과 진단 점수가 정확히 일치합니다!"
                : Math.abs(gap) <= 15
                  ? `격차가 ${Math.abs(gap)}%p로 예상과 실제 이해도가 잘 맞았습니다.`
                  : gap > 0
                    ? `예상보다 ${gap}%p 낮았습니다. 근거를 다시 살펴보세요.`
                    : `예상보다 ${Math.abs(gap)}%p 높았습니다.`}
          </div>
        </section>
      </div>

      <section className="surface">
        <div className="surface-head">
          <div>
            <span className="eyebrow">채점 기준별 확인</span>
            <h2>항목별 상세 진단</h2>
          </div>
          <Badge tone="slate">5개 핵심 항목</Badge>
        </div>
        <div className="judgments">
          {e.judgments.map((j, index) => (
            <div className="judgment" key={j.code}>
              <button
                type="button"
                onClick={() => setOpen(open === j.code ? null : j.code)}
                aria-expanded={open === j.code}
              >
                <span className="judgment-index">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span className="judgment-name">
                  <strong>{j.title}</strong>
                  <small>{j.reason}</small>
                  {j.evidence.length > 0 && (
                    <small className="citation-badge">
                      [근거: {j.evidence[0].locator}]
                    </small>
                  )}
                </span>
                <span className={`verdict ${j.verdict.toLowerCase()}`}>
                  <Icon
                    name={
                      j.verdict === "MATCH"
                        ? "check"
                        : j.verdict === "HOLD"
                          ? "info"
                          : "alert"
                    }
                    size={14}
                  />
                  {verdictName[j.verdict]}
                </span>
                <b>{j.score === null ? "—" : `${j.score}/2`}</b>
                <span className="judgment-toggle-label">
                  {open === j.code ? "닫기" : "근거 보기"}
                  <Icon
                    name="chevron"
                    size={16}
                    className={open === j.code ? "rotated" : ""}
                  />
                </span>
              </button>
              {open === j.code && (
                <div className="evidence">
                  <p>{j.reason}</p>
                  {j.evidence.length ? (
                    j.evidence.map((source) => (
                      <blockquote key={source.id}>
                        <small>
                          <Icon name="book" size={14} /> {source.source} ·{" "}
                          {source.locator}
                        </small>
                        <span>“{source.quote}”</span>
                        {source.sourceUrl ? (
                          <a
                            href={source.sourceUrl}
                            target="_blank"
                            rel="noreferrer"
                          >
                            출처 URL
                          </a>
                        ) : (
                          <small>시연용 개념 카드 근거</small>
                        )}
                        <em>
                          {source.kind === "verified"
                            ? "확인된 자료"
                            : "데모용 근거 예시"}{" "}
                          · 실제 강의자료 원문 검증은 향후 적용 예정입니다.
                        </em>
                      </blockquote>
                    ))
                  ) : (
                    <div className="no-evidence">
                      <Icon name="info" size={15} /> 충분한 근거가 없어 판정을
                      보류했습니다.
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
        <p className="rubric-foot">
          <Icon name="shield" size={16} /> 일치 2점 · 누락 0~1점 · 오개념 0점 ·
          근거 부족 시 점수 보류 (통과 기준: 8/10 이상 · 핵심 항목 충족 · 오개념
          0건)
        </p>
      </section>
    </div>
  );
}
