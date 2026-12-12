import {
  evidenceById,
  getRubricById,
  quickCheckRubrics,
  rubrics,
  transferRubrics,
} from "./rubrics";
import "./reviewQuestions";
import type {
  Criterion,
  EvidenceGroundingKind,
  Phase,
  RubricDefinition,
  RubricScope,
} from "../types";

export interface LiveRubric {
  rubricId: string;
  scope: RubricScope;
  version: string;
  approvedSources: {
    id: string; page: string; text: string;
    materialTitle?: string; documentId?: string; documentVersion?: number;
  }[];
  rubricItems: {
    id: string;
    keyword: string;
    weight: number;
    required: boolean;
    evidenceIds: string[];
    sourceQuote?: string | null;
    groundingKind?: EvidenceGroundingKind;
  }[];
}

const LIVE_SUPPORTED_CONCEPTS = new Set([
  "acid",
  "isolation",
  "rollback",
  "index",
]);

export function getLiveSupportedConceptIds(): string[] {
  return [...LIVE_SUPPORTED_CONCEPTS];
}

export function isLiveConceptSupported(conceptId: string): boolean {
  return LIVE_SUPPORTED_CONCEPTS.has(conceptId);
}

// Demo-approved local teaching cards. These are not verified lecture PDF quotations.
function mapCriteriaToLiveRubric(
  rubricId: string,
  scope: RubricScope,
  version: string,
  criteria: Criterion[],
): LiveRubric {
  const totalMax = criteria.reduce((sum, c) => sum + c.maxScore, 0) || 10;
  return {
    rubricId,
    scope,
    version,
    approvedSources: [
      ...new Set(criteria.flatMap((item) => item.evidenceIds)),
    ].map((id) => ({
      id,
      page: evidenceById[id].locator,
      text: evidenceById[id].quote,
    })),
    rubricItems: criteria.map((item) => ({
      id: item.criterionId,
      keyword: item.title,
      weight: item.weight ?? Math.round((item.maxScore / totalMax) * 100),
      required: item.isCore,
      evidenceIds: item.evidenceIds,
    })),
  };
}

export function mapDefinitionToLiveRubric(def: RubricDefinition): LiveRubric {
  return mapCriteriaToLiveRubric(def.id, def.scope, def.version, def.criteria);
}

export const liveRubrics: Record<string, LiveRubric> = Object.fromEntries(
  ["acid", "isolation", "rollback", "index"].map((conceptId) => [
    conceptId,
    mapCriteriaToLiveRubric(
      `${conceptId}-explain`,
      "full_explanation",
      rubrics[conceptId].version,
      rubrics[conceptId].criteria,
    ),
  ]),
);

/**
 * Resolves the Live AI rubric with strict question/rubricId matching.
 * Never silently falls back to a full_explanation rubric when an explicit rubricId is unknown or mismatched.
 */
export function liveRubricFor(
  conceptId: string,
  phase: Phase,
  options?: { rubricId?: string; scope?: RubricScope },
): LiveRubric | undefined {
  if (!isLiveConceptSupported(conceptId)) return undefined;

  if (options?.rubricId) {
    const byId = getRubricById(options.rubricId);
    if (
      !byId ||
      byId.conceptId !== conceptId ||
      (options.scope && byId.scope !== options.scope)
    ) {
      return undefined;
    }
    return mapDefinitionToLiveRubric(byId);
  }

  if (options?.scope === "quick_check") {
    const quickDef = quickCheckRubrics[conceptId];
    return quickDef ? mapDefinitionToLiveRubric(quickDef) : undefined;
  }

  if (options?.scope === "targeted_review") {
    // Targeted review always requires an explicit rubricId; never fall back to full_explanation.
    return undefined;
  }

  const raw =
    phase === "TRANSFER" ? transferRubrics[conceptId] : rubrics[conceptId];
  if (!raw) return undefined;
  const scope: RubricScope =
    phase === "TRANSFER" ? "transfer" : "full_explanation";
  if (options?.scope && options.scope !== scope) {
    return undefined;
  }
  const rubricId = `${conceptId}-${phase === "TRANSFER" ? "transfer" : "explain"}`;
  return mapCriteriaToLiveRubric(rubricId, scope, raw.version, raw.criteria);
}
