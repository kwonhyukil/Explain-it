"""Explicit 13-stage Local AI & RAG Evaluation Orchestrator (Spec 13).

Note: Uses explicit FastAPI/Python workflow orchestration (NOT LangGraph, and never claims to be LangGraph — Spec 13.1).
LLM extracts structured candidates only (`temperature: 0`); final scoring and PASS/RETRY/HOLD remain deterministic in PolicyEngine.
"""

from __future__ import annotations

import asyncio
import hashlib
import time
from dataclasses import dataclass, field
from typing import Any

from fastapi import HTTPException, status

from app.contracts import EvaluationContract, EvaluationContractRegistry, Phase, RubricScope
from app.evaluation.candidate_validator import (
    CriterionContractView,
    validate_candidate_strict,
)
from app.evaluation.injection_guard import apply_injection_defense
from app.evaluation.local_contracts import LocalContractStore, LocalEvaluationContract
from app.monitoring.metrics import SystemMetricsTracker
from app.providers.base import (
    CandidateExtractionRequest,
    CandidateItem,
    CandidatePayload,
    ProviderError,
    ProviderMetrics,
)
from app.providers.gemini import GeminiProvider
from app.providers.ollama import OllamaProvider
from app.retrieval.context_builder import build_bounded_evaluation_context
from app.retrieval.document_store import LocalDocumentStore
from app.retrieval.embedding import LocalEmbeddingService
from app.retrieval.hybrid_search import build_retrieval_query, run_hybrid_retrieval
from app.retrieval.reranker import CrossEncoderReranker, RetrievalExecutionMode
from app.workflow.events import RunEventStore, RunState, WorkflowEvent


@dataclass
class LocalEvaluateInput:
    run_id: str | None
    model_name: str
    embedding_model: str | None
    answer: str
    # Either static built-in contract identifiers OR confirmed user-material contractId+version:
    contract_id: str | None = None
    contract_version: int | None = None
    concept_id: str | None = None
    question_id: str | None = None
    rubric_id: str | None = None
    rubric_version: str | None = None
    rubric_scope: RubricScope | None = None
    phase: Phase | None = None
    revision_focus_criterion_ids: list[str] | None = None
    use_reranker: bool = True
    num_ctx: int = 4096
    max_output_tokens: int = 1024
    keep_alive: str | None = None


@dataclass
class LocalEvaluateOutput:
    run_id: str
    candidate: CandidatePayload
    hold_forced_reason: str | None
    retrieval_mode: RetrievalExecutionMode
    contract_source: str  # "static_db" | "user_reviewed_material"
    contract_id: str
    contract_version: int | None
    evidence_snapshot_id: str
    approved_sources: list[dict[str, str]]
    rubric_items: list[dict[str, Any]]
    question_text: str
    rubric_id: str
    rubric_version: str
    rubric_scope: str
    provider_metrics: ProviderMetrics
    retrieval_timings_ms: dict[str, float]
    context_warnings: list[str]
    events: list[WorkflowEvent] = field(default_factory=list)


def _snapshot_hash(sources: list[dict[str, str]]) -> str:
    raw = "|".join(f"{s['id']}:{len(s.get('text', ''))}" for s in sources)
    return f"evsnap-{hashlib.sha256(raw.encode('utf-8')).hexdigest()[:12]}"


def _build_hold_candidate(
    criteria: list[CriterionContractView],
    reason: str,
) -> CandidatePayload:
    return CandidatePayload(
        rubricResults=[
            CandidateItem(
                rubricId=c.id,
                status="MISSING",
                evidenceId=None,
                detail=reason[:600],
            )
            for c in criteria
        ],
        hasUnsupportedClaim=False,
        evidenceConflict=True,
        hintForNextStep="근거 자료를 확인하거나 자료 색인을 갱신한 뒤 다시 시도해 주세요.",
    )


def _check_cancelled(run: RunState) -> None:
    if run.cancelled or run.cancel_event.is_set():
        raise asyncio.CancelledError("Run was cancelled by user.")


