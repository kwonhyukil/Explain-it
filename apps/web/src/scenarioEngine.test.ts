import { beforeEach, describe, expect, it, vi } from "vitest";
import { getScenario, scenarios } from "./data/catalog";
import { progressFor } from "./features/analytics";
import {
  advance,
  createSession,
  currentStep,
  pause,
  resume,
  submit,
} from "./scenarioEngine";
import { mockService } from "./services/mockService";
import { readState } from "./storage";

describe("시나리오 평가 정책", () => {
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
      "DEMO-TRANSFER-R1",
    );
  });

  it("오개념은 통과하지 못하고 재설명으로 분기한다", () => {
    let session = createSession("misconception");
    session = submit(session, "격리성과 원자성을 설명합니다.", 90);
    expect(session.attempts[0].evaluation.passed).toBe(false);
    expect(session.attempts[0].evaluation.judgments[2]).toMatchObject({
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

  it("모든 시연 시나리오가 마지막 단계까지 진행된다", () => {
    for (const scenario of scenarios) {
      let session = createSession(scenario.id);
      for (const step of scenario.steps) {
        expect(currentStep(session)?.question).toBe(step.question);
        session = submit(session, "개념을 설명하는 시연 답변", 70);
        const result = session.attempts.at(-1)!.evaluation;
        expect(result.judgments).toHaveLength(5);
        expect(new Set(result.judgments.map((item) => item.code)).size).toBe(5);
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
    await mockService.requestHint(session.id);
    const saved = (await mockService.getState()).sessions[0];
    expect(saved).toMatchObject({
      draft: "저장한 설명",
      hintLevel: 1,
      selfScore: 65,
    });
    await mockService.submitAnswer(session.id, saved.draft, saved.selfScore);
    await mockService.continueSession(session.id);
    await expect(mockService.requestHint(session.id)).rejects.toThrow();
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
    ).toContain("데모 fixture");
    const index = await mockService.startSession("weak_concept");
    const indexResult = await mockService.submitAnswer(
      index.id,
      "인덱스는 조회를 빠르게 합니다.",
      85,
    );
    expect(indexResult.attempts[0].evaluation.judgments[2].title).toBe(
      "쓰기 갱신 비용",
    );
    expect(indexResult.attempts[0].evaluation.summary).toContain("쓰기 비용");
  });
});
