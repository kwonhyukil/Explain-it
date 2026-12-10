import { Icon } from "../Icon";
import { isNavActive, LEGACY_NAVIGATION, MAIN_NAV_ITEMS } from "./DesktopNavigation";

export function MobileNavigation({
  path,
  onNavigate,
}: {
  path: string;
  onNavigate: (href: string) => void;
}) {
  const settingsActive =
    path === "/settings" ||
    path === "/guide" ||
    path === "/demo" ||
    path === "/instructor";

  return (
    <nav className={LEGACY_NAVIGATION ? "v36-mobile-nav" : "v36-mobile-nav v42-mobile-nav"} aria-label="모바일 하단 메뉴">
      {MAIN_NAV_ITEMS.map((item) => {
        const active = isNavActive(path, item);
        return (
          <button
            key={item.href}
            type="button"
            className={`v36-mobile-nav-item ${active ? "active" : ""}`}
            aria-current={active ? "page" : undefined}
            onClick={() => onNavigate(item.href)}
          >
            <Icon name={item.icon} size={20} />
            <span>{item.shortName}</span>
          </button>
        );
      })}
      {LEGACY_NAVIGATION && <button
        type="button"
        className={`v36-mobile-nav-item ${settingsActive ? "active" : ""}`}
        aria-current={settingsActive ? "page" : undefined}
        onClick={() => onNavigate("/settings")}
      >
        <Icon name="settings" size={20} />
        <span>설정</span>
      </button>}
    </nav>
  );
}
