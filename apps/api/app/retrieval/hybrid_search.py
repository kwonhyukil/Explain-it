"""Hybrid Search (BM25 + Cosine Vector) with Reciprocal Rank Fusion (RRF) and optional Neural Reranker (Spec 9.2, 10, 11)."""

from __future__ import annotations

import time
from dataclasses import dataclass, field

from app.retrieval.document_store import (
    PREPROCESSING_VERSION,
    DocumentChunk,
    LocalDocumentStore,
)
from app.retrieval.embedding import LocalEmbeddingService
from app.retrieval.keyword_search import RankedChunkScore, bm25_search
from app.retrieval.reranker import (
    CrossEncoderReranker,
    RerankCandidate,
    RetrievalExecutionMode,
)
from app.retrieval.vector_index import vector_search


def build_retrieval_query(
    *,
    question: str,
    concept_title: str | None = None,
    criterion_keywords: list[str] | None = None,
    student_answer: str | None = None,
    max_answer_chars: int = 240,
) -> str:
    """Constructs a multi-signal retrieval query anchored on approved question & criteria (Spec 9.2).

    Student answer is ONLY a bounded secondary signal so misconceptions in student text
    never hijack evidence retrieval!
    """
    parts: list[str] = []
    if concept_title and concept_title.strip():
        parts.append(concept_title.strip())
    if question.strip():
        parts.append(question.strip())
    if criterion_keywords:
        cleaned = [kw.strip() for kw in criterion_keywords if kw and kw.strip()]
        if cleaned:
            parts.append(" ".join(cleaned))
    if student_answer and student_answer.strip():
        parts.append(student_answer.strip()[:max_answer_chars])
    return "\n".join(parts)


def reciprocal_rank_fusion(
    keyword_results: list[RankedChunkScore],
    vector_results: list[RankedChunkScore],
    *,
    k: int = 60,
    top_k: int = 20,
) -> list[tuple[str, float]]:
    """Combines keyword and vector rankings via RRF(d) = sum(1 / (k + rank_i(d))) with deterministic chunk_id tie-break."""
    scores: dict[str, float] = {}
    for rank_idx, item in enumerate(keyword_results, start=1):
        scores[item.chunk_id] = scores.get(item.chunk_id, 0.0) + 1.0 / (k + rank_idx)
    for rank_idx, item in enumerate(vector_results, start=1):
        scores[item.chunk_id] = scores.get(item.chunk_id, 0.0) + 1.0 / (k + rank_idx)

    ranked = sorted(scores.items(), key=lambda pair: (-pair[1], pair[0]))
    return [(cid, round(score, 8)) for cid, score in ranked[:top_k]]


@dataclass
class HybridSearchResult:
    query: str
    retrieval_mode: RetrievalExecutionMode
    candidates: list[RerankCandidate]
    keyword_count: int
    vector_count: int
    hybrid_count: int
    reranker_model: str | None = None
    reranker_error: str | None = None
    vector_error: str | None = None
    timings_ms: dict[str, float] = field(default_factory=dict)


