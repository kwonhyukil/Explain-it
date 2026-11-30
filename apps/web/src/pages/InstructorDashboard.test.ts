import { describe, expect, it } from "vitest";
import { createSession, initialState, submit } from "../scenarioEngine";
import { classReport } from "./InstructorDashboard";

describe("교수자 리포트 병합", () => {
  it("가상 29명에 실제 로컬 오개념 기록을 즉시 더한다", () => {
    const before = classReport(initialState());
    const session = submit(createSession("misconception"), "시연 답변", 90);
    const after = classReport({ ...initialState(), sessions: [session] });
    expect(before.participants).toBe(29);
    expect(after.participants).toBe(30);
    expect(after.localCount).toBe(1);
    expect(after.records.filter(record => record.misconceptions.includes("ACID-R4"))).toHaveLength(
      before.records.filter(record => record.misconceptions.includes("ACID-R4")).length + 1,
    );
  });
  it("내 HOLD 기록을 검토 큐에 표시한다", () => {
    const session = submit(createSession("hold"), "보류 시연 답변", null);
    const report = classReport({ ...initialState(), sessions: [session] });
    expect(report.hold.some(item => item.name === "내 로컬 기록")).toBe(true);
  });
  it("과신 비율과 고위험 착각군은 OVERCONFIDENT 25점 기준으로 일치한다", () => {
    const session = submit(createSession("gap_analysis"), "시연 답변", 90);
    const report = classReport({ ...initialState(), sessions: [session] });
    const comparable = report.records.filter(record => record.score !== null && record.selfScore !== null);
    expect(report.overconfident).toBe(Math.round(100 * report.highRisk / comparable.length));
    expect(report.highRisk).toBe(comparable.filter(record => record.selfScore! - record.score! >= 25).length);
  });
});
