import { generateStableId } from "../infrastructure/id";
import type {
  LearningMaterial,
  MaterialChunk,
  MaterialPersistenceStatus,
  MaterialProcessingStatus,
} from "../types";

export type DocumentErrorCode =
  | "INVALID_EXTENSION"
  | "EMPTY_FILE"
  | "FILE_TOO_LARGE"
  | "ENCRYPTED_PDF"
  | "CORRUPTED_PDF"
  | "IMAGE_SCAN_PDF"
  | "EXTRACTION_FAILED";

export class DocumentProcessingError extends Error {
  readonly code: DocumentErrorCode;
  readonly suggestion: string;

  constructor(code: DocumentErrorCode, message: string, suggestion: string) {
    super(message);
    this.name = "DocumentProcessingError";
    this.code = code;
    this.suggestion = suggestion;
  }
}

export const MAX_PDF_BYTES = 20 * 1024 * 1024; // 20 MB
export const MAX_PDF_PAGES = 200;
export const MAX_TEXT_CHARS = 300_000;
const CHUNK_TARGET_CHARS = 450;
const CHUNK_MAX_CHARS = 650;

export interface ExtractedPage {
  pageNumber: number;
  text: string;
  charCount: number;
}

export interface DocumentExtractionResult {
  documentId: string;
  title: string;
  fileName?: string;
  sourceType: "pdf_upload" | "text_paste";
  contentHash: string;
  byteSize: number;
  pageCount: number;
  charCount: number;
  pages: ExtractedPage[];
  chunks: MaterialChunk[];
  processingStatus: MaterialProcessingStatus;
  warning?: string;
  lowTextSlideWarning?: string;
  removedRepeatedLinesCount?: number;
}

/**
 * Deterministic lightweight FNV-1a 64-bit-like hex fingerprint for duplicate detection
 * without requiring WebCrypto secure context (works identically over http/localhost/tests).
 */
export function computeContentHash(data: Uint8Array | string): string {
  const bytes =
    typeof data === "string" ? new TextEncoder().encode(data) : data;
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    h1 = Math.imul(h1 ^ b, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (b + (i & 0xff)), 0x85ebca6b) >>> 0;
  }
  return `${bytes.length.toString(16)}-${h1.toString(16).padStart(8, "0")}-${h2.toString(16).padStart(8, "0")}`;
}

/**
 * Normalizes extracted text while carefully preserving Korean (Hangul),
 * Japanese (Hiragana/Katakana/Kanji), and English characters.
 */
