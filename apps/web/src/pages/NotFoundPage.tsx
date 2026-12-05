import { Button, Empty } from "../components/UiPrimitives";
import { useAppNavigate } from "../navigation";

export default function NotFoundPage() {
  const navigate = useAppNavigate();
  return (
    <Empty
      title="페이지를 찾을 수 없습니다"
      detail="요청한 학습 화면이 없거나 초기화되었습니다."
      action={
        <Button onClick={() => navigate("/")}>대시보드로 돌아가기</Button>
      }
    />
  );
}
