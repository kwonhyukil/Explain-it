import { DemoSettings } from "../components/settings/DemoSettings";
import { Heading } from "../components/UiPrimitives";

/**
 * Legacy `/demo` direct route harmonized with v3.6 Design System.
 * Shares the exact same Competition 3-min Demo readiness & 8-scenario runner as `/settings`.
 */
export default function DemoPage() {
  return (
    <div className="v36-page-stack">
      <Heading
        eyebrow="시연 모드"
        title="경진대회 시연 및 시나리오"
        detail="대표 시연 시나리오를 바로 실행하고, 시연용 샘플 이력이나 브라우저 데이터를 관리할 수 있어요."
      />
      <DemoSettings />
    </div>
  );
}
