import { describe, expect, it } from "vitest";
import { evaluationFor } from "./data/evaluations";
import { areAttemptsScoreComparable } from "./features/evaluationSource";
import { LatestSearchCoordinator } from "./features/evidence/latestSearchCoordinator";
import { buildHighlightSegments } from "./features/highlightSegments";
import { createSession, submit } from "./scenarioEngine";
import type { Judgment, LiveEvaluation } from "./types";

function makeJudgment(
  code: string,
  verdict: Judgment["verdict"],
  start: number,
  end: number,
): Judgment {
  return {
    code,
    criterionId: code,
    title: `항목 ${code}`,
    verdict,
    score: verdict === "MATCH" ? 2 : verdict === "HOLD" ? null : 0,
    maxScore: 2,
    reason: "사유",
    evidence: [],
    highlightRange: { start, end },
  };
}

describe("v3.1 Phase 4 — Frontend Comparison, Highlight Ranges & Async Search Stability (UI-04 ~ UI-06)", () => {
  it("UI-05: 겹치거나 동일·포함·범위 초과·역전·빈 하이라이트 구간을 원문 손실·중복 없이 정규화한다", () => {
    const text = "트랜잭션은 원자성과 일관성 및 격리성을 함께 보장한다.";
    const judgments: Judgment[] = [
      // Identical start position + nested range
      makeJudgment("C1", "MATCH", 0, 14),
      makeJudgment("C2", "MISCONCEPTION", 0, 9),
      // Completely identical range
      makeJudgment("C3", "MISSING", 0, 9),
      // Partial overlap with C1
      makeJudgment("C4", "HOLD", 10, 22),
      // Out-of-bounds range (clamped safely to [0, text.length])
      makeJudgment("C5", "MATCH", -5, 1000),
      // Inverted range (ignored)
      makeJudgment("C6", "MISCONCEPTION", 20, 10),
      // Empty range (ignored)
      makeJudgment("C7", "MISSING", 5, 5),
    ];

    const segments = buildHighlightSegments(text, judgments);

    // 1. Original text preserved verbatim with zero missing/duplicated characters
    expect(segments.map((s) => s.text).join("")).toBe(text);

    // 2. Overlapping span [0, 9) preserves ALL criteria covering it (C1, C2, C3, C5) and prioritizes MISCONCEPTION
    const first = segments[0];
    expect(first.start).toBe(0);
    expect(first.end).toBe(9);
    expect(first.primaryVerdict).toBe("MISCONCEPTION");
    expect(first.judgments.map((j) => j.code).sort()).toEqual([
      "C1",
      "C2",
      "C3",
      "C5",
    ]);

    // 3. Partial overlap [10, 14) preserves C1, C4, C5 and prioritizes HOLD over MATCH
    const midOverlap = segments.find((s) => s.start === 10 && s.end === 14)!;
    expect(midOverlap).toBeDefined();
    expect(midOverlap.primaryVerdict).toBe("HOLD");
    expect(midOverlap.judgments.map((j) => j.code).sort()).toEqual([
      "C1",
      "C4",
      "C5",
    ]);

    // 4. Inverted & empty ranges never appear
    const allCodes = new Set(segments.flatMap((s) => s.judgments.map((j) => j.code)));
    expect(allCodes.has("C6")).toBe(false);
    expect(allCodes.has("C7")).toBe(false);
  });

  it("UI-06: 평가 출처, 개념 ID, 빈 개념 ID 또는 루브릭 계약이 다르면 BeforeAfter 점수 비교를 차단한다", () => {
    const acidMockSession = submit(
      createSession("misconception", "acid", "guided", "deep"),
      "트랜잭션은 차감과 입금을 하나로 묶는다. 원자성은 모두 성공하거나 모두 취소한다. 격리성은 실패한 이체를 모두 되돌리는 성질이다. 일관성과 지속성은 잘 모르겠다.",
      80,
    );
    const acidMockAttempt = acidMockSession.attempts[0];

    const liveEval: LiveEvaluation = {
      ...evaluationFor("revise_pass", "live-1", "acid"),
      origin: "live",
      decision: "PASS",
      citations: [],
    };
    const acidLiveSession = submit(
      createSession("first_success", "acid", "free", "deep"),
      "트랜잭션과 ACID 네 가지 속성을 모두 정확하게 설명한 답변입니다.",
      90,
      liveEval,
    );
    const acidLiveAttempt = acidLiveSession.attempts[0];

    // Different evaluation source (mock_sample vs live_user) -> NOT comparable
    expect(
      areAttemptsScoreComparable(acidMockAttempt, acidLiveAttempt, "acid", "acid"),
    ).toBe(false);

    // Empty conceptId default -> NOT comparable!
    expect(
      areAttemptsScoreComparable(acidLiveAttempt, acidLiveAttempt, "", ""),
    ).toBe(false);

    // Concept mismatch against registered rubric conceptId (acid rubric passed as "index") -> NOT comparable!
    expect(
      areAttemptsScoreComparable(acidLiveAttempt, acidLiveAttempt, "index", "index"),
    ).toBe(false);

    // Same concept + same live_user source + same rubric + valid score -> comparable!
    expect(
      areAttemptsScoreComparable(acidLiveAttempt, acidLiveAttempt, "acid", "acid"),
    ).toBe(true);
  });

  it("UI-04: 느린 이전 비동기 검색이 최신 검색 결과를 덮어쓰지 않고 오류와 빈 결과를 구분한다", async () => {
    const coordinator = new LatestSearchCoordinator<string[]>();

    let resolveSlow!: (v: string[]) => void;
    const slowPromise = coordinator.run(
      () =>
        new Promise<string[]>((resolve) => {
          resolveSlow = resolve;
        }),
    );

    // Fast newer search resolves immediately
    const fastResult = await coordinator.run(async () => ["최신 자료 청크"]);
    expect(fastResult).toEqual({
      stale: false,
      ok: true,
      data: ["최신 자료 청크"],
    });

    // Now older slow search finishes -> flagged as stale so UI discards it
    resolveSlow(["오래된 이전 검색 결과"]);
    const slowResult = await slowPromise;
    expect(slowResult.stale).toBe(true);

    // Search failure is distinguished from empty search results
    const errorResult = await coordinator.run(async () => {
      throw new Error("IndexedDB unavailable");
    });
    expect(errorResult.stale).toBe(false);
    expect(errorResult.ok).toBe(false);
    expect(errorResult.error).toContain("IndexedDB");
  });
});
