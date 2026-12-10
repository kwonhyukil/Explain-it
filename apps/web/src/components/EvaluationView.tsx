import { useEffect, useState } from "react";
import { BeforeAfter } from "../features/correction/BeforeAfter";
import {
  getAttemptSource,
  getDemoReferenceEvaluation,
  getEffectiveEvaluation,
  getEvaluationScorePercent,
  isUngradedAttempt,
} from "../features/evaluationSource";
import { buildHighlightSegments } from "../features/highlightSegments";
import {
  speakKorean,
  stopSpeaking,
  supportsSpeechSynthesis,
} from "../features/speech";
import type { Attempt, Verdict } from "../types";
import { Icon } from "./Icon";
import { CriterionFeedback } from "./learning/CriterionFeedback";
import { DiagnosisSummary } from "./learning/DiagnosisSummary";
import { Badge } from "./UiPrimitives";

const highlightMarker: Record<Verdict, string> = {
  MATCH: "✓ ",
  MISSING: "! ",
  MISCONCEPTION: "✕ ",
  HOLD: "? ",
};

export function EvaluationView({
  conceptId,
  attempt,
  before,
  revisionCount = 1,
  hideBeforeAfter = false,
}: {
  conceptId: string;
  attempt: Attempt;
  before?: Attempt;
  revisionCount?: number;
  hideBeforeAfter?: boolean;
}) {
  const source = getAttemptSource(attempt);
  const isLocalAi = source === "local_ai_user";
  const live = source === "live_user" || isLocalAi;
  const isAutoPdfContract =
    attempt.contractTrustLevel === "auto_verified_from_pdf";
  const isUserMaterialContract =
    attempt.contractTrustLevel === "user_reviewed_material" ||
    Boolean(attempt.contractId?.startsWith("local-contract-"));
  const isUngradedFreeInput = isUngradedAttempt(attempt);
  const effectiveEval = getEffectiveEvaluation(attempt);
  const referenceEval = getDemoReferenceEvaluation(attempt);
  const e = effectiveEval ?? referenceEval;

  const firstPriorityIssue =
    e?.judgments.find(
      (j) => j.verdict === "MISCONCEPTION" || j.verdict === "HOLD",
    )?.code ?? null;
  const [openCode, setOpenCode] = useState<string | null>(firstPriorityIssue);
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    setOpenCode(firstPriorityIssue);
    stopSpeaking();
    setSpeaking(false);
  }, [attempt.id, firstPriorityIssue]);

  useEffect(() => () => stopSpeaking(), []);

  if (!e) {
    return (
      <div className="evaluation">
        <section className="v36-card" role="status">
          <div className="v36-card-head">
            <div>
              <span className="eyebrow">내 답변 · 미평가</span>
              <h2>작성한 설명을 안전하게 보관 중이에요</h2>
            </div>
            <Badge tone="slate">미검증 · 실제 평가 없음</Badge>
          </div>
          <p className="v36-subcopy" style={{ marginBottom: "14px" }}>
            이 답변에 연결된 평가 결과가 없어 점수나 오개념으로 계산하지 않아요.
          </p>
          <p className="answer-copy">{attempt.answer}</p>
        </section>
      </div>
    );
  }

  const canSpeak = supportsSpeechSynthesis();
  const matchedItems = e.judgments.filter((j) => j.verdict === "MATCH");
  const misconceptionItems = e.judgments.filter(
    (j) => j.verdict === "MISCONCEPTION",
  );
  const missingItems = e.judgments.filter((j) => j.verdict === "MISSING");
  const holdItems = e.judgments.filter((j) => j.verdict === "HOLD");

  const maxTotal = e.maxScore ?? 10;
  const scorePercent = getEvaluationScorePercent(e);
  const mood = e.passed === null ? "hold" : e.passed ? "pass" : "revise";
  const gap =
    isUngradedFreeInput || scorePercent === null || attempt.selfScore === null
      ? null
      : attempt.selfScore - scorePercent;

  const statusBadge = isUngradedFreeInput
    ? source === "legacy_unverified"
      ? { label: "출처 미상 · 미검증", tone: "slate" }
      : { label: "자유 입력 · 미평가", tone: "slate" }
    : e.passed === null
      ? { label: "판정 보류", tone: "slate" }
      : misconceptionItems.length > 0
        ? { label: "다르게 이해한 개념 있음", tone: "red" }
        : e.passed
          ? { label: "이해 확인", tone: "green" }
          : { label: "보완 필요", tone: "amber" };

  // Section 14.6: Honest verdict copy based strictly on PolicyEngine decision
  const bannerHeadline =
    mood === "pass"
      ? "핵심 개념을 충분히 설명했어요."
      : mood === "hold"
        ? "현재 자료만으로는 정확하게 판단하기 어려워요."
        : "조금 더 생각해 볼 부분이 있어요.";

  const constructiveFeedback = (() => {
    if (mood === "hold") {
      return (
        e.holdReason ||
        e.summary ||
        "근거가 충분하지 않거나 확인이 필요해 판정을 보류했어요."
      );
    }
    const parts: string[] = [];
    if (matchedItems.length > 0) {
      parts.push(
        `'${matchedItems[0].title}'${matchedItems.length > 1 ? ` 등 ${matchedItems.length}개 개념` : ""}은 정확하게 설명했어요.`,
      );
    }
    if (misconceptionItems.length > 0) {
      parts.push(
        `'${misconceptionItems[0].title}' 부분은 원래 의미와 조금 다르게 이해한 내용이 보여서 근거를 확인하고 바로잡아 보면 좋아요.`,
      );
    } else if (missingItems.length > 0) {
      parts.push(
        `'${missingItems[0].title}'${missingItems.length > 1 ? ` 외 ${missingItems.length - 1}개` : ""} 내용을 덧붙이면 설명이 훨씬 완성돼요.`,
      );
    } else if (mood === "pass") {
      parts.push("핵심 개념을 빠짐없이 자신의 말로 잘 정리했어요.");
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
      ? "자유 입력 답변은 체험 모드에서 채점되지 않고 보관되었습니다."
      : e.total === null
        ? "근거 확인이 필요해 점수가 보류되었습니다."
        : `진단 점수는 ${maxTotal}점 만점에 ${e.total}점입니다.`;
    const ok = speakKorean(
      `${bannerHeadline} ${constructiveFeedback} ${scoreText}`,
      () => setSpeaking(false),
    );
    setSpeaking(ok);
  };

  const displayAnswerSource = live
    ? attempt.evaluatedAnswer || attempt.answer
    : attempt.demoSampleAnswer || attempt.evaluatedAnswer || attempt.answer;

  const provenanceText = isLocalAi
    ? isAutoPdfContract
      ? "로컬 AI 진단 · PDF 원문 기반 AI 생성 기준 (구조·인용 확인 · 공식 승인 아님)"
      : isUserMaterialContract
        ? "로컬 AI 진단 · 내가 검토한 자료 기준 (공식/교수자 승인 아님)"
        : "로컬 AI 진단 · 로컬 승인 근거 기준"
    : live
      ? "실제 AI 진단 · 승인 개념 근거 기준"
      : isUngradedFreeInput
        ? "참고용 시연 예시 진단 · 내 자유 입력의 평가가 아니에요"
        : "시연 예시 답변 진단 (체험 모드)";

  return (
    <div className="evaluation" style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
      {isUngradedFreeInput && (
        <section className="v36-card" role="status">
          <div className="v36-card-head" style={{ marginBottom: "10px" }}>
            <div>
              <span className="eyebrow">
                {source === "legacy_unverified"
                  ? "이전 기록 · 출처 미상"
                  : "내 자유 입력 · 미평가"}
              </span>
              <h3>작성한 설명을 안전하게 저장했어요</h3>
            </div>
            <Badge tone="slate">미검증 · 실제 평가 없음</Badge>
          </div>
          <p className="v36-subcopy" style={{ marginTop: 0 }}>
            체험 모드에서는 직접 쓴 자유 입력을 AI가 채점하지 않아요. 내 통계나
            복습 추천에는 반영되지 않으며, 아래에 참고용 시연 진단 화면을 함께
            보여드려요.
          </p>
          <details className="user-answer-details" style={{ marginTop: "10px" }}>
            <summary>내가 작성한 답변 보기</summary>
            <p className="answer-copy">{attempt.answer}</p>
          </details>
        </section>
      )}

      {/* Top Honest Diagnosis Summary Banner */}
      <section className={`v36-diagnosis-banner ${mood}`} aria-label="진단 요약">
        <div style={{ flex: 1, minWidth: "240px" }}>
          <div className="v36-inline-actions">
            <Badge tone={statusBadge.tone}>{statusBadge.label}</Badge>
            {isLocalAi && (
              <Badge tone="teal">
                로컬 AI{attempt.modelName ? ` · ${attempt.modelName}` : ""}
              </Badge>
            )}
            {isLocalAi && isAutoPdfContract && (
              <Badge tone="violet">
                PDF 원문 기반 AI 기준
                {attempt.contractVersion ? ` · v${attempt.contractVersion}` : ""}
              </Badge>
            )}
            {isLocalAi && !isAutoPdfContract && isUserMaterialContract && (
              <Badge tone="green">
                내가 검토한 기준
                {attempt.contractVersion ? ` · v${attempt.contractVersion}` : ""}
              </Badge>
            )}
            <small style={{ fontSize: "12.5px", color: "var(--color-text-secondary)" }}>
              {provenanceText}
            </small>
          </div>
          <h2>{bannerHeadline}</h2>
          <p style={{ margin: "6px 0 0", color: "var(--color-text-secondary)", fontSize: "14.5px", lineHeight: 1.6 }}>
            {constructiveFeedback}
          </p>
          {e.decision === "HOLD" && (
            <p
              role="alert"
              style={{
                margin: "10px 0 0",
                fontSize: "13.5px",
                color: "var(--color-text-primary)",
                fontWeight: 600,
              }}
            >
              보류 안내: 근거가 부족하거나 충돌하여 점수와 통과 여부를 확정하지
              않았어요.{e.holdReason ? ` (${e.holdReason})` : ""}
            </p>
          )}
          <div className="v36-diagnosis-counts">
            <Badge tone="green" icon="check">
              이해 {matchedItems.length}
            </Badge>
            <Badge tone={misconceptionItems.length > 0 ? "red" : "slate"} icon="xCircle">
              다르게 이해 {misconceptionItems.length}
            </Badge>
            <Badge tone={missingItems.length > 0 ? "amber" : "slate"} icon="alert">
              빠진 개념 {missingItems.length}
            </Badge>
            {holdItems.length > 0 && (
              <Badge tone="slate" icon="info">
                판정 보류 {holdItems.length}
              </Badge>
            )}
            {canSpeak && (
              <button
                type="button"
                className={`tts-btn ${speaking ? "active" : ""}`}
                onClick={toggleSpeakSummary}
              >
                <Icon name={speaking ? "volumeOff" : "volume"} size={14} />
                {speaking ? "읽기 멈춤" : "결과 듣기"}
              </button>
            )}
          </div>
        </div>

        <div
          className="result-number"
          style={{
            minWidth: "108px",
            padding: "14px 18px",
            borderRadius: "14px",
            background: "var(--color-surface)",
            border: "1px solid var(--color-border)",
            textAlign: "center",
          }}
        >
          {e.total === null ? (
            <>
              <strong>—</strong>
              <span>점수 보류</span>
            </>
          ) : isUngradedFreeInput ? (
            <>
              <strong>—</strong>
              <span>
                참고 예시 {e.total}/{maxTotal}
              </span>
            </>
          ) : (
            <>
              <strong>
                {e.total}
                <small>/{maxTotal}</small>
              </strong>
              <span>진단 점수</span>
              <p className="v41-score-caveat">
                항목 충족 요약 · 이해 전체 단정 아님
              </p>
            </>
          )}
        </div>
      </section>

      {/* 3-Block Visual Breakdown (A: Match / B: Misconception / C: Missing) */}
      <DiagnosisSummary
        matchedItems={matchedItems}
        misconceptionItems={misconceptionItems}
        missingItems={missingItems}
        holdItems={holdItems}
        onSelectCriterion={(code) => setOpenCode(code)}
      />

      {/* Revision Before/After inline comparison */}
      {!hideBeforeAfter && before && attempt.phase === "REVISE" && (
        <BeforeAfter
          conceptId={conceptId}
          before={before}
          after={attempt}
          revisionCount={revisionCount}
        />
      )}

      {/* Answer Sentence Highlights + Self-Assessment Comparison */}
      <div className="comparison">
        <section className="v36-card">
          <div className="v36-card-head" style={{ marginBottom: "14px" }}>
            <div>
              <span className="eyebrow">
                {live ? "내 설명 문장 분석" : "참고 예시 문장 분석"}
              </span>
              <h3 style={{ fontSize: "17px", marginTop: "2px" }}>
                {live ? "내가 작성한 설명" : "진단 대상 예시 답변"}
              </h3>
            </div>
            <Badge
              tone={
                attempt.usedSampleAnswer || attempt.assisted ? "amber" : "slate"
              }
            >
              {live && attempt.usedSampleAnswer
                ? "예시 참고 · 독립 성취 제외"
                : attempt.assisted
                  ? "힌트 참고"
                  : "독립 작성"}
            </Badge>
          </div>
          <p className="answer-copy">
            {buildHighlightSegments(displayAnswerSource, e.judgments).map(
              (seg) => {
                if (seg.judgments.length === 0 || !seg.primaryVerdict) {
                  return (
                    <span key={`plain-${seg.start}-${seg.end}`}>
                      {seg.text}
                    </span>
                  );
                }
                const primary = seg.judgments[0];
                const allTitles = seg.judgments.map((j) => j.title).join(", ");
                const isOverlapped = seg.judgments.length > 1;
                return (
                  <button
                    key={`hl-${seg.start}-${seg.end}-${seg.judgments.map((j) => j.code).join("-")}`}
                    type="button"
                    className={`sentence-highlight ${seg.primaryVerdict.toLowerCase()}`}
                    title={allTitles}
                    onClick={() => setOpenCode(primary.code)}
                    aria-label={`${allTitles} 근거 보기`}
                  >
                    <em className="highlight-tag" aria-hidden="true">
                      {highlightMarker[seg.primaryVerdict]}
                      {isOverlapped ? `(${seg.judgments.length}) ` : ""}
                    </em>
                    {seg.text}
                  </button>
                );
              },
            )}
          </p>
          <small className="keyword-note">
            표시된 문장(✓ 이해 · ✕ 다르게 이해 · ? 보류)을 누르면 아래 근거가
            바로 열려요.
          </small>
        </section>

        <section className="v36-card">
          <div className="v36-card-head" style={{ marginBottom: "14px" }}>
            <div>
              <span className="eyebrow">이해 감각 확인</span>
              <h3 style={{ fontSize: "17px", marginTop: "2px" }}>
                예상한 이해도와 진단 비교
              </h3>
            </div>
          </div>
          <div className="gap-values">
            <span>
              <small>내가 예상한 이해도</small>
              <strong>
                {attempt.selfScore === null ? "미선택" : `${attempt.selfScore}%`}
              </strong>
            </span>
            <span>
              <small>{isUngradedFreeInput ? "참고 예시 점수" : "진단 결과"}</small>
              <strong>
                {scorePercent === null ? "보류" : `${scorePercent}%`}
              </strong>
            </span>
          </div>
          <div className="gap-note">
            {isUngradedFreeInput
              ? "체험 모드의 자유 입력은 실제 채점되지 않아 격차를 계산하지 않아요."
              : gap === null
                ? "판정이 보류되었거나 자기평가를 선택하지 않아 격차를 계산하지 않아요."
                : gap === 0
                  ? "예상한 이해도와 진단 결과가 정확히 일치해요."
                  : Math.abs(gap) <= 15
                    ? `차이가 ${Math.abs(gap)}%p로 자신의 이해 상태를 잘 파악하고 있어요.`
                    : gap > 0
                      ? `예상보다 ${gap}%p 낮았어요. 빠진 부분이나 오개념을 확인해 보세요.`
                      : `예상보다 ${Math.abs(gap)}%p 더 정확하게 설명했어요.`}
          </div>
        </section>
      </div>

      {/* Expandable Criterion-by-Criterion Evidence */}
      <section className="v36-card" aria-label="항목별 근거 확인">
        <div className="v36-card-head">
          <div>
            <span className="eyebrow">평가 기준 · 자료 근거</span>
            <h3>항목별 상세 진단 및 근거</h3>
          </div>
          <Badge tone="slate">기준 {e.rubricVersion}</Badge>
        </div>
        <CriterionFeedback
          judgments={e.judgments}
          openCode={openCode}
          onToggleOpen={(code) =>
            setOpenCode((prev) => (prev === code ? null : code))
          }
          isLocalAi={isLocalAi}
          isUserMaterialContract={isUserMaterialContract}
        />
        <p className="rubric-foot" style={{ marginTop: "14px" }}>
          <Icon name="shield" size={15} /> 통과 기준: 80%(8/{maxTotal}) 이상 ·
          필수 항목 충족 · 오개념 0건 · 근거 부족 시 판정 보류
        </p>
      </section>
    </div>
  );
}
