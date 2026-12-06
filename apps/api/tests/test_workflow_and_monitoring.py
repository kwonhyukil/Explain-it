"""Tests for GPU monitoring, Ollama status, workflow events, and run cancellation (MON-01 ~ MON-07)."""

from __future__ import annotations

import asyncio
import pytest
from fastapi.testclient import TestClient

from app.main import app, local_services
from app.monitoring.gpu import (
    compute_vram_usage_percent,
    parse_nvidia_smi_csv_line,
    query_nvidia_gpu,
)
from app.workflow.events import RunEventStore


@pytest.mark.anyio
async def test_mon01_nvidia_smi_missing_degrades_gracefully(monkeypatch):
    monkeypatch.setattr("app.monitoring.gpu.shutil.which", lambda _name: None)
    snap = await query_nvidia_gpu()
    assert snap.available is False
    assert snap.error_code == "NVIDIA_SMI_NOT_FOUND"


@pytest.mark.anyio
async def test_mon02_gpu_query_timeout_kills_process_and_degrades(monkeypatch):
    monkeypatch.setattr("app.monitoring.gpu.shutil.which", lambda _name: "nvidia-smi")

    class HangingProc:
        returncode = None
        killed = False

        async def communicate(self):
            if not self.killed:
                await asyncio.sleep(5.0)
            return b"", b""

        def kill(self):
            self.killed = True

    proc = HangingProc()

    async def fake_exec(*_args, **_kwargs):
        return proc

    monkeypatch.setattr("app.monitoring.gpu.asyncio.create_subprocess_exec", fake_exec)
    snap = await query_nvidia_gpu(timeout_seconds=0.05)
    assert snap.available is False
    assert snap.error_code == "NVIDIA_SMI_TIMEOUT"
    assert proc.killed is True


def test_mon03_mon04_unsupported_fields_na_and_vram_percent_calculation():
    # Unsupported power draw & temp reported as [N/A] / [Not Supported]
    snap = parse_nvidia_smi_csv_line(
        "NVIDIA GeForce RTX 5060, 596.71, 15, 8151, 2048, [N/A], [Not Supported], [N/A]"
    )
    assert snap.available is True
    assert snap.name == "NVIDIA GeForce RTX 5060"
    assert snap.memory_total_mib == 8151.0
    assert snap.memory_used_mib == 2048.0
    # Computed fallback free VRAM & exact VRAM usage percentage
    assert snap.memory_free_mib == 6103.0
    assert snap.vram_usage_percent == round((2048.0 / 8151.0) * 100.0, 2)
    assert snap.temperature_c is None
    assert snap.power_draw_w is None
    assert compute_vram_usage_percent(4000, 8000) == 50.0
    assert compute_vram_usage_percent(100, 0) is None


def test_mon06_mon07_run_cancellation_and_event_isolation():
    store = RunEventStore()
    r1 = store.create_run("run-alpha")
    r2 = store.create_run("run-beta")

    r1.emit("validate_request", "running")
    r1.emit("validate_request", "completed", summary="ok")
    r2.emit("validate_request", "running")

    # MON-07: Strict runId isolation + monotonic after_sequence filtering
    _, r1_events = store.get_events("run-alpha")
    _, r2_events = store.get_events("run-beta")
    assert all(e.runId == "run-alpha" for e in r1_events)
    assert all(e.runId == "run-beta" for e in r2_events)
    assert [e.sequence for e in r1_events] == [1, 2]
    _, r1_after = store.get_events("run-alpha", after_sequence=1)
    assert [e.sequence for e in r1_after] == [2]

    # MON-06: Cancel active run records cancelled event and marks finished
    cancel_res = store.cancel_run("run-beta")
    assert cancel_res["found"] is True
    assert cancel_res["already_finished"] is False
    assert r2.cancelled is True
    assert r2.finished is True
    assert r2.events[-1].status == "cancelled"

    # Cancelling an already finished run reports already_finished cleanly
    second_cancel = store.cancel_run("run-beta")
    assert second_cancel["already_finished"] is True
    assert second_cancel["backend_cancelled"] is False


def test_system_gpu_and_run_events_endpoints():
    local_services.run_store.reset()
    r = local_services.run_store.create_run("run-ep-1")
    r.emit("validate_request", "completed", summary="검증 완료")
    r.finished = True

    with TestClient(app) as tc:
        ev_res = tc.get("/api/v1/runs/run-ep-1/events")
        assert ev_res.status_code == 200
        assert ev_res.json()["runId"] == "run-ep-1"
        assert len(ev_res.json()["events"]) == 1

        # SSE stream terminates cleanly on finished run
        sse_res = tc.get("/api/v1/runs/run-ep-1/events?stream=true")
        assert sse_res.status_code == 200
        assert "event: stage" in sse_res.text
        assert "event: done" in sse_res.text

        gpu_res = tc.get("/api/v1/system/gpu")
        assert gpu_res.status_code == 200
        assert "gpu" in gpu_res.json()
        assert "ollama" in gpu_res.json()
        assert "system" in gpu_res.json()
