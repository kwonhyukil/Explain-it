import type { AiMode } from "../../services/learningService";
import { Icon, type IconName } from "../Icon";

export interface MainNavItem {
  href: string;
  name: string;
  shortName: string;
  icon: IconName;
  matchPaths?: string[];
}

export const LEGACY_NAVIGATION = import.meta.env.VITE_LEGACY_OLLAMA === "true";
const LEGACY_NAV_ITEMS: MainNavItem[] = [
  { href: "/", name: "홈", shortName: "홈", icon: "home" },
  {
    href: "/materials",
    name: "내 강의실",
    shortName: "내 강의실",
    icon: "workspace",
    matchPaths: ["/materials", "/learn", "/workspace"],
  },
  {
    href: "/history",
    name: "학습 기록",
    shortName: "학습 기록",
    icon: "history",
    matchPaths: ["/history", "/analytics"],
  },
];

export const MAIN_NAV_ITEMS: MainNavItem[] = LEGACY_NAVIGATION
  ? LEGACY_NAV_ITEMS
  : [
      LEGACY_NAV_ITEMS[0],
      { href: "/learn", name: "학습하기", shortName: "학습하기", icon: "book" },
      { href: "/materials", name: "내 학습자료", shortName: "내 학습자료", icon: "workspace",
        matchPaths: ["/materials", "/workspace"] },
      LEGACY_NAV_ITEMS[2],
    ];

export function isNavActive(path: string, item: MainNavItem): boolean {
  if (item.href === "/") return path === "/";
  if (item.matchPaths) {
    return item.matchPaths.some(
      (p) => path === p || path.startsWith(`${p}/`),
    );
  }
  return path === item.href || path.startsWith(`${item.href}/`);
}

export type LocalAiConnectionState =
  | "idle"
  | "checking"
  | "connected"
  | "no_model"
  | "offline";

export function aiModeShortLabel(
  aiMode: AiMode,
  localState?: LocalAiConnectionState,
): string {
  if (aiMode === "local_ai") {
    if (localState === "checking") return "로컬 AI 확인 중";
    if (localState === "offline") return "로컬 AI 미연결";
    if (localState === "no_model") return "로컬 모델 필요";
    return "로컬 AI";
  }
  if (aiMode === "live") return "외부 AI";
  if (localState === "checking") return "AI 연결 확인 중";
  return "시연 체험";
}

export function DesktopNavigation({
  path,
  aiMode,
  localAiConnection,
  open,
  onNavigate,
  onClose,
}: {
  path: string;
  aiMode: AiMode;
  localAiConnection?: LocalAiConnectionState;
  open: boolean;
  onNavigate: (href: string) => void;
  onClose: () => void;
}) {
  const settingsActive =
    path === "/settings" ||
    path === "/guide" ||
    path === "/demo";

  return (
    <aside className={`v36-sidebar ${open ? "open" : ""}`} aria-label="주 내비게이션">
      <button
        type="button"
        className="v36-brand"
        onClick={() => {
          onNavigate("/");
          onClose();
        }}
      >
        <span className="v36-brand-mark" aria-hidden="true">
          <Icon name="spark" size={21} />
        </span>
        <span className="v36-brand-copy">
          <strong>Explain-It</strong>
          <small>AI Learning Studio</small>
        </span>
      </button>

      <nav className="v36-nav" aria-label="메인 메뉴">
        {MAIN_NAV_ITEMS.map((item) => {
          const active = isNavActive(path, item);
          return (
            <button
              key={item.href}
              type="button"
              title={item.name}
              aria-label={item.name}
              aria-current={active ? "page" : undefined}
              className={`v36-nav-item ${active ? "active" : ""}`}
              onClick={() => {
                onNavigate(item.href);
                onClose();
              }}
            >
              <Icon name={item.icon} size={19} />
              <span>{item.name}</span>
            </button>
          );
        })}
      </nav>

      <div className="v36-sidebar-spacer" />

      <div className="v36-sidebar-footer">
        {!LEGACY_NAVIGATION && (
          <button type="button" aria-label="교수자 분석" title="교수자 분석" aria-current={path === "/instructor" ? "page" : undefined}
            className={`v36-nav-item ${path === "/instructor" ? "active" : ""}`}
            onClick={() => onNavigate("/instructor")}>
            <Icon name="users" size={19} /> <span>교수자 분석</span>
          </button>
        )}
        {LEGACY_NAVIGATION && <button
          type="button"
          className={`v36-mode-pill mode-${aiMode} conn-${localAiConnection ?? "idle"}`}
          title="현재 평가 방식을 확인하거나 설정에서 변경합니다"
          onClick={() => {
            onNavigate("/settings?tab=ai");
            onClose();
          }}
        >
          <span className="v36-mode-dot" aria-hidden="true" />
          <span className="v36-mode-text">
            <small>평가 방식</small>
            <strong>{aiModeShortLabel(aiMode, localAiConnection)}</strong>
          </span>
        </button>}

        <button
          type="button"
          title="설정"
          aria-label="설정"
          aria-current={settingsActive ? "page" : undefined}
          className={`v36-nav-item v36-settings-btn ${settingsActive ? "active" : ""}`}
          onClick={() => {
            onNavigate("/settings");
            onClose();
          }}
        >
          <Icon name="settings" size={19} />
          <span>설정</span>
        </button>
      </div>
    </aside>
  );
}
