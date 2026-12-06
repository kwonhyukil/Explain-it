import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { useAppContext } from "../appContext";
import { Icon } from "../components/Icon";
import { Badge, Button, Heading } from "../components/UiPrimitives";
import {
  concepts,
  getConcept,
  getScenario,
  plannedCourseTracks,
  scenarios,
} from "../data/catalog";
import { masterySummary } from "../features/achievements";
import { DocumentStart } from "../features/documents/DocumentStart";
import { buildReviewRecommendations } from "../features/review";
import type { LearningMode } from "../types";

const LEARNING_MODES: {
  id: LearningMode;
  title: string;
  badge: string;
  detail: string;
  stepsLabel: string[];
}[] = [
  {
    id: "quick_check",
    title: "빠른 이해도 확인",
    badge: "1분 · 질문 1개",
    detail: "핵심 상황 질문 1개에 답하고 부족한 개념을 바로 확인해요.",
    stepsLabel: ["① 핵심 질문 답변", "② 항목별 진단", "③ 필요 시 집중 학습"],
  },
  {
    id: "deep",
    title: "집중 학습",
    badge: "3분 · 전체 완주",
    detail: "독립 설명부터 오개념 교정, 새 상황 응용까지 스스로 완주해요.",
    stepsLabel: ["① 자기설명", "② 근거 진단·교정", "③ 새 상황 응용"],
  },
  {
    id: "review",
    title: "취약 개념 복습",
    badge: "기록 기반 복습",
    detail: "이전 기록에서 오개념·누락이 있었던 개념을 우선 복습해요.",
    stepsLabel: ["① 취약 항목 확인", "② 재설명·재평가", "③ 복습 결과 기록"],
  },
];

