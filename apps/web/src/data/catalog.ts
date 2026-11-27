import type { Concept, Scenario } from "../types";

export const concepts: Concept[] = [
  {
    id: "acid",
    code: "01",
    title: "ACID 트랜잭션",
    course: "데이터베이스",
    description: "원자성·일관성·격리성·지속성의 의미를 독립적으로 설명해요.",
    accent: "violet",
    initialMastery: 72,
  },
  {
    id: "isolation",
    code: "02",
    title: "트랜잭션 격리",
    course: "데이터베이스",
    description: "동시 실행에서 발생하는 읽기 문제와 격리 수준을 살펴봐요.",
    accent: "blue",
    initialMastery: 48,
  },
  {
    id: "rollback",
    code: "03",
    title: "COMMIT과 ROLLBACK",
    course: "데이터베이스",
    description: "변경 확정과 되돌리기가 데이터에 미치는 영향을 설명해요.",
    accent: "teal",
    initialMastery: 61,
  },
  {
    id: "index",
    code: "04",
    title: "데이터베이스 인덱스",
    course: "데이터베이스",
    description: "검색 성능과 쓰기 비용의 균형을 새로운 상황에 적용해요.",
    accent: "amber",
    initialMastery: 35,
  },
];

const explain =
  "은행 계좌 A에서 B로 10만 원을 이체합니다. 데이터베이스 트랜잭션과 ACID의 각 특성이 이 과정에서 어떤 역할을 하는지 자신의 말로 설명해 주세요.";
const revise =
  "이전 진단을 바탕으로 설명을 다시 작성해 주세요. 네 가지 특성을 구분하고 이체 과정의 예를 연결해 보세요.";
const transfer =
  "이체 도중 서버가 꺼졌습니다. A 계좌 차감은 처리됐지만 B 계좌 입금은 아직 처리되지 않았습니다. 이때 데이터베이스는 어떤 상태를 보장해야 하며, 그 이유는 무엇인가요?";
const transferRevise =
  "앞선 응용 답변을 검토하고, 부분 처리 상태에서 COMMIT과 ROLLBACK이 어떻게 결정되어야 하는지 다시 설명해 주세요.";
const isolationQuestion =
  "두 사용자가 같은 좌석을 동시에 예약하려고 합니다. 트랜잭션 격리성이 어떤 문제를 막고, 격리 수준에 따라 어떤 차이가 생길 수 있는지 설명해 주세요.";
const rollbackQuestion =
  "주문 처리에서 결제 기록과 재고 변경을 하나의 트랜잭션으로 묶었습니다. COMMIT과 ROLLBACK의 차이와 각각 언제 사용해야 하는지 설명해 주세요.";
const rollbackRevise =
  "결제 기록은 남았지만 재고 변경이 실패한 상황을 떠올려 보세요. 변경 확정과 취소의 조건을 포함해 다시 설명해 주세요.";
const rollbackTransfer =
  "주문 도중 결제는 기록됐으나 재고 차감에서 오류가 났습니다. 트랜잭션을 어떻게 처리해야 하며 그 이유는 무엇인가요?";

