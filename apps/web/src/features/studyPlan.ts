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

export type StudyPlanFeasibilityStatus =
  | "feasible"
  | "insufficient_time"
  | "overdue"
  | "unconfigured_time"
  | "unschedulable";

export interface StudyDaySlot {
  dayIndex: number;
  dateIso: string;
  conceptIds: string[];
  estimatedMinutes: number;
}

export interface StudyPlanSchedule {
  planId: string;
  feasibilityStatus: StudyPlanFeasibilityStatus;
  feasibilityLabel: string;
  includeTargetDate: boolean;
  daysRemaining: number;
  availableStudyDays: number;
  isOverdue: boolean;
  totalConcepts: number;
  completedCount: number;
  pendingConceptIds: string[];
  scheduledConceptIds: string[];
  unscheduledConceptIds: string[];
  /** Required study minutes = pending concepts * minutes per concept. */
  requiredMinutes: number;
  /** Alias preserved for UI/test compatibility. */
  totalEstimatedMinutes: number;
  /** Total available minutes within the allowed days up to targetDate. */
  availableMinutes: number;
  /** max(0, requiredMinutes - availableMinutes). */
  shortfallMinutes: number;
  dailySlots: StudyDaySlot[];
  alternatives: string[];
  estimationBasis: string;
  /** Optional wall-clock elapsed hint (never substituted as active focus time). */
  elapsedTimeHint?: string;
}

const FEASIBILITY_LABELS: Record<StudyPlanFeasibilityStatus, string> = {
  feasible: "목표일까지 배정 가능",
  insufficient_time: "학습 시간 부족",
  overdue: "목표일 경과",
  unconfigured_time: "학습 가능 시간 미설정",
  unschedulable: "일정 배정 불가",
};

function startOfDayUtc(date: Date): Date {
  return new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
}

export function parseStrictDateIso(yyyyMmDd: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(yyyyMmDd.trim());
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return dt;
}

function formatIsoDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Estimates minutes per concept strictly from user configuration so noisy wall-clock
 * session elapsed time (`updatedAt - startedAt`, which includes pauses and tab switches)
 * is NEVER mislabeled as verified active study time (Task 12).
 */
export function estimateConceptMinutes(
  sessions: LearningSession[],
  configuredMinutes: number,
): { minutes: number; basis: string; elapsedTimeHint?: string } {
  const safeConfigured =
    Number.isFinite(configuredMinutes) && configuredMinutes > 0
      ? Math.round(configuredMinutes)
      : 0;

  const elapsedDurations: number[] = [];
  for (const s of sessions) {
    if (s.origin === "sample" || s.status !== "COMPLETED") continue;
    const ms = new Date(s.updatedAt).getTime() - new Date(s.startedAt).getTime();
    const mins = ms / 60_000;
    if (Number.isFinite(mins) && mins >= 1 && mins <= 120) {
      elapsedDurations.push(mins);
    }
  }

  const elapsedTimeHint =
    elapsedDurations.length >= 2
      ? `참고: 완료 세션 ${elapsedDurations.length}건의 단순 경과 시간 평균은 약 ${Math.round(
          elapsedDurations.reduce((sum, v) => sum + v, 0) /
            elapsedDurations.length,
        )}분입니다(일시정지·이탈 포함 추정치로 실제 집중 학습 시간과 다를 수 있음).`
      : undefined;

  return {
    minutes: safeConfigured,
    basis: `사용자 설정 기준(개념당 ${safeConfigured}분) 규칙 기반 추정치`,
    elapsedTimeHint,
  };
}

