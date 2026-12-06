import { useState } from "react";
import { useAppContext } from "../appContext";
import { Icon } from "../components/Icon";
import {
  Badge,
  Button,
  formatDate,
  statusName,
} from "../components/UiPrimitives";
import { concepts, getConcept, getScenario, scenarios } from "../data/catalog";
import { masterySummary } from "../features/achievements";
import { progressFor } from "../features/analytics";
import {
  getSessionSourceSummary,
  sessionSourceSummaryLabel,
} from "../features/evaluationSource";
import { buildReviewRecommendations } from "../features/review";
import { useAppNavigate } from "../navigation";
import type { ScenarioId } from "../types";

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

export default function DashboardPage() {
  const { state, aiMode, start } = useAppContext();
  const navigate = useAppNavigate();
  const [selectedMilestoneId, setSelectedMilestoneId] = useState<string | null>(
    null,
  );
  const progress = progressFor(state.sessions);
  const mastery = masterySummary(state.sessions);
  const reviewList = buildReviewRecommendations(
    state.sessions,
    new Date(),
    aiMode === "live" ? "live" : "all",
  );
  const topReview = reviewList[0] ?? null;
  const weakConcepts = reviewList.filter(
    (r) =>
      r.reasonKind === "MISCONCEPTION" ||
      r.reasonKind === "MISSING_CORE" ||
      r.reasonKind === "TRANSFER_FAILED",
  );
  const active = state.sessions.find((s) => s.id === state.activeSessionId);
  const userSessions = state.sessions.filter((s) => s.origin !== "sample");
  const isFirstVisit = userSessions.length === 0;
  const masteryPercent = Math.round(
    (mastery.masteredCount / mastery.totalConcepts) * 100,
  );
  const selectedMilestone = mastery.milestones.find(
    (m) => m.id === selectedMilestoneId,
  );

  const sourceLabel = (s: (typeof state.sessions)[number]) =>
    sessionSourceSummaryLabel(getSessionSourceSummary(s));

  return (
    <div className="home-stack">
      {isFirstVisit ? (
        <>
          <section className="hero hero-compact">
            <div className="hero-copy">
              <Badge tone="light">✦ 역설명 개념 검증</Badge>
              <h1>
                이해했다고 생각한 개념, <em>정말 설명할 수 있나요?</em>
              </h1>
              <p className="hero-sub">
                내 말로 설명하고, 부족한 개념을 찾아 교정해 보세요.
              </p>
              <div className="hero-flow" aria-label="3단계 학습 순서">
                <span>
                  <b>1</b> 내 말로 설명
                </span>
                <Icon name="chevron" size={14} />
                <span>
                  <b>2</b> 진단·교정
                </span>
                <Icon name="chevron" size={14} />
                <span>
                  <b>3</b> 새 상황 응용
                </span>
              </div>
              <div className="hero-actions">
                <Button
                  onClick={() =>
                    void start("misconception", "acid", "guided", "deep")
                  }
                >
                  학습 시작하기 <Icon name="arrow" size={17} />
                </Button>
                <button
                  type="button"
                  className="hero-secondary"
                  onClick={() =>
                    void start("misconception", "acid", "guided", "quick_check")
                  }
                >
                  예시로 체험하기
                </button>
              </div>
            </div>
          </section>

          <section aria-label="학습 방식 선택">
            <div className="section-heading tight">
              <div>
                <span className="eyebrow">목적별 학습</span>
                <h2>지금 상황에 맞는 방식을 고르세요</h2>
              </div>
            </div>
            <div className="mode-card-grid">
              <button
                type="button"
                className="mode-choice-card"
                onClick={() =>
                  void start("misconception", "acid", "guided", "quick_check")
                }
              >
                <span className="mode-choice-head">
                  <Badge tone="teal">1분 빠른 확인</Badge>
                  <Icon name="arrow" size={15} />
                </span>
                <strong>빠른 이해도 확인</strong>
                <p>핵심 상황 질문 1개로 내 설명의 빈틈을 빠르게 점검해요.</p>
              </button>
              <button
                type="button"
                className="mode-choice-card"
                onClick={() =>
                  void start("misconception", "acid", "guided", "deep")
                }
              >
                <span className="mode-choice-head">
                  <Badge tone="violet">3분 전체 완주</Badge>
                  <Icon name="arrow" size={15} />
                </span>
                <strong>집중 학습</strong>
                <p>최초 설명 → 진단·교정 → 새 상황 응용까지 스스로 완주해요.</p>
              </button>
              <button
                type="button"
                className="mode-choice-card"
                onClick={() => navigate("/learn?mode=review")}
              >
                <span className="mode-choice-head">
                  <Badge tone="slate">기록 기반</Badge>
                  <Icon name="arrow" size={15} />
                </span>
                <strong>취약 개념 복습</strong>
                <p>
                  학습 기록이 쌓이면 오개념·누락 개념을 모아 복습을 추천해요.
                </p>
              </button>
            </div>
          </section>
        </>
      ) : (
        <>
          {active && (
            <section className="resume-priority-card" aria-label="진행 중인 학습">
              <div>
                <Badge tone="violet">이어서 학습</Badge>
                <h2>
                  {getConcept(active.conceptId).title} ·{" "}
                  {statusName[active.status]}
                </h2>
                <p>
                  작성하던 설명과 단계가 이 브라우저에 저장되어 있어요.
                  {active.draft.trim()
                    ? ` (초안 ${active.draft.trim().length}자 보관 중)`
                    : ""}
                </p>
              </div>
              <Button onClick={() => navigate(`/session/${active.id}`)}>
                이어서 학습하기 <Icon name="arrow" size={16} />
              </Button>
            </section>
          )}

          <section className="returning-grid" aria-label="오늘의 복습과 취약 개념">
            <div className="surface returning-card">
              <div className="surface-head">
                <div>
                  <span className="eyebrow">오늘 복습할 개념</span>
                  <h2>
                    {topReview
                      ? getConcept(topReview.conceptId).title
                      : "아직 완료된 평가 기록이 없어요"}
                  </h2>
                </div>
                {topReview && (
                  <Badge
                    tone={topReview.basis === "live" ? "green" : "amber"}
                  >
                    {topReview.basis === "live" ? "실제 AI 기준" : "체험용 복습"}
                  </Badge>
                )}
              </div>
              <p className="returning-copy">
                {topReview
                  ? topReview.reasonText
                  : "평가된 첫 설명을 제출하면 규칙 기반 복습 일정을 추천해 드려요."}
              </p>
              {topReview && topReview.weakItems.length > 0 && (
                <small className="returning-copy">
                  {topReview.targetedReviewAvailable
                    ? `맞춤 복습 항목: ${topReview.weakItems[0]}`
                    : `보완 항목: ${topReview.weakItems.join(", ")}`}
                </small>
              )}
              {topReview ? (
                <div className="returning-actions">
                  <Button
                    onClick={() =>
                      void start(
                        topReview.scenarioId,
                        topReview.conceptId,
                        "guided",
                        "review",
                        topReview.parentSessionId,
                        {
                          targetCriterionIds: topReview.targetCriterionIds,
                          reviewQuestionId: topReview.reviewQuestionId,
                          basisSource: topReview.source,
                          reasonText: topReview.reasonText,
                        },
                      )
                    }
                  >
                    이 개념 복습하기 <Icon name="arrow" size={15} />
                  </Button>
                  <button
                    type="button"
                    className="text-link"
                    onClick={() => navigate("/analytics")}
                  >
                    전체 분석 보기
                  </button>
                </div>
              ) : (
                <div className="returning-actions">
                  <Button onClick={() => navigate("/learn")}>
                    새 학습 시작 <Icon name="arrow" size={15} />
                  </Button>
                </div>
              )}
            </div>

            <div className="surface returning-card">
              <div className="surface-head">
                <div>
                  <span className="eyebrow">최근 부족했던 개념</span>
                  <h2>보완이 필요한 항목</h2>
                </div>
                <Badge tone="slate">{weakConcepts.length}개</Badge>
              </div>
              {weakConcepts.length > 0 ? (
                <ul className="weak-inline-list">
                  {weakConcepts.slice(0, 2).map((item) => (
                    <li key={`${item.conceptId}-${item.source}`}>
                      <div>
                        <strong>{getConcept(item.conceptId).title}</strong>
                        <small>
                          [{item.source === "live" ? "실제 AI" : "체험용"}]{" "}
                          {item.weakItems.length
                            ? item.weakItems.join(", ")
                            : item.reasonText}
                        </small>
                      </div>
                      <button
                        type="button"
                        className="text-link"
                        onClick={() =>
                          void start(
                            item.scenarioId,
                            item.conceptId,
                            "guided",
                            "review",
                            item.parentSessionId,
                            {
                              targetCriterionIds: item.targetCriterionIds,
                              reviewQuestionId: item.reviewQuestionId,
                              basisSource: item.source,
                              reasonText: item.reasonText,
                            },
                          )
                        }
                      >
                        복습 <Icon name="arrow" size={14} />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="returning-copy">
                  현재 확인된 미해결 오개념이나 누락 개념이 없어요. 새 개념에
                  도전해 보세요!
                </p>
              )}
            </div>
          </section>
        </>
      )}

      <section className="growth-strip" aria-label="나의 학습 성취">
        <div className="growth-strip-row">
          <div className="growth-meter">
            <div className="growth-meter-head">
              <strong>
                <Icon name="trophy" size={16} /> 응용 정복{" "}
                <span>
                  {mastery.masteredCount}/{mastery.totalConcepts}
                </span>
              </strong>
              <small>
                {mastery.demoCompletedCount > 0
                  ? `체험 완료 ${mastery.demoCompletedCount} · `
                  : ""}
                실제 AI {masteryPercent}%
              </small>
            </div>
            <div
              className="mastery-mini-bar"
              role="progressbar"
              aria-valuenow={masteryPercent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="응용 정복률"
            >
              <i style={{ width: `${masteryPercent}%` }} />
            </div>
          </div>
          <div className="growth-chips" aria-label="학습 성취 배지">
            <span className="growth-chips-count">
              성취 {mastery.achievedMilestoneCount}/{mastery.milestones.length}
            </span>
            {mastery.milestones.map((m) => (
              <button
                type="button"
                key={m.id}
                aria-pressed={selectedMilestoneId === m.id}
                className={`milestone-chip ${m.achieved ? "achieved" : ""} ${selectedMilestoneId === m.id ? "selected" : ""}`}
                onClick={() =>
                  setSelectedMilestoneId((prev) => (prev === m.id ? null : m.id))
                }
              >
                <Icon name={m.achieved ? "check" : m.icon} size={14} />
                {m.title}
              </button>
            ))}
          </div>
        </div>
        {selectedMilestone && (
          <div className="milestone-detail" role="status">
            <strong>
              {selectedMilestone.title} ·{" "}
              {selectedMilestone.achieved ? "달성 완료" : "도전 방법"}
            </strong>
            <span>
              {selectedMilestone.achieved
                ? selectedMilestone.description
                : selectedMilestone.nextHint}
            </span>
          </div>
        )}
      </section>

      <section aria-label="지원 개념 바로 시작">
        <div className="section-heading tight">
          <div>
            <span className="eyebrow">지원 개념 · 데이터베이스</span>
            <h2>
              {isFirstVisit
                ? "바로 시작할 개념을 고르세요"
                : "새로운 학습 시작"}
            </h2>
          </div>
          <button
            type="button"
            className="text-link"
            onClick={() => navigate("/learn")}
          >
            학습 방식·자료 선택 <Icon name="arrow" size={15} />
          </button>
        </div>
        <div className="home-concept-grid">
          {concepts.map((c) => {
            const p = progress.find((v) => v.conceptId === c.id)!;
            const mastered = mastery.masteredConceptIds.includes(c.id);
            const targetScenario = defaultScenarioForConcept(c.id);
            return (
              <button
                type="button"
                className={`home-concept-card ${mastered ? "mastered" : ""}`}
                key={c.id}
                onClick={() => void start(targetScenario, c.id, "guided", "deep")}
              >
                <div className="home-concept-top">
                  <span className={`concept-icon ${c.accent}`}>{c.code}</span>
                  <Badge
                    tone={
                      mastered
                        ? "green"
                        : p.status === "교정 필요"
                          ? "amber"
                          : p.status === "판정 보류"
                            ? "slate"
                            : "violet"
                    }
                  >
                    {mastered ? "응용 정복" : p.status}
                  </Badge>
                </div>
                <strong>{c.title}</strong>
                <p>{c.description}</p>
                <div className="home-concept-foot">
                  <small>
                    {p.liveMastery !== null
                      ? `실제 AI ${p.liveMastery}%`
                      : p.mastery !== null
                        ? `체험 기록 ${p.mastery}%`
                        : `${c.course} · ${c.unit ?? "기본"}`}
                  </small>
                  <span>
                    {mastered ? "다시 복습" : "집중 학습"}{" "}
                    <Icon name="arrow" size={14} />
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {state.sessions.length > 0 && (
        <section aria-label="최근 학습 기록">
          <div className="section-heading tight">
            <div>
              <span className="eyebrow">최근 성과</span>
              <h2>최근 학습 기록</h2>
            </div>
            <button
              type="button"
              className="text-link"
              onClick={() => navigate("/history")}
            >
              전체 기록 <Icon name="arrow" size={15} />
            </button>
          </div>
          <div className="activity">
            {state.sessions.slice(0, 3).map((s) => (
              <button
                type="button"
                key={s.id}
                onClick={() => navigate(`/session/${s.id}`)}
              >
                <span className="activity-symbol">
                  <Icon name="book" />
                </span>
                <span>
                  <strong>{getConcept(s.conceptId).title}</strong>
                  <small>
                    {sourceLabel(s)} · {getScenario(s.scenarioId).title} ·{" "}
                    {formatDate(s.updatedAt)}
                  </small>
                </span>
                <Badge
                  tone={
                    s.status === "COMPLETED"
                      ? "green"
                      : s.status === "REVIEW_REQUIRED"
                        ? "slate"
                        : "amber"
                  }
                >
                  {statusName[s.status]}
                </Badge>
                <Icon name="chevron" size={17} />
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
