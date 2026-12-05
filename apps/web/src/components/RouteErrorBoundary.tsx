import { isRouteErrorResponse, useRouteError } from "react-router";
import { Button, Empty } from "./UiPrimitives";

export function RouteErrorBoundary() {
  const error = useRouteError();
  const detail = isRouteErrorResponse(error)
    ? `${error.status} ${error.statusText}`
    : error instanceof Error
      ? error.message
      : "예상치 못한 화면 오류가 발생했습니다.";

  return (
    <div className="content">
      <Empty
        title="화면을 불러오는 중 문제가 발생했습니다"
        detail={detail}
        action={
          <Button onClick={() => window.location.assign("/")}>
            대시보드로 돌아가기
          </Button>
        }
      />
    </div>
  );
}
