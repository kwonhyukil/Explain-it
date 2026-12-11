import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getScenario } from "../data/catalog";
import { evaluationFor } from "../data/evaluations";
import { createSession, initialState, submit } from "../scenarioEngine";
import { readState, writeState } from "../storage";
import { createLearningService } from "./learningService";
import { evaluateLive } from "./LiveAIService";

vi.mock("./LiveAIService", () => ({ evaluateLive: vi.fn() }));

describe("Live 학습 서비스 재시도 횟수", () => {
  const values = new Map<string, string>();
  const confirm = vi.fn();
  beforeEach(() => {
    values.clear();
    vi.clearAllMocks();
    confirm.mockReturnValue(true);
    vi.stubGlobal("window", { confirm });
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
      removeItem: (key: string) => { values.delete(key); },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("외부 처리 안내를 거절하면 답변을 전송하거나 기록하지 않는다", async () => {
    const current = createSession("misconception");
    writeState({ ...initialState(), sessions: [current], activeSessionId: current.id });
    confirm.mockReturnValue(false);

    const result = await createLearningService(() => "live").submitAnswer(current.id, "새 답변입니다.", null);

    expect(evaluateLive).not.toHaveBeenCalled();
    expect(result.attempts).toEqual(current.attempts);
  });

  it.each([["mock", "live_user"], ["live", "local_ai_user"]] as const)(
    "%s 모드에서 기존 %s의 평가 세션을 변경하지 않는다",
    async (mode, evaluationSource) => {
      const evaluation = {
        ...evaluationFor("misconception", "existing", "acid"),
        origin: "live" as const,
        decision: "RETRY" as const,
        citations: [],
      };
      const session = submit(createSession("misconception"), "기존 답변", null, evaluation);
      session.attempts[0].evaluationSource = evaluationSource;
      writeState({ ...initialState(), sessions: [session], activeSessionId: session.id });
      const saved = readState().sessions[0];

      await expect(createLearningService(() => mode).submitAnswer(session.id, "새 답변", null)).rejects.toThrow(/보존/);

      expect(evaluateLive).not.toHaveBeenCalled();
      expect(readState().sessions[0]).toEqual(saved);
    },
  );

  it("같은 개념·범위의 미해결 Live RETRY 2건 뒤 다음 제출에 attemptCount 3을 전달한다", async () => {
    const sample = getScenario("misconception").steps[0].sampleAnswer;
    const prior = [0, 1].map((idx) => {
      const liveRetry = {
        ...evaluationFor("misconception", `prior-${idx}`, "acid", sample),
        origin: "live" as const,
        decision: "RETRY" as const,
        citations: [],
      };
      return submit(createSession("misconception"), "충분히 긴 시연 답변입니다.", 90, liveRetry);
    });
    const current = createSession("misconception");
    writeState({ ...initialState(), sessions: [...prior, current], activeSessionId: current.id });
    vi.mocked(evaluateLive).mockResolvedValue({
      ...evaluationFor("explain_pass", "new", "acid"),
      origin: "live",
      decision: "PASS",
      citations: [],
    });
    await createLearningService(() => "live").submitAnswer(current.id, "충분히 긴 새 답변입니다.", 75);
    expect(evaluateLive).toHaveBeenCalledWith(
      "acid",
      "EXPLAIN",
      "충분히 긴 새 답변입니다.",
      75,
      3,
      undefined,
      expect.objectContaining({
        rubricScope: "full_explanation",
        externalProcessingConfirmed: true,
      }),
    );
  });

  it("이전 학습에서 이미 Live PASS로 해결된 실패는 새 세션의 재시도 횟수에 누적하지 않는다", async () => {
    const sample = getScenario("misconception").steps[0].sampleAnswer;
    const retry1 = {
      ...evaluationFor("misconception", "r1", "acid", sample),
      origin: "live" as const,
      decision: "RETRY" as const,
      citations: [],
    };
    const retry2 = {
      ...evaluationFor("misconception", "r2", "acid", sample),
      origin: "live" as const,
      decision: "RETRY" as const,
      citations: [],
    };
    const passSample = getScenario("first_success").steps[0].sampleAnswer;
    const passEval = {
      ...evaluationFor("explain_pass", "p1", "acid", passSample),
      origin: "live" as const,
      decision: "PASS" as const,
      citations: [],
    };
    const s1 = submit(createSession("misconception"), "첫 번째 실패 답변입니다.", 80, retry1);
    s1.attempts[0].submittedAt = "2026-12-01T10:00:00.000Z";
    const s2 = submit(createSession("misconception"), "두 번째 실패 답변입니다.", 80, retry2);
    s2.attempts[0].submittedAt = "2026-12-01T11:00:00.000Z";
    const s3 = submit(createSession("first_success"), "해결 통과한 정확한 ACID 설명입니다.", 90, passEval);
    s3.attempts[0].submittedAt = "2026-12-02T10:00:00.000Z";

    const current = createSession("misconception");
    writeState({ ...initialState(), sessions: [s1, s2, s3, current], activeSessionId: current.id });
    vi.mocked(evaluateLive).mockResolvedValue({
      ...evaluationFor("explain_pass", "new", "acid"),
      origin: "live",
      decision: "PASS",
      citations: [],
    });

    await createLearningService(() => "live").submitAnswer(current.id, "새로운 복습 답변입니다.", 85);
    expect(evaluateLive).toHaveBeenCalledWith(
      "acid",
      "EXPLAIN",
      "새로운 복습 답변입니다.",
      85,
      1,
      undefined,
      expect.any(Object),
    );
  });
});
