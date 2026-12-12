import { distinctTransfer } from "../features/learningIntegrity";
import { liveRubricFor } from "../data/liveRubrics";
import {
  canUseForLiveAnalytics,
  getAttemptSource,
  getEffectiveEvaluation,
  getRubricScope,
} from "../features/evaluationSource";
import { generateStableId } from "../infrastructure/id";
import {
  canSubmit,
  currentStep,
  isSelfCheckSession,
  submit,
} from "../scenarioEngine";
import { readState, writeState } from "../storage";
import type {
  LearningService,
  LearningSession,
  RubricScope,
  WorkflowEvent,
} from "../types";
import { evaluateLive } from "./LiveAIService";
import {
  evaluateWithLocalAI,
  GEMINI_MATERIAL_MODEL,
  getRunEvents,
  isDocumentPendingServerDelete,
  listLocalContracts,
  LocalAIError,
  readLocalAiSettings,
  resolveMatchingLocalContract,
} from "./LocalAIService";
import { mockService } from "./mockService";
import { prepareConceptContractWithAutoIndex } from "./pdfStudioPipeline";
import { readWorkspaceState, resolveConcept } from "./workspaceService";

export type AiMode = "mock" | "local_ai" | "live";

export interface LearningServiceHooks {
  onRunStarted?: (runId: string, controller: AbortController) => void;
  onEventsUpdated?: (runId: string, events: WorkflowEvent[]) => void;
  onRunFinished?: (runId: string) => void;
}

export interface RetryIsolationScope {
  evaluationSource?: "live_user" | "local_ai_user";
  provider?: "gemini" | "ollama";
  modelName?: string;
  contractId?: string;
  contractVersion?: number;
}

/**
 * Counts consecutive unresolved Live/Local AI RETRY attempts for the same concept & rubric scope
 * AFTER the latest PASS for that (conceptId, scope) — P1-03: isolated by model & contract when provided!
 */
export function countConsecutiveLiveRetries(
  sessions: LearningSession[],
  conceptId: string,
  targetScope: RubricScope,
  isolation?: RetryIsolationScope,
): number {
  const liveAttempts = sessions
    .filter((s) => s.origin !== "sample" && s.conceptId === conceptId)
    .flatMap((s) => s.attempts)
    .filter((a) => {
      if (!canUseForLiveAnalytics(a) || getRubricScope(a) !== targetScope) {
        return false;
      }
      if (isolation?.evaluationSource && a.evaluationSource !== isolation.evaluationSource) {
        return false;
      }
      if (isolation?.provider && (a.provider ?? "") !== isolation.provider) {
        return false;
      }
      if (isolation?.modelName && (a.modelName ?? "") !== isolation.modelName) {
        return false;
      }
      if (isolation?.contractId && (a.contractId ?? "") !== isolation.contractId) {
        return false;
      }
      if (
        typeof isolation?.contractVersion === "number" &&
        (a.contractVersion ?? 0) !== isolation.contractVersion
      ) {
        return false;
      }
      return true;
    })
    .sort((a, b) => a.submittedAt.localeCompare(b.submittedAt));

  let retriesSincePass = 0;
  for (const attempt of liveAttempts) {
    const ev = getEffectiveEvaluation(attempt);
    if (!ev || ev.origin !== "live") continue;
    if (ev.decision === "PASS") {
      retriesSincePass = 0;
    } else if (ev.decision === "RETRY") {
      retriesSincePass += 1;
    }
  }
  return retriesSincePass;
}

function confirmGeminiAnswerTransfer(sessionId: string, includesMaterial: boolean): boolean {
  const consentKey = "explain-it-gemini-transfer:" + sessionId;
  let accepted = false;
  try { accepted = sessionStorage.getItem(consentKey) === "1"; } catch { /* ask if unavailable */ }
  if (!accepted) {
    const notice = includesMaterial
      ? "이 학습 세션의 답변과 현재 강의자료의 관련 텍스트를 Google Gemini에 전송해요. 개인정보를 빼고 계속할까요?"
      : "이 학습 세션의 답변을 Google Gemini에 전송해요. 개인정보를 빼고 계속할까요?";
    if (!window.confirm(notice)) return false;
    try { sessionStorage.setItem(consentKey, "1"); } catch { /* do not persist */ }
  }
  return true;
}

