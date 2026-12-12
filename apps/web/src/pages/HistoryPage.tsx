import { sessionGrowthSummary } from "../features/achievements";
import { transferLabels, transferStatus } from "../features/learningIntegrity";
import { lazy, Suspense, useMemo, useState } from "react";
import { useAppContext } from "../appContext";
import { LearningHistoryCard } from "../components/history/LearningHistoryCard";
import { ReviewRecommendationList } from "../components/history/ReviewRecommendationList";
import { Icon } from "../components/Icon";
import { Badge, Button, Empty, Heading } from "../components/UiPrimitives";
import { scenarios } from "../data/catalog";
import { filterSessionsBySource, progressFor } from "../features/analytics";
import {
  areAttemptsScoreComparable,
  attemptMatchesFilter,
  canUseForLearningMastery,
  getAttemptSource,
  getEffectiveEvaluation,
  getEvaluationScorePercent,
} from "../features/evaluationSource";
import {
  buildReviewRecommendations,
  type ReviewRecommendation,
} from "../features/review";
import {
  buildTodayStudyRecommendations,
  type TodayRecommendation,
} from "../features/studyPlan";
import { useAppNavigate } from "../navigation";
import {
  getAllConcepts,
  getAllSubjects,
  isDbDemoConcept,
  resolveConcept,
} from "../services/workspaceService";
import type { Attempt, DataFilter, ScenarioId } from "../types";

const Charts = lazy(() => import("../components/Charts"));

type HistoryTab = "all" | "review";

const PROVENANCE_FILTERS: { id: DataFilter; label: string }[] = [
  { id: "all", label: "전체" },
  { id: "local_ai", label: "로컬 AI" },
  { id: "live", label: "실제 AI" },
  { id: "mock", label: "체험 기록" },
  { id: "sample", label: "샘플 이력" },
];

const FLAGSHIP_SCENARIO: Record<string, ScenarioId> = {
  acid: "misconception",
  isolation: "hold",
  rollback: "missing",
  index: "weak_concept",
};

function defaultScenarioForConcept(conceptId: string): ScenarioId {
  return (
    FLAGSHIP_SCENARIO[conceptId] ??
    scenarios.find((s) => s.conceptId === conceptId)?.id ??
    "misconception"
  );
}

