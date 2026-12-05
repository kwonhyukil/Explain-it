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
});
