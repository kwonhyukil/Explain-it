import { concepts, quickCheckQuestions, scenarios } from "./catalog";
import {
  getLiveSupportedConceptIds,
  isLiveConceptSupported,
  liveRubricFor,
} from "./liveRubrics";
import { reviewQuestionBank } from "./reviewQuestions";
import { evidenceById, getRubricById } from "./rubrics";
import type { Phase, RubricScope } from "../types";

export interface ContractCriterion {
  id: string;
  keyword: string;
  description: string;
  weight: number;
  required: boolean;
  evidenceIds: string[];
}

export interface ContractEvidence {
  id: string;
  page: string;
  text: string;
  sourceKind: "demo_fixture";
}

export interface EvaluationContract {
  conceptId: string;
  questionId: string;
  questionText: string;
  phase: Phase;
  rubricId: string;
  rubricVersion: string;
  rubricScope: RubricScope;
  criteria: ContractCriterion[];
  evidence: ContractEvidence[];
}

export interface EvaluationContractBundle {
  schemaVersion: "1.0.0";
  trustNotice: string;
  supportedConceptIds: string[];
  contracts: EvaluationContract[];
}

export const CONTRACT_TRUST_NOTICE =
  "서비스 내부 평가 계약에 등록된 시연용 근거 fixture입니다. 실제 교수자 승인 강의자료 또는 검증된 PDF 원문이 아닙니다.";

function buildContract(input: {
  conceptId: string;
  questionId: string;
  questionText: string;
  phase: Phase;
  rubricId: string;
  rubricScope: RubricScope;
}): EvaluationContract {
  const def = getRubricById(input.rubricId);
  if (!def || def.conceptId !== input.conceptId || def.scope !== input.rubricScope) {
    throw new Error(
      `Invalid evaluation contract rubric mapping: ${input.conceptId} / ${input.rubricId} / ${input.rubricScope}`,
    );
  }
  const totalMax = def.criteria.reduce((sum, c) => sum + c.maxScore, 0) || 10;
  const criteria: ContractCriterion[] = def.criteria.map((c) => ({
    id: c.criterionId,
    keyword: c.title,
    description: c.description,
    weight: c.weight ?? Math.round((c.maxScore / totalMax) * 100),
    required: c.isCore,
    evidenceIds: [...c.evidenceIds],
  }));
  const evidenceIds = [...new Set(criteria.flatMap((c) => c.evidenceIds))];
  const evidence: ContractEvidence[] = evidenceIds.map((id) => {
    const ev = evidenceById[id];
    if (!ev) {
      throw new Error(`Missing evidence fixture '${id}' for rubric '${def.id}'`);
    }
    return {
      id: ev.id,
      page: ev.locator,
      text: ev.quote,
      sourceKind: "demo_fixture",
    };
  });
  return {
    conceptId: input.conceptId,
    questionId: input.questionId,
    questionText: input.questionText,
    phase: input.phase,
    rubricId: def.id,
    rubricVersion: def.version,
    rubricScope: def.scope,
    criteria,
    evidence,
  };
}

