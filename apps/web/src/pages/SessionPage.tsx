import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router";
import { useAppContext } from "../appContext";
import { EvaluationView } from "../components/EvaluationView";
import { Icon } from "../components/Icon";
import {
  Badge,
  Button,
  Empty,
  Heading,
  learningStatusName,
  phaseName,
  statusName,
} from "../components/UiPrimitives";
import { getConcept, getScenario, hintsFor } from "../data/catalog";
import { masterySummary, sessionGrowthSummary } from "../features/achievements";
import { buildRevisionCoach } from "../features/followUp";
import {
  createKoreanRecognizer,
  speakKorean,
  stopSpeaking,
  supportsSpeechRecognition,
  supportsSpeechSynthesis,
  type VoiceSession,
} from "../features/speech";
import { SituationDiagram } from "../features/transfer/SituationDiagram";
import { useAppNavigate } from "../navigation";
import {
  currentStep,
  latestAttemptForCurrentStep,
  resolveNextTransition,
} from "../scenarioEngine";
import { mockService } from "../services/mockService";
import type { Phase } from "../types";

const SELF_LEVELS = [
  { label: "전혀 모름", value: 10 },
  { label: "잘 모름", value: 30 },
  { label: "보통", value: 50 },
  { label: "어느 정도", value: 70 },
  { label: "완벽 이해", value: 90 },
] as const;

