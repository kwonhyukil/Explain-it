import { beforeEach, describe, expect, it } from "vitest";
import {
  __setMaterialStoreFailureForTest,
  clearAllMaterialChunks,
  getMaterialChunks,
  saveMaterialChunks,
} from "../infrastructure/materialStore";
import {
  DocumentProcessingError,
  extractPastedText,
  extractPdfFromBytes,
  MAX_PDF_BYTES,
  normalizeExtractedText,
  validatePdfFileMeta,
} from "./documentService";

/**
 * Generates a standards-compliant minimal PDF 1.4 byte array containing real text pages
 * (ASCII / Latin via Helvetica Type1) or an empty/image-only page without text operators.
 */
function buildMinimalPdf(pagesText: string[]): Uint8Array {
  const objects: string[] = [];
  // 1: Catalog, 2: Pages, 3: Font
  const pageObjNums: number[] = [];
  const contentObjNums: number[] = [];
  let nextId = 4;
  for (let i = 0; i < pagesText.length; i++) {
    pageObjNums.push(nextId++);
    contentObjNums.push(nextId++);
  }

  objects.push(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`);
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(" ")}] /Count ${pagesText.length} >>\nendobj\n`,
  );
  objects.push(
    `3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`,
  );

  for (let i = 0; i < pagesText.length; i++) {
    const pNum = pageObjNums[i];
    const cNum = contentObjNums[i];
    const lines = pagesText[i].split("\n").filter((l) => l.length > 0);
    const escapedLines = lines.map((line, idx) => {
      const safe = line.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
      const y = 740 - idx * 20;
      return `BT /F1 12 Tf 50 ${y} Td (${safe}) Tj ET`;
    });
    const stream = escapedLines.join("\n");
    objects.push(
      `${pNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${cNum} 0 R >>\nendobj\n`,
    );
    objects.push(
      `${cNum} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`,
    );
  }

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}

/**
 * Builds a minimal PDF with a Standard /Encrypt dictionary so PDF.js raises PasswordException.
 */
function buildEncryptedLikePdf(): Uint8Array {
  const base = new TextDecoder().decode(buildMinimalPdf(["Secret lecture text"]));
  const injected = base.replace(
    "/Root 1 0 R",
    "/Root 1 0 R /Encrypt << /Filter /Standard /V 1 /R 2 /O (01234567890123456789012345678901) /U (01234567890123456789012345678901) /P -4 >>",
  );
  return new TextEncoder().encode(injected);
}

