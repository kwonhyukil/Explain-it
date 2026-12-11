import type { SessionGrowthSummary } from "../../features/achievements";
import {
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
  onOpenHistory: () => void;
  onOpenLearn: () => void;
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
    session.attempts.some((attempt) => attempt.provider === "gemini") &&
    import.meta.env.VITE_LEGACY_OLLAMA !== "true"
  ) {
    const current = latestRevise ?? explainAttempt;
    const currentEvaluation = current && getEffectiveEvaluation(current);
    const weaknesses = currentEvaluation?.judgments.filter(
      ({ verdict }) => verdict === "MISSING" || verdict === "MISCONCEPTION",
    ) ?? [];
    const stages = [
      ["BEFORE", "첫 설명", explainAttempt],
      ["AFTER", "재설명", latestRevise],
      ["TRANSFER", "새 상황 응용", transferAttempt],
    ] as const;
    return (
      <div className="v42-result v36-page-stack">
        <section className="v36-result-hero v41-compact-hero" aria-label="학습 결과 요약">
          <Badge tone="slate">{sessionSourceSummaryLabel(sourceSummary)}</Badge>
          <h1>학습 결과: {concept.title}</h1>
          <p>{outcomeHeadline}</p>
          <p>{growth.sameRubricCompared
            ? "첫 설명과 재설명은 같은 기준으로 확인했어요. 응용은 별도 기준으로 평가했어요."
            : "확인된 결과만 보여드려요. 다른 기준이나 평가 출처의 결과는 직접 비교하지 않아요."}</p>
        </section>
        <div className="v42-stage-grid">
          {stages.map(([stage, label, attempt]) => {
            const evaluation = attempt && getEffectiveEvaluation(attempt);
            const valid = evaluation && evaluation.passed !== null && evaluation.decision !== "HOLD";
            const matches = evaluation?.judgments.filter(({ verdict }) => verdict === "MATCH").length ?? 0;
            return (
              <section className="surface v42-stage" key={stage} aria-label={label}>
                <span className="eyebrow">{stage}</span>
                <h2>{label}</h2>
                {valid && evaluation.judgments.length > 0 ? (
                  <p>충족 기준 {matches}/{evaluation.judgments.length}</p>
                ) : <p>{attempt ? "판정 보류 또는 미평가" : "아직 작성하지 않았어요."}</p>}
                {attempt && <blockquote>{attempt.answer}</blockquote>}
                {evaluation && <p>{evaluation.holdReason ?? evaluation.summary}</p>}
                {valid && evaluation.judgments.filter(({ verdict }) =>
                  verdict === "MISCONCEPTION" || verdict === "MISSING",
                ).map((item) => <p key={item.criterionId}>{item.verdict === "MISCONCEPTION" ? "오개념" : "빠진 개념"}: {item.title}</p>)}
              </section>
            );
          })}
        </div>
        <section className="surface v42-stage" aria-label="복습할 부분">
          <h2>다음에 복습할 부분</h2>
          {growth.resolvedMisconceptionItems.length > 0 && (
            <p>바로잡은 오개념 · {growth.resolvedMisconceptionItems.join(", ")}</p>
          )}
          {weaknesses.length ? <ul>{weaknesses.map((item) => (
            <li key={item.criterionId}><strong>{item.title}</strong>: {item.reason}</li>
          ))}</ul> : <p>{currentEvaluation && currentEvaluation.passed !== null
            ? "마지막 설명에서 빠진 핵심 기준은 없어요. 응용에서 막힌 부분은 응용 카드에서 확인하세요."
            : "다시 확인할 부분은 평가가 끝난 뒤 표시돼요."}</p>}
          {nextReview && <p>{nextReview.reasonText}</p>}
          <div className="v36-inline-actions">
            {nextReview && onStartNextReview && <Button onClick={onStartNextReview}>복습하기</Button>}
            {nextConcept && nextConcept.id !== session.conceptId && onStartNextConcept && (
              <Button kind="secondary" onClick={onStartNextConcept}>다음 개념: {nextConcept.title}</Button>
            )}
            <Button kind="secondary" onClick={onOpenHistory}>학습 기록 보기</Button>
            <Button kind="ghost" onClick={onOpenLearn}>다른 개념 학습하기</Button>
          </div>
        </section>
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
