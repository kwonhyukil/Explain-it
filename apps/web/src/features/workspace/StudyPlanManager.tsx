import { useState } from "react";
import { Icon } from "../../components/Icon";
import { Badge, Button } from "../../components/UiPrimitives";
import {
  getAllConcepts,
  getAllSubjects,
  resolveConcept,
  workspaceService,
} from "../../services/workspaceService";
import type {
  LearningConcept,
  LearningSession,
  WorkspaceState,
} from "../../types";
import { buildStudySchedule } from "../studyPlan";

function defaultTargetDate(): string {
  const d = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function StudyPlanManager({
  workspace,
  sessions,
  defaultSubjectId,
  onRefresh,
  onStartConcept,
}: {
  workspace: WorkspaceState;
  sessions: LearningSession[];
  defaultSubjectId: string;
  onRefresh: () => void;
  onStartConcept: (concept: LearningConcept) => void;
}) {
  const subjects = getAllSubjects(workspace);
  const allConcepts = getAllConcepts(workspace);

  const [title, setTitle] = useState("");
  const [subjectId, setSubjectId] = useState(
    subjects.some((s) => s.id === defaultSubjectId)
      ? defaultSubjectId
      : subjects[0]?.id ?? "db",
  );
  const [targetDate, setTargetDate] = useState(defaultTargetDate);
  const [includeTargetDate, setIncludeTargetDate] = useState(true);
  const [minutesPerDay, setMinutesPerDay] = useState(30);
  const [minutesPerConcept, setMinutesPerConcept] = useState(15);
  const [selectedConceptIds, setSelectedConceptIds] = useState<string[]>([]);
  const [formError, setFormError] = useState("");
  const [optimisticDone, setOptimisticDone] = useState<Record<string, boolean>>(
    {},
  );

  const subjectConcepts = allConcepts.filter((c) => c.subjectId === subjectId);

  const handleSubjectChange = (nextId: string) => {
    setSubjectId(nextId);
    setSelectedConceptIds([]);
  };

  const toggleSelectConcept = (id: string) => {
    setSelectedConceptIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleCreate = async () => {
    setFormError("");
    try {
      const targetIds =
        selectedConceptIds.length > 0
          ? selectedConceptIds
          : subjectConcepts.slice(0, 3).map((c) => c.id);
      await workspaceService.createStudyPlanLocked({
        title:
          title.trim() ||
          `${subjects.find((s) => s.id === subjectId)?.name ?? "전공"} 시험 대비 목표`,
        subjectId,
        conceptIds: targetIds,
        targetDate,
        includeTargetDate,
        availableMinutesPerDay: minutesPerDay,
        estimatedMinutesPerConcept: minutesPerConcept,
      });
      setTitle("");
      setSelectedConceptIds([]);
      onRefresh();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "학습 목표를 등록하지 못했습니다.",
      );
    }
  };

  return (
    <div className="workspace-stack">
      <section className="surface ws-card" aria-label="새 학습 목표 등록">
        <div className="surface-head">
          <div>
            <span className="eyebrow">시험 · 목표 기반 계획</span>
            <h2>개인 학습 목표 등록</h2>
          </div>
          <Badge tone="slate">규칙 기반 일정 산정</Badge>
        </div>
        {formError && (
          <div className="global-error" role="alert">
            {formError}
          </div>
        )}
        <div className="form-grid-two">
          <label className="ws-field">
            <span>목표 이름</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="예: 중간고사 대비 트랜잭션·LangGraph 정리"
            />
          </label>
          <label className="ws-field">
            <span>학습 과목</span>
            <select
              value={subjectId}
              onChange={(e) => handleSubjectChange(e.target.value)}
            >
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="ws-field">
            <span>시험 또는 목표 날짜</span>
            <input
              type="date"
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
            />
          </label>
          <label className="ws-field">
            <span>하루 학습 가능 시간 (분)</span>
            <input
              type="number"
              min={10}
              max={360}
              step={5}
              value={minutesPerDay}
              onChange={(e) => setMinutesPerDay(Number(e.target.value) || 30)}
            />
          </label>
        </div>

        <div className="ws-field">
          <span>
            목표에 포함할 학습 개념 선택 ({selectedConceptIds.length}개 선택 ·
            미선택 시 상위 3개 자동 선택)
          </span>
          <div className="plan-concept-picker">
            {subjectConcepts.map((c) => {
              const checked = selectedConceptIds.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={checked}
                  className={`plan-concept-chip ${checked ? "selected" : ""}`}
                  onClick={() => toggleSelectConcept(c.id)}
                >
                  <Icon name={checked ? "check" : "plus"} size={13} /> {c.title}
                </button>
              );
            })}
          </div>
        </div>

        <div className="wizard-actions">
          <label className="ws-inline-number">
            <span>개념당 예상 시간(분):</span>
            <input
              type="number"
              min={5}
              max={90}
              step={5}
              value={minutesPerConcept}
              onChange={(e) =>
                setMinutesPerConcept(Number(e.target.value) || 15)
              }
            />
          </label>
          <label className="ws-inline-check">
            <input
              type="checkbox"
              checked={includeTargetDate}
              onChange={(e) => setIncludeTargetDate(e.target.checked)}
            />
            <span>목표일 당일 학습 포함</span>
          </label>
          <Button
            disabled={subjectConcepts.length === 0}
            onClick={() => void handleCreate()}
          >
            <Icon name="calendar" size={15} /> 학습 계획 등록하기
          </Button>
        </div>
        <p className="wizard-note">
          <Icon name="info" size={14} /> 일정은 목표일 이내와 하루 학습 가능 시간
          한도 안에서만 배정되며, 시간이 부족하면 미배정 개념과 조정 대안을
          별도로 안내합니다.
        </p>
      </section>

      <section className="surface ws-card" aria-label="등록된 학습 계획 목록">
        <div className="surface-head">
          <div>
            <span className="eyebrow">진행 중인 학습 계획</span>
            <h2>나의 학습 계획 ({workspace.studyPlans.length})</h2>
          </div>
        </div>

        {workspace.studyPlans.length > 0 ? (
          <div className="plan-list">
            {workspace.studyPlans.map((plan) => {
              const schedule = buildStudySchedule(plan, sessions);
              const subjName =
                subjects.find((s) => s.id === plan.subjectId)?.name ??
                plan.subjectId;
              const pct = schedule.totalConcepts
                ? Math.round(
                    (schedule.completedCount / schedule.totalConcepts) * 100,
                  )
                : 0;
              return (
                <article className="plan-card" key={plan.id}>
                  <div className="plan-card-head">
                    <div>
                      <div className="review-rec-head">
                        <strong>{plan.title}</strong>
                        <Badge tone="slate">{subjName}</Badge>
                        <Badge
                          tone={
                            plan.status === "completed"
                              ? "green"
                              : schedule.feasibilityStatus === "feasible"
                                ? "violet"
                                : "amber"
                          }
                        >
                          {plan.status === "completed"
                            ? "목표 완료"
                            : schedule.feasibilityStatus === "feasible"
                              ? `${schedule.feasibilityLabel} · D-${schedule.daysRemaining}`
                              : schedule.feasibilityLabel}
                        </Badge>
                      </div>
                      <small>
                        목표일 {plan.targetDate} (
                        {schedule.includeTargetDate
                          ? "당일 포함"
                          : "당일 제외"}
                        · 학습 가능 {schedule.availableStudyDays}일) · 하루{" "}
                        {plan.availableMinutesPerDay}분 · 필요{" "}
                        {schedule.requiredMinutes}분 / 확보{" "}
                        {schedule.availableMinutes}분
                        {schedule.shortfallMinutes > 0
                          ? ` · 부족 ${schedule.shortfallMinutes}분`
                          : ""}{" "}
                        ({schedule.estimationBasis})
                      </small>
                      {schedule.elapsedTimeHint && (
                        <small className="wizard-note">
                          {schedule.elapsedTimeHint}
                        </small>
                      )}
                    </div>
                    <Button
                      kind="ghost"
                      onClick={() => {
                        void workspaceService
                          .deleteStudyPlanLocked(plan.id)
                          .then(() => onRefresh());
                      }}
                    >
                      <Icon name="trash" size={14} /> 삭제
                    </Button>
                  </div>

                  <div className="plan-progress-row">
                    <span>
                      완료 {schedule.completedCount}/{schedule.totalConcepts}개 (
                      {pct}%)
                    </span>
                    <div className="mastery-mini-bar">
                      <i style={{ width: `${pct}%` }} />
                    </div>
                  </div>

                  <ul className="plan-checklist">
                    {plan.conceptIds.map((cid) => {
                      const c = resolveConcept(cid, workspace);
                      const toggleKey = `${plan.id}:${cid}`;
                      const done =
                        toggleKey in optimisticDone
                          ? optimisticDone[toggleKey]
                          : plan.completedConceptIds.includes(cid);
                      return (
                        <li key={cid} className={done ? "done" : ""}>
                          <label>
                            <input
                              type="checkbox"
                              checked={done}
                              onChange={() => {
                                const nextDone = !done;
                                setOptimisticDone((prev) => ({
                                  ...prev,
                                  [toggleKey]: nextDone,
                                }));
                                void workspaceService
                                  .togglePlanConceptLocked(plan.id, cid)
                                  .then(() => {
                                    onRefresh();
                                    setOptimisticDone((prev) => {
                                      const copy = { ...prev };
                                      delete copy[toggleKey];
                                      return copy;
                                    });
                                  });
                              }}
                            />
                            <span>{c.title}</span>
                          </label>
                          <button
                            type="button"
                            className="text-link"
                            onClick={() => onStartConcept(c)}
                          >
                            학습 <Icon name="arrow" size={13} />
                          </button>
                        </li>
                      );
                    })}
                  </ul>

                  {schedule.feasibilityStatus !== "feasible" &&
                    plan.status !== "completed" && (
                      <div className="pre-submit-warning stacked" role="status">
                        <Icon name="alert" size={16} />
                        <div className="warning-copy">
                          <strong>
                            {schedule.feasibilityLabel}
                            {schedule.shortfallMinutes > 0
                              ? ` (부족 ${schedule.shortfallMinutes}분 · 미배정 ${schedule.unscheduledConceptIds.length}개)`
                              : ""}
                          </strong>
                          {schedule.unscheduledConceptIds.length > 0 && (
                            <p>
                              미배정 개념:{" "}
                              {schedule.unscheduledConceptIds
                                .map((id) => resolveConcept(id, workspace).title)
                                .join(", ")}
                            </p>
                          )}
                          {schedule.alternatives.map((alt) => (
                            <p key={alt}>• {alt}</p>
                          ))}
                        </div>
                      </div>
                    )}

                  {schedule.dailySlots.length > 0 && (
                    <details className="ws-inline-details">
                      <summary>
                        목표일 이내 일별 배정 보기 ({schedule.dailySlots.length}일 ·{" "}
                        {schedule.scheduledConceptIds.length}/
                        {schedule.pendingConceptIds.length}개 개념 배정)
                      </summary>
                      <div className="daily-slot-list">
                        {schedule.dailySlots.map((slot) => (
                          <div className="daily-slot-row" key={slot.dateIso}>
                            <strong>
                              Day {slot.dayIndex} ({slot.dateIso})
                            </strong>
                            <span>
                              {slot.conceptIds
                                .map((id) => resolveConcept(id, workspace).title)
                                .join(", ")}
                            </span>
                            <small>약 {slot.estimatedMinutes}분</small>
                          </div>
                        ))}
                      </div>
                    </details>
                  )}
                </article>
              );
            })}
          </div>
        ) : (
          <p className="review-empty-inline">
            등록된 학습 계획이 없습니다. 시험 날짜와 학습할 개념을 등록하면
            하루 학습 가능 시간에 맞춰 규칙 기반 계획을 정리해 드려요.
          </p>
        )}
      </section>
    </div>
  );
}
