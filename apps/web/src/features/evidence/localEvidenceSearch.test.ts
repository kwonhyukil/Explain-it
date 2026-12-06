import { describe, expect, it } from "vitest";
import {
  extractPastedText,
  toLearningMaterialMeta,
} from "../../services/documentService";
import {
  LOCAL_SEARCH_DISCLAIMER,
  searchLocalEvidence,
  tokenizeSearchQuery,
} from "./localEvidenceSearch";

describe("LocalEvidenceSearch — 무비용 로컬 키워드·문단 근거 검색", () => {
  it("한국어 조사 제거·영어·일본어 토큰화를 지원하고 실제 원문 청크와 페이지 번호를 반환한다", () => {
    const tokens = tokenizeSearchQuery("원자성을 보장하는 Fan-out과 ファンイン");
    expect(tokens).toContain("원자성");
    expect(tokens).toContain("fan-out");
    expect(tokens).toContain("ファンイン");

    const ext = extractPastedText({
      title: "LangGraph 7주차 강의자료",
      text: [
        "1쪽: State는 그래프의 모든 노드가 공유하는 스냅샷이며 부분 업데이트를 반환합니다.",
        "---",
        "2쪽: Fan-out은 병렬 분기를 실행하고 Fan-in은 Reducer로 충돌 없이 결과를 합칩니다.",
      ].join("\n\n"),
      subjectId: "ai-agent",
    });
    const meta = toLearningMaterialMeta(ext, "ai-agent", ["lg-fan-in"]);

    const res = searchLocalEvidence({
      query: "Fan-in이 Reducer로 결과를 합치는 이유",
      chunks: ext.chunks,
      materials: [meta],
      options: {
        subjectId: "ai-agent",
        conceptId: "lg-fan-in",
        limit: 5,
      },
    });

    expect(res.mode).toBe("local_keyword");
    expect(res.disclaimer).toBe(LOCAL_SEARCH_DISCLAIMER);
    expect(res.items.length).toBeGreaterThan(0);

    const userMatHit = res.items.find((i) => i.evidenceType === "user_material")!;
    expect(userMatHit).toBeDefined();
    expect(userMatHit.materialName).toBe("LangGraph 7주차 강의자료");
    expect(userMatHit.pageNumber).toBe(2);
    expect(userMatHit.excerpt).toContain("Reducer");
    expect(userMatHit.reviewStatus).toBe("unverified_candidate");

    const officialHit = res.items.find((i) => i.evidenceType === "official_doc")!;
    expect(officialHit).toBeDefined();
    expect(officialHit.sourceUrl).toContain("langgraph");
  });
});