export function normalizeExtractedText(raw: string): string {
  return raw
    .normalize("NFKC")
    .replace(/\u0000/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function detectHeading(paragraph: string): string | undefined {
  const firstLine = paragraph.split("\n")[0]?.trim() ?? "";
  if (!firstLine || firstLine.length > 70) return undefined;
  if (
    /^#{1,4}\s+/.test(firstLine) ||
    /^(제\s*\d+\s*[장절과주]|Chapter\s+\d+|Part\s+\d+|\d+(?:\.\d+)*[.)]\s+)/i.test(
      firstLine,
    ) ||
    (/^\[.+\]$/.test(firstLine) && firstLine.length <= 48)
  ) {
    return firstLine.replace(/^#{1,4}\s+/, "").trim();
  }
  return undefined;
}

export function chunkPages(
  documentId: string,
  subjectId: string,
  pages: ExtractedPage[],
  version = 1,
): MaterialChunk[] {
  const chunks: MaterialChunk[] = [];
  let currentHeading: string | undefined;

  for (const page of pages) {
    const normalized = normalizeExtractedText(page.text);
    if (!normalized) continue;

    const paragraphs = normalized
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);

    let buffer = "";
    let bufferStart = 0;
    let paragraphIdx = 0;
    let cursor = 0;

    const flush = () => {
      const text = buffer.trim();
      if (!text) return;
      const chunkId = `${documentId}-p${page.pageNumber}-c${chunks.length + 1}`;
      chunks.push({
        chunkId,
        documentId,
        subjectId,
        pageNumber: page.pageNumber,
        paragraphIndex: paragraphIdx,
        charStart: bufferStart,
        charEnd: bufferStart + text.length,
        text,
        heading: currentHeading,
        processingStatus: "ready",
        version,
      });
      paragraphIdx += 1;
      buffer = "";
    };

    for (const para of paragraphs) {
      const foundPos = normalized.indexOf(para, cursor);
      const startPos = foundPos >= 0 ? foundPos : cursor;
      cursor = startPos + para.length;

      const maybeHeading = detectHeading(para);
      if (maybeHeading) {
        if (buffer.trim()) flush();
        currentHeading = maybeHeading;
      }

      if (para.length > CHUNK_MAX_CHARS) {
        if (buffer.trim()) flush();
        // Split very long paragraph on sentence boundaries (Korean/Japanese/English)
        const sentences = para.split(/(?<=[.!?。！？])\s+|\n+/);
        let seg = "";
        let segStart = startPos;
        for (const sent of sentences) {
          if (!sent.trim()) continue;
          if (seg && seg.length + sent.length + 1 > CHUNK_TARGET_CHARS) {
            buffer = seg;
            bufferStart = segStart;
            flush();
            segStart += seg.length + 1;
            seg = sent;
          } else {
            seg = seg ? `${seg} ${sent}` : sent;
          }
        }
        if (seg.trim()) {
          buffer = seg;
          bufferStart = segStart;
          flush();
        }
        continue;
      }

      if (!buffer) {
        buffer = para;
        bufferStart = startPos;
      } else if (buffer.length + para.length + 2 <= CHUNK_TARGET_CHARS) {
        buffer = `${buffer}\n\n${para}`;
      } else {
        flush();
        buffer = para;
        bufferStart = startPos;
      }
    }

    if (buffer.trim()) flush();
  }

  return chunks;
}

function countMeaningfulChars(text: string): number {
  return text.replace(/[\s\p{P}\p{S}]/gu, "").length;
}

/**
 * Normalizes a header/footer candidate line by collapsing page numbers
 * (e.g. "1/12", "Page 3 of 12", "- 4 -") so identical running headers/footers match across pages.
 */
function normalizeRunningLineKey(line: string): string {
  return line
    .trim()
    .toLowerCase()
    .replace(/\bpage\s*\d+(?:\s*(?:of|\/)\s*\d+)?\b/gi, "page #")
    .replace(/\d+\s*\/\s*\d+/g, "#/#")
    .replace(/\b\d+\s*쪽\b/g, "#쪽")
    .replace(/^[-–—·•\s]*\d+[-–—·•\s]*$/g, "#")
    .replace(/\s+/g, " ");
}

/**
 * Strips repeated running headers/footers that appear verbatim (ignoring page counters)
 * at the top or bottom 2 lines on >= 60% of pages in multi-page (>= 3 pages) PDFs.
 * Keeps real content headings intact and never removes lines when a page would become empty.
 */
export function stripRepeatedHeadersFooters(pages: ExtractedPage[]): {
  pages: ExtractedPage[];
  removedCount: number;
} {
  if (pages.length < 3) {
    return { pages, removedCount: 0 };
  }

  const pageLines = pages.map((p) =>
    p.text
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean),
  );

  const edgeCounts = new Map<string, number>();
  for (const lines of pageLines) {
    if (lines.length < 4) continue;
    const edgeKeys = new Set<string>();
    const edgeCandidates = [...lines.slice(0, 2), ...lines.slice(-2)];
    for (const raw of edgeCandidates) {
      if (raw.length > 90) continue;
      const key = normalizeRunningLineKey(raw);
      if (key.length >= 2) edgeKeys.add(key);
    }
    for (const k of edgeKeys) {
      edgeCounts.set(k, (edgeCounts.get(k) ?? 0) + 1);
    }
  }

  const threshold = Math.ceil(pages.length * 0.6);
  const repeatedKeys = new Set<string>();
  for (const [key, count] of edgeCounts.entries()) {
    if (count >= threshold) {
      repeatedKeys.add(key);
    }
  }

  if (repeatedKeys.size === 0) {
    return { pages, removedCount: 0 };
  }

  let removedCount = 0;
  const cleanedPages = pages.map((p, idx) => {
    const lines = pageLines[idx];
    if (lines.length < 4) return p;

    const kept: string[] = [];
    for (let i = 0; i < lines.length; i++) {
      const isEdge = i < 2 || i >= lines.length - 2;
      const key = normalizeRunningLineKey(lines[i]);
      if (isEdge && repeatedKeys.has(key)) {
        removedCount += 1;
        continue;
      }
      kept.push(lines[i]);
    }
    const nextText = normalizeExtractedText(kept.join("\n"));
    if (!nextText) return p;
    return {
      pageNumber: p.pageNumber,
      text: nextText,
      charCount: nextText.length,
    };
  });

  return { pages: cleanedPages, removedCount };
}

/**
 * Detects hybrid image/diagram/formula-heavy slide PDFs where >= 40% of pages
 * in a >= 3-page document contain very little extractable text (< 40 meaningful chars).
 */
