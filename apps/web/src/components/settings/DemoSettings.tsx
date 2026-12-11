import { useEffect, useState } from "react";
import { useAppContext } from "../../appContext";
import { getConcept, scenarios } from "../../data/catalog";
import { useAppNavigate } from "../../navigation";
import {
  getLocalStatus,
  listIndexedMaterials,
  listLocalContracts,
  readLocalAiSettings,
  warmupLocalModel,
  type LocalStatusResponse,
} from "../../services/LocalAIService";
import { Icon } from "../Icon";
import { Badge, Button } from "../UiPrimitives";

const LEGACY_DEMO = import.meta.env.VITE_LEGACY_OLLAMA === "true";

export function DemoSettings() {
  const { aiMode, setAiMode, start, reset, loadSamples, clearSamples } =
    useAppContext();
  const navigate = useAppNavigate();
  const [confirmReset, setConfirmReset] = useState(false);
  const [readinessLoading, setReadinessLoading] = useState(false);
  const [localStatus, setLocalStatus] = useState<LocalStatusResponse | null>(
    null,
  );
  const [indexedCount, setIndexedCount] = useState(0);
  const [contractCount, setContractCount] = useState(0);
  const [readinessChecked, setReadinessChecked] = useState(false);
  const [warmingUp, setWarmingUp] = useState(false);
  const [warmupNote, setWarmupNote] = useState("");
  const localSettings = readLocalAiSettings();

  const handleWarmup = async () => {
    if (warmingUp || !localSettings.selectedChatModel.trim()) return;
    setWarmingUp(true);
    setWarmupNote("");
    try {
      const res = await warmupLocalModel(localSettings.selectedChatModel);
      setWarmupNote(
        `모델 '${res.modelName}' 워밍업 완료 (${Math.round(res.loadDurationMs)}ms · keep_alive ${res.keepAlive})`,
      );
      await checkReadiness();
    } catch (err) {
      setWarmupNote(
        err instanceof Error ? err.message : "모델 워밍업에 실패했습니다.",
      );
    } finally {
      setWarmingUp(false);
    }
  };

  const checkReadiness = async () => {
    setReadinessLoading(true);
    try {
      const [st, docs, contracts] = await Promise.all([
        getLocalStatus().catch(() => null),
        listIndexedMaterials().catch(() => []),
        listLocalContracts().catch(() => []),
      ]);
      setLocalStatus(st);
      setIndexedCount(docs.filter((d) => d.index_status === "READY").length);
      setContractCount(contracts.length);
    } finally {
      setReadinessChecked(true);
      setReadinessLoading(false);
    }
  };

  useEffect(() => {
    if (LEGACY_DEMO) void checkReadiness();
  }, []);

  useEffect(() => {
    if (!confirmReset) return;
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const dialog = document.querySelector<HTMLElement>(".dialog");
    const buttons = Array.from(
      dialog?.querySelectorAll<HTMLButtonElement>("button") ?? [],
    );
    buttons[0]?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setConfirmReset(false);
      if (event.key !== "Tab" || buttons.length === 0) return;
      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      previous?.focus();
    };
  }, [confirmReset]);

  const ollamaReady = Boolean(localStatus?.ollama.available);
  const modelReady =
    ollamaReady &&
    Boolean(localSettings.selectedChatModel) &&
    (localStatus?.ollama.installed_models.some(
      (m) => m.name === localSettings.selectedChatModel,
    ) ??
      false);

  return (
    <div className="v36-page-stack">
      <section className="surface v36-card" aria-label="경진대회 시연 준비 상태">
        <div className="v36-card-head">
          <div>
            <h2>경진대회 3분 대표 시연 준비</h2>
            <p className="v36-subcopy">
              {LEGACY_DEMO
                ? "실제 Local AI 시연과 비상용 Mock 시연을 명시적으로 선택합니다."
                : "실제 Gemini 시연과 API를 호출하지 않는 체험 시연을 선택할 수 있어요."}
            </p>
          </div>
          {LEGACY_DEMO && <Button
            kind="secondary"
            disabled={readinessLoading}
            onClick={() => void checkReadiness()}
          >
            <Icon name="refresh" size={15} />
            {readinessLoading ? "점검 중..." : "상태 다시 확인"}
          </Button>}
        </div>

        {LEGACY_DEMO && <div className="v36-readiness-grid">
          <div className="v36-readiness-item">
            <span>로컬 서버 · Ollama</span>
            <Badge tone={ollamaReady ? "green" : "amber"}>
              {!readinessChecked
                ? "확인 중"
                : ollamaReady
                  ? "연결 정상"
                  : "미연결 (비상 Mock 가능)"}
            </Badge>
          </div>
          <div className="v36-readiness-item">
            <span>선택된 로컬 모델</span>
            <Badge tone={modelReady ? "green" : "slate"}>
              {modelReady ? localSettings.selectedChatModel : "미선택"}
            </Badge>
          </div>
          <div className="v36-readiness-item">
            <span>대표 평가 계약 (DB 4개념)</span>
            <Badge tone="green">53개 서버 계약 준비됨</Badge>
          </div>
          <div className="v36-readiness-item">
            <span>사용자 자료 색인 · 계약</span>
            <Badge tone={indexedCount > 0 ? "teal" : "slate"}>
              색인 {indexedCount}건 · 확정 계약 {contractCount}건
            </Badge>
          </div>
        </div>}

        <div className="v36-demo-actions-row">
          <Button
            onClick={() => {
              setAiMode(LEGACY_DEMO ? "local_ai" : "live");
              navigate("/");
            }}
          >
            <Icon name="upload" size={16} /> A. PDF 실시간 업로드 시연 (홈)
          </Button>
          {LEGACY_DEMO && <Button
            kind="secondary"
            disabled={!modelReady || warmingUp}
            onClick={() => void handleWarmup()}
          >
            <Icon name="spark" size={15} />{" "}
            {warmingUp ? "모델 워밍업 중..." : "로컬 모델 사전 워밍업"}
          </Button>}
          <Button
            kind="secondary"
            onClick={() => {
              setAiMode("mock");
              void start("misconception", "acid", "guided", "deep");
            }}
          >
            <Icon name="play" size={15} /> B. 비상용 Mock 시연 (DB ACID)
          </Button>
          <Button
            kind="ghost"
            onClick={() => {
              setAiMode("mock");
              void start("misconception", "acid", "guided", "quick_check");
            }}
          >
            빠른 확인 체험 (ACID)
          </Button>
          <Button
            kind="ghost"
            onClick={() => {
              if (!document.fullscreenElement) {
                void document.documentElement.requestFullscreen();
              } else {
                void document.exitFullscreen();
              }
            }}
          >
            전체 화면 전환
          </Button>
        </div>
        {warmupNote && (
          <p className="topic-feedback" role="status" style={{ marginTop: "10px" }}>
            {warmupNote}
          </p>
        )}
      </section>

      <section className="surface v36-card" aria-label="기존 8개 시연 시나리오">
        <div className="v36-card-head">
          <div>
            <h2>8개 검증 시연 시나리오</h2>
            <p className="v36-subcopy">
              시연 모드({aiMode === "mock" ? "활성" : "현재 다른 모드 선택됨"})에서
              각 학습 상황별 흐름을 즉시 실행할 수 있습니다.
            </p>
          </div>
          <div className="v36-inline-actions">
            <Button kind="secondary" onClick={() => void loadSamples()}>
              샘플 이력 불러오기
            </Button>
            <Button kind="ghost" onClick={() => void clearSamples()}>
              샘플 기록 삭제
            </Button>
          </div>
        </div>

        <div className="demo-grid">
          {scenarios.map((s) => (
            <div className="demo-card" key={s.id}>
              <div className="v36-demo-card-top">
                <span className="demo-index">{s.demoId}</span>
                <Badge
                  tone={
                    s.tag === "보류"
                      ? "slate"
                      : s.tag === "교정"
                        ? "amber"
                        : "violet"
                  }
                >
                  {s.tag}
                </Badge>
              </div>
              <h3>{s.title}</h3>
              <p>{s.description}</p>
              <div className="v36-demo-card-foot">
                <small>
                  {s.steps.length}단계 · {getConcept(s.conceptId).title}
                </small>
                <Button
                  kind="secondary"
                  onClick={() => {
                    setAiMode("mock");
                    void start(s.id, s.conceptId, "guided", "deep");
                  }}
                >
                  시작 <Icon name="arrow" size={14} />
                </Button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="surface v36-card" aria-label="교수자 리포트 및 초기화">
        <div className="v36-setting-list">
          <div className="v36-setting-row">
            <div>
              <strong>교수자 시연 리포트 (참고용)</strong>
              <small>
                가상 학급 데이터(29명)와 현재 브라우저 체험 기록을 함께 미리
                확인하는 시연 화면입니다. 공식 성적 시스템이 아닙니다.
              </small>
            </div>
            <Button kind="secondary" onClick={() => navigate("/instructor")}>
              <Icon name="users" size={15} /> 리포트 열기
            </Button>
          </div>

          <div className="v36-setting-row">
            <div>
              <strong>체험 학습 기록 초기화</strong>
              <small>
                이 브라우저의 학습 세션과 진단 기록을 비우고 처음 상태로
                돌립니다.
              </small>
            </div>
            <Button kind="danger" onClick={() => setConfirmReset(true)}>
              <Icon name="reset" size={15} /> 데모 데이터 초기화
            </Button>
          </div>
        </div>
      </section>

      {confirmReset && (
        <div className="dialog-scrim">
          <div
            className="dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="reset-title"
          >
            <span>
              <Icon name="alert" size={25} />
            </span>
            <h2 id="reset-title">데모 데이터를 초기화할까요?</h2>
            <p>
              이 브라우저의 모든 학습 세션 기록이 삭제되며 되돌릴 수 없습니다.
            </p>
            <div>
              <Button kind="secondary" onClick={() => setConfirmReset(false)}>
                취소
              </Button>
              <Button
                kind="danger"
                onClick={() => {
                  setConfirmReset(false);
                  void reset();
                }}
              >
                초기화하기
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
