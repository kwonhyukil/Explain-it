import {
  evidenceById,
  getRubricById,
  quickCheckRubrics,
  rubrics,
  transferRubrics,
} from "./rubrics";
import "./reviewQuestions";
import type { Criterion, Phase, RubricDefinition, RubricScope } from "../types";

export interface LiveRubric {
  rubricId: string;
  scope: RubricScope;
  version: string;
  approvedSources: { id: string; page: string; text: string }[];
  rubricItems: {
    id: string;
    keyword: string;
    weight: number;
    required: boolean;
    evidenceIds: string[];
  }[];
}

const LIVE_SUPPORTED_CONCEPTS = new Set(["acid", "index"]);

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
  ["acid", "index"].map((conceptId) => [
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
 * Resolves the Live AI rubric with question/rubricId priority over coarse (conceptId, phase).
 */
export function liveRubricFor(
  conceptId: string,
  phase: Phase,
  options?: { rubricId?: string; scope?: RubricScope },
): LiveRubric | undefined {
  if (!isLiveConceptSupported(conceptId)) return undefined;

  if (options?.rubricId) {
    const byId = getRubricById(options.rubricId);
    if (byId && byId.conceptId === conceptId) {
      return mapDefinitionToLiveRubric(byId);
    }
  }

  if (options?.scope === "quick_check") {
    const quickDef = quickCheckRubrics[conceptId];
    return quickDef ? mapDefinitionToLiveRubric(quickDef) : undefined;
  }

  const raw =
    phase === "TRANSFER" ? transferRubrics[conceptId] : rubrics[conceptId];
  if (!raw) return undefined;
  const scope: RubricScope =
    phase === "TRANSFER" ? "transfer" : "full_explanation";
  const rubricId = `${conceptId}-${phase === "TRANSFER" ? "transfer" : "explain"}`;
  return mapCriteriaToLiveRubric(rubricId, scope, raw.version, raw.criteria);
}
