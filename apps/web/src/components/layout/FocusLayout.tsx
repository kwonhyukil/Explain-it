import type React from "react";

export function FocusLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="v36-focus-shell">
      <main className="v36-focus-main">{children}</main>
    </div>
  );
}