async def run_hybrid_retrieval(
    *,
    store: LocalDocumentStore,
    query: str,
    subject_id: str | None = None,
    document_ids: list[str] | None = None,
    embedding_service: LocalEmbeddingService | None = None,
    embedding_model: str | None = None,
    reranker: CrossEncoderReranker | None = None,
    use_reranker: bool = True,
    keyword_top_k: int = 20,
    vector_top_k: int = 20,
    hybrid_top_k: int = 20,
    final_top_k: int = 5,
    rrf_k: int = 60,
    require_ready: bool = True,
) -> HybridSearchResult:
    """Executes strictly server-scoped Keyword + Vector + RRF Hybrid Search + optional Neural Reranker."""
    timings: dict[str, float] = {}

    chunks: list[DocumentChunk] = store.get_active_chunks(
        subject_id=subject_id,
        document_ids=document_ids,
        require_ready=require_ready,
    )
    if not chunks:
        return HybridSearchResult(
            query=query,
            retrieval_mode="retrieval_failed",
            candidates=[],
            keyword_count=0,
            vector_count=0,
            hybrid_count=0,
            timings_ms=timings,
        )

    chunk_by_id = {c.chunk_id: c for c in chunks}

    # 1. Keyword Search (BM25)
    t0 = time.perf_counter()
    kw_results = bm25_search(query, chunks, top_k=keyword_top_k)
    timings["keyword_ms"] = round((time.perf_counter() - t0) * 1000.0, 2)
    kw_map = {r.chunk_id: r for r in kw_results}

    # 2. Vector Search (Cosine Similarity over active model + preprocessing version)
    vec_results: list[RankedChunkScore] = []
    vec_error: str | None = None
    vector_used = False
    if embedding_service is not None and embedding_model:
        t1 = time.perf_counter()
        active_embeddings = store.get_active_embeddings(
            embedding_model=embedding_model,
            preprocessing_version=PREPROCESSING_VERSION,
            subject_id=subject_id,
            document_ids=document_ids,
        )
        if active_embeddings:
            try:
                expected_dim = active_embeddings[0].embedding_dimension
                # P1-04: Verify model digest consistency if provider can resolve current digest
                current_digest: str | None = None
                resolve_fn = getattr(embedding_service.provider, "resolve_model_digest", None)
                if callable(resolve_fn):
                    current_digest = await resolve_fn(embedding_model)
                stored_digests = {
                    e.embedding_model_digest
                    for e in active_embeddings
                    if e.embedding_model_digest
                }
                if current_digest and stored_digests and current_digest not in stored_digests:
                    store.mark_stale_if_model_changed(
                        embedding_model,
                        PREPROCESSING_VERSION,
                        active_embedding_digest=current_digest,
                    )
                    vec_error = "임베딩 모델 버전(digest)이 변경되어 재색인이 필요합니다."
                else:
                    q_vec = await embedding_service.embed_query(
                        query,
                        model=embedding_model,
                        expected_dimension=expected_dim,
                    )
                    vec_results = vector_search(q_vec, active_embeddings, top_k=vector_top_k)
                    vector_used = True
            except Exception as exc:
                err_text = str(exc)
                if "EMBED_DIMENSION_MISMATCH" in err_text or "차원이 일치하지 않습니다" in err_text:
                    store.mark_stale_if_model_changed(
                        embedding_model,
                        PREPROCESSING_VERSION,
                        active_embedding_dimension=-1,
                    )
                vec_error = err_text
        timings["vector_ms"] = round((time.perf_counter() - t1) * 1000.0, 2)
    vec_map = {r.chunk_id: r for r in vec_results}

    # 3. Hybrid RRF Fusion
    t2 = time.perf_counter()
    fused = reciprocal_rank_fusion(kw_results, vec_results, k=rrf_k, top_k=hybrid_top_k)
    timings["hybrid_ms"] = round((time.perf_counter() - t2) * 1000.0, 2)

    hybrid_candidates: list[RerankCandidate] = []
    for cid, rrf_score in fused:
        chunk = chunk_by_id.get(cid)
        if chunk is None:
            continue
        kw_hit = kw_map.get(cid)
        vec_hit = vec_map.get(cid)
        hybrid_candidates.append(
            RerankCandidate(
                chunk=chunk,
                hybrid_score=rrf_score,
                keyword_score=kw_hit.score if kw_hit else None,
                vector_score=vec_hit.score if vec_hit else None,
                matched_terms=kw_hit.matched_terms if kw_hit else (),
            )
        )

    base_mode: RetrievalExecutionMode = (
        "hybrid_only" if vector_used else "keyword_only"
    )
    if not hybrid_candidates:
        return HybridSearchResult(
            query=query,
            retrieval_mode="retrieval_failed" if vec_error else base_mode,
            candidates=[],
            keyword_count=len(kw_results),
            vector_count=len(vec_results),
            hybrid_count=0,
            vector_error=vec_error,
            timings_ms=timings,
        )

    # 4. Optional Real Neural Reranker (never faked!)
    reranker_error: str | None = None
    reranker_model: str | None = None
    final_mode: RetrievalExecutionMode = base_mode
    final_candidates = hybrid_candidates[:final_top_k]

    if use_reranker and reranker is not None:
        t3 = time.perf_counter()
        try:
            if reranker.is_available():
                final_candidates = reranker.rerank(
                    query,
                    hybrid_candidates,
                    top_k=final_top_k,
                )
                final_mode = "hybrid_reranked" if vector_used else "keyword_only"
                reranker_model = reranker.model_name
            else:
                reranker_error = getattr(reranker, "load_error", None) or "Reranker unavailable"
        except Exception as exc:
            reranker_error = f"Reranker failed ({type(exc).__name__}); fell back to {base_mode}."
            final_mode = base_mode
            final_candidates = hybrid_candidates[:final_top_k]
        timings["rerank_ms"] = round((time.perf_counter() - t3) * 1000.0, 2)

    return HybridSearchResult(
        query=query,
        retrieval_mode=final_mode,
        candidates=final_candidates,
        keyword_count=len(kw_results),
        vector_count=len(vec_results),
        hybrid_count=len(hybrid_candidates),
        reranker_model=reranker_model,
        reranker_error=reranker_error,
        vector_error=vec_error,
        timings_ms=timings,
    )
