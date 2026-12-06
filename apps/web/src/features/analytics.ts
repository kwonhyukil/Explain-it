import { concepts } from "../data/catalog";
import type {
  Attempt,
  ConceptProgress,
  DataFilter,
  LearningSession,
} from "../types";

export function isLiveAttempt(attempt: Attempt): boolean {
  return (
    attempt.evaluationSource === "live_user" ||
    attempt.evaluation.origin === "live"
  );
}

export function isUngradedFreeAttempt(attempt: Attempt): boolean {
  if (isLiveAttempt(attempt)) return false;
  return (
    attempt.evaluationSource === "mock_free_ungraded" ||
    attempt.evaluationSource === "legacy_unverified" ||
    attempt.verificationStatus === "ungraded_free" ||
    attempt.verificationStatus === "legacy_unverified" ||
    !attempt.isSampleAnswer
  );
}

export function sessionSourceKind(
  session: LearningSession,
): "sample" | "live" | "mock" {
  if (session.origin === "sample") return "sample";
  if (session.attempts.some(isLiveAttempt)) return "live";
  return "mock";
}

export function filterSessionsBySource(
  sessions: LearningSession[],
  filter: DataFilter,
): LearningSession[] {
  if (filter === "all") return sessions;
  return sessions.filter((s) => sessionSourceKind(s) === filter);
}

export interface RecurringIssue {
  conceptId: string;
  code: string;
  title: string;
  verdict: "MISCONCEPTION" | "MISSING";
  count: number;
  basis: "live" | "mock_experience" | "sample";
}

export function recurringWeaknesses(
  sessions: LearningSession[],
  filter: DataFilter = "all",
): RecurringIssue[] {
  const scoped = filterSessionsBySource(sessions, filter);
  const map = new Map<string, RecurringIssue>();
  for (const session of scoped) {
    const kind = sessionSourceKind(session);
    const basis =
      kind === "live"
        ? "live"
        : kind === "sample"
          ? "sample"
          : "mock_experience";
    for (const attempt of session.attempts) {
      if (attempt.evaluation.passed === null) continue;
      for (const j of attempt.evaluation.judgments) {
        if (j.verdict !== "MISCONCEPTION" && j.verdict !== "MISSING") continue;
        const key = `${session.conceptId}:${j.code}:${j.verdict}`;
        const prev = map.get(key);
        if (prev) {
          prev.count += 1;
          if (basis === "live") prev.basis = "live";
        } else {
          map.set(key, {
            conceptId: session.conceptId,
            code: j.code,
            title: j.title,
            verdict: j.verdict,
            count: 1,
            basis,
          });
        }
      }
    }
  }
  return [...map.values()].sort((a, b) => {
    if (a.verdict !== b.verdict) {
      return a.verdict === "MISCONCEPTION" ? -1 : 1;
    }
    return b.count - a.count;
  });
}

