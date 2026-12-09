import { lazy, Suspense, useEffect, useState } from "react";
import { useSearchParams } from "react-router";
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
  const { aiMode } = useAppContext();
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
