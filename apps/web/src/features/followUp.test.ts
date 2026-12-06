import { describe, expect, it } from "vitest";
import { createSession, submit } from "../scenarioEngine";
import { buildRevisionCoach } from "./followUp";

describe("교정 단계 맞춤형 꼬리 질문 생성", () => {
  it("ACID 오개념 진단 뒤 격리성 맞춤 꼬리 질문과 누락 목록을 만든다", () => {
    const session = submit(createSession("misconception"), "초기 답변", 80);
    const coach = buildRevisionCoach(session.attempts[0]);
    expect(coach).not.toBeNull();
    expect(coach!.misconceptions).toHaveLength(1);
    expect(coach!.misconceptions[0].code).toBe("ACID-R4");
    expect(coach!.missing.map((m) => m.code)).toEqual(["ACID-R3", "ACID-R5"]);
    expect(coach!.followUpQuestion).toContain("격리성");
  });

  it("인덱스 누락 진단 뒤 쓰기 비용 맞춤 꼬리 질문을 생성한다", () => {
    const session = submit(createSession("weak_concept"), "조회만 빨라집니다", 80);
    const coach = buildRevisionCoach(session.attempts[0]);
    expect(coach).not.toBeNull();
    expect(coach!.misconceptions).toHaveLength(0);
    expect(coach!.missing[0].code).toBe("IDX-R3");
    expect(coach!.followUpQuestion).toContain("추가 비용");
  });

  it("모든 항목이 일치하면 보완 코치를 표시하지 않는다", () => {
    const session = submit(createSession("first_success"), "완벽한 답변", 90);
    expect(buildRevisionCoach(session.attempts[0])).toBeNull();
  });
});
