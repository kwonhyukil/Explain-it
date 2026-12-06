import { lazy, Suspense, useState } from "react";
import { useAppContext } from "../appContext";
import { Icon } from "../components/Icon";
import { Badge, Button, Heading } from "../components/UiPrimitives";
import { rubrics } from "../data/rubrics";
import { masterySummary } from "../features/achievements";
import {
  collectScopedAttempts,
  filterSessionsBySource,
  gapData,
  progressFor,
  recurringWeaknesses,
  summaryMetrics,
} from "../features/analytics";
import {
  canUseForLiveAnalytics,
  getEffectiveEvaluation,
} from "../features/evaluationSource";
import {
  buildReviewRecommendations,
  computeConceptCriterionStates,
} from "../features/review";
import { buildTodayStudyRecommendations } from "../features/studyPlan";
import { useAppNavigate } from "../navigation";
import {
  getAllConcepts,
  getAllSubjects,
  isDbDemoConcept,
  resolveConcept,
} from "../services/workspaceService";
import type { Attempt, DataFilter, Phase, ScenarioId } from "../types";

const Charts = lazy(() => import("../components/Charts"));

const FILTER_TABS: { id: DataFilter; label: string }[] = [
  { id: "all", label: "전체" },
  { id: "local_ai", label: "로컬 AI" },
  { id: "live", label: "실제 AI" },
  { id: "mock", label: "체험 기록" },
  { id: "sample", label: "샘플 이력" },
];

const SCENARIO_BY_CONCEPT: Record<string, ScenarioId> = {
  acid: "misconception",
  isolation: "hold",
  rollback: "missing",
  index: "weak_concept",
};

