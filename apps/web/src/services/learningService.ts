import { liveRubricFor } from "../data/liveRubrics";
import {
  canUseForLiveAnalytics,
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
  getRunEvents,
  listLocalContracts,
  readLocalAiSettings,
} from "./LocalAIService";
import { mockService } from "./mockService";

export type AiMode = "mock" | "local_ai" | "live";

export interface LearningServiceHooks {
  onRunStarted?: (runId: string, controller: AbortController) => void;
  onEventsUpdated?: (runId: string, events: WorkflowEvent[]) => void;
  onRunFinished?: (runId: string) => void;
}

/**
 * Counts consecutive unresolved Live/Local AI RETRY attempts for the same concept & rubric scope
 * AFTER the latest PASS for that (conceptId, scope).
 */
export function countConsecutiveLiveRetries(
  sessions: LearningSession[],
  conceptId: string,
  targetScope: RubricScope,
): number {
  const liveAttempts = sessions
    .filter((s) => s.origin !== "sample" && s.conceptId === conceptId)
    .flatMap((s) => s.attempts)
    .filter(
      (a) =>
        canUseForLiveAnalytics(a) && getRubricScope(a) === targetScope,
    )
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
      if (mode === "local_ai") {
        if (!step || !canSubmit(session) || !answer.trim()) {
          throw new Error("현재 답변을 제출할 수 없습니다.");
        }
        const settings = readLocalAiSettings();
        const priorRetries = countConsecutiveLiveRetries(
          state.sessions,
          session.conceptId,
          targetScope,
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
          confirmedContract =
            contracts.find(
              (c) =>
                c.phase === step.phase && c.rubricScope === targetScope,
            ) ?? contracts[0];
        }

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
            conceptId: session.conceptId,
            phase: step.phase,
            answer,
            selfScore,
            attemptCount: priorRetries + 1,
            modelName: settings.selectedChatModel,
            embeddingModel: settings.selectedEmbedModel || undefined,
            useReranker: settings.useReranker,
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

          const next = submit(
            latest.sessions[index],
            answer,
            selfScore,
            localRes.evaluation,
            {
              evaluationSource: "local_ai_user",
              provider: "ollama",
              modelName: localRes.modelName,
              modelDigest: localRes.modelDigest,
              contractId: localRes.contractId,
              contractVersion: localRes.contractVersion,
              evidenceSnapshotId: localRes.evidenceSnapshotId,
              policyVersion: "policy-v3.5",
              retrievalMode: localRes.retrievalMode,
              evaluatedAt: new Date().toISOString(),
            },
          );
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
          policyVersion: "policy-v3.5",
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
