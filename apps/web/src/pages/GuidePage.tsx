import { useAppContext } from "../appContext";
import { Icon } from "../components/Icon";
import { Badge, Button, Heading } from "../components/UiPrimitives";
import { LocalAiSettingsPanel } from "../features/localAi/LocalAiSettingsPanel";
import {
  supportsSpeechRecognition,
  supportsSpeechSynthesis,
} from "../features/speech";
import { useAppNavigate } from "../navigation";

export default function GuidePage() {
  const { aiMode, setAiMode, textScale, toggleTextScale } = useAppContext();
  const navigate = useAppNavigate();
  const canListen = supportsSpeechRecognition();
  const canSpeak = supportsSpeechSynthesis();

  return (
    <div className="guide-stack">
      <Heading
        eyebrow="이용 안내 · 접근성"
        title="서비스 이용 방법 및 설정"
        detail="처음 사용하시거나 글자 크기·평가 방식을 바꾸고 싶을 때 이곳에서 편하게 조정할 수 있어요."
      />

      <div className="guide-grid">
        <section className="surface guide-card">
          <div className="surface-head">
            <div>
              <span className="eyebrow">3단계 역설명 학습</span>
              <h2>이렇게 공부하면 가장 효과적이에요</h2>
            </div>
          </div>
          <ol className="guide-steps">
            <li>
              <strong>1. 내 말로 설명하기</strong>
              <p>
                AI에게 답을 먼저 묻지 않고, 아는 만큼 직접 적거나 말로
                설명합니다.
              </p>
            </li>
            <li>
              <strong>2. 부족한 개념 확인 · 교정</strong>
              <p>
                정확히 설명한 개념과 오개념·누락 항목을 근거와 함께 보고, 맞춤형
                꼬리 질문에 따라 다시 설명합니다.
              </p>
            </li>
            <li>
              <strong>3. 새 상황 응용 · 복습</strong>
              <p>
                힌트 없이 새로운 상황에 개념을 적용해 본 뒤, 규칙 기반 복습
                일정으로 기억을 유지합니다.
              </p>
            </li>
          </ol>
        </section>

        <section className="surface guide-card">
          <div className="surface-head">
            <div>
              <span className="eyebrow">접근성 · 환경 설정</span>
              <h2>편하게 보기와 입력 설정</h2>
            </div>
          </div>
          <div className="guide-setting-list">
            <div className="guide-setting-row">
              <div>
                <strong>큰 글씨 · 큰 버튼 모드</strong>
                <small>
                  현재 상태:{" "}
                  {textScale === "large" ? "큰 글씨 켜짐" : "보통 글씨"}
                </small>
              </div>
              <Button kind="secondary" onClick={toggleTextScale}>
                <Icon name="textSize" size={16} />{" "}
                {textScale === "large" ? "보통 글씨로 변경" : "큰 글씨 켜기"}
              </Button>
            </div>
            <div className="guide-setting-row">
              <div>
                <strong>평가 방식 선택</strong>
                <small>
                  현재 상태:{" "}
                  {aiMode === "live"
                    ? "실제 AI (Gemini · 서버 연결 필요)"
                    : aiMode === "local_ai"
                      ? "로컬 AI (Ollama · 내 PC 실행)"
                      : "체험 모드 (무비용 · API 키 불필요)"}
                </small>
              </div>
              <Button
                kind="secondary"
                onClick={() => setAiMode(aiMode === "live" ? "mock" : "live")}
              >
                {aiMode === "live" ? "체험 모드로 전환" : "실제 AI로 전환"}
              </Button>
            </div>
            <div className="guide-setting-row">
              <div>
                <strong>브라우저 음성 기능 상태</strong>
                <small>
                  음성 입력(STT): {canListen ? "지원됨" : "미지원 (텍스트 입력 사용)"} ·
                  음성 읽기(TTS): {canSpeak ? "지원됨" : "미지원"}
                </small>
              </div>
              <Badge tone={canListen || canSpeak ? "green" : "slate"}>
                {canListen || canSpeak ? "사용 가능" : "텍스트 전용"}
              </Badge>
            </div>
          </div>
        </section>
      </div>

      <LocalAiSettingsPanel aiMode={aiMode} setAiMode={setAiMode} />

      <section className="surface guide-card">
        <div className="surface-head">
          <div>
            <span className="eyebrow">데이터 신뢰성 안내</span>
            <h2>체험 모드 · 실제 AI · 샘플 이력의 차이</h2>
          </div>
        </div>
        <div className="matrix-scroll">
          <table className="guide-table">
            <thead>
              <tr>
                <th>구분</th>
                <th>평가 방식</th>
                <th>실제 이해도 통계 반영</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th>체험 모드 (예시 답변)</th>
                <td>사전 등록된 시연 예시 진단으로 흐름 체험</td>
                <td>제외 (체험 기록으로 별도 표시)</td>
              </tr>
              <tr>
                <th>체험 모드 (자유 입력)</th>
                <td>입력 원문을 안전하게 보관 (실제 AI 채점 미실행)</td>
                <td>제외 (미검증 답변으로 저장)</td>
              </tr>
              <tr>
                <th>로컬 AI (Ollama)</th>
                <td>내 PC Ollama + 로컬 RAG 계약 검증 (외부 유료 API 미사용)</td>
                <td>반영 가능 (Gemini·체험 기록과 별도 출처로 분리)</td>
              </tr>
              <tr>
                <th>실제 AI (Live)</th>
                <td>서버 프록시(/api/v1/evaluate)를 통한 루브릭·근거 검증</td>
                <td>반영 가능 (보류 항목은 통계 제외)</td>
              </tr>
              <tr>
                <th>샘플 학습 이력</th>
                <td>시연용으로 불러온 미리보기 기록</td>
                <td>제외 (언제든 삭제 가능)</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="guide-foot-actions">
          <Button onClick={() => navigate("/learn")}>
            학습 시작하기 <Icon name="arrow" size={16} />
          </Button>
          <Button kind="ghost" onClick={() => navigate("/demo")}>
            시연 도구 · 데이터 관리 열기
          </Button>
        </div>
      </section>
    </div>
  );
}