export default function AnalyticsPage() {
  const { state, workspace, chooseConcept, start } = useAppContext();
  const navigate = useAppNavigate();
  const [filter, setFilter] = useState<DataFilter>("all");
  const [subjectFilter, setSubjectFilter] = useState<string>("db");

  const subjects = getAllSubjects(workspace);
  const allConcepts = getAllConcepts(workspace);
  const filteredSessions = filterSessionsBySource(state.sessions, filter);
  const progress = progressFor(state.sessions, filter, allConcepts);
  const mastery = masterySummary(state.sessions, allConcepts);
  const metrics = summaryMetrics(state.sessions, filter);
  const reviews = buildReviewRecommendations(state.sessions, new Date(), filter);
  const todayRecs = buildTodayStudyRecommendations(
    state.sessions,
    workspace,
    new Date(),
    filter,
  );
  const selfCheckReviewCount = todayRecs.filter(
    (r) => r.kind === "self_check_review",
  ).length;
  const weaknesses = recurringWeaknesses(state.sessions, filter);

  const liveEvaluatedConceptCount = new Set(
    state.sessions
      .filter((s) => s.origin !== "sample")
      .filter((s) => s.attempts.some((a) => canUseForLiveAnalytics(a)))
      .map((s) => s.conceptId),
  ).size;

  const visibleProgress =
    subjectFilter === "all_studied"
      ? progress.filter((p) => p.attempts > 0)
      : progress.filter((p) => {
          const c = resolveConcept(p.conceptId, workspace);
          return (c.subjectId ?? "db") === subjectFilter;
        });
  const chartProgress =
    visibleProgress.length > 0 ? visibleProgress.slice(0, 8) : progress.slice(0, 4);

  const hasAnyRecord = progress.some((p) => p.attempts > 0);
  const priority = (p: (typeof progress)[number]) =>
    p.status === "판정 보류"
      ? -1
      : p.misconceptionCount * 10 +
        p.missingCoreCount * 3 +
        (p.transferScore !== null && p.transferScore < 8 ? 4 : 0) +
        (p.revisionScore !== null &&
        p.explanationScore !== null &&
        p.explanationScore < 8
          ? 2
          : 0) +
        (p.status === "교정 필요" ? 5 : 0) +
        (p.status === "미시작" ? 1 : 0);
  const weak = [...progress].sort((a, b) => priority(b) - priority(a))[0];

  const gaps = gapData(state.sessions, filter)
    .filter((v) => v.evaluated !== null && v.self !== null)
    .slice(-6)
    .map((v, i) => ({
      name: `답변 ${i + 1}`,
      self: v.self,
      evaluated: v.evaluated,
    }));

  const acidAttempts = collectScopedAttempts(state.sessions, filter)
    .filter(({ session }) => session.conceptId === "acid")
    .map(({ attempt }) => attempt)
    .filter((attempt) => getEffectiveEvaluation(attempt) !== null);
  const lastAcid = (phase: Phase) =>
    [...acidAttempts].reverse().find((a) => a.phase === phase);
  const matrixStatus = (attempt: Attempt | undefined, code: string) => {
    if (!attempt) return "미검증";
    const ev = getEffectiveEvaluation(attempt);
    if (!ev) return "미검증";
    const verdict = ev.judgments.find((j) => j.code === code)?.verdict;
    return verdict === "MATCH"
      ? "검증 성공"
      : verdict === "HOLD"
        ? "판정 보류"
        : verdict
          ? "교정 필요"
          : "해당 없음";
  };

  const acidCriterionStates =
    filter === "sample"
      ? new Map()
      : computeConceptCriterionStates(
          state.sessions,
          "acid",
          filter === "live"
            ? "live"
            : filter === "local_ai"
              ? "local_ai"
              : filter === "mock"
                ? "mock_experience"
                : state.sessions.some(
                      (s) =>
                        s.origin !== "sample" &&
                        s.conceptId === "acid" &&
                        s.attempts.some(
                          (a) =>
                            a.evaluationSource === "live_user" &&
                            getEffectiveEvaluation(a) !== null,
                        ),
                    )
                  ? "live"
                  : state.sessions.some(
                        (s) =>
                          s.origin !== "sample" &&
                          s.conceptId === "acid" &&
                          s.attempts.some(
                            (a) =>
                              a.evaluationSource === "local_ai_user" &&
                              getEffectiveEvaluation(a) !== null,
                          ),
                      )
                    ? "local_ai"
                    : "mock_experience",
        );
  const reviewCellStatus = (criterionId: string) => {
    const rec = acidCriterionStates.get(criterionId);
    if (!rec) return "미검증";
    if (rec.scope === "targeted_review" && rec.verdict === "MATCH") {
      return "복습 통과";
    }
    if (rec.verdict === "MISCONCEPTION" || rec.verdict === "MISSING") {
      return "교정 필요";
    }
    if (rec.verdict === "HOLD") return "판정 보류";
    return "미검증";
  };

  const countBy = (f: DataFilter) =>
    filterSessionsBySource(state.sessions, f).length;

  const intervalLabel = (days: number | null) =>
    days === null
      ? "보류 · 재평가 필요"
      : days === 0
        ? "당일 재학습 권장"
        : `${days}일 뒤 복습 권장`;

  return (
    <>
      <Heading
        eyebrow="학습 분석"
        title="나의 학습 분석"
        detail="실제 AI 평가와 체험·샘플 기록을 구분해 살펴보고, 다음에 복습할 개념을 바로 시작할 수 있어요."
      />

      <div
        className="filter-pills"
        role="tablist"
        aria-label="분석 데이터 출처 필터"
      >
        {FILTER_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={filter === tab.id}
            className={filter === tab.id ? "active" : ""}
            onClick={() => setFilter(tab.id)}
          >
            {tab.label} <b>{countBy(tab.id)}</b>
          </button>
        ))}
      </div>

      <div className="caution">
        <Icon name="info" size={18} /> 실제 AI (Gemini:{" "}
        {metrics.liveAvg === null ? "기록 없음" : `평균 ${metrics.liveAvg}%`}),
        로컬 AI (Ollama:{" "}
        {metrics.localAiAvg === null
          ? "기록 없음"
          : `평균 ${metrics.localAiAvg}%`}
        ), 체험 시연 점수·자기점검·빠른 확인 점수는 다른 모델·출처끼리 합산하지
        않고 분리해 표시합니다.
        {metrics.ungradedFreeCount > 0 &&
          ` 미평가 자유 입력 ${metrics.ungradedFreeCount}건은 이해도 통계에서 제외됩니다.`}
      </div>

      <section
        className="analytics-kpi-strip"
        aria-label="분리된 학습 지표 6종"
      >
        <div className="surface analytics-kpi">
          <small>등록된 학습 콘텐츠</small>
          <strong>{allConcepts.length}개</strong>
          <span>
            {subjects.length}과목 · 실제 AI {mastery.liveSupportedCount}개 지원
          </span>
        </div>
        <div className="surface analytics-kpi">
          <small>실제 학습한 개념</small>
          <strong>{mastery.experiencedCount}개</strong>
          <span>전체 {allConcepts.length}개 중 기록 보유</span>
        </div>
        <div className="surface analytics-kpi">
          <small>자기점검 완료</small>
          <strong>{mastery.selfCheckedCount}개</strong>
          <span>AI 채점 미실행 · 원문 보존</span>
        </div>
        <div className="surface analytics-kpi">
          <small>실제 AI 평가 완료</small>
          <strong>{liveEvaluatedConceptCount}개</strong>
          <span>
            전체 설명 평균{" "}
            {metrics.liveAvg === null ? "—" : `${metrics.liveAvg}%`}
          </span>
        </div>
        <div className="surface analytics-kpi">
          <small>실제 AI 응용 검증</small>
          <strong>
            {mastery.liveMasteredCount}/{mastery.liveSupportedCount}
          </strong>
          <span>실제 AI 지원 범위 기준</span>
        </div>
        <div className="surface analytics-kpi">
          <small>복습 필요 항목</small>
          <strong>{reviews.filter((r) => r.isDue).length}건</strong>
          <span>
            평가 기준 {reviews.filter((r) => r.isDue).length} · 자기점검{" "}
            {selfCheckReviewCount}
          </span>
        </div>
      </section>

      <div className="analytics-feature-grid">
        <div className="surface analytics-feature">
          <span className="eyebrow">집중 추천</span>
          <span className="feature-icon">
            <Icon name="target" size={25} />
          </span>
          <h2>지금 집중할 개념</h2>
          <strong>
            {hasAnyRecord
              ? resolveConcept(weak.conceptId, workspace).title
              : "아직 학습 기록이 없어요"}
          </strong>
          <p>
            {!hasAnyRecord
              ? "첫 설명을 진행하면 실제 오개념과 누락 항목을 분석해 취약 개념을 추천해 드립니다."
              : weak.status === "판정 보류"
                ? "근거 검토가 필요합니다."
                : `오개념 ${weak.misconceptionCount}건 · 핵심 누락 ${weak.missingCoreCount}건을 기준으로 추천합니다.`}
          </p>
          <Button
            onClick={() => {
              if (!hasAnyRecord) {
                navigate("/learn");
                return;
              }
              void chooseConcept(weak.conceptId).then(() => navigate("/learn"));
            }}
          >
            {hasAnyRecord ? "이 개념 학습하기" : "학습 시작하기"}{" "}
            <Icon name="arrow" size={16} />
          </Button>
        </div>
        <div className="surface analytics-feature">
          <span className="eyebrow">학습 활동</span>
          <span className="feature-icon teal">
            <Icon name="chart" size={25} />
          </span>
          <h2>나의 학습 활동</h2>
          <strong>{metrics.totalAttempts}개 답변 기록</strong>
          <p>
            {metrics.completed}개 여정 완료 · {metrics.active}개 진행 중 · 로컬
            AI {metrics.localAiAttemptCount}건 · 실제 AI {metrics.liveAttemptCount}건
          </p>
          <Button kind="secondary" onClick={() => navigate("/history")}>
            기록 살펴보기 <Icon name="arrow" size={16} />
          </Button>
        </div>
      </div>

      <section className="surface review-schedule-card" aria-label="복습 권장 일정">
        <div className="surface-head">
          <div>
            <span className="eyebrow">규칙 기반 복습 추천 · MVP</span>
            <h2>다음 복습 권장 개념</h2>
          </div>
          <Badge tone="slate">당일 · 1일 · 3일 · 7일 규칙</Badge>
        </div>
        {reviews.length > 0 ? (
          <div className="review-rec-list">
            {reviews.map((rec) => (
              <div
                className="review-rec-row"
                key={`${rec.conceptId}-${rec.source}`}
              >
                <div>
                  <div className="review-rec-head">
                    <strong>
                      {resolveConcept(rec.conceptId, workspace).title}
                    </strong>
                    <Badge
                      tone={
                        rec.source === "live"
                          ? "green"
                          : rec.source === "local_ai"
                            ? "teal"
                            : "amber"
                      }
                    >
                      {rec.source === "live"
                        ? "실제 AI 기준"
                        : rec.source === "local_ai"
                          ? "로컬 AI 기준"
                          : "체험용 복습"}
                    </Badge>
                    <Badge tone={rec.isDue ? "violet" : "slate"}>
                      {intervalLabel(rec.intervalDays)}
                    </Badge>
                  </div>
                  <p>{rec.reasonText}</p>
                </div>
                <Button
                  kind="secondary"
                  onClick={() =>
                    void start(
                      rec.scenarioId,
                      rec.conceptId,
                      "guided",
                      "review",
                      rec.parentSessionId,
                      {
                        targetCriterionIds: rec.targetCriterionIds,
                        reviewQuestionId: rec.reviewQuestionId,
                        basisSource: rec.source,
                        reasonText: rec.reasonText,
                      },
                    )
                  }
                >
                  복습하기 <Icon name="arrow" size={14} />
                </Button>
              </div>
            ))}
          </div>
        ) : (
          <p className="review-empty-inline">
            {filter === "live"
              ? "실제 AI 평가 기록이 아직 없어 실제 AI 기준 복습 추천이 없습니다."
              : filter === "local_ai"
                ? "로컬 AI 평가 기록이 아직 없어 로컬 AI 기준 복습 추천이 없습니다."
                : filter === "sample"
                  ? "샘플 학습 이력은 실제 취약 개념이나 복습 추천을 생성하지 않습니다."
                  : "평가된 학습 기록이 쌓이면 미해결 오개념·핵심 누락·권장 복습일 순으로 복습 일정을 안내해 드립니다. (샘플 이력·미평가 자유 입력 자동 제외)"}
          </p>
        )}
      </section>

      {weaknesses.length > 0 && (
        <section className="surface weakness-section" aria-label="반복 오개념과 누락 항목">
          <div className="surface-head">
            <div>
              <span className="eyebrow">보완 포인트</span>
              <h2>반복 발생한 오개념 · 누락 개념</h2>
            </div>
            <Badge tone="amber">{weaknesses.length}개 항목</Badge>
          </div>
          <div className="weakness-list">
            {weaknesses.slice(0, 5).map((item) => (
              <div
                className="weakness-row"
                key={`${item.conceptId}-${item.basis}-${item.code}-${item.verdict}`}
              >
                <div>
                  <div className="review-rec-head">
                    <Badge
                      tone={
                        item.basis === "live"
                          ? "green"
                          : item.basis === "local_ai"
                            ? "teal"
                            : item.basis === "sample"
                              ? "slate"
                              : "amber"
                      }
                    >
                      {item.basis === "live"
                        ? "실제 AI"
                        : item.basis === "local_ai"
                          ? "로컬 AI"
                          : item.basis === "sample"
                            ? "샘플"
                            : "체험 예시"}
                    </Badge>
                    <Badge
                      tone={item.verdict === "MISCONCEPTION" ? "amber" : "slate"}
                    >
                      {item.verdict === "MISCONCEPTION" ? "오개념" : "누락"} ·{" "}
                      {item.count}회
                    </Badge>
                    <strong>
                      {resolveConcept(item.conceptId, workspace).title} —{" "}
                      {item.title}
                    </strong>
                  </div>
                </div>
                <button
                  type="button"
                  className="text-link"
                  onClick={() =>
                    void start(
                      SCENARIO_BY_CONCEPT[item.conceptId] ?? "misconception",
                      item.conceptId,
                      "guided",
                      "review",
                      undefined,
                      {
                        targetCriterionIds: [item.code],
                        basisSource:
                          item.basis === "live"
                            ? "live"
                            : item.basis === "local_ai"
                              ? "local_ai"
                              : "mock_experience",
                        reasonText: `${item.title} (${item.verdict === "MISCONCEPTION" ? "오개념" : "누락"}) 맞춤형 복습`,
                      },
                    )
                  }
                >
                  해당 항목 복습하기 <Icon name="arrow" size={14} />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="analytics-charts">
        <section className="surface">
          <div className="surface-head">
            <div>
              <span className="eyebrow">개념별 이해도</span>
              <h2>최초 독립 설명 점수</h2>
            </div>
            <Badge tone="slate">
              {filter === "live"
                ? "실제 AI 기준 · 미학습 제외"
                : filter === "local_ai"
                  ? "로컬 AI 기준 · 미학습 제외"
                  : "미학습 · 보류 제외"}
            </Badge>
          </div>
          <div className="chart bar">
            <Suspense fallback={<div className="chart-empty">차트 준비 중</div>}>
              <Charts
                kind="concept"
                valueLabel={
                  filter === "live"
                    ? "최초 독립 설명 (실제 AI)"
                    : filter === "local_ai"
                      ? "최초 독립 설명 (로컬 AI)"
                      : filter === "mock"
                        ? "최초 설명 (체험 예시)"
                        : filter === "sample"
                          ? "최초 설명 (샘플 이력)"
                          : "최초 독립 설명"
                }
                data={chartProgress.map((p) => ({
                  name: resolveConcept(p.conceptId, workspace).title,
                  value: filter === "live" ? p.liveMastery : p.mastery,
                }))}
              />
            </Suspense>
          </div>
        </section>
        <section className="surface">
          <div className="surface-head">
            <div>
              <span className="eyebrow">예상과 실제 비교</span>
              <h2>자기평가 격차</h2>
            </div>
          </div>
          {gaps.length ? (
            <div className="chart bar">
              <Suspense fallback={<div className="chart-empty">차트 준비 중</div>}>
                <Charts
                  kind="gap"
                  selfLabel="자기평가"
                  evaluatedLabel={
                    filter === "live"
                      ? "실제 AI 진단"
                      : filter === "local_ai"
                        ? "로컬 AI 진단"
                        : filter === "mock"
                          ? "체험 예시 진단"
                          : filter === "sample"
                            ? "샘플 진단"
                            : "진단 점수"
                  }
                  data={gaps}
                />
              </Suspense>
            </div>
          ) : (
            <div className="chart-empty">
              <Icon name="chart" size={28} />
              <strong>답변을 작성하면 비교가 시작됩니다</strong>
              <p>예상한 이해도와 진단 점수를 나란히 볼 수 있어요.</p>
            </div>
          )}
          <p className="legend">
            <span>
              <i />
              자기평가
            </span>
            <span>
              <i />
              진단 점수
            </span>
          </p>
        </section>
      </div>
      <div className="section-heading">
        <div>
          <span className="eyebrow">개념별 진행 상태</span>
          <h2>개념별 상태</h2>
        </div>
      </div>
      <div
        className="filter-pills subject-filter-pills"
        role="tablist"
        aria-label="개념별 상태 과목 필터"
      >
        {subjects.map((subj) => (
          <button
            key={subj.id}
            type="button"
            role="tab"
            aria-selected={subjectFilter === subj.id}
            className={subjectFilter === subj.id ? "active" : ""}
            onClick={() => setSubjectFilter(subj.id)}
          >
            {subj.name}
          </button>
        ))}
        <button
          type="button"
          role="tab"
          aria-selected={subjectFilter === "all_studied"}
          className={subjectFilter === "all_studied" ? "active" : ""}
          onClick={() => setSubjectFilter("all_studied")}
        >
          학습 기록만
        </button>
      </div>
      <div className="progress-grid">
        {visibleProgress.map((p) => {
          const conceptObj = resolveConcept(p.conceptId, workspace);
          const isDb = isDbDemoConcept(p.conceptId);
          const scoreShown = filter === "live" ? p.liveMastery : p.mastery;
          const matchingRec = reviews.find((r) => r.conceptId === p.conceptId);
          return (
            <div className="progress-card" key={p.conceptId}>
              <span className={`concept-icon ${conceptObj.accent}`}>
                {conceptObj.code}
              </span>
              <Badge
                tone={
                  p.status === "응용 통과"
                    ? "green"
                    : p.status === "판정 보류"
                      ? "slate"
                      : p.status === "교정 필요"
                        ? "amber"
                        : "violet"
                }
              >
                {p.status}
              </Badge>
              <strong>{conceptObj.title}</strong>
              <small>
                {p.source === "live"
                  ? "실제 AI 평가"
                  : p.source === "local_ai"
                    ? "로컬 AI 평가 (Ollama)"
                    : p.source === "mixed"
                      ? "혼합 평가 (출처 분리)"
                      : p.source === "self_check"
                        ? "자기점검 (AI 미채점)"
                        : p.source === "sample"
                          ? "샘플 이력"
                          : p.source === "unverified"
                            ? "미평가 자유 입력"
                            : p.source === "experience"
                              ? "체험 기록"
                              : "미학습"}
              </small>
              <div className="progress-track">
                <i style={{ width: `${scoreShown ?? 0}%` }} />
              </div>
              <small>
                {scoreShown === null
                  ? p.quickCheckPercent !== null
                    ? `빠른 확인 ${p.quickCheckPercent}% · 전체 설명 미검증`
                    : p.targetedReviewPercent !== null
                      ? `항목 복습 ${p.targetedReviewPercent}% · 전체 설명 미검증`
                      : p.selfCheckAttempts
                        ? `자기점검 ${p.selfCheckAttempts}회`
                        : "전체 설명 미검증"
                  : `전체 설명 ${scoreShown}%`}
                {p.transferPercent !== null ? ` · 응용 ${p.transferPercent}%` : ""}{" "}
                · 답변 {p.attempts}회
              </small>
              <button
                type="button"
                className="progress-card-cta"
                onClick={() =>
                  void start(
                    isDb
                      ? (SCENARIO_BY_CONCEPT[p.conceptId] ?? "misconception")
                      : "misconception",
                    p.conceptId,
                    isDb ? "guided" : "free",
                    p.attempts > 0 ? "review" : "deep",
                    matchingRec?.parentSessionId,
                    undefined,
                    isDb
                      ? undefined
                      : {
                          subjectId: conceptObj.subjectId,
                          subjectTitleSnapshot: conceptObj.course,
                          conceptTitleSnapshot: conceptObj.title,
                          customQuestionText: conceptObj.explainQuestion,
                          customTransferQuestionText:
                            conceptObj.transferQuestion,
                          sessionEvaluationMode: "self_check",
                        },
                  )
                }
              >
                {p.attempts > 0 ? "이 개념 복습하기" : "학습 시작하기"}{" "}
                <Icon name="arrow" size={14} />
              </button>
            </div>
          );
        })}
      </div>
      <section className="surface matrix-section">
        <div className="surface-head">
          <div>
            <span className="eyebrow">ACID 단계별 확인표</span>
            <h2>개념별 검증 상태</h2>
          </div>
        </div>
        <p>
          각 칸은 단계별 통과 결과입니다. 응용 채점 기준에 포함되지 않은 특성은
          해당 없음으로 표시합니다.
        </p>
        <small className="scroll-cue">
          표가 넓으면 좌우로 밀어 전체를 볼 수 있어요 ↔
        </small>
        <div className="matrix-scroll">
          <table>
            <thead>
              <tr>
                <th>개념</th>
                <th>독립 설명</th>
                <th>자기 교정</th>
                <th>응용 검증</th>
                <th>복습</th>
              </tr>
            </thead>
            <tbody>
              {rubrics.acid.criteria.map((criterion, index) => (
                <tr key={criterion.criterionId}>
                  <th>{index === 0 ? "Transaction" : criterion.title}</th>
                  <td>
                    {matrixStatus(lastAcid("EXPLAIN"), criterion.criterionId)}
                  </td>
                  <td>
                    {matrixStatus(lastAcid("REVISE"), criterion.criterionId)}
                  </td>
                  <td>
                    {index < 3
                      ? matrixStatus(lastAcid("TRANSFER"), `ACID-T${index + 1}`)
                      : "해당 없음"}
                  </td>
                  <td>{reviewCellStatus(criterion.criterionId)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
