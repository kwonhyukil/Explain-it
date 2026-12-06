"""Tests for SQLite RAG store, embeddings, BM25, vector search, RRF hybrid search, and Reranker (RAG-01 ~ RAG-12)."""

from __future__ import annotations

import json
import math
import httpx
import pytest
from fastapi.testclient import TestClient

from app.main import app, local_services
from app.providers.ollama import OllamaProvider
from app.retrieval.context_builder import build_bounded_evaluation_context
from app.retrieval.document_store import (
    DocumentChunk,
    LocalDocumentStore,
    normalize_text_for_search,
)
from app.retrieval.embedding import (
    EmbeddingValidationError,
    LocalEmbeddingService,
    validate_and_normalize_vector,
)
from app.retrieval.hybrid_search import (
    build_retrieval_query,
    reciprocal_rank_fusion,
    run_hybrid_retrieval,
)
from app.retrieval.keyword_search import RankedChunkScore, bm25_search
from app.retrieval.reranker import RerankCandidate
from app.retrieval.vector_index import cosine_similarity, vector_search


def _mock_embed_handler(vectors_by_call: list[list[list[float]]]):
    idx = 0

    def handler(_req: httpx.Request) -> httpx.Response:
        nonlocal idx
        vecs = vectors_by_call[min(idx, len(vectors_by_call) - 1)]
        idx += 1
        return httpx.Response(
            200,
            json={"model": "bge-m3", "embeddings": vecs, "total_duration": 50_000_000},
        )

    return handler


def _make_provider(handler) -> OllamaProvider:
    client = httpx.AsyncClient(
        transport=httpx.MockTransport(handler),
        follow_redirects=False,
        trust_env=False,
    )
    return OllamaProvider(base_url="http://127.0.0.1:11434", http_client=client)


def test_rag01_rag02_index_preserves_page_numbers_and_null_for_pasted_text():
    store = LocalDocumentStore(":memory:")
    pdf_chunk = DocumentChunk(
        chunk_id="doc1-p3-c1",
        document_id="doc1",
        document_version=1,
        content_hash="hash-1",
        subject_id="ai-agent",
        page_number=3,
        heading="State Reducer",
        original_text="Reducer는 병렬 Node의 상태 업데이트를 병합합니다.",
        normalized_text=normalize_text_for_search("Reducer는 병렬 Node의 상태 업데이트를 병합합니다."),
    )
    paste_chunk = DocumentChunk(
        chunk_id="txt1-c1",
        document_id="txt1",
        document_version=1,
        content_hash="hash-2",
        subject_id="ai-agent",
        page_number=None,
        heading=None,
        original_text="직접 붙여넣은 텍스트에는 가짜 페이지 번호가 없어야 합니다.",
        normalized_text=normalize_text_for_search("직접 붙여넣은 텍스트에는 가짜 페이지 번호가 없어야 합니다."),
    )
    store.begin_indexing(
        document_id="doc1",
        subject_id="ai-agent",
        title="LangGraph PDF",
        document_version=1,
        content_hash="hash-1",
        chunks=[pdf_chunk],
    )
    store.complete_indexing(
        document_id="doc1",
        document_version=1,
        embeddings=[],
        embedding_model=None,
        embedding_model_digest=None,
        embedding_dimension=None,
    )
    store.begin_indexing(
        document_id="txt1",
        subject_id="ai-agent",
        title="Pasted Note",
        document_version=1,
        content_hash="hash-2",
        chunks=[paste_chunk],
    )
    store.complete_indexing(
        document_id="txt1",
        document_version=1,
        embeddings=[],
        embedding_model=None,
        embedding_model_digest=None,
        embedding_dimension=None,
    )

    chunks = store.get_active_chunks(subject_id="ai-agent")
    by_id = {c.chunk_id: c for c in chunks}
    assert by_id["doc1-p3-c1"].page_number == 3
    assert by_id["txt1-c1"].page_number is None


