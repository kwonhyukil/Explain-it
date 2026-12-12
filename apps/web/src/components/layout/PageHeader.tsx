import type { AiMode } from "../../services/learningService";
import { Icon } from "../Icon";
import {
  aiModeShortLabel,
  MAIN_NAV_ITEMS,
  type LocalAiConnectionState,
} from "./DesktopNavigation";

function pageTitleForPath(path: string): string {
  const navMatch = MAIN_NAV_ITEMS.find((item) =>
    item.href === "/" ? path === "/" : path === item.href,
  );
  if (navMatch) return navMatch.name;
  if (path.startsWith("/materials/")) return "강의자료 상세";
  if (path === "/workspace") return "내 강의실 · 자료 관리";
  if (path === "/settings" || path === "/guide") return "설정";
  if (path === "/analytics") return "학습 기록 · 상세 분석";
  if (path === "/demo") return "시연 설정";
  if (path === "/instructor") return "교수자 분석";
  return "Explain-It";
}

export function PageHeader({
  path,
  aiMode,
  localAiConnection,
  onNavigate,
}: {
  path: string;
  aiMode: AiMode;
  localAiConnection?: LocalAiConnectionState;
  onNavigate: (href: string) => void;
}) {
  const title = pageTitleForPath(path);

  return (
    <header className="v36-header">
      <div className="v36-header-left">
        <button
          type="button"
          className="v36-header-mobile-brand"
          onClick={() => onNavigate("/")}
          aria-label="Explain-It 홈"
        >
          <span className="v36-brand-mark sm" aria-hidden="true">
            <Icon name="spark" size={18} />
          </span>
        </button>
        <strong className="v36-header-title">{path === "/" ? "Explain-It" : title}</strong>
      </div>

      <div className="v36-header-right">
        <button
          type="button"
          className={`v36-header-mode-chip mode-${aiMode} conn-${localAiConnection ?? "idle"}`}
          onClick={() => onNavigate("/settings?tab=ai")}
          title="평가 방식 확인 및 변경"
        >
          <span className="v36-mode-dot" aria-hidden="true" />
          <span>{aiModeShortLabel(aiMode, localAiConnection)}</span>
        </button>
        <button
          type="button"
          className="v36-icon-btn"
          aria-label="이용 방법 및 도움말"
          title="이용 방법 및 설정"
          onClick={() => onNavigate("/settings?tab=general")}
        >
          <Icon name="help" size={18} />
        </button>
        <button
          type="button"
          className="v36-icon-btn v36-header-settings-mobile"
          aria-label="설정"
          title="설정"
          onClick={() => onNavigate("/settings")}
        >
          <Icon name="settings" size={18} />
        </button>
      </div>
    </header>
  );
}
