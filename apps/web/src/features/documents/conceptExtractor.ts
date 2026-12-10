import { domainGlossary } from "../../data/termGlossary";
import type {
  ConceptCandidate,
  LearningConcept,
  MaterialChunk,
} from "../../types";

const STOPWORDS = new Set([
  // Korean common functional & study-meta words (prevent noise like '연습', '표현', '시험')
  "그리고", "그러나", "하지만", "따라서", "때문", "위해", "통해", "대한", "관련",
  "경우", "사용", "이용", "설명", "정의", "개념", "예시", "다음", "이전", "기준",
  "내용", "방식", "구조", "단계", "결과", "과정", "문제", "해결", "중요", "필요",
  "있는", "없는", "하는", "되는", "이다", "한다", "된다", "있다", "없다", "수행",
  "각각", "모두", "다른", "같은", "하나", "여러", "항상", "직접", "자동", "기본",
  "연습", "표현", "시험", "정답", "해설", "학습", "핵심", "예상", "대비", "정리",
  "참고", "주의", "페이지", "프린트", "범위", "목차", "요약", "복습", "암기", "기말",
  "중간", "기말고사", "중간고사", "강의", "자료", "노트", "과목", "단원", "항목",
  "비교", "확인", "선택", "적용", "활용", "연결", "이해", "실전", "점검", "안내",
  "순서", "준비", "완성", "문장", "단어", "의미", "특징", "종류", "방법", "이유",
  // English common words
  "the", "and", "for", "that", "with", "this", "from", "are", "was", "were",
  "have", "has", "can", "will", "not", "but", "into", "when", "where", "which",
  "what", "how", "why", "use", "used", "using", "each", "also", "more", "than",
  "such", "only", "does", "into", "over", "after", "before", "between", "should",
  // Japanese common words
  "これ", "それ", "あれ", "ため", "こと", "もの", "よう", "について", "における",
]);

// Built-in static demo concept IDs protected on the backend (`STATIC_CONTRACT_PROTECTED`).
// User-uploaded PDFs must NEVER auto-bind to these IDs so user DB PDFs can create independent contracts.
const STATIC_PROTECTED_CONCEPT_IDS = new Set([
  "acid",
  "isolation",
  "rollback",
  "index",
]);

function normalizeKey(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, " ");
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function makeExcerpt(text: string, term: string, maxLen = 140): string {
  const idx = text.toLowerCase().indexOf(term.toLowerCase());
  if (idx < 0) return text.slice(0, maxLen).trim();
  const start = Math.max(0, idx - 40);
  const end = Math.min(text.length, idx + term.length + 80);
  const slice = text.slice(start, end).trim();
  return `${start > 0 ? "…" : ""}${slice}${end < text.length ? "…" : ""}`;
}

/**
 * Zero-cost rule-based concept candidate extractor.
 * Uses:
 * 1. Domain glossary matching (DB, AI Agent/LangGraph, Programming, Spring/OOP)
 * 2. Headings & numbered section titles
 * 3. Document title match
 * 4. Repeated significant domain terms (Korean/English/Japanese)
 * 5. Existing registered concept matching
 *
 * Output items are strictly labeled as "규칙 기반 학습 개념 후보" (NOT AI semantic analysis).
 */
