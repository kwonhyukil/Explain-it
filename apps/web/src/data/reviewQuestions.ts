import type { ReviewQuestion, RubricDefinition } from "../types";
import { registerRubricDefinition } from "./rubrics";

interface TargetedReviewSpec {
  id: string;
  conceptId: string;
  criterionId: string;
  criterionLabel: string;
  question: string;
  difficulty: "basic" | "intermediate" | "transfer";
  evidenceIds: string[];
  coreTitle: string;
  coreDesc: string;
  reasonTitle: string;
  reasonDesc: string;
  sampleAnswer: string;
}

const TARGETED_SPECS: TargetedReviewSpec[] = [
  // ACID criteria
  {
    id: "rev-acid-r1",
    conceptId: "acid",
    criterionId: "ACID-R1",
    criterionLabel: "트랜잭션 정의와 필요성",
    question:
      "계좌 이체에서 출금과 입금을 각각 따로 처리하지 않고 하나의 트랜잭션으로 묶어야 하는 이유는 무엇인가요?",
    difficulty: "basic",
    evidenceIds: ["transaction"],
    coreTitle: "단일 작업 단위 이해",
    coreDesc: "관련 변경(출금·입금)을 하나의 트랜잭션 단위로 묶어야 함을 설명",
    reasonTitle: "부분 처리 방지 이유",
    reasonDesc: "개별 처리 시 중간 실패로 데이터가 어긋날 수 있음을 설명",
    sampleAnswer:
      "출금과 입금은 서로 분리될 수 없는 관련 변경이므로 하나의 트랜잭션으로 묶어야 한다. 따로 처리하면 중간 오류로 부분 처리 상태가 남아 데이터 정합성이 깨진다.",
  },
  {
    id: "rev-acid-r2",
    conceptId: "acid",
    criterionId: "ACID-R2",
    criterionLabel: "Atomicity · 원자성",
    question:
      "출금은 성공했지만 입금이 실패했다면 어떻게 처리해야 하나요? 원자성과 연결해 설명해 주세요.",
    difficulty: "basic",
    evidenceIds: ["atomicity", "rollback"],
    coreTitle: "원자성 기반 전체 취소 판단",
    coreDesc: "일부 실패 시 출금을 포함해 작업 전체를 취소(ROLLBACK)해야 한다고 판단",
    reasonTitle: "부분 완료 불가 이유",
    reasonDesc: "원자성은 전부 성공 또는 전부 취소만 허용해 불완전한 결과를 막음을 설명",
    sampleAnswer:
      "출금은 성공하고 입금이 실패했다면 출금까지 포함해 이체 작업 전체를 ROLLBACK으로 취소해야 한다. 원자성은 작업 전체가 성공하거나 전체가 취소되도록 해 부분 완료를 허용하지 않기 때문이다.",
  },
  {
    id: "rev-acid-r3",
    conceptId: "acid",
    criterionId: "ACID-R3",
    criterionLabel: "Consistency · 일관성",
    question:
      "재고 수량이 음수가 될 수 없다는 규칙은 거래 과정에서 어떻게 유지되어야 하나요?",
    difficulty: "intermediate",
    evidenceIds: ["consistency"],
    coreTitle: "일관성과 데이터 제약 유지",
    coreDesc: "트랜잭션 전후에 재고 음수 금지 같은 정의된 데이터 제약이 항상 유지되어야 함을 설명",
    reasonTitle: "제약 위반 시 처리 연결",
    reasonDesc: "제약을 위반하는 변경은 확정하지 않고 유효한 상태만 남도록 보장함을 설명",
    sampleAnswer:
      "일관성에 따라 트랜잭션 전후로 재고 수량이 음수가 될 수 없다는 데이터 제약이 항상 유지되어야 한다. 재고가 부족해 제약을 위반하는 거래는 확정되지 않고 유효한 상태가 보존되어야 한다.",
  },
  {
    id: "rev-acid-r4",
    conceptId: "acid",
    criterionId: "ACID-R4",
    criterionLabel: "Isolation · 격리성",
    question:
      "두 사람이 동시에 같은 좌석을 예약할 때 발생하는 간섭을 어떻게 제어해야 하나요?",
    difficulty: "intermediate",
    evidenceIds: ["isolation", "conflict"],
    coreTitle: "격리성 기반 동시 간섭 제어",
    coreDesc: "동시에 실행되는 트랜잭션이 서로의 중간 작업에 간섭하지 못하도록 격리성으로 제어함을 설명",
    reasonTitle: "중복 예약 방지 이유",
    reasonDesc: "두 예약이 같은 잔여 좌석을 동시에 읽어 중복 확정하는 충돌을 막아야 함을 설명",
    sampleAnswer:
      "트랜잭션 격리성으로 동시에 실행되는 두 예약 작업 간의 간섭을 제어해야 한다. 한 예약 트랜잭션이 좌석 확인과 변경을 마칠 때까지 다른 트랜잭션이 충돌하지 않도록 막아 중복 예약을 방지한다.",
  },
  {
    id: "rev-acid-r5",
    conceptId: "acid",
    criterionId: "ACID-R5",
    criterionLabel: "Durability · 지속성",
    question:
      "결제가 정상적으로 확정된 직후 서버에 장애가 발생했다면 결제 기록은 어떻게 되어야 하나요?",
    difficulty: "basic",
    evidenceIds: ["durability"],
    coreTitle: "지속성 기반 확정 기록 보존",
    coreDesc: "확정(COMMIT)된 결제 기록은 서버 장애가 발생해도 유실되지 않고 유지되어야 함을 설명",
    reasonTitle: "지속성 역할 설명",
    reasonDesc: "지속성은 한 번 확정된 변경이 장애 이후에도 영구히 남도록 보장하는 성질임을 설명",
    sampleAnswer:
      "결제가 정상적으로 확정(COMMIT)됐다면 직후 서버에 장애가 발생하더라도 결제 기록은 사라지지 않고 유지되어야 한다. 지속성은 확정된 변경이 장애 후에도 영구히 보존되도록 보장하는 성질이기 때문이다.",
  },
  // Isolation criteria
  {
    id: "rev-iso-r2",
    conceptId: "isolation",
    criterionId: "ISO-R2",
    criterionLabel: "읽기 충돌 이해",
    question:
      "두 사용자가 같은 잔여 좌석 정보를 동시에 읽고 변경하려고 할 때 어떤 충돌 문제가 생길 수 있나요?",
    difficulty: "basic",
    evidenceIds: ["conflict"],
    coreTitle: "동시 읽기·변경 충돌 설명",
    coreDesc: "같은 데이터를 동시에 읽고 수정할 때 중복 예약 등 충돌이 생길 수 있음을 설명",
    reasonTitle: "발생 원인 연결",
    reasonDesc: "한 작업의 변경이 반영되기 전에 다른 작업이 이전 상태를 읽기 때문임을 설명",
    sampleAnswer:
      "두 사용자가 같은 좌석 정보를 동시에 읽고 변경하면 둘 다 예약 가능하다고 판단해 중복 예약 충돌이 발생할 수 있다. 한쪽의 변경이 완료되기 전에 다른 쪽이 같은 데이터를 읽기 때문이다.",
  },
  {
    id: "rev-iso-r3",
    conceptId: "isolation",
    criterionId: "ISO-R3",
    criterionLabel: "격리성의 핵심",
    question:
      "동시에 실행되는 두 트랜잭션이 서로 간섭하지 않도록 격리성은 어떤 역할을 하나요?",
    difficulty: "basic",
    evidenceIds: ["isolation"],
    coreTitle: "격리성 핵심 역할",
    coreDesc: "동시 실행 트랜잭션 간의 간섭을 제어하는 성질임을 설명",
    reasonTitle: "상황 적용 설명",
    reasonDesc: "격리를 통해 동시 예약이나 수정 시 데이터 혼선을 막음을 설명",
    sampleAnswer:
      "격리성은 동시에 실행되는 트랜잭션들이 서로의 중간 상태에 간섭하지 못하도록 제어한다. 이를 통해 여러 요청이 동시에 들어와도 안전한 결과를 보장한다.",
  },
  {
    id: "rev-iso-r4",
    conceptId: "isolation",
    criterionId: "ISO-R4",
    criterionLabel: "격리 수준 차이",
    question:
      "트랜잭션 격리 수준을 다르게 설정하면 동시 실행 현상에 어떤 차이가 생기나요?",
    difficulty: "intermediate",
    evidenceIds: ["level"],
    coreTitle: "격리 수준별 허용 현상",
    coreDesc: "격리 수준에 따라 허용되는 동시 실행 현상과 제어 강도가 달라짐을 설명",
    reasonTitle: "선택 고려 사항",
    reasonDesc: "정합성 보호 수준과 동시 처리 성능의 차이를 함께 설명",
    sampleAnswer:
      "격리 수준에 따라 허용되는 동시 실행 현상이 달라진다. 수준이 높을수록 동시 간섭을 엄격히 막지만, 수준 선택 시 보호 강도와 동시 처리 효율을 함께 고려해야 한다.",
  },
  // Rollback criteria
  {
    id: "rev-rb-r2",
    conceptId: "rollback",
    criterionId: "RB-R2",
    criterionLabel: "COMMIT의 역할",
    question:
      "결제 기록과 재고 차감이 모두 성공했을 때 COMMIT은 어떤 역할을 하며 언제 실행해야 하나요?",
    difficulty: "basic",
    evidenceIds: ["commit"],
    coreTitle: "COMMIT의 확정 역할",
    coreDesc: "COMMIT이 트랜잭션의 모든 변경을 최종 확정함을 설명",
    reasonTitle: "실행 조건 설명",
    reasonDesc: "묶인 모든 작업이 정상 완료됐을 때만 실행해야 함을 설명",
    sampleAnswer:
      "COMMIT은 트랜잭션 안에서 수행한 변경을 최종 확정하는 명령이다. 결제 기록과 재고 차감이 모두 정상적으로 성공했을 때 실행한다.",
  },
  {
    id: "rev-rb-r3",
    conceptId: "rollback",
    criterionId: "RB-R3",
    criterionLabel: "ROLLBACK의 역할",
    question:
      "결제는 기록됐지만 재고 차감에서 오류가 났을 때 ROLLBACK은 확정 전 변경을 어떻게 처리하나요?",
    difficulty: "basic",
    evidenceIds: ["rollback"],
    coreTitle: "ROLLBACK의 취소 역할",
    coreDesc: "ROLLBACK이 확정 전의 변경 전체를 취소해 원상태로 되돌림을 설명",
    reasonTitle: "주문 상황 연결",
    reasonDesc: "재고 차감 실패 시 이미 기록된 결제 변경까지 함께 취소해야 함을 설명",
    sampleAnswer:
      "ROLLBACK은 확정 전의 변경을 모두 취소해 이전 상태로 되돌린다. 재고 차감에서 오류가 났으므로 이미 기록된 결제 변경까지 함께 취소해야 한다.",
  },
  {
    id: "rev-rb-r4",
    conceptId: "rollback",
    criterionId: "RB-R4",
    criterionLabel: "확정·취소 조건",
    question:
      "하나의 트랜잭션에서 COMMIT과 ROLLBACK을 각각 언제 선택해야 하는지 조건을 비교해 설명해 주세요.",
    difficulty: "intermediate",
    evidenceIds: ["commit", "rollback"],
    coreTitle: "성공·실패 분기 기준",
    coreDesc: "전체 성공 시 COMMIT, 일부라도 실패 시 ROLLBACK을 선택하는 기준 설명",
    reasonTitle: "데이터 일관성 연결",
    reasonDesc: "조건에 따라 분기해야 부분 반영을 막고 데이터 일관성을 지킴을 설명",
    sampleAnswer:
      "트랜잭션의 모든 작업이 성공하면 COMMIT으로 변경을 확정하고, 하나라도 실패하면 ROLLBACK으로 확정 전 변경을 취소한다. 이렇게 분기해야 부분 처리된 불일치 데이터를 막을 수 있다.",
  },
  {
    id: "rev-rb-r5",
    conceptId: "rollback",
    criterionId: "RB-R5",
    criterionLabel: "주문 상황 적용",
    question:
      "쇼핑몰 주문에서 결제와 재고 변경이 어긋나지 않게 트랜잭션을 어떻게 처리해야 하나요?",
    difficulty: "transfer",
    evidenceIds: ["transaction", "rollback"],
    coreTitle: "단일 단위 처리 판단",
    coreDesc: "결제와 재고 변경을 하나의 트랜잭션으로 묶고 실패 시 전체 취소함을 설명",
    reasonTitle: "불일치 방지 근거",
    reasonDesc: "부분 처리된 주문을 남기지 않아 주문과 재고 상태를 일치시킴을 설명",
    sampleAnswer:
      "결제와 재고 변경을 하나의 트랜잭션으로 묶어 처리한다. 둘 다 성공할 때만 확정하고 하나라도 실패하면 ROLLBACK으로 전체를 취소해 주문과 재고가 어긋나지 않게 한다.",
  },
  // Index criteria
  {
    id: "rev-idx-r2",
    conceptId: "index",
    criterionId: "IDX-R2",
    criterionLabel: "조회 성능 이점",
    question:
      "데이터베이스 인덱스가 조건 검색 시 조회 비용을 낮추는 원리를 설명해 주세요.",
    difficulty: "basic",
    evidenceIds: ["read", "index"],
    coreTitle: "검색 경로 제공 이해",
    coreDesc: "인덱스가 특정 조건의 데이터를 찾는 경로를 제공함을 설명",
    reasonTitle: "조회 비용 감소 설명",
    reasonDesc: "전체 테이블을 모두 탐색하지 않고 필요한 위치로 빠르게 접근해 조회 비용을 줄임을 설명",
    sampleAnswer:
      "인덱스는 특정 조건의 데이터를 찾는 검색 경로를 제공한다. 적절한 인덱스를 사용하면 데이터를 빠르게 찾을 수 있어 조회 비용을 낮출 수 있다.",
  },
  {
    id: "rev-idx-r3",
    conceptId: "index",
    criterionId: "IDX-R3",
    criterionLabel: "쓰기 갱신 비용",
    question:
      "데이터를 삽입·수정·삭제할 때 인덱스가 많으면 왜 쓰기 비용이 늘어날 수 있나요?",
    difficulty: "basic",
    evidenceIds: ["write"],
    coreTitle: "인덱스 동시 갱신 이해",
    coreDesc: "데이터 변경 시 관련 인덱스도 함께 갱신해야 함을 설명",
    reasonTitle: "쓰기 비용 증가 연결",
    reasonDesc: "인덱스가 많을수록 추가 갱신 작업이 누적되어 쓰기 성능이 저하될 수 있음을 설명",
    sampleAnswer:
      "데이터를 삽입·수정·삭제할 때 테이블뿐 아니라 관련된 인덱스도 함께 갱신해야 한다. 따라서 인덱스가 많을수록 변경 작업마다 추가 갱신이 발생해 쓰기 비용이 증가한다.",
  },
  {
    id: "rev-idx-r4",
    conceptId: "index",
    criterionId: "IDX-R4",
    criterionLabel: "설계 균형",
    question:
      "인덱스를 추가할지 결정할 때 조회 이점과 쓰기·저장 비용을 어떻게 균형 있게 고려해야 하나요?",
    difficulty: "intermediate",
    evidenceIds: ["balance"],
    coreTitle: "읽기·쓰기 트레이드오프",
    coreDesc: "인덱스 선택 시 조회 성능 이점과 저장·쓰기 비용 증가를 함께 비교함을 설명",
    reasonTitle: "선택 기준 제시",
    reasonDesc: "무조건 추가하지 않고 실제 조회 패턴과 변경 빈도에 맞춰 꼭 필요한 열만 선택함을 설명",
    sampleAnswer:
      "인덱스 선택에는 조회 성능 이점과 저장·쓰기 비용 증가를 함께 고려해야 한다. 조회가 잦은 핵심 조건에는 유리하지만 변경이 많다면 불필요한 인덱스를 줄여 균형을 맞춰야 한다.",
  },
  {
    id: "rev-idx-r5",
    conceptId: "index",
    criterionId: "IDX-R5",
    criterionLabel: "상황 적용",
    question:
      "읽기보다 쓰기가 훨씬 많은 테이블에 인덱스를 여러 개 추가하는 것이 적절한지 판단하고 근거를 설명해 주세요.",
    difficulty: "transfer",
    evidenceIds: ["balance", "write"],
    coreTitle: "추가 자제 판단",
    coreDesc: "쓰기 비중이 매우 높은 테이블에는 인덱스를 여러 개 추가하지 않는 것이 적절하다고 판단",
    reasonTitle: "비용 근거 연결",
    reasonDesc: "조회 이점보다 잦은 데이터 변경 시 발생하는 인덱스 갱신·쓰기 비용이 더 크기 때문임을 설명",
    sampleAnswer:
      "읽기보다 쓰기가 훨씬 많은 테이블에는 인덱스를 여러 개 추가하지 않는 것이 적절하다. 조회 이점보다 데이터 변경마다 여러 인덱스를 갱신하는 쓰기 비용 부담이 더 커지기 때문이다.",
  },
];

