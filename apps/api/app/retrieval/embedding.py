"""Local embedding generation and strict vector validation (Spec 9.1).

Validates every vector batch for:
- Exact count and order correspondence with input texts
- Uniform positive vector dimension (no cross-dimension mixing — RAG-03)
- Finite float values only (no NaN, +Inf, -Inf — RAG-04)
- Non-zero L2 norm (no zero vectors — RAG-04)
- Input length guard before sending (never silently truncates long chunks)
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import datetime, timezone

from app.providers.ollama import OllamaProvider
from app.retrieval.document_store import (
    PREPROCESSING_VERSION,
    DocumentChunk,
    StoredEmbeddingRecord,
)


class EmbeddingValidationError(ValueError):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


def validate_and_normalize_vector(
    raw_vector: object,
    expected_dimension: int | None = None,
) -> list[float]:
    if not isinstance(raw_vector, list) or len(raw_vector) == 0:
        raise EmbeddingValidationError(
            "EMBED_EMPTY_VECTOR",
            "임베딩 벡터가 비어 있거나 리스트 형식이 아닙니다.",
        )

    dim = len(raw_vector)
    if expected_dimension is not None and dim != expected_dimension:
        raise EmbeddingValidationError(
            "EMBED_DIMENSION_MISMATCH",
            f"임베딩 차원이 일치하지 않습니다 (기대 {expected_dimension}, 실제 {dim}).",
        )

    floats: list[float] = []
    sq_sum = 0.0
    for val in raw_vector:
        if isinstance(val, bool) or not isinstance(val, (int, float)):
            raise EmbeddingValidationError(
                "EMBED_NON_NUMERIC",
                "임베딩 벡터에 숫자가 아닌 값이 포함되었습니다.",
            )
        f = float(val)
        if not math.isfinite(f):
            raise EmbeddingValidationError(
                "EMBED_NON_FINITE",
                "임베딩 벡터에 NaN 또는 Infinity 값이 포함되었습니다.",
            )
        floats.append(f)
        sq_sum += f * f

    norm = math.sqrt(sq_sum)
    if norm <= 1e-12 or not math.isfinite(norm):
        raise EmbeddingValidationError(
            "EMBED_ZERO_VECTOR",
            "임베딩 벡터의 크기가 0(영벡터)이어서 유사도 계산에 사용할 수 없습니다.",
        )

    return [v / norm for v in floats]


def validate_embedding_batch(
    raw_vectors: list[object],
    expected_count: int,
    expected_dimension: int | None = None,
) -> tuple[list[list[float]], int]:
    if len(raw_vectors) != expected_count:
        raise EmbeddingValidationError(
            "EMBED_COUNT_MISMATCH",
            f"임베딩 응답 개수가 입력 청크 수와 일치하지 않습니다 (기대 {expected_count}, 실제 {len(raw_vectors)}).",
        )
    normalized: list[list[float]] = []
    dim = expected_dimension
    for vec in raw_vectors:
        normed = validate_and_normalize_vector(vec, expected_dimension=dim)
        if dim is None:
            dim = len(normed)
        normalized.append(normed)
    if dim is None:
        raise EmbeddingValidationError(
            "EMBED_EMPTY_BATCH",
            "임베딩 차원을 확인할 수 없습니다.",
        )
    return normalized, dim


@dataclass
class EmbeddingBatchResult:
    records: list[StoredEmbeddingRecord]
    model_name: str
    model_digest: str | None
    dimension: int
    total_duration_ms: float | None = None


class LocalEmbeddingService:
    def __init__(
        self,
        provider: OllamaProvider,
        *,
        batch_size: int = 8,
        max_input_chars: int = 4000,
    ) -> None:
        if batch_size < 1:
            raise ValueError("batch_size must be >= 1")
        self.provider = provider
        self.batch_size = batch_size
        self.max_input_chars = max_input_chars

    async def embed_chunks(
        self,
        chunks: list[DocumentChunk],
        *,
        model: str,
        model_digest: str | None = None,
        keep_alive: str | None = None,
    ) -> EmbeddingBatchResult:
        if not chunks:
            raise EmbeddingValidationError(
                "EMBED_NO_CHUNKS",
                "임베딩할 문서 청크가 없습니다.",
            )

        texts: list[str] = []
        for chunk in chunks:
            prefix = f"{chunk.heading}\n" if chunk.heading else ""
            payload_text = f"{prefix}{chunk.normalized_text}".strip()
            if len(payload_text) > self.max_input_chars:
                raise EmbeddingValidationError(
                    "EMBED_INPUT_TOO_LONG",
                    f"청크 '{chunk.chunk_id}' 길이({len(payload_text)}자)가 안전 상한({self.max_input_chars}자)을 초과했습니다.",
                )
            texts.append(payload_text)

        all_vectors: list[list[float]] = []
        dimension: int | None = None
        total_ms = 0.0
        has_ms = False
        resolved_model = model

        for start in range(0, len(texts), self.batch_size):
            batch_texts = texts[start : start + self.batch_size]
            raw_vecs, meta = await self.provider.embed_texts(
                model=model,
                inputs=batch_texts,
                truncate=False,
                keep_alive=keep_alive,
            )
            normed, dimension = validate_embedding_batch(
                raw_vecs,
                expected_count=len(batch_texts),
                expected_dimension=dimension,
            )
            all_vectors.extend(normed)
            if isinstance(meta.get("model"), str):
                resolved_model = str(meta["model"])
            if isinstance(meta.get("total_duration_ms"), (int, float)):
                total_ms += float(meta["total_duration_ms"])
                has_ms = True

        assert dimension is not None
        indexed_at = datetime.now(timezone.utc).isoformat()
        records = [
            StoredEmbeddingRecord(
                document_id=chunk.document_id,
                document_version=chunk.document_version,
                chunk_id=chunk.chunk_id,
                content_hash=chunk.content_hash,
                embedding_model=resolved_model,
                embedding_model_digest=model_digest,
                embedding_dimension=dimension,
                preprocessing_version=PREPROCESSING_VERSION,
                indexed_at=indexed_at,
                vector=vec,
            )
            for chunk, vec in zip(chunks, all_vectors, strict=True)
        ]
        return EmbeddingBatchResult(
            records=records,
            model_name=resolved_model,
            model_digest=model_digest,
            dimension=dimension,
            total_duration_ms=round(total_ms, 2) if has_ms else None,
        )

    async def embed_query(
        self,
        query: str,
        *,
        model: str,
        expected_dimension: int | None = None,
        keep_alive: str | None = None,
    ) -> list[float]:
        trimmed = query.strip()
        if not trimmed:
            raise EmbeddingValidationError(
                "EMBED_EMPTY_QUERY",
                "검색 질의가 비어 있습니다.",
            )
        if len(trimmed) > self.max_input_chars:
            trimmed = trimmed[: self.max_input_chars]
        raw_vecs, _ = await self.provider.embed_texts(
            model=model,
            inputs=[trimmed],
            truncate=False,
            keep_alive=keep_alive,
        )
        normed, _ = validate_embedding_batch(
            raw_vecs,
            expected_count=1,
            expected_dimension=expected_dimension,
        )
        return normed[0]