export default function HistoryPage() {
  const { state, workspace, aiMode, saveSelfCheck, start } = useAppContext();
  const navigate = useAppNavigate();

  const [activeTab, setActiveTab] = useState<HistoryTab>("all");
  const [sourceFilter, setSourceFilter] = useState<DataFilter>("all");
  const [selectedAttemptId, setSelectedAttemptId] = useState<string | null>(
    null,
  );
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>("all");

  const subjects = getAllSubjects(workspace);
  const allConcepts = getAllConcepts(workspace);
  const userSessions = state.sessions.filter((s) => s.origin !== "sample");
  const hasAnySession = state.sessions.length > 0;

  const filteredSessions = filterSessionsBySource(state.sessions, sourceFilter);
  const reviews = buildReviewRecommendations(state.sessions, new Date(), "all");
  const todayRecs = buildTodayStudyRecommendations(
    state.sessions,
    workspace,
    new Date(),
    "all",
  );
  const selfCheckAndPlanRecs = todayRecs.filter(
    (r) => r.kind === "self_check_review" || r.kind === "study_plan_goal",
  );

  // Core 3 honest metrics (never blending Mock / Self-Check / AI into a single score!)
  const studiedConceptCount = useMemo(
    () => new Set(userSessions.filter(s => s.attempts.length).map((s) => s.conceptId)).size,
    [userSessions],
  );

  const correctedOrPassedConcepts = useMemo(() => {
    const set = new Set<string>();
    for (const s of userSessions) {
      const hasAiPass = s.attempts.some(a => a.provider === "gemini"
        && (a.phase === "EXPLAIN" || a.phase === "REVISE") && canUseForLearningMastery(a));
      if (hasAiPass) set.add(s.conceptId);
    }
    return set;
  }, [userSessions]);

  const reviewItems = [...reviews, ...selfCheckAndPlanRecs];
  const reviewConceptCount = new Set(reviewItems.map(item => item.conceptId)).size;

  // Subject-filtered concept progress
  const progress = useMemo(
    () => progressFor(state.sessions, sourceFilter, allConcepts),
    [state.sessions, sourceFilter, allConcepts],
  );

  const subjectFilteredProgress = useMemo(() => {
    const studiedOnly = progress.filter((p) => p.attempts > 0);
    if (selectedSubjectId === "all") return studiedOnly;
    return studiedOnly.filter((p) => {
      const c = resolveConcept(p.conceptId, workspace);
      return (c.subjectId ?? "db") === selectedSubjectId;
    });
  }, [progress, selectedSubjectId, workspace]);

  // Comparable-only trend chart points (STRICT: all plotted attempts must be mutually comparable
  // under the same source, model, digest, contract, rubric scope, and policy — NEVER fabricate 0s!)
  const comparableTrend = useMemo(() => {
    const candidateAttempts: { attempt: Attempt; conceptId: string; label: string }[] = [];
    for (const s of [...userSessions].reverse()) {
      for (const a of s.attempts) {
        const src = getAttemptSource(a);
        if (
          src !== "local_ai_user" &&
          src !== "live_user" &&
          src !== "mock_sample"
        ) {
          continue;
        }
        const ev = getEffectiveEvaluation(a);
        if (!ev || ev.total === null) continue;
        const c = resolveConcept(s.conceptId, workspace, {
          title: s.conceptTitleSnapshot,
        });
        candidateAttempts.push({
          attempt: a,
          conceptId: s.conceptId,
          label: c.title,
        });
      }
    }

    if (candidateAttempts.length < 2) {
      return { points: [], basisLabel: "" };
    }

    // Anchor on the latest evaluated attempt's source/model/contract group so we only plot apples-to-apples points
    const anchor = candidateAttempts[candidateAttempts.length - 1];
    const comparableSeries = candidateAttempts.filter((item) =>
      areAttemptsScoreComparable(
        anchor.attempt,
        item.attempt,
        anchor.conceptId,
        item.conceptId,
      ),
    );

    if (comparableSeries.length < 2) {
      return { points: [], basisLabel: "" };
    }

    const src = getAttemptSource(anchor.attempt);
    const basisLabel =
      src === "local_ai_user"
        ? `동일 기준 · 로컬 AI (${anchor.attempt.modelName ?? "Ollama"}) · ${anchor.label}`
        : src === "live_user"
          ? `동일 기준 · 실제 AI · ${anchor.label}`
          : `동일 기준 · 체험 모드 · ${anchor.label}`;

    return {
      basisLabel,
      points: comparableSeries.slice(-6).map((item, idx) => {
        const ev = getEffectiveEvaluation(item.attempt)!;
        return {
          name: `${idx + 1}회차`,
          value: getEvaluationScorePercent(ev),
        };
      }),
    };
  }, [userSessions, workspace]);

  const countByFilter = (f: DataFilter) =>
    filterSessionsBySource(state.sessions, f).length;

  const launchReview = (rec: ReviewRecommendation) => {
    const targetConcept = resolveConcept(rec.conceptId, workspace);
    const isDb = isDbDemoConcept(targetConcept.id);
    void start(
      rec.scenarioId,
      rec.conceptId,
      isDb && aiMode === "mock" ? "guided" : "free",
      "review",
      rec.parentSessionId,
      {
        targetCriterionIds: rec.targetCriterionIds,
        reviewQuestionId: rec.reviewQuestionId,
        basisSource: rec.source,
        reasonText: rec.reasonText,
      },
      isDb
        ? undefined
        : {
            subjectId: targetConcept.subjectId,
            subjectTitleSnapshot: targetConcept.course,
            conceptTitleSnapshot: targetConcept.title,
            materialId: workspace.materials.find(
              (m) =>
                targetConcept.linkedMaterialIds?.includes(m.id) ||
                m.linkedConceptIds.includes(targetConcept.id),
            )?.id,
            materialTitleSnapshot: workspace.materials.find(
              (m) =>
                targetConcept.linkedMaterialIds?.includes(m.id) ||
                m.linkedConceptIds.includes(targetConcept.id),
            )?.title,
            customQuestionText: targetConcept.explainQuestion,
            customTransferQuestionText: targetConcept.transferQuestion,
            sessionEvaluationMode:
              aiMode !== "mock" ? "live_ai" : "self_check",
          },
    );
  };

  const launchTodayRec = (rec: TodayRecommendation) => {
    const targetConcept = resolveConcept(rec.conceptId, workspace);
    const isDb = isDbDemoConcept(targetConcept.id);
    const linkedMat = workspace.materials.find(
      (m) =>
        targetConcept.linkedMaterialIds?.includes(m.id) ||
        m.linkedConceptIds.includes(targetConcept.id),
    );
    void start(
      isDb ? defaultScenarioForConcept(targetConcept.id) : "misconception",
      targetConcept.id,
      isDb && aiMode === "mock" ? "guided" : "free",
      "deep",
      undefined,
      undefined,
      isDb
        ? undefined
        : {
            subjectId: targetConcept.subjectId,
            subjectTitleSnapshot: targetConcept.course,
            conceptTitleSnapshot: targetConcept.title,
            materialId: linkedMat?.id,
            materialTitleSnapshot: linkedMat?.title,
            customQuestionText: targetConcept.explainQuestion,
            customTransferQuestionText: targetConcept.transferQuestion,
            sessionEvaluationMode:
              aiMode !== "mock" ? "live_ai" : "self_check",
          },
    );
  };

  return (
    <div className="v36-page-stack studio-history">
      <Heading
        eyebrow="학습 기록"
        title="나의 학습 기록"
        detail="어떤 개념을 이해했고, 어떤 부분을 다시 확인해야 하는지 살펴보세요."
        action={hasAnySession &&
          <Button
            onClick={() =>
              navigate(workspace.materials.length > 0 ? "/materials" : "/learn")
            }
          >
            새 개념 학습하기 <Icon name="arrow" size={16} />
          </Button>
        }
      />

      {!hasAnySession ? (
        <Empty
          icon="history"
          title="아직 학습 기록이 없어요"
          detail="학습하기에서 강의자료를 등록하고 첫 번째 설명을 시작해 보세요. 설명한 내용과 교정 변화가 이곳에 차곡차곡 기록돼요."
          action={
            <Button
              onClick={() =>
                navigate(workspace.materials.length > 0 ? "/materials" : "/learn")
              }
            >
              강의자료로 학습 시작하기 <Icon name="arrow" size={16} />
            </Button>
          }
        />
      ) : (
        <>
          {/* 3 Honest Summary Metrics (shown ONLY when records exist) */}
          <section
            className="v36-summary-3grid"
            aria-label="나의 학습 기록 요약"
          >
            <div className="v36-stat-card">
              <small>학습한 개념 수</small>
              <strong>{studiedConceptCount}개</strong>
              <span>체험·자기점검 포함 · 샘플 이력 제외</span>
            </div>
            <div className="v36-stat-card">
              <small>설명 기준을 충족한 개념</small>
              <strong>{correctedOrPassedConcepts.size}개</strong>
              <span>Gemini 첫 설명·재설명 기준 · 체험 제외</span>
            </div>
            <div className="v36-stat-card">
              <small>복습할 개념</small>
              <strong>{reviewConceptCount}개</strong>
              <span>전체 추천 {reviewItems.length}건 · 같은 개념은 한 번만 집계</span>
            </div>
          </section>


          <div
            className="v36-tabs"
            role="tablist"
            aria-label="학습 기록 보기 전환"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "all"}
              className={`v36-tab ${activeTab === "all" ? "active" : ""}`}
              onClick={() => setActiveTab("all")}
            >
              <Icon name="history" size={15} /> 전체 학습{" "}
              <b>{state.sessions.length}</b>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "review"}
              className={`v36-tab ${activeTab === "review" ? "active" : ""}`}
              onClick={() => setActiveTab("review")}
            >
              <Icon name="refresh" size={15} /> 복습할 개념{" "}
              <b>{reviewConceptCount}</b>
            </button>
          </div>

          {/* Tab 1: All History */}
          {activeTab === "all" && (
            <section style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              <details className="studio-filter">
                <summary>평가 출처 · {PROVENANCE_FILTERS.find(f => f.id === sourceFilter)?.label}</summary>
              <div
                className="v36-mode-pills"
                role="tablist"
                aria-label="출처별 필터"
              >
                {PROVENANCE_FILTERS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    role="tab"
                    aria-selected={sourceFilter === f.id}
                    className={sourceFilter === f.id ? "active" : ""}
                    onClick={() => setSourceFilter(f.id)}
                  >
                    {f.label} ({countByFilter(f.id)})
                  </button>
                ))}
              </div>
              </details>

              {filteredSessions.length > 0 ? (
                <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                  {filteredSessions.map((s) => {
                    const scopedSession = sourceFilter === "all" ? s : {
                      ...s, attempts: s.attempts.filter(a => attemptMatchesFilter(s, a, sourceFilter)),
                    };
                    const growth = sessionGrowthSummary(scopedSession);
                    return (
                      <div className="history-entry44" key={s.id}>
                        <LearningHistoryCard
                          session={s}
                          workspace={workspace}
                          filter={sourceFilter}
                          selectedAttemptId={selectedAttemptId}
                          onSelectAttempt={setSelectedAttemptId}
                          onOpenSession={(id) => navigate(`/learn/session/${id}`)}
                          onSaveSelfCheck={saveSelfCheck}
                        />
                        {!!scopedSession.attempts.length && <div className="history-change44">
                          {growth.sameRubricCompared && growth.finalScore !== null && growth.firstScore !== null &&
                            <span><strong>교정한 항목</strong> {growth.correctedItems.join(" · ") || "없음"}</span>}
                          <span><strong>새 상황 적용</strong> {transferLabels[transferStatus(scopedSession)]}</span>
                        </div>}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <Empty
                  icon="history"
                  title="선택한 출처의 기록이 아직 없어요"
                  detail="전체 탭을 선택하거나 새로운 학습을 진행해 보세요."
                  action={
                    <Button
                      kind="secondary"
                      onClick={() => setSourceFilter("all")}
                    >
                      전체 기록 보기
                    </Button>
                  }
                />
              )}
            </section>
          )}

          {/* Tab 2: Review Recommendations */}
          {activeTab === "review" && (
            <section aria-label="복습할 개념 목록">
              <ReviewRecommendationList
                reviews={reviews}
                selfCheckAndPlanRecs={selfCheckAndPlanRecs}
                workspace={workspace}
                onStartReview={launchReview}
                onStartTodayRec={launchTodayRec}
                onOpenLearn={() => navigate("/learn")}
              />
            </section>
          )}

          {activeTab === "all" && (
            <details className="subjects44">
              <summary>과목별 학습과 점수 변화 보기</summary>
            <section
              style={{ display: "flex", flexDirection: "column", gap: "20px" }}
              aria-label="과목별 학습 현황"
            >
              <div
                className="v36-mode-pills"
                role="tablist"
                aria-label="과목 필터"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedSubjectId === "all"}
                  className={selectedSubjectId === "all" ? "active" : ""}
                  onClick={() => setSelectedSubjectId("all")}
                >
                  전체 과목
                </button>
                {subjects.map((subj) => (
                  <button
                    key={subj.id}
                    type="button"
                    role="tab"
                    aria-selected={selectedSubjectId === subj.id}
                    className={selectedSubjectId === subj.id ? "active" : ""}
                    onClick={() => setSelectedSubjectId(subj.id)}
                  >
                    {subj.name}
                  </button>
                ))}
              </div>

              {subjectFilteredProgress.length > 0 ? (
                <div className="v36-concept-grid">
                  {subjectFilteredProgress.map((p) => {
                    const concept = resolveConcept(p.conceptId, workspace);
                    return (
                      <article className="v36-concept-card" key={p.conceptId}>
                        <div className="v36-concept-card-top">
                          <Badge tone="slate">{concept.course}</Badge>
                          <Badge
                            tone={
                              p.status === "응용 통과" ||
                              p.status === "설명 통과" ||
                              p.status === "재설명 통과" ||
                              p.status === "체험 완료"
                                ? "green"
                                : p.status === "교정 필요"
                                  ? "amber"
                                  : "slate"
                            }
                          >
                            {p.status}
                          </Badge>
                        </div>
                        <h3>{concept.title}</h3>
                        <p>
                          {p.liveMastery !== null
                            ? `AI 진단 기준: ${p.liveMastery}%`
                            : p.mastery !== null
                              ? `체험 기준: ${p.mastery}%`
                              : (p.selfCheckAttempts ?? 0) > 0
                                ? `자기점검 ${p.selfCheckAttempts}회 기록`
                                : `시도 ${p.attempts}회`}
                        </p>
                        <div className="v36-concept-card-foot">
                          <small>
                            오개념 {p.misconceptionCount} · 누락{" "}
                            {p.missingCoreCount}
                          </small>
                          <Button
                            kind="secondary"
                            onClick={() => navigate("/learn")}
                          >
                            다시 학습
                          </Button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <Empty
                  icon="layers"
                  title="이 과목의 학습 기록이 아직 없어요"
                  detail="학습하기에서 개념을 선택해 첫 설명을 남겨 보세요."
                  action={
                    <Button onClick={() => navigate("/learn")}>
                      학습하러 가기
                    </Button>
                  }
                />
              )}

              {/* Comparable-only Trend Chart (NEVER blends incompatible sources/models/contracts) */}
              {comparableTrend.points.length >= 2 && (
                <section className="v36-card" aria-label="동일 기준 이해도 변화 추이">
                  <div className="v36-card-head">
                    <div>
                      <span className="eyebrow">동일 기준 변화 추이</span>
                      <h3>같은 평가 기준에서의 이해도 변화</h3>
                      <p className="v36-subcopy">{comparableTrend.basisLabel}</p>
                    </div>
                  </div>
                  <div style={{ width: "100%", height: "220px" }}>
                    <Suspense
                      fallback={
                        <p className="v36-subcopy">차트를 불러오고 있어요...</p>
                      }
                    >
                      <Charts
                        kind="overview"
                        data={comparableTrend.points}
                        valueLabel="동일 기준 점수"
                      />
                    </Suspense>
                  </div>
                </section>
              )}

              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <Button kind="ghost" onClick={() => navigate("/analytics")}>
                  세부 분석 보기 <Icon name="arrow" size={14} />
                </Button>
              </div>
            </section>
            </details>
          )}
        </>
      )}
    </div>
  );
}
