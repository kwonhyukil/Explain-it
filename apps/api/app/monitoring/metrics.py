"""In-process runtime telemetry tracker for local AI requests, indexing progress, and recent failures (Spec 16.2)."""

from __future__ import annotations

import threading
from collections import deque
from datetime import datetime, timezone
from typing import Any


class SystemMetricsTracker:
    def __init__(self, max_recent_failures: int = 10) -> None:
        self._lock = threading.RLock()
        self._active_requests = 0
        self._queued_requests = 0
        self._recent_failures: deque[dict[str, Any]] = deque(maxlen=max_recent_failures)
        self._last_run_metrics: dict[str, Any] | None = None

    def on_request_queued(self) -> None:
        with self._lock:
            self._queued_requests += 1

    def on_request_started(self, from_queue: bool = False) -> None:
        with self._lock:
            if from_queue and self._queued_requests > 0:
                self._queued_requests -= 1
            self._active_requests += 1

    def on_request_finished(self) -> None:
        with self._lock:
            if self._active_requests > 0:
                self._active_requests -= 1

    def record_failure(self, stage: str, code: str, message: str) -> None:
        with self._lock:
            self._recent_failures.appendleft(
                {
                    "stage": stage,
                    "code": code,
                    "message": message[:300],
                    "at": datetime.now(timezone.utc).isoformat(),
                }
            )

    def record_run_metrics(self, metrics: dict[str, Any]) -> None:
        with self._lock:
            self._last_run_metrics = dict(metrics)

    def snapshot(
        self,
        *,
        total_indexed_chunks: int = 0,
        indexing_documents: int = 0,
    ) -> dict[str, Any]:
        with self._lock:
            return {
                "active_ai_requests": self._active_requests,
                "queued_ai_requests": self._queued_requests,
                "indexing_documents": indexing_documents,
                "indexed_chunks_total": total_indexed_chunks,
                "recent_failures": list(self._recent_failures),
                "last_run_metrics": self._last_run_metrics,
            }

    def reset(self) -> None:
        with self._lock:
            self._active_requests = 0
            self._queued_requests = 0
            self._recent_failures.clear()
            self._last_run_metrics = None
