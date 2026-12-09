"""SQLite local document chunk and embedding metadata store (Spec 8.2–8.6).

Manages:
- `documents`: per-document version, subject scope, content hash, and indexing lifecycle
  (`NOT_INDEXED | INDEXING | READY | STALE | FAILED | DELETING`)
- `chunks`: verbatim `original_text`, `normalized_text`, optional `page_number` (`None` for pasted text), `heading`
- `chunk_embeddings`: L2-normalized float32 vector blob + model name/digest/dimension/preprocessingVersion/indexedAt

Guarantees:
- Only the current active `document_version` with `index_status='READY'` is searchable.
- Concurrent deletion (`DELETING`) or version bump during indexing prevents stale vectors from overwriting active state (RAG-06, RAG-12).
- Embedding model or preprocessing version change never mixes incompatible vectors (RAG-05).
"""

from __future__ import annotations

import array
import os
import re
import sqlite3
import threading
import unicodedata
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field

IndexStatus = Literal[
    "NOT_INDEXED",
    "INDEXING",
    "READY",
    "STALE",
    "FAILED",
    "DELETING",
]

PREPROCESSING_VERSION = "norm-nfkc-v1"


def normalize_text_for_search(text: str) -> str:
    """Normalizes text for keyword/embedding indexing without mutating `original_text`."""
    nfkc = unicodedata.normalize("NFKC", text)
    # Collapse horizontal whitespace while keeping paragraph breaks readable
    lines = [re.sub(r"[ \t]+", " ", line).strip() for line in nfkc.splitlines()]
    return "\n".join(line for line in lines if line)


class DocumentChunk(BaseModel):
    chunk_id: str = Field(min_length=1, max_length=160)
    document_id: str = Field(min_length=1, max_length=120)
    document_version: int = Field(ge=1)
    content_hash: str = Field(min_length=1, max_length=128)
    subject_id: str = Field(min_length=1, max_length=120)
    page_number: int | None = Field(default=None, ge=1)
    heading: str | None = Field(default=None, max_length=300)
    original_text: str = Field(min_length=1)
    normalized_text: str = Field(min_length=1)


class StoredEmbeddingRecord(BaseModel):
    document_id: str
    document_version: int
    chunk_id: str
    content_hash: str
    embedding_model: str
    embedding_model_digest: str | None = None
    embedding_dimension: int
    preprocessing_version: str
    indexed_at: str
    vector: list[float]


class IndexedDocumentStatus(BaseModel):
    document_id: str
    subject_id: str
    title: str
    document_version: int
    content_hash: str
    index_status: IndexStatus
    total_chunks: int
    indexed_chunks: int
    embedding_model: str | None = None
    embedding_model_digest: str | None = None
    embedding_dimension: int | None = None
    preprocessing_version: str | None = None
    error_message: str | None = None
    updated_at: str


def default_rag_db_path() -> Path:
    override = os.environ.get("LOCAL_RAG_DB_PATH", "").strip()
    if override:
        return Path(override)
    return Path(__file__).resolve().parents[2] / "data" / "explain_it_local.sqlite3"


def pack_vector_f32(vector: list[float]) -> bytes:
    arr = array.array("f", vector)
    return arr.tobytes()


def unpack_vector_f32(blob: bytes) -> list[float]:
    arr = array.array("f")
    arr.frombytes(blob)
    return list(arr)


def split_long_chunk_text(
    text: str,
    max_chars: int = 1800,
    overlap_chars: int = 200,
) -> list[str]:
    """Deterministically splits chunks exceeding embedding character budget with paragraph/sentence awareness.

    Note: Uses character length as an explicit safe upper bound, NOT claimed as exact tokenizer token count (Spec 8.2).
    """
    cleaned = text.strip()
    if len(cleaned) <= max_chars:
        return [cleaned] if cleaned else []

    parts: list[str] = []
    start = 0
    n = len(cleaned)
    while start < n:
        end = min(start + max_chars, n)
        if end < n:
            # Prefer breaking on newline or sentence boundary within the last 30% of window
            min_break = start + int(max_chars * 0.7)
            cut = cleaned.rfind("\n", min_break, end)
            if cut == -1:
                cut = cleaned.rfind(". ", min_break, end)
                if cut != -1:
                    cut += 1
            if cut == -1:
                cut = cleaned.rfind(" ", min_break, end)
            if cut > start:
                end = cut
        piece = cleaned[start:end].strip()
        if piece:
            parts.append(piece)
        if end >= n:
            break
        start = max(end - overlap_chars, start + 1)
    return parts


