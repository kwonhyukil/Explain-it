import type {
  Criterion,
  Evidence,
  Judgment,
  RubricDefinition,
  RubricScope,
} from "../types";

// All text here is a local teaching fixture, not a verified source quotation.
const quotes: Record<string, string> = {
  transaction: "트랜잭션은 관련 변경을 하나의 작업 단위로 묶는다.",
  atomicity: "원자성은 작업 전체가 성공하거나 전체가 취소되도록 한다.",
  consistency: "일관성은 트랜잭션 전후에 정의된 데이터 제약을 유지한다.",
  isolation: "격리성은 동시에 실행되는 트랜잭션의 간섭을 제어한다.",
  durability: "지속성은 확정된 변경이 장애 후에도 유지되는 성질이다.",
  conflict: "동시 작업이 같은 데이터를 읽고 변경하면 충돌할 수 있다.",
  level: "격리 수준에 따라 허용되는 동시 실행 현상이 달라진다.",
  commit: "COMMIT은 트랜잭션의 변경을 확정한다.",
  rollback: "ROLLBACK은 확정 전의 변경을 취소한다.",
  index: "인덱스는 특정 조건의 데이터를 찾는 경로를 제공한다.",
  read: "적절한 인덱스는 조회 비용을 낮출 수 있다.",
  write: "데이터 변경 시 관련 인덱스도 갱신해야 하므로 쓰기 비용이 증가할 수 있다.",
  balance: "인덱스 선택에는 조회 이점과 저장·쓰기 비용을 함께 고려한다.",
  isolation_tradeoff:
    "격리 수준을 높이면 동시 실행 간섭은 줄어들 수 있지만 잠금 대기나 동시 처리 성능에 영향을 줄 수 있으며, 구체적인 동작은 DBMS 구현과 설정에 따라 달라진다.",
};

export const evidenceById: Record<string, Evidence> = Object.fromEntries(
  Object.entries(quotes).map(([id, quote], index) => [
    id,
    {
      id,
      source: "시연용 강의자료 fixture",
      locator: `개념 카드 ${index + 1}`,
      quote,
      kind: "fixture" as const,
    },
  ]),
);

const item = (
  criterionId: string,
  title: string,
  description: string,
  evidenceIds: string[],
  isCore = false,
  weight = 20,
): Criterion => ({
  criterionId,
  title,
  description,
  evidenceIds,
  isCore,
  weight,
  maxScore: Number((weight / 10).toFixed(1)),
  partialScoreRule:
    "핵심 뜻은 맞지만 조건이나 상황 연결이 부족하면 부분 점수, 미언급이면 0점",
});

export const rubrics: Record<string, { version: string; criteria: Criterion[] }> = {
  acid: {
    version: "DEMO-ACID-EXPLAIN-R2",
    criteria: [
      item("ACID-R1", "트랜잭션 정의와 필요성", "이체의 두 변경을 하나로 묶는 이유", ["transaction"]),
      item("ACID-R2", "Atomicity · 원자성", "전체 성공 또는 전체 취소", ["atomicity"], true),
      item("ACID-R3", "Consistency · 일관성", "전후 데이터 제약 유지", ["consistency"], true),
      item("ACID-R4", "Isolation · 격리성", "동시 이체 간섭 제어", ["isolation"], true),
      item("ACID-R5", "Durability · 지속성", "확정된 변경의 장애 후 유지", ["durability"], true),
    ],
  },
  isolation: {
    version: "DEMO-ISOLATION-EXPLAIN-R2",
    criteria: [
      item("ISO-R1", "동시 실행 상황", "같은 좌석의 동시 예약", ["conflict"]),
      item("ISO-R2", "읽기 충돌 이해", "동시 읽기와 변경의 충돌", ["conflict"], true),
      item("ISO-R3", "격리성의 핵심", "트랜잭션 간 간섭 제어", ["isolation"], true),
      item("ISO-R4", "격리 수준 차이", "수준별 허용 현상", ["level"]),
      item("ISO-R5", "예약 상황 적용", "중복 예약을 막는 판단", ["isolation", "conflict"]),
    ],
  },
  rollback: {
    version: "DEMO-ROLLBACK-EXPLAIN-R2",
    criteria: [
      item("RB-R1", "트랜잭션 단위", "결제와 재고 변경을 묶음", ["transaction"]),
      item("RB-R2", "COMMIT의 역할", "모두 성공 시 확정", ["commit"], true),
      item("RB-R3", "ROLLBACK의 역할", "실패 시 확정 전 변경 취소", ["rollback"], true),
      item("RB-R4", "확정·취소 조건", "작업 결과에 따른 분기", ["commit", "rollback"]),
      item("RB-R5", "주문 상황 적용", "결제와 재고의 일관된 처리", ["transaction", "rollback"]),
    ],
  },
  index: {
    version: "DEMO-INDEX-EXPLAIN-R2",
    criteria: [
      item("IDX-R1", "인덱스 목적", "검색 경로 제공", ["index"]),
      item("IDX-R2", "조회 성능 이점", "조회 비용 감소", ["read"], true),
      item("IDX-R3", "쓰기 갱신 비용", "데이터 변경 시 인덱스 갱신", ["write"], true),
      item("IDX-R4", "설계 균형", "읽기와 쓰기 비용 균형", ["balance"]),
      item("IDX-R5", "상황 적용", "작업 비율에 따른 선택", ["balance"]),
    ],
  },
};

