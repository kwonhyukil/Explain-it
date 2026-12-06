import { beforeEach, describe, expect, it, vi } from "vitest";
import { concepts, getScenario } from "./data/catalog";
import { evaluationFor } from "./data/evaluations";
import { liveRubricFor } from "./data/liveRubrics";
import { masterySummary, sessionGrowthSummary } from "./features/achievements";
import { progressFor, summaryMetrics } from "./features/analytics";
import {
  canUseForLearningMastery,
  deriveSessionVerificationStatus,
  getSessionStageVerification,
  isIndependentAttempt,
  verificationStatusLabel,
} from "./features/evaluationSource";
import {
  buildReviewRecommendations,
  computeConceptCriterionStates,
} from "./features/review";
import { advance, createSession, currentStep, submit } from "./scenarioEngine";
import { mockService } from "./services/mockService";
import { evaluatePolicy } from "./services/PolicyEngine";
import { clearState } from "./storage";
import type { Concept, LiveEvaluation } from "./types";

function makeLiveEval(
  key: string,
  conceptId: string,
  sampleAnswer?: string,
  rubricId?: string,
  overrides: Partial<LiveEvaluation> = {},
): LiveEvaluation {
  const base = evaluationFor(key, "p0-live", conceptId, sampleAnswer, rubricId);
  return {
    ...base,
    origin: "live",
    decision: base.passed === null ? "HOLD" : base.passed ? "PASS" : "RETRY",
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

describe("v3.0 Phase 0 — v2.1 잔여 문제 해결 회귀 테스트 (FIX-01 ~ FIX-05)", () => {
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

  it("FIX-01: Mock에서 예시 답변 자동 입력 후 수정하거나 Live AI로 전환해 제출해도 독립 성취로 승격되지 않는다", async () => {
    const scenario = getScenario("first_success");
    let session = await mockService.startSession("first_success", "acid", "guided", "deep");

    // 1. Mock 모드에서 예시 답변 자동 입력
    session = await mockService.saveDraft(
      session.id,
      scenario.steps[0].sampleAnswer!,
      90,
      { usedSampleAnswer: true },
    );
    expect(session.draftUsedSampleAnswer).toBe(true);

    // 2. 사용자가 예시 답변을 일부 수정하더라도 draftUsedSampleAnswer가 자동 해제되지 않는다
    session = await mockService.saveDraft(
      session.id,
      `${scenario.steps[0].sampleAnswer!} (일부 단어만 수정함)`,
      90,
    );
    expect(session.draftUsedSampleAnswer).toBe(true);

    // 3. Live AI로 전환해 EXPLAIN과 TRANSFER 모두 통과하더라도 예시 참고 기록으로 분리되어 독립 성취 불가
    const liveExplain = makeLiveEval("explain_pass", "acid", scenario.steps[0].sampleAnswer);
    session = submit(session, session.draft, 90, liveExplain);
    expect(session.attempts[0].evaluationSource).toBe("live_user");
    expect(session.attempts[0].usedSampleAnswer).toBe(true);
    expect(isIndependentAttempt(session.attempts[0])).toBe(false);
    expect(canUseForLearningMastery(session.attempts[0])).toBe(false);

    session = advance(session);
    // 다음 단계로 이동하면 초안 예시 플래그는 초기화됨
    expect(session.draftUsedSampleAnswer).toBe(false);

    // TRANSFER 단계에서도 예시 답변 원문을 그대로 입력해 Live로 제출한 경우 역시 독립 성취 제외
    const transferSample = scenario.steps[1].sampleAnswer!;
    const liveTransfer = makeLiveEval("transfer_pass", "acid", transferSample);
    session = submit(session, transferSample, 90, liveTransfer);
    expect(session.attempts[1].usedSampleAnswer).toBe(true);
    expect(canUseForLearningMastery(session.attempts[1])).toBe(false);

    session = advance(session);
    const mastery = masterySummary([session]);
    expect(mastery.masteredCount).toBe(0);
    expect(mastery.milestones.find((m) => m.id === "first-explain")?.achieved).toBe(false);
    expect(mastery.milestones.find((m) => m.id === "transfer-clear")?.achieved).toBe(false);
    expect(mastery.milestones.find((m) => m.id === "calibrated-mind")?.achieved).toBe(false);
    expect(session.learningVerificationStatus).toBe("partial_verified");

    // 4. 반대로 초안을 완전히 비우고 명시적으로 새로 작성하면 독립 설명으로 인정된다
    let clean = await mockService.startSession("first_success", "acid", "guided", "deep");
    clean = await mockService.saveDraft(clean.id, scenario.steps[0].sampleAnswer!, 80, {
      usedSampleAnswer: true,
    });
    clean = await mockService.saveDraft(clean.id, "", 80, {
      usedSampleAnswer: false,
    });
    expect(clean.draftUsedSampleAnswer).toBe(false);
    clean = submit(
      clean,
      "직접 작성한 독립 설명: 계좌 이체에서 원자성·일관성·격리성·지속성이 모두 보장되어야 합니다.",
      95,
      liveExplain,
    );
    expect(clean.attempts[0].usedSampleAnswer).toBe(false);
    expect(isIndependentAttempt(clean.attempts[0])).toBe(true);
    expect(canUseForLearningMastery(clean.attempts[0])).toBe(true);
    expect(masterySummary([clean]).milestones.find((m) => m.id === "first-explain")?.achieved).toBe(true);
  });

  it("FIX-02: 혼합 세션(Mock EXPLAIN + Mock REVISE + Live TRANSFER 통과)은 전체 여정 검증이 아니라 '응용 검증'으로 구분한다", () => {
    const scenario = getScenario("misconception");
    let mixed = createSession("misconception", "acid", "guided", "deep");

    // 1. Mock EXPLAIN
    mixed = submit(mixed, scenario.steps[0].sampleAnswer!, 80);
    mixed = advance(mixed);
    // 2. Mock REVISE
    mixed = submit(mixed, scenario.steps[1].sampleAnswer!, 85);
    mixed = advance(mixed);
    // 3. Live AI TRANSFER (independent pass)
    const liveTransfer = makeLiveEval("transfer_pass", "acid", scenario.steps[2].sampleAnswer);
    mixed = submit(
      mixed,
      "좌석 예약 기록만 남고 잔여 좌석 차감이 실패하면 전체 취소(ROLLBACK)해 원자성과 일관성을 유지해야 합니다.",
      90,
      liveTransfer,
    );
    mixed = advance(mixed);

    expect(mixed.status).toBe("COMPLETED");
    expect(mixed.learningVerificationStatus).toBe("transfer_verified");
    expect(verificationStatusLabel(mixed.learningVerificationStatus)).toBe("응용 검증");

    const stage = getSessionStageVerification(mixed);
    expect(stage.explain).toBe("mock_demo");
    expect(stage.revise).toBe("mock_demo");
    expect(stage.transfer).toBe("live_verified");
    expect(stage.verifiedStages).toHaveLength(1);
    expect(stage.unverifiedStages).toHaveLength(2);

    const growth = sessionGrowthSummary(mixed);
    expect(growth.verificationStatus).toBe("transfer_verified");
    expect(growth.liveTransferPassed).toBe(true);
    expect(growth.unverifiedStages.some((s) => s.includes("최초 설명"))).toBe(true);

    // 반대로 전체 여정(EXPLAIN + TRANSFER 모두 독립 Live 통과)일 때만 full_journey_verified
    let fullLive = createSession("first_success", "acid", "free", "deep");
    fullLive = submit(
      fullLive,
      "독립적으로 작성한 ACID 네 특성과 계좌 이체 설명입니다.",
      90,
      makeLiveEval("explain_pass", "acid", getScenario("first_success").steps[0].sampleAnswer),
    );
    expect(fullLive.learningVerificationStatus).toBe("explanation_verified");
    fullLive = advance(fullLive);
    fullLive = submit(
      fullLive,
      "좌석 예약과 잔여 좌석 수 감소가 한 트랜잭션이므로 실패 시 전체 취소합니다.",
      95,
      liveTransfer,
    );
    fullLive = advance(fullLive);
    expect(fullLive.learningVerificationStatus).toBe("full_journey_verified");
    expect(verificationStatusLabel(fullLive.learningVerificationStatus)).toBe("전체 학습 여정 검증");

    // 미학습 / 미평가 / 판정 보류 / 체험 완료 상태도 명확히 구분
    expect(deriveSessionVerificationStatus(createSession("first_success"))).toBe("unlearned");
    const ungraded = submit(
      createSession("misconception", "acid", "free", "deep"),
      "미평가 자유 입력 답변",
      60,
    );
    expect(ungraded.learningVerificationStatus).toBe("ungraded");
  });

  it("FIX-03: 실제 AI 기반 취약 항목 복습을 Mock 모드로 수행해도 실제 AI 취약 항목의 해결 상태는 갱신되지 않는다", () => {
    const baseEval = makeLiveEval("explain_pass", "acid", getScenario("first_success").steps[0].sampleAnswer);
    const missingDurability: LiveEvaluation = {
      ...baseEval,
      total: 8,
      scorePercent: 80,
      passed: false,
      decision: "RETRY",
      nextAction: "REVISE",
      judgments: baseEval.judgments.map((j) =>
        j.criterionId === "ACID-R5"
          ? { ...j, verdict: "MISSING", score: 0 }
          : j,
      ),
    };

    const liveOrig = submit(
      createSession("first_success", "acid", "free", "deep"),
      "원자성, 일관성, 격리성만 작성한 실제 AI 답변입니다.",
      80,
      missingDurability,
    );
    liveOrig.attempts[0].submittedAt = "2026-12-06T08:00:00.000Z";

    const liveRecsBefore = buildReviewRecommendations(
      [liveOrig],
      new Date("2026-12-06T09:00:00.000Z"),
      "live",
    );
    expect(liveRecsBefore).toHaveLength(1);
    expect(liveRecsBefore[0].targetCriterionIds).toEqual(["ACID-R5"]);

    // 실제 AI 복습 추천에서 세션을 열었지만 Mock 모드로 통과 제출한 경우
    let mockReviewSession = createSession(
      liveRecsBefore[0].scenarioId,
      "acid",
      "guided",
      "review",
      liveRecsBefore[0].parentSessionId,
      {
        targetCriterionIds: liveRecsBefore[0].targetCriterionIds,
        reviewQuestionId: liveRecsBefore[0].reviewQuestionId,
        basisSource: "live",
        reasonText: liveRecsBefore[0].reasonText,
      },
    );
    const revStep = currentStep(mockReviewSession)!;
    mockReviewSession = submit(mockReviewSession, revStep.sampleAnswer!, 90);
    mockReviewSession.attempts[0].submittedAt = "2026-12-06T10:00:00.000Z";
    mockReviewSession = advance(mockReviewSession);
    expect(mockReviewSession.status).toBe("COMPLETED");

    // 실제 AI 항목 상태에서는 ACID-R5가 여전히 MISSING으로 유지되어야 한다!
    const liveStates = computeConceptCriterionStates(
      [liveOrig, mockReviewSession],
      "acid",
      "live",
    );
    expect(liveStates.get("ACID-R5")?.verdict).toBe("MISSING");

    const liveRecsAfter = buildReviewRecommendations(
      [liveOrig, mockReviewSession],
      new Date("2026-12-06T11:00:00.000Z"),
      "live",
    );
    expect(liveRecsAfter[0].reasonKind).toBe("MISSING_CORE");
    expect(liveRecsAfter[0].targetCriterionIds).toEqual(["ACID-R5"]);
  });

  it("FIX-04: 빠른 이해도 확인·항목별 복습 점수는 전체 설명 점수 및 전체 이해도의 대체 값으로 사용하지 않는다", () => {
    // 1. 빠른 이해도 확인만 Live AI 통과한 상태 (전체 설명 기록 없음)
    const quickSession = createSession("first_success", "acid", "free", "quick_check");
    const quickRubric = liveRubricFor("acid", "EXPLAIN", {
      rubricId: "acid-quick_check",
      scope: "quick_check",
    })!;
    const quickEval = evaluatePolicy({
      candidate: {
        hasUnsupportedClaim: false,
        evidenceConflict: false,
        hintForNextStep: "",
        rubricResults: [
          { rubricId: "ACID-Q1", status: "MATCHED", evidenceId: "transaction", detail: "파악" },
          { rubricId: "ACID-Q2", status: "MATCHED", evidenceId: "atomicity", detail: "전체 취소" },
          { rubricId: "ACID-Q3", status: "MATCHED", evidenceId: "atomicity", detail: "이유 설명" },
        ],
      },
      rubric: quickRubric,
      answerLength: 60,
      selfScore: 90,
      phase: "EXPLAIN",
    });
    const quickDone = advance(
      submit(
        quickSession,
        "출금만 성공하고 입금이 실패했다면 트랜잭션 원자성에 따라 전체 이체를 취소해야 합니다.",
        90,
        quickEval,
      ),
    );

    const progress = progressFor([quickDone], "live").find((p) => p.conceptId === "acid")!;
    // 빠른 확인 점수는 별도 필드에 저장됨
    expect(progress.quickCheckScore).toBe(10);
    expect(progress.quickCheckPercent).toBe(100);
    // 전체 설명 점수와 전체 이해도(mastery/liveMastery)는 반드시 null 유지!
    expect(progress.explanationScore).toBeNull();
    expect(progress.mastery).toBeNull();
    expect(progress.liveMastery).toBeNull();
    expect(progress.targetedReviewScore).toBeNull();
    expect(progress.transferScore).toBeNull();

    // 요약 지표도 빠른 확인 점수를 전체 설명 평균(liveAvg)에 섞지 않고 분리 관리
    const metrics = summaryMetrics([quickDone], "live");
    expect(metrics.liveAvg).toBeNull();
    expect(metrics.quickCheckAvg).toBe(100);
  });

  it("FIX-05: 전체 콘텐츠 수와 실제 AI 지원 콘텐츠 수를 분리하고 하드코딩 분모를 사용하지 않는다", () => {
    // 1. Task 07 확장 반영: 기본 데이터베이스 4개 개념(acid, isolation, rollback, index) 모두 Live AI 지원
    const emptySummary = masterySummary([], concepts);
    expect(emptySummary.totalConcepts).toBe(4);
    expect(emptySummary.liveSupportedCount).toBe(4);
    expect(emptySummary.liveMasteredCount).toBe(0);
    expect(emptySummary.liveMasteryPercent).toBe(0);

    // 2. acid와 index 2개의 응용 검증을 Live AI로 독립 통과하면 2/4 (50%)
    const makeLiveTransferDone = (conceptId: "acid" | "index", scenarioId: "first_success" | "weak_concept") => {
      const steps = getScenario(scenarioId).steps;
      let s = createSession(scenarioId, conceptId, "free", "deep");
      s = submit(
        s,
        `${conceptId}에 대한 독립 최초 설명입니다. 충분한 길이로 핵심 개념을 설명합니다.`,
        90,
        makeLiveEval("explain_pass", conceptId, steps[0].sampleAnswer),
      );
      s = advance(s);
      // first_success jumps straight to TRANSFER; weak_concept also jumps to TRANSFER on PASS
      s = submit(
        s,
        `${conceptId}에 대한 독립 새 상황 응용 설명입니다. 근거를 포함해 판단했습니다.`,
        90,
        makeLiveEval("transfer_pass", conceptId, steps.at(-1)!.sampleAnswer),
      );
      return advance(s);
    };

    const sessions = [
      makeLiveTransferDone("acid", "first_success"),
      makeLiveTransferDone("index", "weak_concept"),
    ];

    const summaryBase = masterySummary(sessions, concepts);
    expect(summaryBase.totalConcepts).toBe(4);
    expect(summaryBase.liveSupportedCount).toBe(4);
    expect(summaryBase.liveMasteredCount).toBe(2);
    expect(summaryBase.liveMasteryPercent).toBe(50);

    // 3. 콘텐츠가 10개로 확장되어도 분모가 동적으로 반영되며 Live 지원 범위(4개)는 정확히 분리됨
    const expandedCatalog: Concept[] = [
      ...concepts,
      ...Array.from({ length: 6 }, (_, i) => ({
        id: `custom-${i}`,
        code: `C${i + 1}`,
        title: `확장 개념 ${i + 1}`,
        course: "AI Agent 및 LangGraph",
        description: "확장 개념 설명",
        accent: "teal",
      })),
    ];
    const summaryExpanded = masterySummary(sessions, expandedCatalog);
    expect(summaryExpanded.totalConcepts).toBe(10);
    expect(summaryExpanded.liveSupportedCount).toBe(4);
    expect(summaryExpanded.liveMasteredCount).toBe(2);
    expect(summaryExpanded.liveMasteryPercent).toBe(50);
  });
});
