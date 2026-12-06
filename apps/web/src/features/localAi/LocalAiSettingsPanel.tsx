import { useEffect, useState } from "react";
import { Icon } from "../../components/Icon";
import { Badge, Button } from "../../components/UiPrimitives";
import type { AiMode } from "../../services/learningService";
import {
  getLocalStatus,
  getSystemGpuTelemetry,
  readLocalAiSettings,
  writeLocalAiSettings,
  type LocalAiSettings,
  type LocalStatusResponse,
  type SystemGpuTelemetry,
} from "../../services/LocalAIService";

function formatBytesGiB(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "N/A";
  return `${(bytes / (1024 ** 3)).toFixed(2)} GB`;
}

export function LocalAiSettingsPanel({
  aiMode,
  setAiMode,
}: {
  aiMode: AiMode;
  setAiMode: (mode: AiMode) => void;
}) {
  const [settings, setSettings] = useState<LocalAiSettings>(() =>
    readLocalAiSettings(),
  );
  const [status, setStatus] = useState<LocalStatusResponse | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);

  // Opt-in GPU monitoring panel (Spec 17.6: never forces normal learners to watch GPU telemetry)
  const [showGpuPanel, setShowGpuPanel] = useState(false);
  const [telemetry, setTelemetry] = useState<SystemGpuTelemetry | null>(null);
  const [telemetryError, setTelemetryError] = useState<string | null>(null);

  const refreshStatus = async () => {
    setLoadingStatus(true);
    setStatusError(null);
    try {
      const data = await getLocalStatus();
      setStatus(data);
      // Auto-select ONLY an actually installed model if user has not picked one yet
      const installedNames = data.ollama.installed_models.map((m) => m.name);
      setSettings((prev) => {
        let next = { ...prev };
        let changed = false;
        if (prev.selectedChatModel && !installedNames.includes(prev.selectedChatModel)) {
          next.selectedChatModel = "";
          changed = true;
        }
        if (!next.selectedChatModel) {
          const candidateChat = installedNames.find(
            (n) => !n.toLowerCase().includes("embed") && !n.toLowerCase().includes("bge-m3"),
          );
          if (candidateChat) {
            next.selectedChatModel = candidateChat;
            changed = true;
          }
        }
        if (prev.selectedEmbedModel && !installedNames.includes(prev.selectedEmbedModel)) {
          next.selectedEmbedModel = "";
          changed = true;
        }
        if (!next.selectedEmbedModel) {
          const candidateEmbed = installedNames.find(
            (n) => n.toLowerCase().includes("embed") || n.toLowerCase().includes("bge-m3"),
          );
          if (candidateEmbed) {
            next.selectedEmbedModel = candidateEmbed;
            changed = true;
          }
        }
        if (changed) writeLocalAiSettings(next);
        return next;
      });
    } catch (err) {
      setStatus(null);
      setStatusError(
        err instanceof Error
          ? err.message
          : "로컬 백엔드(FastAPI)에 연결할 수 없습니다.",
      );
    } finally {
      setLoadingStatus(false);
    }
  };

  useEffect(() => {
    void refreshStatus();
  }, []);

  useEffect(() => {
    if (!showGpuPanel) return;
    let active = true;
    const poll = async () => {
      try {
        const snap = await getSystemGpuTelemetry();
        if (active) {
          setTelemetry(snap);
          setTelemetryError(null);
        }
      } catch (err) {
        if (active) {
          setTelemetryError(
            err instanceof Error
              ? err.message
              : "GPU 상태를 조회하지 못했습니다.",
          );
        }
      }
    };
    void poll();
    const timer = window.setInterval(() => void poll(), 3000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [showGpuPanel]);

  const updateSettings = (patch: Partial<LocalAiSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    writeLocalAiSettings(next);
  };

  const installedModels = status?.ollama.installed_models ?? [];
  const chatModels = installedModels.filter(
    (m) =>
      !m.name.toLowerCase().includes("embed") &&
      !m.name.toLowerCase().includes("bge-m3"),
  );
  const embedModels = installedModels.filter(
    (m) =>
      m.name.toLowerCase().includes("embed") ||
      m.name.toLowerCase().includes("bge-m3"),
  );

  return (
    <section className="surface guide-card local-ai-settings" aria-label="로컬 AI 및 RAG 설정">
      <div className="surface-head">
        <div>
          <span className="eyebrow">로컬 AI · Ollama · RAG 설정 (v3.5)</span>
          <h2>내 PC 로컬 AI 코치 및 자원 설정</h2>
        </div>
        <div className="review-rec-head">
          <Badge tone={status?.ollama.available ? "green" : "amber"}>
            {status?.ollama.available ? "Ollama 연결됨" : "Ollama 미연결"}
          </Badge>
          <Badge tone="teal">
            {aiMode === "live" ? "외부 Gemini 선택됨" : "외부 유료 API 미사용"}
          </Badge>
        </div>
      </div>

      <p className="wizard-note">
        로컬 AI 모드는 내 PC의 loopback Ollama(<code>127.0.0.1:11434</code>)와 로컬 SQLite
        인덱스만 사용하며, 실패 시에도 유료 외부 API(Gemini 등)로 자동 전환하지
        않습니다. 설치된 모델만 선택 목록에 표시됩니다.
      </p>

      {statusError && (
        <div className="pre-submit-warning stacked" role="status">
          <Icon name="alert" size={16} />
          <div className="warning-copy">
            <strong>로컬 백엔드 미연결 (기존 체험 모드·자기점검은 정상 동작)</strong>
            <p>{statusError}</p>
          </div>
        </div>
      )}

      {status && !status.ollama.available && (
        <div className="pre-submit-warning stacked" role="status">
          <Icon name="alert" size={16} />
          <div className="warning-copy">
            <strong>Ollama 서버가 실행 중이지 않습니다</strong>
            <p>
              {status.ollama.error_message ??
                "로컬에서 `OLLAMA_NO_CLOUD=1 ollama serve`를 실행한 뒤 새로고침해 주세요."}
            </p>
          </div>
        </div>
      )}

      <div className="form-grid-two">
        <label className="ws-field">
          <span>평가 모드 선택</span>
          <select
            value={aiMode}
            onChange={(e) => setAiMode(e.target.value as AiMode)}
          >
            <option value="mock">체험 모드 (무비용 · 기본값)</option>
            <option value="local_ai">로컬 AI (Ollama · 외부 과금 없음)</option>
            <option value="live">실제 AI (선택형 Gemini 프록시)</option>
          </select>
        </label>

        <label className="ws-field">
          <span>로컬 평가 모델 (설치된 모델만 표시)</span>
          <select
            value={settings.selectedChatModel}
            disabled={chatModels.length === 0}
            onChange={(e) =>
              updateSettings({ selectedChatModel: e.target.value })
            }
          >
            {chatModels.length === 0 ? (
              <option value="">설치된 평가 모델 없음</option>
            ) : (
              <>
                <option value="">모델 선택...</option>
                {chatModels.map((m) => (
                  <option key={m.name} value={m.name}>
                    {m.name}
                    {m.quantization_level ? ` (${m.quantization_level})` : ""}
                  </option>
                ))}
              </>
            )}
          </select>
        </label>

        <label className="ws-field">
          <span>로컬 임베딩 모델 (설치된 모델만 표시)</span>
          <select
            value={settings.selectedEmbedModel}
            disabled={embedModels.length === 0}
            onChange={(e) =>
              updateSettings({ selectedEmbedModel: e.target.value })
            }
          >
            {embedModels.length === 0 ? (
              <option value="">설치된 임베딩 모델 없음 (BM25 키워드 검색)</option>
            ) : (
              <>
                <option value="">임베딩 미사용 (키워드 검색)</option>
                {embedModels.map((m) => (
                  <option key={m.name} value={m.name}>
                    {m.name}
                  </option>
                ))}
              </>
            )}
          </select>
        </label>

        <div className="ws-field">
          <span>신경망 Reranker 상태</span>
          <div className="reranker-status-box">
            <Badge tone={status?.reranker.available ? "green" : "slate"}>
              {status?.reranker.available
                ? `사용 가능 (${status.reranker.device})`
                : "미설치 · hybrid_only 폴백"}
            </Badge>
            <small>
              {status?.reranker.model_name ?? "BAAI/bge-reranker-v2-m3"} ·{" "}
              {status?.reranker.error ?? "로컬 캐시 전용 (자동 다운로드 차단)"}
            </small>
            <label className="ws-inline-check">
              <input
                type="checkbox"
                checked={settings.useReranker}
                onChange={(e) =>
                  updateSettings({ useReranker: e.target.checked })
                }
              />
              <span>Reranker 사용 가능 시 활성화</span>
            </label>
          </div>
        </div>
      </div>

      <div className="guide-setting-row">
        <div>
          <strong>상태 요약</strong>
          <small>
            색인 완료 자료 {status?.indexed_documents ?? 0}건 · 로컬 동시 추론 한도{" "}
            {status?.concurrency_limit ?? 1}건 · 클라우드 비활성화(
            <code>OLLAMA_NO_CLOUD=1</code>):{" "}
            {status?.ollama.ollama_no_cloud_configured ? "적용됨" : "미설정"}
          </small>
        </div>
        <div className="recovery-actions" style={{ width: "auto", marginTop: 0 }}>
          <Button
            kind="secondary"
            disabled={loadingStatus}
            onClick={() => void refreshStatus()}
          >
            {loadingStatus ? "확인 중..." : "연결 상태 새로고침"}
          </Button>
          <Button
            kind="ghost"
            onClick={() => setShowGpuPanel((prev) => !prev)}
          >
            {showGpuPanel ? "GPU 모니터 닫기" : "GPU · 시스템 모니터 열기"}
          </Button>
        </div>
      </div>

      {showGpuPanel && (
        <div className="gpu-monitor-panel" aria-label="GPU 및 시스템 자원 모니터">
          <div className="surface-head">
            <div>
              <span className="eyebrow">실측 자원 모니터 · 3초 주기</span>
              <h3>GPU VRAM · Ollama 실행 상태</h3>
            </div>
            <Badge tone={telemetry?.gpu.available ? "violet" : "slate"}>
              {telemetry?.gpu.available
                ? telemetry.gpu.name ?? "NVIDIA GPU"
                : "GPU 미감지 / N/A"}
            </Badge>
          </div>

          {telemetryError && (
            <p className="topic-feedback warning" role="status">
              {telemetryError}
            </p>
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
                      : telemetry.gpu.error_message ?? "측정 불가"}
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
                  <small>로컬 AI 요청 · 색인 청크</small>
                  <strong>
                    실행 {telemetry.system.active_ai_requests} · 대기{" "}
                    {telemetry.system.queued_ai_requests}
                  </strong>
                  <span>
                    색인 완료 청크 {telemetry.system.indexed_chunks_total}개 ·
                    진행 문서 {telemetry.system.indexing_documents}건
                  </span>
                </div>
                <div className="gpu-kpi">
                  <small>최근 평가 실측 성능</small>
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

              <small className="wizard-note">
                <Icon name="info" size={14} /> {telemetry.gpu.note}
              </small>

              <div className="running-models-box">
                <strong>현재 Ollama 메모리에 로딩된 모델</strong>
                {telemetry.ollama.running_models.length === 0 ? (
                  <p className="wizard-note">현재 메모리에 적재된 모델이 없습니다.</p>
                ) : (
                  <ul className="plan-checklist">
                    {telemetry.ollama.running_models.map((rm) => (
                      <li key={rm.name}>
                        <span>
                          <strong>{rm.name}</strong> · 모델 VRAM{" "}
                          {formatBytesGiB(rm.size_vram_bytes)} · 전체{" "}
                          {formatBytesGiB(rm.size_bytes)}
                        </span>
                        <small>
                          ctx {rm.context_length ?? "N/A"}
                        </small>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