export const transferRubrics: Record<
  string,
  { version: string; criteria: Criterion[] }
> = {
  acid: {
    version: "DEMO-ACID-TRANSFER-R2",
    criteria: [
      item("ACID-T1", "새 상황 파악", "두 변경을 식별", ["transaction"]),
      item("ACID-T2", "원자성 적용", "부분 완료 불허", ["atomicity"], true),
      item("ACID-T3", "일관성 유지", "재고·주문 또는 좌석 제약 유지", ["consistency"], true),
      item("ACID-T4", "확정·취소 판단", "실패 시 취소, 성공 시 확정", ["commit", "rollback"]),
      item("ACID-T5", "상황 근거", "판단 이유를 새 상황에 연결", ["atomicity", "consistency"]),
    ],
  },
  isolation: {
    version: "DEMO-ISOLATION-TRANSFER-R1",
    criteria: [
      item(
        "ISO-T1",
        "동시 신청 충돌 파악",
        "정원이 1명 남은 강좌에 두 학생이 동시에 신청할 때의 읽기·변경 충돌 파악",
        ["conflict"],
      ),
      item(
        "ISO-T2",
        "격리성 적용 판단",
        "동시 실행 트랜잭션 간 간섭을 제어해 중복 등록을 막아야 한다고 판단",
        ["isolation"],
        true,
      ),
      item(
        "ISO-T3",
        "격리 수준·구현 차이 고려",
        "격리 수준에 따라 허용되는 동시 실행 현상과 DBMS 구현·설정 차이를 함께 고려",
        ["level", "isolation_tradeoff"],
        true,
      ),
      item(
        "ISO-T4",
        "동시성·성능 균형",
        "격리 강도와 잠금 대기·동시 처리 성능 영향을 균형 있게 고려",
        ["isolation_tradeoff"],
      ),
      item(
        "ISO-T5",
        "수강신청 상황 근거",
        "중복 등록 방지 판단을 수강신청 상황에 구체적으로 연결",
        ["isolation", "conflict"],
      ),
    ],
  },
  rollback: {
    version: "DEMO-ROLLBACK-TRANSFER-R2",
    criteria: [
      item("RB-T1", "오류 상황 파악", "결제와 재고의 부분 처리", ["transaction"]),
      item("RB-T2", "변경 일관성", "작업 전체의 성공 조건", ["transaction"], true),
      item("RB-T3", "취소 범위", "확정 전 변경 전체 취소", ["rollback"], true),
      item("RB-T4", "ROLLBACK 판단", "실패 시 취소", ["rollback"]),
      item("RB-T5", "근거 제시", "주문 상황에 연결", ["transaction", "rollback"]),
    ],
  },
  index: {
    version: "DEMO-INDEX-TRANSFER-R2",
    criteria: [
      item("IDX-T1", "작업 비율 파악", "읽기와 쓰기 비율", ["balance"]),
      item("IDX-T2", "조회 효과", "검색 이점", ["read"], true),
      item("IDX-T3", "쓰기 비용", "갱신 비용", ["write"], true),
      item("IDX-T4", "인덱스 선택", "추가 여부 판단", ["balance"]),
      item("IDX-T5", "근거 제시", "비용 근거", ["balance"]),
    ],
  },
};

/**
 * Dedicated Quick-Check rubrics aligned strictly with each concept's quick situational question.
 * Never penalizes concepts not asked by the quick question (e.g. ACID quick check excludes Isolation/Durability).
 */
