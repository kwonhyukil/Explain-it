import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { useAppContext } from "../appContext";
import { Icon } from "../components/Icon";
import { Badge, Button, Empty, Heading } from "../components/UiPrimitives";
import { scenarios } from "../data/catalog";
import { masterySummary } from "../features/achievements";
import { progressFor } from "../features/analytics";
import { DocumentStart } from "../features/documents/DocumentStart";
import { buildReviewRecommendations } from "../features/review";
import { useAppNavigate } from "../navigation";
import {
  getAllConcepts,
  getAllSubjects,
  isDbDemoConcept,
  resolveConcept,
} from "../services/workspaceService";
import type { Concept, LearningMode, ScenarioId } from "../types";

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

const MODE_OPTIONS: { id: LearningMode; label: string }[] = [
  { id: "deep", label: "집중 학습" },
  { id: "quick_check", label: "빠른 확인" },
  { id: "review", label: "취약 개념 복습" },
];

export default function LearnPage() {
  const { state, workspace, aiMode, chooseConcept, start } = useAppContext();
  const navigate = useAppNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialModeParam = searchParams.get("mode");
  const initialMode: LearningMode =
    initialModeParam === "quick_check" || initialModeParam === "review"
      ? initialModeParam
      : "deep";

  const subjects = getAllSubjects(workspace);
  const allConcepts = getAllConcepts(workspace);
  const selectedConceptObj = resolveConcept(state.selectedConceptId, workspace);

  const [activeSubjectId, setActiveSubjectId] = useState<string>(
    selectedConceptObj.subjectId ?? subjects[0]?.id ?? "db",
  );
  const [learningMode, setLearningMode] = useState<LearningMode>(initialMode);
  const [searchQuery, setSearchQuery] = useState("");
  const [showSampleDocs, setShowSampleDocs] = useState(
    searchParams.get("tab") === "document",
  );

  useEffect(() => {
    const m = searchParams.get("mode");
    if (m === "quick_check" || m === "deep" || m === "review") {
      setLearningMode(m);
    }
    if (searchParams.get("tab") === "document") {
      setShowSampleDocs(true);
    }
  }, [searchParams]);

  const reviewFilter =
    aiMode === "live" ? "live" : aiMode === "local_ai" ? "local_ai" : "all";
  const mastery = masterySummary(state.sessions, allConcepts);
  const progress = progressFor(state.sessions, "all", allConcepts);
  const reviews = buildReviewRecommendations(
    state.sessions,
    new Date(),
    reviewFilter,
  );

  // Recent user-studied concepts (up to 4 unique)
  const recentConcepts = useMemo(() => {
    const seen = new Set<string>();
    const list: Concept[] = [];
    for (const s of state.sessions) {
      if (s.origin === "sample" || seen.has(s.conceptId)) continue;
      seen.add(s.conceptId);
      list.push(
        resolveConcept(s.conceptId, workspace, {
          title: s.conceptTitleSnapshot,
          course: s.subjectTitleSnapshot,
          subjectId: s.subjectId,
        }),
      );
      if (list.length >= 4) break;
    }
    return list;
  }, [state.sessions, workspace]);

  // Subject study activity map (friendly, no technical AI denominators)
  const subjectLastStudied = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of state.sessions) {
      if (s.origin === "sample") continue;
      const c = resolveConcept(s.conceptId, workspace, {
        subjectId: s.subjectId,
      });
      const sid = c.subjectId ?? "db";
      if (!map.has(sid)) {
        map.set(sid, c.title);
      }
    }
    return map;
  }, [state.sessions, workspace]);

  const trimmedQuery = searchQuery.trim().toLowerCase();
  const isSearching = trimmedQuery.length > 0;

  const activeSubjectObj =
    subjects.find((s) => s.id === activeSubjectId) ?? subjects[0];

  const displayedConcepts = useMemo(() => {
    if (isSearching) {
      return allConcepts.filter((c) => {
        const haystack =
          `${c.title} ${c.course} ${c.unit ?? ""} ${c.description}`.toLowerCase();
        return haystack.includes(trimmedQuery);
      });
    }
    return allConcepts.filter(
      (c) => (c.subjectId ?? "db") === (activeSubjectObj?.id ?? "db"),
    );
  }, [allConcepts, activeSubjectObj?.id, isSearching, trimmedQuery]);

  const units = useMemo(
    () => [...new Set(displayedConcepts.map((c) => c.unit ?? "핵심 개념"))],
    [displayedConcepts],
  );

  const handleModeChange = (nextMode: LearningMode) => {
    setLearningMode(nextMode);
    const nextParams = new URLSearchParams(searchParams);
    if (nextMode === "deep") nextParams.delete("mode");
    else nextParams.set("mode", nextMode);
    setSearchParams(nextParams, { replace: true });
  };

  const startConcept = (
    c: Concept,
    overrideMode?: LearningMode,
    scenarioOverride?: ScenarioId,
  ) => {
    const modeToUse = overrideMode ?? learningMode;
    const isDb = isDbDemoConcept(c.id);
    const matchedReview = reviews.find((r) => r.conceptId === c.id);
    const scenarioToUse: ScenarioId =
      scenarioOverride ??
      (isDb ? defaultScenarioForConcept(c.id) : "misconception");

    void chooseConcept(c.id);
    void start(
      scenarioToUse,
      c.id,
      isDb && aiMode === "mock" ? "guided" : "free",
      modeToUse,
      modeToUse === "review" ? matchedReview?.parentSessionId : undefined,
      modeToUse === "review" && matchedReview
        ? {
            targetCriterionIds: matchedReview.targetCriterionIds,
            reviewQuestionId: matchedReview.reviewQuestionId,
            basisSource: matchedReview.source,
            reasonText: matchedReview.reasonText,
          }
        : undefined,
      isDb
        ? undefined
        : {
            subjectId: c.subjectId,
            subjectTitleSnapshot: c.course,
            conceptTitleSnapshot: c.title,
            customQuestionText: c.explainQuestion,
            customTransferQuestionText: c.transferQuestion,
            sessionEvaluationMode:
              aiMode === "local_ai" ? undefined : "self_check",
          },
    );
  };

  const conceptStatusMeta = (c: Concept): { label: string; tone: string } => {
    if (mastery.masteredConceptIds.includes(c.id)) {
      return { label: "학습 완료", tone: "green" };
    }
    const review = reviews.find((r) => r.conceptId === c.id);
    if (
      review &&
      (review.reasonKind === "MISCONCEPTION" ||
        review.reasonKind === "MISSING_CORE" ||
        review.reasonKind === "TRANSFER_FAILED")
    ) {
      return { label: "복습 필요", tone: "amber" };
    }
    const p = progress.find((v) => v.conceptId === c.id);
    if (p?.status === "판정 보류" || review?.reasonKind === "HOLD_REVIEW") {
      return { label: "판정 보류", tone: "slate" };
    }
    if (
      p &&
      (p.mastery !== null ||
        p.liveMastery !== null ||
        (p.selfCheckAttempts ?? 0) > 0)
    ) {
      return { label: "학습 기록 있음", tone: "violet" };
    }
    return { label: "미학습", tone: "slate" };
  };

  return (
    <div className="v36-page-stack">
      <Heading
        eyebrow="학습하기"
        title="오늘은 무엇을 이해해 볼까요?"
        detail="공부한 개념을 선택하고 자신의 언어로 설명해 보세요."
        action={
          <Button
            kind="secondary"
            onClick={() =>
              navigate(
                `/workspace?tab=materials&subject=${encodeURIComponent(activeSubjectId)}`,
              )
            }
          >
            <Icon name="upload" size={16} /> 내 자료로 학습하기
          </Button>
        }
      />

      {/* Search + Quiet Auxiliary Mode Selector */}
      <div className="v36-learn-controls">
        <div className="v36-search-box">
          <Icon name="search" size={17} />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="과목이나 개념 이름을 검색해 보세요 (예: ACID, 데드락)"
            aria-label="학습할 개념 검색"
          />
        </div>

        <div
          className="v36-mode-pills"
          role="group"
          aria-label="학습 진행 방식 선택"
        >
          {MODE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              aria-pressed={learningMode === opt.id}
              className={learningMode === opt.id ? "active" : ""}
              onClick={() => handleModeChange(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Recently Studied Concepts Strip */}
      {!isSearching && recentConcepts.length > 0 && (
        <section aria-label="최근 학습한 개념">
          <div className="v36-section-head" style={{ marginBottom: "10px" }}>
            <span className="eyebrow">최근 학습한 개념</span>
          </div>
          <div className="v36-recent-strip">
            {recentConcepts.map((c) => (
              <button
                key={c.id}
                type="button"
                className="v36-recent-chip"
                onClick={() => startConcept(c)}
              >
                <Icon name="history" size={14} />
                <span>{c.title}</span>
                <Icon name="arrow" size={13} />
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Optional Review Recommendations Panel when Review Mode is active */}
      {learningMode === "review" && (
        <section className="v36-card" aria-label="취약 개념 복습 추천">
          <div className="v36-card-head">
            <div>
              <h2>다시 설명해 볼 개념</h2>
              <p className="v36-subcopy">
                이전 학습에서 오개념이나 빠진 내용이 있었던 개념을 우선 모아
                드려요.
              </p>
            </div>
            <Badge tone="amber">{reviews.length}개</Badge>
          </div>
          {reviews.length > 0 ? (
            <div className="v36-review-list">
              {reviews.map((rec) => {
                const c = resolveConcept(rec.conceptId, workspace);
                const badgeTone =
                  rec.source === "live"
                    ? "green"
                    : rec.source === "local_ai"
                      ? "teal"
                      : "amber";
                const badgeLabel =
                  rec.source === "live"
                    ? "실제 AI"
                    : rec.source === "local_ai"
                      ? "로컬 AI"
                      : "체험용";
                return (
                  <div
                    className="v36-review-item"
                    key={`${rec.conceptId}-${rec.source}`}
                  >
                    <div className="v36-review-item-body">
                      <div className="v36-review-item-top">
                        <strong>{c.title}</strong>
                        <Badge tone="slate">{c.course}</Badge>
                        <Badge tone={badgeTone}>{badgeLabel}</Badge>
                        {rec.weakItems[0] && (
                          <Badge tone="violet">보완: {rec.weakItems[0]}</Badge>
                        )}
                      </div>
                      <p>{rec.reasonText}</p>
                    </div>
                    <Button
                      onClick={() => startConcept(c, "review", rec.scenarioId)}
                    >
                      복습 시작 <Icon name="arrow" size={15} />
                    </Button>
                  </div>
                );
              })}
            </div>
          ) : (
            <Empty
              icon="book"
              title="아직 복습할 개념이 없어요"
              detail="먼저 집중 학습이나 빠른 확인으로 한 개념을 설명해 보면, 부족한 부분을 자동으로 정리해 드려요."
              action={
                <Button
                  kind="secondary"
                  onClick={() => handleModeChange("deep")}
                >
                  집중 학습으로 돌아가기
                </Button>
              }
            />
          )}
        </section>
      )}

      {/* Unified Subject Selection (Built-in & Custom styled identically) */}
      {!isSearching && (
        <section aria-label="과목 선택">
          <div className="v36-section-head">
            <div>
              <h2>과목 선택</h2>
              <p>공부할 전공 과목이나 내가 만든 과목을 선택하세요.</p>
            </div>
          </div>
          <div
            className="v36-subject-strip"
            role="tablist"
            aria-label="과목 목록"
          >
            {subjects.map((subj) => {
              const count = allConcepts.filter(
                (c) => (c.subjectId ?? "db") === subj.id,
              ).length;
              const lastConcept = subjectLastStudied.get(subj.id);
              const selected = activeSubjectObj?.id === subj.id;
              return (
                <button
                  key={subj.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  className={`v36-subject-card ${selected ? "selected" : ""}`}
                  onClick={() => setActiveSubjectId(subj.id)}
                >
                  <div className="v36-subject-card-top">
                    <Badge tone={selected ? "violet" : "slate"}>
                      {count}개 개념
                    </Badge>
                    {!subj.isBuiltIn && <Badge tone="teal">내 과목</Badge>}
                  </div>
                  <strong>{subj.name}</strong>
                  <small>
                    {lastConcept ? `최근: ${lastConcept}` : "아직 학습 전"}
                  </small>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Concept List — Single-click Start, NO answer/definition leaks */}
      <section aria-label="학습 개념 목록">
        <div className="v36-section-head">
          <div>
            <h2>
              {isSearching
                ? `'${searchQuery.trim()}' 검색 결과 (${displayedConcepts.length}개)`
                : `${activeSubjectObj?.name ?? "데이터베이스"} 개념`}
            </h2>
            <p>
              {learningMode === "quick_check"
                ? "핵심 상황 질문 1개로 빠르게 이해도를 확인해요."
                : "개념을 누르면 정답을 보기 전에 내 말로 먼저 설명하는 화면으로 바로 이동해요."}
            </p>
          </div>
          {isSearching && (
            <Button kind="ghost" onClick={() => setSearchQuery("")}>
              검색 지우기
            </Button>
          )}
        </div>

        {displayedConcepts.length === 0 ? (
          <Empty
            icon="search"
            title="일치하는 개념을 찾지 못했어요"
            detail="다른 검색어를 입력하거나, 내 학습자료에서 새 개념을 직접 추가해 보세요."
            action={
              <div className="v36-inline-actions">
                {isSearching && (
                  <Button kind="secondary" onClick={() => setSearchQuery("")}>
                    전체 개념 보기
                  </Button>
                )}
                <Button onClick={() => navigate("/workspace?tab=materials")}>
                  내 학습자료 추가하기
                </Button>
              </div>
            }
          />
        ) : isSearching ? (
          <div className="v36-concept-grid">
            {displayedConcepts.map((c) => {
              const status = conceptStatusMeta(c);
              return (
                <article className="v36-concept-card" key={c.id}>
                  <div className="v36-concept-card-top">
                    <Badge tone="slate">
                      {c.course} · {c.unit ?? "핵심 개념"}
                    </Badge>
                    <Badge tone={status.tone}>{status.label}</Badge>
                  </div>
                  <h3>{c.title}</h3>
                  <p>{c.description}</p>
                  <div className="v36-concept-card-foot">
                    <small>{c.course}</small>
                    <Button onClick={() => startConcept(c)}>
                      학습 시작 <Icon name="arrow" size={15} />
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="v36-page-stack" style={{ gap: "20px" }}>
            {units.map((unit) => (
              <div key={unit}>
                <div className="unit-label" style={{ marginBottom: "10px" }}>
                  {activeSubjectObj?.name ?? "과목"} › {unit}
                </div>
                <div className="v36-concept-grid">
                  {displayedConcepts
                    .filter((c) => (c.unit ?? "핵심 개념") === unit)
                    .map((c) => {
                      const status = conceptStatusMeta(c);
                      return (
                        <article className="v36-concept-card" key={c.id}>
                          <div className="v36-concept-card-top">
                            <Badge tone="slate">{c.unit ?? "핵심 개념"}</Badge>
                            <Badge tone={status.tone}>{status.label}</Badge>
                          </div>
                          <h3>{c.title}</h3>
                          <p>{c.description}</p>
                          <div className="v36-concept-card-foot">
                            <small>
                              {learningMode === "quick_check"
                                ? "1분 빠른 확인"
                                : "설명 → 진단 → 교정"}
                            </small>
                            <Button onClick={() => startConcept(c)}>
                              {status.label === "복습 필요"
                                ? "복습 시작"
                                : status.label === "학습 완료"
                                  ? "다시 학습"
                                  : "학습 시작"}{" "}
                              <Icon name="arrow" size={15} />
                            </Button>
                          </div>
                        </article>
                      );
                    })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* My Materials Entry & Collapsible Sample Document Demo */}
      <section className="v36-card" aria-label="내 강의자료로 학습하기">
        <div className="v36-card-head" style={{ marginBottom: showSampleDocs ? "16px" : "0" }}>
          <div>
            <h3>내 PDF 강의자료나 필기로 공부하고 싶나요?</h3>
            <p className="v36-subcopy">
              강의자료를 올리면 핵심 개념과 질문을 뽑아 나만의 역설명 학습을
              바로 시작할 수 있어요.
            </p>
          </div>
          <div className="v36-inline-actions">
            <Button
              kind="ghost"
              onClick={() => setShowSampleDocs((prev) => !prev)}
            >
              {showSampleDocs ? "샘플 자료 닫기" : "샘플 강의자료로 체험"}
            </Button>
            <Button
              kind="secondary"
              onClick={() =>
                navigate(
                  `/workspace?tab=materials&subject=${encodeURIComponent(activeSubjectId)}`,
                )
              }
            >
              내 학습자료 열기 <Icon name="arrow" size={15} />
            </Button>
          </div>
        </div>

        {showSampleDocs && (
          <div style={{ marginTop: "16px" }}>
            <DocumentStart
              selectedSubjectId={activeSubjectId}
              onOpenWorkspaceMaterials={() =>
                navigate(
                  `/workspace?tab=materials&subject=${encodeURIComponent(activeSubjectId)}`,
                )
              }
              onConcept={(id) => void chooseConcept(id)}
              onStart={(conceptId) =>
                void start(
                  conceptId === "acid" ? "misconception" : "weak_concept",
                  conceptId,
                  aiMode === "mock" ? "guided" : "free",
                  learningMode,
                )
              }
            />
          </div>
        )}
      </section>
    </div>
  );
}