async def run_local_evaluation_workflow(
    *,
    payload: LocalEvaluateInput,
    static_registry: EvaluationContractRegistry,
    local_contract_store: LocalContractStore,
    doc_store: LocalDocumentStore,
    ollama_provider: OllamaProvider | GeminiProvider,
    embedding_service: LocalEmbeddingService | None,
    reranker: CrossEncoderReranker | None,
    run_store: RunEventStore,
    metrics_tracker: SystemMetricsTracker,
    max_response_bytes: int = 65_536,
) -> LocalEvaluateOutput:
    run = run_store.create_run(payload.run_id)
    run.task = asyncio.current_task()
    total_started = time.perf_counter()

    try:
        # Stage 1: Validate Request
        run.emit("validate_request", "running")
        if not payload.answer.strip():
            run.emit("validate_request", "failed", summary="답변이 비어 있습니다.")
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Answer must not be blank.",
            )
        if not payload.model_name.strip():
            run.emit("validate_request", "failed", summary="로컬 모델 이름이 비어 있습니다.")
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Local model_name is required.",
            )
        run.emit(
            "validate_request",
            "completed",
            summary=f"모델 {payload.model_name} 요청 형식 검증 완료",
        )
        _check_cancelled(run)

        # Stage 2: Resolve Evaluation Contract (Static DB 4 concepts OR Confirmed Local Contract)
        run.emit("resolve_contract", "running")
        static_contract: EvaluationContract | None = None
        local_contract: LocalEvaluationContract | None = None
        contract_source = "static_db"

        if payload.contract_id:
            if payload.contract_id.startswith("draft-"):
                run.emit(
                    "resolve_contract",
                    "failed",
                    summary="미승인 초안 계약은 실제 평가에 사용할 수 없습니다.",
                )
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Unapproved draft contracts cannot be used for evaluation. Confirm the contract first.",
                )
            local_contract = local_contract_store.get_contract(
                payload.contract_id, payload.contract_version
            )
            if local_contract is None:
                run.emit(
                    "resolve_contract",
                    "failed",
                    summary="확정된 사용자 평가 계약을 찾을 수 없습니다.",
                )
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Confirmed local evaluation contract not found.",
                )
            if (
                payload.contract_version is not None
                and local_contract.version != payload.contract_version
            ):
                run.emit(
                    "resolve_contract",
                    "failed",
                    summary="요청 계약 버전이 저장된 확정 버전과 다릅니다.",
                )
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Evaluation contract version mismatch.",
                )
            # Also detect if a newer version already superseded requested version
            latest_ver = local_contract_store.get_contract(payload.contract_id)
            if (
                latest_ver is not None
                and payload.contract_version is not None
                and latest_ver.version != payload.contract_version
            ):
                run.emit(
                    "resolve_contract",
                    "failed",
                    summary=f"평가 계약이 v{latest_ver.version}로 변경되어 이전 버전(v{payload.contract_version}) 평가를 중단했습니다.",
                )
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Contract version superseded (requested v{payload.contract_version}, latest v{latest_ver.version}).",
                )
            contract_source = local_contract.trustLevel
            effective_question = local_contract.questionText
            criteria_views = [
                CriterionContractView(
                    id=c.id,
                    keyword=c.keyword,
                    weight=c.weight,
                    required=c.required,
                    evidenceIds=c.evidenceIds,
                )
                for c in local_contract.criteria
            ]
            rubric_items_payload = [
                {
                    "id": c.id,
                    "keyword": c.keyword,
                    "description": c.description,
                    "weight": c.weight,
                    "required": c.required,
                    "evidenceIds": c.evidenceIds,
                    "sourceQuote": c.sourceQuote,
                    "groundingKind": c.groundingKind,
                }
                for c in local_contract.criteria
            ]
            rubric_id = local_contract.rubricId
            rubric_version = local_contract.rubricVersion
            rubric_scope = local_contract.rubricScope
            question_id = local_contract.questionId
            resolved_contract_id = local_contract.contractId
            resolved_contract_version: int | None = local_contract.version
            source_label = (
                "PDF 원문 기반 AI 생성 기준"
                if local_contract.trustLevel == "auto_verified_from_pdf"
                else "사용자 검토 기준"
            )
            run.emit(
                "resolve_contract",
                "completed",
                summary=f"{source_label} {local_contract.contractId} v{local_contract.version} 확인",
            )
        else:
            if not (
                payload.concept_id
                and payload.question_id
                and payload.phase
                and payload.rubric_id
                and payload.rubric_version
                and payload.rubric_scope
            ):
                run.emit(
                    "resolve_contract",
                    "failed",
                    summary="정적 계약 식별자 또는 확정된 contract_id가 필요합니다.",
                )
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Either confirmed contract_id or static contract identifiers are required.",
                )
            try:
                static_contract = static_registry.resolve(
                    concept_id=payload.concept_id,
                    question_id=payload.question_id,
                    phase=payload.phase,
                    rubric_id=payload.rubric_id,
                    rubric_version=payload.rubric_version,
                    rubric_scope=payload.rubric_scope,
                )
                effective_question = static_registry.build_effective_question(
                    static_contract, payload.revision_focus_criterion_ids
                )
            except Exception as exc:
                run.emit("resolve_contract", "failed", summary="서버 평가 계약 검증 실패")
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=str(exc),
                ) from exc

            criteria_views = [
                CriterionContractView(
                    id=c.id,
                    keyword=c.keyword,
                    weight=c.weight,
                    required=c.required,
                    evidenceIds=c.evidenceIds,
                )
                for c in static_contract.criteria
            ]
            rubric_items_payload = [
                {
                    "id": c.id,
                    "keyword": c.keyword,
                    "description": c.description,
                    "weight": c.weight,
                    "required": c.required,
                    "evidenceIds": c.evidenceIds,
                }
                for c in static_contract.criteria
            ]
            rubric_id = static_contract.rubricId
            rubric_version = static_contract.rubricVersion
            rubric_scope = static_contract.rubricScope
            question_id = static_contract.questionId
            resolved_contract_id = f"static:{static_contract.conceptId}:{static_contract.questionId}"
            resolved_contract_version = 1
            run.emit(
                "resolve_contract",
                "completed",
                summary=f"정적 평가 계약 {static_contract.rubricId} ({len(criteria_views)}개 항목) 확인",
            )

        _check_cancelled(run)

        # Stage 3–8: Material Version Check & Hybrid RAG Retrieval
        available_evidence: list[dict[str, str]] = []
        retrieval_mode: RetrievalExecutionMode = "keyword_only"
        retrieval_timings: dict[str, float] = {}
        hold_forced_reason: str | None = None

        if static_contract is not None:
            run.emit(
                "resolve_material_version",
                "skipped",
                summary="정적 DB 시연 계약은 내장 근거 카드를 사용합니다.",
            )
            for stage in (
                "build_retrieval_query",
                "keyword_search",
                "vector_search",
                "hybrid_fusion",
                "rerank",
            ):
                run.emit(stage, "skipped", summary="정적 계약 고정 근거 사용")
            available_evidence = [
                {"id": ev.id, "page": ev.page, "text": ev.text}
                for ev in static_contract.evidence
            ]
            retrieval_mode = "keyword_only"
        else:
            assert local_contract is not None
            run.emit("resolve_material_version", "running")
            doc_ids: list[str] = []
            version_drifted: list[str] = []
            for ref in local_contract.documentVersions:
                st = doc_store.get_document_status(ref.documentId)
                if (
                    st is None
                    or st.index_status != "READY"
                    or st.document_version != ref.version
                    or st.content_hash != ref.contentHash
                ):
                    version_drifted.append(ref.documentId)
                else:
                    doc_ids.append(ref.documentId)

            if version_drifted:
                reason = (
                    "평가 계약이 참조하는 강의자료 버전이 변경되었거나 색인이 완료되지 않았습니다. "
                    "자료를 재색인하고 계약을 다시 확인해 주세요."
                )
                run.emit("resolve_material_version", "failed", summary=reason)
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=reason,
                )
            run.emit(
                "resolve_material_version",
                "completed",
                summary=f"자료 {len(doc_ids)}건 버전·해시 일치 확인",
            )
            _check_cancelled(run)

            # Stage 4: Build Retrieval Query (approved question + criteria primary, answer secondary)
            run.emit("build_retrieval_query", "running")
            retrieval_query = build_retrieval_query(
                question=effective_question,
                concept_title=local_contract.conceptId,
                criterion_keywords=[c.keyword for c in local_contract.criteria],
                student_answer=payload.answer,
            )
            run.emit(
                "build_retrieval_query",
                "completed",
                summary="승인 질문·평가 항목 중심 검색 질의 구성 완료",
            )
            _check_cancelled(run)

            # Stages 5–8: Hybrid Search + Rerank strictly within contract-approved subject & docs
            run.emit("keyword_search", "running")
            run.emit("vector_search", "running")
            run.emit("hybrid_fusion", "running")
            if payload.use_reranker:
                run.emit("rerank", "running")
            else:
                run.emit("rerank", "skipped", summary="사용자 설정으로 Reranker 비활성화")

            search_res = await run_hybrid_retrieval(
                store=doc_store,
                query=retrieval_query,
                subject_id=local_contract.subjectId,
                document_ids=doc_ids,
                embedding_service=embedding_service if payload.embedding_model else None,
                embedding_model=payload.embedding_model,
                reranker=reranker if payload.use_reranker else None,
                use_reranker=payload.use_reranker,
                final_top_k=6,
                require_ready=True,
            )
            retrieval_mode = search_res.retrieval_mode
            retrieval_timings = dict(search_res.timings_ms)

            run.emit(
                "keyword_search",
                "completed",
                summary=f"BM25 후보 {search_res.keyword_count}건",
                elapsed_ms=retrieval_timings.get("keyword_ms"),
            )
            run.emit(
                "vector_search",
                "completed" if search_res.vector_count > 0 else "skipped",
                summary=(
                    f"벡터 유사도 후보 {search_res.vector_count}건"
                    if search_res.vector_count > 0
                    else (search_res.vector_error or "임베딩 미사용(키워드 전용)")
                ),
                elapsed_ms=retrieval_timings.get("vector_ms"),
            )
            run.emit(
                "hybrid_fusion",
                "completed",
                summary=f"RRF 결합 {search_res.hybrid_count}건 ({retrieval_mode})",
                elapsed_ms=retrieval_timings.get("hybrid_ms"),
            )
            if payload.use_reranker:
                if retrieval_mode == "hybrid_reranked":
                    run.emit(
                        "rerank",
                        "completed",
                        summary=f"Reranker({search_res.reranker_model}) 상위 {len(search_res.candidates)}건 재정렬",
                        elapsed_ms=retrieval_timings.get("rerank_ms"),
                    )
                else:
                    run.emit(
                        "rerank",
                        "skipped",
                        summary=search_res.reranker_error or f"{retrieval_mode} 폴백 사용",
                        elapsed_ms=retrieval_timings.get("rerank_ms"),
                    )

            # Combine retrieved chunks with contract-pinned approved evidence chunks (never outside contract scope!)
            allowed_ev_set = set(local_contract.evidenceSnapshotIds)
            ordered_chunks = []
            seen_cids: set[str] = set()
            for cand in search_res.candidates:
                if cand.chunk.chunk_id in allowed_ev_set and cand.chunk.chunk_id not in seen_cids:
                    ordered_chunks.append(cand.chunk)
                    seen_cids.add(cand.chunk.chunk_id)

            missing_pinned = [cid for cid in local_contract.evidenceSnapshotIds if cid not in seen_cids]
            if missing_pinned:
                pinned_chunks = doc_store.get_chunks_by_ids(
                    missing_pinned,
                    subject_id=local_contract.subjectId,
                    document_ids=doc_ids,
                )
                for ch in pinned_chunks:
                    if ch.chunk_id not in seen_cids:
                        ordered_chunks.append(ch)
                        seen_cids.add(ch.chunk_id)

            available_evidence = [
                {
                    "id": ch.chunk_id,
                    "page": f"{ch.page_number}쪽" if ch.page_number is not None else "텍스트 원문",
                    "text": ch.original_text,
                }
                for ch in ordered_chunks
            ]

            if not available_evidence:
                hold_forced_reason = "승인된 계약 범위에서 검색 가능한 원문 근거가 부족해 판정을 보류합니다."

        _check_cancelled(run)

        # Stage 9: Context Builder with Token Budget & Required Evidence Check
        run.emit("build_context", "running")
        built = build_bounded_evaluation_context(
            question=effective_question,
            answer=payload.answer,
            rubric_items=rubric_items_payload,
            available_evidence=available_evidence,
            num_ctx=payload.num_ctx,
            max_output_tokens=payload.max_output_tokens,
        )
        run.emit(
            "build_context",
            "completed",
            summary=(
                f"근거 {len(built.approved_sources)}건 포함 "
                f"(추정 {built.estimated_input_tokens}/{built.input_token_budget} 토큰)"
            ),
        )

        # RAG-10: Insufficient or truncated required evidence -> deterministic HOLD without fabricating a score!
        if hold_forced_reason or built.missing_required_criterion_ids:
            reason = hold_forced_reason or (
                f"필수 평가 항목({', '.join(built.missing_required_criterion_ids)})의 근거를 "
                "컨텍스트에 포함할 수 없어 판정을 보류합니다."
            )
            run.emit(
                "model_loading_and_extract",
                "skipped",
                summary="근거 부족으로 모델 추론을 건너뛰고 판정 보류(HOLD)로 전환",
            )
            run.emit("validate_candidate", "completed", summary="보류 후보 검증 완료")
            run.emit("apply_policy_handover", "completed", summary="PolicyEngine HOLD 판정 전달")
            run.emit("save_summary", "completed", summary="보류 상태로 실행 종료")
            run.finished = True
            return LocalEvaluateOutput(
                run_id=run.run_id,
                candidate=_build_hold_candidate(criteria_views, reason),
                hold_forced_reason=reason,
                retrieval_mode=retrieval_mode,
                contract_source=contract_source,
                contract_id=resolved_contract_id,
                contract_version=resolved_contract_version,
                evidence_snapshot_id=_snapshot_hash(built.approved_sources),
                approved_sources=built.approved_sources,
                rubric_items=rubric_items_payload,
                question_text=effective_question,
                rubric_id=rubric_id,
                rubric_version=rubric_version,
                rubric_scope=rubric_scope,
                provider_metrics=ProviderMetrics(
                    provider="gemini" if isinstance(ollama_provider, GeminiProvider) else "ollama",
                    model_name=payload.model_name,
                    total_duration_ms=round((time.perf_counter() - total_started) * 1000.0, 2),
                ),
                retrieval_timings_ms=retrieval_timings,
                context_warnings=built.warnings,
                events=list(run.events),
            )

        _check_cancelled(run)

        # Stage 10: configured provider only; never fall back to another engine.
        run.emit("model_loading_and_extract", "running", summary=f"{payload.model_name}: extracting candidate")
        try:
            extraction = await ollama_provider.extract_candidate(
                CandidateExtractionRequest(
                    question=effective_question,
                    question_id=question_id,
                    rubric_id=rubric_id,
                    rubric_version=rubric_version,
                    rubric_scope=rubric_scope,
                    approved_sources=built.approved_sources,
                    rubric_items=rubric_items_payload,
                    answer=payload.answer,
                    model_name=payload.model_name,
                    max_output_tokens=payload.max_output_tokens,
                    num_ctx=payload.num_ctx,
                    max_response_bytes=max_response_bytes,
                    keep_alive=payload.keep_alive,
                )
            )
        except ProviderError as exc:
            run.emit("model_loading_and_extract", "failed", summary=exc.message)
            metrics_tracker.record_failure("model_loading_and_extract", exc.code, exc.message)
            raise HTTPException(
                status_code=exc.http_status,
                detail={"code": exc.code, "message": exc.message},
            ) from exc

        run.emit(
            "model_loading_and_extract",
            "completed",
            summary=(
                f"{extraction.metrics.model_name} 응답 수신 "
                f"({extraction.metrics.tokens_per_second or 'N/A'} tok/s)"
            ),
            elapsed_ms=extraction.metrics.total_duration_ms,
        )
        _check_cancelled(run)

        # Stage 11: Strict Post-Response Cross-Validation (including delivered_evidence_ids & P1-01 injection defense!)
        run.emit("validate_candidate", "running")
        approved_source_ids = {ev["id"] for ev in available_evidence}
        try:
            validated = validate_candidate_strict(
                extraction.candidate,
                criteria=criteria_views,
                approved_source_ids=approved_source_ids,
                delivered_evidence_ids=built.delivered_evidence_ids,
                answer=payload.answer,
            )
        except HTTPException as exc:
            msg = str(exc.detail)
            run.emit("validate_candidate", "failed", summary=msg)
            metrics_tracker.record_failure("validate_candidate", "CANDIDATE_INVALID", msg)
            raise

        validated, injection_check = apply_injection_defense(
            answer=payload.answer,
            candidate=validated,
            criteria=criteria_views,
        )
        if injection_check.escalate_to_hold:
            # The client must receive an explicit HOLD even with a concurrent misconception.
            hold_forced_reason = injection_check.hold_reason or "평가 지시 문구가 의심되어 판정을 보류합니다."
            run.emit(
                "validate_candidate",
                "completed",
                summary="평가 지시 문구 감지 · 자동 통과 차단(보류 전환)",
            )
        else:
            run.emit("validate_candidate", "completed", summary="항목·근거 교차검증 통과")

        # Stage 12–13: Handover to Deterministic PolicyEngine
        run.emit("apply_policy_handover", "completed", summary="검증된 후보를 PolicyEngine으로 전달")
        total_ms = round((time.perf_counter() - total_started) * 1000.0, 2)
        run.emit("save_summary", "completed", summary=f"로컬 평가 완료 ({total_ms}ms)")
        run.finished = True

        metrics_tracker.record_run_metrics(
            {
                "run_id": run.run_id,
                "model_name": extraction.metrics.model_name,
                "retrieval_mode": retrieval_mode,
                "total_ms": total_ms,
                "load_duration_ms": extraction.metrics.load_duration_ms,
                "eval_duration_ms": extraction.metrics.eval_duration_ms,
                "tokens_per_second": extraction.metrics.tokens_per_second,
                "retrieval_timings_ms": retrieval_timings,
            }
        )

        return LocalEvaluateOutput(
            run_id=run.run_id,
            candidate=validated,
            hold_forced_reason=hold_forced_reason,
            retrieval_mode=retrieval_mode,
            contract_source=contract_source,
            contract_id=resolved_contract_id,
            contract_version=resolved_contract_version,
            evidence_snapshot_id=_snapshot_hash(built.approved_sources),
            approved_sources=built.approved_sources,
            rubric_items=rubric_items_payload,
            question_text=effective_question,
            rubric_id=rubric_id,
            rubric_version=rubric_version,
            rubric_scope=rubric_scope,
            provider_metrics=extraction.metrics,
            retrieval_timings_ms=retrieval_timings,
            context_warnings=built.warnings,
            events=list(run.events),
        )
    except asyncio.CancelledError:
        if not run.finished:
            run.cancelled = True
            run.emit("save_summary", "cancelled", summary="평가가 취소되었습니다.")
            run.finished = True
        raise HTTPException(
            status_code=499,
            detail={"code": "RUN_CANCELLED", "message": "로컬 AI 평가가 사용자에 의해 취소되었습니다."},
        )
    finally:
        run.finished = True
        run.task = None
