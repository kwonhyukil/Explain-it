import { useEffect, useState } from "react";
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
import { SituationDiagram } from "../features/transfer/SituationDiagram";
import { useAppNavigate } from "../navigation";
import {
  currentStep,
  latestAttemptForCurrentStep,
  resolveNextTransition,
} from "../scenarioEngine";
import { mockService } from "../services/mockService";
import type { Phase } from "../types";

const SELF_PRESETS = [
  { label: "잘 모름", value: 30 },
  { label: "보통", value: 50 },
  { label: "어느 정도", value: 70 },
  { label: "자신 있음", value: 90 },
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

  useEffect(() => {
    if (!session) return;
    setDraft(session.draft);
    setScore(session.selfScore);
    setSavedNotice("");
    setAutoSaved(false);
  }, [session?.id, session?.stepIndex, session?.stepRound]);

  if (!session) {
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

  const scenario = getScenario(session.scenarioId);
  const step = currentStep(session);
  const attempt = latestAttemptForCurrentStep(session);
  const mastery = masterySummary(state.sessions);
  const growth =
    session.status === "COMPLETED" ? sessionGrowthSummary(session) : null;
  const nextConcept = getConcept(mastery.nextConceptId);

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
        <button
          type="button"
          className="back-link"
          onClick={() => navigate("/")}
        >
          <Icon name="arrow" size={16} /> 홈으로
        </button>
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
        eyebrow={`${getConcept(session.conceptId).course} / ${scenario.title}`}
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
                  <span>
                    QUESTION {String(session.stepIndex + 1).padStart(2, "0")}
                  </span>
                  <Badge tone={step.phase === "TRANSFER" ? "teal" : "violet"}>
                    {phaseName[step.phase]}
                  </Badge>
                </div>
                <h2>{step.question}</h2>
                <SituationDiagram question={step.question} />
                <p>
                  <Icon name="shield" size={16} />{" "}
                  {step.phase === "TRANSFER"
                    ? "응용 단계에는 힌트가 없습니다. 새로운 상황에서 스스로 설명해 보세요."
                    : "정답 예시는 먼저 공개되지 않습니다. 자신의 말로 설명해 보세요."}
                </p>
              </section>

              {step.phase === "REVISE" && (
                <section className="surface inline-hints" aria-label="단계별 힌트">
                  <div className="inline-hints-head">
                    <div>
                      <span className="eyebrow">NEED A NUDGE?</span>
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
                    <span className="eyebrow">YOUR THINKING</span>
                    <h2>나의 설명</h2>
                  </div>
                  <div className="editor-meta">
                    {autoSaved && (
                      <span className="autosave-pill">자동 저장됨</span>
                    )}
                    <small>{draft.length}자</small>
                  </div>
                </div>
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
                      void action(session.id, "submit", draft, score);
                    }
                  }}
                  rows={8}
                  placeholder="이 개념을 친구에게 설명하듯 자유롭게 작성해 보세요. 핵심 원리와 이유를 함께 적으면 좋아요."
                />
                {liveTooShort && (
                  <div className="char-guide" role="status">
                    <Icon name="info" size={15} /> Live AI가 판정하려면 최소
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
                    <span className="eyebrow">SELF ASSESSMENT · 선택</span>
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
                <div className="confidence-controls">
                  <div
                    className="confidence-presets"
                    role="group"
                    aria-label="자기평가 빠른 선택"
                  >
                    {SELF_PRESETS.map((preset) => (
                      <button
                        key={preset.value}
                        type="button"
                        className={score === preset.value ? "selected" : ""}
                        onClick={() => {
                          setScore(preset.value);
                          persistDraft(draft, preset.value, false);
                        }}
                      >
                        {preset.label} · {preset.value}%
                      </button>
                    ))}
                  </div>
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
                </div>
                <div className="confidence-slider">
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
                    <span>잘 모르겠어요</span>
                    <span>완전히 이해했어요</span>
                  </div>
                </div>
              </section>

              <div className="submit-bar">
                <span className="submit-meta">
                  <Icon name="shield" size={16} />{" "}
                  {aiMode === "live"
                    ? "내 답변 Live AI 평가 · ACID/인덱스 지원"
                    : "예시 답변 진단 시뮬레이션"}
                  <em className="shortcut-hint">
                    <Icon name="keyboard" size={13} /> Ctrl+Enter 제출
                  </em>
                </span>
                <Button
                  disabled={busy || !draft.trim()}
                  onClick={() => void action(session.id, "submit", draft, score)}
                >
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
                  ? "평가 서버(/api/v1/evaluate) 응답을 기다리고 있습니다."
                  : "실제 AI 호출은 수행하지 않습니다."}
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
                      <p>이 데모에서는 실제 검토 요청을 전송하지 않습니다.</p>
                    </span>
                  </div>
                ) : (
                  <div className="next-bar">
                    <span>
                      <small>NEXT STEP</small>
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
