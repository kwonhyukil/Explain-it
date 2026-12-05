import { beforeEach, describe, expect, it, vi } from "vitest";
import { getScenario, scenarios } from "./data/catalog";
import { rubrics, transferRubrics, evidenceById, scoreJudgments } from "./data/rubrics";
import { progressFor } from "./features/analytics";
import { gapData } from "./features/analytics";
import {
  advance,
  createSession,
  currentStep,
  pause,
  resume,
  submit,
} from "./scenarioEngine";
import { mockService } from "./services/mockService";
import { readState, writeState } from "./storage";

describe("시나리오 평가 정책", () => {
  it("ACID 질문과 네 특성·트랜잭션 루브릭이 일치한다", () => {
    const question = getScenario("misconception").steps[0].question;
    for (const term of ["트랜잭션", "원자성", "일관성", "격리성", "지속성"]) expect(question).toContain(term);
    expect(rubrics.acid.criteria.map(c => c.title)).toEqual([
      "트랜잭션 정의와 필요성", "Atomicity · 원자성", "Consistency · 일관성", "Isolation · 격리성", "Durability · 지속성",
    ]);
    expect(rubrics.acid.criteria.reduce((sum, c) => sum + c.maxScore, 0)).toBe(10);
  });

  it("모든 평가 항목은 고유 ID와 관련 근거 ID를 직접 사용한다", () => {
    for (const rubric of [...Object.values(rubrics), ...Object.values(transferRubrics)]) {
      expect(new Set(rubric.criteria.map(c => c.criterionId)).size).toBe(5);
      for (const c of rubric.criteria) for (const id of c.evidenceIds) expect(evidenceById[id]).toBeDefined();
    }
    expect(rubrics.rollback.criteria[1].evidenceIds).toContain("commit");
    expect(rubrics.rollback.criteria[2].evidenceIds).toContain("rollback");
    expect(rubrics.index.criteria[2].evidenceIds).toContain("write");
  });

  it("시연 하이라이트는 예시 원문의 유효 범위만 가리킨다", () => {
    const step = getScenario("misconception").steps[0];
    const result = submit(createSession("misconception"), step.sampleAnswer!, 90).attempts[0].evaluation;
    const marked = result.judgments.find(j => j.verdict === "MISCONCEPTION" && j.highlightRange)!;
    expect(step.sampleAnswer!.slice(marked.highlightRange!.start, marked.highlightRange!.end)).toBe(marked.highlight);
    expect(marked.verdict).toBe("MISCONCEPTION");
    expect(result.total).toBe(4);
  });

  it("핵심 항목 부분 충족과 HOLD는 통과시키지 않는다", () => {
    const result = submit(createSession("missing"), "자유 입력", 80).attempts[0].evaluation;
    expect(result.passed).toBe(false);
    const rubric = rubrics.rollback.criteria;
    expect(scoreJudgments(result.judgments.map((j, index) => ({ ...j, verdict: index === 2 ? "MISSING" : "MATCH", score: index === 2 ? 1 : 2 })), rubric)).toEqual({ total: 9, passed: false });
    expect(submit(createSession("hold"), "예시", 70).attempts[0].evaluation.total).toBeNull();
    expect(() => scoreJudgments(result.judgments.map((j, index) => index === 0 ? { ...j, score: 1 } : j), rubric)).toThrow("판정과 점수 불일치");
  });

  it("응용 실패 뒤에는 다른 상황의 문제가 나온다", () => {
    const steps = getScenario("transfer_retry").steps;
    expect(steps[1].question).toContain("쇼핑몰");
    expect(steps[3].question).toContain("공연 좌석");
    expect(steps[1].questionId).not.toBe(steps[3].questionId);
  });

  it("수정 설명 성공은 최초 독립 설명 성공과 구분한다", () => {
    let session = submit(createSession("misconception"), "초기 자유 입력", 90);
    expect(session.learningStatus).toBe("NEEDS_CORRECTION");
    session = advance(session);
    session = submit(session, "수정 자유 입력", 80);
    expect(session.learningStatus).toBe("REVISION_PASSED");
    expect(session.attempts[1].assisted).toBe(false);
  });

  it("격차는 동일 fixture의 점수로 계산하고 HOLD는 제외한다", () => {
    const gap = submit(createSession("gap_analysis"), "자유 입력", 90);
    expect(gap.attempts[0].evaluation.total).toBe(4);
    expect(gapData([gap])[0].gap).toBe(50);
    expect(gapData([submit(createSession("hold"), "자유 입력", 90)])[0].gap).toBeNull();
    const withoutSelf = submit(createSession("gap_analysis"), "자유 입력", null);
    expect(withoutSelf.attempts[0].selfScore).toBeNull();
    expect(gapData([withoutSelf])[0].gap).toBeNull();
  });
  it("첫 설명과 응용을 통과해 여정을 완료한다", () => {
    let session = createSession("first_success");
    session = submit(session, "트랜잭션은 모두 성공하거나 취소됩니다.", 85);
    expect(session.attempts[0].evaluation).toMatchObject({
      total: 10,
      passed: true,
    });
    session = advance(session);
    expect(currentStep(session)?.phase).toBe("TRANSFER");
    session = submit(session, "부분 이체는 취소하고 다시 시도해야 합니다.", 90);
    session = advance(session);
    expect(session.status).toBe("COMPLETED");
    expect(session.attempts[1].evaluation.rubricVersion).toBe(
      "DEMO-ACID-TRANSFER-R2",
    );
  });

  it("오개념은 통과하지 못하고 재설명으로 분기한다", () => {
    let session = createSession("misconception");
    session = submit(session, "격리성과 원자성을 설명합니다.", 90);
    expect(session.attempts[0].evaluation.passed).toBe(false);
    expect(session.attempts[0].evaluation.judgments[3]).toMatchObject({
      verdict: "MISCONCEPTION",
      score: 0,
    });
    session = advance(session);
    expect(currentStep(session)?.phase).toBe("REVISE");
  });

  it("설명 누락은 8점 미만으로 교정이 필요하다", () => {
    const session = submit(
      createSession("missing"),
      "트랜잭션을 설명합니다.",
      80,
    );
    expect(session.attempts[0].evaluation).toMatchObject({
      total: 7,
      passed: false,
    });
  });

  it("HOLD가 하나라도 있으면 총점과 통과가 null이다", () => {
    const session = submit(createSession("hold"), "근거가 불확실합니다.", 70);
    expect(session.status).toBe("REVIEW_REQUIRED");
    expect(session.attempts[0].evaluation).toMatchObject({
      total: null,
      passed: null,
    });
    expect(() => advance(session)).toThrow();
  });

  it("응용 실패 후 응용 교정과 새로운 응용 단계로 진행한다", () => {
    let session = createSession("transfer_retry");
    for (const expected of ["EXPLAIN", "TRANSFER", "REVISE", "TRANSFER"]) {
      expect(currentStep(session)?.phase).toBe(expected);
      session = submit(session, "각 단계의 자유 입력 예시", 70);
      if (session.stepIndex === 1)
        expect(session.attempts.at(-1)?.evaluation.passed).toBe(false);
      session = advance(session);
    }
    expect(session.status).toBe("COMPLETED");
  });

  it("중단 후 답변과 단계가 유지된다", () => {
    const started = createSession("pause_resume");
    const withDraft = { ...started, draft: "작성 중인 설명" };
    const paused = pause(withDraft);
    expect(paused.status).toBe("PAUSED");
    expect(resume(paused)).toMatchObject({
      status: "WAITING_INPUT",
      draft: "작성 중인 설명",
      stepIndex: 0,
    });
  });

  it("빈 답변과 잘못된 자기평가를 거부한다", () => {
    expect(() => submit(createSession("first_success"), " ", 70)).toThrow();
    expect(() => submit(createSession("first_success"), "설명", 101)).toThrow();
  });

  it("손상된 재개 상태에서도 같은 질문의 중복 제출을 차단한다", () => {
    const evaluated = submit(createSession("misconception"), "초기 설명", null);
    expect(() => submit({ ...evaluated, status: "WAITING_INPUT" }, "중복 설명", null)).toThrow("이미 답변");
  });


  it("모든 시연 시나리오가 마지막 단계까지 진행된다", () => {
    expect(scenarios.map(s => s.demoId)).toEqual(["DEMO-01", "DEMO-02", "DEMO-03", "DEMO-04", "DEMO-05", "DEMO-06", "DEMO-07", "DEMO-08"]);
    for (const scenario of scenarios) {
      let session = createSession(scenario.id);
      for (const step of scenario.steps) {
        expect(step.sampleAnswer?.trim()).toBeTruthy();
        expect(step.questionId).toBeTruthy();
        expect(step.rubricId).toBeTruthy();
        expect(currentStep(session)?.question).toBe(step.question);
        session = submit(session, "개념을 설명하는 시연 답변", 70);
        const result = session.attempts.at(-1)!.evaluation;
        expect(result.judgments).toHaveLength(5);
        expect(new Set(result.judgments.map((item) => item.code)).size).toBe(5);
        for (const judgment of result.judgments) {
          if (judgment.highlightRange) {
            expect(judgment.verdict).not.toBe("MISSING");
            expect(step.sampleAnswer!.slice(judgment.highlightRange.start, judgment.highlightRange.end)).toBe(judgment.highlight);
          }
        }
        if (result.passed === null) {
          expect(result.total).toBeNull();
          break;
        }
        session = advance(session);
      }
      expect(["COMPLETED", "REVIEW_REQUIRED"]).toContain(session.status);
    }
  });
});

