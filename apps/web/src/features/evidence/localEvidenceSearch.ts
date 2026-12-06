import { expandedEvidenceRecords } from "../../data/expandedContent";
import { evidenceById } from "../../data/rubrics";
import type {
  EvidenceRetriever,
  RetrievalOptions,
  RetrievalResponse,
} from "../../infrastructure/retrievalInterface";
import type { EvidenceRecord, LearningMaterial, MaterialChunk } from "../../types";

export const LOCAL_SEARCH_DISCLAIMER =
  "로컬 키워드·문단 검색으로 찾은 근거 후보입니다. 키워드 일치가 답변의 정답성이나 완전한 의미 기반 RAG 검증을 자동으로 보장하지 않습니다.";

const KOREAN_PARTICLES =
  /(은|는|이|가|을|를|에|의|로|으로|와|과|에서|부터|까지|처럼|보다|도|만)$/;

export function tokenizeSearchQuery(query: string): string[] {
  const normalized = query.normalize("NFKC").toLowerCase().trim();
  if (!normalized) return [];

  const rawTokens =
    normalized.match(
      /[a-z0-9_-]{2,}|[가-힣]{2,}|[\u3040-\u30FF\u4E00-\u9FFF]{2,}/g,
    ) ?? [];

  const tokens = new Set<string>();
  for (const tok of rawTokens) {
    tokens.add(tok);
    if (/[가-힣]/.test(tok) && tok.length >= 3) {
      const stripped = tok.replace(KOREAN_PARTICLES, "");
      if (stripped.length >= 2) tokens.add(stripped);
    }
  }
  return [...tokens];
}

function scoreTextMatch(
  text: string,
  queryTokens: string[],
  rawQuery: string,
): { score: number; matchedTerms: string[] } {
  const lower = text.normalize("NFKC").toLowerCase();
  const matchedTerms: string[] = [];
  let score = 0;

  if (rawQuery.trim().length >= 2 && lower.includes(rawQuery.trim().toLowerCase())) {
    score += 12;
  }

  for (const token of queryTokens) {
    if (!lower.includes(token)) continue;
    matchedTerms.push(token);
    // Count occurrences capped at 5 per term
    let idx = 0;
    let hits = 0;
    while ((idx = lower.indexOf(token, idx)) !== -1 && hits < 5) {
      hits += 1;
      idx += token.length;
    }
    score += 4 + Math.min(hits, 4) * 1.5 + Math.min(token.length, 8) * 0.3;
  }

  return { score, matchedTerms };
}

export class LocalKeywordRetriever implements EvidenceRetriever {
  readonly mode = "local_keyword" as const;
  private readonly materialNameLookup: Map<string, string>;

  constructor(materials: LearningMaterial[] = []) {
    this.materialNameLookup = new Map(materials.map((m) => [m.id, m.title]));
  }

  search(
    query: string,
    chunks: MaterialChunk[],
    options: RetrievalOptions = {},
  ): RetrievalResponse {
    const limit = options.limit ?? 6;
    const tokens = tokenizeSearchQuery(query);
    const linkedSet = new Set(options.linkedChunkIds ?? []);
    const docFilter = options.documentIds?.length
      ? new Set(options.documentIds)
      : null;

    const scored: EvidenceRecord[] = [];

    // 1. User-uploaded / pasted material chunks (actual verbatim extracted passages + pageNumber)
    for (const chunk of chunks) {
      if (options.subjectId && chunk.subjectId !== options.subjectId) continue;
      if (docFilter && !docFilter.has(chunk.documentId)) continue;

      const isLinked = linkedSet.has(chunk.chunkId);
      const { score, matchedTerms } =
        tokens.length > 0
          ? scoreTextMatch(
              `${chunk.heading ?? ""} ${chunk.text}`,
              tokens,
              query,
            )
          : { score: isLinked ? 6 : 1, matchedTerms: [] };

      const totalScore = score + (isLinked ? 8 : 0);
      if (totalScore <= 0 && !isLinked) continue;

      const materialName =
        this.materialNameLookup.get(chunk.documentId) ?? "등록한 강의자료";

      scored.push({
        id: chunk.chunkId,
        materialName,
        documentId: chunk.documentId,
        pageNumber: chunk.pageNumber,
        locator: `${chunk.pageNumber}쪽 · 문단 ${chunk.paragraphIndex + 1}`,
        chunkId: chunk.chunkId,
        excerpt: chunk.text,
        evidenceType: "user_material",
        reviewStatus: "unverified_candidate",
        matchedTerms,
        score: totalScore,
      });
    }

    // 2. Curated official-documentation reference cards (for AI Agent/LangGraph, Programming, Spring)
    if (options.includeOfficialDocs !== false) {
      for (const rec of Object.values(expandedEvidenceRecords)) {
        const directConceptMatch =
          options.conceptId && rec.id === `ref-${options.conceptId}`;
        const { score, matchedTerms } =
          tokens.length > 0
            ? scoreTextMatch(
                `${rec.materialName} ${rec.locator} ${rec.excerpt}`,
                tokens,
                query,
              )
            : { score: directConceptMatch ? 10 : 0, matchedTerms: [] };
        const totalScore = score + (directConceptMatch ? 10 : 0);
        if (totalScore <= 0) continue;

        scored.push({
          ...rec,
          matchedTerms,
          score: totalScore,
        });
      }
    }

    // 3. Built-in demo fixture cards (DB concepts)
    if (options.includeDemoFixtures !== false) {
      for (const ev of Object.values(evidenceById)) {
        const { score, matchedTerms } =
          tokens.length > 0
            ? scoreTextMatch(`${ev.id} ${ev.quote}`, tokens, query)
            : { score: 0, matchedTerms: [] };
        if (score <= 0) continue;

        scored.push({
          id: `fixture-${ev.id}`,
          materialName: ev.source,
          documentId: "demo-db-fixture",
          pageNumber: null,
          locator: ev.locator,
          chunkId: ev.id,
          excerpt: ev.quote,
          evidenceType: "demo_fixture",
          reviewStatus: "demo_only",
          matchedTerms,
          score,
        });
      }
    }

    scored.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));

    return {
      query,
      mode: "local_keyword",
      items: scored.slice(0, limit),
      disclaimer: LOCAL_SEARCH_DISCLAIMER,
    };
  }
}

export function searchLocalEvidence(input: {
  query: string;
  chunks: MaterialChunk[];
  materials?: LearningMaterial[];
  options?: RetrievalOptions;
}): RetrievalResponse {
  const retriever = new LocalKeywordRetriever(input.materials ?? []);
  return retriever.search(input.query, input.chunks, input.options);
}
