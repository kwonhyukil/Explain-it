import { beforeEach, describe, expect, it, vi } from "vitest";
import { getScenario, quickCheckQuestions, scenarios } from "./data/catalog";
import { evaluationFor } from "./data/evaluations";
import { liveRubricFor } from "./data/liveRubrics";
import { getReviewQuestionById } from "./data/reviewQuestions";
import { getRubricById, quickCheckRubrics } from "./data/rubrics";
import { masterySummary, sessionGrowthSummary } from "./features/achievements";
import {
  gapData,
  progressFor,
  recurringWeaknesses,
  summaryMetrics,
} from "./features/analytics";
import {
  areAttemptsScoreComparable,
  compareMisconceptionsByCriterion,
  getAttemptSource,
  getSessionSourceSummary,
} from "./features/evaluationSource";
import {
  buildReviewRecommendations,
  computeConceptCriterionStates,
  REVIEW_INTERVAL_DAYS,
} from "./features/review";
import { classReport } from "./pages/InstructorDashboard";
import {
  advance,
  createSession,
  currentStep,
  initialState,
  pause,
  resume,
  submit,
} from "./scenarioEngine";
import { mockService } from "./services/mockService";
import { evaluatePolicy } from "./services/PolicyEngine";
import { clearState, readState, writeState } from "./storage";
import type { LiveEvaluation } from "./types";

function makeLiveEval(
  key: string,
  conceptId: string,
  sampleAnswer?: string,
  rubricId?: string,
  overrides: Partial<LiveEvaluation> = {},
): LiveEvaluation {
  const base = evaluationFor(key, "live-helper", conceptId, sampleAnswer, rubricId);
  return {
    ...base,
    origin: "live",
    decision:
      base.passed === null ? "HOLD" : base.passed ? "PASS" : "RETRY",
    citations: base.judgments.flatMap((j) =>
      j.evidence.map((e) => ({
        sourceId: e.id,
        page: e.locator,
        excerpt: e.quote,
      })),
    ),
    ...overrides,
  };
}

