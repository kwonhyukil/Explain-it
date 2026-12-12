"""Local AI, RAG indexing/search, user-material evaluation contracts, workflow events, and GPU telemetry routes (Spec 19)."""

from __future__ import annotations

import asyncio
import hashlib
import json
import os
from typing import Any, Literal

from fastapi import APIRouter, HTTPException, Query, Request, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field, StrictBool

from app.contracts import EvaluationContractRegistry, Phase, RubricScope
from app.evaluation.local_contracts import (
    LocalContractCriterion,
    LocalContractError,
    LocalContractStore,
    PrepareConceptResult,
    generate_local_contract_draft,
    prepare_concept_contract,
)
from app.evaluation.pdf_blueprint import (
    BlueprintGenerationError,
    generate_material_blueprint,
    MaterialBlueprintResponse,
)
from app.monitoring.gpu import build_system_telemetry_payload, query_nvidia_gpu
from app.monitoring.metrics import SystemMetricsTracker
from app.providers.base import ProviderError
from app.providers.gemini import (
    DEFAULT_GEMINI_MODEL,
    GeminiProvider,
    require_gemini_project_confirmation,
)
from app.providers.ollama import OllamaProvider, default_ollama_base_url
from app.retrieval.document_store import (
    DocumentChunk,
    LocalDocumentStore,
    normalize_text_for_search,
    split_long_chunk_text,
)
from app.retrieval.embedding import EmbeddingValidationError, LocalEmbeddingService
from app.retrieval.hybrid_search import run_hybrid_retrieval
from app.retrieval.reranker import SentenceTransformerCrossEncoderReranker
from app.security import ConcurrencyGuard, verify_local_only_request
from app.workflow.events import RunEventStore
from app.workflow.orchestrator import LocalEvaluateInput, run_local_evaluation_workflow

MAX_CHUNKS_PER_MATERIAL = 500


class IndexChunkInput(BaseModel):
    chunk_id: str = Field(min_length=1, max_length=140)
    page_number: int | None = Field(default=None, ge=1)
    heading: str | None = Field(default=None, max_length=300)
    text: str = Field(min_length=1, max_length=12_000)


class IndexMaterialRequest(BaseModel):
    document_id: str = Field(min_length=1, max_length=120)
    subject_id: str = Field(min_length=1, max_length=120)
    title: str = Field(min_length=1, max_length=300)
    document_version: int = Field(ge=1)
    content_hash: str = Field(min_length=1, max_length=128)
    chunks: list[IndexChunkInput] = Field(min_length=1, max_length=MAX_CHUNKS_PER_MATERIAL)
    embedding_model: str | None = Field(default=None, max_length=120)
    skip_embeddings: bool = False
    unload_after_embed: bool = False


class MaterialAIRequest(BaseModel):
    ai_engine: Literal["legacy_local", "gemini"] = "legacy_local"
    external_processing_confirmed: StrictBool = False


class MaterialBlueprintRequest(MaterialAIRequest):
    document_id: str = Field(min_length=1, max_length=120)
    model_name: str = Field(min_length=1, max_length=120)
    title_hint: str | None = Field(default=None, max_length=300)
    max_concepts: int = Field(default=5, ge=2, le=6)
    num_ctx: int = Field(default=4096, ge=1024, le=16384)
    max_output_tokens: int = Field(default=1024, ge=256, le=2048)


class PrepareConceptRequest(MaterialAIRequest):
    model_name: str = Field(min_length=1, max_length=120)
    embedding_model: str | None = Field(default=None, max_length=120)
    concept_id: str = Field(min_length=1, max_length=120)
    concept_title: str = Field(min_length=1, max_length=200)
    subject_id: str = Field(min_length=1, max_length=120)
    document_ids: list[str] = Field(min_length=1, max_length=20)
    learning_goal: str = Field(default="", max_length=500)
    explain_question: str = Field(default="", max_length=1200)
    source_pages: list[int] | None = Field(default=None, max_length=50)
    phase: Phase = "EXPLAIN"
    rubric_scope: RubricScope = "full_explanation"
    auto_confirm: bool = True
    num_ctx: int = Field(default=4096, ge=1024, le=16384)
    max_output_tokens: int = Field(default=1024, ge=256, le=2048)


class WarmupModelRequest(BaseModel):
    model_name: str = Field(min_length=1, max_length=120)
    keep_alive: str = Field(default="10m", max_length=32)


