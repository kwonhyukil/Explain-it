import {
  getAllConcepts,
  getSubjectById,
  resolveConcept,
} from "../services/workspaceService";
import type {
  DataFilter,
  LearningSession,
  ScenarioId,
  StudyPlan,
  WorkspaceState,
} from "../types";
import { isSelfCheckAttempt } from "./evaluationSource";
import {
  buildReviewRecommendations,
  type ReviewRecommendation,
} from "./review";

const DAY_MS = 24 * 60 * 60 * 1000;

export interface StudyDaySlot {
  dayIndex: number;
  dateIso: string;
  conceptIds: string[];
  estimatedMinutes: number;
}

export interface StudyPlanSchedule {
  planId: string;
  daysRemaining: number;
  isOverdue: boolean;
  totalConcepts: number;
  completedCount: number;
  pendingConceptIds: string[];
  totalEstimatedMinutes: number;
  dailySlots: StudyDaySlot[];
  estimationBasis: string;
}

function startOfDayUtc(date: Date): Date {
  return new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
}

function parseDateIso(yyyyMmDd: string): Date {
  const [y, m, d] = yyyyMmDd.split("-").map(Number);
  if (!y || !m || !d) return startOfDayUtc(new Date());
  return new Date(Date.UTC(y, m - 1, d));
}

function formatIsoDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Estimates average study minutes per concept from actual completed session durations when available,
 * otherwise uses the user's configured estimate (NEVER invents hidden measurements).
 */
export function estimateConceptMinutes(
  sessions: LearningSession[],
  configuredMinutes: number,
): { minutes: number; basis: string } {
  const completedDurations: number[] = [];
  for (const s of sessions) {
    if (s.origin === "sample" || s.status !== "COMPLETED") continue;
    const ms = new Date(s.updatedAt).getTime() - new Date(s.startedAt).getTime();
    const mins = ms / 60_000;
    if (Number.isFinite(mins) && mins >= 1 && mins <= 120) {
      completedDurations.push(mins);
    }
  }
  if (completedDurations.length >= 2) {
    const avg = Math.round(
      completedDurations.reduce((sum, v) => sum + v, 0) /
        completedDurations.length,
    );
    return {
      minutes: Math.max(5, avg),
      basis: `실제 완료 학습 기록 ${completedDurations.length}건 평균(약 ${Math.max(5, avg)}분/개념) 기반 추정치`,
    };
  }
  return {
    minutes: configuredMinutes,
    basis: `사용자 설정 기준(개념당 ${configuredMinutes}분) 규칙 기반 추정치`,
  };
}

export function buildStudySchedule(
  plan: StudyPlan,
  sessions: LearningSession[],
  now = new Date(),
): StudyPlanSchedule {
  const today = startOfDayUtc(now);
  const target = parseDateIso(plan.targetDate);
  const diffDays = Math.ceil((target.getTime() - today.getTime()) / DAY_MS);
  const isOverdue = diffDays < 0;
  const daysRemaining = Math.max(0, diffDays);

  const completedSet = new Set(plan.completedConceptIds);
  const pendingConceptIds = plan.conceptIds.filter((id) => !completedSet.has(id));

  const { minutes: minsPerConcept, basis } = estimateConceptMinutes(
    sessions,
    plan.estimatedMinutesPerConcept,
  );
  const totalEstimatedMinutes = pendingConceptIds.length * minsPerConcept;

  const maxConceptsPerDay = Math.max(
    1,
    Math.floor(plan.availableMinutesPerDay / Math.max(5, minsPerConcept)),
  );
  const effectiveDays = Math.max(1, daysRemaining || 1);
  const dailySlots: StudyDaySlot[] = [];

  if (pendingConceptIds.length > 0) {
    let cursor = 0;
    let day = 0;
    while (cursor < pendingConceptIds.length && day < Math.max(effectiveDays, 14)) {
      const remainingItems = pendingConceptIds.length - cursor;
      const remainingDays = Math.max(1, effectiveDays - day);
      const countToday = Math.min(
        maxConceptsPerDay,
        Math.ceil(remainingItems / remainingDays),
      );
      const slice = pendingConceptIds.slice(cursor, cursor + countToday);
      cursor += slice.length;
      const slotDate = new Date(today.getTime() + day * DAY_MS);
      dailySlots.push({
        dayIndex: day + 1,
        dateIso: formatIsoDate(slotDate),
        conceptIds: slice,
        estimatedMinutes: slice.length * minsPerConcept,
      });
      day += 1;
    }
  }

  return {
    planId: plan.id,
    daysRemaining,
    isOverdue,
    totalConcepts: plan.conceptIds.length,
    completedCount: plan.completedConceptIds.filter((id) =>
      plan.conceptIds.includes(id),
    ).length,
    pendingConceptIds,
    totalEstimatedMinutes,
    dailySlots,
    estimationBasis: basis,
  };
}

export type TodayRecommendationKind =
  | "unfinished_session"
  | "live_review"
  | "self_check_review"
  | "study_plan_goal"
  | "mock_review";

export interface TodayRecommendation {
  id: string;
  kind: TodayRecommendationKind;
  basisLabel: string;
  conceptId: string;
  conceptTitle: string;
  subjectName: string;
  reasonText: string;
  priority: number;
  sessionId?: string;
  review?: ReviewRecommendation;
  planId?: string;
  scenarioId: ScenarioId;
}