describe("DocumentService — 실제 PDF 텍스트 추출, 예외 처리, 한·일문 정규화 및 로컬 저장 복구", () => {
  beforeEach(async () => {
    __setMaterialStoreFailureForTest(false);
    await clearAllMaterialChunks();
  });

  it("정상 다중 페이지 PDF에서 페이지 번호와 청크 메타데이터를 보존해 실제 텍스트를 추출한다", async () => {
    const pdfBytes = buildMinimalPdf([
      "1. LangGraph Architecture\nState is shared across every Node and updated through Reducers.\nFan-out launches parallel branches in one Super-step.",
      "2. Checkpointer and Interrupt\nCheckpointer persists thread_id snapshots after every Super-step.\nFan-in merges parallel updates safely.",
    ]);

    const res = await extractPdfFromBytes({
      bytes: pdfBytes,
      fileName: "langgraph_week03.pdf",
      subjectId: "ai-agent",
    });

    expect(res.processingStatus).toBe("ready");
    expect(res.pageCount).toBe(2);
    expect(res.pages[0].pageNumber).toBe(1);
    expect(res.pages[1].pageNumber).toBe(2);
    expect(res.pages[0].text).toContain("Fan-out");
    expect(res.pages[1].text).toContain("Checkpointer");
    expect(res.chunks.length).toBeGreaterThanOrEqual(2);
    expect(res.chunks[0].documentId).toBe(res.documentId);
    expect(res.chunks[0].pageNumber).toBe(1);
    expect(res.chunks[0].version).toBe(1);
    expect(res.chunks.some((c) => c.pageNumber === 2 && c.text.includes("Fan-in"))).toBe(true);
  });

  it("한국어 및 일본어 텍스트 문서를 손실 없이 정규화·페이지 분할·청킹한다", () => {
    const multiLang = [
      "## 1. 트랜잭션 원자성과 지속성",
      "원자성(Atomicity)은 계좌 이체처럼 연관된 연산이 모두 성공하거나 모두 취소되도록 보장합니다.",
      "---",
      "## 2. 日本語講義ノート · LangGraph 並列処理",
      "ファンアウト(Fan-out)は複数のノードを同時に実行し、ファンイン(Fan-in)でReducerを使って結果を統合します。",
    ].join("\n\n");

    const res = extractPastedText({
      title: "한일 혼합 강의노트",
      text: multiLang,
      subjectId: "ai-agent",
    });

    expect(res.pageCount).toBe(2);
    expect(res.pages[0].text).toContain("원자성(Atomicity)");
    expect(res.pages[1].text).toContain("日本語講義ノート");
    expect(res.pages[1].text).toContain("ファンアウト(Fan-out)");
    expect(res.chunks.some((c) => c.pageNumber === 1)).toBe(true);
    expect(res.chunks.some((c) => c.pageNumber === 2 && c.text.includes("統合します"))).toBe(true);
    expect(normalizeExtractedText("ＡＣＩＤ　트랜잭션\r\n\r\n\r\nテスト")).toBe("ACID 트랜잭션\n\nテスト");
  });

  it("빈 파일, 잘못된 확장자, 대용량 파일, 손상 PDF, 암호화 PDF, 이미지 스캔 PDF 예외를 명확히 구분한다", async () => {
    // 잘못된 확장자
    expect(() => validatePdfFileMeta("slides.pptx", 1024)).toThrow(DocumentProcessingError);
    try {
      validatePdfFileMeta("slides.pptx", 1024);
    } catch (e) {
      expect((e as DocumentProcessingError).code).toBe("INVALID_EXTENSION");
    }

    // 빈 PDF (0 bytes)
    try {
      validatePdfFileMeta("empty.pdf", 0);
      expect.unreachable();
    } catch (e) {
      expect((e as DocumentProcessingError).code).toBe("EMPTY_FILE");
    }

    // 너무 큰 PDF (> 20MB)
    try {
      validatePdfFileMeta("huge.pdf", MAX_PDF_BYTES + 1024);
      expect.unreachable();
    } catch (e) {
      expect((e as DocumentProcessingError).code).toBe("FILE_TOO_LARGE");
    }

    // 손상 PDF (헤더 없음 / 깨진 바이트)
    await expect(
      extractPdfFromBytes({
        bytes: new TextEncoder().encode("NOT A REAL PDF FILE"),
        fileName: "broken.pdf",
        subjectId: "db",
      }),
    ).rejects.toMatchObject({ code: "CORRUPTED_PDF" });

    // 암호화 PDF
    await expect(
      extractPdfFromBytes({
        bytes: buildEncryptedLikePdf(),
        fileName: "locked.pdf",
        subjectId: "db",
      }),
    ).rejects.toMatchObject({ code: "ENCRYPTED_PDF" });

    // 이미지 스캔 PDF (페이지는 있으나 추출 가능한 텍스트 0자 -> OCR 미지원 안내!)
    await expect(
      extractPdfFromBytes({
        bytes: buildMinimalPdf([""]),
        fileName: "scanned_lecture.pdf",
        subjectId: "db",
      }),
    ).rejects.toMatchObject({ code: "IMAGE_SCAN_PDF" });
  });

  it("로컬 저장 실패 시 명확한 오류를 반환하고 복구 후 정상 저장·조회된다", async () => {
    const ext = extractPastedText({
      title: "복구 테스트 자료",
      text: "Checkpointer는 매 Super-step마다 thread_id 기준으로 스냅샷을 저장합니다.",
      subjectId: "ai-agent",
    });

    __setMaterialStoreFailureForTest(true);
    await expect(
      saveMaterialChunks(ext.documentId, ext.chunks),
    ).rejects.toThrow(/로컬 자료 저장소/);

    // 복구 후 정상 저장 및 원문 조회
    __setMaterialStoreFailureForTest(false);
    const saved = await saveMaterialChunks(ext.documentId, ext.chunks);
    expect(saved.savedCount).toBe(ext.chunks.length);
    const loaded = await getMaterialChunks(ext.documentId);
    expect(loaded[0].text).toContain("Checkpointer");
  });
});