export function createLearningService(
  getMode: () => AiMode,
  hooks?: LearningServiceHooks,
): LearningService {
  return {
    ...mockService,
    async submitAnswer(sessionId, answer, selfScore) {
      const state = readState();
      const session = state.sessions.find((value) => value.id === sessionId);
      if (!session) throw new Error("학습 기록을 찾을 수 없습니다.");
      const step = currentStep(session);
      const mode = getMode();
      const sources = session.attempts.map(getAttemptSource);
      if (mode === "live" && (session.draftUsedSampleAnswer || sources.some(source => source.startsWith("mock")))) {
        throw new Error("이 기록은 체험 전용이에요. 체험 모드에서 이어가거나 내 학습자료에서 별도 학습을 시작해 주세요.");
      }
      if (mode === "mock" && session.sessionEvaluationMode === "live_ai") {
        throw new Error("이 학습의 초안을 보존했어요. 설정에서 Gemini 모드로 돌아가 이어가세요.");
      }
      if (mode === "mock" && sources.some((source) => source === "live_user" || source === "local_ai_user")) {
        throw new Error("이 실평가 기록은 보존됩니다. 체험을 하려면 시연 메뉴에서 별도 세션을 시작해 주세요.");
      }
      if (mode === "live" && sources.includes("local_ai_user")) {
        throw new Error("기존 로컬 AI 기록을 보존했어요. 이 개념의 강의자료를 열고 새 Gemini 세션을 시작해 주세요.");
      }

      if (mode === "mock") {
        return mockService.submitAnswer(sessionId, answer, selfScore);
      }

      const targetScope: RubricScope =
        step?.rubricScope ??
        (session.learningMode === "quick_check"
          ? "quick_check"
          : step?.phase === "TRANSFER"
            ? "transfer"
            : "full_explanation");

      // Local AI (Ollama) path: supports DB 4 static concepts AND confirmed user-material contracts!
      // NEVER falls back to Gemini on failure!
      const geminiMaterial = mode === "live" && Boolean(session.materialId);
      if (mode === "local_ai" || geminiMaterial) {
        if (!step || !canSubmit(session) || !answer.trim()) {
          throw new Error("현재 답변을 제출할 수 없습니다.");
        }
        if (geminiMaterial && !confirmGeminiAnswerTransfer(session.id, true)) return session;
        const settings = readLocalAiSettings();
        const model = geminiMaterial ? GEMINI_MATERIAL_MODEL : settings.selectedChatModel;
        const consent = geminiMaterial ? true as const : undefined;
        const source = geminiMaterial ? "live_user" as const : "local_ai_user" as const;
        const provider = geminiMaterial ? "gemini" as const : "ollama" as const;
        const previousAttempt =
          step.phase === "REVISE" ? session.attempts.at(-1) : undefined;
        const previousEval = previousAttempt
          ? getEffectiveEvaluation(previousAttempt)
          : null;
        const revisionFocusCriterionIds =
          step.phase === "REVISE" && previousEval
            ? previousEval.judgments
                .filter(
                  (j) =>
                    j.verdict === "MISCONCEPTION" || j.verdict === "MISSING",
                )
                .map((j) => j.criterionId || j.code)
            : undefined;

        const hasStaticSupport = Boolean(
          liveRubricFor(session.conceptId, step.phase, {
            rubricId: step.rubricId,
            scope: targetScope,
          }),
        );

        let confirmedContract = undefined;
        if (!hasStaticSupport) {
          const contracts = await listLocalContracts({
            conceptId: session.conceptId,
          });
          const original = geminiMaterial && step.phase !== "TRANSFER"
            ? session.attempts.find((attempt) => attempt.phase === "EXPLAIN" && attempt.contractId)
            : undefined;
          // P0-01: Strictly resolve matching contract (NEVER fall back to contracts[0]!)
          const eligible = geminiMaterial
            ? contracts.filter((contract) =>
                contract.documentVersions.length > 0 &&
                contract.documentVersions.every((ref) => ref.documentId === session.materialId) &&
                (step.phase !== "TRANSFER" || contract.questionText.trim() === step.question.trim()) &&
                (!original || (contract.contractId === original.contractId && contract.version === original.contractVersion)))
            : contracts;
          let matched = geminiMaterial && step.phase === "EXPLAIN" && !original
            ? undefined
            : resolveMatchingLocalContract(eligible, {
                conceptId: session.conceptId,
                phase: step.phase,
                rubricScope: targetScope,
                questionId: step.questionId,
              });

          if (original && !matched) {
            throw new LocalAIError("ORIGINAL_CONTRACT_UNAVAILABLE", "이 설명의 기존 평가 기준을 찾을 수 없어요. 저장된 답변을 확인하거나 새 학습을 시작해 주세요.");
          }

          // v4.0 Stage 2 On-Demand: If this is a PDF-backed concept and no contract exists yet,
          // prepare & ground-verify the contract automatically (sharing any in-flight prefetch)!
          if (!matched && model.trim()) {
            const ws = readWorkspaceState();
            const conceptObj = resolveConcept(session.conceptId, ws, {
              title: session.conceptTitleSnapshot,
              course: session.subjectTitleSnapshot,
              subjectId: session.subjectId,
            });
            const docIds = [
              ...(session.materialId ? [session.materialId] : []),
              ...(geminiMaterial ? [] : (conceptObj.linkedMaterialIds ?? [])),
            ].filter((id, idx, arr) => Boolean(id) && arr.indexOf(id) === idx);

            if (docIds.length > 0 && (session.subjectId || conceptObj.subjectId)) {
              const deletedRef = docIds.find((docId) =>
                isDocumentPendingServerDelete(docId),
              );
              if (deletedRef) {
                throw new LocalAIError(
                  "DELETED_MATERIAL_PENDING_SYNC",
                  "삭제된 학습자료의 서버 색인 동기화가 완료되지 않아 로컬 AI 평가를 실행할 수 없습니다. '내 강의실'에서 삭제 동기화를 완료해 주세요.",
                );
              }
              const markUnavailable = () => {
                if (!geminiMaterial || step.phase !== "TRANSFER") return;
                const latest = readState();
                const pending = latest.sessions.find(item => item.id === session.id);
                if (pending?.status === "WAITING_INPUT" && pending.stepIndex === session.stepIndex &&
                  pending.attempts.length === session.attempts.length) {
                  pending.transferPreparationFailed = true;
                  writeState(latest);
                }
              };
              const prepRes = await prepareConceptContractWithAutoIndex({
                modelName: model,
                geminiConsent: consent,
                embeddingModel: geminiMaterial ? undefined : settings.selectedEmbedModel || undefined,
                conceptId: session.conceptId,
                conceptTitle: conceptObj.title,
                subjectId: session.subjectId ?? conceptObj.subjectId ?? "db",
                documentIds: docIds,
                learningGoal: conceptObj.learningGoal ?? conceptObj.description,
                explainQuestion:
                  step.phase === "TRANSFER"
                    ? session.customTransferQuestionText ?? conceptObj.transferQuestion ?? step.question
                    : session.customQuestionText ?? conceptObj.explainQuestion ?? step.question,
                sourcePages: conceptObj.sourcePages,
                phase: step.phase === "REVISE" ? "EXPLAIN" : step.phase,
                rubricScope: targetScope,
                autoConfirm: true,
              }).catch(error => {
                markUnavailable();
                throw error;
              });
              if (prepRes.autoConfirmed && prepRes.contract) {
                matched = prepRes.contract;
              } else {
                markUnavailable();
                const reason =
                  prepRes.groundingReport.failureReasons[0] ??
                  "원문 근거 인용 또는 질문 일치를 자동으로 확인하지 못했습니다.";
                throw new LocalAIError(
                  "CONTRACT_GROUNDING_FAILED",
                  geminiMaterial
                    ? "평가 기준을 원문에서 충분히 확인하기 어려웠어요. 답변은 저장했으니 다시 시도하거나 별도 체험을 시작해 주세요."
                    : `PDF 원문 기반 AI 평가 기준 자동 검증을 통과하지 못했습니다 (${reason}). 강의자료 상세 화면에서 기준을 검토하거나 자기점검으로 학습해 주세요.`,
                );
              }
            }
          }

          if (!matched) {
            throw new LocalAIError(
              "NO_MATCHING_CONTRACT",
              "현재 학습 단계와 질문에 일치하는 확정된 평가 계약이 없습니다. '내 강의실'에서 자료를 준비하거나 자기점검으로 학습해 주세요.",
            );
          }
          const deletedRef = matched.documentVersions.find((ref) =>
            isDocumentPendingServerDelete(ref.documentId),
          );
          if (deletedRef) {
            throw new LocalAIError(
              "DELETED_MATERIAL_PENDING_SYNC",
              "삭제된 학습자료의 서버 색인 동기화가 완료되지 않아 로컬 AI 평가를 실행할 수 없습니다. '내 학습자료'에서 삭제 동기화를 완료해 주세요.",
            );
          }
          if (geminiMaterial && (
            matched.conceptId !== session.conceptId || matched.rubricScope !== targetScope ||
            matched.phase !== (step.phase === "REVISE" ? "EXPLAIN" : step.phase) ||
            !matched.documentVersions.length || matched.documentVersions.some(ref => ref.documentId !== session.materialId) ||
            (step.phase === "TRANSFER" && matched.questionText.trim() !== step.question.trim()) ||
            (original && original.documentVersions && !original.documentVersions.every(ref =>
              matched.documentVersions.some(other => other.documentId === ref.documentId &&
                other.version === ref.version && other.contentHash === ref.contentHash)))
          )) throw new LocalAIError("CONTRACT_MISMATCH", "자료·문항 또는 기준이 바뀌어 제출을 중단했어요. 내 학습자료에서 다시 시작해 주세요.");
          confirmedContract = matched;
        }

        const expectedContractId = confirmedContract
          ? confirmedContract.contractId
          : step.questionId
            ? `static:${session.conceptId}:${step.questionId}`
            : undefined;
        const expectedContractVersion = confirmedContract
          ? confirmedContract.version
          : 1;

        // P1-03: Separate consecutive retry counts by model & evaluation contract!
        const priorRetries = countConsecutiveLiveRetries(
          state.sessions,
          session.conceptId,
          targetScope,
          {
            evaluationSource: source,
            provider,
            modelName: model || undefined,
            contractId: expectedContractId,
            contractVersion: expectedContractVersion,
          },
        );

        const runId = generateStableId("run");
        const controller = new AbortController();
        hooks?.onRunStarted?.(runId, controller);

        let pollActive = true;
        let lastSeq = 0;
        const pollLoop = async () => {
          while (pollActive) {
            await new Promise((r) => setTimeout(r, 350));
            if (!pollActive) break;
            try {
              const snap = await getRunEvents(runId, lastSeq);
              if (snap.events.length > 0) {
                lastSeq = snap.events[snap.events.length - 1].sequence;
                hooks?.onEventsUpdated?.(runId, snap.events);
              }
              if (snap.finished) break;
            } catch {
              // Ignore transient poll errors while main POST is in flight
            }
          }
        };
        const poller = pollLoop();

        try {
          const localRes = await evaluateWithLocalAI({
            materials: confirmedContract ? readWorkspaceState().materials : undefined,
            materialSnapshot: session.materialId && session.materialTitleSnapshot
              ? { id: session.materialId, title: session.materialTitleSnapshot } : undefined,
            conceptId: session.conceptId,
            phase: step.phase,
            answer,
            selfScore,
            attemptCount: priorRetries + 1,
            modelName: model,
            geminiConsent: consent,
            embeddingModel: geminiMaterial ? undefined : settings.selectedEmbedModel || undefined,
            useReranker: !geminiMaterial && settings.useReranker,
            numCtx: settings.numCtx,
            maxOutputTokens: settings.maxOutputTokens,
            confirmedContract,
            questionId: step.questionId,
            rubricId: step.rubricId,
            rubricScope: targetScope,
            revisionFocusCriterionIds,
            runId,
            signal: controller.signal,
          });

          if (localRes.events.length > 0) {
            hooks?.onEventsUpdated?.(runId, localRes.events);
          }

          const latest = readState();
          const index = latest.sessions.findIndex(
            (value) => value.id === sessionId,
          );
          if (
            index < 0 ||
            latest.sessions[index].stepIndex !== session.stepIndex ||
            (latest.sessions[index].stepRound ?? 0) !==
              (session.stepRound ?? 0) ||
            latest.sessions[index].status !== "WAITING_INPUT"
          ) {
            throw new Error("학습 상태가 변경되었습니다. 다시 확인해 주세요.");
          }

          const activeSession = latest.sessions[index];
          const preparing = geminiMaterial && step.phase === "EXPLAIN";
          const verifiedTransfer = preparing ? distinctTransfer(
            confirmedContract?.transferQuestion?.trim() || activeSession.customTransferQuestionText,
            confirmedContract?.questionText || step.question,
            activeSession.conceptTitleSnapshot?.trim(),
          ) : undefined;
          const next = submit(
            preparing ? { ...activeSession, customTransferQuestionText: verifiedTransfer } : activeSession,
            answer,
            selfScore,
            localRes.evaluation,
            {
              evaluationSource: source,
              provider,
              modelName: localRes.modelName,
              modelDigest: localRes.modelDigest,
              contractId: localRes.contractId,
              contractVersion: localRes.contractVersion,
              contractTrustLevel: localRes.contractSource,
              evaluatedQuestionText:
                localRes.questionText ?? confirmedContract?.questionText,
              evaluatedQuestionId: confirmedContract?.questionId ?? step.questionId,
              evidenceSnapshotId: localRes.evidenceSnapshotId,
              documentVersions: confirmedContract?.documentVersions,
              policyVersion: "policy-v3.6",
              retrievalMode: localRes.retrievalMode,
              evaluatedAt: new Date().toISOString(),
            },
          );
          if (geminiMaterial && step.phase === "EXPLAIN") {
            next.transferPreparationFailed = !next.customTransferQuestionText?.trim();
          } else if (step.phase === "TRANSFER") {
            next.transferPreparationFailed = false;
          }
          latest.sessions[index] = next;
          latest.activeSessionId =
            next.status === "REVIEW_REQUIRED" ? null : next.id;
          writeState(latest);
          return next;
        } finally {
          pollActive = false;
          await poller.catch(() => undefined);
          hooks?.onRunFinished?.(runId);
        }
      }

      // Gemini Live AI path (existing v3.1 contract preserved 100%):
      if (isSelfCheckSession(session)) {
        return mockService.submitAnswer(sessionId, answer, selfScore);
      }

      if (
        !step ||
        !liveRubricFor(session.conceptId, step.phase, {
          rubricId: step.rubricId,
          scope: targetScope,
        })
      ) {
        throw new Error(
          "이 단계는 Live AI 지원 대상이 아닙니다. Mock 또는 로컬 AI 모드로 전환해 주세요.",
        );
      }
      if (!canSubmit(session) || !answer.trim())
        throw new Error("현재 답변을 제출할 수 없습니다.");

      const priorRetries = countConsecutiveLiveRetries(
        state.sessions,
        session.conceptId,
        targetScope,
        {
          evaluationSource: "live_user",
          provider: "gemini",
        },
      );

      const previousAttempt =
        step.phase === "REVISE" ? session.attempts.at(-1) : undefined;
      const previousEval = previousAttempt
        ? getEffectiveEvaluation(previousAttempt)
        : null;
      const revisionFocusCriterionIds =
        step.phase === "REVISE" && previousEval
          ? previousEval.judgments
              .filter(
                (j) => j.verdict === "MISCONCEPTION" || j.verdict === "MISSING",
              )
              .map((j) => j.criterionId || j.code)
          : undefined;

      if (!confirmGeminiAnswerTransfer(session.id, false)) return session;
      const evaluation = await evaluateLive(
        session.conceptId,
        step.phase,
        answer,
        selfScore,
        priorRetries + 1,
        undefined,
        {
          question: step.question,
          questionId: step.questionId,
          rubricId: step.rubricId,
          rubricScope: targetScope,
          revisionFocusCriterionIds,
          externalProcessingConfirmed: true,
        },
      );

      const latest = readState();
      const index = latest.sessions.findIndex(
        (value) => value.id === sessionId,
      );
      if (
        index < 0 ||
        latest.sessions[index].stepIndex !== session.stepIndex ||
        (latest.sessions[index].stepRound ?? 0) !== (session.stepRound ?? 0) ||
        latest.sessions[index].status !== "WAITING_INPUT"
      )
        throw new Error("학습 상태가 변경되었습니다. 다시 확인해 주세요.");
      const next = submit(
        latest.sessions[index],
        answer,
        selfScore,
        evaluation,
        {
          evaluationSource: "live_user",
          provider: "gemini",
          modelName: evaluation.modelName,
          policyVersion: "policy-v3.6",
          evaluatedAt: new Date().toISOString(),
        },
      );
      latest.sessions[index] = next;
      latest.activeSessionId =
        next.status === "REVIEW_REQUIRED" ? null : next.id;
      writeState(latest);
      return next;
    },
  };
}