/**
 * Unified rule-based Today's Study Recommendation Engine (Spec 10.2).
 * Strict provenance separation:
 * - Unfinished sessions
 * - Live AI verified weaknesses & due reviews
 * - Self-check flagged "needs_review" concepts (explicitly labeled as self-check, NEVER AI weakness!)
 * - Active user study plan goals
 * - Mock experience reviews (separated!)
 */
export function buildTodayStudyRecommendations(
  sessions: LearningSession[],
  ws: WorkspaceState,
  now = new Date(),
  filter: DataFilter = "all",
): TodayRecommendation[] {
  const results: TodayRecommendation[] = [];
  const concepts = getAllConcepts(ws);

  // 1. Unfinished sessions (highest priority)
  const unfinished = sessions.filter(
    (s) =>
      s.origin !== "sample" &&
      (s.status === "PAUSED" ||
        s.status === "WAITING_INPUT" ||
        s.status === "SHOWING_RESULT"),
  );
  for (const s of unfinished.slice(0, 2)) {
    const c = resolveConcept(s.conceptId, ws, {
      title: s.conceptTitleSnapshot,
      course: s.subjectTitleSnapshot,
      subjectId: s.subjectId,
    });
    results.push({
      id: `unfinished-${s.id}`,
      kind: "unfinished_session",
      basisLabel: "미완료 학습",
      conceptId: s.conceptId,
      conceptTitle: c.title,
      subjectName: c.course,
      reasonText: "진행하던 학습이 보관되어 있어요. 이어서 마무리해 보세요.",
      priority: 150,
      sessionId: s.id,
      scenarioId: s.scenarioId,
    });
  }

  // 2. Existing rule-based review recommendations (strictly separated live vs mock_experience)
  const reviews = buildReviewRecommendations(sessions, now, filter);
  for (const rec of reviews) {
    const c = resolveConcept(rec.conceptId, ws);
    results.push({
      id: `review-${rec.conceptId}-${rec.source}`,
      kind: rec.source === "live" ? "live_review" : "mock_review",
      basisLabel: rec.source === "live" ? "실제 AI 기준" : "체험용 복습",
      conceptId: rec.conceptId,
      conceptTitle: c.title,
      subjectName: c.course,
      reasonText: rec.reasonText,
      priority: rec.source === "live" ? rec.priority + 20 : rec.priority - 20,
      review: rec,
      scenarioId: rec.scenarioId,
    });
  }

  // 3. Self-check flagged needs_review (STRICTLY separated from AI weakness!)
  if (filter !== "live" && filter !== "sample") {
    const latestSelfCheckByConcept = new Map<
      string,
      { submittedAt: string; needsReviewTitles: string[]; sessionId: string }
    >();
    for (const s of sessions) {
      if (s.origin === "sample") continue;
      for (const a of s.attempts) {
        if (!isSelfCheckAttempt(a) || !a.selfCheckItems?.length) continue;
        const prev = latestSelfCheckByConcept.get(s.conceptId);
        if (!prev || a.submittedAt.localeCompare(prev.submittedAt) > 0) {
          latestSelfCheckByConcept.set(s.conceptId, {
            submittedAt: a.submittedAt,
            needsReviewTitles: a.selfCheckItems
              .filter((item) => item.status === "needs_review")
              .map((item) => item.title.split(" — ")[0]),
            sessionId: s.id,
          });
        }
      }
    }

    for (const [conceptId, info] of latestSelfCheckByConcept.entries()) {
      if (info.needsReviewTitles.length === 0) continue;
      const c = resolveConcept(conceptId, ws);
      results.push({
        id: `selfcheck-${conceptId}`,
        kind: "self_check_review",
        basisLabel: "자기점검 기반 (AI 분석 아님)",
        conceptId,
        conceptTitle: c.title,
        subjectName: c.course,
        reasonText: `자기점검에서 '다시 확인 필요'로 표시한 항목(${info.needsReviewTitles[0]})이 있어요.`,
        priority: 72,
        scenarioId: "misconception",
      });
    }
  }

  // 4. Active user study plans (pending unverified concepts ordered by nearest deadline)
  const activePlans = ws.studyPlans
    .filter((p) => p.status === "active")
    .sort((a, b) => a.targetDate.localeCompare(b.targetDate));

  for (const plan of activePlans) {
    const schedule = buildStudySchedule(plan, sessions, now);
    const nextConceptId = schedule.pendingConceptIds[0];
    if (!nextConceptId) continue;
    const c =
      concepts.find((item) => item.id === nextConceptId) ??
      resolveConcept(nextConceptId, ws);
    const subj = getSubjectById(plan.subjectId, ws);
    const dDayText = schedule.isOverdue
      ? "목표일 경과"
      : schedule.daysRemaining === 0
        ? "오늘 마감"
        : `D-${schedule.daysRemaining}`;
    results.push({
      id: `plan-${plan.id}-${nextConceptId}`,
      kind: "study_plan_goal",
      basisLabel: `학습 계획 · ${dDayText}`,
      conceptId: nextConceptId,
      conceptTitle: c.title,
      subjectName: subj?.name ?? c.course,
      reasonText: `'${plan.title}' 목표 중 미완료 개념(${schedule.completedCount}/${schedule.totalConcepts} 완료)입니다.`,
      priority: schedule.daysRemaining <= 3 ? 88 : 62,
      planId: plan.id,
      scenarioId: "misconception",
    });
  }

  return results.sort((a, b) => b.priority - a.priority);
}