def test_rag03_rag04_rejects_dimension_mismatch_nan_inf_and_zero_vectors():
    with pytest.raises(EmbeddingValidationError) as e_dim:
        validate_and_normalize_vector([1.0, 2.0], expected_dimension=3)
    assert e_dim.value.code == "EMBED_DIMENSION_MISMATCH"

    with pytest.raises(EmbeddingValidationError) as e_nan:
        validate_and_normalize_vector([1.0, float("nan"), 0.5])
    assert e_nan.value.code == "EMBED_NON_FINITE"

    with pytest.raises(EmbeddingValidationError) as e_inf:
        validate_and_normalize_vector([1.0, float("inf")])
    assert e_inf.value.code == "EMBED_NON_FINITE"

    with pytest.raises(EmbeddingValidationError) as e_zero:
        validate_and_normalize_vector([0.0, 0.0, 0.0])
    assert e_zero.value.code == "EMBED_ZERO_VECTOR"

    with pytest.raises(ValueError):
        cosine_similarity([1.0, 0.0], [1.0, 0.0, 0.0])


@pytest.mark.anyio
async def test_rag05_rag06_rag07_rag08_rag09_hybrid_scope_stale_delete_and_reranker_fallback():
    store = LocalDocumentStore(":memory:")
    chunks_a = [
        DocumentChunk(
            chunk_id="docA-c1",
            document_id="docA",
            document_version=1,
            content_hash="hA",
            subject_id="ai-agent",
            page_number=1,
            heading="Fan-in",
            original_text="Fan-in gathers parallel branch outputs inside the same super-step.",
            normalized_text="Fan-in gathers parallel branch outputs inside the same super-step.",
        ),
        DocumentChunk(
            chunk_id="docA-c2",
            document_id="docA",
            document_version=1,
            content_hash="hA",
            subject_id="ai-agent",
            page_number=2,
            heading="Checkpointer",
            original_text="Checkpointer saves graph state snapshots after every super-step.",
            normalized_text="Checkpointer saves graph state snapshots after every super-step.",
        ),
    ]
    chunks_other = [
        DocumentChunk(
            chunk_id="docB-c1",
            document_id="docB",
            document_version=1,
            content_hash="hB",
            subject_id="databases",
            page_number=1,
            heading="Fan-in DB Noise",
            original_text="Fan-in keyword in another subject must never leak into ai-agent search.",
            normalized_text="Fan-in keyword in another subject must never leak into ai-agent search.",
        )
    ]

    provider = _make_provider(
        _mock_embed_handler(
            [
                [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0]],  # docA
                [[1.0, 0.0, 0.0]],  # docB
                [[0.95, 0.05, 0.0]],  # query
            ]
        )
    )
    embed_svc = LocalEmbeddingService(provider, batch_size=8)

    for doc_id, subj, chs in [
        ("docA", "ai-agent", chunks_a),
        ("docB", "databases", chunks_other),
    ]:
        store.begin_indexing(
            document_id=doc_id,
            subject_id=subj,
            title=doc_id,
            document_version=1,
            content_hash=chs[0].content_hash,
            chunks=chs,
            embedding_model="bge-m3",
        )
        res = await embed_svc.embed_chunks(chs, model="bge-m3")
        store.complete_indexing(
            document_id=doc_id,
            document_version=1,
            embeddings=res.records,
            embedding_model="bge-m3",
            embedding_model_digest="sha256:abc",
            embedding_dimension=3,
        )

    # RAG-07 & RAG-08 & RAG-09: Failing reranker falls back honestly to `hybrid_only` and isolates subject!
    class FailingReranker:
        model_name = "BAAI/bge-reranker-v2-m3"
        device = "cpu"

        def is_available(self) -> bool:
            return True

        def rerank(self, query, candidates, *, top_k=5):
            raise RuntimeError("simulated reranker crash")

    res_fail = await run_hybrid_retrieval(
        store=store,
        query=build_retrieval_query(question="Fan-in의 역할을 설명하세요.", concept_title="Fan-in"),
        subject_id="ai-agent",
        embedding_service=embed_svc,
        embedding_model="bge-m3",
        reranker=FailingReranker(),
        use_reranker=True,
    )
    assert res_fail.retrieval_mode == "hybrid_only"
    assert res_fail.reranker_error is not None
    assert all(c.chunk.subject_id == "ai-agent" for c in res_fail.candidates)
    assert res_fail.candidates[0].chunk.chunk_id == "docA-c1"

    # Real working reranker reports `hybrid_reranked`
    class MockNeuralReranker:
        model_name = "BAAI/bge-reranker-v2-m3"
        device = "cpu"

        def is_available(self) -> bool:
            return True

        def rerank(self, query, candidates, *, top_k=5):
            return [
                RerankCandidate(
                    chunk=c.chunk,
                    hybrid_score=c.hybrid_score,
                    keyword_score=c.keyword_score,
                    vector_score=c.vector_score,
                    rerank_score=0.99 if c.chunk.chunk_id == "docA-c2" else 0.2,
                )
                for c in sorted(
                    candidates, key=lambda x: 0 if x.chunk.chunk_id == "docA-c2" else 1
                )[:top_k]
            ]

    res_ok = await run_hybrid_retrieval(
        store=store,
        query="Checkpointer snapshots",
        subject_id="ai-agent",
        embedding_service=embed_svc,
        embedding_model="bge-m3",
        reranker=MockNeuralReranker(),
        use_reranker=True,
    )
    assert res_ok.retrieval_mode == "hybrid_reranked"
    assert res_ok.candidates[0].chunk.chunk_id == "docA-c2"

    # RAG-05: Changing embedding model marks old READY docs STALE and prevents vector mixing!
    stale = store.mark_stale_if_model_changed("qwen3-embedding:0.6b")
    assert set(stale) == {"docA", "docB"}
    assert store.get_active_embeddings(embedding_model="qwen3-embedding:0.6b") == []

    # RAG-06: Deleted document never appears in search
    assert store.delete_document("docA") is True
    assert store.get_active_chunks(subject_id="ai-agent", require_ready=False) == []


