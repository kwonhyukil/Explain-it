import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSession, submit, updateAttemptSelfCheck } from "../scenarioEngine";
import {
  clearWorkspaceState,
  readWorkspaceState,
  workspaceService,
} from "../services/workspaceService";
import {
  buildStudySchedule,
  buildTodayStudyRecommendations,
} from "./studyPlan";

describe("StudyPlan — 개인 학습 계획 산정 및 출처 분리 오늘의 추천", () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
    });
    clearWorkspaceState();
  });

  it("목표 날짜와 하루 학습 시간을 기반으로 규칙 기반 계획을 생성하고 완료 상태를 관리한다", () => {
    const { plan } = workspaceService.createStudyPlan({
      title: "중간고사 LangGraph 정복",
      subjectId: "ai-agent",
      conceptIds: ["lg-state", "lg-fan-out", "lg-fan-in", "lg-checkpointer"],
      targetDate: "2026-12-10",
      availableMinutesPerDay: 30,
      estimatedMinutesPerConcept: 15,
    });

    const now = new Date("2026-12-06T09:00:00Z");
    const schedule = buildStudySchedule(plan, [], now);
    expect(schedule.daysRemaining).toBe(4);
    expect(schedule.totalConcepts).toBe(4);
    expect(schedule.completedCount).toBe(0);
    expect(schedule.totalEstimatedMinutes).toBe(60);
    expect(schedule.dailySlots.length).toBeGreaterThanOrEqual(2);
    expect(schedule.estimationBasis).toContain("추정치");

    // 개념 완료 토글 -> 완료 수 갱신, 모두 완료 시 status="completed"
    workspaceService.togglePlanConcept(plan.id, "lg-state");
    let updated = readWorkspaceState().studyPlans[0];
    expect(updated.completedConceptIds).toEqual(["lg-state"]);
    expect(updated.status).toBe("active");

    for (const cid of ["lg-fan-out", "lg-fan-in", "lg-checkpointer"]) {
      workspaceService.togglePlanConcept(plan.id, cid);
    }
    updated = readWorkspaceState().studyPlans[0];
    expect(updated.status).toBe("completed");
  });

  it("자기점검 '다시 확인 필요' 추천과 학습 목표 추천을 실제 AI 취약 개념과 명확히 분리한다", () => {
    workspaceService.createStudyPlan({
      title: "AI Agent 시험 대비",
      subjectId: "ai-agent",
      conceptIds: ["lg-fan-out", "lg-fan-in"],
      targetDate: "2026-12-08",
      availableMinutesPerDay: 30,
    });

    // 자기점검에서 '다시 확인 필요' 표시한 세션
    let sc = createSession("misconception", "lg-fan-out", "free", "deep");
    sc = submit(sc, "Fan-out은 여러 노드를 병렬 실행하는 패턴입니다.", 70);
    sc = updateAttemptSelfCheck(
      sc,
      sc.attempts[0].id,
      sc.attempts[0].selfCheckItems!.map((item, idx) =>
        idx === 1 ? { ...item, status: "needs_review" } : { ...item, status: "understood" },
      ),
      "Send API 부분 보충 필요",
    );
    sc = { ...sc, status: "COMPLETED" };

    const recsAll = buildTodayStudyRecommendations(
      [sc],
      readWorkspaceState(),
      new Date("2026-12-06T10:00:00Z"),
      "all",
    );

    const scRec = recsAll.find((r) => r.kind === "self_check_review");
    expect(scRec).toBeDefined();
    expect(scRec!.basisLabel).toContain("AI 분석 아님");

    const planRec = recsAll.find((r) => r.kind === "study_plan_goal");
    expect(planRec).toBeDefined();
    expect(planRec!.conceptId).toBe("lg-fan-out");

    // Live 필터에서는 자기점검 기반 추천이 AI 취약 항목으로 섞이지 않는다
    const recsLive = buildTodayStudyRecommendations(
      [sc],
      readWorkspaceState(),
      new Date("2026-12-06T10:00:00Z"),
      "live",
    );
    expect(recsLive.some((r) => r.kind === "self_check_review")).toBe(false);
  });
});
