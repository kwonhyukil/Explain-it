import { describe, expect, it } from "vitest";
import { evaluatePolicy, type Candidate } from "./PolicyEngine";
import { liveRubricFor, liveRubrics } from "../data/liveRubrics";

const matched = (): Candidate => ({ hasUnsupportedClaim: false, evidenceConflict: false, hintForNextStep: "다시 생각해 보세요.",
  rubricResults: liveRubrics.acid.rubricItems.map(item => ({ rubricId: item.id, status: "MATCHED", evidenceId: item.evidenceIds[0], detail: "근거에 맞음" })) });
const answer = "트랜잭션은 여러 변경을 하나로 묶고, 각 ACID 조건을 만족하도록 합니다.";
const evaluate = (candidate: Candidate, answerLength = answer.length, selfScore: number | null = 90, attemptCount = 1) =>
  evaluatePolicy({ candidate, rubric: liveRubrics.acid, answerLength, selfScore, phase: "EXPLAIN", attemptCount });

describe("Live AI 결정론적 정책", () => {
  it("근거 충돌과 짧은 답변은 HOLD", () => {
    expect(evaluate({ ...matched(), evidenceConflict: true }).decision).toBe("HOLD");
    const short = evaluate(matched(), 2);
    expect(short.total).toBeNull();
    expect(short.passed).toBeNull();
  });
  it("필수 항목 오개념과 점수 미달은 RETRY", () => {
    const misconception = matched(); misconception.rubricResults[1].status = "MISCONCEPTION";
    expect(evaluate(misconception).decision).toBe("RETRY");
    const low = matched(); low.rubricResults.slice(0, 2).forEach(item => { item.status = "MISSING"; });
    expect(evaluate(low).total).toBe(6);
  });
  it("정상 답변은 PASS이고 메타인지 격차를 계산", () => {
    const result = evaluate(matched());
    expect(result.decision).toBe("PASS");
    expect(result.metacognitiveGap).toBe(-10);
    expect(result.citations).toHaveLength(5);
  });
  it("누락 루브릭 항목은 기술 오류", () => {
    const missing = matched(); missing.rubricResults.pop();
    expect(() => evaluate(missing)).toThrow();
  });
  it("MATCHED의 가짜 근거 ID나 근거 누락은 HOLD, 비충족 항목의 가짜 ID는 인용하지 않는다", () => {
    const invalid = matched(); invalid.rubricResults[0].evidenceId = "unknown";
    const hallucinated = evaluate(invalid);
    expect(hallucinated.decision).toBe("HOLD");
    expect(hallucinated.passed).toBeNull();
    expect(hallucinated.judgments[0].verdict).toBe("HOLD");
    expect(hallucinated.citations?.some(item => item.sourceId === "unknown")).toBe(false);
    const absent = matched(); absent.rubricResults[0].evidenceId = null;
    expect(evaluate(absent).decision).toBe("HOLD");
    const unmatched = matched(); unmatched.rubricResults[0].status = "MISSING"; unmatched.rubricResults[0].evidenceId = "unknown";
    const nonmatched = evaluate(unmatched);
    expect(nonmatched.decision).toBe("PASS");
    expect(nonmatched.citations?.some(item => item.sourceId === "unknown")).toBe(false);
  });
  it("지원되지 않는 주장은 점수와 통과를 보류한다", () => {
    const result = evaluate({ ...matched(), hasUnsupportedClaim: true });
    expect(result.decision).toBe("HOLD");
    expect(result.total).toBeNull();
    expect(result.holdReason).toContain("뒷받침");
  });
  it("명확한 오개념과 미지원 주장이 함께 있으면 RETRY가 우선한다", () => {
    const candidate = matched();
    candidate.rubricResults[1].status = "MISCONCEPTION";
    candidate.hasUnsupportedClaim = true;
    expect(evaluate(candidate).decision).toBe("RETRY");
    expect(evaluate({ ...candidate, evidenceConflict: true }).decision).toBe("HOLD");
    expect(evaluate(candidate, 14).decision).toBe("HOLD");
  });
  it("세 번째 RETRY부터 교수자 검토 HOLD로 에스컬레이션한다", () => {
    const candidate = matched(); candidate.rubricResults[1].status = "MISCONCEPTION";
    expect(evaluate(candidate, answer.length, 90, 2).decision).toBe("RETRY");
    const third = evaluate(candidate, answer.length, 90, 3);
    expect(third.decision).toBe("HOLD");
    expect(third.holdReason).toBe("3회 이상 재설명에도 핵심 오개념이 해소되지 않아 교수자 검토가 필요합니다.");
    expect(third.total).toBeNull();
  });
  it("메타인지 위험 등급의 경계값을 결정론적으로 분류한다", () => {
    const candidate = matched(); candidate.rubricResults[0].status = "MISSING"; candidate.rubricResults[1].status = "MISSING";
    expect(evaluate(candidate, answer.length, 85).metacognitiveRisk).toBe("OVERCONFIDENT");
    expect(evaluate(candidate, answer.length, 84).metacognitiveRisk).toBe("CALIBRATED");
    expect(evaluate(matched(), answer.length, 80).metacognitiveRisk).toBe("UNDERCONFIDENT");
    expect(evaluate(matched(), answer.length, 81).metacognitiveRisk).toBe("CALIBRATED");
  });

  it("합격 기준은 Mock과 동일하게 80점(8/10) 이상이며 70점은 RETRY다", () => {
    const weightedRubric = {
      ...liveRubrics.acid,
      rubricItems: liveRubrics.acid.rubricItems.map((item, idx) => ({
        ...item,
        weight: idx === 0 ? 30 : idx === 4 ? 10 : 20,
        required: idx > 0 && idx < 4,
      })),
    };
    const score70 = matched();
    score70.rubricResults[0].status = "MISSING";
    const result70 = evaluatePolicy({
      candidate: score70,
      rubric: weightedRubric,
      answerLength: answer.length,
      selfScore: 80,
      phase: "EXPLAIN",
    });
    expect(result70.total).toBe(7);
    expect(result70.decision).toBe("RETRY");
    expect(result70.passed).toBe(false);

    const score80 = matched();
    score80.rubricResults[0].status = "MISSING";
    const result80 = evaluate(score80, answer.length, 80);
    expect(result80.total).toBe(8);
    expect(result80.decision).toBe("PASS");
    expect(result80.passed).toBe(true);
    expect(result80.hintForNextStep).toBe("다시 생각해 보세요.");
  });

  it("가변 평가 항목(3항목 20/40/40 빠른 확인 루브릭)의 통과·미통과와 배점 합계 검증을 처리한다", () => {
    const quickRubric = liveRubricFor("acid", "EXPLAIN", {
      rubricId: "acid-quick_check",
      scope: "quick_check",
    })!;
    expect(quickRubric.rubricItems).toHaveLength(3);
    expect(quickRubric.rubricItems.map((i) => i.weight)).toEqual([20, 40, 40]);

    // TC-01: 선택 항목(20점) 누락이어도 필수 2개(40+40=80점) 충족 + 오개념 0건 -> PASS!
    const coreOnlyPass: Candidate = {
      hasUnsupportedClaim: false,
      evidenceConflict: false,
      hintForNextStep: "",
      rubricResults: [
        { rubricId: "ACID-Q1", status: "MISSING", evidenceId: null, detail: "상황 요약 생략" },
        { rubricId: "ACID-Q2", status: "MATCHED", evidenceId: "atomicity", detail: "전체 취소 판단" },
        { rubricId: "ACID-Q3", status: "MATCHED", evidenceId: "atomicity", detail: "부분 완료 불가 이유 설명" },
      ],
    };
    const passRes = evaluatePolicy({
      candidate: coreOnlyPass,
      rubric: quickRubric,
      answerLength: 42,
      selfScore: 80,
      phase: "EXPLAIN",
    });
    expect(passRes.decision).toBe("PASS");
    expect(passRes.total).toBe(8);
    expect(passRes.scorePercent).toBe(80);
    expect(passRes.rubricScope).toBe("quick_check");
    expect(passRes.nextAction).toBe("FINISH");

    // TC-02: 부분 완료를 확정해야 한다는 오개념 -> RETRY!
    const miscCandidate: Candidate = {
      hasUnsupportedClaim: false,
      evidenceConflict: false,
      hintForNextStep: "원자성의 전체 취소 원칙을 떠올려 보세요.",
      rubricResults: [
        { rubricId: "ACID-Q1", status: "MATCHED", evidenceId: "transaction", detail: "상황 인식" },
        { rubricId: "ACID-Q2", status: "MISCONCEPTION", evidenceId: "atomicity", detail: "출금만 확정해도 된다고 오해" },
        { rubricId: "ACID-Q3", status: "MISSING", evidenceId: null, detail: "부분 완료 불가 이유 누락" },
      ],
    };
    const failRes = evaluatePolicy({
      candidate: miscCandidate,
      rubric: quickRubric,
      answerLength: 40,
      selfScore: 90,
      phase: "EXPLAIN",
    });
    expect(failRes.decision).toBe("RETRY");
    expect(failRes.passed).toBe(false);
    expect(failRes.total).toBe(2);

    // 배점 합계가 100이 아닌 잘못된 루브릭은 거부한다
    const brokenRubric = {
      ...quickRubric,
      rubricItems: quickRubric.rubricItems.map((item) => ({ ...item, weight: 30 })),
    };
    expect(() =>
      evaluatePolicy({
        candidate: coreOnlyPass,
        rubric: brokenRubric,
        answerLength: 40,
        selfScore: 80,
        phase: "EXPLAIN",
      }),
    ).toThrow("합계가 100");
  });
});