def test_rag10_context_builder_flags_missing_required_evidence():
    built = build_bounded_evaluation_context(
        question="긴 질문 " * 20,
        answer="긴 학생 답변 " * 20,
        rubric_items=[
            {"id": "R1", "keyword": "핵심1", "description": "설명", "required": True, "evidenceIds": ["ev-big"]}
        ],
        available_evidence=[
            {"id": "ev-big", "page": "1쪽", "text": "매우 긴 문서 근거 " * 400}
        ],
        num_ctx=1200,
        max_output_tokens=512,
        safety_margin_tokens=200,
        system_prompt_reserve_tokens=200,
    )
    assert built.truncated is True
    assert "R1" in built.missing_required_criterion_ids
    assert len(built.warnings) >= 1


def test_rag12_version_bump_during_indexing_discards_stale_completion():
    store = LocalDocumentStore(":memory:")
    c1 = DocumentChunk(
        chunk_id="d1-v1-c1",
        document_id="d1",
        document_version=1,
        content_hash="h1",
        subject_id="ai-agent",
        page_number=1,
        original_text="v1 content",
        normalized_text="v1 content",
    )
    c2 = DocumentChunk(
        chunk_id="d1-v2-c1",
        document_id="d1",
        document_version=2,
        content_hash="h2",
        subject_id="ai-agent",
        page_number=1,
        original_text="v2 content",
        normalized_text="v2 content",
    )
    store.begin_indexing(
        document_id="d1",
        subject_id="ai-agent",
        title="Doc",
        document_version=1,
        content_hash="h1",
        chunks=[c1],
    )
    # Version 2 starts while v1 is still indexing
    store.begin_indexing(
        document_id="d1",
        subject_id="ai-agent",
        title="Doc",
        document_version=2,
        content_hash="h2",
        chunks=[c2],
    )
    # Late v1 completion MUST be rejected (returns None) without clobbering v2!
    assert (
        store.complete_indexing(
            document_id="d1",
            document_version=1,
            embeddings=[],
            embedding_model=None,
            embedding_model_digest=None,
            embedding_dimension=None,
        )
        is None
    )
    assert store.get_document_status("d1").document_version == 2


def test_rrf_deterministic_tie_breaking():
    kw = [RankedChunkScore("c-b", 5.0), RankedChunkScore("c-a", 4.0)]
    vec = [RankedChunkScore("c-a", 0.9), RankedChunkScore("c-b", 0.8)]
    fused = reciprocal_rank_fusion(kw, vec, k=60, top_k=5)
    # Exact tie -> sorted deterministically by chunk_id ascending
    assert [cid for cid, _ in fused] == ["c-a", "c-b"]
