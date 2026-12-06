import { concepts } from "../data/catalog";
import {
  attemptMatchesFilter,
  canUseForDemoAnalytics,
  canUseForLiveAnalytics,
  getAttemptSource,
  getEffectiveEvaluation,
  getEvaluationScorePercent,
  getSessionSourceSummary,
  isHoldAttempt,
  isUngradedAttempt,
  sessionMatchesFilter,
} from "./evaluationSource";
import type {
  Attempt,
  ConceptProgress,
  DataFilter,
  LearningSession,
  SessionSourceSummary,
} from "../types";

export function isLiveAttempt(attempt: Attempt): boolean {
  return canUseForLiveAnalytics(attempt);
}

export function isUngradedFreeAttempt(attempt: Attempt): boolean {
  return isUngradedAttempt(attempt);
}

export function sessionSourceSummary(
  session: LearningSession,
): SessionSourceSummary {
  return getSessionSourceSummary(session);
}

/**
 * Legacy coarse session classifier preserved for display metadata only.
 * For mixed sessions, returns `"mixed"`. NEVER use this to decide individual attempt inclusion in stats!
 */
export function sessionSourceKind(
  session: LearningSession,
): "sample" | "live" | "mock" | "mixed" | "ungraded" {
  const summary = getSessionSourceSummary(session);
  if (summary === "sample") return "sample";
  if (summary === "live_only") return "live";
  if (summary === "mixed") return "mixed";
  if (summary === "ungraded_only") return "ungraded";
  return "mock";
}

export function filterSessionsBySource(
  sessions: LearningSession[],
  filter: DataFilter,
): LearningSession[] {
  return sessions.filter((s) => sessionMatchesFilter(s, filter));
}

