import { initialState } from "./scenarioEngine";
import { concepts, scenarios } from "./data/catalog";
import type {
  Attempt,
  DemoState,
  EvaluationSource,
  LearningMode,
  VerificationStatus,
} from "./types";

const KEY = "explain-it-demo-v1";
const BACKUP_KEY = "explain-it-demo-v1-backup";

let lastValidRaw: string | null = null;

function inferEvaluationSource(
  attempt: Attempt,
  legacyVersion: number,
  sampleAnswer?: string,
): EvaluationSource {
  if (
    attempt.evaluationSource &&
    [
      "live_user",
      "mock_sample",
      "mock_free_ungraded",
      "legacy_unverified",
    ].includes(attempt.evaluationSource)
  ) {
    return attempt.evaluationSource;
  }
  if (attempt.evaluation.origin === "live") return "live_user";
  if (sampleAnswer && attempt.answer.trim() === sampleAnswer.trim()) {
    return "mock_sample";
  }
  if (legacyVersion === 1 && attempt.isSampleAnswer === undefined) {
    return "legacy_unverified";
  }
  return attempt.isSampleAnswer ? "mock_sample" : "mock_free_ungraded";
}

function inferVerificationStatus(
  attempt: Attempt,
  source: EvaluationSource,
): VerificationStatus {
  if (attempt.evaluation.passed === null) return "hold";
  if (source === "live_user") return "verified_live";
  if (source === "mock_sample") return "demo_simulated";
  if (source === "legacy_unverified") return "legacy_unverified";
  return "ungraded_free";
}

function parseState(raw: string | null): DemoState | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as DemoState & { version: number };
    const validScenario = (id: unknown) =>
      typeof id === "string" && scenarios.some((s) => s.id === id);
    const validConcept = (id: unknown) =>
      typeof id === "string" && concepts.some((c) => c.id === id);
    const validScore = (score: unknown) =>
      score === null ||
      (typeof score === "number" &&
        Number.isFinite(score) &&
        score >= 0 &&
        score <= 100);
    const validLearningMode = (mode: unknown): mode is LearningMode =>
      mode === undefined ||
      ["quick_check", "deep", "review"].includes(String(mode));
    const validAttempt = (
      attempt: DemoState["sessions"][number]["attempts"][number],
    ) =>
      attempt &&
      typeof attempt.id === "string" &&
      Number.isInteger(attempt.stepIndex) &&
      attempt.stepIndex >= 0 &&
      (attempt.round === undefined ||
        (Number.isInteger(attempt.round) && attempt.round >= 0)) &&
      ["EXPLAIN", "REVISE", "TRANSFER"].includes(attempt.phase) &&
      typeof attempt.question === "string" &&
      typeof attempt.answer === "string" &&
      validScore(attempt.selfScore) &&
      attempt.evaluation &&
      Array.isArray(attempt.evaluation.judgments) &&
      [null, true, false].includes(attempt.evaluation.passed) &&
      (attempt.evaluation.total === null ||
        Number.isFinite(attempt.evaluation.total));
    const validSession = (s: DemoState["sessions"][number]) =>
      s &&
      typeof s.id === "string" &&
      validScenario(s.scenarioId) &&
      validConcept(s.conceptId) &&
      validLearningMode(s.learningMode) &&
      Number.isInteger(s.stepIndex) &&
      s.stepIndex >= 0 &&
      s.stepIndex <=
        scenarios.find((item) => item.id === s.scenarioId)!.steps.length &&
      (s.stepRound === undefined ||
        (Number.isInteger(s.stepRound) && s.stepRound >= 0)) &&
      [
        "WAITING_INPUT",
        "SHOWING_RESULT",
        "REVIEW_REQUIRED",
        "COMPLETED",
        "PAUSED",
      ].includes(s.status) &&
      typeof s.draft === "string" &&
      validScore(s.selfScore) &&
      Number.isInteger(s.hintLevel) &&
      s.hintLevel >= 0 &&
      s.hintLevel <= 3 &&
      Array.isArray(s.attempts) &&
      s.attempts.every(validAttempt);
    if (
      ![1, 2, 3].includes(value.version) ||
      !Array.isArray(value.sessions) ||
      !validScenario(value.selectedScenarioId) ||
      !validConcept(value.selectedConceptId) ||
      !value.sessions.every(validSession)
    )
      return null;
    if (
      value.activeSessionId !== null &&
      !value.sessions.some((s) => s.id === value.activeSessionId)
    )
      value.activeSessionId = null;
    if (value.version === 3) return value as DemoState;
    return {
      ...value,
      version: 3,
      sessions: value.sessions.map((session) => ({
        ...session,
        learningMode: session.learningMode ?? "deep",
        mode: session.mode ?? ("free" as const),
        origin: session.origin ?? ("user" as const),
        learningStatus:
          session.learningStatus ??
          (session.status === "REVIEW_REQUIRED"
            ? ("REVIEW_REQUIRED" as const)
            : session.status === "COMPLETED"
              ? ("TRANSFER_PASSED" as const)
              : ("NOT_STARTED" as const)),
        attempts: session.attempts.map((attempt) => {
          const step = scenarios.find((s) => s.id === session.scenarioId)
            ?.steps[attempt.stepIndex];
          const evaluationSource = inferEvaluationSource(
            attempt,
            value.version,
            step?.sampleAnswer,
          );
          const verificationStatus =
            attempt.verificationStatus ??
            inferVerificationStatus(attempt, evaluationSource);
          return {
            ...attempt,
            evaluatedAnswer:
              attempt.evaluatedAnswer ??
              (evaluationSource === "live_user"
                ? attempt.answer
                : (step?.sampleAnswer ?? "")),
            isSampleAnswer:
              attempt.isSampleAnswer ?? evaluationSource === "mock_sample",
            evaluationSource,
            rubricId: attempt.rubricId ?? step?.rubricId,
            verificationStatus,
            hintCount: attempt.hintCount ?? (attempt.assisted ? 1 : 0),
          };
        }),
      })),
    };
  } catch {
    return null;
  }
}