export const quickCheckRubrics: Record<string, RubricDefinition> = {
  acid: {
    id: "acid-quick_check",
    conceptId: "acid",
    scope: "quick_check",
    version: "DEMO-ACID-QUICK-R1",
    maxScore: 10,
    passThreshold: 80,
    criteria: [
      item(
        "ACID-Q1",
        "일부 작업 실패 상황 이해",
        "출금은 성공하고 입금은 실패한 부분 처리 상황을 파악",
        ["transaction"],
        false,
        20,
      ),
      item(
        "ACID-Q2",
        "전체 작업 취소 판단",
        "출금까지 포함해 이체 작업 전체를 취소(ROLLBACK)해야 한다고 판단",
        ["atomicity", "rollback"],
        true,
        40,
      ),
      item(
        "ACID-Q3",
        "부분 완료 불가 이유 설명",
        "부분 완료를 허용하면 금액 불일치가 생기므로 원자성에 따라 전부 성공 또는 전부 취소해야 함을 설명",
        ["atomicity"],
        true,
        40,
      ),
    ],
  },
  isolation: {
    id: "isolation-quick_check",
    conceptId: "isolation",
    scope: "quick_check",
    version: "DEMO-ISOLATION-QUICK-R1",
    maxScore: 10,
    passThreshold: 80,
    criteria: [
      item(
        "ISO-Q1",
        "동시 예약 충돌 문제 인식",
        "두 요청이 동시에 마지막 좌석을 읽어 중복 예약 문제가 생길 수 있음을 설명",
        ["conflict"],
        true,
        30,
      ),
      item(
        "ISO-Q2",
        "격리성을 통한 간섭 제어",
        "동시 실행되는 트랜잭션 간 간섭을 격리성으로 제어해야 함을 설명",
        ["isolation"],
        true,
        40,
      ),
      item(
        "ISO-Q3",
        "안전한 예약 처리 판단",
        "좌석 확인과 예약을 격리된 트랜잭션으로 처리해 1명만 예약되도록 보장",
        ["isolation", "conflict"],
        false,
        30,
      ),
    ],
  },
  rollback: {
    id: "rollback-quick_check",
    conceptId: "rollback",
    scope: "quick_check",
    version: "DEMO-ROLLBACK-QUICK-R1",
    maxScore: 10,
    passThreshold: 80,
    criteria: [
      item(
        "RB-Q1",
        "결제·재고 단일 작업 인식",
        "결제 기록과 재고 차감이 하나의 주문 트랜잭션으로 묶여 있음을 파악",
        ["transaction"],
        false,
        20,
      ),
      item(
        "RB-Q2",
        "ROLLBACK 되돌리기 판단",
        "재고 차감 실패 시 결제 기록까지 확정 전 변경 전체를 되돌려야 한다고 판단",
        ["rollback"],
        true,
        40,
      ),
      item(
        "RB-Q3",
        "부분 반영 방지 이유 설명",
        "결제만 남기면 재고 없는 주문이 확정되는 불일치가 생겨 전체 취소가 필요함을 설명",
        ["rollback", "transaction"],
        true,
        40,
      ),
    ],
  },
  index: {
    id: "index-quick_check",
    conceptId: "index",
    scope: "quick_check",
    version: "DEMO-INDEX-QUICK-R1",
    maxScore: 10,
    passThreshold: 80,
    criteria: [
      item(
        "IDX-Q1",
        "조회 성능 이점 설명",
        "인덱스가 검색 경로를 제공해 조회 비용을 낮추는 장점을 설명",
        ["read", "index"],
        true,
        30,
      ),
      item(
        "IDX-Q2",
        "쓰기·저장 비용 증가 설명",
        "데이터 변경 시 모든 관련 인덱스를 갱신해야 해 쓰기 비용과 저장 공간이 늘어남을 설명",
        ["write"],
        true,
        40,
      ),
      item(
        "IDX-Q3",
        "균형 있는 인덱스 선택 판단",
        "모든 열에 추가하지 않고 조회 이점과 쓰기 비용의 균형을 고려해 선택",
        ["balance"],
        false,
        30,
      ),
    ],
  },
};

const customRubricRegistry = new Map<string, RubricDefinition>();

export function registerRubricDefinition(def: RubricDefinition): void {
  customRubricRegistry.set(def.id, def);
}

function toDefinition(
  id: string,
  conceptId: string,
  scope: RubricScope,
  raw: { version: string; criteria: Criterion[] },
): RubricDefinition {
  const maxScore = Number(
    raw.criteria.reduce((sum, c) => sum + c.maxScore, 0).toFixed(1),
  );
  return {
    id,
    conceptId,
    scope,
    version: raw.version,
    maxScore,
    passThreshold: 80,
    criteria: raw.criteria,
  };
}