// Map quick-check / transfer criterion IDs to their canonical criterion review question.
const CRITERION_ALIAS_TO_CANONICAL: Record<string, string> = {
  "ACID-Q1": "ACID-R1",
  "ACID-Q2": "ACID-R2",
  "ACID-Q3": "ACID-R2",
  "ACID-T1": "ACID-R1",
  "ACID-T2": "ACID-R2",
  "ACID-T3": "ACID-R3",
  "ACID-T4": "ACID-R2",
  "ACID-T5": "ACID-R3",
  "ISO-Q1": "ISO-R2",
  "ISO-Q2": "ISO-R3",
  "ISO-Q3": "ISO-R3",
  "ISO-T1": "ISO-R2",
  "ISO-T2": "ISO-R3",
  "ISO-T3": "ISO-R4",
  "ISO-T4": "ISO-R4",
  "ISO-T5": "ISO-R3",
  "RB-Q1": "RB-R5",
  "RB-Q2": "RB-R3",
  "RB-Q3": "RB-R3",
  "RB-T1": "RB-R5",
  "RB-T2": "RB-R4",
  "RB-T3": "RB-R3",
  "RB-T4": "RB-R3",
  "RB-T5": "RB-R5",
  "IDX-Q1": "IDX-R2",
  "IDX-Q2": "IDX-R3",
  "IDX-Q3": "IDX-R4",
  "IDX-T1": "IDX-R4",
  "IDX-T2": "IDX-R2",
  "IDX-T3": "IDX-R3",
  "IDX-T4": "IDX-R5",
  "IDX-T5": "IDX-R5",
};

