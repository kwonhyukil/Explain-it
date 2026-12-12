import { describe, expect, it } from "vitest";
import { advance, createSession, currentStep, initialState, resolveNextTransition, submit } from "../scenarioEngine";
import { evaluationFor } from "../data/evaluations";
import type { Attempt, LearningSession, LiveEvaluation } from "../types";
import { sessionGrowthSummary } from "./achievements";
import { instructorSummary } from "./instructorSummary";
import { distinctTransfer, transferStatus } from "./learningIntegrity";
import { buildReviewRecommendations } from "./review";

it("개념 접두어나 공백만 바꾼 설명은 새 응용으로 쓰지 않는다",()=>{
  expect(distinctTransfer("[원자성] ACID   설명", "acid 설명", "원자성")).toBeUndefined();
  expect(distinctTransfer("", "acid 설명")).toBeUndefined();
  expect(distinctTransfer("좌석 예약", "acid 설명", "원자성")).toBe("[원자성] 좌석 예약");
});

const evaluation = (key: string, phase: Attempt["phase"]): LiveEvaluation => {
  const fixture = evaluationFor(key, "fixture", "acid");
  return {
    ...fixture, phase, origin: "live", citations: [],
    decision: fixture.passed ? "PASS" : "RETRY",
  };
};

function answer(session: LearningSession, response: LiveEvaluation) {
  const transfer = response.phase === "TRANSFER";
  return submit(session, "평가 후보를 주입하는 테스트용 합성 문장입니다.", null, response, {
    provider: "gemini", modelName: "fixture", evaluatedQuestionId: transfer ? "q2" : "q1",
    contractId: transfer ? "transfer" : "explain", contractVersion: 1,
    documentVersions: [{ documentId: "doc", version: 1, contentHash: "hash" }],
  });
}

const initial = () => answer(createSession("misconception", "acid", "free"), evaluation("misconception", "EXPLAIN"));
const revised = () => answer(advance(initial()), evaluation("revise_pass", "REVISE"));
const report = (...sessions: LearningSession[]) => instructorSummary({ ...initialState(), sessions });

const held = (phase: Attempt["phase"]): LiveEvaluation => ({
  ...evaluation("misconception", phase), decision: "HOLD", total: null, passed: null, nextAction: "REQUEST_REVIEW",
});

describe("v4.3 학습 무결성 · 합성 후보", () => {
  it("첫 설명에서 통과하면 재설명과 비교 점수를 생성하지 않는다", () => {
    const first = answer(createSession("misconception", "acid", "free"), evaluation("explain_pass", "EXPLAIN"));
    expect(sessionGrowthSummary(first)).toMatchObject({ sameRubricCompared: false, finalScore: null, delta: null });
    expect(transferStatus(advance(first))).toBe("in_progress");
  });

  it("자료 버전이나 계약이 변경된 경우 첫 오개념을 교정 완료로 산정하지 않는다", () => {
    for (const change of [
      { contractId: "other" }, { contractVersion: 2 }, { documentVersions: [] },
      { documentVersions: [{ documentId: "doc", version: 2, contentHash: "updated" }] },
    ]) {
      const s = revised();
      Object.assign(s.attempts[1], change);
      expect(sessionGrowthSummary(s)).toMatchObject({ delta: null, correctedMisconceptions: 0 });
      expect(report(s).corrections).toMatchObject({ initial: 1, pending: 1, corrected: 0 });
    }
  });

  it("재평가 전, 그대로 남은 오개념, 교정 완료를 구분하고 과거 오류를 추천에서 뺀다", () => {
    const again = answer(advance(initial()), evaluation("misconception", "REVISE"));
    expect(report(initial(), again, revised()).corrections).toEqual({ initial: 3, pending: 1, unresolved: 1, corrected: 1 });
    expect(report(revised()).issues).toEqual([]);
    expect(buildReviewRecommendations([revised()])[0].weakItems).toEqual([]);
  });

  it("최신 교정 결과가 보류이면 과거 성공 시도를 끌어오지 않는다", () => {
    const s = revised();
    s.attempts.push(answer(advance(initial()), held("REVISE")).attempts[1]);
    expect(sessionGrowthSummary(s)).toMatchObject({ delta: null, correctedMisconceptions: 0 });
    expect(report(s)).toMatchObject({ recordCount: 2, hold: 1, corrections: { pending: 1 }, issues: [] });
  });

  it("준비 실패, 미실시, 진행 중은 점수나 응용 통과율이 없다", () => {
    const failed = { ...revised(), transferPreparationFailed: true };
    expect(transferStatus(failed)).toBe("unavailable");
    expect(transferStatus(initial())).toBe("not_started");
    expect(report(failed, initial(), advance(revised()))).toMatchObject({
      confirmed: 0, transferRate: null, transfer: { unavailable: 1, not_started: 1, in_progress: 1 },
    });
  });

  it("응용 판정 보류와 미실시는 분모에서 제외하고 오답은 동일 문항 재도전으로 보낸다", () => {
    const good = answer(advance(revised()), evaluation("transfer_pass", "TRANSFER"));
    const bad = answer(advance(revised()), evaluation("misconception", "TRANSFER"));
    const pending = answer(advance(revised()), held("TRANSFER"));
    expect(transferStatus(good)).toBe("passed");
    expect(transferStatus(bad)).toBe("retry");
    expect(transferStatus(pending)).toBe("hold");
    expect(resolveNextTransition(bad).kind).toBe("RETRY_SAME_STEP");
    expect(currentStep(advance(bad))?.question).toBe(currentStep(bad)?.question);
    expect(() => advance(pending)).toThrow();
    expect(sessionGrowthSummary(bad).delta).toBe(sessionGrowthSummary(good).delta);
    expect(report(good, bad, pending, initial())).toMatchObject({
      transferRate: 50, confirmed: 2, transfer: { passed: 1, retry: 1, hold: 1, not_started: 1 },
    });
  });

  it("최신 응용 시도만 집계하며 예시 출처와 모의 기록은 제외한다", () => {
    const bad = answer(advance(revised()), evaluation("misconception", "TRANSFER"));
    const retry = answer(advance(bad), evaluation("transfer_pass", "TRANSFER"));
    const mock = submit(createSession("misconception"), currentStep(createSession("misconception"))!.sampleAnswer!, null);
    expect(report(retry, mock, { ...initial(), origin: "sample" })).toMatchObject({
      sessionCount: 1, recordCount: 3, issues: [], transferRate: 100,
    });
  });

  it("결과가 누락된 세션은 다음 단계로 넘어가지 않는다", () => {
    expect(() => resolveNextTransition({ ...initial(), attempts: [] })).toThrow(/결과/);
  });
});

