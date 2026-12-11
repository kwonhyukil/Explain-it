import { describe, expect, it } from "vitest";
import { getScenario } from "../data/catalog";
import { evaluationFor } from "../data/evaluations";
import { createSession, initialState, submit } from "../scenarioEngine";
import { classReport, verifiedInstructorRecords } from "./InstructorDashboard";

describe("교수자 리포트 병합", () => {
  it("가상 29명에 평가된 체험 예시 오개념 기록을 반영하고 미평가 자유 입력은 제외한다", () => {
    const before = classReport(initialState());
    const sampleAnswer = getScenario("misconception").steps[0].sampleAnswer!;
    const guidedSession = submit(createSession("misconception"), sampleAnswer, 90);
    const afterGuided = classReport({ ...initialState(), sessions: [guidedSession] });
    expect(before.participants).toBe(29);
    expect(afterGuided.participants).toBe(30);
    expect(afterGuided.localCount).toBe(1);
    expect(afterGuided.demoRecordCount).toBe(1);
    expect(afterGuided.records.filter(record => record.misconceptions.includes("ACID-R4"))).toHaveLength(
      before.records.filter(record => record.misconceptions.includes("ACID-R4")).length + 1,
    );

    const freeSession = submit(createSession("misconception", "acid", "free"), "미평가 자유 입력입니다.", 90);
    const afterFree = classReport({ ...initialState(), sessions: [freeSession] });
    expect(afterFree.average).toBe(before.average);
    expect(afterFree.ungradedCount).toBe(1);
    expect(afterFree.localCount).toBe(0);
    expect(afterFree.records.filter(record => record.misconceptions.includes("ACID-R4"))).toHaveLength(
      before.records.filter(record => record.misconceptions.includes("ACID-R4")).length,
    );
  });

  it("내 평가된 HOLD 기록을 검토 큐에 표시한다", () => {
    const holdSample = getScenario("hold").steps[0].sampleAnswer!;
    const session = submit(createSession("hold"), holdSample, null);
    const report = classReport({ ...initialState(), sessions: [session] });
    expect(report.hold.some(item => item.recordSource === "mock_sample")).toBe(true);
  });

  it("과신 비율과 고위험 착각군은 OVERCONFIDENT 25점 기준으로 일치한다", () => {
    const gapSample = getScenario("gap_analysis").steps[0].sampleAnswer!;
    const session = submit(createSession("gap_analysis"), gapSample, 90);
    const report = classReport({ ...initialState(), sessions: [session] });
    const comparable = report.records.filter(record => record.score !== null && !record.hold && record.selfScore !== null);
    expect(report.overconfident).toBe(Math.round(100 * report.highRisk / comparable.length));
    expect(report.highRisk).toBe(comparable.filter(record => record.selfScore! - record.score! >= 25).length);
  });
});

describe("Gemini instructor dashboard", () => {
  it("does not count fixtures or mock sample submissions as real evaluations", () => {
    const sample = getScenario("misconception").steps[0].sampleAnswer!;
    const session = submit(createSession("misconception"), sample, 90);
    expect(verifiedInstructorRecords({ ...initialState(), sessions: [session] })).toEqual({
      availableConcepts: [], recordCount: 0, hold: 0, transferGroups: [], issues: [],
    });
  });

  it("filters real records by concept while retaining all available choices", () => {
    const makeSession = (conceptId: "acid" | "index") => {
      const session = createSession("misconception", conceptId, "free");
      const answer = "학생이 직접 작성한 설명입니다.";
      return submit(session, answer, null, {
        ...evaluationFor("misconception", session.id, conceptId),
        origin: "live",
        citations: [],
        decision: "RETRY",
      }, { provider: "gemini", evaluationSource: "live_user" });
    };
    const state = { ...initialState(), sessions: [makeSession("acid"), makeSession("index")] };
    expect(verifiedInstructorRecords(state).recordCount).toBe(2);
    const filtered = verifiedInstructorRecords(state, "index");
    expect(filtered.recordCount).toBe(1);
    expect(filtered.availableConcepts.map(([id]) => id).sort()).toEqual(["acid", "index"]);
    expect(verifiedInstructorRecords(state, "unknown").recordCount).toBe(0);
  });
});
