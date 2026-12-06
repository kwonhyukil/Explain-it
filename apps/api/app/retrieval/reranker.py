"""Neural Cross-Encoder Reranker boundary with honest execution mode reporting (Spec 11).

Strict rules:
- Never re-sorts keyword scores and claims to be a neural reranker.
- Never auto-downloads model weights during an evaluation request (`local_files_only=True` by default).
- Defaults to CPU execution to protect RTX 5060 8GB VRAM from OOM when Ollama is loaded on GPU.
- On unavailability or failure, reports explicit degraded mode (`hybrid_only`, `keyword_only`, `retrieval_failed`).
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from typing import Literal, Protocol

from app.retrieval.document_store import DocumentChunk

RetrievalExecutionMode = Literal[
    "hybrid_reranked",
    "hybrid_only",
    "keyword_only",
    "retrieval_failed",
]

DEFAULT_RERANKER_MODEL = "BAAI/bge-reranker-v2-m3"


@dataclass(frozen=True)
class RerankCandidate:
    chunk: DocumentChunk
    hybrid_score: float
    keyword_score: float | None = None
    vector_score: float | None = None
    rerank_score: float | None = None
    matched_terms: tuple[str, ...] = ()


class CrossEncoderReranker(Protocol):
    @property
    def model_name(self) -> str: ...

    @property
    def device(self) -> str: ...

    def is_available(self) -> bool: ...

    def rerank(
        self,
        query: str,
        candidates: list[RerankCandidate],
        *,
        top_k: int = 5,
    ) -> list[RerankCandidate]: ...


class SentenceTransformerCrossEncoderReranker:
    """Real neural Cross-Encoder reranker backed by `sentence_transformers.CrossEncoder` (local files only)."""

    def __init__(
        self,
        model_name: str | None = None,
        device: str | None = None,
        local_files_only: bool = True,
    ) -> None:
        self._model_name = (
            model_name
            or os.environ.get("LOCAL_RERANKER_MODEL", DEFAULT_RERANKER_MODEL).strip()
        )
        # Default CPU to avoid 8GB VRAM contention with Ollama LLM
        self._device = (
            device or os.environ.get("LOCAL_RERANKER_DEVICE", "cpu").strip() or "cpu"
        )
        self._local_files_only = local_files_only
        self._model = None
        self._load_error: str | None = None
        self._checked = False

    @property
    def model_name(self) -> str:
        return self._model_name

    @property
    def device(self) -> str:
        return self._device

    @property
    def load_error(self) -> str | None:
        return self._load_error

    def _ensure_loaded(self) -> bool:
        if self._model is not None:
            return True
        if self._checked and self._load_error is not None:
            return False
        self._checked = True
        try:
            from sentence_transformers import CrossEncoder  # type: ignore[import-not-found]
        except ImportError:
            self._load_error = (
                "sentence-transformers 패키지가 설치되어 있지 않습니다 (hybrid_only 모드로 동작)."
            )
            return False

        try:
            self._model = CrossEncoder(
                self._model_name,
                device=self._device,
                local_files_only=self._local_files_only,
            )
            return True
        except Exception as exc:  # pragma: no cover - depends on local HF cache
            self._load_error = (
                f"로컬 Reranker 모델('{self._model_name}') 로드 실패: {type(exc).__name__}"
            )
            return False

    def is_available(self) -> bool:
        return self._ensure_loaded()

    def status_info(self) -> dict[str, object]:
        available = self.is_available()
        return {
            "enabled": True,
            "available": available,
            "model_name": self._model_name,
            "device": self._device,
            "local_files_only": self._local_files_only,
            "error": None if available else self._load_error,
        }

    def rerank(
        self,
        query: str,
        candidates: list[RerankCandidate],
        *,
        top_k: int = 5,
    ) -> list[RerankCandidate]:
        if not candidates or top_k <= 0:
            return []
        if not self._ensure_loaded() or self._model is None:
            raise RuntimeError(
                self._load_error or "Neural reranker is not available."
            )

        pairs = [(query, c.chunk.normalized_text) for c in candidates]
        raw_scores = self._model.predict(pairs)
        rescored: list[RerankCandidate] = []
        for cand, raw in zip(candidates, raw_scores, strict=True):
            score_val = float(raw)
            rescored.append(
                RerankCandidate(
                    chunk=cand.chunk,
                    hybrid_score=cand.hybrid_score,
                    keyword_score=cand.keyword_score,
                    vector_score=cand.vector_score,
                    rerank_score=round(score_val, 6),
                    matched_terms=cand.matched_terms,
                )
            )
        rescored.sort(
            key=lambda item: (
                -(item.rerank_score if item.rerank_score is not None else float("-inf")),
                item.chunk.chunk_id,
            )
        )
        return rescored[:top_k]
