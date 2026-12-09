import { useEffect, useState } from "react";
import { useAppContext } from "../../appContext";
import type { AiMode } from "../../services/learningService";
import {
  getLocalStatus,
  readLocalAiSettings,
  writeLocalAiSettings,
  type LocalAiSettings,
  type LocalStatusResponse,
} from "../../services/LocalAIService";
import { Icon } from "../Icon";
import { Badge, Button } from "../UiPrimitives";

export function AISettings() {
  const { aiMode, setAiMode } = useAppContext();
  const [settings, setSettings] = useState<LocalAiSettings>(() =>
    readLocalAiSettings(),
  );
  const [status, setStatus] = useState<LocalStatusResponse | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const refreshStatus = async () => {
    setLoading(true);
    setStatusError(null);
    try {
      const data = await getLocalStatus();
      setStatus(data);
      const installedNames = data.ollama.installed_models.map((m) => m.name);
      setSettings((prev) => {
        if (!data.ollama.available) return prev;
        const next = { ...prev };
        let changed = false;
        if (
          prev.selectedChatModel &&
          !installedNames.includes(prev.selectedChatModel)
        ) {
          next.selectedChatModel = "";
          changed = true;
        }
        if (!next.selectedChatModel) {
          const preferred =
            installedNames.find((n) => n.startsWith("qwen3:4b")) ??
            installedNames.find(
              (n) =>
                !n.toLowerCase().includes("embed") &&
                !n.toLowerCase().includes("bge-m3"),
            );
          if (preferred) {
            next.selectedChatModel = preferred;
            changed = true;
          }
        }
        if (
          prev.selectedEmbedModel &&
          !installedNames.includes(prev.selectedEmbedModel)
        ) {
          next.selectedEmbedModel = "";
          changed = true;
        }
        if (!next.selectedEmbedModel) {
          const candidateEmbed = installedNames.find(
            (n) =>
              n.toLowerCase().includes("embed") ||
              n.toLowerCase().includes("bge-m3"),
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
      setLoading(false);
    }
  };

  useEffect(() => {
    void refreshStatus();
  }, []);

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

  const modeChoices: {
    id: AiMode;
    title: string;
    badge: string;
    tone: string;
    detail: string;
  }[] = [
    {
      id: "mock",
      title: "시연 체험 모드 (기본값)",
      badge: "무비용 · 오프라인",
      tone: "violet",
      detail:
        "네트워크나 AI 모델 없이 검증된 시연 예시로 학습 흐름을 안전하게 체험합니다.",
    },
    {
      id: "local_ai",
      title: "로컬 AI (Ollama)",
      badge: "내 PC 실행 · 외부 과금 0원",
      tone: "teal",
      detail:
        "내 PC의 Ollama 모델과 로컬 RAG 근거 검색으로 실제 답변을 진단합니다. 실패 시 유료 API로 자동 전환하지 않습니다.",
    },
    {
      id: "live",
      title: "외부 AI (선택형 Gemini 프록시)",
      badge: "사용자 명시 선택 시만",
      tone: "amber",
      detail:
        "백엔드에 GEMINI_API_KEY가 설정된 경우 DB 4개 개념을 서버 프록시로 평가합니다. 자동 호출되지 않습니다.",
    },
  ];

  return (
    <div className="v36-page-stack">
      <section className="surface v36-card" aria-label="평가 방식 선택">
        <div className="v36-card-head">
          <div>
            <h2>평가 방식 선택</h2>
            <p className="v36-subcopy">
              학습 화면에서도 현재 평가 방식이 항상 표시되며, 각 출처의 기록은
              서로 섞이지 않습니다.
            </p>
          </div>
          <Badge tone={aiMode === "live" ? "amber" : "green"}>
            {aiMode === "live" ? "외부 API 선택됨" : "외부 유료 API 미사용"}
          </Badge>
        </div>

        <div
          className="v36-mode-cards"
          role="radiogroup"
          aria-label="AI 평가 방식"
        >
          {modeChoices.map((choice) => {
            const selected = aiMode === choice.id;
            return (
              <button
                key={choice.id}
                type="button"
                role="radio"
                aria-checked={selected}
                className={`v36-mode-choice ${selected ? "selected" : ""}`}
                onClick={() => setAiMode(choice.id)}
              >
                <div className="v36-mode-choice-top">
                  <Badge tone={choice.tone}>{choice.badge}</Badge>
                  {selected && <Icon name="check" size={18} />}
                </div>
                <strong>{choice.title}</strong>
                <p>{choice.detail}</p>
              </button>
            );
          })}
        </div>
      </section>

      <section className="surface v36-card" aria-label="로컬 AI 및 RAG 설정">
        <div className="v36-card-head">
          <div>
            <h2>로컬 AI(Ollama) · 검색 모델 설정</h2>
            <p className="v36-subcopy">
              실제 PC에 설치된 모델만 선택 목록에 표시됩니다.
            </p>
          </div>
          <div className="v36-inline-actions">
            <Badge tone={status?.ollama.available ? "green" : "amber"}>
              {status?.ollama.available ? "Ollama 연결됨" : "Ollama 미연결"}
            </Badge>
            <Button
              kind="secondary"
              disabled={loading}
              onClick={() => void refreshStatus()}
            >
              <Icon name="refresh" size={15} />
              {loading ? "확인 중..." : "연결 확인"}
            </Button>
          </div>
        </div>

        {statusError && (
          <div className="pre-submit-warning stacked" role="status">
            <Icon name="alert" size={16} />
            <div className="warning-copy">
              <strong>로컬 서버에 연결되지 않았어요</strong>
              <p>
                {statusError} (체험 모드와 자기점검은 로컬 서버 없이도 정상
                동작합니다.)
              </p>
            </div>
          </div>
        )}

        {status && !status.ollama.available && (
          <div className="pre-submit-warning stacked" role="status">
            <Icon name="alert" size={16} />
            <div className="warning-copy">
              <strong>Ollama가 실행 중이지 않아요</strong>
              <p>
                {status.ollama.error_message ??
                  "로컬에서 `OLLAMA_NO_CLOUD=1 ollama serve`를 실행한 뒤 연결 확인을 눌러 주세요."}
              </p>
            </div>
          </div>
        )}

        <div className="form-grid-two">
          <label className="ws-field">
            <span>로컬 평가 모델</span>
            <select
              aria-label="로컬 평가 모델"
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
            <span>임베딩 모델 (변경 시 기존 자료 재준비 안내)</span>
            <select
              aria-label="로컬 임베딩 모델"
              value={settings.selectedEmbedModel}
              disabled={embedModels.length === 0}
              onChange={(e) =>
                updateSettings({ selectedEmbedModel: e.target.value })
              }
            >
              {embedModels.length === 0 ? (
                <option value="">설치된 임베딩 모델 없음 (키워드 검색)</option>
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
        </div>

        <div className="v36-setting-row">
          <div>
            <strong>신경망 Reranker (정밀 근거 재정렬)</strong>
            <small>
              {status?.reranker.available
                ? `${status.reranker.model_name} (${status.reranker.device}) 사용 가능`
                : "로컬 캐시 미설치 · Hybrid 검색으로 자동 동작합니다."}
            </small>
          </div>
          <label className="ws-inline-check">
            <input
              type="checkbox"
              checked={settings.useReranker}
              onChange={(e) =>
                updateSettings({ useReranker: e.target.checked })
              }
            />
            <span>사용 가능 시 활성화</span>
          </label>
        </div>
      </section>

      <section className="surface v36-card" aria-label="평가 출처 분리 원칙">
        <div className="v36-card-head">
          <div>
            <h2>데이터 신뢰성 및 출처 분리</h2>
            <p className="v36-subcopy">
              시연 결과, 자기점검, 로컬 AI, 외부 AI 기록은 절대 섞어 계산하지
              않습니다.
            </p>
          </div>
        </div>
        <div className="matrix-scroll">
          <table className="guide-table">
            <thead>
              <tr>
                <th>평가 방식</th>
                <th>동작 방식</th>
                <th>이해도 통계 반영</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th>시연 체험 (예시 답변)</th>
                <td>사전 등록된 시연 예시 진단으로 흐름 확인</td>
                <td>시연 기록으로 별도 표시 (실제 AI와 분리)</td>
              </tr>
              <tr>
                <th>시연 체험 (자유 입력)</th>
                <td>입력 원문 보존 (실제 AI 채점 미실행)</td>
                <td>미평가 기록으로 분리 보관</td>
              </tr>
              <tr>
                <th>자기점검</th>
                <td>자료 원문 근거 검색 + 스스로 체크리스트 점검</td>
                <td>AI 점수를 생성하지 않음</td>
              </tr>
              <tr>
                <th>로컬 AI (Ollama)</th>
                <td>내 PC 모델 + 로컬 RAG + PolicyEngine 검증</td>
                <td>동일 모델·계약·정책 기준에서만 비교</td>
              </tr>
              <tr>
                <th>외부 AI (Gemini)</th>
                <td>서버 프록시(/api/v1/evaluate) 계약 검증</td>
                <td>로컬 AI·시연 기록과 별도 출처 유지</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
