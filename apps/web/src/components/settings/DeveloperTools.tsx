import { useEffect, useState } from "react";
import { useAppContext } from "../../appContext";
import {
  getLocalStatus,
  getSystemGpuTelemetry,
  type LocalStatusResponse,
  type SystemGpuTelemetry,
} from "../../services/LocalAIService";
import { Icon } from "../Icon";
import { Badge, Button } from "../UiPrimitives";

function formatBytesGiB(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "N/A";
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

export default function DeveloperTools() {
  const { workflowEvents } = useAppContext();
  const [polling, setPolling] = useState(false);
  const [telemetry, setTelemetry] = useState<SystemGpuTelemetry | null>(null);
  const [telemetryError, setTelemetryError] = useState<string | null>(null);
  const [status, setStatus] = useState<LocalStatusResponse | null>(null);

  const fetchSnapshot = async () => {
    try {
      const [gpuSnap, stSnap] = await Promise.all([
        getSystemGpuTelemetry(),
        getLocalStatus().catch(() => null),
      ]);
      setTelemetry(gpuSnap);
      if (stSnap) setStatus(stSnap);
      setTelemetryError(null);
    } catch (err) {
      setTelemetryError(
        err instanceof Error
          ? err.message
          : "로컬 서버에서 GPU/시스템 정보를 조회하지 못했습니다.",
      );
    }
  };

  useEffect(() => {
    void fetchSnapshot();
  }, []);

  useEffect(() => {
    if (!polling) return;
    const timer = window.setInterval(() => void fetchSnapshot(), 3000);
    return () => window.clearInterval(timer);
  }, [polling]);

  return (
    <div className="v36-page-stack">
      <section className="surface v36-card" aria-label="GPU 및 시스템 자원 모니터">
        <div className="v36-card-head">
          <div>
            <h2>GPU · VRAM · 추론 성능 모니터</h2>
            <p className="v36-subcopy">
              로컬 서버 실측값만 표시합니다. GPU가 없거나 지원하지 않는 항목은
              N/A로 표시됩니다.
            </p>
          </div>
          <div className="v36-inline-actions">
            <Badge tone={telemetry?.gpu.available ? "violet" : "slate"}>
              {telemetry?.gpu.available
                ? (telemetry.gpu.name ?? "NVIDIA GPU")
                : "GPU 미감지 / N/A"}
            </Badge>
            <Button
              kind="secondary"
              onClick={() => void fetchSnapshot()}
            >
              <Icon name="refresh" size={15} /> 새로고침
            </Button>
            <Button
              kind={polling ? "primary" : "ghost"}
              onClick={() => setPolling((prev) => !prev)}
            >
              {polling ? "실시간 갱신 중지" : "3초 자동 갱신"}
            </Button>
          </div>
        </div>

        {telemetryError && (
          <div className="pre-submit-warning stacked" role="status">
            <Icon name="alert" size={16} />
            <div className="warning-copy">
              <strong>시스템 모니터 조회 실패</strong>
              <p>{telemetryError}</p>
            </div>
          </div>
        )}

        {telemetry && (
          <>
            <div className="gpu-kpi-grid">
              <div className="gpu-kpi">
                <small>전체 시스템 VRAM</small>
                <strong>
                  {telemetry.gpu.available &&
                  telemetry.gpu.memory_used_mib != null &&
                  telemetry.gpu.memory_total_mib != null
                    ? `${Math.round(telemetry.gpu.memory_used_mib)} / ${Math.round(telemetry.gpu.memory_total_mib)} MiB`
                    : "N/A"}
                </strong>
                <span>
                  {telemetry.gpu.vram_usage_percent != null
                    ? `사용률 ${telemetry.gpu.vram_usage_percent}% · 여유 ${Math.round(telemetry.gpu.memory_free_mib ?? 0)} MiB`
                    : (telemetry.gpu.error_message ?? "측정 불가")}
                </span>
              </div>

              <div className="gpu-kpi">
                <small>GPU 사용률 / 온도 / 전력</small>
                <strong>
                  {telemetry.gpu.utilization_gpu_percent != null
                    ? `${telemetry.gpu.utilization_gpu_percent}%`
                    : "N/A"}
                </strong>
                <span>
                  온도{" "}
                  {telemetry.gpu.temperature_c != null
                    ? `${telemetry.gpu.temperature_c}°C`
                    : "N/A"}{" "}
                  · 전력{" "}
                  {telemetry.gpu.power_draw_w != null
                    ? `${telemetry.gpu.power_draw_w}W`
                    : "N/A"}
                </span>
              </div>

              <div className="gpu-kpi">
                <small>로컬 요청 · 색인 청크</small>
                <strong>
                  실행 {telemetry.system.active_ai_requests} · 대기{" "}
                  {telemetry.system.queued_ai_requests}
                </strong>
                <span>
                  색인 청크 {telemetry.system.indexed_chunks_total}개 · 진행 문서{" "}
                  {telemetry.system.indexing_documents}건
                </span>
              </div>

              <div className="gpu-kpi">
                <small>최근 추론 실측 성능</small>
                <strong>
                  {telemetry.system.last_run_metrics?.tokens_per_second != null
                    ? `${telemetry.system.last_run_metrics.tokens_per_second} tok/s`
                    : "측정 전"}
                </strong>
                <span>
                  {telemetry.system.last_run_metrics
                    ? `총 ${telemetry.system.last_run_metrics.total_ms}ms · ${telemetry.system.last_run_metrics.retrieval_mode}`
                    : "로컬 AI 평가 실행 후 실측치가 표시됩니다."}
                </span>
              </div>
            </div>

            {telemetry.gpu.note && (
              <small className="wizard-note">
                <Icon name="info" size={14} /> {telemetry.gpu.note}
              </small>
            )}

            <div className="running-models-box">
              <strong>현재 Ollama 메모리에 적재된 모델</strong>
              {telemetry.ollama.running_models.length === 0 ? (
                <p className="wizard-note">
                  현재 메모리에 적재된 모델이 없습니다.
                </p>
              ) : (
                <ul className="plan-checklist">
                  {telemetry.ollama.running_models.map((rm) => (
                    <li key={rm.name}>
                      <span>
                        <strong>{rm.name}</strong> · 모델 VRAM{" "}
                        {formatBytesGiB(rm.size_vram_bytes)} · 전체{" "}
                        {formatBytesGiB(rm.size_bytes)}
                      </span>
                      <small>ctx {rm.context_length ?? "N/A"}</small>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}

        {status && (
          <div className="v36-dev-meta-strip">
            <span>
              동시 추론 한도: <strong>{status.concurrency_limit}건</strong>
            </span>
            <span>
              OLLAMA_NO_CLOUD:{" "}
              <strong>
                {status.ollama.ollama_no_cloud_configured ? "적용됨" : "미설정"}
              </strong>
            </span>
            <span>
              색인 문서:{" "}
              <strong>
                {status.indexed_documents}/{status.total_documents}건
              </strong>
            </span>
          </div>
        )}
      </section>

      <section className="surface v36-card" aria-label="최근 AI 실행 워크플로우 로그">
        <div className="v36-card-head">
          <div>
            <h2>최근 AI 실행 워크플로우</h2>
            <p className="v36-subcopy">
              마지막 로컬 AI 평가에서 수집된 백엔드 단계별 실측 이벤트입니다.
            </p>
          </div>
          <Badge tone="slate">{workflowEvents.length}단계</Badge>
        </div>

        {workflowEvents.length > 0 ? (
          <ol className="workflow-events-list">
            {workflowEvents.map((ev) => (
              <li
                key={`${ev.runId}-${ev.sequence}`}
                className={`wf-ev wf-${ev.status}`}
              >
                <div className="wf-ev-head">
                  <b>#{ev.sequence}</b>
                  <code>{ev.stage}</code>
                  <Badge
                    tone={
                      ev.status === "completed"
                        ? "green"
                        : ev.status === "failed" || ev.status === "cancelled"
                          ? "amber"
                          : "slate"
                    }
                  >
                    {ev.status}
                  </Badge>
                  {typeof ev.elapsedMs === "number" && (
                    <small>{Math.round(ev.elapsedMs)}ms</small>
                  )}
                </div>
                <p>{ev.summary || ev.stageLabel || ev.stage}</p>
              </li>
            ))}
          </ol>
        ) : (
          <p className="v36-subcopy">
            아직 실행된 로컬 AI 평가 워크플로우가 없습니다. 로컬 AI 모드에서
            평가를 실행하면 단계별 지연 시간과 검색 결과가 이곳에 기록됩니다.
          </p>
        )}
      </section>
    </div>
  );
}
