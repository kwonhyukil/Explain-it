import { useAppContext } from "../../appContext";
import { Icon } from "../Icon";
import { Badge, Button } from "../UiPrimitives";
import {
  supportsSpeechRecognition,
  supportsSpeechSynthesis,
} from "../../features/speech";

export function AccessibilitySettings() {
  const {
    textScale,
    toggleTextScale,
    reducedMotion,
    toggleReducedMotion,
  } = useAppContext();
  const canListen = supportsSpeechRecognition();
  const canSpeak = supportsSpeechSynthesis();

  return (
    <div className="v36-settings-grid">
      <section className="surface v36-card" aria-label="접근성 및 표시 설정">
        <div className="v36-card-head">
          <div>
            <h2>화면 및 접근성 설정</h2>
            <p className="v36-subcopy">
              편안하게 읽고 집중할 수 있도록 글자 크기와 움직임을 조정합니다.
            </p>
          </div>
        </div>

        <div className="v36-setting-list">
          <div className="v36-setting-row">
            <div>
              <strong>큰 글씨 모드</strong>
              <small>
                글자와 버튼 크기를 키워 발표 화면이나 모바일에서 더 쉽게 읽을 수
                있어요.
              </small>
            </div>
            <Button
              kind={textScale === "large" ? "primary" : "secondary"}
              onClick={toggleTextScale}
            >
              <Icon name="textSize" size={16} />
              {textScale === "large" ? "큰 글씨 켜짐" : "큰 글씨 켜기"}
            </Button>
          </div>

          <div className="v36-setting-row">
            <div>
              <strong>애니메이션 감소</strong>
              <small>
                화면 전환과 미세한 움직임을 줄입니다. OS의 동작 줄이기 설정도
                자동으로 존중해요.
              </small>
            </div>
            <Button
              kind={reducedMotion ? "primary" : "secondary"}
              onClick={toggleReducedMotion}
            >
              {reducedMotion ? "감소 켜짐" : "감소 켜기"}
            </Button>
          </div>

          {import.meta.env.VITE_LEGACY_OLLAMA === "true" && <div className="v36-setting-row">
            <div>
              <strong>음성 입력 · 음성 읽기</strong>
              <small>
                음성 입력(STT):{" "}
                {canListen ? "지원됨" : "미지원 (텍스트 입력 유지)"} · 음성
                읽기(TTS): {canSpeak ? "지원됨" : "미지원"}
              </small>
            </div>
            <Badge tone={canListen || canSpeak ? "green" : "slate"}>
              {canListen || canSpeak ? "사용 가능" : "텍스트 전용"}
            </Badge>
          </div>}
        </div>
      </section>

      <section className="surface v36-card" aria-label="Explain-It 이용 방법">
        <div className="v36-card-head">
          <div>
            <h2>Explain-It 이용 방법</h2>
            <p className="v36-subcopy">
              읽기만 하는 공부에서 벗어나 직접 설명하며 이해를 확인하는 4단계
              학습입니다.
            </p>
          </div>
        </div>

        <ol className="v36-guide-steps">
          <li>
            <span className="v36-step-num">1</span>
            <div>
              <strong>설명하기</strong>
              <p>정답을 보지 않고 오늘 배운 개념을 자신의 언어로 설명합니다.</p>
            </div>
          </li>
          <li>
            <span className="v36-step-num">2</span>
            <div>
              <strong>AI 진단 확인</strong>
              <p>
                정확히 이해한 개념, 다르게 이해한 개념, 빠진 개념을 강의자료
                근거와 함께 구분해 봅니다.
              </p>
            </div>
          </li>
          <li>
            <span className="v36-step-num">3</span>
            <div>
              <strong>다시 설명하기</strong>
              <p>
                정답을 외우는 대신 AI의 교정 질문을 읽고 부족한 부분을 스스로
                바로잡습니다.
              </p>
            </div>
          </li>
          <li>
            <span className="v36-step-num">4</span>
            <div>
              <strong>결과 확인</strong>
              <p>
                같은 기준으로 교정한 문장을 비교하고, 응용 문항이 있으면 새 상황에 적용해 봅니다.
              </p>
            </div>
          </li>
        </ol>
      </section>
    </div>
  );
}
