import { describe, expect, it } from "vitest";
import onDisk from "../../../../contracts/evaluation_contracts.v1.json";
import {
  buildEvaluationContractBundle,
  resolveEvaluationContract,
} from "./evaluationContracts";
import { liveRubricFor } from "./liveRubrics";

describe("Evaluation contract Single Source of Truth (FE ↔ BE)", () => {
  it("contracts/evaluation_contracts.v1.json이 TypeScript 루브릭·질문 정의와 100% 일치한다", () => {
    const fromTs = buildEvaluationContractBundle();
    expect(onDisk).toEqual(fromTs);
  });

  it("모든 평가 계약은 고유 criterionId, 가중치 합계 100, 유효한 evidenceIds를 만족한다", () => {
    const bundle = buildEvaluationContractBundle();
    expect(bundle.contracts.length).toBeGreaterThan(0);
    for (const c of bundle.contracts) {
      const ids = c.criteria.map((item) => item.id);
      expect(new Set(ids).size).toBe(ids.length);
      const sum = c.criteria.reduce((acc, item) => acc + item.weight, 0);
      expect(sum).toBe(100);
      const evSet = new Set(c.evidence.map((e) => e.id));
      for (const crit of c.criteria) {
        expect(crit.evidenceIds.length).toBeGreaterThan(0);
        for (const evId of crit.evidenceIds) {
          expect(evSet.has(evId)).toBe(true);
        }
      }
    }
  });

  it("알 수 없는 rubricId나 타 개념 rubricId 전달 시 기본 루브릭으로 조용히 대체하지 않는다", () => {
    expect(
      liveRubricFor("acid", "EXPLAIN", { rubricId: "unknown-rubric" }),
    ).toBeUndefined();
    expect(
      liveRubricFor("acid", "EXPLAIN", { rubricId: "index-explain" }),
    ).toBeUndefined();
    expect(
      liveRubricFor("acid", "EXPLAIN", {
        rubricId: "acid-quick_check",
        scope: "full_explanation",
      }),
    ).toBeUndefined();
    expect(
      resolveEvaluationContract("acid", "EXPLAIN", {
        questionId: "acid-transfer-Q1",
      }),
    ).toBeUndefined();
  });
});
