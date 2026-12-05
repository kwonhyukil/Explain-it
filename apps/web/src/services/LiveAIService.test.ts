import { afterEach, describe, expect, it, vi } from "vitest";
import { liveRubrics } from "../data/liveRubrics";
import { evaluateLive } from "./LiveAIService";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Server-side Gemini proxy adapter", () => {
  it("브라우저에 API 키를 노출하지 않고 /api/v1/evaluate 프록시로 요청한다", async () => {
    const rubricResults = liveRubrics.acid.rubricItems.map((item) => ({
      rubricId: item.id,
      status: "MATCHED",
      evidenceId: item.evidenceIds[0],
      detail: "일치",
    }));
    const fetcher = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        candidate: {
          rubricResults,
          hasUnsupportedClaim: false,
          evidenceConflict: false,
          hintForNextStep: "핵심 원리를 사례와 연결해 보세요.",
        },
      }),
    });
    vi.stubGlobal("fetch", fetcher);

    const result = await evaluateLive(
      "acid",
      "EXPLAIN",
      "트랜잭션과 ACID의 각 요소를 설명합니다.",
      90,
    );
    expect(result.decision).toBe("PASS");
    expect(result.total).toBe(10);
    expect(result.hintForNextStep).toBe("핵심 원리를 사례와 연결해 보세요.");

    const [url, request] = fetcher.mock.calls[0];
    expect(url).toBe("/api/v1/evaluate");
    expect(request.headers["x-goog-api-key"]).toBeUndefined();
    const parsedBody = JSON.parse(request.body);
    expect(parsedBody.concept_id).toBe("acid");
    expect(parsedBody.phase).toBe("EXPLAIN");
  });

  it("서버 키 미설정(503) 시 Mock 모드 전환을 안내한다", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 503 }));
    await expect(
      evaluateLive("acid", "EXPLAIN", "충분히 긴 설명을 입력합니다.", null),
    ).rejects.toThrow("Mock 모드");
  });

  it("429 응답은 호출 한도 초과를 안내하고 기록을 만들지 않는다", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 429 }));
    await expect(
      evaluateLive("acid", "EXPLAIN", "충분히 긴 설명을 입력합니다.", null),
    ).rejects.toThrow("한도");
  });

  it("프록시 서버 연결 실패 시 백엔드 실행 또는 Mock 모드 전환을 안내한다", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new TypeError("Failed to fetch")),
    );
    await expect(
      evaluateLive("acid", "EXPLAIN", "충분히 긴 설명을 입력합니다.", null),
    ).rejects.toThrow("Mock 모드");
  });
});
