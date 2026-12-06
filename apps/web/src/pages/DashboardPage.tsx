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
  const { state, start } = useAppContext();
  const navigate = useAppNavigate();
  const [selectedMilestoneId, setSelectedMilestoneId] = useState<string | null>(
    null,
  );
  const progress = progressFor(state.sessions);
  const mastery = masterySummary(state.sessions);
  const active = state.sessions.find((s) => s.id === state.activeSessionId);
  const isFirstVisit = mastery.experiencedCount === 0;
  const masteryPercent = Math.round(
    (mastery.masteredCount / mastery.totalConcepts) * 100,
  );
  const selectedMilestone = mastery.milestones.find(
    (m) => m.id === selectedMilestoneId,
  );

  return (
    <div className="home-stack">
      <section className="hero hero-compact">
        <div className="hero-copy">
          <Badge tone="light">
            {isFirstVisit ? "✦ 3분 역설명 학습" : "✦ 오늘의 추천 학습"}
          </Badge>
          <h1>
            AI에게 답을 묻기 전에, <em>내 말로 설명해 보세요.</em>
          </h1>
          <div className="hero-flow" aria-label="3단계 학습 순서">
            <span>
              <b>1</b> 내 말로 설명
            </span>
            <Icon name="chevron" size={14} />
            <span>
              <b>2</b> 근거 진단·교정
            </span>
            <Icon name="chevron" size={14} />
            <span>
              <b>3</b> 새 상황 응용
            </span>
          </div>
          <div className="hero-actions">
            <Button
              onClick={() =>
                active
                  ? navigate(`/session/${active.id}`)
                  : void start(
                      isFirstVisit ? "misconception" : mastery.nextScenarioId,
                    )
              }
            >
              {active
                ? "이어서 학습하기"
                : isFirstVisit
                  ? "학습 시작하기"
                  : `${getConcept(mastery.nextConceptId).title} 도전하기`}{" "}
              <Icon name="arrow" size={17} />
            </Button>
            <button
              type="button"
              className="hero-secondary"
              onClick={() => navigate("/learn?tab=document")}
            >
              강의자료로 시작
            </button>
          </div>
        </div>
      </section>

      <section className="growth-strip" aria-label="나의 학습 성장">
        <div className="growth-strip-row">
          <div className="growth-meter">
            <div className="growth-meter-head">
              <strong>
                <Icon name="trophy" size={16} /> 개념 정복{" "}
                <span>
                  {mastery.masteredCount}/{mastery.totalConcepts}
                </span>
              </strong>
              <small>{masteryPercent}%</small>
            </div>
            <div
              className="mastery-mini-bar"
              role="progressbar"
              aria-valuenow={masteryPercent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="개념 정복률"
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

      <section aria-label="개념 바로 시작">
        <div className="section-heading tight">
          <div>
            <span className="eyebrow">빠른 시작</span>
            <h2>바로 시작할 개념을 고르세요</h2>
          </div>
          <button
            type="button"
            className="text-link"
            onClick={() => navigate("/learn")}
          >
            세부 설정·자료 선택 <Icon name="arrow" size={15} />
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
                onClick={() => void start(targetScenario, c.id, "guided")}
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
                    {mastered ? "정복 완료" : p.status}
                  </Badge>
                </div>
                <strong>{c.title}</strong>
                <p>{c.description}</p>
                <div className="home-concept-foot">
                  <small>
                    {p.mastery === null ? c.course : `최초 설명 ${p.mastery}%`}
                  </small>
                  <span>
                    {mastered ? "다시 복습" : "바로 시작"}{" "}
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
              <span className="eyebrow">최근 기록</span>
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
                    {getScenario(s.scenarioId).title} ·{" "}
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