export function detectLowTextSlideWarning(pages: ExtractedPage[]): string | undefined {
  if (pages.length < 3) return undefined;
  const lowTextCount = pages.filter(
    (p) => countMeaningfulChars(p.text) < 40,
  ).length;
  const ratio = lowTextCount / pages.length;
  if (ratio >= 0.4) {
    return `전체 ${pages.length}쪽 중 ${lowTextCount}쪽은 텍스트가 매우 적어요(도표·수식 이미지 비중이 높은 슬라이드일 수 있습니다). 이미지 속 수식·도표는 텍스트 분석에서 제외될 수 있어요.`;
  }
  return undefined;
}

async function loadPdfJs() {
  const isBrowser =
    typeof window !== "undefined" && typeof document !== "undefined";
  if (isBrowser) {
    const pdfjs = await import("pdfjs-dist");
    if (!pdfjs.GlobalWorkerOptions.workerSrc) {
      try {
        const workerMod = await import(
          "pdfjs-dist/build/pdf.worker.min.mjs?url"
        );
        pdfjs.GlobalWorkerOptions.workerSrc = workerMod.default;
      } catch {
        // Fallback if worker URL resolution is unavailable
      }
    }
    return { pdfjs, isBrowser };
  }
  const legacySpecifier = "pdfjs-dist/legacy/build/pdf.mjs";
  const pdfjs = (await import(
    /* @vite-ignore */ legacySpecifier
  )) as typeof import("pdfjs-dist");
  return { pdfjs, isBrowser };
}

export function validatePdfFileMeta(fileName: string, byteSize: number): void {
  const lower = fileName.trim().toLowerCase();
  if (!lower.endsWith(".pdf")) {
    throw new DocumentProcessingError(
      "INVALID_EXTENSION",
      `'${fileName}'은(는) PDF 파일(.pdf)이 아닙니다.`,
      "PDF 파일(.pdf)을 선택하거나 '텍스트 직접 붙여넣기' 탭을 이용해 주세요.",
    );
  }
  if (byteSize <= 0) {
    throw new DocumentProcessingError(
      "EMPTY_FILE",
      "선택한 PDF 파일이 비어 있습니다(0바이트).",
      "내용이 포함된 PDF 파일을 선택하거나 텍스트를 직접 붙여넣어 주세요.",
    );
  }
  if (byteSize > MAX_PDF_BYTES) {
    const mb = (byteSize / (1024 * 1024)).toFixed(1);
    throw new DocumentProcessingError(
      "FILE_TOO_LARGE",
      `파일 크기(${mb}MB)가 로컬 처리 한도(20MB)를 초과했습니다.`,
      "필요한 단원 페이지만 분할한 PDF를 올리거나 핵심 내용을 직접 붙여넣어 주세요.",
    );
  }
}

