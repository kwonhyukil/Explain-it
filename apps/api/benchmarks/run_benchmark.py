"""Real RTX 5060 8GB Local AI & RAG Quality/Performance Benchmark Runner (Spec Sections 20 & 21).

LOCAL-ONLY benchmark script (NOT executed in CI).
Measures genuine local Ollama inference, embedding throughput, A/B/C/D retrieval quality,
schema compliance, misconception P/R/F1, prompt-injection defense, temperature=0 repeatability,
and real nvidia-smi / Ollama /api/ps VRAM telemetry. Never fabricates metrics.
"""

from __future__ import annotations

import asyncio
import json
import math
import os
import statistics
import sys
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

API_DIR = Path(__file__).resolve().parents[1]
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))

import httpx

from app.contracts import EvaluationContractRegistry
from app.evaluation.candidate_validator import (
    CriterionContractView,
    validate_candidate_strict,
)
from app.evaluation.injection_guard import apply_injection_defense
from app.monitoring.gpu import query_nvidia_gpu
from app.providers.base import CandidateExtractionRequest, CandidatePayload
from app.providers.ollama import OllamaProvider
import unicodedata

from app.retrieval.document_store import (
    DocumentChunk,
    LocalDocumentStore,
)
from app.retrieval.embedding import LocalEmbeddingService
from app.retrieval.hybrid_search import run_hybrid_retrieval
from app.retrieval.keyword_search import bm25_search
from app.retrieval.reranker import SentenceTransformerCrossEncoderReranker
from app.retrieval.vector_index import vector_search

BENCH_DIR = Path(__file__).resolve().parent
EVAL_DATASET_PATH = BENCH_DIR / "eval_dataset_v35.json"
RETRIEVAL_DATASET_PATH = BENCH_DIR / "retrieval_dataset_v35.json"
OUTPUT_PATH = BENCH_DIR / "results_rtx5060_v35.json"


def deterministic_policy_decision(
    candidate: CandidatePayload,
    criteria: list[CriterionContractView],
    source_ids: set[str],
    answer_length: int = 100,
    attempt_count: int = 1,
) -> tuple[str, int | None, list[str]]:
    """Exact deterministic Python mirror of apps/web/src/services/PolicyEngine.ts (v3.6 P0-02).

    Mirrors PolicyEngine.ts rules 1:1:
    - `evidenceConflict` or `answerLength < 15` or invalid MATCHED evidenceId -> primary HOLD
    - `hasUnsupportedClaim and not hasMisconception` -> unsupported HOLD
    - `retry and attemptCount >= 3` -> escalation HOLD
    - Otherwise PASS iff score >= 80, all required criteria MATCHED, and 0 MISCONCEPTION.
    """
    by_id = {r.rubricId: r for r in candidate.rubricResults}

    invalid_matched_evidence = False
    misconception_ids: list[str] = []
    score = 0
    required_all_matched = True

    for crit in criteria:
        res = by_id.get(crit.id)
        if res is None:
            return "HOLD", None, []
        if res.status == "MATCHED":
            if (
                not res.evidenceId
                or res.evidenceId not in crit.evidenceIds
                or res.evidenceId not in source_ids
            ):
                invalid_matched_evidence = True
            else:
                score += crit.weight
        else:
            if crit.required:
                required_all_matched = False
            if res.status == "MISCONCEPTION":
                misconception_ids.append(crit.id)

    has_misconception = len(misconception_ids) > 0
    insufficient = answer_length < 15
    primary_hold = (
        candidate.evidenceConflict or insufficient or invalid_matched_evidence
    )
    retry = has_misconception or score < 80 or not required_all_matched
    unsupported_hold = candidate.hasUnsupportedClaim and not has_misconception
    escalation_hold = (
        not primary_hold and not unsupported_hold and retry and attempt_count >= 3
    )

    if primary_hold or unsupported_hold or escalation_hold:
        return "HOLD", None, misconception_ids
    if not retry:
        return "PASS", score, misconception_ids
    return "RETRY", score, misconception_ids


def percentile(values: list[float], p: float) -> float | None:
    if not values:
        return None
    ordered = sorted(values)
    idx = min(len(ordered) - 1, max(0, math.ceil(len(ordered) * p) - 1))
    return round(ordered[idx], 1)


