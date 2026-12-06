import { beforeEach, describe, expect, it, vi } from "vitest";
import { getScenario, scenarios } from "./data/catalog";
import { evaluationFor } from "./data/evaluations";
import { rubrics, transferRubrics, evidenceById, scoreJudgments } from "./data/rubrics";
import { gapData, progressFor } from "./features/analytics";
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
    const result = submit(createSession("misconception"), step.sampleAnswer!, 90).attempts[0].evaluation!;
    const marked = result.judgments.find(j => j.verdict === "MISCONCEPTION" && j.highlightRange)!;
    expect(step.sampleAnswer!.slice(marked.highlightRange!.start, marked.highlightRange!.end)).toBe(marked.highlight);
    expect(marked.verdict).toBe("MISCONCEPTION");
    expect(result.total).toBe(4);
  });

  it("핵심 항목 부분 충족과 HOLD는 통과시키지 않는다", () => {
    const missingStep = getScenario("missing").steps[0];
    const result = submit(createSession("missing"), missingStep.sampleAnswer!, 80).attempts[0].evaluation!;
    expect(result.passed).toBe(false);
    const rubric = rubrics.rollback.criteria;
    expect(scoreJudgments(result.judgments.map((j, index) => ({ ...j, verdict: index === 2 ? "MISSING" : "MATCH", score: index === 2 ? 1 : 2 })), rubric)).toEqual({ total: 9, passed: false });
    const holdStep = getScenario("hold").steps[0];
    expect(submit(createSession("hold"), holdStep.sampleAnswer!, 70).attempts[0].evaluation!.total).toBeNull();
    expect(() => scoreJudgments(result.judgments.map((j, index) => index === 0 ? { ...j, score: 1 } : j), rubric)).toThrow("판정과 점수 불일치");
  });

  it("응용 실패 뒤에는 다른 상황의 문제가 나온다", () => {
    const steps = getScenario("transfer_retry").steps;
    expect(steps[1].question).toContain("쇼핑몰");
    expect(steps[3].question).toContain("공연 좌석");
    expect(steps[1].questionId).not.toBe(steps[3].questionId);
  });

  it("수정 설명 성공은 최초 독립 설명 성공과 구분한다", () => {
    const steps = getScenario("misconception").steps;
    let session = submit(createSession("misconception"), steps[0].sampleAnswer!, 90);
    expect(session.learningStatus).toBe("NEEDS_CORRECTION");
    session = advance(session);
    session = submit(session, steps[1].sampleAnswer!, 80);
    expect(session.learningStatus).toBe("REVISION_PASSED");
    expect(session.attempts[1].assisted).toBe(false);
  });

  it("격차는 사전 등록 예시 또는 실제 AI 점수로 계산하고 HOLD 및 미평가 자유 입력은 제외한다", () => {
    const gapStep = getScenario("gap_analysis").steps[0];
    const gap = submit(createSession("gap_analysis"), gapStep.sampleAnswer!, 90);
    expect(gap.attempts[0].evaluation!.total).toBe(4);
    expect(gapData([gap])[0].gap).toBe(50);

    const holdStep = getScenario("hold").steps[0];
    expect(gapData([submit(createSession("hold"), holdStep.sampleAnswer!, 90)])[0].gap).toBeNull();

    const withoutSelf = submit(createSession("gap_analysis"), gapStep.sampleAnswer!, null);
    expect(withoutSelf.attempts[0].selfScore).toBeNull();
    expect(gapData([withoutSelf])[0].gap).toBeNull();

    // Ungraded free input must be excluded from gapData entirely
    const ungradedFree = submit(createSession("gap_analysis"), "자유 입력", 90);
    expect(ungradedFree.attempts[0].evaluation).toBeNull();
    expect(gapData([ungradedFree])).toHaveLength(0);
  });

  it("첫 설명과 응용을 통과해 여정을 완료한다", () => {
    const steps = getScenario("first_success").steps;
    let session = createSession("first_success");
    session = submit(session, steps[0].sampleAnswer!, 85);
    expect(session.attempts[0].evaluation).toMatchObject({
      total: 10,
      passed: true,
    });
    session = advance(session);
    expect(currentStep(session)?.phase).toBe("TRANSFER");
    session = submit(session, steps[1].sampleAnswer!, 90);
    session = advance(session);
    expect(session.status).toBe("COMPLETED");
    expect(session.attempts[1].evaluation!.rubricVersion).toBe(
      "DEMO-ACID-TRANSFER-R2",
    );
  });

  it("오개념은 통과하지 못하고 재설명으로 분기한다", () => {
    const steps = getScenario("misconception").steps;
    let session = createSession("misconception");
    session = submit(session, steps[0].sampleAnswer!, 90);
    expect(session.attempts[0].evaluation!.passed).toBe(false);
    expect(session.attempts[0].evaluation!.judgments[3]).toMatchObject({
      verdict: "MISCONCEPTION",
      score: 0,
    });
    session = advance(session);
    expect(currentStep(session)?.phase).toBe("REVISE");
  });

  it("설명 누락은 8점 미만으로 교정이 필요하다", () => {
    const step = getScenario("missing").steps[0];
    const session = submit(createSession("missing"), step.sampleAnswer!, 80);
    expect(session.attempts[0].evaluation).toMatchObject({
      total: 7,
      passed: false,
    });
  });

  it("HOLD가 하나라도 있으면 총점과 통과가 null이다", () => {
    const step = getScenario("hold").steps[0];
    const session = submit(createSession("hold"), step.sampleAnswer!, 70);
    expect(session.status).toBe("REVIEW_REQUIRED");
    expect(session.attempts[0].evaluation).toMatchObject({
      total: null,
      passed: null,
    });
    expect(() => advance(session)).toThrow();
  });

  it("응용 실패 후 응용 교정과 새로운 응용 단계로 진행한다", () => {
    const steps = getScenario("transfer_retry").steps;
    let session = createSession("transfer_retry");
    for (const [idx, expected] of (["EXPLAIN", "TRANSFER", "REVISE", "TRANSFER"] as const).entries()) {
      expect(currentStep(session)?.phase).toBe(expected);
      session = submit(session, steps[idx].sampleAnswer!, 70);
      if (session.stepIndex === 1)
        expect(session.attempts.at(-1)?.evaluation!.passed).toBe(false);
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

  it("모든 시연 시나리오가 예시 답변으로 마지막 단계까지 진행된다", () => {
    expect(scenarios.map(s => s.demoId)).toEqual(["DEMO-01", "DEMO-02", "DEMO-03", "DEMO-04", "DEMO-05", "DEMO-06", "DEMO-07", "DEMO-08"]);
    for (const scenario of scenarios) {
      let session = createSession(scenario.id);
      for (const step of scenario.steps) {
        expect(step.sampleAnswer?.trim()).toBeTruthy();
        expect(step.questionId).toBeTruthy();
        expect(step.rubricId).toBeTruthy();
        expect(currentStep(session)?.question).toBe(step.question);
        session = submit(session, step.sampleAnswer!, 70);
        const result = session.attempts.at(-1)!.evaluation!;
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
    const firstSteps = getScenario("first_success").steps;
    const session = await mockService.startSession("first_success");
    await mockService.saveDraft(session.id, "저장한 설명", 65);
    await expect(mockService.requestHint(session.id)).rejects.toThrow();
    await mockService.submitAnswer(session.id, firstSteps[0].sampleAnswer!, 65);
    await mockService.continueSession(session.id);
    await expect(mockService.requestHint(session.id)).rejects.toThrow();

    const miscSteps = getScenario("misconception").steps;
    const correction = await mockService.startSession("misconception");
    await mockService.submitAnswer(correction.id, miscSteps[0].sampleAnswer!, 65);
    await mockService.continueSession(correction.id);
    await mockService.requestHint(correction.id);
    const saved = (await mockService.getState()).sessions[0];
    expect(saved).toMatchObject({
      draft: "",
      hintLevel: 1,
      selfScore: null,
    });
    expect(saved.learningStatus).toBe("NEEDS_CORRECTION");
    const revised = await mockService.submitAnswer(correction.id, miscSteps[1].sampleAnswer!, null);
    expect(revised.attempts[1].hintCount).toBe(1);
  });

  it("학습 기록에서 개념별 상태를 계산한다", async () => {
    const holdStep = getScenario("hold").steps[0];
    const session = await mockService.startSession("hold");
    await mockService.submitAnswer(session.id, holdStep.sampleAnswer!, 80);
    const progress = progressFor((await mockService.getState()).sessions);
    expect(
      progress.find((item) => item.conceptId === getScenario("hold").conceptId)
        ?.status,
    ).toBe("판정 보류");
  });

  it("교정 통과를 독립 설명과 구분하고 실제 체험 예시를 샘플보다 우선한다", async () => {
    await mockService.loadSampleHistory();
    const miscSteps = getScenario("misconception").steps;
    const actual = await mockService.startSession("misconception");
    await mockService.submitAnswer(actual.id, miscSteps[0].sampleAnswer!, null);
    await mockService.continueSession(actual.id);
    await mockService.submitAnswer(actual.id, miscSteps[1].sampleAnswer!, null);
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

  it("기존 v1 기록을 보존하면서 v4 형식으로 읽고 미검증 시연 평가를 분리한다", () => {
    const oldStep = getScenario("first_success").steps[0];
    const legacyEval = evaluationFor("explain_pass", "old-a1", "acid", oldStep.sampleAnswer);
    const oldSession = {
      ...createSession("first_success"),
      attempts: [{
        id: "old-a1",
        stepIndex: 0,
        phase: "EXPLAIN" as const,
        question: oldStep.question,
        answer: "기존 답변",
        selfScore: 80,
        evaluatedAnswer: oldStep.sampleAnswer!,
        assisted: false,
        submittedAt: new Date().toISOString(),
        evaluation: legacyEval,
      }],
    };
    localStorage.setItem("explain-it-demo-v1", JSON.stringify({ version: 1, sessions: [oldSession], activeSessionId: oldSession.id, selectedScenarioId: "first_success", selectedConceptId: "acid" }));
    const restored = readState();
    expect(restored.version).toBe(5);
    expect(restored.sessions[0].attempts[0].answer).toBe("기존 답변");
    expect(restored.sessions[0].attempts[0].evaluation).toBeNull();
    expect(restored.sessions[0].attempts[0].demoEvaluation?.total).toBe(10);
    expect(restored.sessions[0].attempts[0].demoSampleAnswer).toContain("트랜잭션");
  });

  it("기본 저장값이 손상되면 직전 유효 상태 백업을 복원한다", () => {
    const state = readState();
    writeState({ ...state, selectedScenarioId: "first_success" });
    writeState({ ...state, selectedScenarioId: "hold", selectedConceptId: "isolation" });
    localStorage.setItem("explain-it-demo-v1", "{broken");
    expect(readState().selectedScenarioId).toBe("first_success");
  });

  it("구조가 손상된 평가 기록은 사용하지 않는다", () => {
    const step = getScenario("first_success").steps[0];
    const evaluated = submit(createSession("first_success"), step.sampleAnswer!, null);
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
    const rbStep = currentStep(rollback)!;
    expect(rbStep.question).toContain("ROLLBACK");
    const evaluated = await mockService.submitAnswer(
      rollback.id,
      rbStep.sampleAnswer!,
      75,
    );
    expect(evaluated.attempts[0].evaluation!.judgments[2].title).toBe(
      "ROLLBACK의 역할",
    );
    expect(
      evaluated.attempts[0].evaluation!.judgments[0].evidence[0].source,
    ).toContain("fixture");
    const index = await mockService.startSession("weak_concept");
    const idxStep = currentStep(index)!;
    const indexResult = await mockService.submitAnswer(
      index.id,
      idxStep.sampleAnswer!,
      85,
    );
    expect(indexResult.attempts[0].evaluation!.judgments[2].title).toBe(
      "쓰기 갱신 비용",
    );
    expect(indexResult.attempts[0].evaluation!.summary).toContain("쓰기 갱신 비용");
  });

  it("Live AI 평가는 isSampleAnswer를 false로 유지하고 evaluationSource를 live_user로 기록한다", () => {
    const base = createSession("misconception");
    const livePass = {
      ...evaluationFor("explain_pass", "live-1", "acid", getScenario("first_success").steps[0].sampleAnswer),
      origin: "live" as const,
      decision: "PASS" as const,
      citations: [],
    };
    const evaluated = submit(base, "내가 직접 작성한 정확한 ACID 설명입니다.", 85, livePass);
    expect(evaluated.attempts[0].isSampleAnswer).toBe(false);
    expect(evaluated.attempts[0].evaluationSource).toBe("live_user");
    expect(evaluated.attempts[0].evaluatedAnswer).toBe("내가 직접 작성한 정확한 ACID 설명입니다.");
    expect(evaluated.attempts[0].userEvaluation?.origin).toBe("live");
    expect(evaluated.attempts[0].demoEvaluation).toBeUndefined();
  });

  it("EXPLAIN 단계에서 PASS(CONTINUE) 판정을 받으면 REVISE를 건너뛰고 TRANSFER로 직행한다", () => {
    const base = createSession("misconception");
    const livePass = {
      ...evaluationFor("explain_pass", "live-2", "acid", getScenario("first_success").steps[0].sampleAnswer),
      origin: "live" as const,
      decision: "PASS" as const,
      citations: [],
    };
    const evaluated = submit(base, "ACID 네 특성을 정확히 설명합니다.", 90, livePass);
    const next = advance(evaluated);
    expect(currentStep(next)?.phase).toBe("TRANSFER");
  });

  it("REVISE 단계에서 RETRY(REVISE) 판정을 받으면 같은 단계에서 stepRound를 올려 재시도한다", () => {
    const steps = getScenario("misconception").steps;
    let session = submit(createSession("misconception"), steps[0].sampleAnswer!, 90);
    session = advance(session);
    expect(currentStep(session)?.phase).toBe("REVISE");

    const liveRetry = {
      ...evaluationFor("misconception", "live-r1", "acid", steps[0].sampleAnswer),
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
