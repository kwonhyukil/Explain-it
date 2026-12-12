import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { evaluateWithLocalAI } from "../../services/LocalAIService";
import { Evidence44 } from "./Evidence44";

const passage = "교착 상태는 무한 대기 상태다. 조건은 넷이다.";
const sources = [
  { id: "lecture-p1-c1", page: "1쪽", text: "다른 쪽의 문장" },
  { id: "lecture-p2-c3", page: "2쪽", text: passage },
];
async function evaluate(sourceQuote: string, groundingKind = "verbatim_quote", approvedSources = sources) {
  const result = await evaluateWithLocalAI({
    conceptId: "deadlock", phase: "EXPLAIN", answer: "무한 대기를 발생시키는 조건은 네 가지입니다.",
    selfScore: 60, attemptCount: 1, modelName: "synthetic",
    confirmedContract: {
      contractId: "lecture-deadlock", version: 1, conceptId: "deadlock", subjectId: "os",
      questionId: "q1", questionText: "교착 상태가 무엇인가요?", phase: "EXPLAIN",
      rubricId: "r1", rubricVersion: "v1", rubricScope: "full_explanation",
      contentHash: "contract-hash", createdAt: "2026-12-12T00:00:00Z",
      trustLevel: "auto_verified_from_pdf", evidenceSnapshotIds: sources.map(s => s.id),
      documentVersions: [{ documentId: "lecture", version: 2, contentHash: "hash" }],
      criteria: [{ id: "r1", weight: 100, required: true, keyword: "대기 조건",
        description: "무한 대기가 발생하는 조건", evidenceIds: sources.map(s => s.id), sourceQuote }],
    },
    materials: [{ id: "lecture", version: 2, contentHash: "hash", title: "운영체제", fileName: "운영체제.pdf" }],
    fetchImpl: async (_, init) => {
      expect(init?.body).not.toContain("운영체제.pdf");
      return Response.json({
        approvedSources, contractSource: "auto_verified_from_pdf",
        rubricItems: [{ id: "r1", weight: 100, required: true, keyword: "대기 조건",
          evidenceIds: sources.map(s => s.id), groundingKind, sourceQuote }],
        candidate: { rubricResults: [{ rubricId: "r1", status: "MATCHED",
          evidenceId: sources[1].id, detail: "대기 조건을 설명했어요." }],
          hasUnsupportedClaim: false, evidenceConflict: false, hintForNextStep: "" },
      });
    },
  });
  return result.evaluation.judgments[0].evidence;
}

describe("FR-06 / T04 · 참고 원문", () => {
  it("선택된 구간의 직접 인용과 문맥, 파일명, 쪽수, 자료 버전을 보존한다", async () => {
    const items = await evaluate("무한 대기 상태다.");
    const html = renderToStaticMarkup(<Evidence44 items={JSON.parse(JSON.stringify(items))} />);
    expect(html).toContain("운영체제.pdf");
    expect(html).toContain("2쪽 · 자료 구간 3 · v2");
    expect(html).toContain("원문 직접 인용");
    expect(html).toContain("교착 상태는 <strong>무한 대기 상태다.</strong>");
  });
  it("다른 구간에서만 확인된 문장은 직접 인용하지 않는다", async () => {
    const items = await evaluate("다른 쪽의 문장");
    expect(items[0].groundingKind).toBe("related_excerpt");
    expect(items[0].quote).toBe(passage);
  });
  it("요약은 원문과 따로 표시하고 같은 구간의 다른 판정도 보존한다", async () => {
    const items = [...await evaluate("조건은 4개다.", "ai_summary"), ...await evaluate("무한 대기")];
    const html = renderToStaticMarkup(<Evidence44 items={items} />);
    for (const phrase of ["조건은 4개다.", "AI 원문 요약", passage, "원문 직접 인용"]) {
      expect(html).toContain(phrase);
    }
  });
  it("중복 구간 ID를 거절한다", async () => {
    await expect(evaluate("무한 대기", "verbatim_quote", [...sources, sources[1]])).rejects.toThrow("원문");
  });
});