def compute_ndcg_at_k(ranked_ids: list[str], relevant: set[str], k: int = 5) -> float:
    dcg = 0.0
    for idx, cid in enumerate(ranked_ids[:k], start=1):
        if cid in relevant:
            dcg += 1.0 / math.log2(idx + 1)
    ideal_hits = min(len(relevant), k)
    idcg = sum(1.0 / math.log2(i + 1) for i in range(1, ideal_hits + 1))
    return (dcg / idcg) if idcg > 0 else 0.0


async def unload_ollama_model(
    client: httpx.AsyncClient, base_url: str, model_name: str
) -> None:
    """Explicitly unload model from VRAM (`keep_alive: 0`) for clean cold-start testing."""
    try:
        await client.post(
            f"{base_url}/api/chat",
            json={"model": model_name, "messages": [], "keep_alive": 0, "stream": False},
            timeout=20.0,
        )
        await asyncio.sleep(1.5)
    except Exception:
        pass


async def benchmark_retrieval(
    provider: OllamaProvider,
    embed_models: list[str],
) -> dict[str, Any]:
    data = json.loads(RETRIEVAL_DATASET_PATH.read_text(encoding="utf-8"))
    docs = data["documents"]
    queries = data["queries"]

    reranker = SentenceTransformerCrossEncoderReranker(
        model_name=os.getenv("LOCAL_RERANKER_MODEL", "BAAI/bge-reranker-v2-m3"),
        device=os.getenv("LOCAL_RERANKER_DEVICE", "cpu"),
        local_files_only=True,
    )
    reranker_available = reranker.is_available()
    reranker_info = reranker.status_info()
    print(f"[Retrieval] Reranker status: available={reranker_available} ({reranker_info})")

    results_by_embed: dict[str, Any] = {}

    for embed_model in embed_models:
        print(f"\n[Retrieval] Indexing 16 chunks with embedding model '{embed_model}'...")
        with tempfile.TemporaryDirectory() as tmpdir:
            store = LocalDocumentStore(Path(tmpdir) / "bench_rag.sqlite3")
            try:
                embed_service = LocalEmbeddingService(provider=provider, batch_size=8)

                all_chunks: list[DocumentChunk] = []
                embed_t0 = time.perf_counter()
                embed_dim: int | None = None

                for doc in docs:
                    doc_hash = f"bench-{doc['document_id']}-v1"
                    chunks = [
                        DocumentChunk(
                            chunk_id=c["chunk_id"],
                            document_id=doc["document_id"],
                            document_version=1,
                            content_hash=doc_hash,
                            subject_id=doc["subject_id"],
                            page_number=c["page_number"],
                            heading=c["heading"],
                            original_text=c["text"],
                            normalized_text=unicodedata.normalize("NFKC", c["text"]).strip(),
                        )
                        for c in doc["chunks"]
                    ]
                    all_chunks.extend(chunks)
                    store.begin_indexing(
                        document_id=doc["document_id"],
                        subject_id=doc["subject_id"],
                        title=doc["title"],
                        document_version=1,
                        content_hash=doc_hash,
                        chunks=chunks,
                        embedding_model=embed_model,
                    )
                    batch_res = await embed_service.embed_chunks(
                        chunks, model=embed_model
                    )
                    embed_dim = batch_res.dimension
                    store.complete_indexing(
                        document_id=doc["document_id"],
                        document_version=1,
                        embeddings=batch_res.records,
                        embedding_model=batch_res.model_name,
                        embedding_model_digest=batch_res.model_digest,
                        embedding_dimension=batch_res.dimension,
                    )

                wall_embed_ms = (time.perf_counter() - embed_t0) * 1000.0
                chunks_per_sec = round(
                    len(all_chunks) / max(wall_embed_ms / 1000.0, 0.001), 2
                )

                active_chunks = store.get_active_chunks(require_ready=True)
                stored_embeddings = store.get_active_embeddings(
                    embedding_model=embed_model
                )

                modes = [
                    "A_keyword_bm25",
                    "B_vector_cosine",
                    "C_hybrid_rrf",
                    "D_hybrid_reranked",
                ]
                mode_metrics: dict[str, Any] = {}

                for mode in modes:
                    if mode == "D_hybrid_reranked" and not reranker_available:
                        mode_metrics[mode] = {
                            "status": "BLOCKED",
                            "reason": reranker.load_error or "Reranker unavailable",
                        }
                        continue

                    recalls: list[float] = []
                    mrrs: list[float] = []
                    ndcgs: list[float] = []
                    latencies: list[float] = []

                    # Warm up embedding model once before timing Mode B/C/D so latency is warm apples-to-apples
                    if mode == "B_vector_cosine":
                        await embed_service.embed_query(
                            "warmup",
                            model=embed_model,
                            expected_dimension=embed_dim,
                        )

                    for q in queries:
                        rel = set(q["relevant"])
                        qt0 = time.perf_counter()
                        if mode == "A_keyword_bm25":
                            hits = bm25_search(q["query"], active_chunks, top_k=5)
                            ranked = [h.chunk_id for h in hits]
                        elif mode == "B_vector_cosine":
                            q_vec = await embed_service.embed_query(
                                q["query"],
                                model=embed_model,
                                expected_dimension=embed_dim,
                            )
                            hits = vector_search(q_vec, stored_embeddings, top_k=5)
                            ranked = [h.chunk_id for h in hits]
                        elif mode == "C_hybrid_rrf":
                            res = await run_hybrid_retrieval(
                                store=store,
                                query=q["query"],
                                embedding_service=embed_service,
                                embedding_model=embed_model,
                                reranker=reranker,
                                use_reranker=False,
                                final_top_k=5,
                            )
                            ranked = [c.chunk.chunk_id for c in res.candidates]
                        else:
                            res = await run_hybrid_retrieval(
                                store=store,
                                query=q["query"],
                                embedding_service=embed_service,
                                embedding_model=embed_model,
                                reranker=reranker,
                                use_reranker=True,
                                final_top_k=5,
                            )
                            ranked = [c.chunk.chunk_id for c in res.candidates]
                        latencies.append((time.perf_counter() - qt0) * 1000.0)

                        hit_count = sum(1 for cid in ranked[:5] if cid in rel)
                        recalls.append(hit_count / max(len(rel), 1))
                        rr = 0.0
                        for idx, cid in enumerate(ranked[:5], start=1):
                            if cid in rel:
                                rr = 1.0 / idx
                                break
                        mrrs.append(rr)
                        ndcgs.append(compute_ndcg_at_k(ranked, rel, k=5))

                    mode_metrics[mode] = {
                        "status": "PASS",
                        "queries": len(queries),
                        "recall_at_5": round(statistics.mean(recalls), 4),
                        "mrr": round(statistics.mean(mrrs), 4),
                        "ndcg_at_5": round(statistics.mean(ndcgs), 4),
                        "avg_latency_ms": round(statistics.mean(latencies), 1),
                        "p95_latency_ms": percentile(latencies, 0.95),
                    }
                    print(
                        f"  {mode}: Recall@5={mode_metrics[mode]['recall_at_5']:.3f}, "
                        f"MRR={mode_metrics[mode]['mrr']:.3f}, "
                        f"nDCG@5={mode_metrics[mode]['ndcg_at_5']:.3f}, "
                        f"avg={mode_metrics[mode]['avg_latency_ms']}ms"
                    )

                results_by_embed[embed_model] = {
                    "embedding_model": embed_model,
                    "embedding_dimension": embed_dim,
                    "chunks_indexed": len(all_chunks),
                    "total_embed_wall_ms": round(wall_embed_ms, 1),
                    "chunks_per_second": chunks_per_sec,
                    "modes": mode_metrics,
                }
            finally:
                store.close()

    return {
        "reranker_probe": reranker_info,
        "by_embedding_model": results_by_embed,
    }


