import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  expandedConcepts,
  getCuratedQuestionForScope,
} from "./data/expandedContent";
import { buildReviewRecommendations } from "./features/review";
import {
  buildStudySchedule,
  buildTodayStudyRecommendations,
} from "./features/studyPlan";
import {
  advance,
  createSession,
  currentStep,
  resolveNextTransition,
  submit,
  updateAttemptSelfCheck,
} from "./scenarioEngine";
import {
  clearWorkspaceState,
  readWorkspaceState,
  workspaceService,
} from "./services/workspaceService";
import { clearState, readState } from "./storage";
import type { StudyPlan } from "./types";

describe("v3.1 Phase 5 — Study Plan Realism, Self-Check Flow & Per-Question Criteria (LEARN-04 ~ LEARN-12)", () => {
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
    clearState();
    clearWorkspaceState();
  });

  it("LEARN-04: 신규 28개 확장 개념의 빠른 확인·전체 설명·응용 질문이 서로 다른 전용 자기점검 기준과 rubricId를 사용한다", () => {
    expect(expandedConcepts).toHaveLength(28);
    for (const concept of expandedConcepts) {
      const quick = getCuratedQuestionForScope(concept.id, "quick_check")!;
      const explain = getCuratedQuestionForScope(concept.id, "full_explanation")!;
      const transfer = getCuratedQuestionForScope(concept.id, "transfer")!;

      expect(quick).toBeDefined();
      expect(explain).toBeDefined();
      expect(transfer).toBeDefined();

      // Distinct rubricIds & versions per scope
      expect(quick.rubricId).not.toBe(explain.rubricId);
      expect(transfer.rubricId).not.toBe(explain.rubricId);
      expect(quick.selfCheckCriteria?.length).toBeGreaterThanOrEqual(2);
      expect(explain.selfCheckCriteria?.length).toBeGreaterThanOrEqual(3);
      expect(transfer.selfCheckCriteria?.length).toBeGreaterThanOrEqual(3);

      // Quick check criteria IDs are dedicated (not copied full_explanation IDs)
      const explainIds = new Set(explain.selfCheckCriteria!.map((c) => c.id));
      for (const qc of quick.selfCheckCriteria!) {
        expect(qc.questionId).toBe(quick.id);
        expect(explainIds.has(qc.id)).toBe(false);
      }
      for (const tc of transfer.selfCheckCriteria!) {
        expect(tc.questionId).toBe(transfer.id);
        expect(explainIds.has(tc.id)).toBe(false);
      }
    }
  });

  it("LEARN-05: 자기점검 초기 상태는 unchecked이며 미선택 상태로 통과·진행할 수 없고 건너뛰기 시 미완료 기록으로 저장된다", () => {
    let session = createSession("misconception", "lg-reducer", "free", "deep");
    session = submit(
      session,
      "Reducer는 여러 Node가 같은 State 키를 업데이트할 때 값을 병합하는 함수입니다.",
      75,
    );

    const attempt = session.attempts[0];
    expect(attempt.selfCheckItems?.length).toBeGreaterThan(0);
    expect(attempt.selfCheckItems!.every((i) => i.status === "unchecked")).toBe(
      true,
    );
    expect(attempt.selfCheckCompleted).toBe(false);

    // Unchecked required items -> AWAIT_SELF_CHECK & advance throws!
    const next = resolveNextTransition(session);
    expect(next.kind).toBe("AWAIT_SELF_CHECK");
    expect(next.uncheckedRequiredCount).toBeGreaterThan(0);
    expect(() => advance(session)).toThrow(/필수 자기점검/);

    // Explicit skip saves incomplete status (never understood/passed!)
    const skipped = advance(session, { skipSelfCheck: true });
    expect(skipped.attempts[0].selfCheckSkipped).toBe(true);
    expect(skipped.attempts[0].selfCheckCompleted).toBe(false);
  });

  it("LEARN-06: 자기점검에서 partial(일부 보완 필요)을 선택하면 needs_review와 동일하게 교정(REVISE) 단계로 진입한다", () => {
    let session = createSession("misconception", "lg-reducer", "free", "deep");
    session = submit(
      session,
      "Reducer는 상태를 병합하지만 충돌 조건은 잘 모르겠습니다.",
      60,
    );

    const items = session.attempts[0].selfCheckItems!;
    session = updateAttemptSelfCheck(
      session,
      session.attempts[0].id,
      items.map((item, idx) => ({
        ...item,
        status: idx === 0 ? "partial" : "understood",
      })),
    );
    expect(session.attempts[0].selfCheckCompleted).toBe(true);

    const transition = resolveNextTransition(session);
    expect(transition.kind).toBe("ADVANCE");
    expect(transition.nextPhase).toBe("REVISE");

    const revised = advance(session);
    expect(currentStep(revised)?.phase).toBe("REVISE");
  });

  it("LEARN-07: partial·needs_review·미완료 자기점검은 자기점검 복습 추천에만 반영되고 실제 AI 오개념/복습에는 섞이지 않는다", () => {
    let sPartial = createSession("misconception", "lg-state", "free", "deep");
    sPartial = submit(sPartial, "State는 그래프 실행 중 공유되는 상태 스키마입니다.", 70);
    sPartial = updateAttemptSelfCheck(
      sPartial,
      sPartial.attempts[0].id,
      sPartial.attempts[0].selfCheckItems!.map((item, idx) => ({
        ...item,
        status: idx === 0 ? "partial" : "understood",
      })),
    );
    sPartial = { ...sPartial, status: "COMPLETED" };

    let sSkipped = createSession("misconception", "lg-node", "free", "quick_check");
    sSkipped = submit(sSkipped, "Node는 상태를 받아 업데이트를 반환하는 함수입니다.", 60);
    sSkipped = advance(sSkipped, { skipSelfCheck: true });
    expect(sSkipped.status).toBe("COMPLETED");

    const recsAll = buildTodayStudyRecommendations(
      [sPartial, sSkipped],
      readWorkspaceState(),
      new Date("2026-12-06T12:00:00Z"),
      "all",
    );
    const scRecs = recsAll.filter((r) => r.kind === "self_check_review");
    expect(scRecs.map((r) => r.conceptId).sort()).toEqual(["lg-node", "lg-state"]);
    for (const r of scRecs) {
      expect(r.basisLabel).toContain("AI 분석 아님");
    }

    // Must NOT leak into Live AI review recommendations!
    expect(
      buildReviewRecommendations(
        [sPartial, sSkipped],
        new Date("2026-12-06T12:00:00Z"),
        "live",
      ),
    ).toHaveLength(0);
    expect(
      buildTodayStudyRecommendations(
        [sPartial, sSkipped],
        readWorkspaceState(),
        new Date("2026-12-06T12:00:00Z"),
        "live",
      ).some((r) => r.kind === "self_check_review"),
    ).toBe(false);
  });

  it("LEARN-08 ~ LEARN-10: 학습 계획은 목표일 이후 배정·일일 시간 초과를 금지하고 부족 시간 및 미배정 개념을 정확히 산출한다", () => {
    const now = new Date("2026-12-06T09:00:00Z");

    // Task 12 exact numerical example: 20 concepts * 15m = 300m, 3 days * 60m = 180m -> shortfall 120m, 12 scheduled, 8 unscheduled
    const planShort: StudyPlan = {
      id: "plan-short",
      title: "시험 대비 20개념",
      subjectId: "ai-agent",
      conceptIds: Array.from({ length: 20 }, (_, i) => `c-${i + 1}`),
      targetDate: "2026-12-08", // Dec 6, 7, 8 inclusive = 3 days
      includeTargetDate: true,
      availableMinutesPerDay: 60,
      estimatedMinutesPerConcept: 15,
      completedConceptIds: [],
      status: "active",
      createdAt: "2026-12-06T00:00:00Z",
      updatedAt: "2026-12-06T00:00:00Z",
    };

    const schedShort = buildStudySchedule(planShort, [], now);
    expect(schedShort.feasibilityStatus).toBe("insufficient_time");
    expect(schedShort.availableStudyDays).toBe(3);
    expect(schedShort.requiredMinutes).toBe(300);
    expect(schedShort.availableMinutes).toBe(180);
    expect(schedShort.shortfallMinutes).toBe(120);
    expect(schedShort.scheduledConceptIds).toHaveLength(12);
    expect(schedShort.unscheduledConceptIds).toHaveLength(8);
    expect(schedShort.alternatives.length).toBeGreaterThanOrEqual(2);
    // Never schedule after targetDate and never exceed daily limit!
    for (const slot of schedShort.dailySlots) {
      expect(slot.dateIso <= planShort.targetDate).toBe(true);
      expect(slot.estimatedMinutes <= planShort.availableMinutesPerDay).toBe(true);
    }

    // Overdue target date -> 0 slots, status "overdue"
    const schedOverdue = buildStudySchedule(
      { ...planShort, targetDate: "2026-12-05" },
      [],
      now,
    );
    expect(schedOverdue.feasibilityStatus).toBe("overdue");
    expect(schedOverdue.dailySlots).toHaveLength(0);
    expect(schedOverdue.unscheduledConceptIds).toHaveLength(20);

    // Unconfigured daily time (0 min) -> "unconfigured_time", 0 slots
    const schedUnconf = buildStudySchedule(
      { ...planShort, availableMinutesPerDay: 0 },
      [],
      now,
    );
    expect(schedUnconf.feasibilityStatus).toBe("unconfigured_time");
    expect(schedUnconf.dailySlots).toHaveLength(0);

    // Single concept (45m) longer than daily limit (30m) -> "unschedulable", NEVER force-assigned!
    const schedTooBig = buildStudySchedule(
      {
        ...planShort,
        conceptIds: ["c-1", "c-2"],
        availableMinutesPerDay: 30,
        estimatedMinutesPerConcept: 45,
      },
      [],
      now,
    );
    expect(schedTooBig.feasibilityStatus).toBe("unschedulable");
    expect(schedTooBig.dailySlots).toHaveLength(0);
    expect(schedTooBig.unscheduledConceptIds).toEqual(["c-1", "c-2"]);
  });

  it("LEARN-11: 기존 v4 자기점검의 기본 partial 기록을 이해 완료나 AI 취약으로 임의 승격하지 않고 보수적으로 마이그레이션한다", () => {
    const legacyV4 = {
      version: 4,
      activeSessionId: null,
      selectedScenarioId: "misconception",
      selectedConceptId: "lg-state",
      sessions: [
        {
          id: "legacy-sc-session",
          scenarioId: "misconception",
          conceptId: "lg-state",
          sessionEvaluationMode: "self_check",
          learningMode: "deep",
          stepIndex: 0,
          status: "COMPLETED",
          hintLevel: 0,
          draft: "",
          selfScore: 70,
          mode: "free",
          origin: "user",
          startedAt: "2026-12-01T10:00:00.000Z",
          updatedAt: "2026-12-01T10:10:00.000Z",
          attempts: [
            {
              id: "legacy-sc-att-1",
              stepIndex: 0,
              phase: "EXPLAIN",
              question: "State의 역할을 설명해 주세요.",
              answer: "그래프 실행 중 공유되는 상태입니다.",
              evaluatedAnswer: "그래프 실행 중 공유되는 상태입니다.",
              isSampleAnswer: false,
              evaluationSource: "self_check",
              verificationStatus: "self_checked",
              selfScore: 70,
              assisted: false,
              submittedAt: "2026-12-01T10:05:00.000Z",
              selfCheckItems: [
                {
                  criterionId: "ST-C1",
                  title: "State 스키마 정의",
                  status: "partial",
                },
                {
                  criterionId: "ST-C2",
                  title: "노드 간 전달",
                  status: "understood",
                },
              ],
              selfCheckNote: "기존 메모 보존 확인",
              userEvaluation: null,
              evaluation: null,
            },
          ],
        },
      ],
    };

    store.set("explain-it-demo-v1", JSON.stringify(legacyV4));
    const migrated = readState();
    expect(migrated.version).toBe(5);

    const att = migrated.sessions[0].attempts[0];
    expect(att.answer).toBe("그래프 실행 중 공유되는 상태입니다.");
    expect(att.selfCheckNote).toBe("기존 메모 보존 확인");
    expect(att.evaluationSource).toBe("self_check");
    expect(att.userEvaluation).toBeNull();
    // Legacy `partial` is flagged `legacyDefaultUncertain: true` (NOT promoted to understood!)
    expect(att.selfCheckItems![0].status).toBe("partial");
    expect(att.selfCheckItems![0].legacyDefaultUncertain).toBe(true);
    expect(att.selfCheckItems![1].status).toBe("understood");
    expect(att.selfCheckItems![1].legacyDefaultUncertain).toBe(false);
    expect(att.selfCheckCompleted).toBe(false);

    // Idempotent second read produces identical result
    store.set("explain-it-demo-v1", JSON.stringify(migrated));
    const migratedAgain = readState();
    expect(migratedAgain.sessions[0].attempts[0].selfCheckItems).toEqual(
      att.selfCheckItems,
    );
  });

  it("LEARN-12: 사용자 정의 질문과 자기점검 기준을 나중에 수정해도 기존 Attempt의 질문·범위·기준 스냅샷은 변하지 않는다", () => {
    const { concept } = workspaceService.createConcept({
      subjectId: "ai-agent",
      title: "LangGraph 병렬 Reducer",
    });

    const { question: customQ } = workspaceService.createCustomQuestion({
      conceptId: concept.id,
      scope: "full_explanation",
      question:
        "LangGraph에서 여러 Node가 병렬로 동일한 State 키를 업데이트할 때 Reducer가 필요한 이유는 무엇인가요?",
      criteria: [
        {
          title: "병렬 동일 키 업데이트 상황 설명",
          description: "여러 Node가 동일 State 키에 업데이트할 수 있음을 설명",
          required: true,
        },
        {
          title: "Reducer의 병합 역할 설명",
          description: "Reducer가 여러 업데이트를 결합하는 역할을 설명",
          required: true,
        },
      ],
    });

    let session = createSession(
      "misconception",
      concept.id,
      "free",
      "deep",
      undefined,
      undefined,
      {
        customQuestionId: customQ.id,
        customQuestionText: customQ.question,
        sessionEvaluationMode: "self_check",
      },
    );
    session = submit(
      session,
      "병렬 노드가 동일 State 키를 갱신할 때 Reducer가 업데이트를 결합해 충돌을 막습니다.",
      80,
    );

    const originalAttempt = session.attempts[0];
    expect(originalAttempt.questionSnapshot?.questionText).toBe(customQ.question);
    expect(originalAttempt.questionSnapshot?.criteriaVersion).toBe("USER-SC-R1");
    expect(originalAttempt.selfCheckItems?.map((i) => i.criterionId)).toEqual(
      customQ.selfCheckCriteria!.map((c) => c.id),
    );

    // Now edit the custom question and criteria -> bumps version to USER-SC-R2
    const { question: editedQ } = workspaceService.updateCustomQuestion(
      customQ.id,
      {
        question: "수정된 질문: Reducer 없이 병렬 업데이트가 발생할 때의 오류와 해결법은?",
        criteria: [
          {
            title: "완전히 새로 바뀐 기준 1",
            description: "새 기준 설명",
            required: true,
          },
        ],
      },
    );
    expect(editedQ.criteriaVersion).toBe("USER-SC-R2");

    // Existing saved Attempt MUST keep its original question, version, and criteria snapshot untouched!
    expect(originalAttempt.question).toContain("Reducer가 필요한 이유");
    expect(originalAttempt.questionSnapshot?.criteriaVersion).toBe("USER-SC-R1");
    expect(originalAttempt.selfCheckItems).toHaveLength(2);
    expect(originalAttempt.selfCheckItems![0].title).toContain(
      "병렬 동일 키 업데이트",
    );
  });
});
