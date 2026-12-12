import { describe, expect, it } from "vitest";
import type { Attempt, LearningMaterial, LearningSession } from "../../types";
import { materialActivity, roadmapStatus, unresolvedTitles } from "./materialActivity";

const material = { id: "paper", version: 1, linkedConceptIds: [] } as unknown as LearningMaterial;
function attempt(phase: Attempt["phase"], passed: boolean | null): Attempt {
  return {
    phase, provider: "gemini", evaluationSource: "live_user",
    documentVersions: [{ documentId: material.id, version: 1, contentHash: "synthetic" }],
    evaluation: {
      origin: "live", passed, total: passed === null ? null : passed ? 10 : 0,
      judgments: [{ title: "격리", verdict: passed ? "MATCH" : "MISCONCEPTION" }],
    },
  } as Attempt;
}
const session = (...attempts: Attempt[]) => ({
  materialId: material.id, conceptId: "concept", attempts,
  updatedAt: "2026-12-12", status: "PAUSED",
} as LearningSession);

describe("v4.3 material activity", () => {
  it("keeps old, demo, and separate document outcomes out of current material progress", () => {
    const saved = session(attempt("TRANSFER", true));
    expect(materialActivity([saved], material).passed.has("concept")).toBe(true);
    expect(materialActivity([saved], { ...material, version: 2 }).passed.size).toBe(0);
    expect(materialActivity([{ ...saved, origin: "sample" }], material).passed.size).toBe(0);
    expect(materialActivity([saved], { ...material, id: "other" }).last).toBeUndefined();
  });
  it("does not count an earlier pass if the new attempt is on hold", () => {
    const saved = session(attempt("TRANSFER", true), attempt("TRANSFER", null));
    expect(materialActivity([saved], material).passed.size).toBe(0);
    expect(materialActivity([saved], material).unfinished).toBe(saved);
  });
  it("does not advertise a roadmap or a weakness before a confirmed outcome", () => {
    expect(roadmapStatus({ ...material, blueprintStatus: "pending" })).toBe("개념 준비 필요");
    const first = attempt("EXPLAIN", false);
    expect(unresolvedTitles(session(first))).toEqual(["격리"]);
    expect(unresolvedTitles(session(first, attempt("REVISE", true)))).toEqual([]);
    expect(unresolvedTitles(session(first, attempt("REVISE", null)))).toEqual([]);
  });
});