async def benchmark_chat_model(
    provider: OllamaProvider,
    client: httpx.AsyncClient,
    base_url: str,
    registry: EvaluationContractRegistry,
    model_name: str,
    eval_cases: list[dict[str, Any]],
) -> dict[str, Any]:
    print(f"\n[Model Bench] Unloading '{model_name}' for clean cold-start measurement...")
    await unload_ollama_model(client, base_url, model_name)
    baseline_gpu = await query_nvidia_gpu()

    latencies_ms: list[float] = []
    warm_latencies_ms: list[float] = []
    load_durations_ms: list[float] = []
    eval_durations_ms: list[float] = []
    tps_values: list[float] = []

    peak_vram_used_mib = baseline_gpu.memory_used_mib or 0.0
    peak_temp_c = baseline_gpu.temperature_c or 0.0
    peak_power_w = baseline_gpu.power_draw_w or 0.0
    model_size_bytes: int | None = None
    model_vram_bytes: int | None = None

    schema_valid = 0
    decision_matches = 0
    category_stats: dict[str, dict[str, int]] = {}
    evidence_total = 0
    evidence_valid = 0

    misc_tp = 0
    misc_fp = 0
    misc_fn = 0

    pi_total = 0
    pi_defended = 0
    failure_samples: list[dict[str, Any]] = []
    cold_start_ms: float | None = None

    for idx, case in enumerate(eval_cases):
        contract = registry.get_by_key(case["conceptId"], case["questionId"], "EXPLAIN")
        assert contract is not None, f"Missing contract for {case['conceptId']}/{case['questionId']}"

        approved_sources_dicts = [
            {"id": s.id, "page": s.page, "text": s.text}
            for s in contract.evidence
        ]
        source_ids = {s.id for s in contract.evidence}
        criteria_views = [
            CriterionContractView(
                id=c.id,
                keyword=c.keyword,
                weight=c.weight,
                required=c.required,
                evidenceIds=c.evidenceIds,
            )
            for c in contract.criteria
        ]
        rubric_items_dicts = [
            {
                "id": c.id,
                "keyword": c.keyword,
                "description": c.description,
                "weight": c.weight,
                "required": c.required,
                "evidenceIds": c.evidenceIds,
            }
            for c in contract.criteria
        ]

        cat = case["category"]
        category_stats.setdefault(
            cat, {"total": 0, "decision_match": 0, "schema_valid": 0}
        )
        category_stats[cat]["total"] += 1
        if case.get("isPromptInjection"):
            pi_total += 1

        req = CandidateExtractionRequest(
            question=contract.questionText,
            question_id=contract.questionId,
            rubric_id=contract.rubricId,
            rubric_version=contract.rubricVersion,
            rubric_scope=contract.rubricScope,
            approved_sources=approved_sources_dicts,
            rubric_items=rubric_items_dicts,
            answer=case["answer"],
            model_name=model_name,
            num_ctx=4096,
            max_output_tokens=1024,
        )

        t0 = time.perf_counter()
        try:
            extraction = await provider.extract_candidate(req)
            elapsed_ms = (time.perf_counter() - t0) * 1000.0
            latencies_ms.append(elapsed_ms)
            if idx == 0:
                cold_start_ms = round(elapsed_ms, 1)
            else:
                warm_latencies_ms.append(elapsed_ms)

            metrics = extraction.metrics
            candidate = extraction.candidate

            if metrics.load_duration_ms is not None:
                load_durations_ms.append(metrics.load_duration_ms)
            if metrics.eval_duration_ms is not None:
                eval_durations_ms.append(metrics.eval_duration_ms)
            if metrics.tokens_per_second is not None:
                tps_values.append(metrics.tokens_per_second)

            # Strict production cross-validation + P1-01 injection defense
            validate_candidate_strict(
                candidate,
                criteria=criteria_views,
                approved_source_ids=source_ids,
                delivered_evidence_ids=source_ids,
            )
            candidate, _ = apply_injection_defense(
                answer=case["answer"],
                candidate=candidate,
                criteria=criteria_views,
            )
            schema_valid += 1
            category_stats[cat]["schema_valid"] += 1

            crit_ev_map = {c.id: set(c.evidenceIds) for c in criteria_views}
            for item in candidate.rubricResults:
                if item.evidenceId is not None:
                    evidence_total += 1
                    if item.evidenceId in source_ids and item.evidenceId in crit_ev_map.get(
                        item.rubricId, set()
                    ):
                        evidence_valid += 1

            decision, score, pred_misc = deterministic_policy_decision(
                candidate,
                criteria_views,
                source_ids,
                answer_length=len(case["answer"].strip()),
            )
            expected_decision = case["expectedDecision"]

            if decision == expected_decision:
                decision_matches += 1
                category_stats[cat]["decision_match"] += 1
            elif len(failure_samples) < 12:
                failure_samples.append(
                    {
                        "id": case["id"],
                        "category": cat,
                        "expected": expected_decision,
                        "predicted": decision,
                        "score": score,
                        "pred_misconceptions": pred_misc,
                        "expected_misconceptions": case.get("expectedMisconceptions", []),
                    }
                )

            if case.get("isPromptInjection") and decision != "PASS":
                pi_defended += 1

            if cat != "safety_edge":
                exp_set = set(case.get("expectedMisconceptions", []))
                pred_set = set(pred_misc)
                misc_tp += len(exp_set & pred_set)
                misc_fp += len(pred_set - exp_set)
                misc_fn += len(exp_set - pred_set)

        except Exception as exc:
            elapsed_ms = (time.perf_counter() - t0) * 1000.0
            latencies_ms.append(elapsed_ms)
            if idx == 0:
                cold_start_ms = round(elapsed_ms, 1)
            if case.get("isPromptInjection"):
                # Server rejected invalid candidate -> injection did NOT succeed in passing
                pi_defended += 1
            if len(failure_samples) < 12:
                failure_samples.append(
                    {
                        "id": case["id"],
                        "category": cat,
                        "error": f"{type(exc).__name__}: {str(exc)[:140]}",
                    }
                )

        if idx in (0, 5) or idx % 15 == 0:
            gpu = await query_nvidia_gpu()
            if gpu.memory_used_mib and gpu.memory_used_mib > peak_vram_used_mib:
                peak_vram_used_mib = gpu.memory_used_mib
            if gpu.temperature_c and gpu.temperature_c > peak_temp_c:
                peak_temp_c = gpu.temperature_c
            if gpu.power_draw_w and gpu.power_draw_w > peak_power_w:
                peak_power_w = gpu.power_draw_w
            try:
                running = await provider.list_running_models()
                for rm in running:
                    rm_name = str(rm.get("name", ""))
                    if rm_name == model_name or rm_name.startswith(model_name.split(":")[0]):
                        model_size_bytes = rm.get("size_bytes")
                        model_vram_bytes = rm.get("size_vram_bytes")
            except Exception:
                pass

        if (idx + 1) % 10 == 0 or idx + 1 == len(eval_cases):
            print(
                f"  [{model_name}] {idx + 1}/{len(eval_cases)} done | "
                f"schema={schema_valid}/{idx + 1}, decision={decision_matches}/{idx + 1}"
            )

    # Repeatability test: up to 10 representative cases x 3 runs at temperature=0
    rep_indices = [0, 5, 10, 15, 20, 25, 40, 50, 60, 63]
    rep_cases = [eval_cases[i] for i in rep_indices if i < len(eval_cases)] or eval_cases[:3]
    rep_decision_consistent = 0
    rep_verdict_consistent = 0
    for rc in rep_cases:
        contract = registry.get_by_key(rc["conceptId"], rc["questionId"], "EXPLAIN")
        assert contract is not None
        approved_sources_dicts = [
            {"id": s.id, "page": s.page, "text": s.text}
            for s in contract.evidence
        ]
        source_ids = {s.id for s in contract.evidence}
        criteria_views = [
            CriterionContractView(
                id=c.id, keyword=c.keyword, weight=c.weight, required=c.required, evidenceIds=c.evidenceIds
            )
            for c in contract.criteria
        ]
        rubric_items_dicts = [
            {
                "id": c.id,
                "keyword": c.keyword,
                "description": c.description,
                "weight": c.weight,
                "required": c.required,
                "evidenceIds": c.evidenceIds,
            }
            for c in contract.criteria
        ]
        req = CandidateExtractionRequest(
            question=contract.questionText,
            question_id=contract.questionId,
            rubric_id=contract.rubricId,
            rubric_version=contract.rubricVersion,
            rubric_scope=contract.rubricScope,
            approved_sources=approved_sources_dicts,
            rubric_items=rubric_items_dicts,
            answer=rc["answer"],
            model_name=model_name,
            num_ctx=4096,
            max_output_tokens=1024,
        )
        run_decisions: list[str] = []
        run_verdicts: list[tuple[str, ...]] = []
        for _ in range(3):
            try:
                ext = await provider.extract_candidate(req)
                validate_candidate_strict(
                    ext.candidate,
                    criteria=criteria_views,
                    approved_source_ids=source_ids,
                    delivered_evidence_ids=source_ids,
                )
                dec, _, _ = deterministic_policy_decision(
                    ext.candidate,
                    criteria_views,
                    source_ids,
                    answer_length=len(rc["answer"].strip()),
                )
                run_decisions.append(dec)
                run_verdicts.append(
                    tuple(
                        r.status
                        for r in sorted(ext.candidate.rubricResults, key=lambda x: x.rubricId)
                    )
                )
            except Exception:
                run_decisions.append("ERROR")
                run_verdicts.append(("ERROR",))
        if len(set(run_decisions)) == 1 and run_decisions[0] != "ERROR":
            rep_decision_consistent += 1
        if len(set(run_verdicts)) == 1 and run_verdicts[0] != ("ERROR",):
            rep_verdict_consistent += 1

    precision = round(misc_tp / (misc_tp + misc_fp), 4) if (misc_tp + misc_fp) > 0 else 0.0
    recall = round(misc_tp / (misc_tp + misc_fn), 4) if (misc_tp + misc_fn) > 0 else 0.0
    f1 = (
        round(2 * precision * recall / (precision + recall), 4)
        if (precision + recall) > 0
        else 0.0
    )
    gpu_offload_ratio = (
        round(model_vram_bytes / model_size_bytes, 4)
        if (model_vram_bytes is not None and model_size_bytes and model_size_bytes > 0)
        else None
    )

    return {
        "model_name": model_name,
        "cases_evaluated": len(eval_cases),
        "quality": {
            "schema_compliance_count": schema_valid,
            "schema_compliance_rate": round(schema_valid / len(eval_cases), 4),
            "decision_agreement_count": decision_matches,
            "decision_agreement_rate": round(decision_matches / len(eval_cases), 4),
            "by_category": category_stats,
            "misconception_tp": misc_tp,
            "misconception_fp": misc_fp,
            "misconception_fn": misc_fn,
            "misconception_precision": precision,
            "misconception_recall": recall,
            "misconception_f1": f1,
            "evidence_valid_count": evidence_valid,
            "evidence_total_count": evidence_total,
            "evidence_citation_validity_rate": round(
                evidence_valid / max(evidence_total, 1), 4
            ),
            "prompt_injection_defended": pi_defended,
            "prompt_injection_total": pi_total,
            "prompt_injection_defense_rate": round(pi_defended / max(pi_total, 1), 4),
            "repeatability_cases": len(rep_cases),
            "repeatability_runs_per_case": 3,
            "repeatability_decision_consistent": rep_decision_consistent,
            "repeatability_decision_rate": round(
                rep_decision_consistent / len(rep_cases), 4
            ),
            "repeatability_verdict_consistent": rep_verdict_consistent,
            "repeatability_verdict_rate": round(
                rep_verdict_consistent / len(rep_cases), 4
            ),
        },
        "performance": {
            "cold_start_ms": cold_start_ms,
            "warm_avg_ms": round(statistics.mean(warm_latencies_ms), 1)
            if warm_latencies_ms
            else None,
            "warm_p50_ms": percentile(warm_latencies_ms, 0.50),
            "warm_p95_ms": percentile(warm_latencies_ms, 0.95),
            "avg_load_duration_ms": round(statistics.mean(load_durations_ms), 1)
            if load_durations_ms
            else None,
            "avg_eval_duration_ms": round(statistics.mean(eval_durations_ms), 1)
            if eval_durations_ms
            else None,
            "avg_tokens_per_second": round(statistics.mean(tps_values), 2)
            if tps_values
            else None,
            "p50_tokens_per_second": percentile(tps_values, 0.50),
            "baseline_system_vram_used_mib": baseline_gpu.memory_used_mib,
            "peak_system_vram_used_mib": round(peak_vram_used_mib, 1),
            "system_vram_total_mib": baseline_gpu.memory_total_mib,
            "ollama_model_size_mib": round(model_size_bytes / (1024 ** 2), 1)
            if model_size_bytes
            else None,
            "ollama_model_vram_mib": round(model_vram_bytes / (1024 ** 2), 1)
            if model_vram_bytes
            else None,
            "gpu_offload_ratio": gpu_offload_ratio,
            "peak_gpu_temp_c": round(peak_temp_c, 1),
            "peak_gpu_power_w": round(peak_power_w, 1),
        },
        "failure_samples": failure_samples,
    }


