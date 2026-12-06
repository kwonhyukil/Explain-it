"""Safe read-only NVIDIA GPU monitoring via fixed `nvidia-smi` invocation (Spec 16.2–16.7).

Security guarantees (Spec 16.5):
- Fixed allowlisted executable & arguments only (`shell=False`, zero user input).
- Bounded timeout (default 2.0s) and output byte cap (16 KB).
- Missing `nvidia-smi`, timeout, or unsupported fields degrade gracefully to `available=False` / `None`
  without ever interrupting learning flows (MON-01, MON-02, MON-03, MON-04).
"""

from __future__ import annotations

import asyncio
import shutil
from typing import Any

from pydantic import BaseModel

NVIDIA_SMI_QUERY_FIELDS = (
    "name",
    "driver_version",
    "utilization.gpu",
    "memory.total",
    "memory.used",
    "memory.free",
    "temperature.gpu",
    "power.draw",
)

MAX_SMI_OUTPUT_BYTES = 16_384


class GpuSnapshot(BaseModel):
    available: bool
    name: str | None = None
    driver_version: str | None = None
    utilization_gpu_percent: float | None = None
    memory_total_mib: float | None = None
    memory_used_mib: float | None = None
    memory_free_mib: float | None = None
    vram_usage_percent: float | None = None
    temperature_c: float | None = None
    power_draw_w: float | None = None
    note: str = (
        "시스템 전체 GPU 사용률 및 VRAM 기준입니다. Ollama 모델 단독 점유량은 running_models에서 별도 확인하세요."
    )
    error_code: str | None = None
    error_message: str | None = None


def parse_optional_float(raw: str | None) -> float | None:
    if raw is None:
        return None
    cleaned = raw.strip()
    if not cleaned:
        return None
    lower = cleaned.lower()
    if lower in {"n/a", "[n/a]", "[not supported]", "not supported", "none", "null"}:
        return None
    try:
        return float(cleaned)
    except ValueError:
        return None


def compute_vram_usage_percent(
    used_mib: float | None,
    total_mib: float | None,
) -> float | None:
    if used_mib is None or total_mib is None or total_mib <= 0 or used_mib < 0:
        return None
    return round((used_mib / total_mib) * 100.0, 2)


def parse_nvidia_smi_csv_line(line: str) -> GpuSnapshot:
    parts = [part.strip() for part in line.split(",")]
    if len(parts) < 6:
        return GpuSnapshot(
            available=False,
            error_code="GPU_PARSE_ERROR",
            error_message="nvidia-smi 출력 형식을 해석할 수 없습니다.",
        )

    def _get(idx: int) -> str | None:
        return parts[idx] if idx < len(parts) else None

    name = _get(0) or None
    driver = _get(1) or None
    util = parse_optional_float(_get(2))
    mem_total = parse_optional_float(_get(3))
    mem_used = parse_optional_float(_get(4))
    mem_free = parse_optional_float(_get(5))
    temp = parse_optional_float(_get(6))
    power = parse_optional_float(_get(7))

    if mem_free is None and mem_total is not None and mem_used is not None:
        mem_free = max(0.0, round(mem_total - mem_used, 2))

    return GpuSnapshot(
        available=True,
        name=name,
        driver_version=driver,
        utilization_gpu_percent=util,
        memory_total_mib=mem_total,
        memory_used_mib=mem_used,
        memory_free_mib=mem_free,
        vram_usage_percent=compute_vram_usage_percent(mem_used, mem_total),
        temperature_c=temp,
        power_draw_w=power,
    )


async def query_nvidia_gpu(timeout_seconds: float = 2.0) -> GpuSnapshot:
    """Queries local NVIDIA GPU via `nvidia-smi` with `shell=False` and bounded timeout."""
    exe = shutil.which("nvidia-smi")
    if not exe:
        return GpuSnapshot(
            available=False,
            error_code="NVIDIA_SMI_NOT_FOUND",
            error_message="nvidia-smi를 찾을 수 없습니다 (GPU 모니터링 비활성화; 학습 기능은 정상 동작).",
        )

    args = [
        f"--query-gpu={','.join(NVIDIA_SMI_QUERY_FIELDS)}",
        "--format=csv,noheader,nounits",
    ]
    proc: asyncio.subprocess.Process | None = None
    try:
        proc = await asyncio.create_subprocess_exec(
            exe,
            *args,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        stdout, _ = await asyncio.wait_for(
            proc.communicate(),
            timeout=timeout_seconds,
        )
    except asyncio.TimeoutError:
        if proc is not None:
            try:
                proc.kill()
                await proc.communicate()
            except Exception:
                pass
        return GpuSnapshot(
            available=False,
            error_code="NVIDIA_SMI_TIMEOUT",
            error_message="GPU 상태 조회 시간이 초과되었습니다.",
        )
    except OSError:
        return GpuSnapshot(
            available=False,
            error_code="NVIDIA_SMI_EXEC_ERROR",
            error_message="nvidia-smi 실행에 실패했습니다.",
        )

    if proc.returncode != 0:
        return GpuSnapshot(
            available=False,
            error_code="NVIDIA_SMI_FAILED",
            error_message=f"nvidia-smi가 비정상 종료되었습니다 (code={proc.returncode}).",
        )

    raw = stdout[:MAX_SMI_OUTPUT_BYTES].decode("utf-8", errors="replace").strip()
    first_line = next((ln.strip() for ln in raw.splitlines() if ln.strip()), "")
    if not first_line:
        return GpuSnapshot(
            available=False,
            error_code="GPU_EMPTY_OUTPUT",
            error_message="GPU 측정 응답이 비어 있습니다.",
        )
    return parse_nvidia_smi_csv_line(first_line)


def build_system_telemetry_payload(
    *,
    gpu: GpuSnapshot,
    ollama_status: dict[str, Any],
    runtime_metrics: dict[str, Any],
) -> dict[str, Any]:
    return {
        "gpu": gpu.model_dump(),
        "ollama": ollama_status,
        "system": runtime_metrics,
    }