describe("Explain-It v2.1 필수 회귀 테스트 (TC-01 ~ TC-14)", () => {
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
  });

  it("TC-01: 빠른 질문의 정상 답변은 전용 루브릭만 적용하고 요구하지 않은 격리성·지속성 누락으로 감점하지 않으며 전체 정복으로 처리하지 않는다", () => {
    // 모든 지원 개념에 빠른 질문과 전용 루브릭이 존재한다
    for (const conceptId of ["acid", "isolation", "rollback", "index"]) {
      const q = quickCheckQuestions[conceptId];
      expect(q).toBeDefined();
      const rubric = getRubricById(q.rubricId);
      expect(rubric).toBeDefined();
      expect(rubric!.scope).toBe("quick_check");
      expect(
        rubric!.criteria.reduce((sum, c) => sum + (c.weight ?? 0), 0),
      ).toBe(100);
    }

    const session = createSession("first_success", "acid", "guided", "quick_check");
    const step = currentStep(session)!;
    expect(step.question).toContain("출금은 성공했지만");
    expect(step.rubricId).toBe("acid-quick_check");
    expect(step.rubricScope).toBe("quick_check");

    // Live AI 모의 후보: 원자성·전체 취소만 설명하고 격리성·지속성은 전혀 언급하지 않음 -> 100% PASS!
    const quickRubric = liveRubricFor("acid", "EXPLAIN", {
      rubricId: step.rubricId,
      scope: "quick_check",
    })!;
    expect(quickRubric.rubricItems).toHaveLength(3);
    const liveQuickEval = evaluatePolicy({
      candidate: {
        hasUnsupportedClaim: false,
        evidenceConflict: false,
        hintForNextStep: "",
        rubricResults: [
          { rubricId: "ACID-Q1", status: "MATCHED", evidenceId: "transaction", detail: "부분 실패 파악" },
          { rubricId: "ACID-Q2", status: "MATCHED", evidenceId: "atomicity", detail: "전체 취소 판단" },
          { rubricId: "ACID-Q3", status: "MATCHED", evidenceId: "atomicity", detail: "부분 완료 불가 이유 설명" },
        ],
      },
      rubric: quickRubric,
      answerLength: 48,
      selfScore: 85,
      phase: "EXPLAIN",
    });

    const submitted = submit(
      session,
      "출금은 성공했지만 입금이 실패했다면 전체 작업을 취소해야 합니다. 부분 완료는 잔액 불일치를 만듭니다.",
      85,
      liveQuickEval,
    );
    const completed = advance(submitted);
    const evalObj = completed.attempts[0].evaluation!;
    expect(evalObj.passed).toBe(true);
    expect(evalObj.total).toBe(10);
    expect(evalObj.judgments.map((j) => j.title).join(" ")).not.toContain("격리성");
    expect(evalObj.judgments.map((j) => j.title).join(" ")).not.toContain("지속성");

    // 빠른 학습 통과가 전체 개념 정복이나 응용 검증 통과로 처리되지 않음
    const mastery = masterySummary([completed]);
    expect(mastery.masteredCount).toBe(0);
    expect(sessionGrowthSummary(completed).liveTransferPassed).toBe(false);
  });

  it("TC-02: 빠른 질문에서 부분 완료를 그대로 확정해야 한다는 잘못된 답변은 원자성 오개념을 탐지하고 미통과 처리한다", () => {
    const session = createSession("misconception", "acid", "guided", "quick_check");
    const step = currentStep(session)!;
    expect(step.rubricId).toBe("acid-quick_check");

    // Mock 예시 오개념 확인
    const mockSubmitted = submit(session, step.sampleAnswer!, 90);
    const mockEval = mockSubmitted.attempts[0].evaluation!;
    expect(mockEval.passed).toBe(false);
    expect(mockEval.judgments.some((j) => j.verdict === "MISCONCEPTION")).toBe(true);
    expect(mockEval.judgments).toHaveLength(3);

    // Live AI 모의 응답 계약 확인 (실제 모델 정확성 검증과 구분)
    const quickRubric = liveRubricFor("acid", "EXPLAIN", {
      rubricId: "acid-quick_check",
      scope: "quick_check",
    })!;
    const liveFail = evaluatePolicy({
      candidate: {
        hasUnsupportedClaim: false,
        evidenceConflict: false,
        hintForNextStep: "원자성의 전체 취소 원칙을 떠올려 보세요.",
        rubricResults: [
          { rubricId: "ACID-Q1", status: "MATCHED", evidenceId: "transaction", detail: "상황 언급" },
          { rubricId: "ACID-Q2", status: "MISCONCEPTION", evidenceId: "atomicity", detail: "부분 완료를 확정하면 된다고 오해" },
          { rubricId: "ACID-Q3", status: "MISSING", evidenceId: null, detail: "원자성 이유 누락" },
        ],
      },
      rubric: quickRubric,
      answerLength: 45,
      selfScore: 90,
      phase: "EXPLAIN",
    });
    expect(liveFail.passed).toBe(false);
    expect(liveFail.decision).toBe("RETRY");
    expect(liveFail.nextAction).toBe("REVISE");
  });

  it("TC-03: 평가 출처 혼합 세션(Mock EXPLAIN -> Live REVISE -> Mock TRANSFER)은 실제 AI 필터에 2번째 평가만 반영한다", () => {
    const scenario = getScenario("misconception");
    let mixed = createSession("misconception", "acid", "guided", "deep");
    // 1. Mock EXPLAIN (sample)
    mixed = submit(mixed, scenario.steps[0].sampleAnswer!, 90);
    mixed = advance(mixed);
    // 2. Live REVISE
    const liveRevise = makeLiveEval("revise_pass", "acid", scenario.steps[1].sampleAnswer);
    mixed = submit(
      mixed,
      "원자성, 일관성, 격리성, 지속성을 계좌 이체와 연결해 정확히 구분했습니다.",
      85,
      liveRevise,
    );
    mixed = advance(mixed);
    // 3. Mock TRANSFER (sample)
    mixed = submit(mixed, scenario.steps[2].sampleAnswer!, 90);
    mixed = advance(mixed);

    expect(getSessionSourceSummary(mixed)).toBe("mixed");
    expect(mixed.learningVerificationStatus).not.toBe("passed");

    const liveProgress = progressFor([mixed], "live").find((p) => p.conceptId === "acid")!;
    expect(liveProgress.explanationScore).toBeNull();
    expect(liveProgress.revisionScore).toBe(10);
    expect(liveProgress.transferScore).toBeNull();
    expect(liveProgress.misconceptionCount).toBe(0);
    expect(recurringWeaknesses([mixed], "live")).toHaveLength(0);
    expect(summaryMetrics([mixed], "live").totalAttempts).toBe(1);

    // 서로 다른 출처 점수를 성장량으로 비교하지 않음
    const growth = sessionGrowthSummary(mixed);
    expect(growth.isMixedSource).toBe(true);
    expect(growth.sameRubricCompared).toBe(false);
    expect(growth.delta).toBeNull();
    expect(growth.liveTransferPassed).toBe(false);

    // Mock 응용 통과가 실제 개념 정복으로 처리되지 않음
    expect(masterySummary([mixed]).masteredCount).toBe(0);
  });

  it("TC-04: 과거 Live AI 통과 후 최근 Mock 오개념이 발생해도 실제 AI 추천과 체험용 추천이 분리되고 근거가 일치한다", () => {
    const passSteps = getScenario("first_success").steps;
    let liveSession = createSession("first_success", "acid", "guided", "deep");
    liveSession = submit(
      liveSession,
      "ACID 네 특성을 정확히 설명한 실제 AI 답변입니다.",
      90,
      makeLiveEval("explain_pass", "acid", passSteps[0].sampleAnswer),
    );
    liveSession.attempts[0].submittedAt = "2026-12-05T09:50:00.000Z";
    liveSession = advance(liveSession);
    liveSession = submit(
      liveSession,
      "좌석 예약 실패 시 전체 취소로 원자성과 일관성을 지킵니다.",
      90,
      makeLiveEval("transfer_pass", "acid", passSteps[1].sampleAnswer),
    );
    liveSession.attempts[1].submittedAt = "2026-12-05T10:00:00.000Z";
    liveSession = advance(liveSession);

    const mockSteps = getScenario("misconception").steps;
    const mockSession = submit(
      createSession("misconception", "acid", "guided", "deep"),
      mockSteps[0].sampleAnswer!,
      90,
    );
    mockSession.attempts[0].submittedAt = "2026-12-06T10:00:00.000Z";

    const now = new Date("2026-12-06T12:00:00.000Z");
    const allRecs = buildReviewRecommendations([liveSession, mockSession], now, "all");
    const liveAcid = allRecs.find((r) => r.conceptId === "acid" && r.source === "live")!;
    const mockAcid = allRecs.find((r) => r.conceptId === "acid" && r.source === "mock_experience")!;

    expect(liveAcid).toBeDefined();
    expect(liveAcid.reasonKind).toBe("COMPLETED");
    expect(liveAcid.intervalDays).toBe(REVIEW_INTERVAL_DAYS.UNASSISTED_TRANSFER_PASSED);
    expect(liveAcid.parentSessionId).toBe(liveSession.id);
    expect(liveAcid.basisAttemptIds).toEqual([liveSession.attempts[1].id]);

    expect(mockAcid).toBeDefined();
    expect(mockAcid.reasonKind).toBe("MISCONCEPTION");
    expect(mockAcid.parentSessionId).toBe(mockSession.id);
    expect(mockAcid.basisAttemptIds).toEqual([mockSession.attempts[0].id]);

    // live 필터에서는 체험용 복습이 절대 섞이지 않음
    const liveOnly = buildReviewRecommendations([liveSession, mockSession], now, "live");
    expect(liveOnly.every((r) => r.source === "live")).toBe(true);
    expect(liveOnly[0].reasonKind).not.toBe("MISCONCEPTION");
  });

  it("TC-05: Mock 모드에 서로 다른 자유 입력 답변 제출 시 원본 보존, 실제 점수·오개념 없음, 참고 시연 평가 별도 제공", () => {
    const freeA = submit(
      createSession("misconception", "acid", "free", "deep"),
      "전혀 다른 첫 번째 자유 입력 답변입니다.",
      90,
    );
    const freeB = submit(
      createSession("misconception", "acid", "free", "deep"),
      "완전히 다른 두 번째 자유 입력 답변입니다.",
      30,
    );

    expect(freeA.attempts[0].answer).toBe("전혀 다른 첫 번째 자유 입력 답변입니다.");
    expect(freeB.attempts[0].answer).toBe("완전히 다른 두 번째 자유 입력 답변입니다.");
    expect(freeA.attempts[0].evaluationSource).toBe("mock_free_ungraded");
    expect(freeA.attempts[0].verificationStatus).toBe("ungraded_free");
    expect(freeA.attempts[0].userEvaluation).toBeNull();
    expect(freeA.attempts[0].evaluation).toBeNull();
    expect(freeA.attempts[0].demoEvaluation?.total).toBe(4);
    expect(freeB.attempts[0].evaluation).toBeNull();
    expect(freeB.attempts[0].demoEvaluation?.total).toBe(4);

    // 실제 이해도·오개념·복습 추천에 반영되지 않음
    expect(summaryMetrics([freeA, freeB], "all").liveAvg).toBeNull();
    expect(summaryMetrics([freeA, freeB], "all").demoAvg).toBeNull();
    expect(summaryMetrics([freeA, freeB], "all").ungradedFreeCount).toBe(2);
    expect(recurringWeaknesses([freeA, freeB], "all")).toHaveLength(0);
    expect(buildReviewRecommendations([freeA, freeB])).toHaveLength(0);
  });

  it("TC-06: 기존 8개 시연 시나리오가 외부 호출 없이 완주되며 체험 완료와 실제 학습 검증을 구분한다", () => {
    expect(scenarios).toHaveLength(8);
    const completedSessions = [];
    for (const scenario of scenarios) {
      let session = createSession(scenario.id);
      for (const step of scenario.steps) {
        session = submit(session, step.sampleAnswer!, 80);
        if (session.status === "REVIEW_REQUIRED") break;
        session = advance(session);
      }
      expect(["COMPLETED", "REVIEW_REQUIRED"]).toContain(session.status);
      if (session.status === "COMPLETED") {
        expect(session.learningVerificationStatus).toBe("demo_completed");
      }
      completedSessions.push(session);
    }
    const mastery = masterySummary(completedSessions);
    expect(mastery.masteredCount).toBe(0);
    expect(mastery.demoCompletedCount).toBeGreaterThan(0);
  });

  it("TC-07: 판정 보류(HOLD)는 평균 제외, 통과 제외, 통과 복습 주기 미부여 및 재평가 안내를 제공한다", () => {
    const holdStep = getScenario("hold").steps[0];
    const liveHold = makeLiveEval("hold", "isolation", holdStep.sampleAnswer, "isolation-explain", {
      holdReason: "근거 충돌로 판정을 보류했습니다.",
    });
    const session = submit(
      createSession("hold", "isolation", "free", "deep"),
      "두 사용자가 같은 좌석을 동시에 예약할 때 격리 수준을 사용합니다.",
      80,
      liveHold,
    );

    expect(session.status).toBe("REVIEW_REQUIRED");
    expect(session.learningVerificationStatus).toBe("hold");
    expect(summaryMetrics([session], "live").liveAvg).toBeNull();
    expect(summaryMetrics([session], "live").holdCount).toBe(1);
    expect(masterySummary([session]).masteredCount).toBe(0);

    const recs = buildReviewRecommendations([session], new Date(), "live");
    expect(recs).toHaveLength(1);
    expect(recs[0].reasonKind).toBe("HOLD_REVIEW");
    expect(recs[0].intervalDays).toBeNull();
    expect(recs[0].dueAt).toBeNull();
    expect(recs[0].reasonText).toContain("보류");
  });

  it("TC-08: ACID에서 지속성(ACID-R5)만 미해결일 때 지속성 맞춤형 복습 질문·루브릭을 선택하고 해당 항목만 갱신한다", () => {
    // 1. ACID에서 R1~R4는 MATCH이고 R5(지속성)와 R3(일관성)이 MISSING인 Live 평가 기록 생성
    const fullSteps = getScenario("first_success").steps;
    const baseEval = makeLiveEval("explain_pass", "acid", fullSteps[0].sampleAnswer);
    const partialMissingEval: LiveEvaluation = {
      ...baseEval,
      total: 6,
      scorePercent: 60,
      passed: false,
      decision: "RETRY",
      nextAction: "REVISE",
      judgments: baseEval.judgments.map((j) =>
        j.criterionId === "ACID-R5"
          ? { ...j, verdict: "MISSING", score: 0 }
          : j,
      ),
    };
    const origSession = submit(
      createSession("first_success", "acid", "free", "deep"),
      "트랜잭션과 원자성, 일관성, 격리성만 설명했습니다.",
      75,
      partialMissingEval,
    );
    origSession.attempts[0].submittedAt = "2026-12-06T08:00:00.000Z";

    const recs = buildReviewRecommendations(
      [origSession],
      new Date("2026-12-06T09:00:00.000Z"),
      "live",
    );
    expect(recs).toHaveLength(1);
    expect(recs[0].targetCriterionIds).toEqual(["ACID-R5"]);
    expect(recs[0].reviewQuestionId).toBe("rev-acid-r5");
    expect(recs[0].basisAttemptIds).toContain(origSession.attempts[0].id);

    // 2. 맞춤형 복습 세션 시작 -> 지속성 질문과 전용 루브릭(review-acid-ACID-R5) 적용 확인
    const reviewSession = createSession(
      recs[0].scenarioId,
      "acid",
      "free",
      "review",
      recs[0].parentSessionId,
      {
        targetCriterionIds: recs[0].targetCriterionIds,
        reviewQuestionId: recs[0].reviewQuestionId,
        basisSource: "live",
        reasonText: recs[0].reasonText,
      },
    );
    const revStep = currentStep(reviewSession)!;
    expect(revStep.question).toContain("서버에 장애가 발생");
    expect(revStep.rubricScope).toBe("targeted_review");
    expect(revStep.rubricId).toBe("review-acid-ACID-R5");
    expect(revStep.targetCriterionIds).toEqual(["ACID-R5"]);

    const revLiveRubric = liveRubricFor("acid", "EXPLAIN", {
      rubricId: revStep.rubricId,
      scope: "targeted_review",
    })!;
    expect(revLiveRubric.rubricItems).toHaveLength(2);
    expect(revLiveRubric.rubricItems.every((i) => i.id.startsWith("ACID-R5"))).toBe(true);

    // 3. 지속성 복습 통과 -> ACID-R5만 MATCH로 갱신되고 전체 응용 정복은 되지 않음
    const revEval = evaluatePolicy({
      candidate: {
        hasUnsupportedClaim: false,
        evidenceConflict: false,
        hintForNextStep: "",
        rubricResults: [
          { rubricId: "ACID-R5-CORE", status: "MATCHED", evidenceId: "durability", detail: "확정 기록 보존 판단" },
          { rubricId: "ACID-R5-REASON", status: "MATCHED", evidenceId: "durability", detail: "지속성 원리 설명" },
        ],
      },
      rubric: revLiveRubric,
      answerLength: 55,
      selfScore: 90,
      phase: "EXPLAIN",
    });
    const revSubmitted = submit(
      reviewSession,
      "결제가 확정됐다면 서버 장애 후에도 지속성에 따라 결제 기록은 사라지지 않고 유지되어야 합니다.",
      90,
      revEval,
    );
    revSubmitted.attempts[0].submittedAt = "2026-12-06T10:00:00.000Z";
    const revCompleted = advance(revSubmitted);
    expect(revCompleted.status).toBe("COMPLETED");

    // 상태 업데이트: ACID-R5가 MATCH로 갱신됨
    const states = computeConceptCriterionStates([origSession, revCompleted], "acid", "live");
    expect(states.get("ACID-R5")?.verdict).toBe("MATCH");
    expect(states.get("ACID-R5")?.scope).toBe("targeted_review");
    expect(masterySummary([origSession, revCompleted]).masteredCount).toBe(0);

    // 부분 항목만 남았을 때(ACID-R3 + ACID-R5 중 ACID-R5만 통과) ACID-R3는 여전히 MISSING으로 남아 다음 복습 대상으로 선정됨
    const twoMissingEval: LiveEvaluation = {
      ...partialMissingEval,
      judgments: partialMissingEval.judgments.map((j) =>
        j.criterionId === "ACID-R3" ? { ...j, verdict: "MISSING", score: 0 } : j,
      ),
    };
    const twoMissingSession = submit(
      createSession("first_success", "acid", "free", "deep"),
      "원자성과 격리성만 설명했습니다.",
      60,
      twoMissingEval,
    );
    twoMissingSession.attempts[0].submittedAt = "2026-12-06T08:00:00.000Z";
    const nextRecs = buildReviewRecommendations(
      [twoMissingSession, revCompleted],
      new Date("2026-12-06T11:00:00.000Z"),
      "live",
    );
    expect(nextRecs[0].targetCriterionIds).toEqual(["ACID-R3"]);
    expect(nextRecs[0].reviewQuestionId).toBe("rev-acid-r3");
    expect(getReviewQuestionById("rev-acid-r3")?.question).toContain("재고 수량");
  });

  it("TC-09: 서로 다른 루브릭(빠른 확인 vs 집중 학습)이나 항목 구성이 다르면 점수를 성장량으로 비교하지 않는다", () => {
    const quick = createSession("first_success", "acid", "guided", "quick_check");
    const quickStep = currentStep(quick)!;
    const quickDone = submit(quick, quickStep.sampleAnswer!, 80);

    const deep = createSession("first_success", "acid", "guided", "deep");
    const deepStep = currentStep(deep)!;
    const deepDone = submit(deep, deepStep.sampleAnswer!, 80);

    expect(
      areAttemptsScoreComparable(
        quickDone.attempts[0],
        deepDone.attempts[0],
        "acid",
        "acid",
      ),
    ).toBe(false);

    // 같은 rubricVersion 문자열이라도 평가 항목 ID 집합이 다르면 비교 불가!
    const forgedQuickAttempt = {
      ...quickDone.attempts[0],
      rubricId: deepDone.attempts[0].rubricId,
      rubricScope: "full_explanation" as const,
      demoEvaluation: {
        ...quickDone.attempts[0].demoEvaluation!,
        rubricVersion: deepDone.attempts[0].evaluation!.rubricVersion,
      },
      evaluation: {
        ...quickDone.attempts[0].evaluation!,
        rubricVersion: deepDone.attempts[0].evaluation!.rubricVersion,
      },
    };
    expect(
      areAttemptsScoreComparable(
        forgedQuickAttempt,
        deepDone.attempts[0],
        "acid",
        "acid",
      ),
    ).toBe(false);
  });

  it("TC-10: 기존 오개념이 해결되는 동시에 다른 항목에 새 오개념이 발생하면 항목 ID별로 각각 식별한다", () => {
    const steps = getScenario("misconception").steps;
    const beforeEval = makeLiveEval("misconception", "acid", steps[0].sampleAnswer);
    // beforeEval has ACID-R4 = MISCONCEPTION, ACID-R5 = MISSING
    let session = submit(
      createSession("misconception", "acid", "free", "deep"),
      "격리성을 원자성과 혼동한 첫 답변입니다.",
      80,
      beforeEval,
    );
    session = advance(session);

    // After: ACID-R4 resolved to MATCH, but ACID-R5 became MISCONCEPTION! (Total count 1 -> 1)
    const migratedMisconceptionEval: LiveEvaluation = {
      ...makeLiveEval("revise_pass", "acid", steps[1].sampleAnswer),
      total: 8,
      scorePercent: 80,
      passed: false,
      decision: "RETRY",
      nextAction: "REVISE",
      judgments: makeLiveEval("revise_pass", "acid", steps[1].sampleAnswer).judgments.map(
        (j) =>
          j.criterionId === "ACID-R5"
            ? { ...j, verdict: "MISCONCEPTION", score: 0 }
            : j,
      ),
    };
    session = submit(
      session,
      "격리성은 맞췄지만 지속성을 잘못 설명한 수정 답변입니다.",
      80,
      migratedMisconceptionEval,
    );

    const delta = compareMisconceptionsByCriterion(
      session.attempts[0],
      session.attempts[1],
      "acid",
    );
    expect(delta.resolvedCriterionIds).toEqual(["ACID-R4"]);
    expect(delta.newlyIntroducedCriterionIds).toEqual(["ACID-R5"]);
    expect(delta.persistingCriterionIds).toEqual([]);

    const growth = sessionGrowthSummary(session);
    expect(growth.correctedMisconceptions).toBe(1);
    expect(growth.newlyIntroducedMisconceptionItems).toContain("Durability · 지속성");
    expect(growth.remainingMisconceptions).toBe(1);
  });

  it("TC-11: 교수자 리포트는 미평가 자유 입력을 점수·오개념에서 제외하고 출처와 학생 수/기록 수를 구분한다", () => {
    const base = classReport(initialState());
    const sampleSession = {
      ...submit(createSession("misconception"), getScenario("misconception").steps[0].sampleAnswer!, 90),
      origin: "sample" as const,
    };
    const mockGuidedSession = submit(
      createSession("misconception"),
      getScenario("misconception").steps[0].sampleAnswer!,
      90,
    );
    const ungradedFreeSession = submit(
      createSession("misconception", "acid", "free"),
      "교수자 리포트 평균에 들어가면 안 되는 미평가 답변입니다.",
      90,
    );
    const liveSession = submit(
      createSession("first_success", "acid", "free"),
      "ACID 네 특성을 정확히 설명한 실제 AI 답변입니다.",
      95,
      makeLiveEval("explain_pass", "acid", getScenario("first_success").steps[0].sampleAnswer),
    );

    const report = classReport({
      ...initialState(),
      sessions: [sampleSession, mockGuidedSession, ungradedFreeSession, liveSession],
    });

    expect(report.syntheticStudents).toBe(29);
    expect(report.localLearners).toBe(1);
    expect(report.participants).toBe(30);
    expect(report.liveRecordCount).toBe(1);
    expect(report.demoRecordCount).toBe(1);
    expect(report.ungradedCount).toBe(1);
    expect(report.totalEvaluatedRecordCount).toBe(base.syntheticCount + 2);
    expect(report.liveAverage).toBe(100);
  });

  it("TC-12: v1/v2/v3 저장 데이터 마이그레이션은 원문·출처 보존, 충돌 메타 보수적 분류, 멱등성 및 손상 복구를 보장한다", () => {
    const step = getScenario("misconception").steps[0];
    const mockEv = evaluationFor("misconception", "mig-1", "acid", step.sampleAnswer);
    const liveEv = makeLiveEval("explain_pass", "acid", getScenario("first_success").steps[0].sampleAnswer);

    // v3 payload containing: (1) valid Live, (2) valid Mock sample, (3) v3 ungraded free with attached mock eval, (4) conflicting live_user + mock origin
    const v3Raw = {
      version: 3,
      selectedScenarioId: "misconception",
      selectedConceptId: "acid",
      activeSessionId: null,
      sessions: [
        {
          ...createSession("misconception"),
          id: "s-mig",
          attempts: [
            {
              id: "a-live",
              stepIndex: 0,
              phase: "EXPLAIN",
              question: step.question,
              answer: "실제 AI 답변 원문",
              selfScore: 85,
              evaluatedAnswer: "실제 AI 답변 원문",
              isSampleAnswer: false,
              evaluationSource: "live_user",
              assisted: false,
              submittedAt: "2026-12-01T10:00:00Z",
              evaluation: liveEv,
            },
            {
              id: "a-free-v3",
              stepIndex: 0,
              phase: "EXPLAIN",
              question: step.question,
              answer: "v3에서 작성한 자유 입력 원문",
              selfScore: 70,
              evaluatedAnswer: step.sampleAnswer!,
              isSampleAnswer: false,
              evaluationSource: "mock_free_ungraded",
              assisted: false,
              submittedAt: "2026-12-01T11:00:00Z",
              evaluation: mockEv,
            },
            {
              id: "a-conflict",
              stepIndex: 0,
              phase: "EXPLAIN",
              question: step.question,
              answer: "출처 메타가 충돌하는 기록",
              selfScore: 70,
              evaluatedAnswer: "출처 메타가 충돌하는 기록",
              isSampleAnswer: false,
              evaluationSource: "live_user", // conflict: evaluation has no origin: "live"!
              assisted: false,
              submittedAt: "2026-12-01T12:00:00Z",
              evaluation: mockEv,
            },
          ],
        },
      ],
    };

    localStorage.setItem("explain-it-demo-v1", JSON.stringify(v3Raw));
    const once = readState();
    expect(once.version).toBe(5);
    const [aLive, aFree, aConflict] = once.sessions[0].attempts;

    expect(aLive.answer).toBe("실제 AI 답변 원문");
    expect(getAttemptSource(aLive)).toBe("live_user");
    expect(aLive.userEvaluation?.origin).toBe("live");

    expect(aFree.answer).toBe("v3에서 작성한 자유 입력 원문");
    expect(getAttemptSource(aFree)).toBe("mock_free_ungraded");
    expect(aFree.userEvaluation).toBeNull();
    expect(aFree.evaluation).toBeNull();
    expect(aFree.demoEvaluation?.total).toBe(4);

    // 충돌 메타는 보수적으로 legacy_unverified로 분류(임의 Live 승격 금지!)
    expect(aConflict.answer).toBe("출처 메타가 충돌하는 기록");
    expect(getAttemptSource(aConflict)).toBe("legacy_unverified");
    expect(aConflict.userEvaluation).toBeNull();
    expect(aConflict.evaluation).toBeNull();

    // Idempotency: write migrated state and read again -> identical
    writeState(once);
    const twice = readState();
    expect(twice).toEqual(once);

    // Corrupted primary recovers from backup
    writeState({ ...once, selectedScenarioId: "first_success" });
    localStorage.setItem("explain-it-demo-v1", "{corrupted-json");
    expect(readState().sessions[0].id).toBe("s-mig");
  });

  it("TC-13: 유효 평가 완료 후 초안 수정·일시정지·재개·updatedAt 변경이 복습 예정일을 바꾸지 않는다", async () => {
    const steps = getScenario("misconception").steps;
    let session = await mockService.startSession("misconception");
    session = await mockService.submitAnswer(session.id, steps[0].sampleAnswer!, 90);
    session = await mockService.continueSession(session.id);

    const stateAfterEval = await mockService.getState();
    const initialRec = buildReviewRecommendations(
      stateAfterEval.sessions,
      new Date("2026-12-06T12:00:00Z"),
    )[0];
    const originalDueAt = initialRec.dueAt;
    const originalEvaluatedAt = initialRec.basisEvaluatedAt;

    // 초안 수정, 중단, 재개, updatedAt 인위적 변경
    await mockService.saveDraft(session.id, "수정 초안 작성 중...", 80);
    const paused = pause((await mockService.getState()).sessions[0]);
    const resumed = resume(paused);
    const shifted = { ...resumed, updatedAt: "2026-12-20T00:00:00.000Z" };

    const afterRec = buildReviewRecommendations(
      [shifted],
      new Date("2026-12-06T12:00:00Z"),
    )[0];
    expect(afterRec.basisEvaluatedAt).toBe(originalEvaluatedAt);
    expect(afterRec.dueAt).toBe(originalDueAt);
  });

  it("TC-14: 출처 필터(전체·실제 AI·체험 기록·샘플 이력) 전환 시 점수·격차·반복 오개념·복습 추천이 일관되게 분리된다", () => {
    const miscSteps = getScenario("misconception").steps;
    const passSteps = getScenario("first_success").steps;

    // 1. Sample history session (index)
    const sampleSession = {
      ...submit(
        createSession("weak_concept"),
        getScenario("weak_concept").steps[0].sampleAnswer!,
        80,
      ),
      origin: "sample" as const,
    };

    // 2. Mixed session (acid): Mock EXPLAIN (misconception) + Live REVISE (pass)
    let mixedSession = createSession("misconception", "acid", "guided", "deep");
    mixedSession = submit(mixedSession, miscSteps[0].sampleAnswer!, 90);
    mixedSession = advance(mixedSession);
    mixedSession = submit(
      mixedSession,
      "ACID 네 특성을 정확히 수정한 실제 AI 답변입니다.",
      95,
      makeLiveEval("revise_pass", "acid", miscSteps[1].sampleAnswer),
    );

    // 3. Pure Live session (acid explain pass)
    const liveSession = submit(
      createSession("first_success", "acid", "free", "deep"),
      "ACID 네 특성을 모두 설명한 실제 AI 답변입니다.",
      95,
      makeLiveEval("explain_pass", "acid", passSteps[0].sampleAnswer),
    );

    const sessions = [sampleSession, mixedSession, liveSession];

    // Live filter: ONLY Live attempts across pure & mixed sessions
    expect(summaryMetrics(sessions, "live").liveAvg).toBe(100);
    expect(recurringWeaknesses(sessions, "live")).toHaveLength(0);
    expect(gapData(sessions, "live").every((g) => g.isLive)).toBe(true);
    expect(
      buildReviewRecommendations(sessions, new Date(), "live").every(
        (r) => r.source === "live",
      ),
    ).toBe(true);

    // Mock filter: ONLY Mock experience attempts (including the Mock attempt from mixedSession)
    expect(summaryMetrics(sessions, "mock").demoAvg).toBe(40);
    expect(
      recurringWeaknesses(sessions, "mock").some(
        (w) => w.code === "ACID-R4" && w.basis === "mock_experience",
      ),
    ).toBe(true);
    expect(
      buildReviewRecommendations(sessions, new Date(), "mock").every(
        (r) => r.source === "mock_experience",
      ),
    ).toBe(true);

    // Sample filter: ONLY sample history, NO review recommendations
    expect(recurringWeaknesses(sessions, "sample").every((w) => w.basis === "sample")).toBe(true);
    expect(buildReviewRecommendations(sessions, new Date(), "sample")).toEqual([]);
    expect(quickCheckRubrics.acid.criteria).toHaveLength(3);
  });
});
