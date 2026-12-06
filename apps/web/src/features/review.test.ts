import { describe, expect, it } from "vitest";
import { getScenario } from "../data/catalog";
import { advance, createSession, submit } from "../scenarioEngine";
import { buildReviewRecommendations, REVIEW_INTERVAL_DAYS } from "./review";

describe("규칙 기반 MVP 복습 추천 엔진", () => {
  it("사용자 학습 기록이 없거나 샘플 이력·미평가 자유 입력만 있으면 임의 취약 개념을 추천하지 않는다", () => {
    expect(buildReviewRecommendations([])).toEqual([]);
    const sample = {
      ...submit(createSession("misconception"), getScenario("misconception").steps[0].sampleAnswer!, 80),
      origin: "sample" as const,
    };
    expect(buildReviewRecommendations([sample])).toEqual([]);
    const ungradedFree = submit(createSession("misconception", "acid", "free"), "내 자유 입력", 80);
    expect(buildReviewRecommendations([ungradedFree])).toEqual([]);
  });

  it("오개념 > 핵심 누락 > 응용 통과(3일) > 독립 복습 통과(7일) 우선순위와 주기를 계산한다", () => {
    const baseNow = new Date("2026-12-06T12:00:00Z");

    const misconception = submit(
      createSession("misconception"),
      getScenario("misconception").steps[0].sampleAnswer!,
      90,
    );
    misconception.attempts[0].submittedAt = "2026-12-06T10:00:00Z";

    const missing = submit(
      createSession("missing"),
      getScenario("missing").steps[0].sampleAnswer!,
      70,
    );
    missing.attempts[0].submittedAt = "2026-12-06T10:00:00Z";

    const idxSteps = getScenario("weak_concept").steps;
    let transferDone = createSession("weak_concept");
    transferDone = submit(transferDone, idxSteps[0].sampleAnswer!, 60);
    transferDone = advance(transferDone);
    transferDone = submit(transferDone, idxSteps[1].sampleAnswer!, 80);
    transferDone = advance(transferDone);
    transferDone = submit(transferDone, idxSteps[2].sampleAnswer!, 90);
    transferDone = advance(transferDone);
    transferDone.attempts[0].submittedAt = "2026-12-06T09:50:00Z";
    transferDone.attempts[1].submittedAt = "2026-12-06T09:55:00Z";
    transferDone.attempts[2].submittedAt = "2026-12-06T10:00:00Z";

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

    const fourDaysLater = new Date("2026-12-10T12:00:00Z");
    const laterRecs = buildReviewRecommendations([transferDone], fourDaysLater);
    expect(laterRecs[0].reasonKind).toBe("DUE_FOR_REVIEW");
    expect(laterRecs[0].isDue).toBe(true);
  });

  it("독립 복습(review) 통과 시 7일 주기를 부여하고 직전 세션을 parentSessionId로 연결한다", () => {
    const steps = getScenario("first_success").steps;
    let reviewSession = createSession(
      "first_success",
      "acid",
      "guided",
      "review",
      "prev-session-id",
    );
    reviewSession = submit(reviewSession, steps[0].sampleAnswer!, 90);
    reviewSession = advance(reviewSession);
    reviewSession = submit(reviewSession, steps[1].sampleAnswer!, 90);
    reviewSession = advance(reviewSession);
    expect(reviewSession.parentSessionId).toBe("prev-session-id");

    reviewSession.attempts[0].submittedAt = "2026-12-06T09:55:00Z";
    reviewSession.attempts[1].submittedAt = "2026-12-06T10:00:00Z";
    const recs = buildReviewRecommendations(
      [{ ...reviewSession, updatedAt: "2026-12-08T10:00:00Z" }],
      new Date("2026-12-06T12:00:00Z"),
    );
    expect(recs[0].intervalDays).toBe(
      REVIEW_INTERVAL_DAYS.INDEPENDENT_REVIEW_PASSED,
    );
    // TC-13: session.updatedAt 변경(초안 수정/재접속)이 dueAt을 바꾸지 않아야 한다
    expect(recs[0].basisEvaluatedAt).toBe("2026-12-06T10:00:00Z");
    expect(recs[0].dueAt).toBe("2026-12-13T10:00:00.000Z");
  });
});
