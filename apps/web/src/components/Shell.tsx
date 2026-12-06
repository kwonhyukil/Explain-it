import type React from "react";
import { useState } from "react";
import type { TextScale } from "../features/accessibility";
import { useAppNavigate } from "../navigation";
import type { AiMode } from "../services/learningService";
import type { DemoState } from "../types";
import { Icon, type IconName } from "./Icon";

interface NavItem {
  href: string;
  name: string;
  shortName: string;
  icon: IconName;
  badge?: string;
}

const studentLinks: NavItem[] = [
  { href: "/", name: "홈", shortName: "홈", icon: "grid" },
  { href: "/workspace", name: "나의 학습", shortName: "내 학습", icon: "workspace" },
  { href: "/learn", name: "학습하기", shortName: "학습", icon: "book" },
  { href: "/history", name: "학습 기록", shortName: "기록", icon: "history" },
  { href: "/analytics", name: "학습 분석", shortName: "분석", icon: "chart" },
];

const toolLinks: NavItem[] = [
  {
    href: "/guide",
    name: "이용 방법 · 설정",
    shortName: "설정",
    icon: "info",
  },
  {
    href: "/demo",
    name: "시연 도구",
    shortName: "시연",
    icon: "spark",
    badge: "8",
  },
  {
    href: "/instructor",
    name: "교수자 리포트",
    shortName: "교수자",
    icon: "users",
  },
];

const allLinks = [...studentLinks, ...toolLinks];

export function Shell({
  path,
  state,
  children,
  aiMode,
  setAiMode,
  textScale,
  toggleTextScale,
}: {
  path: string;
  state: DemoState;
  children: React.ReactNode;
  aiMode: AiMode;
  setAiMode: (mode: AiMode) => void;
  textScale: TextScale;
  toggleTextScale: () => void;
}) {
  const navigate = useAppNavigate();
  const [open, setOpen] = useState(false);
  const active = state.sessions.find((s) => s.id === state.activeSessionId);

  const renderNavLink = (l: NavItem) => (
    <button
      key={l.href}
      type="button"
      title={l.name}
      aria-label={l.name}
      aria-current={path === l.href ? "page" : undefined}
      className={`nav-link ${path === l.href ? "active" : ""}`}
      onClick={() => {
        navigate(l.href);
        setOpen(false);
      }}
    >
      <Icon name={l.icon} size={18} />
      <span>{l.name}</span>
      {l.badge && <b>{l.badge}</b>}
    </button>
  );

  return (
    <div className="shell">
      <aside className={`sidebar ${open ? "open" : ""}`}>
        <button
          type="button"
          className="brand"
          onClick={() => {
            navigate("/");
            setOpen(false);
          }}
        >
          <span className="brand-icon">
            e<span>.</span>
          </span>
          <span>
            <strong>
              explain<span>it.</span>
            </strong>
            <small>역설명 학습</small>
          </span>
        </button>

        <div className="workspace-label">학습</div>
        <nav aria-label="주 메뉴">{studentLinks.map(renderNavLink)}</nav>

        <div className="sidebar-fill" />

        <div className="sidebar-tools">
          <div className="sidebar-divider" role="separator" />
          <div className="workspace-label subtle">시연 · 교수자</div>
          <nav aria-label="시연 및 교수자 메뉴">
            {toolLinks.map(renderNavLink)}
          </nav>
        </div>
      </aside>
      {open && (
        <button
          type="button"
          className="mobile-scrim"
          onClick={() => setOpen(false)}
          aria-label="메뉴 닫기"
        />
      )}
      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="mobile-menu"
              onClick={() => setOpen(true)}
              aria-label="전체 메뉴 열기"
            >
              <Icon name="menu" size={18} />
              <span>메뉴</span>
            </button>
            <span className="topbar-crumb">Explain-It</span>
            <Icon name="chevron" size={14} />
            <strong>
              {allLinks.find((l) => l.href === path)?.name ?? "학습 진행"}
            </strong>
          </div>
          <div className="topbar-right">
            {active && (
              <button
                type="button"
                className="continue-link"
                onClick={() => navigate(`/session/${active.id}`)}
              >
                <i /> 이어서 학습 <Icon name="arrow" size={14} />
              </button>
            )}
            <button
              type="button"
              className={`text-scale-toggle ${textScale === "large" ? "active" : ""}`}
              aria-pressed={textScale === "large"}
              onClick={toggleTextScale}
              title="글자와 버튼을 크게 보거나 보통 크기로 바꿉니다"
            >
              <Icon name="textSize" size={16} />
              <span>{textScale === "large" ? "보통 글씨" : "큰 글씨"}</span>
            </button>
            <div
              className="mode-switch"
              role="group"
              aria-label="평가 방식 선택"
              title="체험 모드는 시연 예시, 로컬 AI는 내 PC Ollama, 실제 AI는 서버 Gemini로 평가합니다"
            >
              <button
                type="button"
                className={aiMode === "mock" ? "selected" : ""}
                aria-pressed={aiMode === "mock"}
                onClick={() => setAiMode("mock")}
              >
                체험 모드
              </button>
              <button
                type="button"
                className={aiMode === "local_ai" ? "selected" : ""}
                aria-pressed={aiMode === "local_ai"}
                onClick={() => setAiMode("local_ai")}
              >
                로컬 AI
              </button>
              <button
                type="button"
                className={aiMode === "live" ? "selected" : ""}
                aria-pressed={aiMode === "live"}
                onClick={() => setAiMode("live")}
              >
                실제 AI
              </button>
            </div>
            <span
              className="demo-label"
              title="기본 모드는 시연용 가상 예시로 동작합니다"
            >
              <Icon name="spark" size={13} />{" "}
              {aiMode === "live"
                ? "실제 AI"
                : aiMode === "local_ai"
                  ? "로컬 AI"
                  : "시연"}
            </span>
          </div>
        </header>
        <main className="content">{children}</main>
        <nav className="mobile-bottom-nav" aria-label="모바일 빠른 메뉴">
          {studentLinks.map((l) => (
            <button
              key={l.href}
              type="button"
              className={path === l.href ? "active" : ""}
              aria-current={path === l.href ? "page" : undefined}
              onClick={() => navigate(l.href)}
            >
              <Icon name={l.icon} size={20} />
              <span>{l.shortName}</span>
            </button>
          ))}
        </nav>
      </div>
    </div>
  );
}
