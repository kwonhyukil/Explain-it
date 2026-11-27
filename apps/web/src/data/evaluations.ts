import type { Evaluation, Judgment, Verdict } from "../types";

const evidence = [
  {
    id: "demo-e1",
    source: "데모 fixture · 트랜잭션 개념",
    locator: "예시 문단 1",
    quote: "트랜잭션은 모두 실행되거나 모두 실행되지 않아야 한다.",
  },
  {
    id: "demo-e2",
    source: "데모 fixture · ACID",
    locator: "예시 문단 2",
    quote: "격리성은 동시에 실행되는 트랜잭션의 간섭을 제어한다.",
  },
  {
    id: "demo-e3",
    source: "데모 fixture · 확정과 취소",
    locator: "예시 문단 3",
    quote: "COMMIT은 변경을 확정하고 ROLLBACK은 확정 전 변경을 취소한다.",
  },
];

const explainBase = [
  ["R1", "트랜잭션 정의"],
  ["R2", "원자성의 핵심"],
  ["R3", "격리성의 핵심"],
  ["R4", "COMMIT / ROLLBACK"],
  ["R5", "이체 상황 적용"],
] as const;
const transferBase = [
  ["T1", "상황 파악"],
  ["T2", "원자성 적용"],
  ["T3", "일관성 유지"],
  ["T4", "확정 / 취소 판단"],
  ["T5", "근거 제시"],
] as const;
const conceptCriteria: Record<string, readonly (readonly [string, string])[]> =
  {
    acid: explainBase,
    isolation: [
      ["R1", "동시 실행 상황"],
      ["R2", "읽기 충돌 이해"],
      ["R3", "격리성의 핵심"],
      ["R4", "격리 수준 차이"],
      ["R5", "예약 상황 적용"],
    ],
    rollback: [
      ["R1", "트랜잭션 단위"],
      ["R2", "COMMIT의 역할"],
      ["R3", "ROLLBACK의 역할"],
      ["R4", "확정·취소 조건"],
      ["R5", "주문 상황 적용"],
    ],
    index: [
      ["R1", "인덱스 목적"],
      ["R2", "조회 성능 이점"],
      ["R3", "쓰기 갱신 비용"],
      ["R4", "설계 균형"],
      ["R5", "상황 적용"],
    ],
  };
const transferCriteria: Record<string, readonly (readonly [string, string])[]> =
  {
    acid: transferBase,
    isolation: transferBase,
    rollback: [
      ["T1", "오류 상황 파악"],
      ["T2", "변경 일관성"],
      ["T3", "취소 범위"],
      ["T4", "ROLLBACK 판단"],
      ["T5", "근거 제시"],
    ],
    index: [
      ["T1", "작업 비율 파악"],
      ["T2", "조회 효과"],
      ["T3", "쓰기 비용"],
      ["T4", "인덱스 선택"],
      ["T5", "근거 제시"],
    ],
  };
const conceptEvidence: Record<string, typeof evidence> = {
  acid: evidence,
  isolation: [
    {
      id: "demo-isolation-1",
      source: "데모 fixture · 동시 실행",
      locator: "예시 문단 1",
      quote:
        "동시에 실행되는 작업은 같은 데이터에 접근하며 서로 영향을 줄 수 있다.",
    },
    {
      id: "demo-isolation-2",
      source: "데모 fixture · 격리성",
      locator: "예시 문단 2",
      quote: "격리성은 트랜잭션 간 간섭을 제어한다.",
    },
    {
      id: "demo-isolation-3",
      source: "데모 fixture · 격리 수준",
      locator: "예시 문단 3",
      quote: "격리 수준에 따라 허용되는 동시 실행 현상이 달라진다.",
    },
  ],
  rollback: [
    {
      id: "demo-rollback-1",
      source: "데모 fixture · 작업 단위",
      locator: "예시 문단 1",
      quote: "관련 변경은 하나의 트랜잭션 단위로 다룬다.",
    },
    {
      id: "demo-rollback-2",
      source: "데모 fixture · COMMIT",
      locator: "예시 문단 2",
      quote: "COMMIT은 트랜잭션의 변경을 확정한다.",
    },
    {
      id: "demo-rollback-3",
      source: "데모 fixture · ROLLBACK",
      locator: "예시 문단 3",
      quote: "ROLLBACK은 확정 전 변경을 취소한다.",
    },
  ],
  index: [
    {
      id: "demo-index-1",
      source: "데모 fixture · 인덱스",
      locator: "예시 문단 1",
      quote: "인덱스는 특정 조건의 데이터를 찾는 경로를 제공한다.",
    },
    {
      id: "demo-index-2",
      source: "데모 fixture · 조회",
      locator: "예시 문단 2",
      quote: "적절한 인덱스는 조회 비용을 낮출 수 있다.",
    },
    {
      id: "demo-index-3",
      source: "데모 fixture · 갱신",
      locator: "예시 문단 3",
      quote: "데이터 변경 시 관련 인덱스도 갱신해야 한다.",
    },
  ],
};

function judgment(
  index: number,
  verdict: Verdict,
  reason: string,
  phase: Evaluation["phase"],
): Judgment {
  const [code, title] = (phase === "TRANSFER" ? transferBase : explainBase)[
    index
  ];
  return {
    code,
    title,
    verdict,
    score:
      verdict === "HOLD"
        ? null
        : verdict === "MATCH"
          ? 2
          : verdict === "MISSING"
            ? index === 4
              ? 0
              : 1
            : 0,
    reason,
    evidence:
      verdict === "HOLD"
        ? []
        : [evidence[index === 2 ? 1 : index === 3 ? 2 : 0]],
    highlight: verdict === "MISCONCEPTION" ? "격리성" : undefined,
  };
}