export default function LearnPage() {
  const { state, aiMode, chooseScenario, chooseConcept, start } =
    useAppContext();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab =
    searchParams.get("tab") === "document" ? "document" : "concept";
  const initialModeParam = searchParams.get("mode");
  const initialLearningMode: LearningMode =
    initialModeParam === "quick_check" || initialModeParam === "review"
      ? initialModeParam
      : "deep";

  const [tab, setTab] = useState<"concept" | "document">(initialTab);
  const [learningMode, setLearningMode] =
    useState<LearningMode>(initialLearningMode);
  const [inputMode, setInputMode] = useState<"guided" | "free">("guided");
  const mastery = masterySummary(state.sessions);
  const reviews = buildReviewRecommendations(
    state.sessions,
    new Date(),
    aiMode === "live" ? "live" : "all",
  );
  const activeModeMeta =
    LEARNING_MODES.find((m) => m.id === learningMode) ?? LEARNING_MODES[1];
  const matchingReview = reviews.find(
    (r) => r.conceptId === state.selectedConceptId,
  );

  const units = [...new Set(concepts.map((c) => c.unit ?? "핵심 개념"))];

  useEffect(() => {
    const param = searchParams.get("tab");
    if (param === "document") setTab("document");
    else if (param === "concept") setTab("concept");
    const m = searchParams.get("mode");
    if (m === "quick_check" || m === "deep" || m === "review") {
      setLearningMode(m);
    }
  }, [searchParams]);

  const selectTab = (next: "concept" | "document") => {
    setTab(next);
    setSearchParams(next === "document" ? { tab: "document" } : {}, {
      replace: true,
    });
  };

  return (
    <>
      <Heading
        eyebrow="학습 시작"
        title="어떻게 공부해 볼까요?"
        detail={
          aiMode === "live"
            ? "실제 AI 모드에서는 작성한 ACID·인덱스 설명을 서버 AI가 평가합니다."
            : "학습 목적과 개념을 고르면 복잡한 설정 없이 바로 시작할 수 있어요."
        }
      />

      <div className="learn-tabs" role="tablist" aria-label="학습 시작 방식">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "concept"}
          className={tab === "concept" ? "active" : ""}
          onClick={() => selectTab("concept")}
        >
          <Icon name="layers" size={16} /> 개념으로 시작
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "document"}
          className={tab === "document" ? "active" : ""}
          onClick={() => selectTab("document")}
        >
          <Icon name="book" size={16} /> 강의자료에서 시작
        </button>
      </div>

      {tab === "document" ? (
        <DocumentStart
          onConcept={(id) => void chooseConcept(id)}
          onStart={(conceptId) =>
            void start(
              conceptId === "acid" ? "misconception" : "weak_concept",
              conceptId,
              inputMode,
              learningMode,
            )
          }
        />
      ) : (
        <div className="learn-layout">
          <div>
            <div className="section-heading tight">
              <div>
                <span className="eyebrow">1단계 · 학습 방식</span>
                <h2>학습 목적 선택</h2>
              </div>
              <small>
                평가 방식: {aiMode === "live" ? "실제 AI" : "체험 모드"}
              </small>
            </div>
            <div
              className="learning-mode-grid"
              role="group"
              aria-label="학습 방식 선택"
            >
              {LEARNING_MODES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={learningMode === item.id}
                  className={`learning-mode-card ${learningMode === item.id ? "selected" : ""}`}
                  onClick={() => setLearningMode(item.id)}
                >
                  <Badge
                    tone={
                      item.id === "quick_check"
                        ? "teal"
                        : item.id === "review"
                          ? "amber"
                          : "violet"
                    }
                  >
                    {item.badge}
                  </Badge>
                  <strong>{item.title}</strong>
                  <small>{item.detail}</small>
                </button>
              ))}
            </div>

            {learningMode === "review" && (
              <section className="surface review-panel" aria-label="복습 추천 목록">
                <div className="surface-head">
                  <div>
                    <span className="eyebrow">취약 개념 복습</span>
                    <h2>기록 기반 복습 추천</h2>
                  </div>
                  <Badge tone="slate">규칙 기반 추천</Badge>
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
                            <strong>{getConcept(rec.conceptId).title}</strong>
                            <Badge
                              tone={rec.source === "live" ? "green" : "amber"}
                            >
                              {rec.source === "live"
                                ? "실제 AI 기준"
                                : "체험용 복습"}
                            </Badge>
                            {rec.targetedReviewAvailable &&
                              rec.weakItems.length > 0 && (
                                <Badge tone="violet">
                                  맞춤 항목: {rec.weakItems[0]}
                                </Badge>
                              )}
                          </div>
                          <p>{rec.reasonText}</p>
                        </div>
                        <Button
                          kind="secondary"
                          onClick={() =>
                            void start(
                              rec.scenarioId,
                              rec.conceptId,
                              inputMode,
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
                          복습 시작 <Icon name="arrow" size={14} />
                        </Button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="review-empty-box">
                    <Icon name="info" size={18} />
                    <div>
                      <strong>아직 복습할 학습 기록이 없어요</strong>
                      <p>
                        먼저 '빠른 이해도 확인'이나 '집중 학습'을 1회 진행하면
                        오개념과 누락 항목을 바탕으로 복습 개념을 추천해 드려요.
                      </p>
                      <Button
                        kind="secondary"
                        onClick={() => setLearningMode("quick_check")}
                      >
                        빠른 이해도 확인으로 시작하기
                      </Button>
                    </div>
                  </div>
                )}
              </section>
            )}

            <div className="section-heading tight">
              <div>
                <span className="eyebrow">2단계 · 과목 · 단원 · 개념</span>
                <h2>데이터베이스 학습 개념 선택</h2>
              </div>
              <small>
                응용 정복 {mastery.masteredCount}/{mastery.totalConcepts}
              </small>
            </div>
            {units.map((unit) => (
              <div className="unit-group" key={unit}>
                <div className="unit-label">데이터베이스 › {unit}</div>
                <div className="concept-grid">
                  {concepts
                    .filter((c) => (c.unit ?? "핵심 개념") === unit)
                    .map((c) => {
                      const mastered = mastery.masteredConceptIds.includes(c.id);
                      return (
                        <button
                          type="button"
                          className={`concept-card ${state.selectedConceptId === c.id ? "selected" : ""}`}
                          key={c.id}
                          onClick={() => void chooseConcept(c.id)}
                          aria-pressed={state.selectedConceptId === c.id}
                        >
                          <span className={`concept-icon ${c.accent}`}>
                            {c.code}
                          </span>
                          <div className="concept-badges">
                            <Badge tone="slate">{c.unit ?? c.course}</Badge>
                            {mastered && <Badge tone="green">응용 정복</Badge>}
                          </div>
                          <strong>{c.title}</strong>
                          <p>{c.description}</p>
                          <span>
                            {state.selectedConceptId === c.id
                              ? "선택됨"
                              : "개념 선택"}{" "}
                            <Icon name="arrow" size={15} />
                          </span>
                        </button>
                      );
                    })}
                </div>
              </div>
            ))}

            <details className="surface planned-tracks">
              <summary>
                <span>
                  <strong>향후 확장 예정 과목 보기 (준비 중)</strong>
                  <small>
                    AI 및 소프트웨어 · 프로그래밍 — 질문과 평가 기준이 등록되기
                    전에는 학습할 수 없습니다
                  </small>
                </span>
                <Icon name="chevron" size={16} className="advanced-chevron" />
              </summary>
              <div className="planned-track-list">
                {plannedCourseTracks.map((track) => (
                  <div className="planned-track-item" key={track.course}>
                    <div>
                      <strong>
                        {track.course} · {track.unit}
                      </strong>
                      <small>{track.note}</small>
                    </div>
                    <div className="planned-topic-pills">
                      {track.topics.map((topic) => (
                        <span key={topic}>{topic} (준비 중)</span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </details>

            <details className="surface advanced-settings">
              <summary>
                <span>
                  <strong>세부 설정 (입력 방식 · 시연 도구)</strong>
                  <small>
                    입력 방식(
                    {inputMode === "guided" ? "예시로 익히기" : "직접 써보기"})
                    · 시나리오({getScenario(state.selectedScenarioId).title})
                  </small>
                </span>
                <Icon name="chevron" size={16} className="advanced-chevron" />
              </summary>
              <div className="advanced-body">
                <div className="advanced-block">
                  <h3>입력 방식</h3>
                  <div
                    className="mode-picker"
                    role="group"
                    aria-label="입력 방식"
                  >
                    <button
                      type="button"
                      aria-pressed={inputMode === "guided"}
                      onClick={() => setInputMode("guided")}
                    >
                      <strong>예시로 익히기 · 예시 답변 자동 입력</strong>
                      <small>
                        처음이라면 예시 답변으로 학습 흐름을 편하게 익혀보세요
                      </small>
                    </button>
                    <button
                      type="button"
                      aria-pressed={inputMode === "free"}
                      onClick={() => setInputMode("free")}
                    >
                      <strong>직접 써보기 · 내 문장으로 자유 입력</strong>
                      <small>
                        내 말로 직접 작성 (체험 모드에서는 예시 진단과 분리 보관)
                      </small>
                    </button>
                  </div>
                </div>

                <div className="advanced-block">
                  <h3>시연 흐름 (8개 시나리오)</h3>
                  <div className="scenario-grid">
                    {scenarios.map((s) => {
                      const matchesConcept =
                        s.conceptId === state.selectedConceptId;
                      return (
                        <button
                          type="button"
                          className={`scenario-card ${state.selectedScenarioId === s.id ? "selected" : ""} ${matchesConcept ? "concept-linked" : "concept-other"}`}
                          key={s.id}
                          onClick={() => void chooseScenario(s.id)}
                          aria-pressed={state.selectedScenarioId === s.id}
                        >
                          <span className="scenario-top">
                            <span>
                              <Icon
                                name={
                                  s.id === "hold"
                                    ? "shield"
                                    : s.id.includes("analysis") ||
                                        s.id === "weak_concept"
                                      ? "chart"
                                      : "spark"
                                }
                                size={18}
                              />
                            </span>
                            <Badge
                              tone={
                                s.tag === "보류"
                                  ? "slate"
                                  : s.tag === "교정"
                                    ? "amber"
                                    : "violet"
                              }
                            >
                              {s.tag}
                            </Badge>
                          </span>
                          <strong>{s.title}</strong>
                          <small>{s.description}</small>
                          <i />
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </details>
          </div>

          <aside className="start-card">
            <span className="eyebrow">시작 준비</span>
            <h2>선택한 학습 여정</h2>
            <div className="selection">
              <b>01</b>
              <span>
                <small>학습 방식</small>
                <strong>{activeModeMeta.title}</strong>
              </span>
            </div>
            <div className="selection">
              <b>02</b>
              <span>
                <small>선택한 개념</small>
                <strong>{getConcept(state.selectedConceptId).title}</strong>
              </span>
            </div>
            <div className="selection">
              <b>03</b>
              <span>
                <small>연결 시나리오</small>
                <strong>{getScenario(state.selectedScenarioId).title}</strong>
              </span>
            </div>
            <div className="journey">
              {activeModeMeta.stepsLabel.map((stepText) => (
                <span key={stepText}>{stepText}</span>
              ))}
            </div>
            <Button
              onClick={() =>
                void start(
                  state.selectedScenarioId,
                  state.selectedConceptId,
                  inputMode,
                  learningMode,
                  learningMode === "review"
                    ? matchingReview?.parentSessionId
                    : undefined,
                  learningMode === "review" && matchingReview
                    ? {
                        targetCriterionIds: matchingReview.targetCriterionIds,
                        reviewQuestionId: matchingReview.reviewQuestionId,
                        basisSource: matchingReview.source,
                        reasonText: matchingReview.reasonText,
                      }
                    : undefined,
                )
              }
            >
              이 여정 시작하기 <Icon name="arrow" size={17} />
            </Button>
            <p>
              <Icon name="info" size={15} />{" "}
              {learningMode === "quick_check"
                ? "빠른 확인은 핵심 질문 1개로 진행되며, 완료 후 필요 시 집중 학습으로 이어갈 수 있어요."
                : aiMode === "live"
                  ? "실제 AI 모드에서는 서버 AI가 내 설명을 분석합니다."
                  : "체험 모드는 시연용 예시 결과로 학습 흐름을 연습합니다."}
            </p>
          </aside>
        </div>
      )}
    </>
  );
}
