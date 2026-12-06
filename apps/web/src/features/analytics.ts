import { concepts } from "../data/catalog";
import {
  attemptMatchesFilter,
  canUseForDemoAnalytics,
  canUseForLiveAnalytics,
  getAttemptSource,
  getEffectiveEvaluation,
  getEvaluationScorePercent,
  getRubricScope,
  getSessionSourceSummary,
  isHoldAttempt,
  isSelfCheckAttempt,
  isUngradedAttempt,
  sessionMatchesFilter,
} from "./evaluationSource";
import type {
  Attempt,
  Concept,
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
): "sample" | "live" | "local_ai" | "mock" | "mixed" | "ungraded" {
  const summary = getSessionSourceSummary(session);
  if (summary === "sample") return "sample";
  if (summary === "live_only") return "live";
  if (summary === "local_ai_only") return "local_ai";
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
    if (
      (filter === "live" || filter === "local_ai" || filter === "mock") &&
      session.origin === "sample"
    ) {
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
  basis: "live" | "local_ai" | "mock_experience" | "sample";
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
    if (
      src !== "live_user" &&
      src !== "local_ai_user" &&
      src !== "mock_sample"
    ) {
      continue;
    }
    const ev = getEffectiveEvaluation(attempt);
    if (!ev || ev.passed === null) continue;

    const basis: RecurringIssue["basis"] =
      session.origin === "sample"
        ? "sample"
        : src === "live_user"
          ? "live"
          : src === "local_ai_user"
            ? "local_ai"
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
      const rank = { live: 0, local_ai: 1, mock_experience: 2, sample: 3 };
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
  conceptList: Concept[] = concepts,
): ConceptProgress[] {
  const scopedEntries = collectScopedAttempts(sessions, filter);
  return conceptList.map((concept) => {
    const conceptEntries = scopedEntries.filter(
      (entry) => entry.session.conceptId === concept.id,
    );

    const liveEntries = conceptEntries.filter(
      (entry) =>
        entry.session.origin !== "sample" &&
        getAttemptSource(entry.attempt) === "live_user" &&
        getEffectiveEvaluation(entry.attempt) !== null,
    );
    const localAiEntries = conceptEntries.filter(
      (entry) =>
        entry.session.origin !== "sample" &&
        getAttemptSource(entry.attempt) === "local_ai_user" &&
        getEffectiveEvaluation(entry.attempt) !== null,
    );
    const mockSampleEntries = conceptEntries.filter(
      (entry) =>
        entry.session.origin !== "sample" && canUseForDemoAnalytics(entry.attempt),
    );
    const selfCheckEntries = conceptEntries.filter(
      (entry) =>
        entry.session.origin !== "sample" && isSelfCheckAttempt(entry.attempt),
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

    // Choose pool strictly by provenance priority (never mix Live, Local AI, and Mock attempts into one score!)
    const activePoolEntries =
      filter === "live"
        ? liveEntries
        : filter === "local_ai"
          ? localAiEntries
          : filter === "mock"
            ? mockSampleEntries
            : filter === "sample"
              ? sampleEntries
              : liveEntries.length > 0
                ? liveEntries
                : localAiEntries.length > 0
                  ? localAiEntries
                  : mockSampleEntries.length > 0
                    ? mockSampleEntries
                    : sampleEntries;

    const distinctAiPools =
      (liveEntries.length > 0 ? 1 : 0) + (localAiEntries.length > 0 ? 1 : 0);

    const source: ConceptProgress["source"] =
      filter === "live"
        ? liveEntries.length > 0
          ? "live"
          : "none"
        : filter === "local_ai"
          ? localAiEntries.length > 0
            ? "local_ai"
            : "none"
          : filter === "sample"
            ? sampleEntries.length > 0
              ? "sample"
              : "none"
            : filter === "mock"
              ? mockSampleEntries.length > 0
                ? "experience"
                : selfCheckEntries.length > 0
                  ? "self_check"
                  : ungradedEntries.length > 0
                    ? "unverified"
                    : "none"
              : distinctAiPools > 1 ||
                  (distinctAiPools === 1 && mockSampleEntries.length > 0)
                ? "mixed"
                : liveEntries.length > 0
                  ? "live"
                  : localAiEntries.length > 0
                    ? "local_ai"
                    : mockSampleEntries.length > 0
                      ? "experience"
                      : selfCheckEntries.length > 0
                        ? "self_check"
                        : ungradedEntries.length > 0
                          ? "unverified"
                          : sampleEntries.length > 0
                            ? "sample"
                            : "none";

    const poolAttempts = activePoolEntries.map((e) => e.attempt);
    const liveAttempts = liveEntries.map((e) => e.attempt);
    const localAiAttempts = localAiEntries.map((e) => e.attempt);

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
      const scope = getRubricScope(latestAttemptEntry.attempt);
      const isQuickCheck = scope === "quick_check";
      const isTargetedReview = scope === "targeted_review";
      const attemptSrc = getAttemptSource(latestAttemptEntry.attempt);
      const isLiveAttemptEntry =
        attemptSrc === "live_user" || attemptSrc === "local_ai_user";

      if (!ev) {
        status = "미평가";
        verificationStatus = "ungraded";
      } else if (ev.passed === null) {
        status = "판정 보류";
        verificationStatus = "hold";
      } else if (ev.passed === false) {
        status = "교정 필요";
        verificationStatus = "failed";
      } else if (isQuickCheck || isTargetedReview) {
        status = "부분 검증";
        verificationStatus = isLiveAttemptEntry
          ? "partial_verified"
          : "demo_completed";
      } else if (latestAttemptEntry.attempt.phase === "TRANSFER") {
        status = "응용 통과";
        verificationStatus = isLiveAttemptEntry
          ? "transfer_verified"
          : "demo_completed";
      } else if (latestAttemptEntry.attempt.phase === "REVISE") {
        status = "재설명 통과";
        verificationStatus = isLiveAttemptEntry
          ? "explanation_verified"
          : "demo_completed";
      } else {
        status = "설명 통과";
        verificationStatus = isLiveAttemptEntry
          ? "explanation_verified"
          : "demo_completed";
      }
    } else if (selfCheckEntries.length > 0) {
      status = "자기점검";
      verificationStatus = "self_checked";
    } else if (ungradedEntries.length > 0) {
      status = "미평가";
      verificationStatus = "ungraded";
    }

    // FIX-04: Strictly separate partial learning scores (quick_check, targeted_review) from full_explanation!
    // NEVER fall back to quick_check or targeted_review when full_explanation is absent.
    const latestByScope = (
      attemptsList: Attempt[],
      scope: "quick_check" | "full_explanation" | "targeted_review" | "transfer",
      phaseFilter?: "EXPLAIN" | "REVISE" | "TRANSFER",
    ) =>
      attemptsList
        .filter(
          (a) =>
            getRubricScope(a) === scope &&
            (!phaseFilter || a.phase === phaseFilter) &&
            getEffectiveEvaluation(a) !== null,
        )
        .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))[0];

    const explanation = latestByScope(poolAttempts, "full_explanation", "EXPLAIN");
    const liveExplanation = latestByScope(liveAttempts, "full_explanation", "EXPLAIN");
    const quickCheck = latestByScope(poolAttempts, "quick_check");
    const targetedReview = latestByScope(poolAttempts, "targeted_review");
    const revision = latestEvaluatedByPhase(poolAttempts, "REVISE");
    const transfer = latestByScope(poolAttempts, "transfer", "TRANSFER");

    const explainEval = explanation ? getEffectiveEvaluation(explanation) : null;
    const liveExplainEval = liveExplanation
      ? getEffectiveEvaluation(liveExplanation)
      : null;
    const quickCheckEval = quickCheck ? getEffectiveEvaluation(quickCheck) : null;
    const targetedReviewEval = targetedReview
      ? getEffectiveEvaluation(targetedReview)
      : null;
    const reviseEval = revision ? getEffectiveEvaluation(revision) : null;
    const transferEval = transfer ? getEffectiveEvaluation(transfer) : null;

    const explanationScore = explainEval?.total ?? null;
    const quickCheckScore = quickCheckEval?.total ?? null;
    const quickCheckPercent = getEvaluationScorePercent(quickCheckEval);
    const targetedReviewScore = targetedReviewEval?.total ?? null;
    const targetedReviewPercent = getEvaluationScorePercent(targetedReviewEval);
    const revisionScore = reviseEval?.total ?? null;
    const transferScore = transferEval?.total ?? null;
    const transferPercent = getEvaluationScorePercent(transferEval);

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
        : filter === "local_ai"
          ? localAiAttempts.length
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
      quickCheckScore,
      quickCheckPercent,
      explanationScore,
      revisionScore,
      targetedReviewScore,
      targetedReviewPercent,
      transferScore,
      transferPercent,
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
      selfCheckAttempts: selfCheckEntries.length,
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
      if (
        src !== "live_user" &&
        src !== "local_ai_user" &&
        src !== "mock_sample"
      ) {
        return false;
      }
      return getEffectiveEvaluation(attempt) !== null;
    })
    .map(({ session, attempt }) => {
      const ev = getEffectiveEvaluation(attempt)!;
      const evaluated = getEvaluationScorePercent(ev);
      const src = getAttemptSource(attempt);
      const isLive = src === "live_user" || src === "local_ai_user";
      return {
        id: attempt.id,
        conceptId: session.conceptId,
        scenarioId: session.scenarioId,
        source:
          session.origin === "sample"
            ? ("sample" as const)
            : src === "live_user"
              ? ("live" as const)
              : src === "local_ai_user"
                ? ("local_ai" as const)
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
    if (
      getAttemptSource(attempt) !== "live_user" ||
      attempt.phase !== "EXPLAIN" ||
      getRubricScope(attempt) !== "full_explanation"
    ) {
      return false;
    }
    const ev = getEffectiveEvaluation(attempt);
    return ev !== null && ev.total !== null && !isHoldAttempt(attempt);
  });

  const localAiScored = scopedEntries.filter(({ attempt }) => {
    if (
      getAttemptSource(attempt) !== "local_ai_user" ||
      attempt.phase !== "EXPLAIN" ||
      getRubricScope(attempt) !== "full_explanation"
    ) {
      return false;
    }
    const ev = getEffectiveEvaluation(attempt);
    return ev !== null && ev.total !== null && !isHoldAttempt(attempt);
  });

  const demoScored = scopedEntries.filter(({ attempt }) => {
    if (
      !canUseForDemoAnalytics(attempt) ||
      attempt.phase !== "EXPLAIN" ||
      getRubricScope(attempt) !== "full_explanation"
    ) {
      return false;
    }
    const ev = getEffectiveEvaluation(attempt);
    return ev !== null && ev.total !== null && !isHoldAttempt(attempt);
  });

  const quickCheckScored = scopedEntries.filter(({ attempt }) => {
    if (getRubricScope(attempt) !== "quick_check") return false;
    const ev = getEffectiveEvaluation(attempt);
    return ev !== null && ev.total !== null && !isHoldAttempt(attempt);
  });

  const targetedReviewScored = scopedEntries.filter(({ attempt }) => {
    if (getRubricScope(attempt) !== "targeted_review") return false;
    const ev = getEffectiveEvaluation(attempt);
    return ev !== null && ev.total !== null && !isHoldAttempt(attempt);
  });

  const transferScored = scopedEntries.filter(({ attempt }) => {
    if (getRubricScope(attempt) !== "transfer") return false;
    const ev = getEffectiveEvaluation(attempt);
    return ev !== null && ev.total !== null && !isHoldAttempt(attempt);
  });

  const selfCheckCount = scopedEntries.filter(({ attempt }) =>
    isSelfCheckAttempt(attempt),
  ).length;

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
  const localAiAvg = calcAvg(localAiScored);
  const demoAvg = calcAvg(demoScored);
  return {
    completed,
    totalAttempts,
    avg: filter === "local_ai" ? localAiAvg : liveAvg,
    liveAvg,
    localAiAvg,
    demoAvg,
    quickCheckAvg: calcAvg(quickCheckScored),
    targetedReviewAvg: calcAvg(targetedReviewScored),
    transferAvg: calcAvg(transferScored),
    liveAttemptCount: liveScored.length,
    localAiAttemptCount: localAiScored.length,
    demoAttemptCount: demoScored.length,
    selfCheckCount,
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