export const targetedReviewRubrics: Record<string, RubricDefinition> = {};
export const reviewQuestionBank: ReviewQuestion[] = [];

for (const spec of TARGETED_SPECS) {
  const rubricId = `review-${spec.conceptId}-${spec.criterionId}`;
  const rubricDef: RubricDefinition = {
    id: rubricId,
    conceptId: spec.conceptId,
    scope: "targeted_review",
    version: `DEMO-${spec.conceptId.toUpperCase()}-REVIEW-${spec.criterionId}-R1`,
    maxScore: 10,
    passThreshold: 80,
    criteria: [
      {
        criterionId: `${spec.criterionId}-CORE`,
        title: spec.coreTitle,
        description: spec.coreDesc,
        maxScore: 6,
        weight: 60,
        isCore: true,
        evidenceIds: spec.evidenceIds,
        partialScoreRule:
          "핵심 판단이 부분적이면 일부 점수, 미언급 또는 오개념이면 0점",
      },
      {
        criterionId: `${spec.criterionId}-REASON`,
        title: spec.reasonTitle,
        description: spec.reasonDesc,
        maxScore: 4,
        weight: 40,
        isCore: true,
        evidenceIds: spec.evidenceIds,
        partialScoreRule: "이유나 상황 연결이 불충분하면 부분 점수, 미언급이면 0점",
      },
    ],
  };

  targetedReviewRubrics[rubricId] = rubricDef;
  registerRubricDefinition(rubricDef);

  reviewQuestionBank.push({
    id: spec.id,
    conceptId: spec.conceptId,
    targetCriterionIds: [spec.criterionId],
    question: spec.question,
    rubricId,
    difficulty: spec.difficulty,
    approvedEvidenceIds: spec.evidenceIds,
    evidenceKind: "fixture",
    sampleAnswerId: `${spec.conceptId}:${spec.id}`,
    sampleAnswer: spec.sampleAnswer,
    evaluationKey: "review_pass",
  });
}

export function getReviewQuestionById(
  questionId: string,
): ReviewQuestion | undefined {
  return reviewQuestionBank.find((q) => q.id === questionId);
}

export function canonicalCriterionId(criterionId: string): string {
  return CRITERION_ALIAS_TO_CANONICAL[criterionId] ?? criterionId;
}

/**
 * Selects the highest-priority targeted review question matching the unresolved criterion IDs.
 * Returns `undefined` when no dedicated question exists for the given criteria (honest fallback).
 */
export function selectReviewQuestionForCriteria(
  conceptId: string,
  targetCriterionIds: string[],
): ReviewQuestion | undefined {
  for (const rawId of targetCriterionIds) {
    const direct = reviewQuestionBank.find(
      (q) => q.conceptId === conceptId && q.targetCriterionIds.includes(rawId),
    );
    if (direct) return direct;

    const canonical = canonicalCriterionId(rawId);
    const mapped = reviewQuestionBank.find(
      (q) =>
        q.conceptId === conceptId && q.targetCriterionIds.includes(canonical),
    );
    if (mapped) return mapped;
  }
  return undefined;
}
