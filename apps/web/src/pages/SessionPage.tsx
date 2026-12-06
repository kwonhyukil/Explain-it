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
import { getScenario, hintsFor } from "../data/catalog";
import { liveRubricFor } from "../data/liveRubrics";
import { getReviewQuestionById } from "../data/reviewQuestions";
import { allCriteriaList } from "../data/rubrics";
import { masterySummary, sessionGrowthSummary } from "../features/achievements";
import { SelfCheckPanel } from "../features/evidence/SelfCheckPanel";
import {
  getAttemptSource,
  getEffectiveEvaluation,
  getSessionSourceSummary,
  isSelfCheckAttempt,
  isUngradedAttempt,
  sessionSourceSummaryLabel,
  verificationStatusLabel,
} from "../features/evaluationSource";
import { buildRevisionCoach } from "../features/followUp";
import { buildReviewRecommendations } from "../features/review";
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
  isSelfCheckSession,
  latestAttemptForCurrentStep,
  resolveNextTransition,
  totalStepsForSession,
} from "../scenarioEngine";
import { mockService } from "../services/mockService";
import {
  listLocalContracts,
  readLocalAiSettings,
} from "../services/LocalAIService";
import {
  getAllConcepts,
  getConceptEvaluationCapability,
  resolveConcept,
} from "../services/workspaceService";
import type {
  LearningMode,
  LocalEvaluationContract,
  Phase,
} from "../types";

const SELF_LEVELS = [
  { label: "전혀 모르겠어요", value: 10 },
  { label: "잘 모르겠어요", value: 30 },
  { label: "보통이에요", value: 50 },
  { label: "어느 정도 설명 가능", value: 70 },
  { label: "자신 있게 설명 가능", value: 90 },
] as const;

const LEARNING_MODE_LABEL: Record<LearningMode, string> = {
  quick_check: "빠른 이해도 확인",
  deep: "집중 학습",
  review: "취약 개념 복습",
};

const HINT_STAGE_LABELS = [
  "1단계 · 사고 방향",
  "2단계 · 핵심 단서",
  "3단계 · 구체 안내",
] as const;

