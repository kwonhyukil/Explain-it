import { concepts } from "../data/catalog";
import type { ConceptProgress, LearningSession } from "../types";

export function progressFor(sessions: LearningSession[]): ConceptProgress[] {
  return concepts.map((concept) => {
    const matching = sessions.filter(
      (session) => session.conceptId === concept.id,
    );
    const attempts = matching.flatMap((session) => session.attempts);
    const latest = [...matching].sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt),
    )[0];
    let status: ConceptProgress["status"] = "미시작";
    if (latest) {
      if (latest.status === "REVIEW_REQUIRED") status = "판정 보류";
      else if (latest.status === "COMPLETED") status = "응용 통과";
      else if (latest.attempts.at(-1)?.evaluation.passed === false)
        status = "교정 필요";
      else if (
        latest.attempts.some(
          (attempt) => attempt.phase === "EXPLAIN" && attempt.evaluation.passed,
        )
      )
        status = "설명 통과";
      else status = "학습 중";
    }
    const scored = attempts
      .filter((attempt) => attempt.evaluation.total !== null)
      .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
    const lastScore = scored[0]?.evaluation.total;
    const mastery =
      lastScore == null
        ? concept.initialMastery
        : Math.round((lastScore / 10) * 100);
    return {
      conceptId: concept.id,
      status,
      mastery,
      attempts: attempts.length,
      lastAt: latest?.updatedAt ?? null,
    };
  });
}

export function gapData(sessions: LearningSession[]) {
  return sessions
    .flatMap((session) =>
      session.attempts.map((attempt) => ({
        id: attempt.id,
        conceptId: session.conceptId,
        scenarioId: session.scenarioId,
        self: attempt.selfScore,
        evaluated:
          attempt.evaluation.total === null
            ? null
            : attempt.evaluation.total * 10,
        gap:
          attempt.evaluation.total === null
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
    .filter((attempt) => attempt.evaluation.total !== null);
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
