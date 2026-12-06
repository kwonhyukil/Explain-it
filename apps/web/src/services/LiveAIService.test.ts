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
    expect(parsedBody.question_id).toBe("acid-explain-Q1");
    expect(parsedBody.rubric_id).toBe("acid-explain");
    expect(parsedBody.rubric_version).toBe(liveRubrics.acid.version);
    expect(parsedBody.rubric_scope).toBe("full_explanation");
    expect(parsedBody.phase).toBe("EXPLAIN");
    // Task 01: client must NOT send untrusted approved_sources / rubric_items / question text
    expect(parsedBody.approved_sources).toBeUndefined();
    expect(parsedBody.rubric_items).toBeUndefined();
    expect(parsedBody.question).toBeUndefined();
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

  it("지원하지 않는 개념은 요청 전에 UNSUPPORTED_CONCEPT 오류를 반환한다", async () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    // Task 07: DB 4개념(acid, isolation, rollback, index)은 지원하며, 확장/미등록 개념은 차단
    await expect(
      evaluateLive("ai-agent", "EXPLAIN", "충분히 긴 설명을 입력합니다.", null),
    ).rejects.toMatchObject({ code: "UNSUPPORTED_CONCEPT" });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("빈 답변은 요청 전에 EMPTY_OR_SHORT 오류를 반환한다", async () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    await expect(
      evaluateLive("acid", "EXPLAIN", "   ", null),
    ).rejects.toMatchObject({ code: "EMPTY_OR_SHORT" });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("응답 시간 초과 시 TIMEOUT 오류를 반환한다", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(
        (_url: string, init?: RequestInit) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => {
              const err = new Error("Aborted");
              err.name = "AbortError";
              reject(err);
            });
          }),
      ),
    );
    await expect(
      evaluateLive("acid", "EXPLAIN", "충분히 긴 설명을 입력합니다.", null, 1, 15),
    ).rejects.toMatchObject({ code: "TIMEOUT" });
  });

  it("잘못된 응답 JSON 형식은 INVALID_RESPONSE 오류를 반환한다", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({ bad: true }) }),
    );
    await expect(
      evaluateLive("acid", "EXPLAIN", "충분히 긴 설명을 입력합니다.", null),
    ).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  });

  it("빠른 이해도 확인 요청 시 서버 평가 계약 식별자(question_id, rubric_id, rubric_version, rubric_scope)만 전달한다", async () => {
    const fetcher = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        candidate: {
          rubricResults: [
            { rubricId: "ACID-Q1", status: "MATCHED", evidenceId: "transaction", detail: "상황 이해" },
            { rubricId: "ACID-Q2", status: "MATCHED", evidenceId: "atomicity", detail: "전체 취소 판단" },
            { rubricId: "ACID-Q3", status: "MATCHED", evidenceId: "atomicity", detail: "부분 완료 불가 설명" },
          ],
          hasUnsupportedClaim: false,
          evidenceConflict: false,
          hintForNextStep: "",
        },
      }),
    });
    vi.stubGlobal("fetch", fetcher);

    const result = await evaluateLive(
      "acid",
      "EXPLAIN",
      "출금은 성공했지만 입금이 실패했으므로 전체 작업을 취소해야 합니다. 부분 완료는 불일치를 만듭니다.",
      85,
      1,
      5000,
      {
        question: "은행에서 출금은 성공했지만 상대방 계좌에 입금되지 않았다면 어떻게 처리해야 할까요?",
        questionId: "acid-quick-Q1",
        rubricId: "acid-quick_check",
        rubricScope: "quick_check",
      },
    );
    expect(result.decision).toBe("PASS");
    expect(result.judgments).toHaveLength(3);
    expect(result.rubricScope).toBe("quick_check");
    const parsedBody = JSON.parse(fetcher.mock.calls[0][1].body);
    expect(parsedBody.rubric_id).toBe("acid-quick_check");
    expect(parsedBody.rubric_version).toBe("DEMO-ACID-QUICK-R1");
    expect(parsedBody.rubric_scope).toBe("quick_check");
    expect(parsedBody.question_id).toBe("acid-quick-Q1");
    expect(parsedBody.question).toBeUndefined();
    expect(parsedBody.rubric_items).toBeUndefined();
    expect(parsedBody.approved_sources).toBeUndefined();
  });

  it("존재하지 않는 rubricId나 계약 불일치 시 전체 설명 루브릭으로 조용히 대체하지 않고 거부한다", async () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    await expect(
      evaluateLive("acid", "EXPLAIN", "충분히 긴 설명을 입력합니다.", 70, 1, 5000, {
        rubricId: "nonexistent-rubric-id",
        rubricScope: "full_explanation",
      }),
    ).rejects.toMatchObject({ code: "UNSUPPORTED_CONCEPT" });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("서버가 계약 불일치(400) 또는 응답 검증 실패(502)를 반환하면 명확한 오류 코드를 던진다", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 400 }));
    await expect(
      evaluateLive("acid", "EXPLAIN", "충분히 긴 설명을 입력합니다.", null),
    ).rejects.toMatchObject({ code: "CONTRACT_MISMATCH" });

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 502 }));
    await expect(
      evaluateLive("acid", "EXPLAIN", "충분히 긴 설명을 입력합니다.", null),
    ).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  });
});
