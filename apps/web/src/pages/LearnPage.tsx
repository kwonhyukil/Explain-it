import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { useAppContext } from "../appContext";
import { Icon } from "../components/Icon";
import { Badge, Button, Heading } from "../components/UiPrimitives";
import { concepts, getConcept, getScenario, scenarios } from "../data/catalog";
import { masterySummary } from "../features/achievements";
import { DocumentStart } from "../features/documents/DocumentStart";

export default function LearnPage() {
  const { state, aiMode, chooseScenario, chooseConcept, start } =
    useAppContext();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab =
    searchParams.get("tab") === "document" ? "document" : "concept";
  const [tab, setTab] = useState<"concept" | "document">(initialTab);
  const [mode, setMode] = useState<"guided" | "free">("guided");
  const mastery = masterySummary(state.sessions);

  useEffect(() => {
    const param = searchParams.get("tab");
    if (param === "document") setTab("document");
    else if (param === "concept") setTab("concept");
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
        title="무엇을 설명해 볼까요?"
        detail={
          aiMode === "live"
            ? "실제 AI 모드에서는 작성한 ACID·인덱스 설명을 서버 AI가 평가합니다."
            : "원하는 개념이나 샘플 강의자료를 골라 바로 학습을 시작하세요."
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
              mode,
            )
          }
        />
      ) : (
        <div className="learn-layout">
          <div>
            <div className="section-heading tight">
              <div>
                <span className="eyebrow">개념 고르기</span>
                <h2>학습 개념 선택</h2>
              </div>
              <small>
                정복한 개념 {mastery.masteredCount}/{mastery.totalConcepts}
              </small>
            </div>
            <div className="concept-grid">
              {concepts.map((c) => {
                const mastered = mastery.masteredConceptIds.includes(c.id);
                return (
                  <button
                    type="button"
                    className={`concept-card ${state.selectedConceptId === c.id ? "selected" : ""}`}
                    key={c.id}
                    onClick={() => void chooseConcept(c.id)}
                    aria-pressed={state.selectedConceptId === c.id}
                  >
                    <span className={`concept-icon ${c.accent}`}>{c.code}</span>
                    <div className="concept-badges">
                      <Badge tone="slate">{c.course}</Badge>
                      {mastered && <Badge tone="green">정복 완료</Badge>}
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

            <details className="surface advanced-settings">
              <summary>
                <span>
                  <strong>세부 설정</strong>
                  <small>
                    체험 방식({mode === "guided" ? "예시로 익히기" : "직접 써보기"}) · 시나리오({getScenario(state.selectedScenarioId).title}) 변경
                  </small>
                </span>
                <Icon name="chevron" size={16} className="advanced-chevron" />
              </summary>
              <div className="advanced-body">
                <div className="advanced-block">
                  <h3>체험 방식</h3>
                  <div
                    className="mode-picker"
                    role="group"
                    aria-label="체험 모드"
                  >
                    <button
                      type="button"
                      aria-pressed={mode === "guided"}
                      onClick={() => setMode("guided")}
                    >
                      <strong>예시로 익히기 · 예시 답변 자동 입력</strong>
                      <small>처음이라면 예시 답변으로 3단계 흐름을 편하게 익혀보세요</small>
                    </button>
                    <button
                      type="button"
                      aria-pressed={mode === "free"}
                      onClick={() => setMode("free")}
                    >
                      <strong>직접 써보기 · 내 문장으로 자유 입력</strong>
                      <small>내 말로 직접 설명 작성 (실제 AI 모드 시 바로 채점)</small>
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
                <small>선택한 개념</small>
                <strong>{getConcept(state.selectedConceptId).title}</strong>
              </span>
            </div>
            <div className="selection">
              <b>02</b>
              <span>
                <small>학습 흐름</small>
                <strong>{getScenario(state.selectedScenarioId).title}</strong>
              </span>
            </div>
            <div className="journey">
              <span>① 자기설명</span>
              <span>② 근거 진단</span>
              <span>③ 교정·응용</span>
            </div>
            <Button
              onClick={() =>
                void start(
                  state.selectedScenarioId,
                  state.selectedConceptId,
                  mode,
                )
              }
            >
              이 여정 시작하기 <Icon name="arrow" size={17} />
            </Button>
            <p>
              <Icon name="info" size={15} />{" "}
              {aiMode === "live"
                ? "실제 AI 모드에서는 서버 AI가 내 설명을 분석합니다."
                : "체험 모드는 시연용 예시 결과로 학습 흐름을 연습합니다."}
            </p>
          </aside>
        </div>
      )}
    </>
  );
}