export function extractConceptCandidates(input: {
  documentId: string;
  title: string;
  chunks: MaterialChunk[];
  existingConcepts?: LearningConcept[];
  maxCandidates?: number;
}): ConceptCandidate[] {
  const maxCandidates = input.maxCandidates ?? 12;
  const candidateMap = new Map<string, ConceptCandidate>();
  const existingByName = new Map<string, string>();

  for (const c of input.existingConcepts ?? []) {
    if (STATIC_PROTECTED_CONCEPT_IDS.has(c.id)) continue;
    existingByName.set(normalizeKey(c.title), c.id);
    existingByName.set(normalizeKey(c.id), c.id);
  }

  const upsert = (cand: {
    name: string;
    sourceReason: ConceptCandidate["sourceReason"];
    sourceReasonLabel: string;
    matchedConceptId?: string;
    chunkId: string;
    pageNumber: number;
    excerpt: string;
    frequency?: number;
  }) => {
    const cleanName = cand.name.trim().replace(/^[\d.\-•·)\]]+\s*/, "").trim();
    if (cleanName.length < 2 || cleanName.length > 48) return;
    const key = normalizeKey(cleanName);
    if (STOPWORDS.has(key)) return;

    const prev = candidateMap.get(key);
    const rawMatchedId = cand.matchedConceptId ?? existingByName.get(key);
    const matchedId =
      rawMatchedId && STATIC_PROTECTED_CONCEPT_IDS.has(rawMatchedId)
        ? undefined
        : rawMatchedId;
    if (prev) {
      if (!prev.chunkIds.includes(cand.chunkId)) prev.chunkIds.push(cand.chunkId);
      if (!prev.pageNumbers.includes(cand.pageNumber)) {
        prev.pageNumbers.push(cand.pageNumber);
        prev.pageNumbers.sort((a, b) => a - b);
      }
      prev.frequency += cand.frequency ?? 1;
      if (!prev.matchedConceptId && matchedId) {
        prev.matchedConceptId = matchedId;
      }
    } else {
      candidateMap.set(key, {
        candidateId: `cand-${input.documentId}-${candidateMap.size + 1}`,
        documentId: input.documentId,
        name: cleanName,
        sourceReason: cand.sourceReason,
        sourceReasonLabel: cand.sourceReasonLabel,
        matchedConceptId: matchedId,
        chunkIds: [cand.chunkId],
        pageNumbers: [cand.pageNumber],
        excerpt: cand.excerpt,
        frequency: cand.frequency ?? 1,
        selected: true,
      });
    }
  };

  // 1. Glossary matching (highest domain relevance)
  for (const entry of domainGlossary) {
    const matchedChunks: MaterialChunk[] = [];
    let totalHits = 0;
    for (const chunk of input.chunks) {
      let chunkHit = false;
      for (const alias of entry.aliases) {
        const isAscii = /^[A-Za-z0-9_\-()\s@.+]+$/.test(alias);
        const re = isAscii
          ? new RegExp(`(?<![A-Za-z0-9_])${escapeRegExp(alias)}(?![A-Za-z0-9_])`, "gi")
          : new RegExp(escapeRegExp(alias), "gi");
        const matches = chunk.text.match(re);
        if (matches && matches.length > 0) {
          totalHits += matches.length;
          chunkHit = true;
        }
      }
      if (chunkHit) matchedChunks.push(chunk);
    }

    if (matchedChunks.length > 0) {
      for (const chunk of matchedChunks) {
        upsert({
          name: entry.term,
          sourceReason: "glossary",
          sourceReasonLabel: `전공 용어 사전 일치 (${entry.category})`,
          matchedConceptId: entry.matchedConceptId,
          chunkId: chunk.chunkId,
          pageNumber: chunk.pageNumber,
          excerpt: makeExcerpt(chunk.text, entry.aliases[0]),
          frequency: Math.max(1, Math.round(totalHits / matchedChunks.length)),
        });
      }
    }
  }

  // 2. Headings inside chunks
  for (const chunk of input.chunks) {
    if (chunk.heading) {
      const cleanHeading = chunk.heading
        .replace(/^(제\s*\d+\s*[장절과주]|Chapter\s+\d+|Part\s+\d+|\d+(?:\.\d+)*[.)])\s*/i, "")
        .trim();
      if (cleanHeading.length >= 2 && cleanHeading.length <= 42) {
        upsert({
          name: cleanHeading,
          sourceReason: "heading",
          sourceReasonLabel: "문서 소제목 추출",
          chunkId: chunk.chunkId,
          pageNumber: chunk.pageNumber,
          excerpt: chunk.text.slice(0, 140),
          frequency: 2,
        });
      }
    }
  }

  // 3. Repeated significant terms (Korean/English/Japanese)
  const termCounts = new Map<
    string,
    { display: string; count: number; chunk: MaterialChunk }
  >();
  for (const chunk of input.chunks) {
    const tokens =
      chunk.text.match(
        /[A-Za-z][A-Za-z0-9_-]{2,24}|[가-힣]{2,12}|[\u3040-\u30FF\u4E00-\u9FFF]{2,12}/g,
      ) ?? [];
    for (const rawTok of tokens) {
      // Strip common Korean trailing particles for rough root frequency grouping
      const tok = rawTok.replace(/(은|는|이|가|을|를|에|의|로|으로|와|과|에서|부터|까지)$/, "");
      if (tok.length < 2) continue;
      const key = normalizeKey(tok);
      if (STOPWORDS.has(key)) continue;
      const prev = termCounts.get(key);
      if (prev) {
        prev.count += 1;
      } else {
        termCounts.set(key, { display: tok, count: 1, chunk });
      }
    }
  }

  const repeated = [...termCounts.values()]
    .filter((entry) => entry.count >= 2)
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  for (const entry of repeated) {
    upsert({
      name: entry.display,
      sourceReason: "repeated_term",
      sourceReasonLabel: `반복 등장 용어 (${entry.count}회)`,
      chunkId: entry.chunk.chunkId,
      pageNumber: entry.chunk.pageNumber,
      excerpt: makeExcerpt(entry.chunk.text, entry.display),
      frequency: entry.count,
    });
  }

  // 4. Document title fallback if very few candidates found
  if (candidateMap.size === 0 && input.chunks.length > 0 && input.title.trim()) {
    upsert({
      name: input.title.trim().slice(0, 40),
      sourceReason: "title",
      sourceReasonLabel: "문서 제목 기반 후보",
      chunkId: input.chunks[0].chunkId,
      pageNumber: input.chunks[0].pageNumber,
      excerpt: input.chunks[0].text.slice(0, 140),
      frequency: 1,
    });
  }

  const rankWeight: Record<ConceptCandidate["sourceReason"], number> = {
    glossary: 40,
    heading: 30,
    user_selection: 35,
    repeated_term: 15,
    title: 10,
  };

  return [...candidateMap.values()]
    .sort(
      (a, b) =>
        rankWeight[b.sourceReason] +
        b.frequency * 2 -
        (rankWeight[a.sourceReason] + a.frequency * 2),
    )
    .slice(0, maxCandidates)
    .map((c, idx) => ({
      ...c,
      // Auto-select top 6 by default so user can easily review & toggle
      selected: idx < 6,
    }));
}

export function createCandidateFromSelection(input: {
  documentId: string;
  name: string;
  selectedSentence: string;
  chunkId: string;
  pageNumber: number;
}): ConceptCandidate {
  return {
    candidateId: `cand-sel-${crypto.randomUUID().slice(0, 8)}`,
    documentId: input.documentId,
    name: input.name.trim(),
    sourceReason: "user_selection",
    sourceReasonLabel: "사용자 선택 문장",
    chunkIds: [input.chunkId],
    pageNumbers: [input.pageNumber],
    excerpt: input.selectedSentence.trim().slice(0, 180),
    frequency: 1,
    selected: true,
  };
}