export function collectScopedAttempts(
  sessions: LearningSession[],
  filter: DataFilter,
): { session: LearningSession; attempt: Attempt; order: number }[] {
  const result: { session: LearningSession; attempt: Attempt; order: number }[] = [];
  let order = 0;
  for (const session of sessions) {
    if (filter === "sample" && session.origin !== "sample") continue;
    if ((filter === "live" || filter === "mock") && session.origin === "sample") {
      continue;
    }
    for (const attempt of session.attempts) {
      if (attemptMatchesFilter(session, attempt, filter)) {
        result.push({ session, attempt, order: order++ });
      }
    }
  }
  return result;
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
  const entries = collectScopedAttempts(sessions, filter);
  const map = new Map<string, RecurringIssue>();
  for (const { session, attempt } of entries) {
    const src = getAttemptSource(attempt);
    // Ungraded free input and legacy_unverified NEVER produce real or demo weaknesses!
    if (src !== "live_user" && src !== "mock_sample") continue;
    const ev = getEffectiveEvaluation(attempt);
    if (!ev || ev.passed === null) continue;

    const basis: RecurringIssue["basis"] =
      session.origin === "sample"
        ? "sample"
        : src === "live_user"
          ? "live"
          : "mock_experience";

    for (const j of ev.judgments) {
      if (j.verdict !== "MISCONCEPTION" && j.verdict !== "MISSING") continue;
      const key = `${session.conceptId}:${basis}:${j.code}:${j.verdict}`;
      const prev = map.get(key);
      if (prev) {
        prev.count += 1;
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
  return [...map.values()].sort((a, b) => {
    if (a.basis !== b.basis) {
      const rank = { live: 0, mock_experience: 1, sample: 2 };
      return rank[a.basis] - rank[b.basis];
    }
    if (a.verdict !== b.verdict) {
      return a.verdict === "MISCONCEPTION" ? -1 : 1;
    }
    return b.count - a.count;
  });
}

function latestEvaluatedByPhase(
  attempts: Attempt[],
  phase: "EXPLAIN" | "REVISE" | "TRANSFER",
): Attempt | undefined {
  return attempts
    .filter((a) => a.phase === phase && getEffectiveEvaluation(a) !== null)
    .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))[0];
}

export function progressFor(
  sessions: LearningSession[],
  filter: DataFilter = "all",
): ConceptProgress[] {
  const scopedEntries = collectScopedAttempts(sessions, filter);
  return concepts.map((concept) => {
    const conceptEntries = scopedEntries.filter(
      (entry) => entry.session.conceptId === concept.id,
    );

    const liveEntries = conceptEntries.filter(
      (entry) =>
        entry.session.origin !== "sample" && canUseForLiveAnalytics(entry.attempt),
    );
    const mockSampleEntries = conceptEntries.filter(
      (entry) =>
        entry.session.origin !== "sample" && canUseForDemoAnalytics(entry.attempt),
    );
    const ungradedEntries = conceptEntries.filter(
      (entry) =>
        entry.session.origin !== "sample" && isUngradedAttempt(entry.attempt),
    );
    const sampleEntries = conceptEntries.filter(
      (entry) =>
        entry.session.origin === "sample" &&
        getEffectiveEvaluation(entry.attempt) !== null,
    );

    // Choose pool strictly by provenance priority (never mix Live and Mock attempts into one score!)
    const activePoolEntries =
      filter === "live"
        ? liveEntries
        : filter === "mock"
          ? mockSampleEntries
          : filter === "sample"
            ? sampleEntries
            : liveEntries.length > 0
              ? liveEntries
              : mockSampleEntries.length > 0
                ? mockSampleEntries
                : sampleEntries;

    const source: ConceptProgress["source"] =
      filter === "live"
        ? liveEntries.length > 0
          ? "live"
          : "none"
        : filter === "sample"
          ? sampleEntries.length > 0
            ? "sample"
            : "none"
          : filter === "mock"
            ? mockSampleEntries.length > 0
              ? "experience"
              : ungradedEntries.length > 0
                ? "unverified"
                : "none"
            : liveEntries.length > 0 && mockSampleEntries.length > 0
              ? "mixed"
              : liveEntries.length > 0
                ? "live"
                : mockSampleEntries.length > 0
                  ? "experience"
                  : ungradedEntries.length > 0
                    ? "unverified"
                    : sampleEntries.length > 0
                      ? "sample"
                      : "none";

    const poolAttempts = activePoolEntries.map((e) => e.attempt);
    const liveAttempts = liveEntries.map((e) => e.attempt);

    const compareLatest = (
      a: { attempt: Attempt; order: number },
      b: { attempt: Attempt; order: number },
    ) =>
      b.attempt.submittedAt.localeCompare(a.attempt.submittedAt) ||
      b.attempt.stepIndex - a.attempt.stepIndex ||
      (b.attempt.round ?? 0) - (a.attempt.round ?? 0) ||
      b.order - a.order;

    const latestAttemptEntry = [...activePoolEntries].sort(compareLatest)[0];

    const latestAnyEntry = [...conceptEntries].sort(compareLatest)[0];

    let status: ConceptProgress["status"] = "미시작";
    let verificationStatus: ConceptProgress["verificationStatus"] = "unlearned";

    if (latestAttemptEntry) {
      const ev = getEffectiveEvaluation(latestAttemptEntry.attempt);
      const isQuickCheck =
        latestAttemptEntry.session.learningMode === "quick_check" ||
        latestAttemptEntry.attempt.rubricScope === "quick_check";
      const isTargetedReview =
        latestAttemptEntry.attempt.rubricScope === "targeted_review";

      if (!ev) {
        status = "미평가";
        verificationStatus = "ungraded";
      } else if (ev.passed === null) {
        status = "판정 보류";
        verificationStatus = "hold";
      } else if (ev.passed === false) {
        status = "교정 필요";
        verificationStatus = "failed";
      } else if (
        latestAttemptEntry.attempt.phase === "TRANSFER" &&
        !isQuickCheck &&
        !isTargetedReview
      ) {
        status = "응용 통과";
        verificationStatus =
          getAttemptSource(latestAttemptEntry.attempt) === "live_user"
            ? "passed"
            : "demo_completed";
      } else if (latestAttemptEntry.attempt.phase === "REVISE") {
        status = "재설명 통과";
        verificationStatus =
          getAttemptSource(latestAttemptEntry.attempt) === "live_user"
            ? "passed"
            : "demo_completed";
      } else {
        status = "설명 통과";
        verificationStatus =
          getAttemptSource(latestAttemptEntry.attempt) === "live_user"
            ? "passed"
            : "demo_completed";
      }
    } else if (ungradedEntries.length > 0) {
      status = "미평가";
      verificationStatus = "ungraded";
    }

    // Separate full explanation vs quick check for mastery scores so quick_check isn't conflated with full explanation if full exists
    const fullExplainPool = poolAttempts.filter(
      (a) =>
        a.phase === "EXPLAIN" &&
        a.rubricScope !== "quick_check" &&
        a.rubricScope !== "targeted_review" &&
        getEffectiveEvaluation(a) !== null,
    );
    const explanation =
      fullExplainPool.sort((a, b) =>
        b.submittedAt.localeCompare(a.submittedAt),
      )[0] ?? latestEvaluatedByPhase(poolAttempts, "EXPLAIN");

    const liveFullExplain = liveAttempts.filter(
      (a) =>
        a.phase === "EXPLAIN" &&
        a.rubricScope !== "quick_check" &&
        a.rubricScope !== "targeted_review" &&
        getEffectiveEvaluation(a) !== null,
    );
    const liveExplanation =
      liveFullExplain.sort((a, b) =>
        b.submittedAt.localeCompare(a.submittedAt),
      )[0] ?? latestEvaluatedByPhase(liveAttempts, "EXPLAIN");

    const revision = latestEvaluatedByPhase(poolAttempts, "REVISE");
    const transfer = latestEvaluatedByPhase(poolAttempts, "TRANSFER");

    const explainEval = explanation ? getEffectiveEvaluation(explanation) : null;
    const liveExplainEval = liveExplanation
      ? getEffectiveEvaluation(liveExplanation)
      : null;
    const reviseEval = revision ? getEffectiveEvaluation(revision) : null;
    const transferEval = transfer ? getEffectiveEvaluation(transfer) : null;

    const explanationScore = explainEval?.total ?? null;
    const revisionScore = reviseEval?.total ?? null;
    const transferScore = transferEval?.total ?? null;

    const masteryPercent = getEvaluationScorePercent(explainEval);
    const liveMastery = getEvaluationScorePercent(liveExplainEval);
    const selfScore = explanation?.selfScore ?? null;

    // Evaluate unresolved misconceptions/missing from the latest evaluated attempt of the same source pool
    const latestEval = latestAttemptEntry
      ? getEffectiveEvaluation(latestAttemptEntry.attempt)
      : null;
    const unresolvedJudgments =
      latestEval && latestEval.passed !== null ? latestEval.judgments : [];

    const misconceptionCount = unresolvedJudgments.filter(
      (j) => j.verdict === "MISCONCEPTION",
    ).length;
    const missingCoreCount = unresolvedJudgments.filter(
      (j) =>
        j.verdict === "MISSING" &&
        ["R2", "R3", "R4", "R5", "Q2", "Q3", "T2", "T3"].some((code) =>
          j.code.endsWith(code),
        ),
    ).length;

    const displayedAttemptCount =
      filter === "live"
        ? liveAttempts.length
        : filter === "sample"
          ? sampleEntries.length
          : conceptEntries.length;

    return {
      conceptId: concept.id,
      status,
      verificationStatus,
      source,
      mastery: masteryPercent,
      liveMastery,
      explanationScore,
      revisionScore,
      transferScore,
      selfScore,
      gap:
        masteryPercent === null || selfScore === null
          ? null
          : selfScore - masteryPercent,
      misconceptionCount,
      missingCoreCount,
      attempts: displayedAttemptCount,
      liveAttempts: liveAttempts.length,
      ungradedAttempts: ungradedEntries.length,
      lastAt:
        latestAttemptEntry?.attempt.submittedAt ??
        latestAnyEntry?.attempt.submittedAt ??
        null,
    };
  });
}

export function gapData(
  sessions: LearningSession[],
  filter: DataFilter = "all",
) {
  const entries = collectScopedAttempts(sessions, filter);
  return entries
    .filter(({ attempt }) => {
      if (attempt.phase !== "EXPLAIN") return false;
      const src = getAttemptSource(attempt);
      // Exclude ungraded free inputs and legacy_unverified from metacognitive gap statistics!
      if (src !== "live_user" && src !== "mock_sample") return false;
      return getEffectiveEvaluation(attempt) !== null;
    })
    .map(({ session, attempt }) => {
      const ev = getEffectiveEvaluation(attempt)!;
      const evaluated = getEvaluationScorePercent(ev);
      const isLive = getAttemptSource(attempt) === "live_user";
      return {
        id: attempt.id,
        conceptId: session.conceptId,
        scenarioId: session.scenarioId,
        source:
          session.origin === "sample"
            ? ("sample" as const)
            : isLive
              ? ("live" as const)
              : ("mock" as const),
        isLive,
        self: attempt.selfScore,
        evaluated,
        gap:
          evaluated === null || attempt.selfScore === null
            ? null
            : attempt.selfScore - evaluated,
        date: attempt.submittedAt,
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function summaryMetrics(
  sessions: LearningSession[],
  filter: DataFilter = "all",
) {
  const scopedSessions = filterSessionsBySource(sessions, filter);
  const scopedEntries = collectScopedAttempts(sessions, filter);

  const completed = scopedSessions.filter(
    (session) => session.status === "COMPLETED",
  ).length;
  const totalAttempts = scopedEntries.length;

  const liveScored = scopedEntries.filter(({ attempt }) => {
    if (!canUseForLiveAnalytics(attempt) || attempt.phase !== "EXPLAIN") {
      return false;
    }
    const ev = getEffectiveEvaluation(attempt);
    return ev !== null && ev.total !== null && !isHoldAttempt(attempt);
  });

  const demoScored = scopedEntries.filter(({ attempt }) => {
    if (!canUseForDemoAnalytics(attempt) || attempt.phase !== "EXPLAIN") {
      return false;
    }
    const ev = getEffectiveEvaluation(attempt);
    return ev !== null && ev.total !== null && !isHoldAttempt(attempt);
  });

  const ungradedFreeCount = scopedEntries.filter(({ attempt }) =>
    isUngradedAttempt(attempt),
  ).length;

  const holdCount = scopedEntries.filter(({ attempt }) =>
    isHoldAttempt(attempt),
  ).length;

  const calcAvg = (list: { attempt: Attempt }[]) =>
    list.length
      ? Math.round(
          list.reduce(
            (sum, { attempt }) =>
              sum + (getEvaluationScorePercent(getEffectiveEvaluation(attempt)) ?? 0),
            0,
          ) / list.length,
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
    demoAttemptCount: demoScored.length,
    ungradedFreeCount,
    holdCount,
    active: scopedSessions.filter(
      (session) =>
        session.status === "PAUSED" ||
        session.status === "WAITING_INPUT" ||
        session.status === "SHOWING_RESULT",
    ).length,
  };
}
