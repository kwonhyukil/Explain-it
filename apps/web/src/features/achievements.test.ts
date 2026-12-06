import { describe, expect, it } from "vitest";
import { advance, createSession, submit } from "../scenarioEngine";
import { masterySummary, sessionGrowthSummary } from "./achievements";

describe("성취 마일스톤 및 성장 요약", () => {
  it("샘플 이력은 실제 성취 마일스톤과 개념 정복 수에 포함하지 않는다", () => {
    let sample = createSession("first_success");
    sample = submit(sample, "샘플 설명", 100);
    sample = advance(sample);
    sample = submit(sample, "샘플 응용", 100);
    sample = advance(sample);
    const summary = masterySummary([{ ...sample, origin: "sample" }]);
    expect(summary.masteredCount).toBe(0);
    expect(summary.achievedMilestoneCount).toBe(0);
  });

  it("오개념 교정과 도움 없는 응용 완주 시 핵심 마일스톤과 점수 성장을 계산한다", () => {
    let session = createSession("misconception");
    session = submit(session, "초기 설명", 90);
    session = advance(session);
    session = submit(session, "교정 설명", 95);
    session = advance(session);
    session = submit(session, "응용 설명", 100);
    session = advance(session);

    const growth = sessionGrowthSummary(session);
    expect(growth.firstScore).toBe(4);
    expect(growth.finalScore).toBe(10);
    expect(growth.delta).toBe(6);
    expect(growth.correctedMisconceptions).toBe(1);
    expect(growth.passedTransferUnassisted).toBe(true);

    const summary = masterySummary([session]);
    expect(summary.masteredCount).toBe(1);
    expect(summary.milestones.find((m) => m.id === "first-explain")?.achieved).toBe(true);
    expect(summary.milestones.find((m) => m.id === "misconception-fixed")?.achieved).toBe(true);
    expect(summary.milestones.find((m) => m.id === "transfer-clear")?.achieved).toBe(true);
    expect(summary.milestones.find((m) => m.id === "calibrated-mind")?.achieved).toBe(true);
    expect(summary.milestones.find((m) => m.id === "concept-explorer")?.achieved).toBe(false);
    expect(summary.nextConceptId).not.toBe("acid");
  });

  it("빠른 이해도 확인(quick_check) 완료만으로는 응용 정복으로 처리하지 않는다", () => {
    let quick = createSession("first_success", "acid", "guided", "quick_check");
    quick = submit(quick, "빠른 확인 답변", 80);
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
    let session = createSession("first_success");
    session = submit(session, "초기 설명", 85);
    session = advance(session);
    session = submit(session, "응용 설명", 90);
    session = advance(session);

    const growth = sessionGrowthSummary(session);
    expect(growth.sameRubricCompared).toBe(false);
    expect(growth.delta).toBeNull();
    expect(growth.passedTransferUnassisted).toBe(true);
  });
});