class LocalDocumentStore:
    """Thread-safe SQLite store for local RAG chunks, embedding indices, and lifecycle states."""

    def __init__(self, db_path: str | Path | None = None) -> None:
        self._is_memory = str(db_path) == ":memory:"
        self.db_path = (
            ":memory:"
            if self._is_memory
            else str(Path(db_path) if db_path is not None else default_rag_db_path())
        )
        if not self._is_memory:
            Path(self.db_path).parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._conn = sqlite3.connect(self.db_path, check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        self._init_schema()

    def _init_schema(self) -> None:
        with self._lock:
            self._conn.executescript(
                """
                PRAGMA journal_mode=WAL;
                PRAGMA foreign_keys=ON;

                CREATE TABLE IF NOT EXISTS documents (
                    document_id TEXT PRIMARY KEY,
                    subject_id TEXT NOT NULL,
                    title TEXT NOT NULL,
                    document_version INTEGER NOT NULL,
                    content_hash TEXT NOT NULL,
                    index_status TEXT NOT NULL,
                    total_chunks INTEGER NOT NULL DEFAULT 0,
                    indexed_chunks INTEGER NOT NULL DEFAULT 0,
                    embedding_model TEXT,
                    embedding_model_digest TEXT,
                    embedding_dimension INTEGER,
                    preprocessing_version TEXT,
                    error_message TEXT,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS chunks (
                    chunk_id TEXT NOT NULL,
                    document_id TEXT NOT NULL,
                    document_version INTEGER NOT NULL,
                    content_hash TEXT NOT NULL,
                    subject_id TEXT NOT NULL,
                    page_number INTEGER,
                    heading TEXT,
                    original_text TEXT NOT NULL,
                    normalized_text TEXT NOT NULL,
                    PRIMARY KEY (document_id, document_version, chunk_id)
                );

                CREATE INDEX IF NOT EXISTS idx_chunks_scope
                    ON chunks (subject_id, document_id, document_version);

                CREATE TABLE IF NOT EXISTS chunk_embeddings (
                    document_id TEXT NOT NULL,
                    document_version INTEGER NOT NULL,
                    chunk_id TEXT NOT NULL,
                    content_hash TEXT NOT NULL,
                    embedding_model TEXT NOT NULL,
                    embedding_model_digest TEXT,
                    embedding_dimension INTEGER NOT NULL,
                    preprocessing_version TEXT NOT NULL,
                    indexed_at TEXT NOT NULL,
                    vector_blob BLOB NOT NULL,
                    PRIMARY KEY (document_id, document_version, chunk_id, embedding_model, preprocessing_version)
                );

                CREATE INDEX IF NOT EXISTS idx_embeddings_model
                    ON chunk_embeddings (document_id, document_version, embedding_model, preprocessing_version);
                """
            )
            self._conn.commit()

    def close(self) -> None:
        with self._lock:
            self._conn.close()

    def _now(self) -> str:
        return datetime.now(timezone.utc).isoformat()

    def begin_indexing(
        self,
        *,
        document_id: str,
        subject_id: str,
        title: str,
        document_version: int,
        content_hash: str,
        chunks: list[DocumentChunk],
        embedding_model: str | None = None,
    ) -> IndexedDocumentStatus:
        """Registers document chunks for a version and marks index status `INDEXING`."""
        now = self._now()
        with self._lock:
            cur = self._conn.cursor()
            existing = cur.execute(
                "SELECT document_version, index_status FROM documents WHERE document_id = ?",
                (document_id,),
            ).fetchone()
            if existing is not None:
                if existing["index_status"] == "DELETING":
                    raise ValueError(
                        f"Document '{document_id}' is currently being deleted."
                    )
                if document_version < int(existing["document_version"]):
                    raise ValueError(
                        f"Cannot index older document version {document_version} "
                        f"(current version is {existing['document_version']})."
                    )

            cur.execute(
                """
                INSERT INTO documents (
                    document_id, subject_id, title, document_version, content_hash,
                    index_status, total_chunks, indexed_chunks, embedding_model,
                    preprocessing_version, error_message, updated_at
                )
                VALUES (?, ?, ?, ?, ?, 'INDEXING', ?, 0, ?, ?, NULL, ?)
                ON CONFLICT(document_id) DO UPDATE SET
                    subject_id = excluded.subject_id,
                    title = excluded.title,
                    document_version = excluded.document_version,
                    content_hash = excluded.content_hash,
                    index_status = 'INDEXING',
                    total_chunks = excluded.total_chunks,
                    indexed_chunks = 0,
                    embedding_model = excluded.embedding_model,
                    preprocessing_version = excluded.preprocessing_version,
                    error_message = NULL,
                    updated_at = excluded.updated_at
                """,
                (
                    document_id,
                    subject_id,
                    title,
                    document_version,
                    content_hash,
                    len(chunks),
                    embedding_model,
                    PREPROCESSING_VERSION,
                    now,
                ),
            )

            # Replace chunks for this specific version only; keep older versions isolated until cleanup
            cur.execute(
                "DELETE FROM chunks WHERE document_id = ? AND document_version = ?",
                (document_id, document_version),
            )
            cur.executemany(
                """
                INSERT INTO chunks (
                    chunk_id, document_id, document_version, content_hash,
                    subject_id, page_number, heading, original_text, normalized_text
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                [
                    (
                        c.chunk_id,
                        c.document_id,
                        c.document_version,
                        c.content_hash,
                        c.subject_id,
                        c.page_number,
                        c.heading,
                        c.original_text,
                        c.normalized_text,
                    )
                    for c in chunks
                ],
            )
            self._conn.commit()
            return self.get_document_status(document_id)  # type: ignore[return-value]

    def complete_indexing(
        self,
        *,
        document_id: str,
        document_version: int,
        embeddings: list[StoredEmbeddingRecord],
        embedding_model: str | None,
        embedding_model_digest: str | None,
        embedding_dimension: int | None,
    ) -> IndexedDocumentStatus | None:
        """Commits vectors ONLY if document still exists, is not DELETING, and version matches (RAG-06, RAG-12)."""
        now = self._now()
        with self._lock:
            cur = self._conn.cursor()
            row = cur.execute(
                "SELECT document_version, index_status FROM documents WHERE document_id = ?",
                (document_id,),
            ).fetchone()
            if row is None or row["index_status"] == "DELETING":
                return None
            if int(row["document_version"]) != document_version:
                # Document was superseded by a newer version while indexing — discard stale vectors!
                return None

            if embeddings:
                cur.executemany(
                    """
                    INSERT OR REPLACE INTO chunk_embeddings (
                        document_id, document_version, chunk_id, content_hash,
                        embedding_model, embedding_model_digest, embedding_dimension,
                        preprocessing_version, indexed_at, vector_blob
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    [
                        (
                            e.document_id,
                            e.document_version,
                            e.chunk_id,
                            e.content_hash,
                            e.embedding_model,
                            e.embedding_model_digest,
                            e.embedding_dimension,
                            e.preprocessing_version,
                            e.indexed_at,
                            pack_vector_f32(e.vector),
                        )
                        for e in embeddings
                    ],
                )

            # Remove obsolete older versions now that the new version is READY
            cur.execute(
                "DELETE FROM chunks WHERE document_id = ? AND document_version < ?",
                (document_id, document_version),
            )
            cur.execute(
                "DELETE FROM chunk_embeddings WHERE document_id = ? AND document_version < ?",
                (document_id, document_version),
            )

            cur.execute(
                """
                UPDATE documents
                SET index_status = 'READY',
                    indexed_chunks = ?,
                    embedding_model = ?,
                    embedding_model_digest = ?,
                    embedding_dimension = ?,
                    preprocessing_version = ?,
                    error_message = NULL,
                    updated_at = ?
                WHERE document_id = ? AND document_version = ?
                """,
                (
                    len(embeddings),
                    embedding_model,
                    embedding_model_digest,
                    embedding_dimension,
                    PREPROCESSING_VERSION,
                    now,
                    document_id,
                    document_version,
                ),
            )
            self._conn.commit()
            return self.get_document_status(document_id)

    def mark_indexing_failed(
        self,
        *,
        document_id: str,
        document_version: int,
        error_message: str,
    ) -> IndexedDocumentStatus | None:
        now = self._now()
        with self._lock:
            cur = self._conn.cursor()
            row = cur.execute(
                "SELECT document_version, index_status FROM documents WHERE document_id = ?",
                (document_id,),
            ).fetchone()
            if row is None or row["index_status"] == "DELETING":
                return None
            if int(row["document_version"]) != document_version:
                return None
            cur.execute(
                """
                UPDATE documents
                SET index_status = 'FAILED',
                    error_message = ?,
                    updated_at = ?
                WHERE document_id = ? AND document_version = ?
                """,
                (error_message[:400], now, document_id, document_version),
            )
            self._conn.commit()
            return self.get_document_status(document_id)

    def mark_stale_if_model_changed(
        self,
        active_embedding_model: str,
        active_preprocessing_version: str = PREPROCESSING_VERSION,
        *,
        active_embedding_digest: str | None = None,
        active_embedding_dimension: int | None = None,
    ) -> list[str]:
        """Marks READY documents STALE when active embedding model, digest, dimension, or preprocessing changed (RAG-05 / P1-04)."""
        now = self._now()
        with self._lock:
            cur = self._conn.cursor()
            rows = cur.execute(
                """
                SELECT document_id, embedding_model, embedding_model_digest,
                       embedding_dimension, preprocessing_version
                FROM documents
                WHERE index_status = 'READY'
                  AND embedding_model IS NOT NULL
                """,
            ).fetchall()
            stale_ids: list[str] = []
            for r in rows:
                model_mismatch = str(r["embedding_model"]) != active_embedding_model
                prep_mismatch = str(r["preprocessing_version"] or "") != active_preprocessing_version
                digest_mismatch = bool(
                    active_embedding_digest
                    and r["embedding_model_digest"]
                    and str(r["embedding_model_digest"]) != active_embedding_digest
                )
                dim_mismatch = bool(
                    active_embedding_dimension is not None
                    and r["embedding_dimension"] is not None
                    and int(r["embedding_dimension"]) != active_embedding_dimension
                )
                if model_mismatch or prep_mismatch or digest_mismatch or dim_mismatch:
                    stale_ids.append(str(r["document_id"]))
            if stale_ids:
                cur.executemany(
                    "UPDATE documents SET index_status = 'STALE', updated_at = ? WHERE document_id = ?",
                    [(now, doc_id) for doc_id in stale_ids],
                )
                self._conn.commit()
            return stale_ids

    def delete_document(self, document_id: str) -> bool:
        """Marks DELETING then removes chunks, embeddings, and document record atomically (RAG-06)."""
        now = self._now()
        with self._lock:
            cur = self._conn.cursor()
            existing = cur.execute(
                "SELECT document_id FROM documents WHERE document_id = ?",
                (document_id,),
            ).fetchone()
            if existing is None:
                return False
            cur.execute(
                "UPDATE documents SET index_status = 'DELETING', updated_at = ? WHERE document_id = ?",
                (now, document_id),
            )
            cur.execute("DELETE FROM chunk_embeddings WHERE document_id = ?", (document_id,))
            cur.execute("DELETE FROM chunks WHERE document_id = ?", (document_id,))
            cur.execute("DELETE FROM documents WHERE document_id = ?", (document_id,))
            self._conn.commit()
            return True

    def get_document_status(self, document_id: str) -> IndexedDocumentStatus | None:
        with self._lock:
            row = self._conn.execute(
                "SELECT * FROM documents WHERE document_id = ?",
                (document_id,),
            ).fetchone()
            if row is None:
                return None
            return IndexedDocumentStatus(**dict(row))

    def list_documents(self, subject_id: str | None = None) -> list[IndexedDocumentStatus]:
        with self._lock:
            if subject_id:
                rows = self._conn.execute(
                    "SELECT * FROM documents WHERE subject_id = ? ORDER BY updated_at DESC",
                    (subject_id,),
                ).fetchall()
            else:
                rows = self._conn.execute(
                    "SELECT * FROM documents ORDER BY updated_at DESC"
                ).fetchall()
            return [IndexedDocumentStatus(**dict(r)) for r in rows]

    def get_active_chunks(
        self,
        *,
        subject_id: str | None = None,
        document_ids: list[str] | None = None,
        require_ready: bool = True,
    ) -> list[DocumentChunk]:
        """Loads chunks strictly for active document versions matching server-approved scope (RAG-06, RAG-07)."""
        clauses = ["c.document_version = d.document_version"]
        params: list[object] = []
        if require_ready:
            clauses.append("d.index_status = 'READY'")
        else:
            clauses.append("d.index_status != 'DELETING'")
        if subject_id is not None:
            clauses.append("d.subject_id = ?")
            params.append(subject_id)
        if document_ids is not None:
            if len(document_ids) == 0:
                return []
            placeholders = ",".join("?" for _ in document_ids)
            clauses.append(f"d.document_id IN ({placeholders})")
            params.extend(document_ids)

        sql = f"""
            SELECT c.chunk_id, c.document_id, c.document_version, c.content_hash,
                   c.subject_id, c.page_number, c.heading, c.original_text, c.normalized_text
            FROM chunks c
            INNER JOIN documents d ON c.document_id = d.document_id
            WHERE {' AND '.join(clauses)}
            ORDER BY c.document_id ASC, COALESCE(c.page_number, 0) ASC, c.chunk_id ASC
        """
        with self._lock:
            rows = self._conn.execute(sql, params).fetchall()
            return [DocumentChunk(**dict(r)) for r in rows]

    def get_chunks_by_ids(
        self,
        chunk_ids: list[str],
        *,
        subject_id: str | None = None,
        document_ids: list[str] | None = None,
    ) -> list[DocumentChunk]:
        if not chunk_ids:
            return []
        placeholders = ",".join("?" for _ in chunk_ids)
        clauses = [
            "c.document_version = d.document_version",
            "d.index_status != 'DELETING'",
            f"c.chunk_id IN ({placeholders})",
        ]
        params: list[object] = list(chunk_ids)
        if subject_id is not None:
            clauses.append("d.subject_id = ?")
            params.append(subject_id)
        if document_ids is not None:
            if len(document_ids) == 0:
                return []
            d_ph = ",".join("?" for _ in document_ids)
            clauses.append(f"d.document_id IN ({d_ph})")
            params.extend(document_ids)

        sql = f"""
            SELECT c.chunk_id, c.document_id, c.document_version, c.content_hash,
                   c.subject_id, c.page_number, c.heading, c.original_text, c.normalized_text
            FROM chunks c
            INNER JOIN documents d ON c.document_id = d.document_id
            WHERE {' AND '.join(clauses)}
        """
        with self._lock:
            rows = self._conn.execute(sql, params).fetchall()
            return [DocumentChunk(**dict(r)) for r in rows]

    def get_active_embeddings(
        self,
        *,
        embedding_model: str,
        preprocessing_version: str = PREPROCESSING_VERSION,
        subject_id: str | None = None,
        document_ids: list[str] | None = None,
    ) -> list[StoredEmbeddingRecord]:
        """Returns vectors strictly matching active document version, model, and preprocessing version (RAG-05, RAG-07)."""
        clauses = [
            "e.document_version = d.document_version",
            "d.index_status = 'READY'",
            "e.embedding_model = ?",
            "e.preprocessing_version = ?",
        ]
        params: list[object] = [embedding_model, preprocessing_version]
        if subject_id is not None:
            clauses.append("d.subject_id = ?")
            params.append(subject_id)
        if document_ids is not None:
            if len(document_ids) == 0:
                return []
            placeholders = ",".join("?" for _ in document_ids)
            clauses.append(f"d.document_id IN ({placeholders})")
            params.extend(document_ids)

        sql = f"""
            SELECT e.document_id, e.document_version, e.chunk_id, e.content_hash,
                   e.embedding_model, e.embedding_model_digest, e.embedding_dimension,
                   e.preprocessing_version, e.indexed_at, e.vector_blob
            FROM chunk_embeddings e
            INNER JOIN documents d ON e.document_id = d.document_id
            WHERE {' AND '.join(clauses)}
            ORDER BY e.document_id ASC, e.chunk_id ASC
        """
        with self._lock:
            rows = self._conn.execute(sql, params).fetchall()
            return [
                StoredEmbeddingRecord(
                    document_id=str(r["document_id"]),
                    document_version=int(r["document_version"]),
                    chunk_id=str(r["chunk_id"]),
                    content_hash=str(r["content_hash"]),
                    embedding_model=str(r["embedding_model"]),
                    embedding_model_digest=r["embedding_model_digest"],
                    embedding_dimension=int(r["embedding_dimension"]),
                    preprocessing_version=str(r["preprocessing_version"]),
                    indexed_at=str(r["indexed_at"]),
                    vector=unpack_vector_f32(r["vector_blob"]),
                )
                for r in rows
            ]
