import type { MetacognitiveRisk } from "../types";

export interface ClassRecord {
  id: string;
  name: string;
  conceptId: string;
  score: number | null;
  selfScore: number | null;
  misconceptions: string[];
  hold: boolean;
  summary: string;
  metacognitiveRisk?: MetacognitiveRisk;
}

// Entirely synthetic class data for the competition demonstration.
export const mockClassRecords: ClassRecord[] = Array.from({ length: 29 }, (_, index) => {
  const conceptId = ["acid", "index", "rollback", "isolation"][index % 4];
  const misconception = ["ACID-R4", "IDX-R3", "RB-R3", "ISO-R3"][index % 4];
  return {
    id: `fixture-student-${index + 1}`,
    name: `가상 수강생 ${String(index + 1).padStart(2, "0")}`,
    conceptId,
    score: index % 11 === 0 ? null : 45 + (index * 7) % 51,
    selfScore: 55 + (index * 9) % 46,
    misconceptions: index % 3 === 0 ? [] : [misconception],
    hold: index % 11 === 0,
    summary: "시연용 가상 판정 기록",
  };
});
