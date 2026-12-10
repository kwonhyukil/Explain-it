import type React from "react";
import { useState } from "react";
import { useAppNavigate } from "../../navigation";
import type { AiMode } from "../../services/learningService";
import {
  DesktopNavigation,
  type LocalAiConnectionState,
} from "./DesktopNavigation";
import { FocusLayout } from "./FocusLayout";
import { MobileNavigation } from "./MobileNavigation";
import { PageHeader } from "./PageHeader";

export function isFocusModePath(path: string): boolean {
  return path.startsWith("/session/") || path.startsWith("/learn/session/");
}

export function AppShell({
  path,
  aiMode,
  localAiConnection,
  children,
}: {
  path: string;
  aiMode: AiMode;
  localAiConnection?: LocalAiConnectionState;
  children: React.ReactNode;
}) {
  const navigate = useAppNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);

  if (isFocusModePath(path)) {
    return <FocusLayout>{children}</FocusLayout>;
  }

  return (
    <div className="v36-shell">
      <DesktopNavigation
        path={path}
        aiMode={aiMode}
        localAiConnection={localAiConnection}
        open={drawerOpen}
        onNavigate={navigate}
        onClose={() => setDrawerOpen(false)}
      />
      {drawerOpen && (
        <button
          type="button"
          className="mobile-scrim"
          onClick={() => setDrawerOpen(false)}
          aria-label="메뉴 닫기"
        />
      )}
      <div className="v36-main-column">
        <PageHeader
          path={path}
          aiMode={aiMode}
          localAiConnection={localAiConnection}
          onNavigate={navigate}
        />
        <main className="v36-content">{children}</main>
        <MobileNavigation path={path} onNavigate={navigate} />
      </div>
    </div>
  );
}