describe("로컬 Mock Service", () => {
  const values = new Map<string, string>();
  beforeEach(() => {
    values.clear();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        values.set(key, value);
      },
      removeItem: (key: string) => {
        values.delete(key);
      },
    });
  });

  it("제출 후에는 이전 질문의 초안 저장을 차단한다", async () => {
    const session = await mockService.startSession("first_success");
    await mockService.submitAnswer(session.id, "제출 답변", null);
    await expect(mockService.saveDraft(session.id, "늦은 초안", null)).rejects.toThrow("현재 질문");
  });

  it("시나리오와 개념 선택이 일치하고 초기화할 수 있다", async () => {
    await mockService.chooseConcept("index");
    expect(await mockService.getState()).toMatchObject({
      selectedConceptId: "index",
      selectedScenarioId: "weak_concept",
    });
    await mockService.chooseScenario("hold");
    expect(await mockService.getState()).toMatchObject({
      selectedConceptId: "isolation",
      selectedScenarioId: "hold",
    });
    await expect(
      mockService.startSession("first_success", "index"),
    ).rejects.toThrow();
    await mockService.reset();
    expect((await mockService.getState()).sessions).toHaveLength(0);
  });

  it("힌트는 응용 단계에 제공하지 않으며 저장된 세션을 복원한다", async () => {
    const session = await mockService.startSession("first_success");
    await mockService.saveDraft(session.id, "저장한 설명", 65);
    await expect(mockService.requestHint(session.id)).rejects.toThrow();
    await mockService.submitAnswer(session.id, "최초 설명", 65);
    await mockService.continueSession(session.id);
    await expect(mockService.requestHint(session.id)).rejects.toThrow();
    const correction = await mockService.startSession("misconception");
    await mockService.submitAnswer(correction.id, "초기 설명", 65);
    await mockService.continueSession(correction.id);
    await mockService.requestHint(correction.id);
    const saved = (await mockService.getState()).sessions[0];
    expect(saved).toMatchObject({
      draft: "",
      hintLevel: 1,
      selfScore: null,
    });
    expect(saved.learningStatus).toBe("NEEDS_CORRECTION");
    const revised = await mockService.submitAnswer(correction.id, "수정 답변", null);
    expect(revised.attempts[1].hintCount).toBe(1);
  });

  it("학습 기록에서 개념별 상태를 계산한다", async () => {
    const session = await mockService.startSession("hold");
    await mockService.submitAnswer(session.id, "보류 시나리오 답변", 80);
    const progress = progressFor((await mockService.getState()).sessions);
    expect(
      progress.find((item) => item.conceptId === getScenario("hold").conceptId)
        ?.status,
    ).toBe("판정 보류");
  });

  it("교정 통과를 독립 설명과 구분하고 실제 체험을 샘플보다 우선한다", async () => {
    await mockService.loadSampleHistory();
    const actual = await mockService.startSession("misconception");
    await mockService.submitAnswer(actual.id, "초기 자유 답변", null);
    await mockService.continueSession(actual.id);
    await mockService.submitAnswer(actual.id, "수정 자유 답변", null);
    const progress = progressFor((await mockService.getState()).sessions).find(item => item.conceptId === "acid")!;
    expect(progress.source).toBe("experience");
    expect(progress.status).toBe("재설명 통과");
    expect(progress.explanationScore).toBe(4);
    expect(progress.revisionScore).toBe(10);
  });

  it("손상된 로컬 데이터를 초기 상태로 안전하게 복구한다", () => {
    localStorage.setItem("explain-it-demo-v1", "{broken");
    expect(readState().sessions).toHaveLength(0);
    localStorage.setItem(
      "explain-it-demo-v1",
      JSON.stringify({
        version: 1,
        sessions: [{ id: "bad" }],
        selectedScenarioId: "hold",
        selectedConceptId: "acid",
      }),
    );
    expect(readState().sessions).toHaveLength(0);
  });

  it("기존 v1 기록을 보존하면서 v2 형식으로 읽는다", () => {
    const old = submit(createSession("first_success"), "기존 답변", 80);
    localStorage.setItem("explain-it-demo-v1", JSON.stringify({ version: 1, sessions: [old], activeSessionId: old.id, selectedScenarioId: "first_success", selectedConceptId: "acid" }));
    const restored = readState();
    expect(restored.version).toBe(2);
    expect(restored.sessions[0].attempts[0].answer).toBe("기존 답변");
    expect(restored.sessions[0].attempts[0].evaluatedAnswer).toContain("트랜잭션");
  });

  it("기본 저장값이 손상되면 직전 유효 상태 백업을 복원한다", () => {
    const state = readState();
    writeState({ ...state, selectedScenarioId: "first_success" });
    writeState({ ...state, selectedScenarioId: "hold", selectedConceptId: "isolation" });
    localStorage.setItem("explain-it-demo-v1", "{broken");
    expect(readState().selectedScenarioId).toBe("first_success");
  });

  it("구조가 손상된 평가 기록은 사용하지 않는다", () => {
    const evaluated = submit(createSession("first_success"), "초기 설명", null);
    const broken = { ...evaluated, attempts: [{ ...evaluated.attempts[0], evaluation: null }] };
    localStorage.setItem("explain-it-demo-v1", JSON.stringify({ version: 2, sessions: [broken], activeSessionId: broken.id, selectedScenarioId: "first_success", selectedConceptId: "acid" }));
    expect(readState().sessions).toHaveLength(0);
  });

  it("샘플 이력은 실제 체험 기록과 구분하고 선택적으로 삭제한다", async () => {
    const actual = await mockService.startSession("first_success");
    await mockService.loadSampleHistory();
    await mockService.loadSampleHistory();
    const loaded = await mockService.getState();
    expect(loaded.sessions.filter(s => s.origin === "sample")).toHaveLength(3);
    await mockService.clearSampleHistory();
    expect((await mockService.getState()).sessions.map(s => s.id)).toEqual([actual.id]);
  });

  it("저장된 선택 상태가 불일치하면 시나리오 개념으로 복구한다", () => {
    localStorage.setItem(
      "explain-it-demo-v1",
      JSON.stringify({
        version: 1,
        sessions: [],
        activeSessionId: null,
        selectedScenarioId: "hold",
        selectedConceptId: "acid",
      }),
    );
    expect(readState().selectedConceptId).toBe("isolation");
  });

  it("개념별 질문·루브릭·힌트가 동일한 주제를 다룬다", async () => {
    const rollback = await mockService.startSession("missing");
    expect(currentStep(rollback)?.question).toContain("ROLLBACK");
    const evaluated = await mockService.submitAnswer(
      rollback.id,
      "주문을 취소합니다.",
      75,
    );
    expect(evaluated.attempts[0].evaluation.judgments[2].title).toBe(
      "ROLLBACK의 역할",
    );
    expect(
      evaluated.attempts[0].evaluation.judgments[0].evidence[0].source,
    ).toContain("fixture");
    const index = await mockService.startSession("weak_concept");
    const indexResult = await mockService.submitAnswer(
      index.id,
      "인덱스는 조회를 빠르게 합니다.",
      85,
    );
    expect(indexResult.attempts[0].evaluation.judgments[2].title).toBe(
      "쓰기 갱신 비용",
    );
    expect(indexResult.attempts[0].evaluation.summary).toContain("쓰기 갱신 비용");
  });

  it("Live AI 평가는 isSampleAnswer를 false로 유지하고 evaluationSource를 live_user로 기록한다", () => {
    const base = createSession("misconception");
    const livePass = {
      ...submit(createSession("first_success"), "임시", 80).attempts[0].evaluation,
      origin: "live" as const,
      decision: "PASS" as const,
      citations: [],
    };
    const evaluated = submit(base, "내가 직접 작성한 정확한 ACID 설명입니다.", 85, livePass);
    expect(evaluated.attempts[0].isSampleAnswer).toBe(false);
    expect(evaluated.attempts[0].evaluationSource).toBe("live_user");
    expect(evaluated.attempts[0].evaluatedAnswer).toBe("내가 직접 작성한 정확한 ACID 설명입니다.");
  });

  it("EXPLAIN 단계에서 PASS(CONTINUE) 판정을 받으면 REVISE를 건너뛰고 TRANSFER로 직행한다", () => {
    const base = createSession("misconception");
    const livePass = {
      ...submit(createSession("first_success"), "임시", 80).attempts[0].evaluation,
      origin: "live" as const,
      decision: "PASS" as const,
      citations: [],
    };
    const evaluated = submit(base, "ACID 네 특성을 정확히 설명합니다.", 90, livePass);
    const next = advance(evaluated);
    expect(currentStep(next)?.phase).toBe("TRANSFER");
  });

  it("REVISE 단계에서 RETRY(REVISE) 판정을 받으면 같은 단계에서 stepRound를 올려 재시도한다", () => {
    let session = submit(createSession("misconception"), "초기 답변", 90);
    session = advance(session);
    expect(currentStep(session)?.phase).toBe("REVISE");

    const liveRetry = {
      ...submit(createSession("misconception"), "임시", 80).attempts[0].evaluation,
      phase: "REVISE" as const,
      nextAction: "REVISE" as const,
      passed: false,
      origin: "live" as const,
      decision: "RETRY" as const,
      citations: [],
    };
    session = submit(session, "여전히 격리성을 원자성과 혼동한 답변입니다.", 80, liveRetry);
    const retried = advance(session);
    expect(retried.stepIndex).toBe(1);
    expect(retried.stepRound).toBe(1);
    expect(retried.status).toBe("WAITING_INPUT");
    expect(currentStep(retried)?.phase).toBe("REVISE");

    const secondTry = submit(retried, "이번에는 격리성과 원자성을 정확히 구분했습니다.", 85, {
      ...liveRetry,
      passed: true,
      nextAction: "CONTINUE",
      decision: "PASS",
    });
    expect(secondTry.attempts).toHaveLength(3);
    expect(secondTry.attempts[2].round).toBe(1);
    expect(currentStep(advance(secondTry))?.phase).toBe("TRANSFER");
  });
});
