import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router";
import { useAppContext } from "../appContext";
import { EvaluationView } from "../components/EvaluationView";
import { Icon } from "../components/Icon";
import { ConfidenceSelector } from "../components/learning/ConfidenceSelector";
import { CorrectionQuestion } from "../components/learning/CorrectionQuestion";
import { EvaluationProgress } from "../components/learning/EvaluationProgress";
import { ExplanationEditor } from "../components/learning/ExplanationEditor";
import { HintDisclosure } from "../components/learning/HintDisclosure";
import { LearningProgress } from "../components/learning/LearningProgress";
import { LearningResult } from "../components/learning/LearningResult";
import { QuestionCard } from "../components/learning/QuestionCard";
import {
  Badge,
  Button,
  Empty,
  ErrorState,
  phaseName,
} from "../components/UiPrimitives";
import { liveRubricFor } from "../data/liveRubrics";
import { concepts } from "../data/catalog";
import { expandedConcepts } from "../data/expandedContent";
import { getReviewQuestionById } from "../data/reviewQuestions";
import { allCriteriaList } from "../data/rubrics";
import { masterySummary, sessionGrowthSummary } from "../features/achievements";
import { SelfCheckPanel } from "../features/evidence/SelfCheckPanel";
import {
  getAttemptSource,
  getEffectiveEvaluation,
  getSessionSourceSummary,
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
import { useAppNavigate } from "../navigation";
import {
  currentStep,
  isSelfCheckSession,
  latestAttemptForCurrentStep,
  resolveNextTransition,
} from "../scenarioEngine";
import {
  confirmLocalContract,
  isDocumentPendingServerDelete,
  listLocalContracts,
  readLocalAiSettings,
  resolveMatchingLocalContract,
} from "../services/LocalAIService";
import { mockService } from "../services/mockService";
import { prepareConceptContractWithAutoIndex } from "../services/pdfStudioPipeline";
import {
  getAllConcepts,
  getMaterialConcepts,
  resolveConcept,
} from "../services/workspaceService";
import type {
  LearningMode,
  LocalContractCriterion,
  LocalEvaluationContract,
  RubricScope,
} from "../types";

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
  const [autoPrepStatus, setAutoPrepStatus] = useState<
    "idle" | "preparing" | "ready" | "failed"
  >("idle");
  const [autoPrepError, setAutoPrepError] = useState<string>("");
  const [autoPrepFailKind, setAutoPrepFailKind] = useState<
    "grounding" | "server"
  >("grounding");
  const [autoPrepRetryTick, setAutoPrepRetryTick] = useState(0);
  // P1: Post-diagnosis immutable v(N+1) rubric editor state
  const [showRubricEditor, setShowRubricEditor] = useState(false);
  const [editRubricQ, setEditRubricQ] = useState("");
  const [editRubricCriteria, setEditRubricCriteria] = useState<
    LocalContractCriterion[]
  >([]);
  const [savingRubricV2, setSavingRubricV2] = useState(false);
  const [rubricV2Saved, setRubricV2Saved] =
    useState<LocalEvaluationContract | null>(null);
  const [rubricV2Error, setRubricV2Error] = useState("");
  const localSettings = readLocalAiSettings();

  const [speaking, setSpeaking] = useState(false);
  const [listening, setListening] = useState(false);
  const [interimVoice, setInterimVoice] = useState("");
  const [voiceError, setVoiceError] = useState("");
  const voiceRef = useRef<VoiceSession | null>(null);
  const submittingRef = useRef(false);
  const timelineRef = useRef<HTMLElement>(null);
  const draftRef = useRef(draft);
  const scoreRef = useRef(score);

  useEffect(() => {
    draftRef.current = draft;
    scoreRef.current = score;
  }, [draft, score]);

  useEffect(() => {
    const timeline = timelineRef.current;
    if (timeline) timeline.scrollTop = timeline.scrollHeight;
  }, [session?.id, session?.status, session?.stepIndex, session?.attempts.length, session?.hintLevel]);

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
    setAutoPrepError("");
    setAutoPrepStatus("idle");
    if (aiMode !== "local_ai" || !session?.conceptId) {
      setConfirmedLocalContracts([]);
      return;
    }
    void listLocalContracts({ conceptId: session.conceptId }).then((list) => {
      if (!active) return;
      setConfirmedLocalContracts(list);

      // v4.0 Stage 2: If this is a PDF-backed concept without an existing contract yet,
      // prepare & ground-verify it quietly while the student reads the question and types!
      const isStatic = Boolean(liveRubricFor(session.conceptId, "EXPLAIN"));
      const hasExisting = list.some(
        (c) =>
          c.conceptId === session.conceptId &&
          c.rubricScope === "full_explanation",
      );
      const conceptObj = resolveConcept(session.conceptId, workspace, {
        title: session.conceptTitleSnapshot,
        course: session.subjectTitleSnapshot,
        subjectId: session.subjectId,
      });
      const docIds = [
        ...(session.materialId ? [session.materialId] : []),
        ...(conceptObj.linkedMaterialIds ?? []),
      ].filter(
        (id, idx, arr) =>
          Boolean(id) &&
          arr.indexOf(id) === idx &&
          workspace.materials.some((m) => m.id === id) &&
          !isDocumentPendingServerDelete(id),
      );

      if (
        !isStatic &&
        !hasExisting &&
        docIds.length > 0 &&
        localSettings.selectedChatModel.trim()
      ) {
        setAutoPrepStatus("preparing");
        void prepareConceptContractWithAutoIndex({
          modelName: localSettings.selectedChatModel,
          embeddingModel: localSettings.selectedEmbedModel || undefined,
          conceptId: session.conceptId,
          conceptTitle: conceptObj.title,
          subjectId: session.subjectId ?? conceptObj.subjectId ?? "db",
          documentIds: docIds,
          learningGoal: conceptObj.learningGoal ?? conceptObj.description,
          explainQuestion:
            session.customQuestionText ?? conceptObj.explainQuestion ?? "",
          sourcePages: conceptObj.sourcePages,
          phase: "EXPLAIN",
          rubricScope: "full_explanation",
          autoConfirm: true,
        })
          .then((res) => {
            if (!active) return;
            if (res.autoConfirmed && res.contract) {
              setConfirmedLocalContracts((prev) => [
                res.contract!,
                ...prev.filter(
                  (c) =>
                    !(
                      c.contractId === res.contract!.contractId &&
                      c.version === res.contract!.version
                    ),
                ),
              ]);
              setAutoPrepStatus("ready");
            } else {
              setAutoPrepFailKind("grounding");
              setAutoPrepStatus("failed");
              setAutoPrepError(
                res.groundingReport.failureReasons[0] ??
                  "PDF 원문 근거 인용 또는 질문 일치를 자동으로 확인하지 못했어요.",
              );
            }
          })
          .catch((err) => {
            if (!active) return;
            setAutoPrepFailKind("server");
            setAutoPrepStatus("failed");
            setAutoPrepError(
              err instanceof Error
                ? err.message
                : "원문 기반 평가 기준을 자동으로 준비하지 못했어요.",
            );
          });
      }
    });
    return () => {
      active = false;
    };
  }, [
    aiMode,
    session?.conceptId,
    session?.materialId,
    session?.attempts.length,
    autoPrepRetryTick,
  ]);

  if (!session) {
    return (
      <Empty
        title="학습 기록을 찾을 수 없어요"
        detail="요청한 학습 세션이 없거나 초기화되었어요. 내 강의실로 돌아가 새로 시작해 보세요."
        action={
          <Button onClick={() => navigate("/materials")}>
            내 강의실로 이동
          </Button>
        }
      />
    );
  }

  const allConcepts = getAllConcepts(workspace);
  const sessionConcept = resolveConcept(session.conceptId, workspace, {
    title: session.conceptTitleSnapshot,
    course: session.subjectTitleSnapshot,
    subjectId: session.subjectId,
  });
  const selfCheckMode = isSelfCheckSession(session);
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
  const pdfMaterialConcepts = session.materialId
    ? getMaterialConcepts(session.materialId, workspace)
    : [];
  const nextPdfConcept =
    pdfMaterialConcepts.length > 0
      ? (() => {
          const curIdx = pdfMaterialConcepts.findIndex(
            (c) => c.id === session.conceptId,
          );
          const unmastered = pdfMaterialConcepts.find(
            (c, i) =>
              i > curIdx && !mastery.masteredConceptIds.includes(c.id),
          );
          return (
            unmastered ??
            (curIdx >= 0 && curIdx + 1 < pdfMaterialConcepts.length
              ? pdfMaterialConcepts[curIdx + 1]
              : undefined)
          );
        })()
      : undefined;
  const nextConcept =
    nextPdfConcept ?? resolveConcept(mastery.nextConceptId, workspace);
  const backTarget = session.materialId
    ? `/materials/${encodeURIComponent(session.materialId)}`
    : "/materials";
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
  const reviewCriterionTitles = (session.reviewTargetCriterionIds ?? []).map(
    (cid) =>
      allCriteriaList().find((entry) => entry.criterion.criterionId === cid)
        ?.criterion.title ?? cid,
  );

  const targetScope: RubricScope =
    step?.rubricScope ??
    (session.learningMode === "quick_check"
      ? "quick_check"
      : step?.phase === "TRANSFER"
        ? "transfer"
        : "full_explanation");

  const liveUnsupportedForStep =
    !selfCheckMode &&
    aiMode === "live" &&
    !session.materialId &&
    Boolean(step) &&
    !liveRubricFor(session.conceptId, step!.phase, {
      rubricId: step!.rubricId,
      scope: targetScope,
    });

  const hasStaticLocalSupport =
    Boolean(step) &&
    Boolean(
      liveRubricFor(session.conceptId, step!.phase, {
        rubricId: step!.rubricId,
        scope: targetScope,
      }),
    );

  // P0-01: Strictly resolve matching contract for (conceptId, phase, rubricScope, questionId) — NEVER fallback to [0]!
  const activeLocalContract =
    aiMode === "local_ai" && !hasStaticLocalSupport && step
      ? resolveMatchingLocalContract(confirmedLocalContracts, {
          conceptId: session.conceptId,
          phase: step.phase,
          rubricScope: targetScope,
          questionId: step.questionId,
        })
      : null;

  const linkedMaterialIds = [
    ...(session.materialId ? [session.materialId] : []),
    ...(sessionConcept.linkedMaterialIds ?? []),
  ].filter(
    (id, idx, arr) =>
      Boolean(id) &&
      arr.indexOf(id) === idx &&
      workspace.materials.some((m) => m.id === id),
  );

  const pendingDeleteDoc =
    activeLocalContract?.documentVersions.find((ref) =>
      isDocumentPendingServerDelete(ref.documentId),
    ) ??
    (linkedMaterialIds.find((id) => isDocumentPendingServerDelete(id))
      ? { documentId: linkedMaterialIds.find((id) => isDocumentPendingServerDelete(id))! }
      : null);

  const canAutoPreparePdfContract =
    aiMode === "local_ai" &&
    !hasStaticLocalSupport &&
    !activeLocalContract &&
    linkedMaterialIds.length > 0 &&
    !pendingDeleteDoc &&
    Boolean(localSettings.selectedChatModel.trim()) &&
    autoPrepStatus !== "failed";

  const localAiSupportedForStep =
    aiMode === "local_ai" &&
    (hasStaticLocalSupport ||
      Boolean(activeLocalContract) ||
      canAutoPreparePdfContract) &&
    !pendingDeleteDoc;
  const localAiMissingContract =
    aiMode === "local_ai" &&
    !hasStaticLocalSupport &&
    !activeLocalContract &&
    !canAutoPreparePdfContract;
  const localAiMissingModel =
    aiMode === "local_ai" && !localSettings.selectedChatModel.trim();

  // P0-01: When a confirmed user-material Local AI contract matches, display THAT exact contract's questionText!
  const displayedQuestion =
    activeLocalContract?.questionText?.trim() || step?.question || "";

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
          setSavedNotice("작성하던 설명을 브라우저에 저장했어요.");
        }
      },
      () =>
        setStorageError(
          "브라우저 저장에 실패했어요. 저장 공간 설정을 확인해 주세요.",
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

  const stopMedia = () => {
    if (listening) {
      voiceRef.current?.stop();
      voiceRef.current = null;
      setListening(false);
      setInterimVoice("");
    }
    stopSpeaking();
    setSpeaking(false);
  };

  const handleSubmit = () => {
    if (submittingRef.current || busy || !draft.trim() || submitBlockedByLocalContract) {
      return;
    }
    submittingRef.current = true;
    stopMedia();
    void Promise.resolve(action(session.id, "submit", draft, score)).finally(
      () => {
        submittingRef.current = false;
      },
    );
  };

  const handleSubmitSelfCheck = () => {
    if (submittingRef.current || busy || !draft.trim()) {
      return;
    }
    submittingRef.current = true;
    stopMedia();
    clearError();
    void Promise.resolve(
      action(session.id, "submit_self_check", draft, score),
    ).finally(() => {
      submittingRef.current = false;
    });
  };

  const handleOpenRubricEditor = () => {
    if (!activeLocalContract) return;
    setEditRubricQ(activeLocalContract.questionText);
    setEditRubricCriteria(
      activeLocalContract.criteria.map((c) => ({ ...c })),
    );
    setRubricV2Saved(null);
    setRubricV2Error("");
    setShowRubricEditor(true);
  };

  const editRubricWeightSum = editRubricCriteria.reduce(
    (sum, c) => sum + (Number.isFinite(c.weight) ? c.weight : 0),
    0,
  );
  const editRubricCanSave =
    Boolean(activeLocalContract) &&
    editRubricQ.trim().length >= 5 &&
    editRubricCriteria.length >= 2 &&
    editRubricWeightSum === 100 &&
    editRubricCriteria.some((c) => c.required) &&
    editRubricCriteria.every(
      (c) =>
        c.keyword.trim().length > 0 &&
        c.description.trim().length > 0 &&
        c.weight > 0 &&
        c.evidenceIds.length > 0,
    );

  const handleSaveRubricV2 = async () => {
    if (!activeLocalContract || !editRubricCanSave || savingRubricV2) return;
    setSavingRubricV2(true);
    setRubricV2Error("");
    try {
      const upgraded = await confirmLocalContract({
        contractId: activeLocalContract.contractId,
        conceptId: activeLocalContract.conceptId,
        subjectId: activeLocalContract.subjectId,
        questionText: editRubricQ.trim(),
        phase: activeLocalContract.phase,
        rubricScope: activeLocalContract.rubricScope,
        criteria: editRubricCriteria,
        documentIds: activeLocalContract.documentVersions.map(
          (d) => d.documentId,
        ),
        learningGoal: activeLocalContract.learningGoal,
        possibleMisconceptions: activeLocalContract.possibleMisconceptions,
        transferQuestion: activeLocalContract.transferQuestion,
      });
      setConfirmedLocalContracts((prev) => [upgraded, ...prev]);
      setRubricV2Saved(upgraded);
    } catch (err) {
      setRubricV2Error(
        err instanceof Error
          ? err.message
          : "새 버전 평가 기준 저장에 실패했습니다.",
      );
    } finally {
      setSavingRubricV2(false);
    }
  };

  const handleSaveAndExit = async () => {
    stopMedia();
    if (
      session.status !== "COMPLETED" &&
      session.status !== "REVIEW_REQUIRED" &&
      session.status !== "PAUSED"
    ) {
      await action(session.id, "pause", draft, score);
    }
    navigate("/");
  };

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

  const submitBlockedByLocalContract =
    aiMode === "local_ai" && (localAiMissingContract || Boolean(pendingDeleteDoc));

  const conversationalMode =
    import.meta.env.VITE_LEGACY_OLLAMA !== "true" &&
    aiMode === "live" && !isSelfCheckSession(session) &&
    (session.status === "WAITING_INPUT" || session.status === "SHOWING_RESULT");

  if (conversationalMode && step) {
    const latest = session.attempts.at(-1);
    const evaluation = latest ? getEffectiveEvaluation(latest) : null;
    const confirmed = evaluation?.passed === null ? null
      : evaluation ? evaluation.judgments.filter((item) => item.verdict === "MATCH").length : null;
    const total = evaluation?.judgments.length ?? 0;
    const needs = evaluation?.judgments.filter((item) =>
      item.verdict === "MISCONCEPTION" || item.verdict === "MISSING").slice(0, 2) ?? [];
    const focus = needs[0]?.title;
    const focusEvidence = needs[0]?.evidence?.find((item) => item.groundingKind === "verbatim_quote");
    const optionalHints = [
      "답변에서 원리와 결과를 나누어 보세요.",
      focus ? `‘${focus}’이 답변의 어느 부분과 연결되는지 생각해 보세요.` : "자료에서 관련 원리를 찾아 보세요.",
      focusEvidence?.locator
        ? `${focusEvidence.locator}의 근거를 펼쳐 보고, 그 조건이 달라지면 결과가 어떻게 바뀌는지 설명해 보세요.`
        : "한 가지 예를 들고, 조건이 달라지면 결과가 어떻게 바뀌는지 설명해 보세요.",
    ];
    const material = workspace.materials.find((item) => item.id === session.materialId);
    const materialSource = material?.sourceType;
    const verbatimLabel = materialSource === "pdf_upload" ? "PDF 원문 인용"
      : materialSource === "text_paste" || materialSource === "manual_note" ? "입력한 필기 인용"
        : "자료 원문 인용";
    const evidence = evaluation?.origin === "live"
      ? evaluation.judgments.flatMap((judgment) => judgment.evidence || []) : [];
    const distinctEvidence = evidence.filter((item, i) => evidence.findIndex((other) => other.id === item.id) === i);
    const evidencePage = distinctEvidence.find((item) => item.groundingKind === "verbatim_quote")?.locator;
    const showSupplement = material?.lowTextSlideWarning && materialSource === "pdf_upload" && evaluation &&
      (step.phase === "REVISE" || (step.phase === "EXPLAIN" && session.status === "SHOWING_RESULT"));
    const reference = showSupplement ? [...concepts, ...expandedConcepts].find((concept) =>
      concept.title.toLowerCase() === sessionConcept.title.trim().toLowerCase(),
    ) : undefined;
    return (
      <div className="v42-conversation">
        <header className="v42-conversation-head surface">
          <div>
            <small>{session.materialTitleSnapshot}</small>
            <h1>{sessionConcept.title}</h1>
            {confirmed === null || total === 0 ? (
              <small>{evaluation?.passed === null ? "판정 보류" : "첫 설명 준비 중"}</small>
            ) : (
              <div className="v42-criteria" aria-live="polite">
                <span>핵심 요소 {confirmed}/{total} 반영됨</span>
                <progress value={confirmed} max={total} aria-label="핵심 요소 반영" />
              </div>
            )}
          </div>
          <Button kind="ghost" onClick={() => void handleSaveAndExit()}>저장하고 나가기</Button>
        </header>
        <section ref={timelineRef} className="v42-timeline" aria-label="학습 대화" tabIndex={0}>
          {session.attempts.map((attempt) => {
            const result = getEffectiveEvaluation(attempt);
            const matched = result?.judgments.find((item) => item.verdict === "MATCH");
            return (
              <div className="v42-turn" key={attempt.id}>
                <article className="v42-chat-ai surface"><small>{phaseName[attempt.phase]}</small><p>{attempt.question}</p></article>
                <article className="v42-chat-user"><small>내 설명</small><p>{attempt.answer}</p></article>
                {result && (
                  <article className="v42-chat-ai surface">
                    <small>Gemini 피드백</small>
                    <p>{result.passed === null
                      ? "이번 설명을 충분히 확인하기 어려웠어요. 조금 더 구체적으로 설명하거나 다시 시도해 주세요."
                      : result.summary}</p>
                    {result.passed === false && matched && <p>‘{matched.title}’은 설명에 잘 반영됐어요.</p>}
                    {attempt.id === latest?.id && result.passed === false && needs.length > 0 && (
                      <p>{needs.map((item) => item.title).join(", ")}을 답변과 어떻게 연결할 수 있을까요?</p>
                    )}
                  </article>
                )}
              </div>
            );
          })}
          {evaluation && (
            <details className="v42-chat-ai surface">
              <summary>{evidencePage ? `교재 근거 보기 · ${evidencePage}` : "교재 근거 보기"}</summary>
              {!distinctEvidence.length && <p>이 답변에서 확인된 교재 인용이 아직 없어요.</p>}
              {distinctEvidence.slice(0, 4).map((item) => (
                <blockquote key={item.id}>
                  <small>{item.groundingKind === "verbatim_quote" ? verbatimLabel : item.groundingKind === "ai_summary" ? "AI 요약" : "참고 근거"}</small>
                  <p>{item.quote}</p><small>{item.locator}</small>
                </blockquote>
              ))}
            </details>
          )}
          {reference?.definition && (
            <details className="v42-chat-ai surface">
              <summary>일반 전공 지식 보충</summary>
              <small>Explain-It 개념 사전 · 복습 참고</small>
              <p>{reference.definition}</p>
              <p>평가에는 등록 자료의 근거를 사용해요.</p>
            </details>
          )}
          {session.status === "WAITING_INPUT" && (
            <article className="v42-chat-ai surface">
              <small>{phaseName[step.phase]}</small>
              <p>{displayedQuestion}</p>
              {step.phase === "REVISE" && (
                <div>
                  <Button kind="ghost" disabled={busy || session.hintLevel >= 3} onClick={() => void action(session.id, "hint")}>힌트 보기 ({session.hintLevel}/3)</Button>
                  {session.hintLevel > 0 && <ol>{optionalHints.slice(0, session.hintLevel).map((text) => <li key={text}>{text}</li>)}</ol>}
                </div>
              )}
            </article>
          )}
        </section>
        <section className="v42-composer surface" aria-label="설명 입력">
          {(error || storageError) && <p role="alert">{error || storageError}</p>}
          {session.status === "WAITING_INPUT" ? (
            <>
              <label htmlFor="v42-explanation">내 말로 설명하기</label>
              <textarea id="v42-explanation" rows={3} value={draft} onChange={(event) => {
                const value = event.currentTarget.value;
                setDraft(value);
                persistDraft(value, score, false);
              }} disabled={busy} />
              <div className="v36-inline-actions">
                <Button onClick={handleSubmit} disabled={busy || !draft.trim()}>
                  {busy ? "평가 중..." : error ? "다시 시도" : "설명 제출하기"}
                </Button>
                {busy && activeRunId && (
                  <Button kind="ghost" onClick={() => void cancelActiveEvaluation()}>평가 취소</Button>
                )}
                {error && !busy && (
                  <Button kind="ghost" onClick={async () => {
                    await action(session.id, "pause", draft, score);
                    navigate("/demo");
                  }}>별도 체험 시작</Button>
                )}
              </div>
            </>
          ) : nextTransition && (
            <Button onClick={() => void action(session.id, "continue")} disabled={busy}>
              {nextTransition.nextPhase === "TRANSFER" ? "응용 확인하기"
                : nextTransition.nextPhase === "REVISE" || nextTransition.kind === "RETRY_SAME_STEP" ? "다시 설명하기"
                  : "결과 확인하기"}
            </Button>
          )}
        </section>
      </div>
    );
  }

  return (
    <div>
      {/* Calm Focus Mode Topbar */}
      <header className="v36-focus-bar" aria-label="집중 학습 상단 바">
        <div className="v36-focus-bar-left">
          <Button
            kind="ghost"
            onClick={() => {
              stopMedia();
              navigate(backTarget);
            }}
            ariaLabel={
              session.materialId
                ? "강의자료 로드맵으로 뒤로 가기"
                : "내 강의실로 뒤로 가기"
            }
          >
            <Icon name="arrowLeft" size={16} /> 뒤로 가기
          </Button>
          <div className="v36-focus-concept">
            <small>
              {sessionConcept.course}
              {session.materialTitleSnapshot
                ? ` · ${session.materialTitleSnapshot}`
                : ""}
            </small>
            <strong>{sessionConcept.title}</strong>
          </div>
        </div>

        <div className="v36-inline-actions">
          {session.status !== "COMPLETED" &&
            session.status !== "REVIEW_REQUIRED" && (
              <Button
                kind="secondary"
                onClick={() => {
                  if (session.status === "PAUSED") {
                    void action(session.id, "resume");
                  } else {
                    void handleSaveAndExit();
                  }
                }}
              >
                <Icon
                  name={session.status === "PAUSED" ? "play" : "pause"}
                  size={15}
                />
                {session.status === "PAUSED"
                  ? "이어서 학습하기"
                  : "저장하고 나가기"}
              </Button>
            )}
          {session.status === "COMPLETED" && (
            <Button kind="ghost" onClick={() => navigate("/")}>
              홈으로
            </Button>
          )}
        </div>
      </header>

      {/* 4-Step Learning Progress */}
      <LearningProgress
        session={session}
        currentPhase={step?.phase}
        isQuickCheck={isQuickCheck}
        isTargetedReview={isTargetedReview}
      />

      {storageError && (
        <div style={{ marginBottom: "16px" }}>
          <ErrorState title="저장 오류" detail={storageError} />
        </div>
      )}

      {/* Paused Screen */}
      {session.status === "PAUSED" ? (
        <section className="v36-card" style={{ textAlign: "center", padding: "40px 24px" }}>
          <Badge tone="violet">임시 저장됨</Badge>
          <h2 style={{ margin: "12px 0 8px" }}>여기까지 안전하게 저장했어요</h2>
          <p className="v36-subcopy" style={{ marginBottom: "24px" }}>
            작성하던 설명과 현재 단계가 이 브라우저에 보관되어 있어요.
          </p>
          <div className="v36-inline-actions" style={{ justifyContent: "center" }}>
            <Button onClick={() => void action(session.id, "resume")}>
              <Icon name="play" size={16} /> 이어서 학습하기
            </Button>
            <Button kind="secondary" onClick={() => navigate("/")}>
              홈으로 돌아가기
            </Button>
          </div>
        </section>
      ) : session.status === "COMPLETED" && growth ? (
        <LearningResult
          session={session}
          concept={sessionConcept}
          growth={growth}
          selfCheckMode={selfCheckMode}
          workspace={workspace}
          nextConcept={nextConcept}
          nextReview={nextReview}
          onSaveSelfCheck={(attemptId, items, note) =>
            saveSelfCheck(session.id, attemptId, items, note)
          }
          onStartDeepFromQuickCheck={() =>
            void start(
              session.scenarioId,
              session.conceptId,
              session.mode,
              "deep",
            )
          }
          onStartNextConcept={() => {
            if (nextPdfConcept && session.materialId) {
              void start(
                "misconception",
                nextPdfConcept.id,
                "free",
                "deep",
                undefined,
                undefined,
                {
                  subjectId: session.subjectId,
                  subjectTitleSnapshot: sessionConcept.course,
                  conceptTitleSnapshot: nextPdfConcept.title,
                  materialId: session.materialId,
                  materialTitleSnapshot: session.materialTitleSnapshot,
                  customQuestionText: nextPdfConcept.explainQuestion,
                  customTransferQuestionText: nextPdfConcept.transferQuestion,
                  sessionEvaluationMode:
                    aiMode === "local_ai" ? "live_ai" : "self_check",
                },
              );
            } else {
              void start(
                mastery.nextScenarioId,
                mastery.nextConceptId,
                aiMode === "mock" ? "guided" : "free",
                "deep",
              );
            }
          }}
          onStartNextReview={
            nextReview
              ? () =>
                  void start(
                    nextReview.scenarioId,
                    nextReview.conceptId,
                    aiMode === "mock" ? "guided" : "free",
                    "review",
                    nextReview.parentSessionId,
                    {
                      targetCriterionIds: nextReview.targetCriterionIds,
                      reviewQuestionId: nextReview.reviewQuestionId,
                      basisSource: nextReview.source,
                      reasonText: nextReview.reasonText,
                    },
                  )
              : undefined
          }
          onOpenHistory={() => navigate("/history")}
          onOpenLearn={() => navigate(backTarget)}
        />
      ) : (
        /* Active Session Column: Explain / Revise / Transfer Input & Diagnosis Result */
        <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
          {session.status === "WAITING_INPUT" && step && (
            <>
              {/* Targeted Review context banner if reviewing weak criteria */}
              {learningMode === "review" && reviewCriterionTitles.length > 0 && (
                <section
                  className="v36-card"
                  style={{ padding: "16px 20px" }}
                  aria-label="복습 대상 안내"
                >
                  <div className="v36-inline-actions" style={{ marginBottom: "6px" }}>
                    <Badge tone="violet">취약 개념 복습</Badge>
                    <Badge tone="amber">
                      보완 항목: {reviewCriterionTitles.join(", ")}
                    </Badge>
                  </div>
                  {session.reviewReasonText && (
                    <p className="v36-subcopy" style={{ margin: 0 }}>
                      {session.reviewReasonText}
                    </p>
                  )}
                </section>
              )}

              {/* Question Card */}
              <QuestionCard
                question={displayedQuestion}
                phase={step.phase}
                stepNumber={session.stepIndex + 1}
                canSpeak={canSpeak}
                speaking={speaking}
                onToggleSpeak={() => toggleReadQuestion(displayedQuestion)}
                contractSourceLabel={
                  activeLocalContract
                    ? activeLocalContract.trustLevel === "auto_verified_from_pdf"
                      ? `PDF 원문 기반 AI 생성 기준 · v${activeLocalContract.version}`
                      : `내가 검토한 기준 · v${activeLocalContract.version}`
                    : autoPrepStatus === "preparing"
                      ? "PDF 원문 기반 평가 기준을 백그라운드에서 준비하고 있어요..."
                      : undefined
                }
              />

              {step.phase === "REVISE" && revisionCoach ? (
                <div className="v41-revise-split">
                  {/* Left Sticky Column (Desktop): Previous Explanation & AI Findings */}
                  <aside
                    className="v41-revise-left"
                    aria-label="이전 설명 및 AI 진단 요약"
                  >
                    <section className="v41-prev-card">
                      <div>
                        <span className="eyebrow">이전 설명 참고</span>
                        <h3>내가 먼저 작성한 설명과 보완할 부분</h3>
                      </div>

                      {previousAttempt?.answer && (
                        <details className="user-answer-details" open>
                          <summary
                            style={{
                              cursor: "pointer",
                              fontWeight: 600,
                              fontSize: "13.5px",
                              color: "var(--color-text-secondary)",
                              marginBottom: "8px",
                            }}
                          >
                            이전 답변 확인하기
                          </summary>
                          <div className="v41-prev-answer-box">
                            {previousAttempt.answer}
                          </div>
                        </details>
                      )}

                      {(revisionCoach.misconceptions.length > 0 ||
                        revisionCoach.missing.length > 0) && (
                        <ul className="v41-finding-list">
                          {revisionCoach.misconceptions.map((item) => {
                            const prevJudgment =
                              previousAttempt?.evaluation?.judgments.find(
                                (j) => j.code === item.code,
                              );
                            const ev = prevJudgment?.evidence?.[0];
                            return (
                              <li
                                className="v41-finding-item misconception"
                                key={item.code}
                              >
                                <strong>
                                  <Icon name="xCircle" size={15} />
                                  다르게 이해한 개념 · {item.title}
                                </strong>
                                <p>{item.reason}</p>
                                {ev && (
                                  <small className="citation-badge">
                                    근거: {ev.source} ({ev.locator})
                                  </small>
                                )}
                              </li>
                            );
                          })}
                          {revisionCoach.missing.map((item) => (
                            <li
                              className="v41-finding-item missing"
                              key={item.code}
                            >
                              <strong>
                                <Icon name="alert" size={15} />
                                설명에 빠진 개념 · {item.title}
                              </strong>
                              <p>{item.reason}</p>
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>
                  </aside>

                  {/* Right Main Column (Desktop): Correction Question, Hint & Revision Editor */}
                  <div className="v41-revise-right">
                    <CorrectionQuestion
                      coach={revisionCoach}
                      canSpeak={canSpeak}
                      onSpeakQuestion={(text) => toggleReadQuestion(text)}
                    />

                    {/* Progressive Optional Hints — STRICTLY REVISE ONLY */}
                    <HintDisclosure
                      conceptId={session.conceptId}
                      hintLevel={session.hintLevel}
                      busy={busy}
                      onRequestHint={() => void action(session.id, "hint")}
                    />

                    {error && (
                      <ErrorState
                        title="AI 진단을 완료하지 못했어요"
                        detail={`${error} 작성한 설명(${draft.trim().length}자)은 안전하게 보관되어 있어요.`}
                        actions={
                          <>
                            <Button
                              kind="secondary"
                              disabled={busy || !draft.trim()}
                              onClick={handleSubmit}
                            >
                              다시 시도하기
                            </Button>
                            {aiMode === "local_ai" && (
                              <Button
                                kind="secondary"
                                disabled={busy || !draft.trim()}
                                onClick={handleSubmitSelfCheck}
                              >
                                자기점검으로 진행
                              </Button>
                            )}
                            {aiMode !== "mock" && (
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
                              onClick={() => void handleSaveAndExit()}
                            >
                              저장하고 나가기
                            </Button>
                          </>
                        }
                      />
                    )}

                    <ExplanationEditor
                      draft={draft}
                      onChange={(val) => {
                        setDraft(val);
                        persistDraft(val, score, false);
                      }}
                      onSubmitShortcut={() => {
                        if (!submitBlockedByLocalContract) handleSubmit();
                      }}
                      onSaveDraft={() => persistDraft(draft, score, true)}
                      canListen={canListen}
                      listening={listening}
                      interimVoice={interimVoice}
                      voiceError={voiceError}
                      onToggleVoice={toggleVoiceInput}
                      autoSaved={autoSaved}
                      savedNotice={savedNotice}
                      aiMode={aiMode}
                      busy={busy}
                      showSampleFill={
                        !selfCheckMode &&
                        session.mode !== "free" &&
                        aiMode === "mock" &&
                        Boolean(step.sampleAnswer)
                      }
                      onFillSample={() => {
                        const sample = step.sampleAnswer ?? "";
                        setDraft(sample);
                        setDraftUsedSample(true);
                        persistDraft(sample, score, false, {
                          usedSampleAnswer: true,
                        });
                      }}
                      draftUsedSample={draftUsedSample}
                      onClearSampleDraft={() => {
                        setDraft("");
                        setDraftUsedSample(false);
                        persistDraft("", score, false, {
                          usedSampleAnswer: false,
                        });
                      }}
                      helperNote={
                        localAiSupportedForStep
                          ? "왼쪽의 보완 포인트를 참고해 내 말로 다시 설명해 보세요."
                          : selfCheckMode
                            ? "제출 후 자료 근거와 자기점검 체크리스트를 확인할 수 있어요."
                            : undefined
                      }
                    />

                    <ConfidenceSelector
                      score={score}
                      onChange={(next) => {
                        setScore(next);
                        persistDraft(draft, next, false);
                      }}
                    />

                    <div className="v36-submit-footer">
                      <span
                        style={{
                          fontSize: "13.5px",
                          color: "var(--color-text-secondary)",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "7px",
                        }}
                      >
                        <Icon name="shield" size={15} />
                        {!draft.trim()
                          ? "수정 설명을 한 줄 이상 적으면 제출할 수 있어요."
                          : aiMode === "local_ai"
                            ? localAiSupportedForStep
                              ? `로컬 AI (${localSettings.selectedChatModel || "모델 확인 필요"}) 재진단`
                              : "확정 평가 기준이 없어 자기점검으로 진행해 주세요."
                            : selfCheckMode
                              ? "제출 후 자기점검 체크리스트로 이해도를 확인해요."
                              : aiMode === "live"
                                ? "실제 AI 재진단"
                                : "체험 모드 시연 재진단"}
                      </span>
                      <div className="v36-inline-actions">
                        {submitBlockedByLocalContract && (
                          <Button
                            kind="secondary"
                            disabled={busy || !draft.trim()}
                            onClick={handleSubmitSelfCheck}
                          >
                            자기점검으로 제출
                          </Button>
                        )}
                        <Button
                          disabled={
                            busy || !draft.trim() || submitBlockedByLocalContract
                          }
                          onClick={handleSubmit}
                        >
                          {busy ? "재진단 준비 중..." : "설명 제출하기"}{" "}
                          <Icon name="arrow" size={16} />
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <>
              {/* Step 3 Socratic Correction Question (fallback if non-REVISE) */}
              {revisionCoach && (
                <CorrectionQuestion
                  coach={revisionCoach}
                  previousAnswer={previousAttempt?.answer}
                  canSpeak={canSpeak}
                  onSpeakQuestion={(text) => toggleReadQuestion(text)}
                />
              )}

              {/* Progressive Optional Hints — STRICTLY REVISE ONLY (never EXPLAIN or TRANSFER) */}
              {step.phase === "REVISE" && (
                <HintDisclosure
                  conceptId={session.conceptId}
                  hintLevel={session.hintLevel}
                  busy={busy}
                  onRequestHint={() => void action(session.id, "hint")}
                />
              )}

              {/* P0-01 & P0-03 Local AI Contract / Model / Delete Sync Guards */}
              {aiMode === "local_ai" &&
                (localAiMissingModel ||
                  localAiMissingContract ||
                  pendingDeleteDoc) && (
                  <ErrorState
                    title={
                      pendingDeleteDoc
                        ? "삭제된 학습자료의 동기화가 필요해요"
                        : localAiMissingModel
                          ? "로컬 AI 모델이 아직 선택되지 않았어요"
                          : autoPrepStatus === "failed"
                            ? autoPrepFailKind === "server"
                              ? "로컬 자료 색인 또는 AI 기준 준비를 완료하지 못했어요"
                              : "PDF 원문 기반 평가 기준 자동 검증을 통과하지 못했어요"
                            : "이 질문에 일치하는 확정 평가 기준이 없어요"
                    }
                    detail={
                      pendingDeleteDoc
                        ? "삭제한 자료의 서버 색인 동기화가 끝나지 않아 로컬 AI 평가를 잠시 중단했어요. '내 강의실'에서 삭제 동기화를 마무리해 주세요."
                        : localAiMissingModel
                          ? "설정 > AI 설정에서 로컬 AI 모델을 선택하거나, 아래 버튼으로 자기점검·체험 모드를 이용할 수 있어요."
                          : autoPrepStatus === "failed"
                            ? `${autoPrepError || "원문 인용 또는 질문 일치를 자동으로 확인하지 못해 임의 평가를 중단했어요."} 다시 시도하거나 강의자료 상세에서 확인·자기점검으로 학습할 수 있어요.`
                            : "이 개념의 현재 단계 질문과 일치하는 평가 기준이 아직 없어요. 내 강의실에서 자료를 준비하거나 자기점검으로 학습할 수 있어요."
                    }
                    actions={
                      <>
                        {autoPrepStatus === "failed" && !pendingDeleteDoc && !localAiMissingModel && (
                          <Button
                            kind="secondary"
                            onClick={() => setAutoPrepRetryTick((n) => n + 1)}
                          >
                            다시 시도하기
                          </Button>
                        )}
                        {localAiMissingModel && (
                          <Button
                            kind="secondary"
                            onClick={() => navigate("/settings")}
                          >
                            AI 설정 열기
                          </Button>
                        )}
                        {(localAiMissingContract || pendingDeleteDoc) && (
                          <Button
                            kind="secondary"
                            onClick={() => navigate(backTarget)}
                          >
                            {session.materialId
                              ? "강의자료 상세로 이동"
                              : "내 강의실로 이동"}
                          </Button>
                        )}
                        {localAiMissingContract && (
                          <Button
                            kind="secondary"
                            disabled={busy || !draft.trim()}
                            onClick={handleSubmitSelfCheck}
                          >
                            자기점검으로 진행
                          </Button>
                        )}
                        <Button
                          kind="ghost"
                          onClick={() => {
                            setAiMode("mock");
                            clearError();
                          }}
                        >
                          체험 모드로 전환
                        </Button>
                      </>
                    }
                  />
                )}

              {liveUnsupportedForStep && (
                <ErrorState
                  title="이 개념은 현재 외부 AI 평가를 지원하지 않아요"
                  detail="현재 외부 AI 모드는 데이터베이스 기본 4개 개념을 지원해요. 체험 모드로 전환하거나 로컬 AI 모드를 이용해 보세요."
                  actions={
                    <Button
                      kind="secondary"
                      onClick={() => {
                        setAiMode("mock");
                        clearError();
                      }}
                    >
                      체험 모드로 전환
                    </Button>
                  }
                />
              )}

              {/* UX-12 Error Recovery Banner preserving draft */}
              {error && (
                <ErrorState
                  title="AI 진단을 완료하지 못했어요"
                  detail={`${error} 작성한 설명(${draft.trim().length}자)은 안전하게 보관되어 있어요.`}
                  actions={
                    <>
                      <Button
                        kind="secondary"
                        disabled={busy || !draft.trim()}
                        onClick={handleSubmit}
                      >
                        다시 시도하기
                      </Button>
                      {aiMode === "local_ai" && (
                        <Button
                          kind="secondary"
                          disabled={busy || !draft.trim()}
                          onClick={handleSubmitSelfCheck}
                        >
                          자기점검으로 진행
                        </Button>
                      )}
                      {aiMode !== "mock" && (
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
                        onClick={() => void handleSaveAndExit()}
                      >
                        저장하고 나가기
                      </Button>
                    </>
                  }
                />
              )}

              {/* Explanation Editor */}
              <ExplanationEditor
                draft={draft}
                onChange={(val) => {
                  setDraft(val);
                  persistDraft(val, score, false);
                }}
                onSubmitShortcut={() => {
                  if (!submitBlockedByLocalContract) handleSubmit();
                }}
                onSaveDraft={() => persistDraft(draft, score, true)}
                canListen={canListen}
                listening={listening}
                interimVoice={interimVoice}
                voiceError={voiceError}
                onToggleVoice={toggleVoiceInput}
                autoSaved={autoSaved}
                savedNotice={savedNotice}
                aiMode={aiMode}
                busy={busy}
                showSampleFill={
                  !selfCheckMode &&
                  session.mode !== "free" &&
                  aiMode === "mock" &&
                  Boolean(step.sampleAnswer)
                }
                onFillSample={() => {
                  const sample = step.sampleAnswer ?? "";
                  setDraft(sample);
                  setDraftUsedSample(true);
                  persistDraft(sample, score, false, {
                    usedSampleAnswer: true,
                  });
                }}
                draftUsedSample={draftUsedSample}
                onClearSampleDraft={() => {
                  setDraft("");
                  setDraftUsedSample(false);
                  persistDraft("", score, false, { usedSampleAnswer: false });
                }}
                helperNote={
                  localAiSupportedForStep
                    ? "내 PC 로컬 AI와 강의자료 근거로 분석해요 (외부 비용 없음)."
                    : selfCheckMode
                      ? "제출 후 자료 근거와 자기점검 체크리스트를 확인할 수 있어요."
                      : aiMode === "live"
                        ? "실제 AI 평가에서는 예시 자동 입력이 비활성화돼요."
                        : undefined
                }
              />

              {/* 3-Choice Confidence Selector */}
              <ConfidenceSelector
                score={score}
                onChange={(next) => {
                  setScore(next);
                  persistDraft(draft, next, false);
                }}
              />

              {/* Calm Submit Footer */}
              <div className="v36-submit-footer">
                <span
                  style={{
                    fontSize: "13.5px",
                    color: "var(--color-text-secondary)",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "7px",
                  }}
                >
                  <Icon name="shield" size={15} />
                  {!draft.trim()
                    ? "설명을 한 줄 이상 적으면 제출할 수 있어요."
                    : aiMode === "local_ai"
                      ? localAiSupportedForStep
                        ? `로컬 AI (${localSettings.selectedChatModel || "모델 확인 필요"}) 진단`
                        : "확정 평가 기준이 없어 자기점검으로 진행하거나 자료를 준비해 주세요."
                      : selfCheckMode
                        ? "제출 후 자기점검 체크리스트로 이해도를 확인해요."
                        : aiMode === "live"
                          ? "실제 AI 진단"
                          : "체험 모드 시연 진단"}
                </span>
                <div className="v36-inline-actions">
                  {submitBlockedByLocalContract && (
                    <Button
                      kind="secondary"
                      disabled={busy || !draft.trim()}
                      onClick={handleSubmitSelfCheck}
                    >
                      자기점검으로 제출
                    </Button>
                  )}
                  <Button
                    disabled={
                      busy || !draft.trim() || submitBlockedByLocalContract
                    }
                    onClick={handleSubmit}
                  >
                    {busy ? "진단 준비 중..." : "설명 제출하기"}{" "}
                    <Icon name="arrow" size={16} />
                  </Button>
                </div>
              </div>
                </>
              )}
            </>
          )}

          {/* Calm Evaluation Progress + Collapsible Execution Details */}
          <EvaluationProgress
            busy={busy}
            aiMode={aiMode}
            activeRunId={activeRunId}
            workflowEvents={workflowEvents}
            onCancel={() => void cancelActiveEvaluation()}
          />

          {/* Step 2 / Step 3 Diagnosis Result */}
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
                      session.attempts.filter((a) => a.phase === "REVISE")
                        .length
                    }
                  />
                )}

                {/* P1: Post-Diagnosis Immutable v(N+1) Rubric Inspection & Edit (never overwrites v1 history!) */}
                {aiMode === "local_ai" &&
                  getAttemptSource(attempt) === "local_ai_user" &&
                  activeLocalContract && (
                    <section
                      className="v4-rubric-edit-panel"
                      aria-label="평가 기준 검토 및 새 버전 수정"
                    >
                      <div className="v4-rubric-edit-head">
                        <div>
                          <strong>
                            이 평가 기준이 PDF 원문과 다르게 느껴지시나요?
                          </strong>
                          <p className="v36-subcopy" style={{ marginTop: "4px" }}>
                            기존 기준(v{activeLocalContract.version})과 이전 진단
                            기록은 그대로 보존되며, 수정 시 불변 새 버전(v
                            {activeLocalContract.version + 1})으로 저장돼요. 서로
                            다른 버전 간 점수는 직접 비교하지 않습니다.
                          </p>
                        </div>
                        <Button
                          kind="secondary"
                          onClick={() =>
                            showRubricEditor
                              ? setShowRubricEditor(false)
                              : handleOpenRubricEditor()
                          }
                        >
                          <Icon name="edit" size={14} />
                          {showRubricEditor
                            ? "기준 편집 닫기"
                            : `기준 수정 (v${activeLocalContract.version + 1})`}
                        </Button>
                      </div>

                      {rubricV2Saved && (
                        <div className="pre-submit-warning" role="status">
                          <Icon name="check" size={16} />
                          <div>
                            <strong>
                              내가 검토한 기준 v{rubricV2Saved.version}을
                              저장했어요 (이전 v{rubricV2Saved.version - 1} 기록
                              보존됨).
                            </strong>
                            <div style={{ marginTop: "8px" }}>
                              <Button
                                kind="secondary"
                                onClick={() => {
                                  setShowRubricEditor(false);
                                  void start(
                                    "misconception",
                                    session.conceptId,
                                    "free",
                                    "deep",
                                    undefined,
                                    undefined,
                                    {
                                      subjectId: session.subjectId,
                                      subjectTitleSnapshot:
                                        sessionConcept.course,
                                      conceptTitleSnapshot:
                                        sessionConcept.title,
                                      materialId: session.materialId,
                                      materialTitleSnapshot:
                                        session.materialTitleSnapshot,
                                      customQuestionText:
                                        rubricV2Saved.questionText,
                                      sessionEvaluationMode: "live_ai",
                                    },
                                  );
                                }}
                              >
                                새 기준(v{rubricV2Saved.version})으로 새 학습
                                시작 <Icon name="arrow" size={14} />
                              </Button>
                            </div>
                          </div>
                        </div>
                      )}

                      {rubricV2Error && (
                        <ErrorState
                          title="새 버전 기준 저장 실패"
                          detail={rubricV2Error}
                        />
                      )}

                      {showRubricEditor && (
                        <div className="contract-draft-editor">
                          <div className="review-rec-head">
                            <Badge
                              tone={
                                editRubricWeightSum === 100 ? "green" : "amber"
                              }
                            >
                              가중치 합계: {editRubricWeightSum}/100
                            </Badge>
                            <Badge tone="slate">
                              기존 v{activeLocalContract.version} 기록 불변 보존
                            </Badge>
                          </div>
                          <label className="ws-field">
                            <span>역설명 질문</span>
                            <textarea
                              rows={2}
                              value={editRubricQ}
                              onChange={(e) => setEditRubricQ(e.target.value)}
                            />
                          </label>
                          <div className="draft-criteria-list">
                            {editRubricCriteria.map((cr, idx) => (
                              <div className="draft-criterion-row" key={cr.id}>
                                <div className="draft-criterion-grid">
                                  <input
                                    value={cr.keyword}
                                    aria-label={`수정 항목 ${idx + 1} 제목`}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setEditRubricCriteria((prev) =>
                                        prev.map((item, i) =>
                                          i === idx
                                            ? { ...item, keyword: val }
                                            : item,
                                        ),
                                      );
                                    }}
                                  />
                                  <input
                                    type="number"
                                    min={5}
                                    max={100}
                                    value={cr.weight}
                                    aria-label={`수정 항목 ${idx + 1} 가중치`}
                                    onChange={(e) => {
                                      const val = Number(e.target.value) || 0;
                                      setEditRubricCriteria((prev) =>
                                        prev.map((item, i) =>
                                          i === idx
                                            ? { ...item, weight: val }
                                            : item,
                                        ),
                                      );
                                    }}
                                  />
                                  <label className="ws-inline-check">
                                    <input
                                      type="checkbox"
                                      checked={cr.required}
                                      onChange={(e) => {
                                        const checked = e.target.checked;
                                        setEditRubricCriteria((prev) =>
                                          prev.map((item, i) =>
                                            i === idx
                                              ? { ...item, required: checked }
                                              : item,
                                          ),
                                        );
                                      }}
                                    />
                                    <span>필수</span>
                                  </label>
                                </div>
                                <input
                                  value={cr.description}
                                  aria-label={`수정 항목 ${idx + 1} 설명`}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setEditRubricCriteria((prev) =>
                                      prev.map((item, i) =>
                                        i === idx
                                          ? { ...item, description: val }
                                          : item,
                                      ),
                                    );
                                  }}
                                />
                              </div>
                            ))}
                          </div>
                          <div className="wizard-actions">
                            <Button
                              kind="ghost"
                              onClick={() => setShowRubricEditor(false)}
                            >
                              취소
                            </Button>
                            <Button
                              disabled={!editRubricCanSave || savingRubricV2}
                              onClick={() => void handleSaveRubricV2()}
                            >
                              {savingRubricV2
                                ? "저장 중..."
                                : `새 버전(v${activeLocalContract.version + 1})으로 저장`}
                            </Button>
                          </div>
                        </div>
                      )}
                    </section>
                  )}

                {session.status === "REVIEW_REQUIRED" ? (
                  <section
                    className="v36-card"
                    role="status"
                    style={{
                      background: "var(--color-neutral-bg)",
                      borderColor: "var(--color-neutral-border)",
                    }}
                  >
                    <div className="v36-card-head" style={{ marginBottom: "8px" }}>
                      <div>
                        <Badge tone="slate">판정 보류 · 추가 확인 필요</Badge>
                        <h3 style={{ marginTop: "8px" }}>
                          현재 자료만으로는 자동 판정을 확정하기 어려워요
                        </h3>
                      </div>
                    </div>
                    <p className="v36-subcopy" style={{ marginBottom: "16px" }}>
                      근거가 부족하거나 충돌하여 점수를 임의로 부여하지 않았어요.
                      학습 기록에 안전하게 보관되었으며, 자료를 보완한 뒤 다시
                      학습할 수 있어요.
                    </p>
                    <div className="v36-inline-actions">
                      <Button
                        kind="secondary"
                        onClick={() => navigate(backTarget)}
                      >
                        다른 개념 학습하기
                      </Button>
                      <Button
                        kind="ghost"
                        onClick={() => navigate("/history")}
                      >
                        학습 기록 보기
                      </Button>
                    </div>
                  </section>
                ) : (
                  <div className="v36-submit-footer">
                    <div>
                      <strong style={{ display: "block", fontSize: "15.5px" }}>
                        {nextTransition?.kind === "AWAIT_SELF_CHECK"
                          ? "필수 자기점검 항목을 선택해 주세요"
                          : nextTransition?.kind === "RETRY_SAME_STEP"
                            ? "부족한 개념을 보완해 다시 설명해 볼까요?"
                            : nextTransition?.kind === "ADVANCE" &&
                                nextTransition.nextPhase === "REVISE"
                              ? "다르게 이해했거나 빠진 개념을 다시 설명해 볼까요?"
                              : nextTransition?.kind === "ADVANCE" &&
                                  nextTransition.nextPhase === "TRANSFER"
                                ? "새로운 상황에 배운 개념을 적용해 볼까요?"
                                : "최종 학습 결과를 확인해 보세요"}
                      </strong>
                      <p className="v36-subcopy" style={{ marginTop: "3px" }}>
                        {nextTransition?.kind === "AWAIT_SELF_CHECK"
                          ? `필수 점검 항목 ${nextTransition.uncheckedRequiredCount ?? 1}개를 체크하면 다음 단계로 이어져요.`
                          : "진단 내용을 확인했다면 아래 버튼으로 다음 단계를 진행하세요."}
                      </p>
                    </div>
                    <div className="v36-inline-actions">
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
                          점검 건너뛰고 기록하기{" "}
                          <Icon name="arrow" size={16} />
                        </Button>
                      ) : (
                        <Button
                          onClick={() => void action(session.id, "continue")}
                        >
                          {isQuickCheck
                            ? "결과 확인하기"
                            : nextTransition?.kind === "RETRY_SAME_STEP" ||
                                (nextTransition?.kind === "ADVANCE" &&
                                  nextTransition.nextPhase === "REVISE")
                              ? "다시 설명하기"
                              : nextTransition?.kind === "ADVANCE" &&
                                  nextTransition.nextPhase === "TRANSFER"
                                ? "응용 확인하기"
                                : "결과 확인하기"}{" "}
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
