import { afterEach, describe, expect, it, vi } from "vitest";
import { liveRubrics } from "../data/liveRubrics";
import { evaluateLive } from "./LiveAIService";

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("Gemini REST adapter", () => {
  it("키가 없으면 외부 요청 없이 Mock 복귀를 안내", async () => {
    vi.stubEnv("VITE_GEMINI_API_KEY", "");
    const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
    await expect(evaluateLive("acid", "EXPLAIN", "충분히 긴 설명을 입력합니다.", null)).rejects.toThrow("Mock 모드");
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("구조화 후보를 정책 엔진에 넘기고 점수는 로컬에서 계산", async () => {
    vi.stubEnv("VITE_GEMINI_API_KEY", "test-only-key");
    const rubricResults = liveRubrics.acid.rubricItems.map(item => ({ rubricId: item.id, status: "MATCHED", evidenceId: item.evidenceIds[0], detail: "일치" }));
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify({ rubricResults, hasUnsupportedClaim: false, evidenceConflict: false, hintForNextStep: "생각해 보세요" }) }] } }] }) });
    vi.stubGlobal("fetch", fetcher);
    const result = await evaluateLive("acid", "EXPLAIN", "트랜잭션과 ACID의 각 요소를 설명합니다.", 90);
    expect(result.decision).toBe("PASS");
    expect(result.total).toBe(10);
    const request = fetcher.mock.calls[0][1];
    expect(request.headers["x-goog-api-key"]).toBe("test-only-key");
    expect(JSON.parse(request.body).generationConfig.responseMimeType).toBe("application/json");
  });
  it("429 응답은 안내하고 기록을 만들지 않음", async () => {
    vi.stubEnv("VITE_GEMINI_API_KEY", "test-only-key");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 429 }));
    await expect(evaluateLive("acid", "EXPLAIN", "충분히 긴 설명을 입력합니다.", null)).rejects.toThrow("한도");
  });
});