export function buildEvaluationContractBundle(): EvaluationContractBundle {
  const supportedIds = getLiveSupportedConceptIds();
  const seenKey = new Set<string>();
  const contracts: EvaluationContract[] = [];

  const pushUnique = (contract: EvaluationContract) => {
    const key = `${contract.conceptId}::${contract.questionId}::${contract.phase}`;
    if (seenKey.has(key)) return;
    seenKey.add(key);
    contracts.push(contract);
  };

  for (const conceptId of supportedIds) {
    const concept = concepts.find((c) => c.id === conceptId);
    if (!concept) continue;

    // 1. Quick-check contract
    const quickQ = quickCheckQuestions[conceptId];
    if (quickQ) {
      pushUnique(
        buildContract({
          conceptId,
          questionId: quickQ.id,
          questionText: quickQ.question,
          phase: "EXPLAIN",
          rubricId: quickQ.rubricId,
          rubricScope: "quick_check",
        }),
      );
    }

    // 2. Canonical full_explanation (EXPLAIN & REVISE) contracts
    const explainText = concept.explainQuestion ?? concept.description;
    pushUnique(
      buildContract({
        conceptId,
        questionId: `${conceptId}-explain-Q1`,
        questionText: explainText,
        phase: "EXPLAIN",
        rubricId: `${conceptId}-explain`,
        rubricScope: "full_explanation",
      }),
    );
    pushUnique(
      buildContract({
        conceptId,
        questionId: `${conceptId}-revise-Q1`,
        questionText: `이전 진단에서 확인된 부족한 부분을 보완해 '${concept.title}'의 핵심 개념과 이유를 다시 설명해 주세요.`,
        phase: "REVISE",
        rubricId: `${conceptId}-explain`,
        rubricScope: "full_explanation",
      }),
    );

    // 3. Canonical transfer contract
    if (concept.transferQuestion && getRubricById(`${conceptId}-transfer`)) {
      pushUnique(
        buildContract({
          conceptId,
          questionId: `${conceptId}-transfer-Q1`,
          questionText: concept.transferQuestion,
          phase: "TRANSFER",
          rubricId: `${conceptId}-transfer`,
          rubricScope: "transfer",
        }),
      );
    }

    // 4. Scenario step contracts for this concept
    for (const scenario of scenarios) {
      if (scenario.conceptId !== conceptId) continue;
      for (const step of scenario.steps) {
        if (!step.questionId || !step.rubricId || !step.rubricScope) continue;
        if (!getRubricById(step.rubricId)) continue;
        pushUnique(
          buildContract({
            conceptId,
            questionId: step.questionId,
            questionText: step.question,
            phase: step.phase,
            rubricId: step.rubricId,
            rubricScope: step.rubricScope,
          }),
        );
      }
    }

    // 5. Targeted review contracts for this concept
    for (const rq of reviewQuestionBank) {
      if (rq.conceptId !== conceptId) continue;
      pushUnique(
        buildContract({
          conceptId,
          questionId: rq.id,
          questionText: rq.question,
          phase: "EXPLAIN",
          rubricId: rq.rubricId,
          rubricScope: "targeted_review",
        }),
      );
    }
  }

  return {
    schemaVersion: "1.0.0",
    trustNotice: CONTRACT_TRUST_NOTICE,
    supportedConceptIds: supportedIds,
    contracts,
  };
}

let cachedContracts: EvaluationContract[] | null = null;

export function getRegisteredEvaluationContracts(): EvaluationContract[] {
  if (!cachedContracts) {
    cachedContracts = buildEvaluationContractBundle().contracts;
  }
  return cachedContracts;
}

export function clearEvaluationContractCache(): void {
  cachedContracts = null;
}

/**
 * Resolves the authoritative client-side mirror of a server-approved evaluation contract.
 * Never falls back silently when an explicit questionId or rubricId does not match the contract.
 */
export function resolveEvaluationContract(
  conceptId: string,
  phase: Phase,
  options?: {
    questionId?: string;
    rubricId?: string;
    rubricScope?: RubricScope;
  },
): EvaluationContract | undefined {
  if (!isLiveConceptSupported(conceptId)) return undefined;

  // Validate rubric lookup first (strict, no silent fallback)
  const rubric = liveRubricFor(conceptId, phase, {
    rubricId: options?.rubricId,
    scope: options?.rubricScope,
  });
  if (!rubric) return undefined;

  const contracts = getRegisteredEvaluationContracts();

  if (options?.questionId) {
    const exact = contracts.find(
      (c) =>
        c.conceptId === conceptId &&
        c.questionId === options.questionId &&
        c.phase === phase &&
        c.rubricId === rubric.rubricId &&
        c.rubricScope === rubric.scope,
    );
    return exact;
  }

  // Canonical default questionId for (conceptId, phase, rubric.scope) when caller omitted questionId
  const canonicalId =
    rubric.scope === "quick_check"
      ? `${conceptId}-quick-Q1`
      : phase === "TRANSFER"
        ? `${conceptId}-transfer-Q1`
        : phase === "REVISE"
          ? `${conceptId}-revise-Q1`
          : `${conceptId}-explain-Q1`;

  return (
    contracts.find(
      (c) =>
        c.conceptId === conceptId &&
        c.questionId === canonicalId &&
        c.phase === phase &&
        c.rubricId === rubric.rubricId &&
        c.rubricScope === rubric.scope,
    ) ??
    contracts.find(
      (c) =>
        c.conceptId === conceptId &&
        c.phase === phase &&
        c.rubricId === rubric.rubricId &&
        c.rubricScope === rubric.scope,
    )
  );
}