export default function SessionPage() {
  const { sessionId } = useParams();
  const {
    state,
    workspace,
    aiMode,
    setAiMode,
    busy,
    activeRunId,
    workflowEvents,
    cancelActiveEvaluation,
    error,
    clearError,
    action,
    saveSelfCheck,
    start,
  } = useAppContext();
  const navigate = useAppNavigate();
  const session = state.sessions.find((s) => s.id === sessionId);

  const [draft, setDraft] = useState(session?.draft ?? "");
  const [draftUsedSample, setDraftUsedSample] = useState(
    Boolean(session?.draftUsedSampleAnswer),
  );
  const [score, setScore] = useState<number | null>(session?.selfScore ?? null);
  const [storageError, setStorageError] = useState("");
  const [savedNotice, setSavedNotice] = useState("");
  const [autoSaved, setAutoSaved] = useState(false);
  const [confirmedLocalContracts, setConfirmedLocalContracts] = useState<
    LocalEvaluationContract[]
  >([]);
  const localSettings = readLocalAiSettings();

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
    setDraftUsedSample(Boolean(session.draftUsedSampleAnswer));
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

  useEffect(() => {
    let active = true;
    if (aiMode !== "local_ai" || !session?.conceptId) {
      setConfirmedLocalContracts([]);
      return;
    }
    void listLocalContracts({ conceptId: session.conceptId }).then((list) => {
      if (active) setConfirmedLocalContracts(list);
    });
    return () => {
      active = false;
    };
  }, [aiMode, session?.conceptId]);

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
  const allConcepts = getAllConcepts(workspace);
  const sessionConcept = resolveConcept(session.conceptId, workspace, {
    title: session.conceptTitleSnapshot,
    course: session.subjectTitleSnapshot,
    subjectId: session.subjectId,
  });
  const selfCheckMode = isSelfCheckSession(session);
  const capability = getConceptEvaluationCapability(session.conceptId, workspace);
  const step = currentStep(session);
  const attempt = latestAttemptForCurrentStep(session);
  const mastery = masterySummary(state.sessions, allConcepts);
  const sessionSource = getSessionSourceSummary(session);
  const reviewFilter =
    sessionSource === "live_only"
      ? ("live" as const)
      : sessionSource === "local_ai_only"
        ? ("local_ai" as const)
        : sessionSource === "mock_only"
          ? ("mock" as const)
          : ("all" as const);
  const reviews = buildReviewRecommendations(
    state.sessions,
    new Date(),
    reviewFilter,
  );
  const nextReview =
    reviews.find((r) => r.conceptId !== session.conceptId) ?? reviews[0];
  const growth =
    session.status === "COMPLETED" ? sessionGrowthSummary(session) : null;
  const nextConcept = resolveConcept(mastery.nextConceptId, workspace);
  const canSpeak = supportsSpeechSynthesis();
  const canListen = supportsSpeechRecognition();
  const learningMode: LearningMode = session.learningMode ?? "deep";
  const isQuickCheck = learningMode === "quick_check";
  const isTargetedReview =
    !selfCheckMode &&
    learningMode === "review" &&
    (step?.rubricScope === "targeted_review" ||
      Boolean(
        session.reviewQuestionId &&
          getReviewQuestionById(session.reviewQuestionId),
      ));
  const targetedReviewFallback =
    !selfCheckMode &&
    learningMode === "review" &&
    !isTargetedReview &&
    Boolean(session.reviewTargetCriterionIds?.length);
  const reviewCriterionTitles = (session.reviewTargetCriterionIds ?? []).map(
    (cid) =>
      allCriteriaList().find((entry) => entry.criterion.criterionId === cid)
        ?.criterion.title ?? cid,
  );
  const totalSteps = totalStepsForSession(session);
  const completedSteps =
    session.status === "COMPLETED"
      ? totalSteps
      : Math.min(
          totalSteps,
          session.stepIndex + (session.status === "SHOWING_RESULT" ? 1 : 0),
        );
  const progressPercent = Math.round(
    (completedSteps / Math.max(1, totalSteps)) * 100,
  );
  const liveUnsupportedForStep =
    !selfCheckMode &&
    aiMode === "live" &&
    Boolean(step) &&
    !liveRubricFor(session.conceptId, step!.phase, {
      rubricId: step!.rubricId,
      scope: step!.rubricScope,
    });
  const hasStaticLocalSupport =
    Boolean(step) &&
    Boolean(
      liveRubricFor(session.conceptId, step!.phase, {
        rubricId: step!.rubricId,
        scope: step!.rubricScope,
      }),
    );
  const activeLocalContract = confirmedLocalContracts[0] ?? null;
  const localAiSupportedForStep =
    aiMode === "local_ai" &&
    (hasStaticLocalSupport || Boolean(activeLocalContract));
  const localAiMissingContract =
    aiMode === "local_ai" && !hasStaticLocalSupport && !activeLocalContract;
  const localAiMissingModel =
    aiMode === "local_ai" && !localSettings.selectedChatModel.trim();
  const capabilityLabel =
    capability === "live_and_demo"
      ? "실제 AI · 시연 지원"
      : capability === "demo_only"
        ? "시연 체험 지원"
        : capability === "curated_self_check"
          ? "자기점검 · 공식 참고 (실제 AI 미지원)"
          : "자기설명 · 자기점검 (실제 AI 미지원)";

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
    options?: { usedSampleAnswer?: boolean },
  ) => {
    if (explicit) setSavedNotice("");
    void mockService.saveDraft(session.id, answer, self, options).then(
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
  const liveTooShort =
    (aiMode === "live" || aiMode === "local_ai") &&
    trimmedLen > 0 &&
    trimmedLen < 15;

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
        eyebrow={`${sessionConcept.course}${session.materialTitleSnapshot ? ` · 자료: ${session.materialTitleSnapshot}` : ""} · ${LEARNING_MODE_LABEL[learningMode]} · ${capabilityLabel}`}
        title={sessionConcept.title}
        detail={
          selfCheckMode
            ? "독립적으로 자신의 언어로 설명한 뒤, 연결된 원문 근거와 자기점검 체크리스트로 이해도를 직접 확인합니다."
            : isQuickCheck
              ? "핵심 질문 1개로 현재 이해 수준을 빠르게 점검합니다."
              : scenario.description
        }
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
            {selfCheckMode
              ? verificationStatusLabel(session.learningVerificationStatus)
              : learningStatusName[session.learningStatus ?? "NOT_STARTED"]}
          </Badge>
        }
      />

      <div className="session-progress-wrap" aria-label="학습 진행률">
        <div className="session-progress-head">
          <span>
            {LEARNING_MODE_LABEL[learningMode]} ·{" "}
            {session.status === "COMPLETED"
              ? `${totalSteps}/${totalSteps} 단계 완료`
              : `${Math.min(session.stepIndex + 1, totalSteps)}/${totalSteps} 단계`}
          </span>
          <strong>{progressPercent}%</strong>
        </div>
        <div
          className="mastery-mini-bar"
          role="progressbar"
          aria-valuenow={progressPercent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="세션 진행률"
        >
          <i style={{ width: `${progressPercent}%` }} />
        </div>
      </div>

      {storageError && (
        <div className="global-error" role="alert">
          {storageError}
        </div>
      )}

      {!isQuickCheck && !isTargetedReview && (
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
      )}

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
            <Badge tone={growth.isQuickCheck ? "teal" : "green"}>
              {growth.isQuickCheck
                ? "빠른 이해도 확인 완료"
                : `${LEARNING_MODE_LABEL[learningMode]} 완주`}
            </Badge>
            <Badge tone="slate">
              {sessionSourceSummaryLabel(getSessionSourceSummary(session))}
            </Badge>
            <Badge
              tone={
                growth.verificationStatus === "full_journey_verified"
                  ? "green"
                  : growth.verificationStatus === "hold"
                    ? "slate"
                    : "violet"
              }
            >
              {verificationStatusLabel(growth.verificationStatus)}
            </Badge>
          </div>
          {growth.isMixedSource && growth.unverifiedStages.length > 0 && (
            <div className="pre-submit-warning" role="status">
              <Icon name="info" size={17} />
              <div>
                <strong>혼합 평가 세션 안내 ({verificationStatusLabel(growth.verificationStatus)})</strong>
                <p>
                  {growth.verifiedStages.length > 0
                    ? `실제 AI 검증 단계: ${growth.verifiedStages.join(", ")}. `
                    : ""}
                  실제 AI로 미검증된 단계: {growth.unverifiedStages.join(", ")}.
                </p>
              </div>
            </div>
          )}
          <h2>학습 여정을 완료했어요</h2>
          <p>
            <strong>{sessionConcept.title}</strong>의{" "}
            {selfCheckMode
              ? "자기설명 및 자기점검 여정을 마쳤습니다. 작성한 원문과 자기점검 기록은 학습 기록에 안전하게 보관됩니다."
              : growth.isQuickCheck
                ? "핵심 이해도 확인을 마쳤습니다. 응용 검증까지 원하시면 집중 학습으로 이어가 보세요."
                : "설명부터 교정·응용까지 스스로 완주했습니다."}
          </p>
          <div className="completion-summary" aria-label="이번 학습 성과 요약">
            <div className="completion-stat">
              <small>
                {growth.sameRubricCompared
                  ? "동일 기준 점수 변화"
                  : growth.hasUngradedOnly
                    ? "평가 상태"
                    : "최초 설명 결과"}
              </small>
              <strong>
                {growth.hasUngradedOnly
                  ? "미평가"
                  : growth.sameRubricCompared &&
                      growth.firstScore !== null &&
                      growth.finalScore !== null
                    ? `${growth.firstScore}/${growth.maxScore} → ${growth.finalScore}/${growth.maxScore}`
                    : growth.firstScore !== null
                      ? `${growth.firstScore}/${growth.maxScore}`
                      : "완료"}
              </strong>
              {growth.sameRubricCompared &&
                growth.delta !== null &&
                growth.delta > 0 && (
                  <Badge tone="green">+{growth.delta}점 성장!</Badge>
                )}
              {!growth.sameRubricCompared && (
                <span>
                  {growth.isMixedSource
                    ? "출처가 다른 평가 점수는 비교하지 않아요"
                    : growth.hasUngradedOnly
                      ? "자유 입력 답변은 원문만 저장됐어요"
                      : "다른 단계 점수는 단순 합산하지 않아요"}
                </span>
              )}
            </div>
            <div className="completion-stat">
              <small>교정 및 이해 항목</small>
              <strong>
                {growth.hasUngradedOnly
                  ? "미검증 답변"
                  : growth.correctedMisconceptions > 0
                    ? `오개념 ${growth.correctedMisconceptions}건 교정`
                    : `이해 확인 ${growth.verifiedItems.length}항목`}
              </strong>
              <span>
                {growth.hasUngradedOnly
                  ? "실제 평가 점수·오개념 없음"
                  : growth.newlyIntroducedMisconceptionItems.length > 0
                    ? `새 오개념: ${growth.newlyIntroducedMisconceptionItems.slice(0, 2).join(", ")}`
                    : growth.correctedItems.length > 0
                      ? `보완: ${growth.correctedItems.slice(0, 2).join(", ")}`
                      : growth.remainingMisconceptions > 0
                        ? `미해결 오개념 ${growth.remainingMisconceptions}건 · 교정 필요`
                        : growth.correctedMisconceptions > 0
                          ? growth.revisedWithHint
                            ? "힌트를 참고해 바로잡았어요"
                            : "도움 없이 바로잡았어요"
                          : "오개념 없이 통과"}
              </span>
            </div>
            <div className="completion-stat">
              <small>응용 검증 여부</small>
              <strong>
                {growth.isQuickCheck
                  ? "미검증 (빠른 확인)"
                  : growth.isTargetedReview
                    ? "개별 항목 복습"
                    : growth.liveTransferPassed
                      ? "실제 AI 통과"
                      : growth.demoTransferPassed
                        ? "체험 흐름 완료"
                        : "미검증"}
              </strong>
              <span>
                실제 AI 응용 검증 {mastery.liveMasteredCount}/
                {mastery.liveSupportedCount} (전체 {mastery.totalConcepts}개 중{" "}
                {mastery.liveSupportedCount}개 지원)
              </span>
            </div>
          </div>
          {!growth.isLiveEvaluated && (
            <p className="completion-disclaimer">
              체험 모드에서는 시연 기준 완료 단계와 흐름을 기록하며, 실제 학습
              성과로 과장하지 않습니다.
            </p>
          )}
          <div className="completion-actions">
            {growth.isQuickCheck ? (
              <Button
                onClick={() =>
                  void start(
                    session.scenarioId,
                    session.conceptId,
                    session.mode,
                    "deep",
                  )
                }
              >
                집중 학습으로 이어가기 <Icon name="arrow" size={16} />
              </Button>
            ) : nextReview && nextReview.isDue ? (
              <Button
                onClick={() =>
                  void start(
                    nextReview.scenarioId,
                    nextReview.conceptId,
                    "guided",
                    "review",
                    nextReview.parentSessionId,
                    {
                      targetCriterionIds: nextReview.targetCriterionIds,
                      reviewQuestionId: nextReview.reviewQuestionId,
                      basisSource: nextReview.source,
                      reasonText: nextReview.reasonText,
                    },
                  )
                }
              >
                추천 복습: {resolveConcept(nextReview.conceptId, workspace).title}{" "}
                <Icon name="arrow" size={16} />
              </Button>
            ) : (
              <Button onClick={() => navigate("/analytics")}>
                학습 분석 보기 <Icon name="arrow" size={16} />
              </Button>
            )}
            {mastery.nextConceptId !== session.conceptId && (
              <Button
                kind="secondary"
                onClick={() =>
                  void start(
                    mastery.nextScenarioId,
                    mastery.nextConceptId,
                    "guided",
                    "deep",
                  )
                }
              >
                다음 개념 도전: {nextConcept.title}{" "}
                <Icon name="arrow" size={16} />
              </Button>
            )}
            {(growth.isQuickCheck || (nextReview && nextReview.isDue)) && (
              <Button kind="ghost" onClick={() => navigate("/analytics")}>
                학습 분석 보기
              </Button>
            )}
          </div>
          <div className="completed-attempts">
            {session.attempts.map((a, index) => {
              const ev = getEffectiveEvaluation(a);
              const ungraded = isUngradedAttempt(a);
              const isSelf = isSelfCheckAttempt(a);
              return (
                <details key={a.id}>
                  <summary>
                    {index + 1}. {phaseName[a.phase]} ·{" "}
                    {isSelf
                      ? "자기점검"
                      : ungraded
                        ? "미검증"
                        : !ev || ev.total === null
                          ? "판정 보류"
                          : `${ev.total}/${ev.maxScore ?? 10}`}
                  </summary>
                  {isSelf ? (
                    <SelfCheckPanel
                      session={session}
                      attempt={a}
                      workspace={workspace}
                      onSaveSelfCheck={(items, note) =>
                        saveSelfCheck(session.id, a.id, items, note)
                      }
                    />
                  ) : (
                    <EvaluationView
                      conceptId={session.conceptId}
                      attempt={a}
                      before={session.attempts.find(
                        (item) => item.phase === "EXPLAIN",
                      )}
                      revisionCount={
                        session.attempts.filter((item) => item.phase === "REVISE")
                          .length
                      }
                    />
                  )}
                </details>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="session-column">
          {session.status === "WAITING_INPUT" && step && (
            <>
              {learningMode === "review" &&
                (isTargetedReview || targetedReviewFallback) && (
                  <section
                    className="surface targeted-review-banner"
                    aria-label="맞춤형 복습 안내"
                  >
                    <div className="review-rec-head">
                      <Badge
                        tone={
                          session.reviewBasisSource === "live"
                            ? "green"
                            : "amber"
                        }
                      >
                        {session.reviewBasisSource === "live"
                          ? "실제 AI 기준 복습"
                          : "체험용 복습"}
                      </Badge>
                      <Badge tone="violet">
                        {isTargetedReview
                          ? "평가 항목별 맞춤형 복습"
                          : "전체 개념 복습 대체"}
                      </Badge>
                    </div>
                    <p>
                      <strong>
                        {sessionConcept.title}
                        {reviewCriterionTitles.length > 0
                          ? ` · 보충 항목: ${reviewCriterionTitles.join(", ")}`
                          : ""}
                      </strong>
                    </p>
                    {session.reviewReasonText && (
                      <small>{session.reviewReasonText}</small>
                    )}
                    {targetedReviewFallback && (
                      <small>
                        해당 항목의 전용 복습 질문이 아직 등록되지 않아 전체 개념
                        복습으로 대체 진행합니다.
                      </small>
                    )}
                  </section>
                )}

              {learningMode === "review" &&
                session.reviewBasisSource === "live" &&
                aiMode === "mock" && (
                  <div className="pre-submit-warning" role="alert">
                    <Icon name="alert" size={17} />
                    <div>
                      <strong>
                        실제 AI 복습 추천이지만 현재 체험 모드(Mock)입니다
                      </strong>
                      <p>
                        체험 모드에서 제출하면 실제 AI 취약 항목의 해결 상태는
                        갱신되지 않습니다. 동의 없이 외부 AI를 호출하지 않으며,
                        실제 AI로 복습하려면 아래 버튼으로 전환해 주세요.
                      </p>
                    </div>
                    <Button
                      kind="secondary"
                      onClick={() => {
                        setAiMode("live");
                        clearError();
                      }}
                    >
                      실제 AI 모드로 전환
                    </Button>
                  </div>
                )}

              {learningMode === "review" &&
                session.reviewBasisSource === "mock_experience" &&
                aiMode === "live" && (
                  <div className="pre-submit-warning" role="status">
                    <Icon name="info" size={17} />
                    <div>
                      <strong>체험 기록 기반 복습 · 현재 실제 AI 모드</strong>
                      <p>
                        이 복습은 체험 모드 기록에서 추천되었습니다. 실제 AI
                        모드에서 제출하면 별도의 실제 AI 평가 기록으로 저장됩니다.
                      </p>
                    </div>
                  </div>
                )}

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
                            <span>
                              <em className="hint-stage-tag">
                                {HINT_STAGE_LABELS[i] ?? `${i + 1}단계`}
                              </em>{" "}
                              {h}
                            </span>
                          </div>
                        ))}
                    </div>
                  )}
                </section>
              )}

              {aiMode === "local_ai" && (
                <div className="local-ai-session-strip" role="status">
                  <div className="local-ai-session-badges">
                    <Badge tone="teal">
                      로컬 AI ·{" "}
                      {localSettings.selectedChatModel || "모델 미선택"}
                    </Badge>
                    {hasStaticLocalSupport ? (
                      <Badge tone="green">기본 DB 승인 평가 계약</Badge>
                    ) : activeLocalContract ? (
                      <Badge tone="violet">
                        사용자 검토 자료 계약 v{activeLocalContract.version} ·
                        공식/교수자 승인 아님
                      </Badge>
                    ) : (
                      <Badge tone="amber">확정된 평가 계약 없음</Badge>
                    )}
                  </div>
                  {(localAiMissingModel || localAiMissingContract) && (
                    <div className="local-ai-session-actions">
                      {localAiMissingModel && (
                        <Button
                          kind="secondary"
                          onClick={() => navigate("/guide")}
                        >
                          로컬 모델 선택하기
                        </Button>
                      )}
                      {localAiMissingContract && (
                        <Button
                          kind="secondary"
                          onClick={() => navigate("/workspace")}
                        >
                          자료 색인 · 평가 계약 확정
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {liveUnsupportedForStep && (
                <div className="pre-submit-warning" role="alert">
                  <Icon name="alert" size={17} />
                  <div>
                    <strong>이 개념은 현재 실제 AI 평가를 지원하지 않아요</strong>
                    <p>
                      현재 실제 AI는 데이터베이스 기본 4개 개념(ACID · 격리성 ·
                      COMMIT/ROLLBACK · 인덱스)을 지원합니다. 체험 모드로 전환해
                      시연 흐름을 이어가 보세요.
                    </p>
                  </div>
                  <Button
                    kind="secondary"
                    onClick={() => {
                      setAiMode("mock");
                      clearError();
                    }}
                  >
                    체험 모드로 전환
                  </Button>
                </div>
              )}

              {error && (
                <div className="recovery-bar" role="status">
                  <div>
                    <strong>
                      작성한 답변({draft.trim().length}자)은 안전하게 보관 중이에요
                    </strong>
                    <small>
                      오류를 확인한 뒤 다시 시도하거나 체험 모드로 전환할 수
                      있습니다.
                    </small>
                  </div>
                  <div className="recovery-actions">
                    <Button
                      kind="secondary"
                      disabled={busy || !draft.trim()}
                      onClick={handleSubmit}
                    >
                      다시 시도하기
                    </Button>
                    {aiMode === "local_ai" && selfCheckMode && (
                      <Button
                        kind="secondary"
                        disabled={busy || !draft.trim()}
                        onClick={() => {
                          clearError();
                          void action(
                            session.id,
                            "submit_self_check",
                            draft,
                            score,
                          );
                        }}
                      >
                        자기점검으로 전환
                      </Button>
                    )}
                    {aiMode === "local_ai" && (
                      <Button
                        kind="secondary"
                        onClick={() => {
                          setAiMode("mock");
                          clearError();
                        }}
                      >
                        체험 모드로 전환
                      </Button>
                    )}
                    <Button
                      kind="ghost"
                      onClick={() =>
                        void action(session.id, "pause", draft, score)
                      }
                    >
                      저장 후 종료
                    </Button>
                  </div>
                </div>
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
                {canListen && !listening && (
                  <p className="voice-note">
                    음성 입력은 브라우저 음성 인식 기능을 사용하며 환경에 따라
                    네트워크 연결이 필요할 수 있습니다.
                  </p>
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
                {aiMode === "live" && draftUsedSample && (
                  <div className="pre-submit-warning" role="alert">
                    <Icon name="alert" size={17} />
                    <div>
                      <strong>예시 답변을 바탕으로 작성 중인 초안입니다</strong>
                      <p>
                        체험 모드에서 예시 답변을 자동 입력한 초안은 수정하거나
                        실제 AI로 전환해 제출해도 독립적인 학습 성취로 인정되지
                        않습니다.
                      </p>
                    </div>
                    <Button
                      kind="secondary"
                      onClick={() => {
                        setDraft("");
                        setDraftUsedSample(false);
                        persistDraft("", score, false, {
                          usedSampleAnswer: false,
                        });
                      }}
                    >
                      답변 비우고 직접 작성
                    </Button>
                  </div>
                )}
                <div className="editor-actions">
                  <Button
                    kind="ghost"
                    onClick={() => persistDraft(draft, score, true)}
                  >
                    답변 초안 저장
                  </Button>
                  {!selfCheckMode &&
                    session.mode !== "free" &&
                    aiMode === "mock" &&
                    Boolean(step.sampleAnswer) && (
                      <Button
                        kind="secondary"
                        onClick={() => {
                          const sample = step.sampleAnswer ?? "";
                          setDraft(sample);
                          setDraftUsedSample(true);
                          persistDraft(sample, score, false, {
                            usedSampleAnswer: true,
                          });
                        }}
                      >
                        이 단계의 예시 답변 자동 입력
                      </Button>
                    )}
                  {localAiSupportedForStep ? (
                    <small className="editor-live-note">
                      로컬 AI 모드에서는 내 PC Ollama 모델과 확정된 근거로 의미를
                      분석하며 외부 유료 API를 호출하지 않습니다.
                    </small>
                  ) : selfCheckMode ? (
                    <small className="editor-live-note">
                      제출 후 연결된 자료 원문 근거와 자기점검 체크리스트를
                      확인할 수 있어요.
                    </small>
                  ) : aiMode === "live" ? (
                    <small className="editor-live-note">
                      실제 AI 독립 평가에서는 예시 답변 자동 입력이 제한됩니다.
                    </small>
                  ) : null}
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
                    : aiMode === "local_ai"
                      ? localAiSupportedForStep
                        ? `로컬 AI (Ollama · ${localSettings.selectedChatModel || "모델 미선택"}) · 로컬 RAG + 결정론적 PolicyEngine 평가`
                        : "로컬 AI 평가 계약 미확정 · '나의 학습'에서 계약 확정 또는 자기점검 이용"
                      : selfCheckMode
                        ? "자기설명 저장 · 제출 후 자료 근거와 자기점검 진행 (실제 AI 점수 미생성)"
                        : aiMode === "live"
                          ? "실제 AI 평가 · 데이터베이스 4개 개념 지원"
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
                {aiMode === "local_ai"
                  ? workflowEvents.at(-1)?.summary ??
                    workflowEvents.at(-1)?.stageLabel ??
                    "로컬 Ollama 모델과 RAG 근거 검색을 실행하고 있습니다."
                  : aiMode === "live"
                    ? "서버 AI 응답을 기다리고 있습니다."
                    : "잠시만 기다려 주세요."}
              </p>
              {aiMode === "local_ai" && activeRunId && (
                <div className="loading-cancel-row">
                  <Button
                    kind="secondary"
                    onClick={() => void cancelActiveEvaluation()}
                  >
                    평가 취소 (초안 보존)
                  </Button>
                </div>
              )}
              <span />
              <span />
            </div>
          )}

          {workflowEvents.length > 0 && (
            <details className="surface workflow-events-panel">
              <summary>
                <span>
                  <Icon name="spark" size={15} /> AI 실행 과정 상세 보기 (
                  {workflowEvents.length}단계)
                </span>
                <Badge tone="slate">
                  {workflowEvents.at(-1)?.stage ?? "workflow"}
                </Badge>
              </summary>
              <ol className="workflow-events-list">
                {workflowEvents.map((ev) => (
                  <li
                    key={`${ev.runId}-${ev.sequence}`}
                    className={`wf-ev wf-${ev.status}`}
                  >
                    <div className="wf-ev-head">
                      <b>#{ev.sequence}</b>
                      <code>{ev.stage}</code>
                      <Badge
                        tone={
                          ev.status === "completed"
                            ? "green"
                            : ev.status === "failed" ||
                                ev.status === "cancelled"
                              ? "amber"
                              : ev.status === "skipped"
                                ? "slate"
                                : "violet"
                        }
                      >
                        {ev.status}
                      </Badge>
                      {typeof ev.elapsedMs === "number" && (
                        <small>{Math.round(ev.elapsedMs)}ms</small>
                      )}
                    </div>
                    <p>{ev.summary || ev.stageLabel || ev.stage}</p>
                  </li>
                ))}
              </ol>
            </details>
          )}

          {(session.status === "SHOWING_RESULT" ||
            session.status === "REVIEW_REQUIRED") &&
            attempt && (
              <>
                {getAttemptSource(attempt) === "self_check" ? (
                  <SelfCheckPanel
                    session={session}
                    attempt={attempt}
                    workspace={workspace}
                    onSaveSelfCheck={(items, note) =>
                      saveSelfCheck(session.id, attempt.id, items, note)
                    }
                  />
                ) : (
                  <EvaluationView
                    conceptId={session.conceptId}
                    attempt={attempt}
                    before={session.attempts.find((a) => a.phase === "EXPLAIN")}
                    revisionCount={
                      session.attempts.filter((a) => a.phase === "REVISE").length
                    }
                  />
                )}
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
                        {nextTransition?.kind === "AWAIT_SELF_CHECK"
                          ? "필수 자기점검 선택 필요"
                          : nextTransition?.kind === "RETRY_SAME_STEP"
                            ? `${phaseName[step?.phase ?? "REVISE"]} 재도전`
                            : nextTransition?.kind === "ADVANCE" &&
                                nextTransition.nextPhase
                              ? phaseName[nextTransition.nextPhase]
                              : "학습 마무리"}
                      </strong>
                      <p>
                        {nextTransition?.kind === "AWAIT_SELF_CHECK"
                          ? `필수 자기점검 항목 ${nextTransition.uncheckedRequiredCount ?? 1}개를 선택해 주세요. '일부 보완 필요' 또는 '다시 확인 필요' 항목이 있으면 교정 단계로 이어집니다.`
                          : nextTransition?.kind === "RETRY_SAME_STEP"
                            ? "누락·오개념을 보완해 같은 단계를 다시 설명해 보세요."
                            : "진단을 확인했다면 다음 단계로 이동하세요."}
                      </p>
                    </span>
                    <div className="next-bar-actions">
                      {isQuickCheck && (
                        <Button
                          kind="secondary"
                          onClick={() =>
                            void start(
                              session.scenarioId,
                              session.conceptId,
                              session.mode,
                              "deep",
                            )
                          }
                        >
                          집중 학습으로 이어가기
                        </Button>
                      )}
                      {nextTransition?.kind === "AWAIT_SELF_CHECK" ? (
                        <Button
                          kind="secondary"
                          onClick={() =>
                            void action(session.id, "continue_skip_self_check")
                          }
                        >
                          점검 건너뛰고 미완료로 기록{" "}
                          <Icon name="arrow" size={16} />
                        </Button>
                      ) : (
                        <Button
                          onClick={() => void action(session.id, "continue")}
                        >
                          {isQuickCheck
                            ? "빠른 진단 마치기"
                            : isTargetedReview &&
                                nextTransition?.kind === "COMPLETE"
                              ? "맞춤형 복습 마치기"
                              : nextTransition?.kind === "RETRY_SAME_STEP"
                                ? "다시 설명하기"
                                : nextTransition?.kind === "ADVANCE"
                                  ? "다음 단계로"
                                  : "여정 마치기"}{" "}
                          <Icon name="arrow" size={16} />
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
        </div>
      )}
    </div>
  );
}
