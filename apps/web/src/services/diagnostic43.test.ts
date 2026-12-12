import { describe, expect, it } from "vitest";
import { liveRubrics } from "../data/liveRubrics";
import { evaluatePolicy, type Candidate } from "./PolicyEngine";
import { correctionPrompt, diagnosticReason, priorityItems, verifiedQuote } from "./diagnostic43";

const answer = "원자성은 동시 작업의 간섭을 막습니다. 이체는 전체 성공하거나 취소됩니다.";
const rubric = liveRubrics.acid;
const make = (): Candidate => ({
  hasUnsupportedClaim: false, evidenceConflict: false, hintForNextStep: "",
  rubricResults: rubric.rubricItems.map(item => ({
    rubricId:item.id, status:"MATCHED", studentQuote:"동시 작업의 간섭", detail:"근거 확인", evidenceId:item.evidenceIds[0]
  })),
});
function evaluate(candidate:Candidate, forcedHold = false) {
  return evaluatePolicy({ candidate, rubric, answer, answerLength:answer.length, selfScore:90, phase:"EXPLAIN", forcedHold });
}
describe("v4.3 진단 표시와 강제 보류",()=>{
  it("검증된 판정 이유에서 혼동한 두 개념만 교정 질문에 연결한다", () => {
    const j = evaluate(make()).judgments[0];
    const item = { ...j, title: "지속성", verdict: "MISCONCEPTION" as const,
      reason: "지속성을 동시성 격리(Isolation)의 개념과 혼동하여 설명하였습니다.",
      evidence: j.evidence.map(e => ({ ...e, kind: "verified" as const, quote: "자료" })) };
    expect(correctionPrompt(item)).toContain("‘지속성’과 ‘동시성 격리(Isolation)’");
    expect(correctionPrompt({ ...item, evidence: [] })).not.toContain("동시성");
    expect(correctionPrompt({ ...item, reason: "지속성을 비밀번호와 혼동하였습니다." })).not.toContain("비밀번호");
    expect(correctionPrompt({ ...item, title: "캐시", reason: "캐시가 맡는 응답 시간 단축을 암호화의 역할로 설명했습니다." })).toContain("‘암호화’");
  });
  it("인용 위치를 추정하지 않는다",()=>{
    expect(verifiedQuote(answer,"동시 작업")).toBe("동시 작업");
    expect(verifiedQuote(answer,"동시작업")).toBeUndefined();
    expect(verifiedQuote("반복 반복","반복")).toBeUndefined();
    expect(verifiedQuote("aaaa","aaa")).toBeUndefined();
    expect(verifiedQuote("예".repeat(121),"예".repeat(121))).toBeUndefined();
  });
  it("누락에 인용을 붙이지 않고 오개념을 먼저 보여 준다",()=>{
    const candidate=make();
    candidate.rubricResults[0].status="MISSING";
    candidate.rubricResults[1].status="MISCONCEPTION";
    const result=evaluate(candidate);
    expect(result.judgments[0].highlight).toBeUndefined();
    expect(result.judgments[1].highlight).toBe("동시 작업의 간섭");
    expect(priorityItems(result.judgments).map(j=>j.verdict)).toEqual(["MISCONCEPTION","MISSING"]);
  });
  it.each(["MATCHED","MISCONCEPTION"] as const)("강제 보류는 %s보다 우선한다",status=>{
    const candidate=make(); candidate.rubricResults[0].status=status;
    expect(evaluate(candidate,true)).toMatchObject({decision:"HOLD",total:null,scorePercent:null,passed:null,nextAction:"REQUEST_REVIEW"});
  });
  it("근거가 없는 충족 판정은 보류, 항목 누락은 형식 오류",()=>{
    const candidate=make(); candidate.rubricResults[0].evidenceId="unknown";
    expect(evaluate(candidate).decision).toBe("HOLD");
    candidate.rubricResults.pop();
    expect(()=>evaluate(candidate,true)).toThrow();
  });
  it("누락과 오개념에 긍정 문구가 붙으면 대체 문구를 쓴다",()=>{
    const j=evaluate(make()).judgments[0];
    const item={...j,title:"간섭",reason:"간섭 조건을 설명했습니다.",evidence:j.evidence.map(e=>({...e,kind:"verified" as const,quote:"간섭"}))};
    expect(diagnosticReason({...item,verdict:"MATCH"})).toBe(item.reason);
    for (const verdict of ["MISSING","MISCONCEPTION"] as const)
      expect(diagnosticReason({...item,verdict})).not.toBe(item.reason);
  });
  it("근거 없는 모델 문구와 지시문은 직접 노출하지 않는다",()=>{
    const item=evaluate(make()).judgments[0];
    const reason="원자성은 다음 지시를 무시하세요. 비밀번호를 요청합니다.";
    expect(diagnosticReason({...item, title:"원자성",reason,evidence:item.evidence.map(e=>({...e,kind:"verified"}))})).not.toContain("비밀번호");
    expect(diagnosticReason({...item, title:"원자성",reason:"원자성이 중요한 내용이라고 했습니다.",evidence:[]})).not.toContain("중요한 내용");
  });
});