export function progressFor(
  sessions: LearningSession[],
  filter: DataFilter = "all",
): ConceptProgress[] {
  const scoped = filterSessionsBySource(sessions, filter);
  return concepts.map((concept) => {
    const liveSessions = scoped.filter(
      (s) => s.conceptId === concept.id && sessionSourceKind(s) === "live",
    );
    const mockExperience = scoped.filter(
      (s) => s.conceptId === concept.id && sessionSourceKind(s) === "mock",
    );
    const samples = scoped.filter(
      (s) => s.conceptId === concept.id && sessionSourceKind(s) === "sample",
    );

    const actual = [...liveSessions, ...mockExperience];
    const matching = actual.length ? actual : samples;
    const source: ConceptProgress["source"] = liveSessions.length
      ? "live"
      : mockExperience.length
        ? "experience"
        : samples.length
          ? "sample"
          : "none";

    const attempts = matching.flatMap((session) => session.attempts);
    const liveAttempts = liveSessions
      .flatMap((session) => session.attempts)
      .filter(isLiveAttempt);
    const latest = [...matching].sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt),
    )[0];

    let status: ConceptProgress["status"] = "미시작";
    if (latest) {
      status =
        latest.learningStatus === "REVIEW_REQUIRED"
          ? "판정 보류"
          : latest.learningStatus === "TRANSFER_PASSED"
            ? "응용 통과"
            : latest.learningStatus === "REVISION_PASSED"
              ? "재설명 통과"
              : latest.learningStatus === "EXPLANATION_PASSED"
                ? "설명 통과"
                : latest.learningStatus === "NEEDS_CORRECTION"
                  ? "교정 필요"
                  : latest.status === "REVIEW_REQUIRED"
                    ? "판정 보류"
                    : latest.status === "COMPLETED" &&
                        latest.learningMode !== "quick_check"
                      ? "응용 통과"
                      : "학습 중";
    }

    const latestFor = (
      pool: Attempt[],
      phase: "EXPLAIN" | "REVISE" | "TRANSFER",
    ) =>
      pool
        .filter((a) => a.phase === phase)
        .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))[0];

    const explanation = latestFor(attempts, "EXPLAIN");
    const liveExplanation = latestFor(liveAttempts, "EXPLAIN");
    const revision = latestFor(attempts, "REVISE");
    const transfer = latestFor(attempts, "TRANSFER");

    const explanationScore = explanation?.evaluation.total ?? null;
    const revisionScore = revision?.evaluation.total ?? null;
    const transferScore = transfer?.evaluation.total ?? null;
    const liveMastery =
      liveExplanation?.evaluation.total !== null &&
      liveExplanation?.evaluation.total !== undefined
        ? liveExplanation.evaluation.total * 10
        : null;
    const selfScore = explanation?.selfScore ?? null;
    const unresolved = revision?.evaluation.passed ? [] : attempts;
    const misconceptionCount = unresolved
      .flatMap((a) => a.evaluation.judgments)
      .filter((j) => j.verdict === "MISCONCEPTION").length;
    const missingCoreCount = unresolved
      .flatMap((a) => a.evaluation.judgments)
      .filter(
        (j) =>
          j.verdict === "MISSING" &&
          ["R2", "R3", "R4", "R5"].some((code) => j.code.endsWith(code)),
      ).length;

    return {
      conceptId: concept.id,
      status,
      source,
      mastery: explanationScore === null ? null : explanationScore * 10,
      liveMastery,
      explanationScore,
      revisionScore,
      transferScore,
      selfScore,
      gap:
        explanationScore === null || selfScore === null
          ? null
          : selfScore - explanationScore * 10,
      misconceptionCount,
      missingCoreCount,
      attempts: attempts.length,
      liveAttempts: liveAttempts.length,
      lastAt: latest?.updatedAt ?? null,
    };
  });
}

export function gapData(
  sessions: LearningSession[],
  filter: DataFilter = "all",
) {
  const scoped = filterSessionsBySource(sessions, filter);
  return scoped
    .flatMap((session) =>
      session.attempts
        .filter((attempt) => attempt.phase === "EXPLAIN")
        .map((attempt) => ({
          id: attempt.id,
          conceptId: session.conceptId,
          scenarioId: session.scenarioId,
          source: sessionSourceKind(session),
          isLive: isLiveAttempt(attempt),
          self: attempt.selfScore,
          evaluated:
            attempt.evaluation.total === null
              ? null
              : attempt.evaluation.total * 10,
          gap:
            attempt.evaluation.total === null || attempt.selfScore === null
              ? null
              : attempt.selfScore - attempt.evaluation.total * 10,
          date: attempt.submittedAt,
        })),
    )
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function summaryMetrics(
  sessions: LearningSession[],
  filter: DataFilter = "all",
) {
  const scoped = filterSessionsBySource(sessions, filter);
  const completed = scoped.filter(
    (session) => session.status === "COMPLETED",
  ).length;
  const allAttempts = scoped.flatMap((session) => session.attempts);
  const totalAttempts = allAttempts.length;
  const liveScored = allAttempts.filter(
    (attempt) =>
      isLiveAttempt(attempt) &&
      attempt.phase === "EXPLAIN" &&
      attempt.evaluation.total !== null,
  );
  const demoScored = allAttempts.filter(
    (attempt) =>
      !isLiveAttempt(attempt) &&
      attempt.phase === "EXPLAIN" &&
      attempt.evaluation.total !== null &&
      !isUngradedFreeAttempt(attempt),
  );
  const ungradedFreeCount = allAttempts.filter(isUngradedFreeAttempt).length;
  const calcAvg = (list: Attempt[]) =>
    list.length
      ? Math.round(
          list.reduce((sum, attempt) => sum + attempt.evaluation.total! * 10, 0) /
            list.length,
        )
      : null;

  const liveAvg = calcAvg(liveScored);
  const demoAvg = calcAvg(demoScored);
  return {
    completed,
    totalAttempts,
    avg: liveAvg,
    liveAvg,
    demoAvg,
    liveAttemptCount: liveScored.length,
    ungradedFreeCount,
    active: scoped.filter(
      (session) =>
        session.status === "PAUSED" ||
        session.status === "WAITING_INPUT" ||
        session.status === "SHOWING_RESULT",
    ).length,
  };
}
