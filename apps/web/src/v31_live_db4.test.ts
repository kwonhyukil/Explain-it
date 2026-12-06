import { describe, expect, it } from "vitest";
import { concepts, getScenario } from "./data/catalog";
import { resolveEvaluationContract } from "./data/evaluationContracts";
import { evaluationFor } from "./data/evaluations";
import { isLiveConceptSupported, liveRubricFor } from "./data/liveRubrics";
import { transferRubrics } from "./data/rubrics";
import {
  advance,
  createSession,
  currentStep,
  submit,
} from "./scenarioEngine";
import { evaluatePolicy } from "./services/PolicyEngine";
import type { LiveEvaluation } from "./types";

describe("v3.1 Phase 3 — DB 4개 개념 Live AI 완전 지원 및 격리성 응용·HOLD 보존 (LEARN-01 ~ LEARN-03)", () => {
  it("LEARN-01: 데이터베이스 기본 4개 개념(acid, isolation, rollback, index)이 모든 평가 범위의 Live AI 계약을 구성할 수 있다", () => {
    const dbIds = ["acid", "isolation", "rollback", "index"] as const;
    for (const id of dbIds) {
      expect(isLiveConceptSupported(id)).toBe(true);
      expect(
        concepts.find((c) => c.id === id)?.evaluationCapability,
      ).toBe("live_and_demo");

      const quick = resolveEvaluationContract(id, "EXPLAIN", {
        rubricScope: "quick_check",
      });
      const explain = resolveEvaluationContract(id, "EXPLAIN", {
        rubricScope: "full_explanation",
      });
      const revise = resolveEvaluationContract(id, "REVISE", {
        rubricScope: "full_explanation",
      });
      const transfer = resolveEvaluationContract(id, "TRANSFER", {
        rubricScope: "transfer",
      });

      expect(quick?.rubricId).toBe(`${id}-quick_check`);
      expect(explain?.rubricId).toBe(`${id}-explain`);
      expect(revise?.rubricId).toBe(`${id}-explain`);
      expect(transfer?.rubricId).toBe(`${id}-transfer`);
    }
  });

  it("LEARN-02: 트랜잭션 격리성 전용 응용 루브릭(DEMO-ISOLATION-TRANSFER-R1)과 정상 Live AI 상태 전이가 동작한다", () => {
    const isoTransfer = transferRubrics.isolation;
    expect(isoTransfer).toBeDefined();
    expect(isoTransfer.version).toBe("DEMO-ISOLATION-TRANSFER-R1");
    expect(isoTransfer.criteria).toHaveLength(5);
    expect(
      isoTransfer.criteria.reduce((sum, c) => sum + (c.weight ?? 0), 0),
    ).toBe(100);

    const liveRubric = liveRubricFor("isolation", "TRANSFER")!;
    expect(liveRubric.rubricId).toBe("isolation-transfer");

    // PolicyEngine evaluates isolation transfer candidate deterministically
    const policyEval = evaluatePolicy({
      candidate: {
        hasUnsupportedClaim: false,
        evidenceConflict: false,
        hintForNextStep: "",
        rubricResults: liveRubric.rubricItems.map((item) => ({
          rubricId: item.id,
          status: "MATCHED",
          evidenceId: item.evidenceIds[0],
          detail: `${item.keyword} 설명 충족`,
        })),
      },
      rubric: liveRubric,
      answerLength: 80,
      selfScore: 85,
      phase: "TRANSFER",
    });
    expect(policyEval.decision).toBe("PASS");
    expect(policyEval.total).toBe(10);
    expect(policyEval.nextAction).toBe("FINISH");

    // Normal Live AI deep journey on isolation progresses EXPLAIN -> TRANSFER (not trapped in Mock HOLD!)
    let session = createSession("hold", "isolation", "free", "deep", undefined, undefined, {
      sessionEvaluationMode: "live_ai",
    });
    const explainRubric = liveRubricFor("isolation", "EXPLAIN")!;
    const liveExplainPass: LiveEvaluation = evaluatePolicy({
      candidate: {
        hasUnsupportedClaim: false,
        evidenceConflict: false,
        hintForNextStep: "",
        rubricResults: explainRubric.rubricItems.map((item) => ({
          rubricId: item.id,
          status: "MATCHED",
          evidenceId: item.evidenceIds[0],
          detail: "충족",
        })),
      },
      rubric: explainRubric,
      answerLength: 70,
      selfScore: 90,
      phase: "EXPLAIN",
    });
    session = submit(
      session,
      "두 사용자가 같은 좌석을 동시에 예약할 때 격리성이 동시 간섭을 제어하고 격리 수준에 따라 허용 현상이 달라집니다.",
      90,
      liveExplainPass,
    );
    session = advance(session);
    expect(session.status).toBe("WAITING_INPUT");
    const transferStep = currentStep(session);
    expect(transferStep?.phase).toBe("TRANSFER");
    expect(transferStep?.rubricId).toBe("isolation-transfer");

    session = submit(
      session,
      "수강신청 정원이 1명 남았을 때 동시 신청 충돌을 격리성으로 제어하며 DBMS 구현 차이와 성능 영향을 함께 고려해야 합니다.",
      85,
      policyEval,
    );
    session = advance(session);
    expect(session.status).toBe("COMPLETED");
    expect(session.learningVerificationStatus).toBe("full_journey_verified");
  });

  it("LEARN-03: 기존 DEMO-04(isolation HOLD) Mock 시연 시나리오는 변경 없이 판정 보류로 보존된다", () => {
    const holdScenario = getScenario("hold");
    expect(holdScenario.steps).toHaveLength(1);

    const mockSession = createSession("hold", "isolation", "guided", "deep");
    const step = currentStep(mockSession)!;
    const submitted = submit(mockSession, step.sampleAnswer!, 70);
    expect(submitted.status).toBe("REVIEW_REQUIRED");
    expect(submitted.attempts[0].evaluation?.passed).toBeNull();
    expect(submitted.attempts[0].evaluation?.total).toBeNull();
    expect(submitted.learningVerificationStatus).toBe("hold");
    // Ensure evaluationFor("hold", ...) remains valid
    expect(evaluationFor("hold", "t1", "isolation", step.sampleAnswer!).passed).toBeNull();
  });
});
