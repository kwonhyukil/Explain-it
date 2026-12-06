import type { EvidenceRecord, MaterialChunk } from "../types";

export interface RetrievalOptions {
  subjectId?: string;
  conceptId?: string;
  documentIds?: string[];
  linkedChunkIds?: string[];
  limit?: number;
  includeOfficialDocs?: boolean;
  includeDemoFixtures?: boolean;
}

export interface RetrievalResponse {
  query: string;
  mode: "local_keyword" | "hybrid_rag" | "vector_rag";
  items: EvidenceRecord[];
  /** Explicit reliability disclaimer so keyword search is never misrepresented as semantic RAG verification. */
  disclaimer: string;
}

/**
 * Modular retrieval boundary separating document search from answer evaluation (Spec 8.4).
 * Default v3.0 implementation is zero-cost LocalKeywordRetriever.
 * Future RAG upgrades (EmbeddingProvider, VectorStore, HybridSearch, Reranker) plug in behind this interface.
 */
export interface EvidenceRetriever {
  readonly mode: RetrievalResponse["mode"];
  search(
    query: string,
    chunks: MaterialChunk[],
    options?: RetrievalOptions,
  ): RetrievalResponse;
}

/** Extension contracts reserved for future RAG expansion (not required in zero-cost v3.0). */
export interface EmbeddingProvider {
  embed(texts: string[]): Promise<number[][]>;
}

export interface VectorStore {
  upsert(items: { id: string; vector: number[]; metadata: Record<string, unknown> }[]): Promise<void>;
  query(vector: number[], topK: number): Promise<{ id: string; score: number }[]>;
}

export interface Reranker {
  rerank(query: string, candidates: EvidenceRecord[]): Promise<EvidenceRecord[]>;
}
