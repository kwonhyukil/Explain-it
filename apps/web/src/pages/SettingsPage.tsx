import { lazy, Suspense, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useAppContext } from "../appContext";
import { Icon, type IconName } from "../components/Icon";
import { Badge, Button, Heading } from "../components/UiPrimitives";
import { AccessibilitySettings } from "../components/settings/AccessibilitySettings";
import { AISettings } from "../components/settings/AISettings";
import { DemoSettings } from "../components/settings/DemoSettings";

const DeveloperTools = lazy(
  () => import("../components/settings/DeveloperTools"),
);

type SettingsTab = "general" | "ai" | "developer" | "demo";

const SETTINGS_TABS: { id: SettingsTab; label: string; icon: IconName }[] = [
  { id: "general", label: "일반 설정", icon: "sliders" },
  { id: "ai", label: "AI 설정", icon: "spark" },
  { id: "demo", label: "시연 설정", icon: "presentation" },
  { id: "developer", label: "개발자 도구", icon: "cpu" },
];

export default function SettingsPage() {
  const { aiMode, setAiMode } = useAppContext();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get("tab");
  const initialTab: SettingsTab =
    rawTab === "ai" ||
    rawTab === "developer" ||
    rawTab === "demo" ||
    rawTab === "general"
      ? rawTab
      : "general";
  const [tab, setTab] = useState<SettingsTab>(initialTab);

  useEffect(() => {
    const p = searchParams.get("tab");
    if (p === "general" || p === "ai" || p === "developer" || p === "demo") {
      setTab(p);
    }
  }, [searchParams]);

  const selectTab = (next: SettingsTab) => {
    setTab(next);
    setSearchParams(next === "general" ? {} : { tab: next }, { replace: true });
  };

  if (import.meta.env.VITE_LEGACY_OLLAMA !== "true") {
    return (
      <div className="v36-page-stack">
        <Heading title="설정" detail="학습 모드와 화면 표시를 조절해요." />
        <AccessibilitySettings />
        <section className="surface v36-card" aria-label="학습 모드">
          <h2>학습 모드</h2>
          <p>현재 {aiMode === "mock" ? "체험 모드" : "Gemini 학습"}</p>
          <p>실제 학습은 전송 확인 후 Google Gemini를 사용해요. 체험 기록은 실제 평가와 분리해요.</p>
          <Button onClick={() => setAiMode(aiMode === "mock" ? "live" : "mock")}>
            {aiMode === "mock" ? "Gemini 학습으로 전환" : "체험 모드로 전환"}
          </Button>
          <Link className="btn btn-ghost" to="/demo">체험 시나리오 열기</Link>
        </section>
        <section className="surface v36-card">
          <h2>교수자 분석</h2>
          <p>이 브라우저의 평가 기록에서 수업에 보강할 부분을 확인합니다. 실제 학급 통계는 제공하지 않습니다.</p>
          <Link className="btn btn-secondary" to="/instructor">교수자 분석 열기</Link>
        </section>
      </div>
    );
  }

  return (
    <div className="v36-page-stack">
      <Heading
        title="설정"
        detail="글자 크기·음성·애니메이션, AI 평가 방식, 경진대회 시연 및 개발자 도구를 관리합니다."
        action={
          <Badge
            tone={
              aiMode === "local_ai"
                ? "teal"
                : aiMode === "live"
                  ? "amber"
                  : "violet"
            }
          >
            현재:{" "}
            {aiMode === "local_ai"
              ? "로컬 AI (Ollama)"
              : aiMode === "live"
                ? "외부 AI (Gemini)"
                : "시연 체험 모드"}
          </Badge>
        }
      />

      <div className="v36-tabs" role="tablist" aria-label="설정 분류">
        {SETTINGS_TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            className={`v36-tab ${tab === item.id ? "active" : ""}`}
            onClick={() => selectTab(item.id)}
          >
            <Icon name={item.icon} size={16} />
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      {tab === "general" && <AccessibilitySettings />}
      {tab === "ai" && <AISettings />}
      {tab === "demo" && <DemoSettings />}
      {tab === "developer" && (
        <Suspense
          fallback={
            <div className="surface v36-loading-box">
              <Button kind="ghost" disabled>
                개발자 도구를 불러오고 있어요...
              </Button>
            </div>
          }
        >
          <DeveloperTools />
        </Suspense>
      )}
    </div>
  );
}
