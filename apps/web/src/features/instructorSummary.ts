import { concepts } from "../data/catalog";
import type { Attempt, DemoState } from "../types";
import {
  areAttemptsScoreComparable, getAttemptSource, getEffectiveEvaluation, isHoldAttempt, isIndependentAttempt,
} from "./evaluationSource";
import { transferStatus } from "./learningIntegrity";

interface Issue {
  concept: string;
  title: string;
  label: string;
  phase: Attempt["phase"];
  count: number;
}

// One latest eligible record per phase and session. Never infer student counts.
export function instructorSummary(state: DemoState, selectedConceptId = "") {
  const availableConcepts = new Map<string, string>();
  const transferGroups = new Map<string, { concept: string; question: string; count: number; passed: number }>();
  const issues = new Map<string, Issue>();
  const corrections = { initial: 0, corrected: 0, unresolved: 0, pending: 0 };
  const transfer = { passed: 0, retry: 0, hold: 0, not_started: 0, in_progress: 0, unavailable: 0, ungraded: 0 };
  let sessionCount = 0, recordCount = 0, hold = 0;
  for (const session of state.sessions) {
    if (session.origin === "sample") continue;
    const latest = new Map<Attempt["phase"], Attempt>();
    for (const attempt of session.attempts) {
      if (attempt.provider === "gemini" && getAttemptSource(attempt) === "live_user" &&
          getEffectiveEvaluation(attempt) && isIndependentAttempt(attempt)) {
        latest.set(attempt.phase, attempt);
      }
    }
    if (!latest.size) continue;
    const concept = session.conceptTitleSnapshot ?? concepts.find(({ id }) => id === session.conceptId)?.title ?? session.conceptId;
    availableConcepts.set(session.conceptId, concept);
    if (selectedConceptId && session.conceptId !== selectedConceptId) continue;
    sessionCount++;
    const attempts = [...latest.values()];
    recordCount += attempts.length;
    hold += attempts.filter(isHoldAttempt).length;
    transfer[transferStatus({ ...session, attempts })]++;

    const before = latest.get("EXPLAIN"), after = latest.get("REVISE");
    if (before && !isHoldAttempt(before)) {
      const comparable = after && areAttemptsScoreComparable(before, after, session.conceptId, session.conceptId);
      const revision = after && comparable ? getEffectiveEvaluation(after) : null;
      for (const item of getEffectiveEvaluation(before)!.judgments) {
        if (item.verdict !== "MISCONCEPTION") continue;
        corrections.initial++;
        const result = revision?.judgments.find((j) => j.criterionId === item.criterionId);
        if (result?.verdict === "MATCH") corrections.corrected++;
        else if (!result || result.verdict === "HOLD") corrections.pending++;
        else corrections.unresolved++;
      }
    }
    // A held revision supersedes the initial diagnosis without treating it as fixed.
    for (const [phase, attempt] of latest) {
      if ((phase === "EXPLAIN" && after) || isHoldAttempt(attempt)) continue;
      const ev = getEffectiveEvaluation(attempt)!;
      const source = attempt.contractId && attempt.contractVersion != null && attempt.modelName && attempt.policyVersion && attempt.questionId
        ? [attempt.contractId, attempt.contractVersion, attempt.modelName, attempt.policyVersion, attempt.questionId,
          (attempt.documentVersions ?? []).map(({ documentId, version, contentHash }) => JSON.stringify([documentId, version, contentHash])).sort()]
        : [session.id];
      const groupKey = [session.conceptId, ...source, ev.rubricId, ev.rubricVersion];
      if (phase === "TRANSFER") {
        const key = JSON.stringify(groupKey);
        const group = transferGroups.get(key) ?? { concept, question: attempt.question, count: 0, passed: 0 };
        group.count++;
        if (ev.passed) group.passed++;
        transferGroups.set(key, group);
      }
      const seen = new Set<string>();
      for (const item of ev.judgments) {
        if (item.verdict !== "MISCONCEPTION" && item.verdict !== "MISSING") continue;
        if (seen.has(item.criterionId)) continue;
        seen.add(item.criterionId);
        const key = JSON.stringify([...groupKey, phase, item.criterionId, item.verdict]);
        const group = issues.get(key) ?? {
          title: item.title, concept, phase, count: 0,
          label: item.verdict === "MISCONCEPTION" ? "오개념" : "빠진 개념",
        };
        group.count++;
        issues.set(key, group);
      }
    }
  }
  const confirmed = transfer.passed + transfer.retry;
  return {
    availableConcepts: [...availableConcepts.entries()].sort((a, b) => a[1].localeCompare(b[1], "ko")),
    recordCount, sessionCount, hold, corrections, transfer, confirmed,
    transferRate: confirmed ? Math.round(100 * transfer.passed / confirmed) : null,
    transferGroups: [...transferGroups.entries()],
    issues: [...issues.entries()].sort((a, b) => b[1].count - a[1].count),
  };
}
