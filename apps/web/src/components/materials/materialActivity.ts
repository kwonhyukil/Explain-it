import { getEffectiveEvaluation, isHoldAttempt, canUseForLearningMastery } from "../../features/evaluationSource";
import type { LearningMaterial, LearningSession } from "../../types";

export function canResume(session: LearningSession) {
  return session.status === "PAUSED" || session.status === "WAITING_INPUT" || session.status === "SHOWING_RESULT";
}

// Count only the latest live outcome for each concept in this material.
export function materialActivity(sessions: LearningSession[], material: LearningMaterial | undefined) {
  const ordered = sessions.filter(s => material && s.origin !== "sample" && s.materialId === material.id)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const seen = new Set<string>();
  const passed = new Set<string>();
  for (const session of ordered) {
    if (seen.has(session.conceptId)) continue;
    const latest = session.attempts.filter(a => a.phase === "TRANSFER"
      && (a.provider === "gemini" || a.provider === "ollama")).at(-1);
    if (!latest) continue;
    seen.add(session.conceptId);
    const sameVersion = latest.documentVersions?.some(doc =>
      doc.documentId === material?.id && doc.version === material.version);
    if (sameVersion && canUseForLearningMastery(latest)) passed.add(session.conceptId);
  }
  return { last: ordered[0], unfinished: ordered.find(canResume), passed };
}

export function unresolvedTitles(session: LearningSession) {
  const latest = session.attempts.filter(a => a.phase === "REVISE" || a.phase === "EXPLAIN").at(-1);
  if (!latest || isHoldAttempt(latest)) return [];
  return getEffectiveEvaluation(latest)?.judgments
    .filter(item => item.verdict === "MISSING" || item.verdict === "MISCONCEPTION")
    .map(item => item.title) ?? [];
}

export function roadmapStatus(material: LearningMaterial) {
  if (material.blueprintStatus === "ready") return "AI 로드맵 준비됨";
  if (material.blueprintStatus === "fallback_rule") return "규칙 기반 로드맵";
  if (material.linkedConceptIds.length) return "학습 개념 등록됨";
  return "개념 준비 필요";
}