export const scenarios: Scenario[] = [
  {
    id: "first_success",
    title: "첫 설명 성공",
    label: "기본 흐름",
    description: "자기설명부터 응용 검증까지 매끄럽게 통과하는 흐름",
    conceptId: "acid",
    tag: "성공",
    steps: [
      {
        phase: "EXPLAIN",
        question: explain,
        evaluationKey: "explain_pass",
        nextPhase: "TRANSFER",
      },
      { phase: "TRANSFER", question: transfer, evaluationKey: "transfer_pass" },
    ],
  },
  {
    id: "misconception",
    title: "오개념 탐지와 교정",
    label: "핵심 시연",
    description: "오개념을 근거와 함께 확인하고 힌트 후 재설명",
    conceptId: "acid",
    tag: "교정",
    steps: [
      {
        phase: "EXPLAIN",
        question: explain,
        evaluationKey: "misconception",
        nextPhase: "REVISE",
      },
      {
        phase: "REVISE",
        question: revise,
        evaluationKey: "revise_pass",
        nextPhase: "TRANSFER",
      },
      { phase: "TRANSFER", question: transfer, evaluationKey: "transfer_pass" },
    ],
  },
  {
    id: "missing",
    title: "설명 누락과 재설명",
    label: "부분 이해",
    description: "핵심 항목이 빠졌을 때 부족한 부분을 채우는 흐름",
    conceptId: "rollback",
    tag: "누락",
    steps: [
      {
        phase: "EXPLAIN",
        question: rollbackQuestion,
        evaluationKey: "missing",
        nextPhase: "REVISE",
      },
      {
        phase: "REVISE",
        question: rollbackRevise,
        evaluationKey: "revise_pass",
        nextPhase: "TRANSFER",
      },
      {
        phase: "TRANSFER",
        question: rollbackTransfer,
        evaluationKey: "transfer_pass",
      },
    ],
  },
  {
    id: "hold",
    title: "근거 부족 · 판정 보류",
    label: "신뢰성",
    description: "자료 근거가 부족한 항목은 점수와 통과 판정을 보류",
    conceptId: "isolation",
    tag: "보류",
    steps: [
      { phase: "EXPLAIN", question: isolationQuestion, evaluationKey: "hold" },
    ],
  },
  {
    id: "transfer_retry",
    title: "응용 실패와 재교정",
    label: "심화 흐름",
    description: "설명 통과 후 새로운 상황에서 실패하면 응용을 다시 학습",
    conceptId: "acid",
    tag: "응용",
    steps: [
      {
        phase: "EXPLAIN",
        question: explain,
        evaluationKey: "explain_pass",
        nextPhase: "TRANSFER",
      },
      {
        phase: "TRANSFER",
        question: transfer,
        evaluationKey: "transfer_fail",
        nextPhase: "REVISE",
      },
      {
        phase: "REVISE",
        question: transferRevise,
        evaluationKey: "transfer_revise",
        nextPhase: "TRANSFER",
      },
      { phase: "TRANSFER", question: transfer, evaluationKey: "transfer_pass" },
    ],
  },
  {
    id: "pause_resume",
    title: "중단 후 재개",
    label: "학습 연속성",
    description: "작성 중인 답변을 저장하고 같은 단계에서 이어서 학습",
    conceptId: "acid",
    tag: "복원",
    steps: [
      {
        phase: "EXPLAIN",
        question: explain,
        evaluationKey: "explain_pass",
        nextPhase: "TRANSFER",
      },
      { phase: "TRANSFER", question: transfer, evaluationKey: "transfer_pass" },
    ],
  },
  {
    id: "gap_analysis",
    title: "자기평가 격차 분석",
    label: "인사이트",
    description: "예상 점수와 시뮬레이션 점수의 차이를 분석",
    conceptId: "rollback",
    tag: "분석",
    steps: [
      {
        phase: "EXPLAIN",
        question: rollbackQuestion,
        evaluationKey: "missing",
        nextPhase: "REVISE",
      },
      {
        phase: "REVISE",
        question: rollbackRevise,
        evaluationKey: "revise_pass",
        nextPhase: "TRANSFER",
      },
      {
        phase: "TRANSFER",
        question: rollbackTransfer,
        evaluationKey: "transfer_pass",
      },
    ],
  },
  {
    id: "weak_concept",
    title: "취약 개념 분석",
    label: "인사이트",
    description: "개념별 기록을 쌓아 집중할 주제를 파악",
    conceptId: "index",
    tag: "분석",
    steps: [
      {
        phase: "EXPLAIN",
        question:
          "인덱스가 조회 성능과 데이터 변경 비용에 각각 어떤 영향을 주는지 설명해 주세요.",
        evaluationKey: "missing",
        nextPhase: "REVISE",
      },
      {
        phase: "REVISE",
        question: "인덱스의 장점과 쓰기 비용을 모두 포함해 다시 설명해 주세요.",
        evaluationKey: "revise_pass",
        nextPhase: "TRANSFER",
      },
      {
        phase: "TRANSFER",
        question:
          "읽기보다 쓰기가 훨씬 많은 테이블에 인덱스를 여러 개 추가할지 판단하고 근거를 제시해 주세요.",
        evaluationKey: "transfer_pass",
      },
    ],
  },
];

export const getConcept = (id: string) =>
  concepts.find((item) => item.id === id) ?? concepts[0];
export const getScenario = (id: string) =>
  scenarios.find((item) => item.id === id) ?? scenarios[0];

const hintsByConcept: Record<string, string[]> = {
  acid: [
    "이체 전체가 하나의 작업으로 처리되는 이유를 먼저 생각해 보세요.",
    "A 계좌 차감과 B 계좌 입금이 함께 확정되어야 합니다. 원자성과 COMMIT/ROLLBACK을 연결해 보세요.",
    "원자성은 전부 성공하거나 전부 취소되는 성질입니다. 격리성은 동시 실행의 간섭을 다룹니다.",
  ],
  isolation: [
    "동시에 같은 데이터를 읽고 변경할 때 어떤 충돌이 생길지 생각해 보세요.",
    "두 예약이 모두 좌석을 사용할 수 있다고 판단하는 상황을 예로 들어 보세요.",
    "격리 수준은 동시 실행의 간섭과 처리 성능 사이의 선택에 영향을 줍니다.",
  ],
  rollback: [
    "변경을 확정하기 전과 후의 차이를 먼저 떠올려 보세요.",
    "재고 변경이 실패했다면 결제 기록도 확정해도 되는지 생각해 보세요.",
    "COMMIT은 변경 확정, ROLLBACK은 확정 전 변경 취소입니다. 두 작업을 하나의 단위로 설명해 보세요.",
  ],
  index: [
    "인덱스가 검색에 주는 이점부터 설명해 보세요.",
    "데이터를 변경할 때 인덱스도 함께 갱신해야 한다는 점을 떠올려 보세요.",
    "읽기와 쓰기 비율을 비교하고 인덱스를 추가할 조건을 제시해 보세요.",
  ],
};

export const hintsFor = (conceptId: string) =>
  hintsByConcept[conceptId] ?? hintsByConcept.acid;
