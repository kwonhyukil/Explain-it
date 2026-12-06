import { describe, expect, it } from "vitest";
import { advance, createSession, submit } from "../scenarioEngine";
import { buildReviewRecommendations, REVIEW_INTERVAL_DAYS } from "./review";

describe("규칙 기반 MVP 복습 추천 엔진", () => {
  it("사용자 학습 기록이 없거나 샘플 이력만 있으면 임의 취약 개념을 추천하지 않는다", () => {
    expect(buildReviewRecommendations([])).toEqual([]);
    const sample = {
      ...submit(createSession("misconception"), "샘플 답변", 80),
      origin: "sample" as const,
    };
    expect(buildReviewRecommendations([sample])).toEqual([]);
  });

  it("오개념 > 핵심 누락 > 응용 통과(3일) > 독립 복습 통과(7일) 우선순위와 주기를 계산한다", () => {
    const baseNow = new Date("2026-12-06T12:00:00Z");

    const misconception = {
      ...submit(createSession("misconception"), "초기 답변", 90),
      updatedAt: "2026-12-06T10:00:00Z",
    };

    const missing = {
      ...submit(createSession("missing"), "부분 답변", 70),
      updatedAt: "2026-12-06T10:00:00Z",
    };

    let transferDone = createSession("weak_concept");
    transferDone = submit(transferDone, "인덱스 1", 60);
    transferDone = advance(transferDone);
    transferDone = submit(transferDone, "인덱스 2", 80);
    transferDone = advance(transferDone);
    transferDone = submit(transferDone, "인덱스 응용", 90);
    transferDone = advance(transferDone);
    transferDone = { ...transferDone, updatedAt: "2026-12-06T10:00:00Z" };

    const recs = buildReviewRecommendations(
      [transferDone, missing, misconception],
      baseNow,
    );
    expect(recs.map((r) => r.conceptId)).toEqual(["acid", "rollback", "index"]);
    expect(recs[0]).toMatchObject({
      reasonKind: "MISCONCEPTION",
      intervalDays: REVIEW_INTERVAL_DAYS.FAILED_OR_MISCONCEPTION,
      isDue: true,
      basis: "mock_experience",
    });
    expect(recs[1]).toMatchObject({
      reasonKind: "MISSING_CORE",
      intervalDays: REVIEW_INTERVAL_DAYS.FAILED_OR_MISCONCEPTION,
    });
    expect(recs[2]).toMatchObject({
      reasonKind: "COMPLETED",
      intervalDays: REVIEW_INTERVAL_DAYS.UNASSISTED_TRANSFER_PASSED,
      isDue: false,
    });

    // 4일 뒤에는 응용 통과 개념도 복습 권장일 경과(DUE_FOR_REVIEW)로 승격된다
    const fourDaysLater = new Date("2026-12-10T12:00:00Z");
    const laterRecs = buildReviewRecommendations([transferDone], fourDaysLater);
    expect(laterRecs[0].reasonKind).toBe("DUE_FOR_REVIEW");
    expect(laterRecs[0].isDue).toBe(true);
  });

  it("독립 복습(review) 통과 시 7일 주기를 부여하고 직전 세션을 parentSessionId로 연결한다", () => {
    let reviewSession = createSession(
      "first_success",
      "acid",
      "guided",
      "review",
      "prev-session-id",
    );
    reviewSession = submit(reviewSession, "복습 답변", 90);
    reviewSession = advance(reviewSession);
    reviewSession = submit(reviewSession, "응용 답변", 90);
    reviewSession = advance(reviewSession);
    expect(reviewSession.parentSessionId).toBe("prev-session-id");

    const recs = buildReviewRecommendations(
      [{ ...reviewSession, updatedAt: "2026-12-06T10:00:00Z" }],
      new Date("2026-12-06T12:00:00Z"),
    );
    expect(recs[0].intervalDays).toBe(
      REVIEW_INTERVAL_DAYS.INDEPENDENT_REVIEW_PASSED,
    );
  });
});