class RetrievalSearchRequest(BaseModel):
    query: str = Field(min_length=1, max_length=1000)
    subject_id: str | None = Field(default=None, max_length=120)
    document_ids: list[str] | None = Field(default=None, max_length=50)
    embedding_model: str | None = Field(default=None, max_length=120)
    use_reranker: bool = True
    top_k: int = Field(default=5, ge=1, le=20)


class DraftContractRequest(BaseModel):
    model_name: str = Field(min_length=1, max_length=120)
    concept_id: str = Field(min_length=1, max_length=120)
    concept_title: str = Field(min_length=1, max_length=200)
    subject_id: str = Field(min_length=1, max_length=120)
    document_ids: list[str] = Field(min_length=1, max_length=20)
    phase: Phase = "EXPLAIN"
    rubric_scope: RubricScope = "full_explanation"
    num_ctx: int = Field(default=4096, ge=1024, le=16384)
    max_output_tokens: int = Field(default=1024, ge=256, le=2048)


class ConfirmContractRequest(BaseModel):
    contract_id: str | None = Field(default=None, max_length=120)
    concept_id: str = Field(min_length=1, max_length=120)
    subject_id: str = Field(min_length=1, max_length=120)
    question_text: str = Field(min_length=5, max_length=1200)
    phase: Phase = "EXPLAIN"
    rubric_scope: RubricScope = "full_explanation"
    criteria: list[LocalContractCriterion] = Field(min_length=2, max_length=8)
    document_ids: list[str] = Field(min_length=1, max_length=20)
    learning_goal: str = Field(default="", max_length=500)
    possible_misconceptions: list[str] = Field(default_factory=list, max_length=8)
    transfer_question: str = Field(default="", max_length=1200)


class LocalEvaluateRequest(MaterialAIRequest):
    run_id: str | None = Field(default=None, max_length=100)
    model_name: str = Field(min_length=1, max_length=120)
    embedding_model: str | None = Field(default=None, max_length=120)
    answer: str = Field(min_length=1, max_length=4000)
    contract_id: str | None = Field(default=None, max_length=120)
    contract_version: int | None = Field(default=None, ge=1)
    concept_id: str | None = Field(default=None, max_length=120)
    question_id: str | None = Field(default=None, max_length=120)
    rubric_id: str | None = Field(default=None, max_length=120)
    rubric_version: str | None = Field(default=None, max_length=120)
    rubric_scope: RubricScope | None = None
    phase: Phase | None = None
    revision_focus_criterion_ids: list[str] | None = Field(default=None, max_length=10)
    use_reranker: bool = True
    num_ctx: int = Field(default=4096, ge=1024, le=16384)
    max_output_tokens: int = Field(default=1024, ge=256, le=2048)


class LocalServicesContainer:
    """Holds stateful local RAG, contract, workflow, concurrency, and monitoring components."""

    def __init__(
        self,
        *,
        static_registry: EvaluationContractRegistry,
        db_path: str | None = None,
    ) -> None:
        self.static_registry = static_registry
        self.doc_store = LocalDocumentStore(db_path=db_path)
        self.contract_store = LocalContractStore(
            db_path=db_path,
            static_concept_ids=set(static_registry.supported_concept_ids),
        )
        self.run_store = RunEventStore()
        self.metrics_tracker = SystemMetricsTracker()
        self.reranker = SentenceTransformerCrossEncoderReranker()
        # Spec 16.6: Default local AI concurrency = 1 to protect RTX 5060 8GB VRAM from OOM!
        self.local_concurrency = ConcurrencyGuard(
            max_concurrent=int(os.environ.get("LOCAL_AI_MAX_CONCURRENT", "1"))
        )
        self._ollama_http_client: Any = None
        self._inflight_prep: dict[tuple[Any, ...], asyncio.Task[PrepareConceptResult]] = {}
        self._prepared_cache: dict[tuple[Any, ...], PrepareConceptResult] = {}
        self._inflight_blueprint: dict[tuple[Any, ...], asyncio.Task[MaterialBlueprintResponse]] = {}
        self._blueprint_cache: dict[tuple[Any, ...], MaterialBlueprintResponse] = {}

    def get_ollama_provider(self) -> OllamaProvider:
        timeout = float(os.environ.get("LOCAL_AI_TIMEOUT_SECONDS", "90"))
        return OllamaProvider(
            base_url=default_ollama_base_url(),
            http_client=self._ollama_http_client,
            timeout_seconds=timeout,
        )

    def get_embedding_service(self) -> LocalEmbeddingService:
        batch_size = int(os.environ.get("LOCAL_EMBED_BATCH_SIZE", "8"))
        return LocalEmbeddingService(
            self.get_ollama_provider(),
            batch_size=max(1, min(batch_size, 32)),
        )