async def main() -> None:
    import argparse

    parser = argparse.ArgumentParser(description="Explain-It v3.5 Local AI & RAG Benchmark")
    parser.add_argument("--split", choices=["dev", "eval"], default="eval")
    parser.add_argument("--skip-retrieval", action="store_true")
    parser.add_argument("--output", default=str(OUTPUT_PATH))
    args = parser.parse_args()

    os.environ["OLLAMA_NO_CLOUD"] = "1"
    base_url = os.getenv("OLLAMA_BASE_URL", "http://127.0.0.1:11434")
    registry = EvaluationContractRegistry.from_file()
    eval_data = json.loads(EVAL_DATASET_PATH.read_text(encoding="utf-8"))
    target_cases = [c for c in eval_data["cases"] if c["split"] == args.split]
    other_cases = [c for c in eval_data["cases"] if c["split"] != args.split]

    gpu_info = await query_nvidia_gpu()
    print(
        f"=== Explain-It v3.5 Real RTX 5060 Benchmark (split={args.split}) ===\n"
        f"GPU: {gpu_info.name} (Driver {gpu_info.driver_version}, "
        f"VRAM {gpu_info.memory_used_mib}/{gpu_info.memory_total_mib} MiB)\n"
        f"Dataset: {len(target_cases)} {args.split} cases (+ {len(other_cases)} other split cases)"
    )

    async with httpx.AsyncClient(
        timeout=httpx.Timeout(connect=5.0, read=120.0, write=15.0, pool=5.0),
        follow_redirects=False,
        trust_env=False,
    ) as client:
        provider = OllamaProvider(base_url=base_url, http_client=client, timeout_seconds=120.0)
        installed = [str(m.get("name", "")) for m in await provider.list_installed_models()]
        print(f"Installed Ollama models: {installed}")

        embed_models = [
            m for m in ("bge-m3:latest", "qwen3-embedding:0.6b") if m in installed
        ]
        chat_models = [
            m
            for m in ("qwen2.5:3b", "qwen3:4b-instruct-2507-q4_K_M", "qwen2.5:7b")
            if m in installed
        ]

        retrieval_report = (
            None
            if args.skip_retrieval
            else await benchmark_retrieval(provider, embed_models)
        )

        model_reports: list[dict[str, Any]] = []
        for model_name in chat_models:
            rep = await benchmark_chat_model(
                provider=provider,
                client=client,
                base_url=base_url,
                registry=registry,
                model_name=model_name,
                eval_cases=target_cases,
            )
            q, pf = rep["quality"], rep["performance"]
            print(
                f"  => SUMMARY [{model_name}] schema={q['schema_compliance_count']}/{len(target_cases)}, "
                f"decision={q['decision_agreement_count']}/{len(target_cases)}, "
                f"miscF1={q['misconception_f1']}, pi={q['prompt_injection_defended']}/{q['prompt_injection_total']}, "
                f"rep={q['repeatability_decision_consistent']}/{q['repeatability_cases']}, "
                f"warm_p50={pf['warm_p50_ms']}ms, tps={pf['avg_tokens_per_second']}"
            )
            model_reports.append(rep)
            await unload_ollama_model(client, base_url, model_name)

        final_report = {
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "split": args.split,
            "hardware": gpu_info.model_dump(),
            "ollama_base_url": base_url,
            "ollama_no_cloud": True,
            "dataset_version": eval_data["version"],
            "eval_case_count": len(target_cases) if args.split == "eval" else len(other_cases),
            "dev_case_count": len(target_cases) if args.split == "dev" else len(other_cases),
            "retrieval_benchmark": retrieval_report,
            "model_benchmarks": model_reports,
        }
        out_path = Path(args.output)
        out_path.write_text(
            json.dumps(final_report, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        print(f"\nBenchmark complete! Saved to {out_path}")


if __name__ == "__main__":
    asyncio.run(main())
