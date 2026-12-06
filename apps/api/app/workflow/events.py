"""Real execution workflow event store with monotonic sequencing, run isolation, and task cancellation (Spec 15).

Security & honesty guarantees:
- Events come strictly from actual backend stage execution (never fake fixed-timer animation).
- Never records private system prompts, API keys, model chain-of-thought, or raw student answers.
- Each run is isolated by `runId` with monotonically increasing `sequence` so stale events from prior runs
  cannot bleed across runs (MON-06, MON-07).
- Cancellation explicitly reports whether actual backend execution was cancelled vs already finished.
"""

from __future__ import annotations

import asyncio
import threading
import time
import uuid
from collections import deque
from datetime import datetime, timezone
from typing import Literal

from pydantic import BaseModel

EventStatus = Literal[
    "pending",
    "running",
    "completed",
    "failed",
    "skipped",
    "cancelled",
]

WORKFLOW_STAGES: tuple[tuple[str, str], ...] = (
    ("validate_request", "요청 검증"),
    ("resolve_contract", "평가 계약 확인"),
    ("resolve_material_version", "문서 버전 확인"),
    ("build_retrieval_query", "검색 질의 구성"),
    ("keyword_search", "키워드 검색 (BM25)"),
    ("vector_search", "벡터 검색"),
    ("hybrid_fusion", "Hybrid Search (RRF)"),
    ("rerank", "Reranker 재정렬"),
    ("build_context", "근거 자료 구성"),
    ("model_loading_and_extract", "로컬 LLM 후보 생성"),
    ("validate_candidate", "서버 응답 검증"),
    ("apply_policy_handover", "정책 엔진 판정 전달"),
    ("save_summary", "실행 기록 마무리"),
)


class WorkflowEvent(BaseModel):
    runId: str
    sequence: int
    stage: str
    stageLabel: str
    status: EventStatus
    startedAt: str | None = None
    finishedAt: str | None = None
    elapsedMs: float | None = None
    summary: str | None = None


class RunState:
    def __init__(self, run_id: str) -> None:
        self.run_id = run_id
        self.created_at = datetime.now(timezone.utc).isoformat()
        self.finished = False
        self.cancelled = False
        self.cancel_event = asyncio.Event()
        self.task: asyncio.Task | None = None
        self.events: list[WorkflowEvent] = []
        self._seq = 0
        self._stage_start_perf: dict[str, float] = {}
        self._stage_start_iso: dict[str, str] = {}

    def emit(
        self,
        stage: str,
        status: EventStatus,
        *,
        summary: str | None = None,
        elapsed_ms: float | None = None,
    ) -> WorkflowEvent:
        self._seq += 1
        now_iso = datetime.now(timezone.utc).isoformat()
        label = dict(WORKFLOW_STAGES).get(stage, stage)

        started_at: str | None = None
        finished_at: str | None = None
        computed_elapsed = elapsed_ms

        if status == "running":
            self._stage_start_perf[stage] = time.perf_counter()
            self._stage_start_iso[stage] = now_iso
            started_at = now_iso
        elif status in ("completed", "failed", "skipped", "cancelled"):
            started_at = self._stage_start_iso.get(stage, now_iso)
            finished_at = now_iso
            if computed_elapsed is None and stage in self._stage_start_perf:
                computed_elapsed = round(
                    (time.perf_counter() - self._stage_start_perf[stage]) * 1000.0,
                    2,
                )

        ev = WorkflowEvent(
            runId=self.run_id,
            sequence=self._seq,
            stage=stage,
            stageLabel=label,
            status=status,
            startedAt=started_at,
            finishedAt=finished_at,
            elapsedMs=computed_elapsed,
            summary=summary[:240] if summary else None,
        )
        self.events.append(ev)
        return ev


class RunEventStore:
    """Bounded in-memory store for recent local evaluation runs and active cancellation handles."""

    def __init__(self, max_runs: int = 100) -> None:
        self._lock = threading.RLock()
        self._runs: dict[str, RunState] = {}
        self._order: deque[str] = deque()
        self._max_runs = max_runs

    def create_run(self, run_id: str | None = None) -> RunState:
        rid = (run_id or f"run-{uuid.uuid4().hex[:12]}").strip()
        with self._lock:
            state = RunState(rid)
            self._runs[rid] = state
            self._order.append(rid)
            while len(self._order) > self._max_runs:
                oldest = self._order.popleft()
                old = self._runs.get(oldest)
                if old is not None and old.finished:
                    self._runs.pop(oldest, None)
            return state

    def get_run(self, run_id: str) -> RunState | None:
        with self._lock:
            return self._runs.get(run_id)

    def get_events(
        self,
        run_id: str,
        *,
        after_sequence: int = 0,
    ) -> tuple[RunState | None, list[WorkflowEvent]]:
        with self._lock:
            run = self._runs.get(run_id)
            if run is None:
                return None, []
            filtered = [e for e in run.events if e.sequence > after_sequence]
            return run, filtered

    def cancel_run(self, run_id: str) -> dict[str, object]:
        with self._lock:
            run = self._runs.get(run_id)
            if run is None:
                return {
                    "found": False,
                    "run_id": run_id,
                    "backend_cancelled": False,
                    "already_finished": False,
                    "message": "해당 실행 ID를 찾을 수 없습니다.",
                }
            if run.finished:
                return {
                    "found": True,
                    "run_id": run_id,
                    "backend_cancelled": False,
                    "already_finished": True,
                    "message": "이미 완료된 실행입니다 (화면 표시만 닫혔습니다).",
                }
            run.cancelled = True
            run.cancel_event.set()
            backend_cancelled = False
            if run.task is not None and not run.task.done():
                run.task.cancel()
                backend_cancelled = True
            run.emit(
                "save_summary",
                "cancelled",
                summary="사용자 요청으로 백엔드 로컬 AI 평가 작업을 중단했습니다.",
            )
            run.finished = True
            return {
                "found": True,
                "run_id": run_id,
                "backend_cancelled": backend_cancelled,
                "already_finished": False,
                "message": (
                    "실제 백엔드 평가 작업을 중단했습니다."
                    if backend_cancelled
                    else "취소 신호를 기록했습니다."
                ),
            }

    def reset(self) -> None:
        with self._lock:
            self._runs.clear()
            self._order.clear()
