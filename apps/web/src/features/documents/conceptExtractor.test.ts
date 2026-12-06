import { describe, expect, it } from "vitest";
import { extractPastedText } from "../../services/documentService";
import {
  createCandidateFromSelection,
  extractConceptCandidates,
} from "./conceptExtractor";

describe("ConceptExtractor — 무비용 규칙 기반 학습 개념 후보 추출", () => {
  it("소제목·용어 사전·반복 용어를 활용해 규칙 기반 개념 후보와 페이지 근거를 추출한다", () => {
    const ext = extractPastedText({
      title: "LangGraph 병렬 실행 강의노트",
      text: [
        "## 1. Fan-out과 Fan-in 패턴",
        "LangGraph에서 Fan-out은 Send API 또는 다중 엣지로 병렬 분기를 만듭니다.",
        "병렬 분기가 끝나면 Fan-in 노드에서 Reducer를 사용해 결과를 안전하게 병합합니다.",
        "---",
        "## 2. Checkpointer와 Interrupt",
        "Checkpointer는 매 Super-step의 상태를 저장하며 Interrupt 재개에 필수입니다.",
      ].join("\n\n"),
      subjectId: "ai-agent",
    });

    const candidates = extractConceptCandidates({
      documentId: ext.documentId,
      title: ext.title,
      chunks: ext.chunks,
    });

    const names = candidates.map((c) => c.name);
    expect(names).toContain("Fan-out");
    expect(names).toContain("Fan-in");
    expect(names).toContain("Checkpointer");
    expect(names).toContain("Interrupt");

    const fanOut = candidates.find((c) => c.name === "Fan-out")!;
    expect(fanOut.matchedConceptId).toBe("lg-fan-out");
    expect(fanOut.pageNumbers).toContain(1);
    expect(fanOut.chunkIds.length).toBeGreaterThan(0);

    const checkpointer = candidates.find((c) => c.name === "Checkpointer")!;
    expect(checkpointer.pageNumbers).toContain(2);
  });

  it("사용자가 선택한 문장을 기반으로 개념 후보를 직접 생성할 수 있다", () => {
    const cand = createCandidateFromSelection({
      documentId: "doc-1",
      name: "상태 스냅샷",
      selectedSentence: "매 Super-step 종료 시 상태 스냅샷을 커밋합니다.",
      chunkId: "doc-1-p2-c1",
      pageNumber: 2,
    });
    expect(cand.sourceReason).toBe("user_selection");
    expect(cand.pageNumbers).toEqual([2]);
    expect(cand.selected).toBe(true);
  });
});
