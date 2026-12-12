import { Evidence44 } from "./Evidence44";
import type { SessionGrowthSummary } from "../../features/achievements";
import { Link } from "react-router";
import { transferLabels, transferStatus } from "../../features/learningIntegrity";
import { buildHighlightSegments } from "../../features/highlightSegments";
import { diagnosticReason, verifiedQuote } from "../../services/diagnostic43";
import "../../styles/report43.css";
import "../../styles/learning44.css";
import {
  attemptSourceLabel,
  getAttemptSource,
  isHoldAttempt,
  getEffectiveEvaluation,
  getSessionSourceSummary,
  isSelfCheckAttempt,
  isUngradedAttempt,
  sessionSourceSummaryLabel,
  verificationStatusLabel,
} from "../../features/evaluationSource";
import { SelfCheckPanel } from "../../features/evidence/SelfCheckPanel";
import type { ReviewRecommendation } from "../../features/review";
import type {
  Attempt,
  Concept,
  LearningSession,
  WorkspaceState,
} from "../../types";
import { EvaluationView } from "../EvaluationView";
import { BeforeAfterComparison } from "../history/BeforeAfterComparison";
import { Icon } from "../Icon";
import { Badge, Button, phaseName } from "../UiPrimitives";

export interface LearningResultProps {
  session: LearningSession;
  concept: Concept;
  growth: SessionGrowthSummary;
  selfCheckMode: boolean;
  workspace: WorkspaceState;
  nextConcept?: Concept;
  nextReview?: ReviewRecommendation;
  onSaveSelfCheck: (
    attemptId: string,
    items: NonNullable<Attempt["selfCheckItems"]>,
    note?: string,
  ) => Promise<void>;
  onStartDeepFromQuickCheck: () => void;
  onStartNextConcept?: () => void;
  onStartNextReview?: () => void;
  onRepeatConcept?: () => void;
  onOpenHistory: () => void;
  onOpenLearn: () => void;
}

function StageRecord({ attempt, title, label, status }: {
  attempt?: Attempt; title: string; label: string; status?: string;
}) {
  const ev = attempt && getEffectiveEvaluation(attempt);
  const confirmed = ev && attempt && !isHoldAttempt(attempt) ? ev : null;
  const items = confirmed?.judgments ?? [];
  const count = items.filter((j) => j.verdict === "MATCH").length;
  const highlights = items.flatMap((j) => {
    if (!attempt || (j.verdict !== "MATCH" && j.verdict !== "MISCONCEPTION")) return [];
    const quote = verifiedQuote(attempt.answer, j.highlight);
    return quote ? [{ ...j, highlight: quote, highlightRange: undefined }] : [];
  });
  const state = status ?? (!attempt ? "미실시" : !ev ? "미평가" : !confirmed
    ? "판정 보류" : confirmed.passed ? "기준 통과" : "보완 필요");
  const gaps = items.filter((j) => j.verdict === "MISSING" || j.verdict === "MISCONCEPTION");
  return (
    <section className="r43-panel r43-stage" aria-label={title}>
      <span className="r43-label">{label}</span>
      <div className="r43-heading">
        <h2>{title}</h2>
        <strong className="r43-state" data-pass={confirmed?.passed}>{state}</strong>
      </div>
      {attempt && <>
        <p>{attemptSourceLabel(getAttemptSource(attempt))}
          {items.length > 0 && <> · 충족 기준 {count}/{items.length}</>}
          {attempt.assisted && <> · 힌트 {attempt.hintCount ? attempt.hintCount + "회 " : ""}사용</>}
        </p>
        {attempt.phase === "TRANSFER" && <h3>{attempt.question}</h3>}
        <blockquote>{buildHighlightSegments(attempt.answer, highlights).map((part) =>
          part.primaryVerdict ? <mark key={part.start} data-state={part.primaryVerdict}>
            {part.text}</mark> : part.text
        )}</blockquote>
        {!!gaps.length && <details>
          <summary>오개념과 빠진 개념 {gaps.length}개</summary>
          {gaps.map((j) => <p key={j.criterionId}><strong>{j.verdict === "MISCONCEPTION" ? "오개념" : "누락"} · {j.title}</strong><br />{diagnosticReason(j)}</p>)}
        </details>}
        {items.some(j => j.evidence?.length) && <details>
          <summary>항목별 원문과 판단 이유</summary>
          {items.map(j => j.evidence?.length ? <section key={j.criterionId}>
            <h3>{j.title}</h3><p>{diagnosticReason(j)}</p>
            <Evidence44 items={j.evidence} />
          </section> : null)}
        </details>}
        {attempt.phase === "TRANSFER" && <p>설명과 별도로 평가한 적용 연습이에요.</p>}
      </>}
    </section>
  );
}

