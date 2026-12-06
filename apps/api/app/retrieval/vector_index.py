"""Cosine similarity vector search with automatic optional NumPy acceleration (Spec 8.5 & 9.3).

Note: Vector cosine similarity is a retrieval relevance signal ONLY and is NEVER used as
student correctness or mastery score (Spec 9.3).
"""

from __future__ import annotations

import math

from app.retrieval.document_store import StoredEmbeddingRecord
from app.retrieval.embedding import validate_and_normalize_vector
from app.retrieval.keyword_search import RankedChunkScore

try:
    import numpy as _np  # type: ignore[import-not-found]
except ImportError:
    _np = None


def cosine_similarity(q: list[float], d: list[float]) -> float:
    """Computes cosine(q, d) = (q · d) / (||q|| * ||d||) strictly checking equal dimensions."""
    if len(q) != len(d) or len(q) == 0:
        raise ValueError(
            f"Vector dimension mismatch: query={len(q)}, doc={len(d)}"
        )
    if _np is not None:
        qa = _np.asarray(q, dtype=_np.float64)
        da = _np.asarray(d, dtype=_np.float64)
        qn = float(_np.linalg.norm(qa))
        dn = float(_np.linalg.norm(da))
        if qn <= 1e-12 or dn <= 1e-12:
            return 0.0
        val = float(_np.dot(qa, da) / (qn * dn))
        return val if math.isfinite(val) else 0.0

    dot = 0.0
    q_sq = 0.0
    d_sq = 0.0
    for a, b in zip(q, d, strict=True):
        dot += a * b
        q_sq += a * a
        d_sq += b * b
    denom = math.sqrt(q_sq) * math.sqrt(d_sq)
    if denom <= 1e-12 or not math.isfinite(denom):
        return 0.0
    val = dot / denom
    return val if math.isfinite(val) else 0.0


def vector_search(
    query_vector: list[float],
    embeddings: list[StoredEmbeddingRecord],
    *,
    top_k: int = 20,
) -> list[RankedChunkScore]:
    """Ranks stored chunk embeddings by exact cosine similarity with deterministic tie-breaking."""
    if not embeddings or top_k <= 0:
        return []

    norm_q = validate_and_normalize_vector(query_vector)
    expected_dim = len(norm_q)

    scored: list[RankedChunkScore] = []
    for rec in embeddings:
        if rec.embedding_dimension != expected_dim or len(rec.vector) != expected_dim:
            raise ValueError(
                f"Stored embedding dimension mismatch for chunk '{rec.chunk_id}': "
                f"expected {expected_dim}, got {len(rec.vector)}"
            )
        sim = cosine_similarity(norm_q, rec.vector)
        scored.append(RankedChunkScore(chunk_id=rec.chunk_id, score=round(sim, 6)))

    scored.sort(key=lambda item: (-item.score, item.chunk_id))
    return scored[:top_k]
