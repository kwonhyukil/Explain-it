import type React from "react";
import { useState } from "react";
import { useAppNavigate } from "../navigation";
import type { AiMode } from "../services/learningService";
import type { DemoState } from "../types";
import { Icon, type IconName } from "./Icon";

interface NavItem {
  href: string;
  name: string;
  icon: IconName;
  badge?: string;
}

const studentLinks: NavItem[] = [
  { href: "/", name: "홈", icon: "grid" },
  { href: "/learn", name: "학습하기", icon: "book" },
  { href: "/history", name: "학습 기록", icon: "history" },
  { href: "/analytics", name: "학습 분석", icon: "chart" },
];

const toolLinks: NavItem[] = [
  { href: "/demo", name: "데모 시나리오", icon: "spark", badge: "8" },
  { href: "/instructor", name: "교수자 리포트", icon: "users" },
];

const allLinks = [...studentLinks, ...toolLinks];

export function Shell({
  path,
  state,
  children,
  aiMode,
  setAiMode,
}: {
  path: string;
  state: DemoState;
  children: React.ReactNode;
  aiMode: AiMode;
  setAiMode: (mode: AiMode) => void;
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
            <small>KNOWLEDGE LAB</small>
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
              aria-label="메뉴 열기"
            >
              <Icon name="menu" />
            </button>
            <span className="topbar-crumb">Knowledge Lab</span>
            <Icon name="chevron" size={14} />
            <strong>
              {allLinks.find((l) => l.href === path)?.name ?? "학습 스튜디오"}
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
            <div
              className="mode-switch"
              role="group"
              aria-label="AI 평가 모드"
              title="기본은 가상 시연(Mock), 서버 연결 시 Live AI 전환 가능"
            >
              <button
                type="button"
                className={aiMode === "mock" ? "selected" : ""}
                aria-pressed={aiMode === "mock"}
                onClick={() => setAiMode("mock")}
              >
                Mock
              </button>
              <button
                type="button"
                className={aiMode === "live" ? "selected" : ""}
                aria-pressed={aiMode === "live"}
                onClick={() => setAiMode("live")}
              >
                Live AI
              </button>
            </div>
            <span className="demo-label" title="기본 모드는 시연용 가상 데이터입니다">
              <Icon name="spark" size={13} /> {aiMode === "live" ? "LIVE" : "DEMO"}
            </span>
          </div>
        </header>
        <main className="content">{children}</main>
      </div>
    </div>
  );
}