function make(
  key: string,
  phase: Evaluation["phase"],
  verdicts: Verdict[],
  summary: string,
  nextAction: Evaluation["nextAction"],
): Evaluation {
  const criteria = phase === "TRANSFER" ? transferBase : explainBase;
  const reasons = verdicts.map((verdict, index) => {
    if (verdict === "MATCH")
      return `${criteria[index][1]}이(가) 데모 루브릭의 핵심과 일치합니다.`;
    if (verdict === "MISSING")
      return `${criteria[index][1]}의 중요한 조건이 설명에서 빠졌습니다.`;
    if (verdict === "MISCONCEPTION")
      return "격리성과 원자성의 역할을 혼동한 것으로 설정된 시나리오입니다.";
    return "이 항목을 판단할 수 있는 충분한 근거가 준비되지 않았습니다.";
  });
  const judgments = verdicts.map((verdict, index) =>
    judgment(index, verdict, reasons[index], phase),
  );
  const hasHold = verdicts.includes("HOLD");
  const total = hasHold
    ? null
    : judgments.reduce((sum, item) => sum + (item.score ?? 0), 0);
  const passed = hasHold
    ? null
    : total! >= 8 &&
      judgments[1].score === 2 &&
      judgments[2].score === 2 &&
      !verdicts.includes("MISCONCEPTION");
  return {
    id: key,
    phase,
    rubricVersion:
      phase === "TRANSFER" ? "DEMO-TRANSFER-R1" : "DEMO-EXPLAIN-R1",
    total,
    passed,
    judgments,
    summary,
    nextAction,
  };
}

const templates: Record<string, Evaluation> = {
  explain_pass: make(
    "explain_pass",
    "EXPLAIN",
    ["MATCH", "MATCH", "MATCH", "MATCH", "MATCH"],
    "핵심 개념을 분명하게 설명했습니다. 이제 새로운 상황에 적용해 보세요.",
    "CONTINUE",
  ),
  misconception: make(
    "misconception",
    "EXPLAIN",
    ["MATCH", "MATCH", "MISCONCEPTION", "MISSING", "MISSING"],
    "격리성에 관한 오개념이 탐지된 시나리오입니다. 근거와 힌트를 확인하고 다시 설명해 보세요.",
    "REVISE",
  ),
  missing: make(
    "missing",
    "EXPLAIN",
    ["MATCH", "MATCH", "MATCH", "MISSING", "MISSING"],
    "기본 개념은 잡혔지만 변경 확정과 상황 적용이 빠진 시나리오입니다.",
    "REVISE",
  ),
  hold: make(
    "hold",
    "EXPLAIN",
    ["MATCH", "MATCH", "HOLD", "MATCH", "MATCH"],
    "근거가 충분하지 않아 전체 점수와 통과 여부를 보류합니다.",
    "REQUEST_REVIEW",
  ),
  revise_pass: make(
    "revise_pass",
    "REVISE",
    ["MATCH", "MATCH", "MATCH", "MATCH", "MATCH"],
    "재설명에서 누락과 오개념이 교정된 시나리오입니다.",
    "CONTINUE",
  ),
  transfer_fail: make(
    "transfer_fail",
    "TRANSFER",
    ["MATCH", "MISSING", "MATCH", "MISCONCEPTION", "MISSING"],
    "응용 상황에서 부분 처리에 대한 판단이 어긋났습니다. 응용 내용을 다시 교정해 보세요.",
    "REVISE",
  ),
  transfer_revise: make(
    "transfer_revise",
    "REVISE",
    ["MATCH", "MATCH", "MATCH", "MATCH", "MATCH"],
    "응용 문제의 핵심 조건을 다시 정리했습니다.",
    "CONTINUE",
  ),
  transfer_pass: make(
    "transfer_pass",
    "TRANSFER",
    ["MATCH", "MATCH", "MATCH", "MATCH", "MATCH"],
    "도움 없는 응용 답변이 시나리오 기준을 충족했습니다.",
    "FINISH",
  ),
};

export function evaluationFor(
  key: string,
  attemptId: string,
  conceptId: string,
): Evaluation {
  const template = templates[key];
  if (!template) throw new Error(`Unknown demo evaluation: ${key}`);
  const criteria =
    template.phase === "TRANSFER"
      ? transferCriteria[conceptId]
      : conceptCriteria[conceptId];
  const sources = conceptEvidence[conceptId];
  if (!criteria || !sources)
    throw new Error(`Unknown demo concept: ${conceptId}`);
  const judgments = template.judgments.map((item, index) => ({
    ...item,
    code: criteria[index][0],
    title: criteria[index][1],
    reason:
      item.verdict === "MATCH"
        ? `${criteria[index][1]}이(가) 데모 루브릭의 핵심과 일치하는 것으로 설정됐습니다.`
        : item.verdict === "MISSING"
          ? `${criteria[index][1]}의 중요한 조건이 빠진 것으로 설정됐습니다.`
          : item.reason,
    evidence:
      item.verdict === "HOLD"
        ? []
        : [sources[index === 2 ? 1 : index >= 3 ? 2 : 0]],
  }));
  const summary =
    conceptId === "index" && key === "missing"
      ? "조회 성능과 쓰기 비용의 균형이 빠진 시나리오입니다. 근거를 확인하고 다시 설명해 보세요."
      : template.summary;
  return { ...template, id: `${attemptId}-evaluation`, judgments, summary };
}
