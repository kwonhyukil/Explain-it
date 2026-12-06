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
    attempt.evaluationSource === "legacy_unverified" ||
    (!live && !attempt.isSampleAnswer);
  const counts = { MATCH: 0, MISSING: 0, MISCONCEPTION: 0, HOLD: 0 };
  e.judgments.forEach((j) => counts[j.verdict]++);

  const matchedItems = e.judgments.filter((j) => j.verdict === "MATCH");
  const misconceptionItems = e.judgments.filter(
    (j) => j.verdict === "MISCONCEPTION",
  );
  const missingItems = e.judgments.filter((j) => j.verdict === "MISSING");

  const mood = e.passed === null ? "hold" : e.passed ? "pass" : "revise";
  const gap =
    e.total === null || attempt.selfScore === null
      ? null
      : attempt.selfScore - e.total * 10;

  const statusBadge =
    e.passed === null
      ? { label: "판정 보류", tone: "slate" }
      : isUngradedFreeInput
        ? { label: "미검증 · 자유 입력", tone: "slate" }
        : misconceptionItems.length > 0
          ? { label: "오개념 발견", tone: "amber" }
          : e.passed
            ? { label: "이해 완료", tone: "green" }
            : { label: "보충 필요", tone: "amber" };

  const bannerHeadline =
    mood === "pass"
      ? "설명이 명확해졌어요"
      : mood === "hold"
        ? "판정을 보류합니다"
        : "다시 설명해 볼까요?";

  const constructiveFeedback = (() => {
    if (mood === "hold") return e.summary;
    const parts: string[] = [];
    if (matchedItems.length > 0) {
      parts.push(
        `'${matchedItems[0].title}'${matchedItems.length > 1 ? ` 등 ${matchedItems.length}개 핵심 항목` : ""}은 잘 짚었습니다.`,
      );
    }
    if (misconceptionItems.length > 0) {
      parts.push(
        `다만 '${misconceptionItems[0].title}' 개념을 다른 뜻과 혼동한 부분이 있어 근거를 확인하고 바로잡아 보세요.`,
      );
    } else if (missingItems.length > 0) {
      parts.push(
        `다만 '${missingItems[0].title}'${missingItems.length > 1 ? ` 외 ${missingItems.length - 1}개` : ""} 설명이 빠져 있어 보충해 보세요.`,
      );
    } else if (mood === "pass") {
      parts.push("핵심 개념을 빠짐없이 정확하게 설명했어요.");
    }
    return parts.join(" ") || e.summary;
  })();

  const toggleSpeakSummary = () => {
    if (speaking) {
      stopSpeaking();
      setSpeaking(false);
      return;
    }
    const scoreText = isUngradedFreeInput
      ? "자유 입력 답변은 체험 모드에서 채점되지 않고 그대로 저장되었습니다."
      : e.total === null
        ? "점수는 보류되었습니다."
        : `진단 점수는 10점 만점에 ${e.total}점입니다.`;
    const ok = speakKorean(
      `${bannerHeadline}. ${constructiveFeedback} ${scoreText}`,
      () => setSpeaking(false),
    );
    setSpeaking(ok);
  };

  return (
    <div className="evaluation">
      {isUngradedFreeInput && (
        <section className="surface ungraded-user-card" role="status">
          <div className="surface-head">
            <div>
              <span className="eyebrow">내 자유 입력 · 미검증</span>
              <h2>작성한 답변을 안전하게 저장했어요</h2>
            </div>
            <Badge tone="slate">미검증 · 실제 평가 없음</Badge>
          </div>
          <p className="ungraded-copy">
            체험 모드에서는 직접 작성한 자유 입력의 의미를 AI가 채점하지 않아요.
            내 답변의 점수·오개념 개수·실제 이해도 통계에는 반영되지 않으며,
            아래에는 <strong>참고용 시연 예시 진단</strong>이 함께 제공됩니다.
          </p>
          <details className="user-answer-details">
            <summary>내가 작성한 답변 보기</summary>
            <p className="answer-copy">{attempt.answer}</p>
          </details>
        </section>
      )}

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
          <div className="result-banner-tags">
            <Badge tone={statusBadge.tone}>{statusBadge.label}</Badge>
            <small>
              {live
                ? "실제 AI가 내 답변에서 추출한 진단 · 시연용 근거 카드 기준"
                : "사전 등록된 예시 답변의 시연 진단 · 내 입력의 평가가 아닙니다"}
            </small>
          </div>
          <h2>{bannerHeadline}</h2>
          <p>{constructiveFeedback}</p>
          {e.summary !== constructiveFeedback && (
            <p className="result-sub-summary">{e.summary}</p>
          )}
          {e.decision === "HOLD" && (
            <p role="alert">
              근거 부족/충돌로 판정이 보류되었습니다. {e.holdReason}
            </p>
          )}
          {live && e.decision === "RETRY" && e.hintForNextStep && (
            <p>
              <strong>다음 학습 행동:</strong> {e.hintForNextStep}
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
          {e.total === null ? (
            <>
              <strong>—</strong>
              <span>점수 보류</span>
            </>
          ) : isUngradedFreeInput ? (
            <>
              <strong>—</strong>
              <span>참고 예시 {e.total}/10</span>
            </>
          ) : (
            <>
              <strong>
                {e.total}
                <small>/10</small>
              </strong>
              <span>진단 점수</span>
            </>
          )}
        </div>
      </div>

      <div className="concept-breakdown" aria-label="이해 항목과 부족 항목 요약">
        <div className="breakdown-col match">
          <strong>
            <Icon name="check" size={15} /> 정확하게 설명한 개념 (
            {matchedItems.length})
          </strong>
          {matchedItems.length ? (
            <ul>
              {matchedItems.map((j) => (
                <li key={j.code}>{j.title}</li>
              ))}
            </ul>
          ) : (
            <p>확인된 일치 항목이 아직 없어요.</p>
          )}
        </div>
        <div className="breakdown-col misconception">
          <strong>
            <Icon name="alert" size={15} /> 잘못 이해한 개념 (
            {misconceptionItems.length})
          </strong>
          {misconceptionItems.length ? (
            <ul>
              {misconceptionItems.map((j) => (
                <li key={j.code}>
                  <button
                    type="button"
                    className="breakdown-jump"
                    onClick={() => setOpen(j.code)}
                  >
                    {j.title}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p>발견된 오개념이 없어요.</p>
          )}
        </div>
        <div className="breakdown-col missing">
          <strong>
            <Icon name="info" size={15} /> 설명에서 빠진 개념 (
            {missingItems.length})
          </strong>
          {missingItems.length ? (
            <ul>
              {missingItems.map((j) => (
                <li key={j.code}>
                  <button
                    type="button"
                    className="breakdown-jump"
                    onClick={() => setOpen(j.code)}
                  >
                    {j.title}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p>누락된 핵심 개념이 없어요.</p>
          )}
        </div>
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
              <span className="eyebrow">
                {live ? "내 답변 확인" : "참고 예시 확인"}
              </span>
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
          {missingItems.map((j) => (
            <div className="missing-note" key={j.code}>
              누락 · {j.title}: {j.reason}
            </div>
          ))}
          {isUngradedFreeInput && (
            <div className="caution">
              위 문장은 사전 등록된 예시 답변입니다. 내가 작성한 답변은 위
              '내 자유 입력' 카드에 별도로 보존됩니다.
            </div>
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
              <small>{isUngradedFreeInput ? "참고 예시 점수" : "진단 점수"}</small>
              <strong>
                {e.total === null ? "보류" : `${e.total * 10}%`}
              </strong>
            </span>
          </div>
          <div className="gap-note">
            {isUngradedFreeInput
              ? "자유 입력 답변은 체험 모드에서 미평가 상태이므로 실제 메타인지 격차를 산정하지 않습니다."
              : gap === null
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
            <span className="eyebrow">채점 기준별 확인 · 상세 근거</span>
            <h2>항목별 상세 진단</h2>
          </div>
          <Badge tone="slate">
            일치 {counts.MATCH} · 누락 {counts.MISSING} · 오개념{" "}
            {counts.MISCONCEPTION}
            {counts.HOLD > 0 ? ` · 보류 ${counts.HOLD}` : ""}
          </Badge>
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
