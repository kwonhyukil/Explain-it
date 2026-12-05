import { beforeEach, describe, expect, it, vi } from "vitest";
import { evaluationFor } from "../data/evaluations";
import { createSession, initialState, submit } from "../scenarioEngine";
import { writeState } from "../storage";
import { createLearningService } from "./learningService";
import { evaluateLive } from "./LiveAIService";

vi.mock("./LiveAIService", () => ({ evaluateLive: vi.fn() }));

describe("Live 학습 서비스 재시도 횟수", () => {
  const values = new Map<string, string>();
  beforeEach(() => {
    values.clear();
    vi.clearAllMocks();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
      removeItem: (key: string) => { values.delete(key); },
    });
  });

  it("같은 개념의 기존 Live RETRY 2건 뒤 다음 제출에 attemptCount 3을 전달", async () => {
    const prior = [0, 1].map(() => {
      const session = submit(createSession("misconception"), "충분히 긴 시연 답변입니다.", 90);
      session.attempts[0].evaluation = { ...session.attempts[0].evaluation, origin: "live", decision: "RETRY", citations: [] };
      return session;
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
    expect(evaluateLive).toHaveBeenCalledWith("acid", "EXPLAIN", "충분히 긴 새 답변입니다.", 75, 3);
  });
});