/**
 * Step 4 — Flagship Learning Result Screen (Competition Hero Screen).
 * Honest outcome copy strictly grounded in PolicyEngine & provenance state.
 */
export function LearningResult({
  session,
  concept,
  growth,
  selfCheckMode,
  workspace,
  nextConcept,
  nextReview,
  onSaveSelfCheck,
  onStartDeepFromQuickCheck,
  onStartNextConcept,
  onStartNextReview,
  onRepeatConcept,
  onOpenHistory,
  onOpenLearn,
}: LearningResultProps) {
  const explainAttempt = session.attempts.find((a) => a.phase === "EXPLAIN");
  const reviseAttempts = session.attempts.filter((a) => a.phase === "REVISE");
  const latestRevise = reviseAttempts.at(-1);
  const transferAttempt = [...session.attempts]
    .reverse()
    .find((a) => a.phase === "TRANSFER");

  const outcomeHeadline = (() => {
    if (selfCheckMode || growth.hasUngradedOnly) {
      return "자기설명 학습을 기록했어요.";
    }
    if (growth.verificationStatus === "hold") {
      return "학습 기록을 저장했어요. 일부 개념은 추가 확인이 필요해요.";
    }
    if (
      growth.correctedMisconceptions > 0 &&
      growth.remainingMisconceptions === 0
    ) {
      return "한 단계 더 이해했어요!";
    }
    if (growth.sameRubricCompared && growth.delta !== null && growth.delta > 0) {
      return "이해한 부분이 늘었어요. 변화 과정을 확인해 보세요.";
    }
    if (growth.sameRubricCompared && growth.delta !== null && growth.delta < 0) {
      return "다시 정리한 설명을 기록했어요. 이전과 달라진 부분을 확인해 보세요.";
    }
    if (growth.remainingMisconceptions > 0) {
      return "이해한 부분이 늘었어요. 남은 개념도 다시 확인해 보세요.";
    }
    return "핵심 개념을 자신의 말로 정리했어요!";
  })();

  const outcomeSubcopy = (() => {
    if (selfCheckMode) {
      return `${concept.title}에 대한 자기설명과 자기점검 내용을 학습 기록에 안전하게 저장했어요.`;
    }
    if (growth.hasUngradedOnly) {
      return "체험 모드에서 작성한 자유 입력 원문을 안전하게 보관했어요. 실제 점수·통계에는 반영되지 않아요.";
    }
    if (growth.isQuickCheck) {
      return "핵심 질문 1개로 이해 상태를 빠르게 점검했어요. 원하면 집중 학습으로 이어서 점검할 수 있어요.";
    }
    if (growth.correctedMisconceptions > 0) {
      return `처음 설명에서 발견된 오개념 ${growth.correctedMisconceptions}건을 스스로 다시 설명하며 바로잡았어요.`;
    }
    return `${concept.title}의 설명과 진단 결과를 학습 기록에 저장했어요.`;
  })();

  const sourceSummary = getSessionSourceSummary(session);

  if (
    !selfCheckMode && !growth.isQuickCheck && !growth.isTargetedReview &&
    import.meta.env.VITE_LEGACY_OLLAMA !== "true" &&
    (sourceSummary === "mock_only" || session.attempts.some((a) => a.provider === "gemini"))
  ) {
    const isDemo = sourceSummary === "mock_only";
    const latest = latestRevise ?? explainAttempt;
    const evaluation = latest && !isHoldAttempt(latest) ? getEffectiveEvaluation(latest) : null;
    const weaknesses = evaluation?.judgments.filter((j) =>
      j.verdict === "MISSING" || j.verdict === "MISCONCEPTION") ?? [];
    const transfer = transferStatus(session);
    const firstPassed = explainAttempt && !isHoldAttempt(explainAttempt) && getEffectiveEvaluation(explainAttempt)?.passed;
    const canRepeat = weaknesses.length > 0 || transfer === "retry";
    const missingFixed = growth.correctedItems.filter((title) => !growth.resolvedMisconceptionItems.includes(title));
    return (
      <div className="report43 growth43">
        <header className="r43-heading">
          <div>
            <span className="r43-label">최종 성장 리포트 · {concept.title}</span>
            <h1>{growth.verificationStatus === "hold" || transfer === "hold" ? "일부 내용을 확정하지 못했어요."
              : growth.hasUngradedOnly ? "작성한 설명을 기록했어요."
              : growth.resolvedMisconceptionItems.length > 0 ? "다시 설명하며 오개념을 바로잡았어요."
              : weaknesses.length || transfer === "retry" ? "아직 보완할 부분이 있어요."
              : growth.sameRubricCompared && growth.delta !== null && growth.delta > 0 ? "다시 설명하며 보완한 부분을 확인해 보세요."
              : "설명의 변화와 응용 결과"}</h1>
          </div>
          <div className="r43-actions">
            <Link to="/" className="btn btn-secondary">홈으로 돌아가기</Link>
            <Button kind="secondary" onClick={onOpenHistory}>학습 기록 보기</Button>
          </div>
        </header>
        <section className="v36-result-hero r43-hero" aria-label="학습 결과 요약">
          <div>
            <span>{isDemo ? "체험 모드 · 정해진 예시 결과" : sessionSourceSummaryLabel(sourceSummary)}</span>
            {growth.sameRubricCompared && growth.delta !== null ? <>
              <div className="r43-comparison">
                <div>첫 설명<strong>{growth.firstScore}/{growth.maxScore}</strong></div>
                <Icon name="arrow" size={22} />
                <div>재설명<strong>{growth.finalScore}/{growth.maxScore}</strong></div>
                <b data-decline={growth.delta < 0}>{growth.delta > 0 ? "+" : ""}{growth.delta}점</b>
              </div>
              <p>같은 평가 기준에서의 점수 차이예요. 응용 점수는 합산하지 않아요.</p>
            </> : <p>{latestRevise ? "출처와 기준이 같고 두 평가가 확정된 경우에만 점수를 비교해요."
              : firstPassed ? "첫 설명에서 기준을 충족해 재설명을 건너뛰었어요." : "현재까지 확인된 단계만 보여드려요."}</p>}
          </div>
          <svg className="growth44-map" viewBox="0 0 180 92" aria-hidden="true" fill="none">
            <path d="M8 77 C66 77 116 15 172 15" stroke="#acaaff" strokeWidth="2"/>
            <path d="M8 15 C66 15 116 77 172 77" stroke="#65d7ff" strokeDasharray="4 4"/>
            <circle cx="90" cy="46" r="24" fill="#826bfa44" stroke="#a292ff"/>
            <circle cx="90" cy="46" r="10" fill="#66d8ff"/>
            <circle cx="8" cy="77" r="5" stroke="#acaaff"/>
            <circle cx="172" cy="15" r="6" stroke="#68f3cf"/>
          </svg>
          <div className="r43-outcome">
            <span>TRANSFER · 별도 평가</span>
            <strong>{transferLabels[transfer]}</strong>
            {evaluation && <p>바로잡은 오개념 {growth.resolvedMisconceptionItems.length}개 · 남은 보완 항목 {weaknesses.length}개</p>}
          </div>
        </section>
        <div className="r43-columns">
          <StageRecord attempt={explainAttempt} title="첫 설명" label="BEFORE" />
          <StageRecord attempt={latestRevise} title="재설명" label="AFTER"
            status={!latestRevise && firstPassed ? "첫 설명 통과 · 생략" : undefined} />
        </div>
        <div className="r43-columns r43-follow">
        <section className="r43-panel" aria-label="복습할 부분">
          <h2>개념별 변화</h2>
          {growth.resolvedMisconceptionItems.length > 0 && <p><strong>바로잡은 오개념</strong> · {growth.resolvedMisconceptionItems.join(", ")}</p>}
          {missingFixed.length > 0 && <p><strong>보완한 개념</strong> · {missingFixed.join(", ")}</p>}
          {weaknesses.length > 0 ? <p><strong>다시 살펴볼 항목</strong> · {weaknesses.map((j) => j.title).join(", ")}</p>
            : <p>{evaluation ? "마지막 설명에 남은 오개념이나 누락 항목이 없어요." : "확정된 마지막 설명이 없어 보완 항목을 정하지 않았어요."}</p>}
          {isDemo && <p>체험 예시의 변화이며 실제 학습 성과에는 포함되지 않아요.</p>}
        </section>
        <StageRecord attempt={transferAttempt} label="TRANSFER" title="새 상황 응용" status={transferLabels[transfer]} />
        </div>
        <div className="r43-actions">
          {canRepeat && onRepeatConcept ? <Button onClick={onRepeatConcept}>이 개념 다시 설명하기</Button>
            : nextConcept && nextConcept.id !== session.conceptId && onStartNextConcept ?
              <Button onClick={onStartNextConcept}>다음 개념 · {nextConcept.title}</Button>
            : <Button onClick={onOpenLearn}>다른 개념 학습하기</Button>}
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "18px" }} className="v41-enter">
      {/* 1. Compact Honest Result Header (keeps Before/After comparison above the fold!) */}
      <section className="v36-result-hero v41-compact-hero" aria-label="학습 결과 요약">
        <div
          className="v36-inline-actions"
          style={{ justifyContent: "center", marginBottom: "8px" }}
        >
          <Badge tone={growth.isQuickCheck ? "teal" : "green"} icon="award">
            {growth.isQuickCheck ? "빠른 확인 완료" : "학습 완료"}
          </Badge>
          <Badge tone="slate">{sessionSourceSummaryLabel(sourceSummary)}</Badge>
          <Badge
            tone={
              growth.verificationStatus === "full_journey_verified"
                ? "green"
                : growth.verificationStatus === "hold"
                  ? "slate"
                  : "violet"
            }
          >
            {verificationStatusLabel(growth.verificationStatus)}
          </Badge>
        </div>

        <h1>{outcomeHeadline}</h1>
        <p>{outcomeSubcopy}</p>

        {growth.isMixedSource && growth.unverifiedStages.length > 0 && (
          <div
            className="pre-submit-warning"
            role="status"
            style={{
              marginTop: "16px",
              textAlign: "left",
              maxWidth: "640px",
              marginLeft: "auto",
              marginRight: "auto",
            }}
          >
            <Icon name="info" size={17} />
            <div>
              <strong>혼합 평가 세션 안내</strong>
              <p>
                {growth.verifiedStages.length > 0
                  ? `실제 AI 확인 단계: ${growth.verifiedStages.join(", ")}. `
                  : ""}
                미검증 단계: {growth.unverifiedStages.join(", ")}. 서로 다른
                출처의 점수는 합산하거나 비교하지 않아요.
              </p>
            </div>
          </div>
        )}

        <div
          className="v36-inline-actions"
          style={{ justifyContent: "center", marginTop: "24px" }}
        >
          {growth.isQuickCheck ? (
            <Button onClick={onStartDeepFromQuickCheck}>
              집중 학습으로 이어가기 <Icon name="arrow" size={16} />
            </Button>
          ) : (
            <Button onClick={onOpenLearn}>
              다른 개념 학습하기 <Icon name="arrow" size={16} />
            </Button>
          )}
          {nextReview && nextReview.isDue && onStartNextReview && (
            <Button kind="secondary" onClick={onStartNextReview}>
              복습할 개념 이어가기
            </Button>
          )}
          {nextConcept &&
            nextConcept.id !== session.conceptId &&
            onStartNextConcept && (
              <Button kind="secondary" onClick={onStartNextConcept}>
                다음 개념: {nextConcept.title}
              </Button>
            )}
          <Button kind="ghost" onClick={onOpenHistory}>
            학습 기록 보기
          </Button>
        </div>
      </section>

      {/* 2. Flagship Before/After Comparison (when EXPLAIN -> REVISE occurred) */}
      {!selfCheckMode && explainAttempt && latestRevise && (
        <BeforeAfterComparison
          conceptId={session.conceptId}
          before={explainAttempt}
          after={latestRevise}
          revisionCount={reviseAttempts.length}
        />
      )}

      {/* 3. First-pass or Transfer Summary Strip */}
      {(!explainAttempt || !latestRevise || transferAttempt) && (
        <section className="v36-summary-3grid" aria-label="세션 요약 지표">
          <div className="v36-stat-card">
            <small>최초 설명 결과</small>
            <strong>
              {growth.hasUngradedOnly || selfCheckMode
                ? selfCheckMode
                  ? "자기점검"
                  : "미평가"
                : growth.firstScore !== null
                  ? `${growth.firstScore}/${growth.maxScore}`
                  : "보류"}
            </strong>
            <span>
              {growth.verifiedItems.length > 0
                ? `이해 확인 ${growth.verifiedItems.length}항목`
                : "기록 보관 완료"}
            </span>
          </div>

          <div className="v36-stat-card">
            <small>교정 확인</small>
            <strong>
              {selfCheckMode || growth.hasUngradedOnly
                ? "직접 확인"
                : growth.correctedMisconceptions > 0
                  ? `${growth.correctedMisconceptions}건 교정`
                  : "오개념 없음"}
            </strong>
            <span>
              {growth.remainingMisconceptions > 0
                ? `추가 확인 필요 ${growth.remainingMisconceptions}건`
                : growth.revisedWithHint
                  ? "힌트를 참고해 보완했어요"
                  : "스스로 정리했어요"}
            </span>
          </div>

          <div className="v36-stat-card">
            <small>새 상황 응용 확인</small>
            <strong>
              {growth.isQuickCheck
                ? "빠른 확인"
                : growth.liveTransferPassed
                  ? "응용 통과"
                  : growth.demoTransferPassed
                    ? "체험 완료"
                    : transferAttempt
                      ? "기록 완료"
                      : "미진행"}
            </strong>
            <span>
              {growth.isLiveEvaluated
                ? "실제 AI 기준 확인"
                : selfCheckMode
                  ? "자기점검 기준"
                  : "체험 모드 기준"}
            </span>
          </div>
        </section>
      )}

      {/* 4. Expandable Full Step-by-Step Evidence Details */}
      <section className="v36-card" aria-label="단계별 상세 기록">
        <div className="v36-card-head" style={{ marginBottom: "14px" }}>
          <div>
            <span className="eyebrow">상세 기록</span>
            <h3>단계별 답변 및 근거 다시 보기</h3>
          </div>
          <Badge tone="slate">{session.attempts.length}개 단계</Badge>
        </div>

        <div className="completed-attempts" style={{ marginTop: 0 }}>
          {session.attempts.map((a, index) => {
            const ev = getEffectiveEvaluation(a);
            const ungraded = isUngradedAttempt(a);
            const isSelf = isSelfCheckAttempt(a);
            return (
              <details key={a.id}>
                <summary>
                  {index + 1}. {phaseName[a.phase]} ·{" "}
                  {isSelf
                    ? "자기점검"
                    : ungraded
                      ? "미평가"
                      : !ev || ev.total === null
                        ? "판정 보류"
                        : `${ev.total}/${ev.maxScore ?? 10}`}
                </summary>
                <div style={{ marginTop: "12px" }}>
                  {isSelf ? (
                    <SelfCheckPanel
                      session={session}
                      attempt={a}
                      workspace={workspace}
                      onSaveSelfCheck={(items, note) =>
                        onSaveSelfCheck(a.id, items, note)
                      }
                    />
                  ) : (
                    <EvaluationView
                      conceptId={session.conceptId}
                      attempt={a}
                      before={explainAttempt}
                      revisionCount={reviseAttempts.length}
                      hideBeforeAfter
                    />
                  )}
                </div>
              </details>
            );
          })}
        </div>
      </section>
    </div>
  );
}