export default function SessionPage() {
  const { sessionId } = useParams();
  const { state, aiMode, busy, action, start } = useAppContext();
  const navigate = useAppNavigate();
  const session = state.sessions.find((s) => s.id === sessionId);

  const [draft, setDraft] = useState(session?.draft ?? "");
  const [score, setScore] = useState<number | null>(session?.selfScore ?? null);
  const [storageError, setStorageError] = useState("");
  const [savedNotice, setSavedNotice] = useState("");
  const [autoSaved, setAutoSaved] = useState(false);

  const [speaking, setSpeaking] = useState(false);
  const [listening, setListening] = useState(false);
  const [interimVoice, setInterimVoice] = useState("");
  const [voiceError, setVoiceError] = useState("");
  const voiceRef = useRef<VoiceSession | null>(null);
  const draftRef = useRef(draft);
  const scoreRef = useRef(score);

  useEffect(() => {
    draftRef.current = draft;
    scoreRef.current = score;
  }, [draft, score]);

  useEffect(() => {
    if (!session) return;
    setDraft(session.draft);
    setScore(session.selfScore);
    setSavedNotice("");
    setAutoSaved(false);
    setVoiceError("");
    setInterimVoice("");
    stopSpeaking();
    setSpeaking(false);
    voiceRef.current?.stop();
    voiceRef.current = null;
    setListening(false);
  }, [session?.id, session?.stepIndex, session?.stepRound]);

  useEffect(() => {
    return () => {
      stopSpeaking();
      voiceRef.current?.stop();
    };
  }, []);

  if (!session) {
    return (
      <Empty
        title="페이지를 찾을 수 없습니다"
        detail="요청한 학습 화면이 없거나 초기화되었습니다."
        action={<Button onClick={() => navigate("/")}>홈으로 돌아가기</Button>}
      />
    );
  }

  const scenario = getScenario(session.scenarioId);
  const step = currentStep(session);
  const attempt = latestAttemptForCurrentStep(session);
  const mastery = masterySummary(state.sessions);
  const growth =
    session.status === "COMPLETED" ? sessionGrowthSummary(session) : null;
  const nextConcept = getConcept(mastery.nextConceptId);
  const canSpeak = supportsSpeechSynthesis();
  const canListen = supportsSpeechRecognition();

  const previousAttempt =
    step?.phase === "REVISE" ? session.attempts.at(-1) : undefined;
  const revisionCoach =
    session.status === "WAITING_INPUT" && step?.phase === "REVISE"
      ? buildRevisionCoach(previousAttempt)
      : null;

  const persistDraft = (
    answer: string,
    self: number | null,
    explicit = false,
  ) => {
    if (explicit) setSavedNotice("");
    void mockService.saveDraft(session.id, answer, self).then(
      () => {
        setStorageError("");
        setAutoSaved(true);
        if (explicit) {
          setSavedNotice("답변 초안이 이 브라우저에 저장되었습니다.");
        }
      },
      () =>
        setStorageError(
          "브라우저 저장에 실패했습니다. 저장 공간과 브라우저 설정을 확인해 주세요.",
        ),
    );
  };

  const toggleReadQuestion = (text: string) => {
    if (speaking) {
      stopSpeaking();
      setSpeaking(false);
      return;
    }
    const ok = speakKorean(text, () => setSpeaking(false));
    setSpeaking(ok);
  };

  const toggleVoiceInput = () => {
    setVoiceError("");
    if (listening) {
      voiceRef.current?.stop();
      voiceRef.current = null;
      setListening(false);
      setInterimVoice("");
      return;
    }
    const recognizer = createKoreanRecognizer({
      onTranscript: (finalChunk, interimChunk) => {
        setInterimVoice(interimChunk);
        if (finalChunk) {
          const base = draftRef.current.trim();
          const nextDraft = base ? `${base} ${finalChunk}` : finalChunk;
          setDraft(nextDraft);
          persistDraft(nextDraft, scoreRef.current, false);
        }
      },
      onError: (msg) => {
        setVoiceError(msg);
        setListening(false);
        setInterimVoice("");
      },
      onEnd: () => {
        setListening(false);
        setInterimVoice("");
        voiceRef.current = null;
      },
    });
    if (!recognizer) {
      setVoiceError("이 브라우저에서는 음성 입력을 지원하지 않아요.");
      return;
    }
    voiceRef.current = recognizer;
    try {
      recognizer.start();
      setListening(true);
    } catch {
      setVoiceError("마이크를 시작하지 못했어요. 잠시 후 다시 시도해 주세요.");
      setListening(false);
      voiceRef.current = null;
    }
  };

  const handleSubmit = () => {
    if (listening) {
      voiceRef.current?.stop();
      voiceRef.current = null;
      setListening(false);
      setInterimVoice("");
    }
    stopSpeaking();
    setSpeaking(false);
    void action(session.id, "submit", draft, score);
  };

  const stepNo =
    step?.phase === "EXPLAIN" ? 0 : step?.phase === "REVISE" ? 1 : 2;
  const trimmedLen = draft.trim().length;
  const liveTooShort = aiMode === "live" && trimmedLen > 0 && trimmedLen < 15;

  const nextTransition =
    session.status === "SHOWING_RESULT"
      ? (() => {
          try {
            return resolveNextTransition(session);
          } catch {
            return null;
          }
        })()
      : null;

  return (
    <div className="session-focus">
      <div className="session-toolbar">
        <div className="toolbar-left-group">
          <button
            type="button"
            className="back-link"
            onClick={() => navigate("/")}
          >
            <Icon name="arrow" size={16} /> 홈으로
          </button>
          <span className="toolbar-safe-note">작성 내용은 자동 저장돼요</span>
        </div>
        <div>
          {session.status !== "COMPLETED" &&
            session.status !== "REVIEW_REQUIRED" && (
              <Button
                kind="ghost"
                onClick={() =>
                  void action(
                    session.id,
                    session.status === "PAUSED" ? "resume" : "pause",
                    draft,
                    score,
                  )
                }
              >
                <Icon
                  name={session.status === "PAUSED" ? "play" : "pause"}
                  size={16}
                />{" "}
                {session.status === "PAUSED" ? "학습 재개" : "중단하고 저장"}
              </Button>
            )}
        </div>
      </div>

      <Heading
        eyebrow={`${getConcept(session.conceptId).course} · ${scenario.title}`}
        title={getConcept(session.conceptId).title}
        detail={scenario.description}
        action={
          <Badge
            tone={
              session.status === "COMPLETED"
                ? "green"
                : session.status === "REVIEW_REQUIRED"
                  ? "slate"
                  : "violet"
            }
          >
            {statusName[session.status]} ·{" "}
            {learningStatusName[session.learningStatus ?? "NOT_STARTED"]}
          </Badge>
        }
      />

      {storageError && (
        <div className="global-error" role="alert">
          {storageError}
        </div>
      )}

      <div className="stepper">
        {(["EXPLAIN", "REVISE", "TRANSFER"] as Phase[]).map((phase, index) => (
          <div
            key={phase}
            className={
              index === stepNo && session.status !== "COMPLETED"
                ? "current"
                : session.attempts.some((a) => a.phase === phase)
                  ? "done"
                  : "skipped"
            }
          >
            <span>
              {session.attempts.some((a) => a.phase === phase) ? (
                <Icon name="check" size={15} />
              ) : (
                index + 1
              )}
            </span>
            <strong>
              {phaseName[phase]}
              {index < stepNo &&
              !session.attempts.some((a) => a.phase === phase)
                ? " · 건너뜀"
                : ""}
            </strong>
          </div>
        ))}
      </div>

      {session.status === "PAUSED" ? (
        <div className="status-screen">
          <div className="status-icon">
            <Icon name="pause" size={30} />
          </div>
          <h2>여기까지 저장했어요</h2>
          <p>작성한 답변과 학습 단계가 이 브라우저에 보관되었습니다.</p>
          <Button onClick={() => void action(session.id, "resume")}>
            <Icon name="play" size={16} /> 이어서 학습하기
          </Button>
        </div>
      ) : session.status === "COMPLETED" && growth ? (
        <div className="status-screen completed-celebration">
          <div className="status-icon celebration-icon">
            <Icon name="trophy" size={32} />
          </div>
          <div className="celebration-badge">
            <Badge tone="green">개념 여정 완주</Badge>
          </div>
          <h2>학습 여정을 완료했어요</h2>
          <p>
            <strong>{getConcept(session.conceptId).title}</strong>의 설명부터
            응용까지 스스로 완주했습니다.
          </p>
          <div className="completion-summary" aria-label="이번 학습 성과 요약">
            <div className="completion-stat">
              <small>점수 변화</small>
              <strong>
                {growth.firstScore === null || growth.finalScore === null
                  ? "완료"
                  : `${growth.firstScore}/10 → ${growth.finalScore}/10`}
              </strong>
              {growth.delta !== null && growth.delta > 0 && (
                <Badge tone="green">+{growth.delta}점 성장!</Badge>
              )}
            </div>
            <div className="completion-stat">
              <small>교정한 오개념</small>
              <strong>{growth.correctedMisconceptions}건</strong>
              <span>
                {growth.correctedMisconceptions > 0
                  ? "스스로 바로잡았어요"
                  : "오개념 없이 통과"}
              </span>
            </div>
            <div className="completion-stat">
              <small>응용 검증</small>
              <strong>
                {growth.passedTransferUnassisted ? "도움 없이 통과" : "완료"}
              </strong>
              <span>
                전체 개념 정복 {mastery.masteredCount}/{mastery.totalConcepts}
              </span>
            </div>
          </div>
          <div className="completion-actions">
            <Button onClick={() => navigate("/analytics")}>
              학습 분석 보기 <Icon name="arrow" size={16} />
            </Button>
            {mastery.nextConceptId !== session.conceptId && (
              <Button
                kind="secondary"
                onClick={() => void start(mastery.nextScenarioId)}
              >
                다음 개념 도전: {nextConcept.title}{" "}
                <Icon name="arrow" size={16} />
              </Button>
            )}
          </div>
          <div className="completed-attempts">
            {session.attempts.map((a, index) => (
              <details key={a.id}>
                <summary>
                  {index + 1}. {phaseName[a.phase]} ·{" "}
                  {a.evaluation.total === null
                    ? "판정 보류"
                    : `${a.evaluation.total}/10`}
                </summary>
                <EvaluationView
                  attempt={a}
                  before={session.attempts.find(
                    (item) => item.phase === "EXPLAIN",
                  )}
                  revisionCount={
                    session.attempts.filter((item) => item.phase === "REVISE")
                      .length
                  }
                />
              </details>
            ))}
          </div>
        </div>
      ) : (
        <div className="session-column">
          {session.status === "WAITING_INPUT" && step && (
            <>
              <section className="question">
                <div>
                  <span>질문 {String(session.stepIndex + 1).padStart(2, "0")}</span>
                  <div className="question-head-actions">
                    {canSpeak && (
                      <button
                        type="button"
                        className={`tts-btn ${speaking ? "active" : ""}`}
                        onClick={() => toggleReadQuestion(step.question)}
                      >
                        <Icon name={speaking ? "volumeOff" : "volume"} size={15} />
                        {speaking ? "읽기 멈춤" : "문제 듣기"}
                      </button>
                    )}
                    <Badge tone={step.phase === "TRANSFER" ? "teal" : "violet"}>
                      {phaseName[step.phase]}
                    </Badge>
                  </div>
                </div>
                <h2>{step.question}</h2>
                <SituationDiagram question={step.question} />
                <p>
                  <Icon name="shield" size={16} />{" "}
                  {step.phase === "TRANSFER"
                    ? "응용 단계에는 힌트가 없습니다. 새로운 상황에서 스스로 설명해 보세요."
                    : "정답 예시는 먼저 공개되지 않습니다. 자신의 말로 편하게 설명해 보세요."}
                </p>
              </section>

              {revisionCoach && (
                <section
                  className="surface revision-coach"
                  aria-label="방금 진단에서 보완할 점"
                >
                  <div className="revision-coach-head">
                    <div>
                      <span className="eyebrow">방금 진단 요약 · 맞춤형 꼬리 질문</span>
                      <h3>이 부분을 중심으로 다시 설명해 보세요</h3>
                    </div>
                    {canSpeak && (
                      <button
                        type="button"
                        className="tts-btn"
                        onClick={() =>
                          toggleReadQuestion(revisionCoach.followUpQuestion)
                        }
                      >
                        <Icon name="volume" size={15} /> 질문 듣기
                      </button>
                    )}
                  </div>
                  <div className="coach-tags">
                    {revisionCoach.misconceptions.map((item) => (
                      <span className="coach-tag misconception" key={item.code}>
                        ✕ 바로잡기: {item.title}
                      </span>
                    ))}
                    {revisionCoach.missing.map((item) => (
                      <span className="coach-tag missing" key={item.code}>
                        ! 보충하기: {item.title}
                      </span>
                    ))}
                  </div>
                  <p className="coach-question">
                    <strong>맞춤형 꼬리 질문:</strong>{" "}
                    {revisionCoach.followUpQuestion}
                  </p>
                  {revisionCoach.liveHint && (
                    <p className="coach-live-hint">
                      <strong>AI 추가 안내:</strong> {revisionCoach.liveHint}
                    </p>
                  )}
                </section>
              )}

              {step.phase === "REVISE" && (
                <section className="surface inline-hints" aria-label="단계별 힌트">
                  <div className="inline-hints-head">
                    <div>
                      <span className="eyebrow">도움이 필요할 때</span>
                      <h3>단계별 힌트 ({session.hintLevel}/3)</h3>
                    </div>
                    <Button
                      kind="secondary"
                      disabled={session.hintLevel >= 3 || busy}
                      onClick={() => void action(session.id, "hint")}
                    >
                      <Icon name="light" size={16} />{" "}
                      {session.hintLevel >= 3
                        ? "모든 힌트를 확인했어요"
                        : "다음 힌트 보기"}
                    </Button>
                  </div>
                  {session.hintLevel > 0 && (
                    <div className="hints inline-hints-list">
                      {hintsFor(session.conceptId)
                        .slice(0, session.hintLevel)
                        .map((h, i) => (
                          <div key={h} className="shown">
                            <b>{i + 1}</b>
                            <span>{h}</span>
                          </div>
                        ))}
                    </div>
                  )}
                </section>
              )}

              <section className="surface editor">
                <div className="surface-head">
                  <div>
                    <span className="eyebrow">내 생각 적기</span>
                    <h2>나의 설명</h2>
                  </div>
                  <div className="editor-meta">
                    {canListen && (
                      <button
                        type="button"
                        className={`voice-btn ${listening ? "listening" : ""}`}
                        aria-pressed={listening}
                        onClick={toggleVoiceInput}
                      >
                        <Icon name={listening ? "micOff" : "mic"} size={16} />
                        {listening ? "말하기 멈춤" : "말로 입력"}
                      </button>
                    )}
                    {autoSaved && (
                      <span className="autosave-pill">자동 저장됨</span>
                    )}
                    <small>{draft.length}자</small>
                  </div>
                </div>
                {listening && (
                  <div className="voice-banner" role="status">
                    <i /> 듣고 있어요. 친구에게 말하듯 천천히 설명해 주세요.
                    {interimVoice && <span> “{interimVoice}”</span>}
                  </div>
                )}
                {voiceError && (
                  <div className="char-guide" role="alert">
                    <Icon name="alert" size={15} /> {voiceError}
                  </div>
                )}
                <label className="sr-only" htmlFor="answer">
                  나의 설명
                </label>
                <textarea
                  id="answer"
                  value={draft}
                  onChange={(e) => {
                    setDraft(e.target.value);
                    persistDraft(e.target.value, score, false);
                  }}
                  onKeyDown={(e) => {
                    if (
                      (e.ctrlKey || e.metaKey) &&
                      e.key === "Enter" &&
                      !busy &&
                      draft.trim()
                    ) {
                      e.preventDefault();
                      handleSubmit();
                    }
                  }}
                  rows={8}
                  placeholder="이 개념을 친구에게 설명하듯 자유롭게 적거나 '말로 입력' 버튼을 눌러 말씀해 보세요."
                />
                {liveTooShort && (
                  <div className="char-guide" role="status">
                    <Icon name="info" size={15} /> 실제 AI가 판정하려면 최소
                    15자 이상 작성해 주세요. (현재 {trimmedLen}/15자)
                  </div>
                )}
                <div className="editor-actions">
                  <Button
                    kind="ghost"
                    onClick={() => persistDraft(draft, score, true)}
                  >
                    답변 초안 저장
                  </Button>
                  {session.mode !== "free" && (
                    <Button
                      kind="secondary"
                      onClick={() => {
                        setDraft(step.sampleAnswer ?? "");
                        persistDraft(step.sampleAnswer ?? "", score, false);
                      }}
                    >
                      이 단계의 예시 답변 자동 입력
                    </Button>
                  )}
                  {savedNotice && <small role="status">{savedNotice}</small>}
                </div>
              </section>

              <section className="surface confidence-card">
                <div className="confidence-head">
                  <div>
                    <span className="eyebrow">자기평가 · 선택</span>
                    <h2>지금 얼마나 이해했다고 생각하나요?</h2>
                  </div>
                  <strong className="confidence-score">
                    {score === null ? (
                      "미입력"
                    ) : (
                      <>
                        {score}
                        <small>%</small>
                      </>
                    )}
                  </strong>
                </div>
                <div
                  className="confidence-steps"
                  role="group"
                  aria-label="자기평가 5단계 선택"
                >
                  {SELF_LEVELS.map((level) => {
                    const selected = score === level.value;
                    return (
                      <button
                        key={level.value}
                        type="button"
                        aria-pressed={selected}
                        className={selected ? "selected" : ""}
                        onClick={() => {
                          const next = selected ? null : level.value;
                          setScore(next);
                          persistDraft(draft, next, false);
                        }}
                      >
                        <strong>{level.label}</strong>
                        <small>{level.value}%</small>
                      </button>
                    );
                  })}
                </div>
                <details className="confidence-fine">
                  <summary>점수를 5% 단위로 세밀하게 조절하기</summary>
                  <div className="confidence-fine-body">
                    <label className="confidence-toggle">
                      <input
                        type="checkbox"
                        checked={score !== null}
                        onChange={(e) => {
                          const value = e.target.checked ? 70 : null;
                          setScore(value);
                          persistDraft(draft, value, false);
                        }}
                      />
                      <span>자기평가 점수 입력</span>
                    </label>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      step="5"
                      value={score ?? 70}
                      disabled={score === null}
                      aria-label="자기평가 점수"
                      onChange={(e) => {
                        const value = Number(e.target.value);
                        setScore(value);
                        persistDraft(draft, value, false);
                      }}
                    />
                    <div className="confidence-scale">
                      <span>잘 모르겠어요 (0%)</span>
                      <span>완전히 이해했어요 (100%)</span>
                    </div>
                  </div>
                </details>
              </section>

              <div className="submit-bar">
                <span className="submit-meta">
                  <Icon name="shield" size={16} />{" "}
                  {!draft.trim()
                    ? "위 입력창에 설명을 한 줄 이상 적으면 제출할 수 있어요."
                    : aiMode === "live"
                      ? "실제 AI 평가 · ACID/인덱스 지원"
                      : "체험 모드 · 예시 진단 시뮬레이션"}
                </span>
                <Button disabled={busy || !draft.trim()} onClick={handleSubmit}>
                  {busy ? "결과 준비 중..." : "설명 제출하기"}{" "}
                  <Icon name="arrow" size={16} />
                </Button>
              </div>
            </>
          )}

          {busy && (
            <div className="loading-card" aria-live="polite">
              <i />
              <h3>진단 결과를 준비하고 있어요</h3>
              <p>
                {aiMode === "live"
                  ? "서버 AI 응답을 기다리고 있습니다."
                  : "잠시만 기다려 주세요."}
              </p>
              <span />
              <span />
            </div>
          )}

          {(session.status === "SHOWING_RESULT" ||
            session.status === "REVIEW_REQUIRED") &&
            attempt && (
              <>
                <EvaluationView
                  attempt={attempt}
                  before={session.attempts.find((a) => a.phase === "EXPLAIN")}
                  revisionCount={
                    session.attempts.filter((a) => a.phase === "REVISE").length
                  }
                />
                {session.status === "REVIEW_REQUIRED" ? (
                  <div className="review-box">
                    <Icon name="shield" size={22} />
                    <span>
                      <strong>사람의 검토가 필요한 상태</strong>
                      <p>이 체험 버전에서는 실제 검토 요청을 전송하지 않습니다.</p>
                    </span>
                  </div>
                ) : (
                  <div className="next-bar">
                    <span>
                      <small>다음 단계</small>
                      <strong>
                        {nextTransition?.kind === "RETRY_SAME_STEP"
                          ? `${phaseName[step?.phase ?? "REVISE"]} 재도전`
                          : nextTransition?.kind === "ADVANCE" &&
                              nextTransition.nextPhase
                            ? phaseName[nextTransition.nextPhase]
                            : "학습 마무리"}
                      </strong>
                      <p>
                        {nextTransition?.kind === "RETRY_SAME_STEP"
                          ? "누락·오개념을 보완해 같은 단계를 다시 설명해 보세요."
                          : "진단을 확인했다면 다음 단계로 이동하세요."}
                      </p>
                    </span>
                    <Button onClick={() => void action(session.id, "continue")}>
                      {nextTransition?.kind === "RETRY_SAME_STEP"
                        ? "다시 설명하기"
                        : nextTransition?.kind === "ADVANCE"
                          ? "다음 단계로"
                          : "여정 마치기"}{" "}
                      <Icon name="arrow" size={16} />
                    </Button>
                  </div>
                )}
              </>
            )}
        </div>
      )}
    </div>
  );
}