export async function extractPdfFromBytes(input: {
  bytes: Uint8Array;
  fileName: string;
  subjectId: string;
  title?: string;
  documentId?: string;
}): Promise<DocumentExtractionResult> {
  validatePdfFileMeta(input.fileName, input.bytes.byteLength);

  // Quick PDF header magic check (%PDF-)
  const head = new TextDecoder("ascii", { fatal: false }).decode(
    input.bytes.subarray(0, 1024),
  );
  if (!head.includes("%PDF-")) {
    throw new DocumentProcessingError(
      "CORRUPTED_PDF",
      `'${input.fileName}' 파일에서 올바른 PDF 헤더를 찾을 수 없습니다. 손상되었거나 PDF 형식이 아닙니다.`,
      "정상적인 PDF 파일인지 확인하거나 강의자료 텍스트를 직접 붙여넣어 주세요.",
    );
  }

  const contentHash = computeContentHash(input.bytes);
  const documentId = input.documentId ?? generateStableId("doc");
  const cleanTitle =
    input.title?.trim() || input.fileName.replace(/\.pdf$/i, "");

  const { pdfjs, isBrowser } = await loadPdfJs();

  // Pass a copy of bytes because PDF.js transfers the ArrayBuffer to its worker.
  const dataCopy = new Uint8Array(input.bytes.byteLength);
  dataCopy.set(input.bytes);

  const loadParams: Record<string, unknown> = {
    data: dataCopy,
    isEvalSupported: false,
    useSystemFonts: true,
    disableFontFace: true,
  };

  if (isBrowser) {
    loadParams.cMapUrl = "/pdfjs/cmaps/";
    loadParams.cMapPacked = true;
  } else {
    loadParams.disableWorker = true;
    loadParams.verbosity = 0;
  }

  let loadingTask: ReturnType<typeof pdfjs.getDocument> | null = null;
  let pdfDoc: Awaited<ReturnType<typeof pdfjs.getDocument>["promise"]>;
  try {
    loadingTask = pdfjs.getDocument(loadParams);
    pdfDoc = await loadingTask.promise;
  } catch (err: unknown) {
    const name =
      err && typeof err === "object" && "name" in err
        ? String((err as { name: unknown }).name)
        : "";
    const message = err instanceof Error ? err.message : String(err);
    if (
      name === "PasswordException" ||
      /password|encrypt/i.test(message)
    ) {
      throw new DocumentProcessingError(
        "ENCRYPTED_PDF",
        "암호로 보호된 PDF는 브라우저에서 바로 텍스트를 추출할 수 없습니다.",
        "암호가 해제된 PDF를 등록하거나 텍스트를 직접 복사해 붙여넣어 주세요.",
      );
    }
    throw new DocumentProcessingError(
      "CORRUPTED_PDF",
      "PDF 파일을 여는 중 오류가 발생했습니다. 파일이 손상되었거나 지원하지 않는 형식입니다.",
      "다른 PDF 파일을 선택하거나 텍스트 직접 붙여넣기를 이용해 주세요.",
    );
  }

  try {
    const totalPages = pdfDoc.numPages;
    if (totalPages === 0) {
      throw new DocumentProcessingError(
        "EMPTY_FILE",
        "페이지가 없는 빈 PDF 파일입니다.",
        "내용이 있는 강의자료 PDF를 선택해 주세요.",
      );
    }

    const pagesToRead = Math.min(totalPages, MAX_PDF_PAGES);
    const pages: ExtractedPage[] = [];
    let totalMeaningfulChars = 0;

    for (let pageNo = 1; pageNo <= pagesToRead; pageNo++) {
      const page = await pdfDoc.getPage(pageNo);
      const textContent = await page.getTextContent();

      // Reconstruct line breaks cleanly using PDF item transform Y coordinates and hasEOL
      const lines: string[] = [];
      let currentLine = "";
      let prevY: number | null = null;

      for (const item of textContent.items) {
        if (!("str" in item)) continue;
        const str = item.str;
        const y = Array.isArray(item.transform) ? item.transform[5] : null;
        const movedLine =
          prevY !== null && y !== null && Math.abs(y - prevY) > 4;

        if (movedLine && currentLine.trim()) {
          lines.push(currentLine.trim());
          currentLine = str;
        } else {
          // Join cleanly without inserting spurious spaces inside Korean/Japanese syllables when tight
          if (currentLine && str && !currentLine.endsWith(" ") && !str.startsWith(" ")) {
            const needsSpace =
              /[A-Za-z0-9]$/.test(currentLine) && /^[A-Za-z0-9]/.test(str);
            currentLine += needsSpace ? ` ${str}` : str;
          } else {
            currentLine += str;
          }
        }

        if ("hasEOL" in item && item.hasEOL && currentLine.trim()) {
          lines.push(currentLine.trim());
          currentLine = "";
        }
        if (y !== null) prevY = y;
      }
      if (currentLine.trim()) {
        lines.push(currentLine.trim());
      }

      const normalizedPage = normalizeExtractedText(lines.join("\n"));
      totalMeaningfulChars += countMeaningfulChars(normalizedPage);
      pages.push({
        pageNumber: pageNo,
        text: normalizedPage,
        charCount: normalizedPage.length,
      });
    }

    // Detect image-scanned PDF (pages exist, virtually no extractable text; OCR not implemented!)
    const avgCharsPerPage = totalMeaningfulChars / pagesToRead;
    if (totalMeaningfulChars < 12 || (pagesToRead >= 1 && avgCharsPerPage < 8)) {
      throw new DocumentProcessingError(
        "IMAGE_SCAN_PDF",
        `총 ${totalPages}쪽의 PDF를 열었지만 추출 가능한 텍스트가 거의 없습니다(이미지 스캔 PDF로 보입니다). 현재 버전은 OCR(이미지 문자 인식)을 지원하지 않습니다.`,
        "텍스트가 포함된 PDF를 올리거나 '텍스트 직접 붙여넣기'로 핵심 내용을 등록해 주세요.",
      );
    }

    // Strip repeated running headers/footers before chunking so noise doesn't pollute embeddings/concepts
    const { pages: cleanedPages, removedCount } =
      stripRepeatedHeadersFooters(pages);
    const lowTextSlideWarning = detectLowTextSlideWarning(cleanedPages);

    const chunks = chunkPages(documentId, input.subjectId, cleanedPages, 1);
    const totalCharCount = cleanedPages.reduce((sum, p) => sum + p.charCount, 0);
    const warnings: string[] = [];
    if (totalPages > MAX_PDF_PAGES) {
      warnings.push(`전체 ${totalPages}쪽 중 앞부분 ${MAX_PDF_PAGES}쪽까지 추출했습니다.`);
    }
    if (lowTextSlideWarning) {
      warnings.push(lowTextSlideWarning);
    }
    const warning = warnings.length > 0 ? warnings.join(" ") : undefined;

    return {
      documentId,
      title: cleanTitle,
      fileName: input.fileName,
      sourceType: "pdf_upload",
      contentHash,
      byteSize: input.bytes.byteLength,
      pageCount: totalPages,
      charCount: totalCharCount,
      pages: cleanedPages,
      chunks,
      processingStatus: "ready",
      warning,
      lowTextSlideWarning,
      removedRepeatedLinesCount: removedCount,
    };
  } catch (err) {
    if (err instanceof DocumentProcessingError) throw err;
    throw new DocumentProcessingError(
      "EXTRACTION_FAILED",
      "PDF 텍스트 추출 중 예기치 않은 오류가 발생했습니다.",
      "다른 PDF 파일을 선택하거나 텍스트를 직접 붙여넣어 주세요.",
    );
  } finally {
    try {
      await pdfDoc.cleanup();
      await loadingTask?.destroy();
    } catch {
      // Ignore cleanup errors
    }
  }
}