export function readState(): DemoState {
  try {
    const primaryRaw = localStorage.getItem(KEY);
    const primary = parseState(primaryRaw);
    if (primary) {
      lastValidRaw = primaryRaw;
    }
    const value = primary ?? parseState(localStorage.getItem(BACKUP_KEY));
    if (!value) return initialState();
    const scenarioConcept = scenarios.find(
      (item) => item.id === value.selectedScenarioId,
    )!.conceptId;
    return value.selectedConceptId === scenarioConcept
      ? value
      : { ...value, selectedConceptId: scenarioConcept };
  } catch {
    return initialState();
  }
}

export interface WriteStateOptions {
  skipBackup?: boolean;
}

export function writeState(
  state: DemoState,
  options: WriteStateOptions = {},
): void {
  const serialized = JSON.stringify(state);
  try {
    if (!options.skipBackup) {
      const previous = localStorage.getItem(KEY);
      if (
        previous &&
        (previous === lastValidRaw || parseState(previous) !== null)
      ) {
        try {
          localStorage.setItem(BACKUP_KEY, previous);
        } catch {
          // Best-effort backup: never block primary state write if backup exceeds quota.
        }
      }
    }
    localStorage.setItem(KEY, serialized);
    lastValidRaw = serialized;
  } catch {
    try {
      localStorage.removeItem(BACKUP_KEY);
      localStorage.setItem(KEY, serialized);
      lastValidRaw = serialized;
    } catch {
      throw new Error(
        "브라우저 저장 공간이 부족하거나 저장이 차단되었습니다.",
      );
    }
  }
}

export function clearState(): void {
  lastValidRaw = null;
  try {
    localStorage.removeItem(KEY);
    localStorage.removeItem(BACKUP_KEY);
  } catch {
    // Ignore storage access errors during explicit reset.
  }
}
