import { evidenceById, rubrics, transferRubrics } from "./rubrics";
import type { Phase } from "../types";

export interface LiveRubric {
  version: string;
  approvedSources: { id: string; page: string; text: string }[];
  rubricItems: { id: string; keyword: string; weight: number; required: boolean; evidenceIds: string[] }[];
}

// Demo-approved local teaching cards. These are not verified lecture PDF quotations.
function mapRubric(rubric: typeof rubrics[string]) {
  return {
    version: rubric.version,
    approvedSources: [...new Set(rubric.criteria.flatMap(item => item.evidenceIds))].map(id => ({
      id, page: evidenceById[id].locator, text: evidenceById[id].quote,
    })),
    rubricItems: rubric.criteria.map(item => ({
      id: item.criterionId, keyword: item.title, weight: 20, required: item.isCore,
      evidenceIds: item.evidenceIds,
    })),
  };
}
export const liveRubrics = Object.fromEntries(["acid", "index"].map(conceptId => [conceptId, mapRubric(rubrics[conceptId])])) as Record<string, LiveRubric>;
export function liveRubricFor(conceptId: string, phase: Phase): LiveRubric | undefined {
  if (!liveRubrics[conceptId]) return undefined;
  const rubric = phase === "TRANSFER" ? transferRubrics[conceptId] : rubrics[conceptId];
  return rubric ? mapRubric(rubric) : undefined;
}