export function allRubricDefinitions(): RubricDefinition[] {
  const list: RubricDefinition[] = [];
  for (const [conceptId, r] of Object.entries(rubrics)) {
    list.push(toDefinition(`${conceptId}-explain`, conceptId, "full_explanation", r));
  }
  for (const [conceptId, r] of Object.entries(transferRubrics)) {
    list.push(toDefinition(`${conceptId}-transfer`, conceptId, "transfer", r));
  }
  for (const r of Object.values(quickCheckRubrics)) {
    list.push(r);
  }
  for (const r of customRubricRegistry.values()) {
    list.push(r);
  }
  return list;
}

export function getRubricById(rubricId: string): RubricDefinition | undefined {
  if (customRubricRegistry.has(rubricId)) {
    return customRubricRegistry.get(rubricId);
  }
  for (const r of Object.values(quickCheckRubrics)) {
    if (r.id === rubricId) return r;
  }
  const explainMatch = /^(.+)-explain$/.exec(rubricId);
  if (explainMatch && rubrics[explainMatch[1]]) {
    return toDefinition(
      rubricId,
      explainMatch[1],
      "full_explanation",
      rubrics[explainMatch[1]],
    );
  }
  const transferMatch = /^(.+)-transfer$/.exec(rubricId);
  if (transferMatch && transferRubrics[transferMatch[1]]) {
    return toDefinition(
      rubricId,
      transferMatch[1],
      "transfer",
      transferRubrics[transferMatch[1]],
    );
  }
  return undefined;
}

export function allCriteriaList() {
  return allRubricDefinitions().flatMap((def) =>
    def.criteria.map((criterion) => ({
      conceptId: def.conceptId,
      rubricId: def.id,
      scope: def.scope,
      criterion,
    })),
  );
}

export function scoreJudgmentsDetailed(
  judgments: Judgment[],
  criteria: Criterion[],
  passThreshold = 80,
): {
  total: number | null;
  passed: boolean | null;
  maxScore: number;
  scorePercent: number | null;
} {
  if (
    criteria.length === 0 ||
    judgments.length !== criteria.length ||
    new Set(judgments.map((j) => j.criterionId)).size !== criteria.length ||
    criteria.some((c) => !judgments.some((j) => j.criterionId === c.criterionId))
  ) {
    throw new Error("루브릭 항목 불일치");
  }

  const maxScore = Number(
    criteria.reduce((sum, c) => sum + c.maxScore, 0).toFixed(1),
  );
  if (maxScore <= 0) throw new Error("루브릭 배점이 올바르지 않습니다.");

  const hasWeights = criteria.every((c) => typeof c.weight === "number");
  if (hasWeights) {
    const weightSum = criteria.reduce((sum, c) => sum + (c.weight ?? 0), 0);
    if (weightSum !== 100) {
      throw new Error("루브릭 가중치 합계가 100이어야 합니다.");
    }
  }

  const criteriaById = new Map(criteria.map((c) => [c.criterionId, c]));
  for (const j of judgments) {
    const criterion = criteriaById.get(j.criterionId)!;
    const valid =
      j.verdict === "MATCH"
        ? j.score === criterion.maxScore
        : j.verdict === "MISSING"
          ? j.score !== null && j.score >= 0 && j.score < criterion.maxScore
          : j.verdict === "MISCONCEPTION"
            ? j.score === 0
            : j.score === null;
    if (!valid) throw new Error("판정과 점수 불일치");
  }

  if (judgments.some((j) => j.verdict === "HOLD")) {
    return { total: null, passed: null, maxScore, scorePercent: null };
  }

  const total = Number(
    judgments.reduce((sum, j) => sum + (j.score ?? 0), 0).toFixed(1),
  );
  const scorePercent = Math.round((total / maxScore) * 100);
  const hasMisconception = judgments.some((j) => j.verdict === "MISCONCEPTION");
  const allCoreMatched = criteria
    .filter((c) => c.isCore)
    .every((c) => {
      const found = judgments.find((j) => j.criterionId === c.criterionId);
      return found?.verdict === "MATCH" && found.score === c.maxScore;
    });

  return {
    total,
    passed: scorePercent >= passThreshold && !hasMisconception && allCoreMatched,
    maxScore,
    scorePercent,
  };
}

export function scoreJudgments(judgments: Judgment[], criteria: Criterion[]) {
  const { total, passed } = scoreJudgmentsDetailed(judgments, criteria);
  return { total, passed };
}