def create_local_router(
    services: LocalServicesContainer,
    allowed_origins_fn,
) -> APIRouter:
    router = APIRouter(prefix="/api/v1", tags=["local-ai-rag"])

    def _guard_local(request: Request) -> None:
        local_token = os.environ.get("LOCAL_API_TOKEN", "").strip()
        ok, reason = verify_local_only_request(
            request,
            allowed_origins_fn(),
            local_token=local_token,
        )
        if not ok:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=reason or "Local AI endpoint access denied.",
            )

    @router.get("/local/status")
    async def local_status(request: Request) -> dict[str, Any]:
        _guard_local(request)
        provider = services.get_ollama_provider()
        ollama = await provider.get_status()
        reranker_status = services.reranker.status_info()
        docs = services.doc_store.list_documents()
        return {
            "ollama": ollama,
            "reranker": reranker_status,
            "indexed_documents": len([d for d in docs if d.index_status == "READY"]),
            "total_documents": len(docs),
            "default_chat_model": os.environ.get("LOCAL_AI_DEFAULT_MODEL", "").strip() or None,
            "default_embed_model": os.environ.get("LOCAL_EMBED_DEFAULT_MODEL", "").strip() or None,
            "concurrency_limit": services.local_concurrency.max_concurrent,
        }

    @router.get("/local/models")
    async def local_models(request: Request) -> dict[str, Any]:
        _guard_local(request)
        provider = services.get_ollama_provider()
        try:
            installed = await provider.list_installed_models()
            running = await provider.list_running_models()
            return {"available": True, "installed": installed, "running": running}
        except ProviderError as exc:
            return {
                "available": False,
                "installed": [],
                "running": [],
                "error_code": exc.code,
                "error_message": exc.message,
            }

    @router.post("/materials/index")
    async def index_material(
        request: Request,
        payload: IndexMaterialRequest,
    ) -> dict[str, Any]:
        _guard_local(request)
        # Normalize and safely split overly long chunks (never silently truncate!)
        doc_chunks: list[DocumentChunk] = []
        for ch in payload.chunks:
            parts = split_long_chunk_text(ch.text, max_chars=1800, overlap_chars=200)
            for part_idx, part_text in enumerate(parts):
                cid = (
                    ch.chunk_id
                    if len(parts) == 1
                    else f"{ch.chunk_id}-s{part_idx + 1}"
                )
                doc_chunks.append(
                    DocumentChunk(
                        chunk_id=cid,
                        document_id=payload.document_id,
                        document_version=payload.document_version,
                        content_hash=payload.content_hash,
                        subject_id=payload.subject_id,
                        page_number=ch.page_number,
                        heading=ch.heading,
                        original_text=part_text,
                        normalized_text=normalize_text_for_search(part_text),
                    )
                )

        if not doc_chunks:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="No non-empty text chunks to index.",
            )

        embed_model = (
            payload.embedding_model
            or os.environ.get("LOCAL_EMBED_DEFAULT_MODEL", "").strip()
            or None
        )
        try:
            services.doc_store.begin_indexing(
                document_id=payload.document_id,
                subject_id=payload.subject_id,
                title=payload.title,
                document_version=payload.document_version,
                content_hash=payload.content_hash,
                chunks=doc_chunks,
                embedding_model=None if payload.skip_embeddings else embed_model,
            )
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=str(exc),
            ) from exc

        embeddings = []
        resolved_model = None
        resolved_digest = None
        resolved_dim = None
        embed_duration_ms = None

        if not payload.skip_embeddings and embed_model:
            try:
                embed_svc = services.get_embedding_service()
                embed_digest = await embed_svc.provider.resolve_model_digest(embed_model)
                batch_res = await embed_svc.embed_chunks(
                    doc_chunks,
                    model=embed_model,
                    model_digest=embed_digest,
                    keep_alive=os.environ.get("OLLAMA_KEEP_ALIVE"),
                )
                embeddings = batch_res.records
                resolved_model = batch_res.model_name
                resolved_digest = batch_res.model_digest
                resolved_dim = batch_res.dimension
                embed_duration_ms = batch_res.total_duration_ms
                if payload.unload_after_embed:
                    await embed_svc.provider.unload_model(embed_model, is_embedding=True)
            except (ProviderError, EmbeddingValidationError) as exc:
                err_msg = exc.message if hasattr(exc, "message") else str(exc)
                err_code = getattr(exc, "code", "EMBED_FAILED")
                services.doc_store.mark_indexing_failed(
                    document_id=payload.document_id,
                    document_version=payload.document_version,
                    error_message=err_msg,
                )
                services.metrics_tracker.record_failure("index_material", err_code, err_msg)
                http_code = getattr(exc, "http_status", status.HTTP_502_BAD_GATEWAY)
                raise HTTPException(
                    status_code=http_code,
                    detail={"code": err_code, "message": err_msg},
                ) from exc

        final_status = services.doc_store.complete_indexing(
            document_id=payload.document_id,
            document_version=payload.document_version,
            embeddings=embeddings,
            embedding_model=resolved_model,
            embedding_model_digest=resolved_digest,
            embedding_dimension=resolved_dim,
        )
        if final_status is None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Document was deleted or updated to a newer version while indexing.",
            )

        return {
            "status": final_status.model_dump(),
            "chunk_ids": [c.chunk_id for c in doc_chunks],
            "embed_duration_ms": embed_duration_ms,
        }

    @router.get("/materials/index-list")
    async def list_indexed_materials(
        request: Request,
        subject_id: str | None = None,
        active_embedding_model: str | None = None,
    ) -> dict[str, Any]:
        _guard_local(request)
        if active_embedding_model and active_embedding_model.strip():
            model_key = active_embedding_model.strip()
            digest = await services.get_ollama_provider().resolve_model_digest(model_key)
            services.doc_store.mark_stale_if_model_changed(
                model_key,
                active_embedding_digest=digest,
            )
        docs = services.doc_store.list_documents(subject_id=subject_id)
        return {"documents": [d.model_dump() for d in docs]}

    @router.get("/materials/{document_id}/index-status")
    async def get_material_index_status(
        request: Request,
        document_id: str,
    ) -> dict[str, Any]:
        _guard_local(request)
        st = services.doc_store.get_document_status(document_id)
        if st is None:
            return {
                "document_id": document_id,
                "index_status": "NOT_INDEXED",
                "total_chunks": 0,
                "indexed_chunks": 0,
            }
        return st.model_dump()

    @router.delete("/materials/{document_id}/index")
    async def delete_material_index(
        request: Request,
        document_id: str,
    ) -> dict[str, Any]:
        _guard_local(request)
        deleted = services.doc_store.delete_document(document_id)
        for key in tuple(services._blueprint_cache):
            if key[0] == document_id:
                services._blueprint_cache.pop(key, None)
        for key in tuple(services._prepared_cache):
            if any(ref[0] == document_id for ref in key[0]):
                services._prepared_cache.pop(key, None)
        return {"document_id": document_id, "deleted": deleted}

    @router.post("/retrieval/search")
    async def search_materials(
        request: Request,
        payload: RetrievalSearchRequest,
    ) -> dict[str, Any]:
        _guard_local(request)
        embed_model = payload.embedding_model or os.environ.get("LOCAL_EMBED_DEFAULT_MODEL", "").strip() or None
        res = await run_hybrid_retrieval(
            store=services.doc_store,
            query=payload.query,
            subject_id=payload.subject_id,
            document_ids=payload.document_ids,
            embedding_service=services.get_embedding_service() if embed_model else None,
            embedding_model=embed_model,
            reranker=services.reranker if payload.use_reranker else None,
            use_reranker=payload.use_reranker,
            final_top_k=payload.top_k,
            require_ready=True,
        )
        return {
            "query": res.query,
            "retrieval_mode": res.retrieval_mode,
            "keyword_count": res.keyword_count,
            "vector_count": res.vector_count,
            "hybrid_count": res.hybrid_count,
            "reranker_model": res.reranker_model,
            "reranker_error": res.reranker_error,
            "vector_error": res.vector_error,
            "timings_ms": res.timings_ms,
            "items": [
                {
                    "chunk_id": c.chunk.chunk_id,
                    "document_id": c.chunk.document_id,
                    "document_version": c.chunk.document_version,
                    "subject_id": c.chunk.subject_id,
                    "page_number": c.chunk.page_number,
                    "heading": c.chunk.heading,
                    "text": c.chunk.original_text,
                    "hybrid_score": c.hybrid_score,
                    "keyword_score": c.keyword_score,
                    "vector_score": c.vector_score,
                    "rerank_score": c.rerank_score,
                    "matched_terms": list(c.matched_terms),
                }
                for c in res.candidates
            ],
        }

    def _material_generation_provider(
        request: Request, payload: MaterialAIRequest, local_model: str, stage: str,
    ) -> tuple[GeminiProvider | OllamaProvider, str]:
        if payload.ai_engine != "gemini":
            return services.get_ollama_provider(), local_model
        if not payload.external_processing_confirmed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "GEMINI_CONSENT_REQUIRED",
                        "message": "자료와 답변을 Gemini에 보내기 전에 외부 처리에 동의해 주세요."},
            )
        require_gemini_project_confirmation(structured=True)
        api_key = os.environ.get("GEMINI_API_KEY", "").strip()
        if not api_key:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail={"code": "GEMINI_KEY_MISSING", "message": "운영자에게 Gemini 서버 연결 설정을 확인해 달라고 요청해 주세요."},
            )
        configured_model = os.environ.get("GEMINI_MODEL", "").strip() or DEFAULT_GEMINI_MODEL
        provider = GeminiProvider(
            api_key, getattr(request.app.state, "http_client", None),
            budget=getattr(request.app.state, "gemini_budget", None), stage=stage,
        )
        return provider, configured_model

    @router.post("/materials/blueprint")
    async def material_blueprint(
        request: Request,
        payload: MaterialBlueprintRequest,
    ) -> dict[str, Any]:
        _guard_local(request)
        provider, model = _material_generation_provider(request, payload, payload.model_name, "roadmap")
        document = services.doc_store.get_document_status(payload.document_id)
        key = (
            payload.document_id, document.content_hash, document.document_version,
            document.preprocessing_version, model, "blueprint-prompt-v2", "blueprint-schema-v2",
            payload.title_hint, payload.max_concepts, payload.num_ctx, payload.max_output_tokens,
        ) if payload.ai_engine == "gemini" and document is not None else None
        if key is not None and key in services._blueprint_cache:
            return {"blueprint": services._blueprint_cache[key].model_dump()}

        async def run() -> MaterialBlueprintResponse:
            if not await services.local_concurrency.try_acquire():
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail={
                        "code": "LOCAL_AI_BUSY",
                        "message": "로컬 AI가 다른 분석 요청을 처리 중입니다. 잠시 후 다시 시도해 주세요.",
                    },
                )
            services.metrics_tracker.on_request_started()
            try:
                return await generate_material_blueprint(
                    provider=provider,
                    doc_store=services.doc_store,
                    document_id=payload.document_id,
                    model_name=model,
                    title_hint=payload.title_hint,
                    max_concepts=payload.max_concepts,
                    num_ctx=payload.num_ctx,
                    max_output_tokens=payload.max_output_tokens,
                    keep_alive=os.environ.get("OLLAMA_KEEP_ALIVE"),
                )
            finally:
                services.metrics_tracker.on_request_finished()
                await services.local_concurrency.release()

        try:
            if key is None:
                blueprint = await run()
            else:
                existing = services._inflight_blueprint.get(key)
                if existing is None:
                    existing = asyncio.create_task(run())
                    services._inflight_blueprint[key] = existing
                    def clear(completed: asyncio.Task[MaterialBlueprintResponse]) -> None:
                        services._inflight_blueprint.pop(key, None)
                        if not completed.cancelled():
                            completed.exception()  # Retrieve failures even when all callers disconnect.
                    existing.add_done_callback(clear)
                blueprint = await asyncio.shield(existing)
                current = services.doc_store.get_document_status(payload.document_id)
                if current is not None and (current.content_hash, current.document_version) == (key[1], key[2]):
                    if len(services._blueprint_cache) >= 24:
                        services._blueprint_cache.pop(next(iter(services._blueprint_cache)))
                    services._blueprint_cache[key] = blueprint
            return {"blueprint": blueprint.model_dump()}
        except BlueprintGenerationError as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"code": exc.code, "message": exc.message},
            ) from exc
        except ProviderError as exc:
            services.metrics_tracker.record_failure("material_blueprint", exc.code, exc.message)
            raise HTTPException(
                status_code=exc.http_status,
                detail={"code": exc.code, "message": exc.message},
            ) from exc

    @router.post("/materials/prepare-concept")
    async def prepare_concept(
        request: Request,
        payload: PrepareConceptRequest,
    ) -> dict[str, Any]:
        _guard_local(request)
        provider, model = _material_generation_provider(request, payload, payload.model_name, "prepare_concept")
        def document_versions() -> tuple[tuple[str, str | None, int | None], ...]:
            return tuple(
                (doc_id, entry.content_hash if entry else None, entry.document_version if entry else None)
                for doc_id in payload.document_ids
                for entry in [services.doc_store.get_document_status(doc_id)]
            )

        versions = document_versions() if payload.ai_engine == "gemini" else ()
        inputs = payload.model_dump_json(exclude={"external_processing_confirmed", "model_name"})
        digest = hashlib.sha256(inputs.encode("utf-8")).hexdigest()
        dedup_key = (versions, model, "concept-prompt-v2", "contract-schema-v1", digest)
        cached = services._prepared_cache.get(dedup_key)
        if cached is not None:
            return cached.model_dump()
        existing_task = services._inflight_prep.get(dedup_key)
        if existing_task is not None:
            return (await asyncio.shield(existing_task)).model_dump()

        if not await services.local_concurrency.try_acquire():
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail={
                    "code": "LOCAL_AI_BUSY",
                    "message": "로컬 AI가 다른 개념 기준을 준비 중입니다. 잠시 후 다시 시도해 주세요.",
                },
            )
        services.metrics_tracker.on_request_started()
        embed_model = (
            payload.embedding_model or os.environ.get("LOCAL_EMBED_DEFAULT_MODEL", "").strip() or None
        ) if payload.ai_engine == "legacy_local" else None

        async def _run_prepare() -> PrepareConceptResult:
            try:
                result = await prepare_concept_contract(
                    provider=provider,
                    doc_store=services.doc_store,
                    contract_store=services.contract_store,
                    static_concept_ids=set(services.static_registry.supported_concept_ids),
                    model_name=model,
                    concept_id=payload.concept_id,
                    concept_title=payload.concept_title,
                    subject_id=payload.subject_id,
                    document_ids=payload.document_ids,
                    phase=payload.phase,
                    rubric_scope=payload.rubric_scope,
                    learning_goal=payload.learning_goal,
                    explain_question=payload.explain_question,
                    source_pages=payload.source_pages,
                    embedding_service=services.get_embedding_service() if embed_model else None,
                    embedding_model=embed_model,
                    auto_confirm=payload.auto_confirm,
                    num_ctx=payload.num_ctx,
                    max_output_tokens=payload.max_output_tokens,
                    keep_alive=os.environ.get("OLLAMA_KEEP_ALIVE"),
                )
                if versions and result.autoConfirmed and result.contract is not None and versions == document_versions():
                    if len(services._prepared_cache) >= 64:
                        services._prepared_cache.pop(next(iter(services._prepared_cache)))
                    services._prepared_cache[dedup_key] = result
                return result
            except LocalContractError as exc:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail={"code": exc.code, "message": exc.message},
                ) from exc
            except ProviderError as exc:
                services.metrics_tracker.record_failure("prepare_concept", exc.code, exc.message)
                raise HTTPException(
                    status_code=exc.http_status,
                    detail={"code": exc.code, "message": exc.message},
                ) from exc
            finally:
                services._inflight_prep.pop(dedup_key, None)
                services.metrics_tracker.on_request_finished()
                await services.local_concurrency.release()

        task = asyncio.create_task(_run_prepare())
        services._inflight_prep[dedup_key] = task
        return (await asyncio.shield(task)).model_dump()

    @router.post("/local/warmup")
    async def warmup_local_model(
        request: Request,
        payload: WarmupModelRequest,
    ) -> dict[str, Any]:
        _guard_local(request)
        if not await services.local_concurrency.try_acquire():
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail={
                    "code": "LOCAL_AI_BUSY",
                    "message": "로컬 AI가 다른 요청을 처리 중입니다. 잠시 후 다시 시도해 주세요.",
                },
            )
        services.metrics_tracker.on_request_started()
        try:
            info = await services.get_ollama_provider().warmup_model(
                payload.model_name,
                keep_alive=payload.keep_alive,
            )
            return {"warmed": True, **info}
        except ProviderError as exc:
            services.metrics_tracker.record_failure("warmup_model", exc.code, exc.message)
            raise HTTPException(
                status_code=exc.http_status,
                detail={"code": exc.code, "message": exc.message},
            ) from exc
        finally:
            services.metrics_tracker.on_request_finished()
            await services.local_concurrency.release()

    @router.post("/contracts/draft")
    async def draft_contract(
        request: Request,
        payload: DraftContractRequest,
    ) -> dict[str, Any]:
        _guard_local(request)
        if not await services.local_concurrency.try_acquire():
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="로컬 AI가 다른 요청을 처리 중입니다. 잠시 후 다시 시도해 주세요.",
            )
        services.metrics_tracker.on_request_started()
        try:
            draft = await generate_local_contract_draft(
                provider=services.get_ollama_provider(),
                doc_store=services.doc_store,
                static_concept_ids=set(services.static_registry.supported_concept_ids),
                model_name=payload.model_name,
                concept_id=payload.concept_id,
                concept_title=payload.concept_title,
                subject_id=payload.subject_id,
                document_ids=payload.document_ids,
                phase=payload.phase,
                rubric_scope=payload.rubric_scope,
                num_ctx=payload.num_ctx,
                max_output_tokens=payload.max_output_tokens,
            )
            return {"draft": draft.model_dump()}
        except LocalContractError as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"code": exc.code, "message": exc.message},
            ) from exc
        except ProviderError as exc:
            services.metrics_tracker.record_failure("draft_contract", exc.code, exc.message)
            raise HTTPException(
                status_code=exc.http_status,
                detail={"code": exc.code, "message": exc.message},
            ) from exc
        finally:
            services.metrics_tracker.on_request_finished()
            await services.local_concurrency.release()

    @router.post("/contracts/confirm")
    async def confirm_contract(
        request: Request,
        payload: ConfirmContractRequest,
    ) -> dict[str, Any]:
        _guard_local(request)
        try:
            contract = services.contract_store.confirm_contract(
                doc_store=services.doc_store,
                contract_id=payload.contract_id,
                concept_id=payload.concept_id,
                subject_id=payload.subject_id,
                question_text=payload.question_text,
                phase=payload.phase,
                rubric_scope=payload.rubric_scope,
                criteria=payload.criteria,
                document_ids=payload.document_ids,
                learning_goal=payload.learning_goal,
                possible_misconceptions=payload.possible_misconceptions,
                transfer_question=payload.transfer_question,
            )
            return {"contract": contract.model_dump()}
        except LocalContractError as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"code": exc.code, "message": exc.message},
            ) from exc

    @router.get("/contracts")
    async def list_local_contracts(
        request: Request,
        concept_id: str | None = None,
        subject_id: str | None = None,
    ) -> dict[str, Any]:
        _guard_local(request)
        items = services.contract_store.list_contracts(
            concept_id=concept_id,
            subject_id=subject_id,
        )
        return {"contracts": [c.model_dump() for c in items]}

    @router.post("/local/evaluate")
    async def local_evaluate(
        request: Request,
        payload: LocalEvaluateRequest,
    ) -> dict[str, Any]:
        _guard_local(request)
        provider, model = _material_generation_provider(request, payload, payload.model_name, payload.phase or "material_evaluation")
        legacy = payload.ai_engine == "legacy_local"
        if not await services.local_concurrency.try_acquire():
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail={
                    "code": "LOCAL_AI_BUSY",
                    "message": "로컬 AI가 다른 평가를 처리 중입니다(기본 동시 실행 1건). 완료 후 다시 시도해 주세요.",
                },
            )
        services.metrics_tracker.on_request_started()
        try:
            result = await run_local_evaluation_workflow(
                payload=LocalEvaluateInput(
                    run_id=payload.run_id,
                    model_name=model,
                    embedding_model=payload.embedding_model if legacy else None,
                    answer=payload.answer,
                    contract_id=payload.contract_id,
                    contract_version=payload.contract_version,
                    concept_id=payload.concept_id,
                    question_id=payload.question_id,
                    rubric_id=payload.rubric_id,
                    rubric_version=payload.rubric_version,
                    rubric_scope=payload.rubric_scope,
                    phase=payload.phase,
                    revision_focus_criterion_ids=payload.revision_focus_criterion_ids,
                    use_reranker=payload.use_reranker if legacy else False,
                    num_ctx=payload.num_ctx,
                    max_output_tokens=payload.max_output_tokens,
                    keep_alive=os.environ.get("OLLAMA_KEEP_ALIVE"),
                ),
                static_registry=services.static_registry,
                local_contract_store=services.contract_store,
                doc_store=services.doc_store,
                ollama_provider=provider,
                embedding_service=services.get_embedding_service() if legacy else None,
                reranker=services.reranker if legacy else None,
                run_store=services.run_store,
                metrics_tracker=services.metrics_tracker,
            )
            return {
                "runId": result.run_id,
                "candidate": result.candidate.model_dump(),
                "holdForcedReason": result.hold_forced_reason,
                "retrievalMode": result.retrieval_mode,
                "contractSource": result.contract_source,
                "contractId": result.contract_id,
                "contractVersion": result.contract_version,
                "evidenceSnapshotId": result.evidence_snapshot_id,
                "questionText": result.question_text,
                "rubricId": result.rubric_id,
                "rubricVersion": result.rubric_version,
                "rubricScope": result.rubric_scope,
                "approvedSources": result.approved_sources,
                "rubricItems": result.rubric_items,
                "providerMetrics": {
                    "provider": result.provider_metrics.provider,
                    "modelName": result.provider_metrics.model_name,
                    "modelDigest": result.provider_metrics.model_digest,
                    "totalDurationMs": result.provider_metrics.total_duration_ms,
                    "loadDurationMs": result.provider_metrics.load_duration_ms,
                    "evalDurationMs": result.provider_metrics.eval_duration_ms,
                    "promptEvalCount": result.provider_metrics.prompt_eval_count,
                    "evalCount": result.provider_metrics.eval_count,
                    "tokensPerSecond": result.provider_metrics.tokens_per_second,
                },
                "retrievalTimingsMs": result.retrieval_timings_ms,
                "contextWarnings": result.context_warnings,
                "events": [e.model_dump() for e in result.events],
            }
        finally:
            services.metrics_tracker.on_request_finished()
            await services.local_concurrency.release()

    @router.get("/runs/{run_id}/events")
    async def run_events(
        request: Request,
        run_id: str,
        after_sequence: int = Query(default=0, ge=0),
        stream: bool = Query(default=False),
    ):
        _guard_local(request)
        accept = request.headers.get("accept", "")
        want_sse = stream or ("text/event-stream" in accept)

        if not want_sse:
            run, events = services.run_store.get_events(
                run_id, after_sequence=after_sequence
            )
            if run is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Workflow run not found.",
                )
            return {
                "runId": run.run_id,
                "finished": run.finished,
                "cancelled": run.cancelled,
                "events": [e.model_dump() for e in events],
            }

        async def _sse_generator():
            cursor = after_sequence
            waited = 0.0
            while waited < 120.0:
                if await request.is_disconnected():
                    break
                run, events = services.run_store.get_events(
                    run_id, after_sequence=cursor
                )
                if run is None:
                    yield f"event: error\ndata: {json.dumps({'detail': 'Run not found'})}\n\n"
                    break
                for ev in events:
                    cursor = ev.sequence
                    yield f"id: {ev.sequence}\nevent: stage\ndata: {ev.model_dump_json()}\n\n"
                if run.finished:
                    yield f"event: done\ndata: {json.dumps({'runId': run.run_id, 'cancelled': run.cancelled})}\n\n"
                    break
                await asyncio.sleep(0.15)
                waited += 0.15

        return StreamingResponse(_sse_generator(), media_type="text/event-stream")

    @router.post("/runs/{run_id}/cancel")
    async def cancel_run(request: Request, run_id: str) -> dict[str, Any]:
        _guard_local(request)
        return services.run_store.cancel_run(run_id)

    @router.get("/system/gpu")
    async def system_gpu(request: Request) -> dict[str, Any]:
        _guard_local(request)
        gpu = await query_nvidia_gpu(timeout_seconds=2.0)
        ollama_status = await services.get_ollama_provider().get_status()
        docs = services.doc_store.list_documents()
        total_indexed_chunks = sum(d.indexed_chunks for d in docs if d.index_status == "READY")
        indexing_docs = len([d for d in docs if d.index_status == "INDEXING"])
        runtime_metrics = services.metrics_tracker.snapshot(
            total_indexed_chunks=total_indexed_chunks,
            indexing_documents=indexing_docs,
        )
        return build_system_telemetry_payload(
            gpu=gpu,
            ollama_status=ollama_status,
            runtime_metrics=runtime_metrics,
        )

    return router