export function buildStudySchedule(
  plan: StudyPlan,
  sessions: LearningSession[],
  now = new Date(),
): StudyPlanSchedule {
  const today = startOfDayUtc(now);
  const includeTargetDate = plan.includeTargetDate !== false;
  const target = parseStrictDateIso(plan.targetDate);
  const completedSet = new Set(plan.completedConceptIds);
  const pendingConceptIds = plan.conceptIds.filter((id) => !completedSet.has(id));
  const completedCount = plan.conceptIds.filter((id) => completedSet.has(id)).length;

  const { minutes: minsPerConcept, basis, elapsedTimeHint } =
    estimateConceptMinutes(sessions, plan.estimatedMinutesPerConcept);
  const requiredMinutes = pendingConceptIds.length * minsPerConcept;

  // Invalid target date -> unschedulable
  if (!target) {
    return {
      planId: plan.id,
      feasibilityStatus: "unschedulable",
      feasibilityLabel: FEASIBILITY_LABELS.unschedulable,
      includeTargetDate,
      daysRemaining: 0,
      availableStudyDays: 0,
      isOverdue: false,
      totalConcepts: plan.conceptIds.length,
      completedCount,
      pendingConceptIds,
      scheduledConceptIds: [],
      unscheduledConceptIds: [...pendingConceptIds],
      requiredMinutes,
      totalEstimatedMinutes: requiredMinutes,
      availableMinutes: 0,
      shortfallMinutes: requiredMinutes,
      dailySlots: [],
      alternatives: ["목표 날짜를 올바른 형식(YYYY-MM-DD)으로 다시 설정해 주세요."],
      estimationBasis: basis,
      elapsedTimeHint,
    };
  }

  const diffDays = Math.floor((target.getTime() - today.getTime()) / DAY_MS);
  const isOverdue = diffDays < 0;
  const daysRemaining = Math.max(0, diffDays);
  // Explicit target-day rule: if includeTargetDate=true, today..targetDate inclusive = diffDays + 1 days.
  // If includeTargetDate=false, today..(targetDate - 1 day) = diffDays days.
  const availableStudyDays = isOverdue
    ? 0
    : includeTargetDate
      ? diffDays + 1
      : diffDays;

  const dailyMinutes =
    Number.isFinite(plan.availableMinutesPerDay) && plan.availableMinutesPerDay > 0
      ? Math.floor(plan.availableMinutesPerDay)
      : 0;
  const availableMinutes = availableStudyDays * dailyMinutes;
  const shortfallMinutes = Math.max(0, requiredMinutes - availableMinutes);

  // No remaining concepts -> feasible & done!
  if (pendingConceptIds.length === 0) {
    return {
      planId: plan.id,
      feasibilityStatus: "feasible",
      feasibilityLabel: FEASIBILITY_LABELS.feasible,
      includeTargetDate,
      daysRemaining,
      availableStudyDays,
      isOverdue,
      totalConcepts: plan.conceptIds.length,
      completedCount,
      pendingConceptIds: [],
      scheduledConceptIds: [],
      unscheduledConceptIds: [],
      requiredMinutes: 0,
      totalEstimatedMinutes: 0,
      availableMinutes,
      shortfallMinutes: 0,
      dailySlots: [],
      alternatives: [],
      estimationBasis: basis,
      elapsedTimeHint,
    };
  }

  // Case 1: Target date already passed
  if (isOverdue || availableStudyDays <= 0) {
    const neededDays =
      dailyMinutes > 0 && minsPerConcept > 0 && dailyMinutes >= minsPerConcept
        ? Math.ceil(
            pendingConceptIds.length / Math.floor(dailyMinutes / minsPerConcept),
          )
        : 1;
    return {
      planId: plan.id,
      feasibilityStatus: "overdue",
      feasibilityLabel: FEASIBILITY_LABELS.overdue,
      includeTargetDate,
      daysRemaining: 0,
      availableStudyDays: 0,
      isOverdue: true,
      totalConcepts: plan.conceptIds.length,
      completedCount,
      pendingConceptIds,
      scheduledConceptIds: [],
      unscheduledConceptIds: [...pendingConceptIds],
      requiredMinutes,
      totalEstimatedMinutes: requiredMinutes,
      availableMinutes: 0,
      shortfallMinutes: requiredMinutes,
      dailySlots: [],
      alternatives: [
        `목표일이 지났거나 학습 가능 일수가 없습니다. 목표 날짜를 오늘로부터 최소 ${neededDays}일 이후로 연장해 주세요.`,
        "목표일 당일 학습이 가능하다면 '목표일 당일 포함' 옵션을 활성화해 보세요.",
      ],
      estimationBasis: basis,
      elapsedTimeHint,
    };
  }

  // Case 2: Daily available study time is not configured (> 0 required)
  if (dailyMinutes <= 0) {
    return {
      planId: plan.id,
      feasibilityStatus: "unconfigured_time",
      feasibilityLabel: FEASIBILITY_LABELS.unconfigured_time,
      includeTargetDate,
      daysRemaining,
      availableStudyDays,
      isOverdue: false,
      totalConcepts: plan.conceptIds.length,
      completedCount,
      pendingConceptIds,
      scheduledConceptIds: [],
      unscheduledConceptIds: [...pendingConceptIds],
      requiredMinutes,
      totalEstimatedMinutes: requiredMinutes,
      availableMinutes: 0,
      shortfallMinutes: requiredMinutes,
      dailySlots: [],
      alternatives: [
        "하루 학습 가능 시간(분)을 1분 이상으로 설정해 주세요.",
        minsPerConcept > 0
          ? `모든 미완료 개념을 마치려면 하루 최소 ${Math.ceil(requiredMinutes / availableStudyDays)}분이 필요합니다.`
          : "개념당 예상 시간을 설정해 주세요.",
      ],
      estimationBasis: basis,
      elapsedTimeHint,
    };
  }

  // Case 3: Invalid per-concept time or single concept exceeds daily limit -> unschedulable (NEVER force-assign!)
  if (minsPerConcept <= 0 || minsPerConcept > dailyMinutes) {
    return {
      planId: plan.id,
      feasibilityStatus: "unschedulable",
      feasibilityLabel: FEASIBILITY_LABELS.unschedulable,
      includeTargetDate,
      daysRemaining,
      availableStudyDays,
      isOverdue: false,
      totalConcepts: plan.conceptIds.length,
      completedCount,
      pendingConceptIds,
      scheduledConceptIds: [],
      unscheduledConceptIds: [...pendingConceptIds],
      requiredMinutes,
      totalEstimatedMinutes: requiredMinutes,
      availableMinutes,
      shortfallMinutes: Math.max(shortfallMinutes, requiredMinutes),
      dailySlots: [],
      alternatives: [
        `개념 1개당 예상 시간(${minsPerConcept}분)이 하루 학습 가능 시간(${dailyMinutes}분)보다 깁니다. 하루 학습 시간을 최소 ${minsPerConcept}분 이상으로 늘리거나, 개념을 더 작은 학습 단위로 나누어 등록해 주세요.`,
      ],
      estimationBasis: basis,
      elapsedTimeHint,
    };
  }

  // Strictly schedule ONLY within [today, targetDate] and NEVER exceed dailyMinutes!
  const maxConceptsPerDay = Math.floor(dailyMinutes / minsPerConcept);
  const dailySlots: StudyDaySlot[] = [];
  const scheduledConceptIds: string[] = [];

  let cursor = 0;
  for (let day = 0; day < availableStudyDays && cursor < pendingConceptIds.length; day++) {
    const remainingItems = pendingConceptIds.length - cursor;
    const remainingDays = availableStudyDays - day;
    const countToday = Math.min(
      maxConceptsPerDay,
      Math.ceil(remainingItems / remainingDays),
    );
    if (countToday <= 0) break;
    const slice = pendingConceptIds.slice(cursor, cursor + countToday);
    cursor += slice.length;
    scheduledConceptIds.push(...slice);

    const slotDate = new Date(today.getTime() + day * DAY_MS);
    dailySlots.push({
      dayIndex: day + 1,
      dateIso: formatIsoDate(slotDate),
      conceptIds: slice,
      estimatedMinutes: slice.length * minsPerConcept,
    });
  }

  const unscheduledConceptIds = pendingConceptIds.slice(cursor);
  const effectiveShortfall = Math.max(
    shortfallMinutes,
    unscheduledConceptIds.length * minsPerConcept,
  );
  const feasibilityStatus: StudyPlanFeasibilityStatus =
    unscheduledConceptIds.length > 0 ? "insufficient_time" : "feasible";

  const alternatives: string[] = [];
  if (feasibilityStatus === "insufficient_time") {
    const neededDailyMinutes = Math.ceil(requiredMinutes / availableStudyDays);
    const neededTotalDays = Math.ceil(pendingConceptIds.length / maxConceptsPerDay);
    const extraDays = Math.max(1, neededTotalDays - availableStudyDays);
    alternatives.push(
      `하루 학습 시간을 ${dailyMinutes}분에서 최소 ${neededDailyMinutes}분으로 늘리면 목표일까지 모두 배정할 수 있습니다.`,
    );
    alternatives.push(
      `현재 시간(${dailyMinutes}분/일 · ${availableStudyDays}일)으로는 최대 ${scheduledConceptIds.length}개 개념까지 배정 가능합니다. 핵심 개념 위주로 목표 범위를 줄여 보세요.`,
    );
    alternatives.push(
      `현재 페이스를 유지하려면 목표 날짜를 최소 ${extraDays}일 연장해야 합니다.`,
    );
  }

  return {
    planId: plan.id,
    feasibilityStatus,
    feasibilityLabel: FEASIBILITY_LABELS[feasibilityStatus],
    includeTargetDate,
    daysRemaining,
    availableStudyDays,
    isOverdue: false,
    totalConcepts: plan.conceptIds.length,
    completedCount,
    pendingConceptIds,
    scheduledConceptIds,
    unscheduledConceptIds,
    requiredMinutes,
    totalEstimatedMinutes: requiredMinutes,
    availableMinutes,
    shortfallMinutes: effectiveShortfall,
    dailySlots,
    alternatives,
    estimationBasis: basis,
    elapsedTimeHint,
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

export interface SelfCheckCriterionStateRecord {
  conceptId: string;
  questionId: string;
  rubricScope: import("../types").RubricScope;
  criterionId: string;
  criterionVersion: string;
  title: string;
  status: import("../types").SelfCheckStatus;
  attemptId: string;
  sessionId: string;
  evaluationSource: "self_check";
  submittedAt: string;
  legacyDefaultUncertain?: boolean;
  skipped?: boolean;
}

/**
 * FIX-06: Tracks self-check review state per criterion `(questionId, rubricScope, criterionId, criterionVersion)`
 * instead of overwriting the entire concept with only the latest self-check attempt.
 * Passing `quick_check` NEVER erases an unresolved `full_explanation` criterion unless an explicit mapping exists!
 */
export function computeSelfCheckCriterionStates(
  sessions: LearningSession[],
  conceptId: string,
  explicitCriterionMapping?: Record<string, string>,
): Map<string, SelfCheckCriterionStateRecord> {
  const entries: {
    session: LearningSession;
    attempt: import("../types").Attempt;
    order: number;
  }[] = [];
  let order = 0;

  for (const session of sessions) {
    if (session.origin === "sample" || session.conceptId !== conceptId) continue;
    for (const attempt of session.attempts) {
      if (!isSelfCheckAttempt(attempt) || !attempt.selfCheckItems?.length) {
        continue;
      }
      entries.push({ session, attempt, order: order++ });
    }
  }

  entries.sort(
    (a, b) =>
      a.attempt.submittedAt.localeCompare(b.attempt.submittedAt) ||
      a.attempt.stepIndex - b.attempt.stepIndex ||
      (a.attempt.round ?? 0) - (b.attempt.round ?? 0) ||
      a.order - b.order,
  );

  const states = new Map<string, SelfCheckCriterionStateRecord>();

  for (const { session, attempt } of entries) {
    const questionId =
      attempt.questionId ??
      attempt.questionSnapshot?.questionId ??
      `${conceptId}-${attempt.rubricScope ?? "full_explanation"}`;
    const rubricScope =
      attempt.rubricScope ??
      attempt.questionSnapshot?.rubricScope ??
      "full_explanation";
    const defaultVersion =
      attempt.questionSnapshot?.criteriaVersion ??
      attempt.questionSnapshot?.rubricVersion ??
      "v1";

    for (const item of attempt.selfCheckItems ?? []) {
      const criterionVersion = item.version ?? defaultVersion;
      const mappedCanonical = explicitCriterionMapping?.[item.criterionId];
      // Only unify across different question/scope IDs when an explicit mapping exists!
      const stateKey = mappedCanonical
        ? `mapped::${mappedCanonical}`
        : `${questionId}::${rubricScope}::${item.criterionId}::${criterionVersion}`;

      states.set(stateKey, {
        conceptId,
        questionId,
        rubricScope,
        criterionId: item.criterionId,
        criterionVersion,
        title: item.title.split(" — ")[0],
        status: item.status,
        attemptId: attempt.id,
        sessionId: session.id,
        evaluationSource: "self_check",
        submittedAt: attempt.submittedAt,
        legacyDefaultUncertain: item.legacyDefaultUncertain,
        skipped: Boolean(attempt.selfCheckSkipped) || item.status === "unchecked",
      });
    }
  }

  return states;
}

/**
 * Unified rule-based Today's Study Recommendation Engine (Task 12, Task 13 & v3.5 FIX-06).
 * Strict provenance separation:
 * - Unfinished sessions
 * - Live AI verified weaknesses & due reviews
 * - Per-criterion self-check flagged `needs_review`, `partial`, legacy unverified `partial`, or explicitly skipped/incomplete checks
 *   (STRICTLY labeled as self-check, NEVER AI misconception!)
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
      kind:
        rec.source === "live" || rec.source === "local_ai"
          ? "live_review"
          : "mock_review",
      basisLabel:
        rec.source === "live"
          ? "실제 AI 기준"
          : rec.source === "local_ai"
            ? "로컬 AI 기준"
            : "체험용 복습",
      conceptId: rec.conceptId,
      conceptTitle: c.title,
      subjectName: c.course,
      reasonText: rec.reasonText,
      priority:
        rec.source === "live" || rec.source === "local_ai"
          ? rec.priority + 20
          : rec.priority - 20,
      review: rec,
      scenarioId: rec.scenarioId,
    });
  }

  // 3. Per-criterion Self-check review recommendations (FIX-06) — NEVER labeled as AI weakness!
  if (filter !== "live" && filter !== "local_ai" && filter !== "sample") {
    const selfCheckConceptIds = new Set<string>();
    for (const s of sessions) {
      if (s.origin === "sample") continue;
      if (s.attempts.some((a) => isSelfCheckAttempt(a) && a.selfCheckItems?.length)) {
        selfCheckConceptIds.add(s.conceptId);
      }
    }

    for (const conceptId of selfCheckConceptIds) {
      const criterionStates = computeSelfCheckCriterionStates(sessions, conceptId);
      const records = [...criterionStates.values()];
      const needsReview = records.filter((r) => r.status === "needs_review");
      const partials = records.filter(
        (r) => r.status === "partial" && !r.legacyDefaultUncertain,
      );
      const incompleteSkipped = records.filter(
        (r) => r.skipped || r.status === "unchecked",
      );
      const legacyUncertain = records.filter((r) => r.legacyDefaultUncertain);

      let reasonText = "";
      let priority = 68;
      if (needsReview.length > 0) {
        reasonText = `자기점검에서 '다시 확인 필요'로 표시한 항목(${needsReview[0].title}${needsReview.length > 1 ? ` 외 ${needsReview.length - 1}개` : ""})이 있어요.`;
        priority = 74;
      } else if (partials.length > 0) {
        reasonText = `자기점검에서 '일부 보완 필요'로 표시한 항목(${partials[0].title}${partials.length > 1 ? ` 외 ${partials.length - 1}개` : ""})을 다시 정리해 보세요.`;
        priority = 70;
      } else if (incompleteSkipped.length > 0) {
        reasonText =
          "자기점검을 건너뛰거나 미선택으로 남긴 항목이 있어요. 항목별 이해도를 직접 점검해 보세요.";
        priority = 66;
      } else if (legacyUncertain.length > 0) {
        reasonText =
          "이전 버전 기본값으로 저장된 자기점검 기록이 있어요. 현재 이해도를 다시 확인해 보세요.";
        priority = 64;
      } else {
        continue;
      }

      const c = resolveConcept(conceptId, ws);
      results.push({
        id: `selfcheck-${conceptId}`,
        kind: "self_check_review",
        basisLabel: "자기점검 기반 (AI 분석 아님)",
        conceptId,
        conceptTitle: c.title,
        subjectName: c.course,
        reasonText,
        priority,
        scenarioId: "misconception",
      });
    }
  }

  // 4. Active user study plans (pending concepts ordered by nearest deadline)
  const activePlans = ws.studyPlans
    .filter((p) => p.status === "active")
    .sort((a, b) => a.targetDate.localeCompare(b.targetDate));

  for (const plan of activePlans) {
    const schedule = buildStudySchedule(plan, sessions, now);
    const nextConceptId =
      schedule.scheduledConceptIds[0] ?? schedule.pendingConceptIds[0];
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
    const shortfallNote =
      schedule.feasibilityStatus === "insufficient_time"
        ? ` (시간 ${schedule.shortfallMinutes}분 부족 · 미배정 ${schedule.unscheduledConceptIds.length}개)`
        : schedule.feasibilityStatus !== "feasible"
          ? ` (${schedule.feasibilityLabel})`
          : "";
    results.push({
      id: `plan-${plan.id}-${nextConceptId}`,
      kind: "study_plan_goal",
      basisLabel: `학습 계획 · ${dDayText}`,
      conceptId: nextConceptId,
      conceptTitle: c.title,
      subjectName: subj?.name ?? c.course,
      reasonText: `'${plan.title}' 목표 중 미완료 개념(${schedule.completedCount}/${schedule.totalConcepts} 완료)입니다.${shortfallNote}`,
      priority: schedule.daysRemaining <= 3 ? 88 : 62,
      planId: plan.id,
      scenarioId: "misconception",
    });
  }

  return results.sort((a, b) => b.priority - a.priority);
}
