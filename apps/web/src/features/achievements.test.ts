import { describe, expect, it } from "vitest";
import { getScenario } from "../data/catalog";
import { evaluationFor } from "../data/evaluations";
import { advance, createSession, currentStep, submit } from "../scenarioEngine";
import { masterySummary, sessionGrowthSummary } from "./achievements";

describe("성취 마일스톤 및 성장 요약", () => {
  it("샘플 이력은 실제 성취 마일스톤과 개념 정복 수에 포함하지 않는다", () => {
    const steps = getScenario("first_success").steps;
    let sample = createSession("first_success");
    sample = submit(sample, steps[0].sampleAnswer!, 100);
    sample = advance(sample);
    sample = submit(sample, steps[1].sampleAnswer!, 100);
    sample = advance(sample);
    const summary = masterySummary([{ ...sample, origin: "sample" }]);
    expect(summary.masteredCount).toBe(0);
    expect(summary.achievedMilestoneCount).toBe(0);
  });

  it("체험 모드 예시 완주는 체험 완료로 분리하고 실제 AI 성취·응용 정복에는 반영하지 않는다", () => {
    const steps = getScenario("misconception").steps;
    let session = createSession("misconception");
    session = submit(session, steps[0].sampleAnswer!, 90);
    session = advance(session);
    session = submit(session, steps[1].sampleAnswer!, 95);
    session = advance(session);
    session = submit(session, steps[2].sampleAnswer!, 100);
    session = advance(session);

    const growth = sessionGrowthSummary(session);
    expect(growth.firstScore).toBe(4);
    expect(growth.finalScore).toBe(10);
    expect(growth.delta).toBe(6);
    expect(growth.correctedMisconceptions).toBe(1);
    expect(growth.demoTransferPassed).toBe(true);
    expect(growth.liveTransferPassed).toBe(false);

    const summary = masterySummary([session]);
    expect(summary.masteredCount).toBe(0);
    expect(summary.demoCompletedCount).toBe(1);
    expect(summary.milestones.find((m) => m.id === "demo-flow")?.achieved).toBe(true);
    expect(summary.milestones.find((m) => m.id === "first-explain")?.achieved).toBe(false);
    expect(summary.milestones.find((m) => m.id === "misconception-fixed")?.achieved).toBe(false);
    expect(summary.milestones.find((m) => m.id === "transfer-clear")?.achieved).toBe(false);
    expect(summary.milestones.find((m) => m.id === "calibrated-mind")?.achieved).toBe(false);
  });

  it("실제 AI 오개념 교정과 도움 없는 응용 완주 시 실제 학습 성취와 응용 정복을 계산한다", () => {
    const steps = getScenario("misconception").steps;
    let session = createSession("misconception");
    session = submit(session, "트랜잭션과 원자성만 알고 격리성을 오해한 실제 답변입니다.", 90, {
      ...evaluationFor("misconception", "l1", "acid", steps[0].sampleAnswer),
      origin: "live",
      decision: "RETRY",
      citations: [],
    });
    session = advance(session);
    session = submit(session, "ACID 네 특성을 근거에 맞게 다시 정리한 실제 답변입니다.", 95, {
      ...evaluationFor("revise_pass", "l2", "acid", steps[1].sampleAnswer),
      origin: "live",
      decision: "PASS",
      citations: [],
    });
    session = advance(session);
    session = submit(session, "공연 좌석 예약 실패 시 전체 취소로 원자성과 일관성을 지킵니다.", 100, {
      ...evaluationFor("transfer_pass", "l3", "acid", steps[2].sampleAnswer),
      origin: "live",
      decision: "PASS",
      citations: [],
    });
    session = advance(session);

    const growth = sessionGrowthSummary(session);
    expect(growth.isLiveEvaluated).toBe(true);
    expect(growth.firstScore).toBe(4);
    expect(growth.finalScore).toBe(10);
    expect(growth.delta).toBe(6);
    expect(growth.correctedMisconceptions).toBe(1);
    expect(growth.passedTransferUnassisted).toBe(true);

    const summary = masterySummary([session]);
    expect(summary.masteredCount).toBe(1);
    expect(summary.liveMasteredCount).toBe(1);
    expect(summary.milestones.find((m) => m.id === "first-explain")?.achieved).toBe(true);
    expect(summary.milestones.find((m) => m.id === "misconception-fixed")?.achieved).toBe(true);
    expect(summary.milestones.find((m) => m.id === "transfer-clear")?.achieved).toBe(true);
    expect(summary.milestones.find((m) => m.id === "calibrated-mind")?.achieved).toBe(true);
    expect(summary.nextConceptId).not.toBe("acid");
  });

  it("빠른 이해도 확인(quick_check) 완료만으로는 응용 정복으로 처리하지 않는다", () => {
    let quick = createSession("first_success", "acid", "guided", "quick_check");
    const step = currentStep(quick)!;
    quick = submit(quick, step.sampleAnswer!, 80);
    quick = advance(quick);
    expect(quick.status).toBe("COMPLETED");

    const summary = masterySummary([quick]);
    expect(summary.masteredCount).toBe(0);
    expect(summary.experiencedCount).toBe(1);

    const growth = sessionGrowthSummary(quick);
    expect(growth.isQuickCheck).toBe(true);
    expect(growth.transferAttempted).toBe(false);
    expect(growth.sameRubricCompared).toBe(false);
    expect(growth.delta).toBeNull();
    expect(growth.remainingMisconceptions).toBe(0);
  });

  it("서로 다른 루브릭 단계(EXPLAIN과 TRANSFER)만 있으면 점수 차이를 성장률로 합산하지 않는다", () => {
    const steps = getScenario("first_success").steps;
    let session = createSession("first_success");
    session = submit(session, "ACID 네 특성을 모두 정확히 설명합니다.", 85, {
      ...evaluationFor("explain_pass", "e1", "acid", steps[0].sampleAnswer),
      origin: "live",
      decision: "PASS",
      citations: [],
    });
    session = advance(session);
    session = submit(session, "공연 좌석 예약 실패 시 전체 취소합니다.", 90, {
      ...evaluationFor("transfer_pass", "t1", "acid", steps[1].sampleAnswer),
      origin: "live",
      decision: "PASS",
      citations: [],
    });
    session = advance(session);

    const growth = sessionGrowthSummary(session);
    expect(growth.sameRubricCompared).toBe(false);
    expect(growth.delta).toBeNull();
    expect(growth.passedTransferUnassisted).toBe(true);
  });
});
