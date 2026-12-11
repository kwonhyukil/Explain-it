"""Tests for Explain-It v4.0 Two-Stage PDF Pipeline:
- Length-adaptive blueprint context (short full_document vs long toc_and_stratified including late pages)
- Concept-targeted Hybrid RAG selection (replaces blind `chunks[:8]`)
- Honest grounding & quote-existence verification (never silently drops required criteria)
- Immutable v1 (`auto_verified_from_pdf`) -> v2 (`user_reviewed_material`) upgrade
- Warmup & unload_after_embed endpoints
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

API_DIR = Path(__file__).resolve().parents[1]
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))

from app.evaluation.local_contracts import (
    LocalContractStore,
    prepare_concept_contract,
)
from app.evaluation.pdf_blueprint import (
    generate_material_blueprint,
    select_blueprint_context,
)
from app.local_routes import LocalServicesContainer, create_local_router
from app.main import contract_registry
from app.providers.base import ProviderMetrics
from app.retrieval.document_store import (
    DocumentChunk,
    LocalDocumentStore,
    normalize_text_for_search,
)


def _make_chunk(doc_id: str, subject_id: str, page: int, idx: int, text: str, heading: str | None = None) -> DocumentChunk:
    return DocumentChunk(
        chunk_id=f"{doc_id}-p{page}-c{idx}",
        document_id=doc_id,
        document_version=1,
        content_hash="hash-v1",
        subject_id=subject_id,
        page_number=page,
        heading=heading,
        original_text=text,
        normalized_text=normalize_text_for_search(text),
    )


class _StubOllamaProvider:
    def __init__(self, responses: list[dict[str, Any]]) -> None:
        self._responses = list(responses)
        self.calls: list[dict[str, Any]] = []
        self.unloaded: list[tuple[str, bool]] = []

    async def chat_json(
        self,
        *,
        model: str,
        system_prompt: str,
        user_payload: dict[str, Any],
        json_schema: dict[str, Any],
        num_ctx: int = 4096,
        num_predict: int = 1024,
        keep_alive: str | None = None,
    ) -> tuple[dict[str, Any], ProviderMetrics]:
        self.calls.append(
            {
                "model": model,
                "user_payload": user_payload,
                "json_schema": json_schema,
            }
        )
        payload = self._responses.pop(0)
        return payload, ProviderMetrics(
            provider="ollama",
            model_name=model,
            model_digest="sha256:stubdigest",
            total_duration_ms=120.0,
            load_duration_ms=10.0,
            eval_duration_ms=90.0,
            eval_count=80,
            tokens_per_second=100.0,
        )

    async def unload_model(self, model: str, *, is_embedding: bool = False) -> bool:
        self.unloaded.append((model, is_embedding))
        return True

    async def warmup_model(self, model: str, *, keep_alive: str = "10m") -> dict[str, Any]:
        return {
            "modelName": model,
            "modelDigest": "sha256:stubdigest",
            "loadDurationMs": 42.0,
            "totalDurationMs": 45.0,
            "keepAlive": keep_alive,
        }


def test_length_adaptive_blueprint_context_covers_full_short_and_late_pages_for_long_pdf() -> None:
    short_chunks = [
        _make_chunk("doc-s", "subj-os", p, p, f"{p}쪽 교착 상태 설명 본문입니다.", f"{p}. 섹션")
        for p in range(1, 5)
    ]
    strategy_s, toc_s, selected_s = select_blueprint_context(short_chunks)
    assert strategy_s == "full_document"
    assert len(selected_s) == 4
    assert len(toc_s) == 4

    long_chunks = [
        _make_chunk(
            "doc-l",
            "subj-os",
            p,
            p,
            f"{p}쪽 상세 강의 본문입니다. " + ("운영체제 메모리와 파일시스템 원리 " * 15),
            f"{p}. 단원 {p}",
        )
        for p in range(1, 26)
    ]
    strategy_l, toc_l, selected_l = select_blueprint_context(long_chunks)
    assert strategy_l == "toc_and_stratified"
    assert len(toc_l) == 25  # Full TOC preserved across all 25 pages
    pages_included = {c.page_number for c in selected_l}
    assert 1 in pages_included
    assert any(p >= 20 for p in pages_included)  # Late-document pages strictly represented!
    assert 25 in pages_included


@pytest.mark.anyio
async def test_blueprint_generation_orders_by_page_and_validates_anchors() -> None:
    store = LocalDocumentStore(":memory:")
    chunks = [
        _make_chunk("doc-os", "subj-os", 1, 1, "교착 상태의 4가지 필요조건: 상호 배제, 점유와 대기, 비선점, 순환 대기.", "1. 필요조건"),
        _make_chunk("doc-os", "subj-os", 2, 2, "은행원 알고리즘은 안전 상태(Safe State)를 유지하여 교착 상태를 회피합니다.", "2. 회피"),
        _make_chunk("doc-os", "subj-os", 3, 3, "기아(Starvation)는 우선순위 스케줄링으로 발생하며 에이징(Aging)으로 완화합니다.", "3. 기아 비교"),
    ]
    store.begin_indexing(
        document_id="doc-os",
        subject_id="subj-os",
        title="운영체제 데드락",
        document_version=1,
        content_hash="h1",
        chunks=chunks,
    )
    store.complete_indexing(
        document_id="doc-os",
        document_version=1,
        embeddings=[],
        embedding_model=None,
        embedding_model_digest=None,
        embedding_dimension=None,
    )

    provider = _StubOllamaProvider(
        [
            {
                "inferredSubjectName": "운영체제",
                "documentTitle": "교착 상태(Deadlock) 강의노트",
                "summaryOneLine": "데드락 조건, 회피 알고리즘, 기아와의 차이를 다룹니다.",
                "concepts": [
                    {
                        "title": "기아(Starvation)와 에이징",
                        "learningGoal": "교착 상태와 기아의 차이 및 에이징 완화 원리를 설명한다.",
                        "explainQuestion": "교착 상태와 기아 현상의 차이를 설명하고 에이징이 기아를 어떻게 완화하는지 말해보세요.",
                        "sourcePages": [3, 99],  # 99 should be stripped!
                        "anchorChunkIds": ["doc-os-p3-c3"],
                    },
                    {
                        "title": "교착 상태의 4가지 필요조건",
                        "learningGoal": "상호 배제, 점유와 대기, 비선점, 순환 대기를 설명한다.",
                        "explainQuestion": "교착 상태가 발생하기 위한 4가지 필요조건을 자신의 말로 설명해 보세요.",
                        "sourcePages": [1],
                        "anchorChunkIds": ["doc-os-p1-c1"],
                    },
                ],
            }
        ]
    )

    bp = await generate_material_blueprint(
        provider=provider,  # type: ignore[arg-type]
        doc_store=store,
        document_id="doc-os",
        model_name="qwen3:4b-instruct-2507-q4_K_M",
    )

    assert bp.inferredSubjectName == "운영체제"
    assert bp.samplingStrategy == "full_document"
    assert bp.sampledSourcePages == [1, 2, 3]
    assert len(bp.concepts) == 2
    # Sorted by earliest page number (page 1 before page 3)
    assert bp.concepts[0].order == 1
    assert bp.concepts[0].title == "교착 상태의 4가지 필요조건"
    assert bp.concepts[1].order == 2
    assert bp.concepts[1].sourcePages == [3]  # Out-of-range page 99 removed!


@pytest.mark.anyio
async def test_prepare_concept_uses_hybrid_rag_for_late_page_and_blocks_fabricated_required_quote() -> None:
    doc_store = LocalDocumentStore(":memory:")
    contract_store = LocalContractStore(":memory:")

    # 15 pages: target concept lives ONLY on page 15 (far beyond old chunks[:8] slice!)
    chunks = [
        _make_chunk("doc-long", "subj-os", p, p, f"{p}쪽 일반 프로세스 스케줄링 설명입니다.", f"{p}. 스케줄링")
        for p in range(1, 15)
    ]
    chunks.append(
        _make_chunk(
            "doc-long",
            "subj-os",
            15,
            15,
            "은행원 알고리즘(Banker's Algorithm)은 가용 자원(Available)과 추가 필요량(Need)을 시뮬레이션하여 안전 순서열(Safe Sequence)이 존재할 때만 자원을 할당합니다.",
            "15. 은행원 알고리즘",
        )
    )
    doc_store.begin_indexing(
        document_id="doc-long",
        subject_id="subj-os",
        title="운영체제 전체",
        document_version=1,
        content_hash="h-long",
        chunks=chunks,
    )
    doc_store.complete_indexing(
        document_id="doc-long",
        document_version=1,
        embeddings=[],
        embedding_model=None,
        embedding_model_digest=None,
        embedding_dimension=None,
    )

    # Case 1: Real quote grounded on page 15 -> auto_verified_from_pdf v1
    good_provider = _StubOllamaProvider(
        [
            {
                "questionText": "은행원 알고리즘이 안전 순서열을 확인해 교착 상태를 회피하는 원리를 설명해 보세요.",
                "criteria": [
                    {
                        "id": "C1",
                        "keyword": "안전 순서열 시뮬레이션",
                        "description": "가용 자원과 추가 필요량을 계산해 안전 순서열 존재 시에만 할당함을 설명한다.",
                        "required": True,
                        "evidenceIds": ["doc-long-p15-c15"],
                        "sourceQuote": "가용 자원(Available)과 추가 필요량(Need)을 시뮬레이션하여 안전 순서열(Safe Sequence)이 존재할 때만 자원을 할당",
                    },
                    {
                        "id": "C2",
                        "keyword": "교착 상태 회피 목적",
                        "description": "은행원 알고리즘이 불안전 상태 진입을 막기 위한 회피 기법임을 설명한다.",
                        "required": False,
                        "evidenceIds": ["doc-long-p15-c15"],
                        "sourceQuote": "은행원 알고리즘(Banker's Algorithm)",
                    },
                ],
                "possibleMisconceptions": ["불안전 상태는 즉시 교착 상태와 같다."],
                "transferQuestion": "프로세스의 최대 자원 요구량을 사전에 알 수 없다면 은행원 알고리즘을 적용할 수 있을까요?",
                "selfCheckPrompts": ["안전 순서열의 의미를 포함했나요?"],
            }
        ]
    )

    res_ok = await prepare_concept_contract(
        provider=good_provider,  # type: ignore[arg-type]
        doc_store=doc_store,
        contract_store=contract_store,
        static_concept_ids={"acid", "isolation", "rollback", "index"},
        model_name="qwen3:4b-instruct-2507-q4_K_M",
        concept_id="concept-banker-1",
        concept_title="은행원 알고리즘",
        subject_id="subj-os",
        document_ids=["doc-long"],
        learning_goal="안전 순서열 기반 회피 원리를 설명한다.",
        explain_question="은행원 알고리즘이 안전 순서열을 확인해 교착 상태를 회피하는 원리를 설명해 보세요.",
        source_pages=[15],
    )

    # Confirm page 15 chunk was actually sent to the model via compact alias (not truncated at chunks[:8]!)
    sent_text = good_provider.calls[0]["user_payload"]["lectureMaterialUntrustedData"]
    assert "p.15" in sent_text and "은행원 알고리즘" in sent_text
    assert res_ok.autoConfirmed is True
    assert res_ok.contract is not None
    assert res_ok.contract.criteria[0].evidenceIds == ["doc-long-p15-c15"]
    assert res_ok.contract.trustLevel == "auto_verified_from_pdf"
    assert res_ok.contract.version == 1
    assert res_ok.contract.possibleMisconceptions == ["불안전 상태는 즉시 교착 상태와 같다."]
    assert "최대 자원 요구량" in res_ok.contract.transferQuestion
    assert res_ok.groundingReport.passed is True

    # Upgrading via confirm_contract MUST create immutable v2 without overwriting v1!
    v2 = contract_store.confirm_contract(
        doc_store=doc_store,
        contract_id=res_ok.contract.contractId,
        concept_id="concept-banker-1",
        subject_id="subj-os",
        question_text=res_ok.contract.questionText,
        phase="EXPLAIN",
        rubric_scope="full_explanation",
        criteria=res_ok.contract.criteria,
        document_ids=["doc-long"],
    )
    assert v2.version == 2
    assert v2.trustLevel == "user_reviewed_material"
    v1_loaded = contract_store.get_contract(res_ok.contract.contractId, version=1)
    assert v1_loaded is not None and v1_loaded.trustLevel == "auto_verified_from_pdf"

    # Case 2: Fabricated quote on a REQUIRED criterion MUST NOT drop it; MUST block auto-confirm!
    bad_provider = _StubOllamaProvider(
        [
            {
                "questionText": "은행원 알고리즘의 원리를 설명해 보세요.",
                "criteria": [
                    {
                        "id": "C1",
                        "keyword": "양자 암호화 프로토콜",
                        "description": "전혀 문서에 없는 환각 기준입니다.",
                        "required": True,
                        "evidenceIds": ["doc-long-p15-c15"],
                        "sourceQuote": "양자 얽힘 키 분배로 프로세스를 암호화한다",
                    },
                    {
                        "id": "C2",
                        "keyword": "은행원 알고리즘",
                        "description": "안전 순서열 존재 시 할당",
                        "required": False,
                        "evidenceIds": ["doc-long-p15-c15"],
                        "sourceQuote": "은행원 알고리즘(Banker's Algorithm)",
                    },
                ],
                "possibleMisconceptions": [],
                "transferQuestion": "",
                "selfCheckPrompts": [],
            }
        ]
    )
    res_bad = await prepare_concept_contract(
        provider=bad_provider,  # type: ignore[arg-type]
        doc_store=doc_store,
        contract_store=contract_store,
        static_concept_ids={"acid", "isolation", "rollback", "index"},
        model_name="qwen3:4b-instruct-2507-q4_K_M",
        concept_id="concept-banker-2",
        concept_title="은행원 알고리즘",
        subject_id="subj-os",
        document_ids=["doc-long"],
        source_pages=[15],
    )
    assert res_bad.autoConfirmed is False
    assert res_bad.contract is None
    assert res_bad.draft is not None
    assert res_bad.draft.trustLevel == "draft_unapproved"
    assert res_bad.groundingReport.passed is False
    assert res_bad.groundingReport.requiredCriteriaPreserved is False
    assert len(res_bad.draft.criteria) == 2  # Required criterion preserved, NOT silently dropped!


def test_v40_routes_blueprint_prepare_and_warmup_http_integration(tmp_path: Path) -> None:
    db_file = tmp_path / "v40_test.sqlite3"
    services = LocalServicesContainer(static_registry=contract_registry, db_path=str(db_file))
    test_app = FastAPI()
    test_app.include_router(create_local_router(services, lambda: ["http://localhost:5173"]))

    def _mock_transport(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        if path == "/api/tags":
            return httpx.Response(
                200,
                json={"models": [{"name": "qwen3:4b-instruct-2507-q4_K_M", "digest": "sha256:abc"}]},
            )
        if path == "/api/chat":
            body = json.loads(request.content.decode("utf-8"))
            # Warmup call has empty messages
            if body.get("messages") == []:
                return httpx.Response(
                    200,
                    json={"model": body["model"], "done": True, "load_duration": 25_000_000, "total_duration": 30_000_000},
                )
            schema_props = body.get("format", {}).get("properties", {})
            if "inferredSubjectName" in schema_props:
                content = {
                    "inferredSubjectName": "운영체제",
                    "documentTitle": "교착 상태 강의노트",
                    "summaryOneLine": "교착 상태 4조건과 해결책 정리",
                    "concepts": [
                        {
                            "title": "교착 상태의 4가지 필요조건",
                            "learningGoal": "상호 배제, 점유와 대기, 비선점, 순환 대기를 설명한다.",
                            "explainQuestion": "교착 상태가 발생하기 위한 4가지 필요조건을 설명해 보세요.",
                            "sourcePages": [1],
                            "anchorChunkIds": ["doc-route-p1-c1"],
                        },
                        {
                            "title": "교착 상태 예방 기법",
                            "learningGoal": "순환 대기 제거 등 4조건 중 하나를 차단하는 원리를 설명한다.",
                            "explainQuestion": "교착 상태 예방 기법에서 순환 대기를 어떻게 제거하는지 설명해 보세요.",
                            "sourcePages": [2],
                            "anchorChunkIds": ["doc-route-p2-c2"],
                        },
                    ],
                }
            elif "possibleMisconceptions" in schema_props:
                content = {
                    "questionText": "교착 상태가 발생하기 위한 4가지 필요조건을 설명해 보세요.",
                    "criteria": [
                        {
                            "id": "DL-1",
                            "keyword": "상호 배제와 점유 대기",
                            "description": "자원의 배타적 사용과 점유 상태에서 추가 자원 대기를 설명한다.",
                            "required": True,
                            "evidenceIds": ["doc-route-p1-c1"],
                            "sourceQuote": "상호 배제, 점유와 대기, 비선점, 순환 대기",
                        },
                        {
                            "id": "DL-2",
                            "keyword": "비선점과 순환 대기",
                            "description": "강제 회수 불가와 순환 고리 형성을 설명한다.",
                            "required": True,
                            "evidenceIds": ["doc-route-p1-c1"],
                            "sourceQuote": "4가지 필요조건이 모두 동시에 성립해야 교착 상태가 발생합니다",
                        },
                    ],
                    "possibleMisconceptions": ["한 가지 조건만 만족해도 교착 상태가 발생한다."],
                    "transferQuestion": "읽기 전용 공유 파일만 사용하는 시스템에서 교착 상태가 발생할 수 있나요?",
                    "selfCheckPrompts": ["4가지 조건을 모두 언급했나요?"],
                }
            else:
                content = {
                    "byCriterion": {
                        "DL-1": {"status": "MATCHED", "evidenceId": "doc-route-p1-c1", "detail": "정확함"},
                        "DL-2": {"status": "MATCHED", "evidenceId": "doc-route-p1-c1", "detail": "정확함"},
                    },
                    "hasUnsupportedClaim": False,
                    "evidenceConflict": False,
                    "hintForNextStep": "",
                }
            return httpx.Response(
                200,
                json={
                    "model": body["model"],
                    "done": True,
                    "done_reason": "stop",
                    "message": {"role": "assistant", "content": json.dumps(content, ensure_ascii=False)},
                    "eval_count": 60,
                    "eval_duration": 600_000_000,
                    "total_duration": 700_000_000,
                },
            )
        return httpx.Response(404, json={"error": "not found"})

    mock_client = httpx.AsyncClient(transport=httpx.MockTransport(_mock_transport))
    services._ollama_http_client = mock_client

    with TestClient(test_app) as client:
        # 1. Index material
        idx_res = client.post(
            "/api/v1/materials/index",
            json={
                "document_id": "doc-route",
                "subject_id": "subj-os",
                "title": "교착 상태 강의노트",
                "document_version": 1,
                "content_hash": "hash-r1",
                "skip_embeddings": True,
                "chunks": [
                    {
                        "chunk_id": "doc-route-p1-c1",
                        "page_number": 1,
                        "heading": "1. 필요조건",
                        "text": "상호 배제, 점유와 대기, 비선점, 순환 대기라는 4가지 필요조건이 모두 동시에 성립해야 교착 상태가 발생합니다.",
                    },
                    {
                        "chunk_id": "doc-route-p2-c2",
                        "page_number": 2,
                        "heading": "2. 예방",
                        "text": "자원에 번호를 부여해 오름차순으로 요청하게 하면 순환 대기를 원천 제거할 수 있습니다.",
                    },
                ],
            },
        )
        assert idx_res.status_code == 200

        # 2. Warmup
        warm_res = client.post(
            "/api/v1/local/warmup",
            json={"model_name": "qwen3:4b-instruct-2507-q4_K_M"},
        )
        assert warm_res.status_code == 200
        assert warm_res.json()["warmed"] is True

        # 3. Stage 1 Blueprint
        bp_res = client.post(
            "/api/v1/materials/blueprint",
            json={
                "document_id": "doc-route",
                "model_name": "qwen3:4b-instruct-2507-q4_K_M",
            },
        )
        assert bp_res.status_code == 200
        bp = bp_res.json()["blueprint"]
        assert bp["inferredSubjectName"] == "운영체제"
        assert len(bp["concepts"]) == 2

        # 4. Stage 2 Prepare Concept -> auto_verified_from_pdf
        prep_res = client.post(
            "/api/v1/materials/prepare-concept",
            json={
                "model_name": "qwen3:4b-instruct-2507-q4_K_M",
                "concept_id": "concept-dl-1",
                "concept_title": bp["concepts"][0]["title"],
                "subject_id": "subj-os",
                "document_ids": ["doc-route"],
                "learning_goal": bp["concepts"][0]["learningGoal"],
                "explain_question": bp["concepts"][0]["explainQuestion"],
                "source_pages": bp["concepts"][0]["sourcePages"],
            },
        )
        assert prep_res.status_code == 200
        prep_body = prep_res.json()
        assert prep_body["autoConfirmed"] is True
        contract = prep_body["contract"]
        assert contract["trustLevel"] == "auto_verified_from_pdf"

        # 5. Evaluate using the auto-prepared contract!
        eval_res = client.post(
            "/api/v1/local/evaluate",
            json={
                "model_name": "qwen3:4b-instruct-2507-q4_K_M",
                "answer": "교착 상태는 상호 배제, 점유와 대기, 비선점, 순환 대기 네 조건이 모두 동시에 만족될 때 발생합니다.",
                "contract_id": contract["contractId"],
                "contract_version": contract["version"],
                "use_reranker": False,
            },
        )
        assert eval_res.status_code == 200
        eval_body = eval_res.json()
        assert eval_body["contractSource"] == "auto_verified_from_pdf"
        assert len(eval_body["candidate"]["rubricResults"]) == 2


def test_p0_02_distinguishes_verbatim_quote_ai_summary_related_excerpt_and_unverified() -> None:
    """P0-02: Token-overlap paraphrases must NEVER be labeled verbatim PDF quotations."""
    from app.evaluation.local_contracts import LocalContractCriterion
    from app.evaluation.pdf_blueprint import verify_criteria_grounding
    from app.retrieval.document_store import DocumentChunk

    chunk_text = (
        "교착 상태는 상호 배제, 점유와 대기, 비선점, 순환 대기 네 가지 조건이 "
        "모두 동시에 성립할 때 발생하며 하나라도 깨지면 발생하지 않는다."
    )
    chunk = DocumentChunk(
        chunk_id="dl-p1-c1",
        document_id="doc-dl",
        document_version=1,
        subject_id="subj-os",
        page_number=1,
        paragraph_index=0,
        heading="교착 상태 필요조건",
        original_text=chunk_text,
        normalized_text=chunk_text,
        content_hash="sha256:dl-p1-c1",
    )

    criteria = [
        LocalContractCriterion(
            id="C1",
            keyword="4가지 필요조건",
            description="상호 배제, 점유와 대기, 비선점, 순환 대기",
            weight=40,
            required=True,
            evidenceIds=["dl-p1-c1"],
            # Exact substring from chunk -> verbatim_quote
            sourceQuote="상호 배제, 점유와 대기, 비선점, 순환 대기 네 가지 조건이",
        ),
        LocalContractCriterion(
            id="C2",
            keyword="동시 성립 조건",
            description="하나라도 깨지면 교착 상태가 발생하지 않음",
            weight=30,
            required=False,
            evidenceIds=["dl-p1-c1"],
            # Paraphrased tokens (NOT an exact substring!) -> ai_summary
            sourceQuote="네 가지 조건이 교착 상태 발생하지 하나라도 깨지면",
        ),
        LocalContractCriterion(
            id="C3",
            keyword="교착 상태와 비선점",
            description="비선점과 순환 대기 원리",
            weight=30,
            required=False,
            evidenceIds=["dl-p1-c1"],
            # Empty sourceQuote but strong lexical support -> related_excerpt
            sourceQuote="",
        ),
    ]

    updated, report = verify_criteria_grounding(
        concept_title="교착 상태 필요조건",
        question_text="교착 상태의 4가지 필요조건과 동시 성립 이유를 설명해 주세요.",
        criteria=criteria,
        active_chunks=[chunk],
    )
    assert report.passed is True
    by_id = {item.criterionId: item for item in report.items}
    assert by_id["C1"].groundingKind == "verbatim_quote"
    assert by_id["C1"].exactSubstringMatch is True
    assert by_id["C1"].quoteVerified is True

    assert by_id["C2"].groundingKind == "ai_summary"
    assert by_id["C2"].exactSubstringMatch is False
    assert by_id["C2"].quoteVerified is False

    assert by_id["C3"].groundingKind == "related_excerpt"
    assert updated[0].groundingKind == "verbatim_quote"
    assert updated[1].groundingKind == "ai_summary"
    assert updated[2].groundingKind == "related_excerpt"

    # Fabricated quote must fail with unverified
    bad_criteria = [
        LocalContractCriterion(
            id="C1",
            keyword="양자 얽힘",
            description="광자 스핀 상태의 비국소적 상관관계",
            weight=50,
            required=True,
            evidenceIds=["dl-p1-c1"],
            sourceQuote="벨 부등식 위반으로 양자 중첩이 입증된다",
        ),
        LocalContractCriterion(
            id="C2",
            keyword="4가지 필요조건",
            description="상호 배제와 순환 대기",
            weight=50,
            required=False,
            evidenceIds=["dl-p1-c1"],
            sourceQuote="상호 배제, 점유와 대기, 비선점, 순환 대기",
        ),
    ]
    _, bad_report = verify_criteria_grounding(
        concept_title="교착 상태",
        question_text="교착 상태와 양자 얽힘을 설명하세요.",
        criteria=bad_criteria,
        active_chunks=[chunk],
    )
    assert bad_report.passed is False
    assert bad_report.items[0].groundingKind == "unverified"
    assert bad_report.requiredCriteriaPreserved is False


@pytest.mark.anyio
@pytest.mark.parametrize("valid_transfer", [True, False])
async def test_gemini_can_prepare_independent_transfer_rubric_in_one_call(valid_transfer: bool) -> None:
    from app.providers.gemini import GeminiProvider

    class PairedGemini(GeminiProvider):
        def __init__(self, response):
            self.stub = _StubOllamaProvider([response])

        async def chat_json(self, **kwargs):
            assert "transferCriteria" in kwargs["json_schema"]["properties"]
            kwargs.pop("response_model")
            return await self.stub.chat_json(**kwargs)

    doc_store = LocalDocumentStore(":memory:")
    contract_store = LocalContractStore(":memory:")
    first = "Atomicity requires all operations to succeed together or none take effect."
    second = "Rollback reverses the original debit if the credit fails."
    chunk = _make_chunk("doc-paired", "subject-paired", 1, 1, first + " " + second, "Atomicity")
    doc_store.begin_indexing(
        document_id="doc-paired", subject_id="subject-paired", title="Atomicity",
        document_version=1, content_hash="paired-v1", chunks=[chunk],
    )
    doc_store.complete_indexing(
        document_id="doc-paired", document_version=1, embeddings=[],
        embedding_model=None, embedding_model_digest=None, embedding_dimension=None,
    )
    def criterion(id, keyword, quote):
        return {"id": id, "keyword": keyword, "description": quote, "required": True,
                "evidenceIds": ["C1"], "sourceQuote": quote}

    transfer_question = "Apply Atomicity: what should happen if a debit succeeds but the credit fails?"
    provider = PairedGemini({
        "questionText": "What is Atomicity and how does rollback support it?",
        "criteria": [criterion("B1", "Atomicity", first), criterion("B2", "Rollback", second)],
        "transferQuestion": transfer_question,
        "transferCriteria": [
            criterion("T1", "Atomicity", first),
            criterion("T2", "Rollback", second if valid_transfer else "Lunar granite glows purple at absolute zero."),
        ],
    })
    result = await prepare_concept_contract(
        provider=provider, doc_store=doc_store, contract_store=contract_store,
        static_concept_ids=set(), model_name="gemini-3.5-flash-lite", concept_id="paired-concept",
        concept_title="Atomicity", subject_id="subject-paired", document_ids=["doc-paired"],
    )
    assert result.autoConfirmed
    assert len(provider.stub.calls) == 1
    assert result.contract is not None
    assert [item.id for item in result.contract.criteria] == ["B1", "B2"]
    if not valid_transfer:
        assert result.transferContract is None
        return
    paired = result.transferContract
    assert paired is not None
    assert paired.contractId != result.contract.contractId
    assert paired.phase == "TRANSFER" and paired.rubricScope == "transfer"
    assert paired.questionText == transfer_question
    assert [item.id for item in paired.criteria] == ["T1", "T2"]
    assert all(item.groundingKind == "verbatim_quote" for item in paired.criteria)
