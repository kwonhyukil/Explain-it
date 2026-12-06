"""Multilingual BM25 keyword search (Korean, Japanese, English technical/code identifiers — Spec 10.2)."""

from __future__ import annotations

import math
import re
import unicodedata
from collections import Counter
from dataclasses import dataclass

from app.retrieval.document_store import DocumentChunk

_KOREAN_PARTICLES = re.compile(
    r"(으로서|으로써|에서는|에서도|부터는|까지는|이라는|라는|으로|에서|부터|까지|처럼|보다|에게|한테|은|는|이|가|을|를|에|의|로|와|과|도|만)$"
)
_TOKEN_RE = re.compile(
    r"[A-Za-z][A-Za-z0-9_.\-]{1,}|[0-9]+[A-Za-z0-9_\-]*|[가-힣]{2,}|[\u3040-\u30FF\u4E00-\u9FFF]{2,}"
)
_CAMEL_SPLIT_RE = re.compile(r"([a-z0-9])([A-Z])")
_CJK_RE = re.compile(r"^[가-힣\u3040-\u30FF\u4E00-\u9FFF]+$")


def tokenize_multilingual(text: str) -> list[str]:
    """Tokenizes Korean/Japanese/English technical text for BM25 without heavy external dependencies.

    - Preserves English acronyms, code identifiers (`snake_case`, `camelCase`), and splits identifier parts.
    - Strips common Korean postpositions and adds overlapping 2-grams for compound Korean/Japanese terms.
    """
    nfkc = unicodedata.normalize("NFKC", text).strip()
    if not nfkc:
        return []

    tokens: list[str] = []
    for raw in _TOKEN_RE.findall(nfkc):
        lower = raw.lower()
        tokens.append(lower)

        # Split camelCase / snake_case / kebab-case English technical identifiers
        if any(ch.isascii() and ch.isalpha() for ch in raw):
            split_camel = _CAMEL_SPLIT_RE.sub(r"\1 \2", raw)
            parts = re.split(r"[_\-. /]+", split_camel.lower())
            if len(parts) > 1:
                for p in parts:
                    if len(p) >= 2 and p != lower:
                        tokens.append(p)
            continue

        # Korean particle stripping + CJK/Korean character 2-grams for compound word recall
        if _CJK_RE.match(raw):
            stripped = _KOREAN_PARTICLES.sub("", raw) if len(raw) >= 3 else raw
            base = stripped if len(stripped) >= 2 else raw
            if base != lower:
                tokens.append(base)
            if len(base) >= 3:
                for i in range(len(base) - 1):
                    tokens.append(base[i : i + 2])

    return tokens


@dataclass(frozen=True)
class RankedChunkScore:
    chunk_id: str
    score: float
    matched_terms: tuple[str, ...] = ()


def bm25_search(
    query: str,
    chunks: list[DocumentChunk],
    *,
    top_k: int = 20,
    k1: float = 1.5,
    b: float = 0.75,
) -> list[RankedChunkScore]:
    """Computes Okapi BM25 over active chunks with deterministic chunk_id tie-breaking."""
    if not chunks or not query.strip() or top_k <= 0:
        return []

    query_tokens = tokenize_multilingual(query)
    if not query_tokens:
        return []
    unique_query_terms = list(dict.fromkeys(query_tokens))

    doc_tokens: list[list[str]] = []
    doc_tf: list[Counter[str]] = []
    df: Counter[str] = Counter()

    for chunk in chunks:
        full = f"{chunk.heading or ''} {chunk.normalized_text}"
        toks = tokenize_multilingual(full)
        tf = Counter(toks)
        doc_tokens.append(toks)
        doc_tf.append(tf)
        for term in tf.keys():
            df[term] += 1

    n_docs = len(chunks)
    avgdl = sum(len(t) for t in doc_tokens) / max(n_docs, 1)
    if avgdl <= 0:
        return []

    scored: list[RankedChunkScore] = []
    for chunk, toks, tf in zip(chunks, doc_tokens, doc_tf, strict=True):
        dl = len(toks)
        score = 0.0
        matched: list[str] = []
        for term in unique_query_terms:
            freq = tf.get(term, 0)
            if freq <= 0:
                continue
            matched.append(term)
            # Standard Okapi BM25+ smoothed IDF (always >= 0)
            idf = math.log(1.0 + (n_docs - df[term] + 0.5) / (df[term] + 0.5))
            denom = freq + k1 * (1.0 - b + b * (dl / avgdl))
            score += idf * ((freq * (k1 + 1.0)) / denom)
        if score > 0.0:
            scored.append(
                RankedChunkScore(
                    chunk_id=chunk.chunk_id,
                    score=round(score, 6),
                    matched_terms=tuple(matched[:10]),
                )
            )

    scored.sort(key=lambda item: (-item.score, item.chunk_id))
    return scored[:top_k]
