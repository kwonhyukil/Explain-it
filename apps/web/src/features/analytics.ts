import { concepts } from "../data/catalog";
import type { ConceptProgress, LearningSession } from "../types";

export function progressFor(sessions: LearningSession[]): ConceptProgress[] {
  return concepts.map((concept) => {
    const actual = sessions.filter(session => session.conceptId === concept.id && session.origin !== "sample");
    const samples = sessions.filter(session => session.conceptId === concept.id && session.origin === "sample");
    const matching = actual.length ? actual : samples;
    const source = actual.length ? "experience" as const : samples.length ? "sample" as const : "none" as const;
    const attempts = matching.flatMap((session) => session.attempts);
    const latest = [...matching].sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt),
    )[0];
    let status: ConceptProgress["status"] = "미시작";
    if (latest) status = latest.learningStatus === "REVIEW_REQUIRED" ? "판정 보류" : latest.learningStatus === "TRANSFER_PASSED" ? "응용 통과" : latest.learningStatus === "REVISION_PASSED" ? "재설명 통과" : latest.learningStatus === "EXPLANATION_PASSED" ? "설명 통과" : latest.learningStatus === "NEEDS_CORRECTION" ? "교정 필요" : latest.status === "REVIEW_REQUIRED" ? "판정 보류" : latest.status === "COMPLETED" ? "응용 통과" : "학습 중";
    const latestFor = (phase: "EXPLAIN" | "REVISE" | "TRANSFER") => attempts.filter(a => a.phase === phase).sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))[0];
    const explanation = latestFor("EXPLAIN");
    const revision = latestFor("REVISE");
    const transfer = latestFor("TRANSFER");
    const explanationScore = explanation?.evaluation.total ?? null;
    const revisionScore = revision?.evaluation.total ?? null;
    const transferScore = transfer?.evaluation.total ?? null;
    const selfScore = explanation?.selfScore ?? null;
    const unresolved = revision?.evaluation.passed ? [] : attempts;
    const misconceptionCount = unresolved.flatMap(a => a.evaluation.judgments).filter(j => j.verdict === "MISCONCEPTION").length;
    const missingCoreCount = unresolved.flatMap(a => a.evaluation.judgments).filter(j => j.verdict === "MISSING" && ["R2", "R3", "R4", "R5"].some(code => j.code.endsWith(code))).length;
    return {
      conceptId: concept.id,
      status,
      source,
      mastery: explanationScore === null ? null : explanationScore * 10,
      explanationScore,
      revisionScore,
      transferScore,
      selfScore,
      gap: explanationScore === null || selfScore === null ? null : selfScore - explanationScore * 10,
      misconceptionCount,
      missingCoreCount,
      attempts: attempts.length,
      lastAt: latest?.updatedAt ?? null,
    };
  });
}

export function gapData(sessions: LearningSession[]) {
  return sessions
    .flatMap((session) =>
      session.attempts.filter(attempt => attempt.phase === "EXPLAIN").map((attempt) => ({
        id: attempt.id,
        conceptId: session.conceptId,
        scenarioId: session.scenarioId,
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

export function summaryMetrics(sessions: LearningSession[]) {
  const completed = sessions.filter(
    (session) => session.status === "COMPLETED",
  ).length;
  const totalAttempts = sessions.reduce(
    (sum, session) => sum + session.attempts.length,
    0,
  );
  const scored = sessions
    .flatMap((session) => session.attempts)
    .filter((attempt) => attempt.phase === "EXPLAIN" && attempt.evaluation.total !== null);
  const avg = scored.length
    ? Math.round(
        scored.reduce(
          (sum, attempt) => sum + attempt.evaluation.total! * 10,
          0,
        ) / scored.length,
      )
    : null;
  return {
    completed,
    totalAttempts,
    avg,
    active: sessions.filter(
      (session) =>
        session.status === "PAUSED" ||
        session.status === "WAITING_INPUT" ||
        session.status === "SHOWING_RESULT",
    ).length,
  };
}