export async function extractPdfFile(
  file: File,
  subjectId: string,
  title?: string,
): Promise<DocumentExtractionResult> {
  validatePdfFileMeta(file.name, file.size);
  const buffer = await file.arrayBuffer();
  return extractPdfFromBytes({
    bytes: new Uint8Array(buffer),
    fileName: file.name,
    subjectId,
    title,
  });
}

export function extractPastedText(input: {
  text: string;
  title: string;
  subjectId: string;
  documentId?: string;
}): DocumentExtractionResult {
  const normalized = normalizeExtractedText(input.text);
  if (countMeaningfulChars(normalized) < 10) {
    throw new DocumentProcessingError(
      "EMPTY_FILE",
      "등록할 텍스트 내용이 너무 짧거나 비어 있습니다(최소 10자 이상).",
      "강의 노트나 교재 문단을 붙여넣어 주세요.",
    );
  }
  if (normalized.length > MAX_TEXT_CHARS) {
    throw new DocumentProcessingError(
      "FILE_TOO_LARGE",
      `텍스트 길이(${normalized.length.toLocaleString()}자)가 한도(${MAX_TEXT_CHARS.toLocaleString()}자)를 초과했습니다.`,
      "단원별로 나누어 등록해 주세요.",
    );
  }

  const documentId = input.documentId ?? generateStableId("txt");
  const cleanTitle = input.title.trim() || "직접 입력 강의자료";
  const contentHash = computeContentHash(normalized);
  const byteSize = new TextEncoder().encode(normalized).byteLength;

  // Support explicit page breaks (--- or [Page N] / === N쪽 ===) if user pasted multi-page notes
  const rawSections = normalized
    .split(/\n(?:---+|===+\s*(?:\d+쪽|page\s*\d+)?\s*===+)\n/i)
    .map((s) => s.trim())
    .filter(Boolean);

  const pages: ExtractedPage[] = rawSections.map((section, idx) => ({
    pageNumber: idx + 1,
    text: section,
    charCount: section.length,
  }));

  const chunks = chunkPages(documentId, input.subjectId, pages, 1);

  return {
    documentId,
    title: cleanTitle,
    sourceType: "text_paste",
    contentHash,
    byteSize,
    pageCount: pages.length,
    charCount: normalized.length,
    pages,
    chunks,
    processingStatus: "ready",
  };
}

export function toLearningMaterialMeta(
  extraction: DocumentExtractionResult,
  subjectId: string,
  linkedConceptIds: string[] = [],
  persistenceStatus: MaterialPersistenceStatus = "pending",
): LearningMaterial {
  const now = new Date().toISOString();
  return {
    id: extraction.documentId,
    subjectId,
    title: extraction.title,
    fileName: extraction.fileName,
    sourceType: extraction.sourceType,
    contentHash: extraction.contentHash,
    byteSize: extraction.byteSize,
    pageCount: extraction.pageCount,
    chunkCount: extraction.chunks.length,
    charCount: extraction.charCount,
    processingStatus: extraction.processingStatus,
    persistenceStatus,
    processingNote: extraction.warning,
    version: 1,
    linkedConceptIds,
    createdAt: now,
    updatedAt: now,
  };
}
