import type {
  Concept,
  LearningQuestion,
  PlannedCourseTrack,
  Scenario,
  ScenarioId,
  ScenarioStep,
} from "../types";
import { sampleAnswerFor } from "./fixtures";
import { getExpandedHints } from "./expandedContent";
import { quickCheckRubrics, rubrics, transferRubrics } from "./rubrics";

export const concepts: Concept[] = [
  {
    id: "acid",
    code: "01",
    title: "ACID 트랜잭션",
    subjectId: "db",
    course: "데이터베이스",
    unit: "트랜잭션",
    quickQuestion:
      "은행에서 출금은 성공했지만 상대방 계좌에 입금되지 않았다면 어떻게 처리해야 할까요? 그 이유를 내 말로 설명해 주세요.",
    explainQuestion:
      "은행 계좌 A에서 B로 10만 원을 이체합니다. 트랜잭션의 정의와 필요성, 원자성(Atomicity), 일관성(Consistency), 격리성(Isolation), 지속성(Durability)이 이 과정에서 하는 역할을 각각 설명해 주세요.",
    transferQuestion:
      "공연 좌석 예약이 저장됐으나 잔여 좌석 수 감소에 실패했습니다. 예약과 좌석 수를 어떻게 처리해야 하며 원자성과 일관성은 어떤 역할을 하나요?",
    description: "원자성·일관성·격리성·지속성의 의미를 독립적으로 설명해요.",
    definition:
      "트랜잭션의 신뢰성을 보장하는 4대 속성(원자성, 일관성, 격리성, 지속성).",
    accent: "violet",
    isBuiltIn: true,
    evaluationCapability: "live_and_demo",
  },
  {
    id: "isolation",
    code: "02",
    title: "트랜잭션 격리",
    subjectId: "db",
    course: "데이터베이스",
    unit: "트랜잭션",
    quickQuestion:
      "두 사람이 동시에 마지막 남은 공연 좌석 1개를 예약 버튼을 눌렀을 때 어떤 문제가 생길 수 있고, 시스템은 어떻게 막아야 할까요?",
    explainQuestion:
      "두 사용자가 같은 좌석을 동시에 예약하려고 합니다. 트랜잭션 격리성이 어떤 문제를 막고, 격리 수준에 따라 어떤 차이가 생길 수 있는지 설명해 주세요.",
    transferQuestion:
      "온라인 수강신청에서 정원이 1명 남은 강좌에 두 학생이 동시에 신청했습니다. 중복 등록을 막기 위해 트랜잭션 격리성이 어떤 역할을 해야 하며, 격리 수준이나 동시성 제어를 선택할 때 DBMS별 구현 차이와 성능 영향을 어떻게 고려해야 하는지 설명해 주세요.",
    description: "동시 실행에서 발생하는 읽기 문제와 격리 수준을 살펴봐요.",
    definition:
      "동시에 실행되는 트랜잭션 간 간섭을 격리 수준에 따라 제어하는 메커니즘.",
    accent: "blue",
    isBuiltIn: true,
    evaluationCapability: "live_and_demo",
  },
  {
    id: "rollback",
    code: "03",
    title: "COMMIT과 ROLLBACK",
    subjectId: "db",
    course: "데이터베이스",
    unit: "트랜잭션",
    quickQuestion:
      "쇼핑몰 주문 중 결제는 기록됐는데 재고 차감에서 오류가 났습니다. 결제 기록을 그대로 두어야 할까요, 되돌려야 할까요? 이유를 설명해 주세요.",
    explainQuestion:
      "주문 처리에서 결제 기록과 재고 변경을 하나의 트랜잭션으로 묶었습니다. COMMIT과 ROLLBACK의 차이와 각각 언제 사용해야 하는지 설명해 주세요.",
    transferQuestion:
      "주문 도중 결제는 기록됐으나 재고 차감에서 오류가 났습니다. 트랜잭션을 어떻게 처리해야 하며 그 이유는 무엇인가요?",
    description: "변경 확정과 되돌리기가 데이터에 미치는 영향을 설명해요.",
    definition:
      "트랜잭션의 변경을 영구 반영(COMMIT)하거나 확정 전 변경을 취소(ROLLBACK)하는 연산.",
    accent: "teal",
    isBuiltIn: true,
    evaluationCapability: "live_and_demo",
  },
  {
    id: "index",
    code: "04",
    title: "데이터베이스 인덱스",
    subjectId: "db",
    course: "데이터베이스",
    unit: "인덱스",
    quickQuestion:
      "검색 속도를 높이려고 게시글 테이블의 모든 열에 인덱스를 추가하면 어떤 장단점이 생길까요? 내 말로 설명해 주세요.",
    explainQuestion:
      "인덱스가 조회 성능과 데이터 변경 비용에 각각 어떤 영향을 주는지 설명해 주세요.",
    transferQuestion:
      "읽기보다 쓰기가 훨씬 많은 테이블에 인덱스를 여러 개 추가할지 판단하고 근거를 제시해 주세요.",
    description: "검색 성능과 쓰기 비용의 균형을 새로운 상황에 적용해요.",
    definition:
      "조회 검색 경로를 단축하는 대신 삽입·수정·삭제 시 갱신 비용이 동반되는 자료구조.",
    accent: "amber",
    isBuiltIn: true,
    evaluationCapability: "live_and_demo",
  },
];

export const plannedCourseTracks: PlannedCourseTrack[] = [
  {
    course: "AI 및 소프트웨어",
    unit: "에이전트 · 검색 증강",
    topics: ["AI Agent", "RAG", "LangGraph"],
    note: "향후 확장 예정 · 질문·평가 기준·근거 미등록",
  },
  {
    course: "프로그래밍",
    unit: "설계 원칙",
    topics: ["객체지향", "의존성 주입"],
    note: "향후 확장 예정 · 질문·평가 기준·근거 미등록",
  },
];

const explain =
  "은행 계좌 A에서 B로 10만 원을 이체합니다. 트랜잭션의 정의와 필요성, 원자성(Atomicity), 일관성(Consistency), 격리성(Isolation), 지속성(Durability)이 이 과정에서 하는 역할을 각각 설명해 주세요.";
const revise =
  "이전 진단을 바탕으로 설명을 다시 작성해 주세요. 네 가지 특성을 구분하고 이체 과정의 예를 연결해 보세요.";
const transfer =
  "공연 좌석 예약이 저장됐으나 잔여 좌석 수 감소에 실패했습니다. 예약과 좌석 수를 어떻게 처리해야 하며 원자성과 일관성은 어떤 역할을 하나요?";
const transferRevise =
  "쇼핑몰 주문과 재고 변경이 부분 처리됐습니다. 트랜잭션의 필요성과 ACID 네 특성을 구분하고, 실패 시 취소·성공 시 확정 판단을 다시 설명해 주세요.";
const shoppingTransfer = "쇼핑몰에서 주문 기록은 저장됐지만 재고 차감에 실패했습니다. 두 변경을 어떻게 처리해야 하며 원자성과 일관성은 어떤 역할을 하나요?";
const seatTransfer = "공연 좌석 예약이 저장됐으나 잔여 좌석 수 감소에 실패했습니다. 예약과 좌석 수를 어떻게 처리해야 하며 그 이유는 무엇인가요?";
const isolationQuestion =
  "두 사용자가 같은 좌석을 동시에 예약하려고 합니다. 트랜잭션 격리성이 어떤 문제를 막고, 격리 수준에 따라 어떤 차이가 생길 수 있는지 설명해 주세요.";
const rollbackQuestion =
  "주문 처리에서 결제 기록과 재고 변경을 하나의 트랜잭션으로 묶었습니다. COMMIT과 ROLLBACK의 차이와 각각 언제 사용해야 하는지 설명해 주세요.";
const rollbackRevise =
  "결제 기록은 남았지만 재고 변경이 실패한 상황을 떠올려 보세요. 변경 확정과 취소의 조건을 포함해 다시 설명해 주세요.";
const rollbackTransfer =
  "주문 도중 결제는 기록됐으나 재고 차감에서 오류가 났습니다. 트랜잭션을 어떻게 처리해야 하며 그 이유는 무엇인가요?";

const scenarioDefinitions: Scenario[] = [
  {
    id: "first_success",
    demoId: "DEMO-01",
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
    demoId: "DEMO-02",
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
    demoId: "DEMO-03",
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
    demoId: "DEMO-04",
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
    demoId: "DEMO-05",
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
        question: shoppingTransfer,
        evaluationKey: "transfer_fail",
        nextPhase: "REVISE",
      },
      {
        phase: "REVISE",
        question: transferRevise,
        evaluationKey: "transfer_revise",
        nextPhase: "TRANSFER",
      },
      { phase: "TRANSFER", question: seatTransfer, evaluationKey: "transfer_pass" },
    ],
  },
  {
    id: "pause_resume",
    demoId: "DEMO-06",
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
    demoId: "DEMO-07",
    title: "자기평가 격차 분석",
    label: "인사이트",
    description: "예상 점수와 시뮬레이션 점수의 차이를 분석",
    conceptId: "rollback",
    tag: "분석",
    steps: [
      {
        phase: "EXPLAIN",
        question: rollbackQuestion,
        evaluationKey: "gap_sample",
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
    demoId: "DEMO-08",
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
        evaluationKey: "index_missing",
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

export const scenarios: Scenario[] = scenarioDefinitions.map((scenario) => ({
  ...scenario,
  steps: scenario.steps.map((step, index) => {
    const rubricScope =
      step.phase === "TRANSFER" ? ("transfer" as const) : ("full_explanation" as const);
    const rubricId = `${scenario.conceptId}-${step.phase === "TRANSFER" ? "transfer" : "explain"}`;
    const def =
      step.phase === "TRANSFER"
        ? transferRubrics[scenario.conceptId]
        : rubrics[scenario.conceptId];
    return {
      ...step,
      questionId: `${scenario.id}-Q${index + 1}`,
      rubricId,
      rubricScope,
      targetCriterionIds: def?.criteria.map((c) => c.criterionId) ?? [],
      sampleAnswer: sampleAnswerFor(
        scenario.conceptId,
        step.evaluationKey,
        step.question,
      ),
    };
  }),
}));

export const quickCheckQuestions: Record<string, LearningQuestion> =
  Object.fromEntries(
    concepts.map((concept) => {
      const rubric = quickCheckRubrics[concept.id];
      const questionId = `${concept.id}-quick-Q1`;
      const qText = concept.quickQuestion ?? concept.description;
      return [
        concept.id,
        {
          id: questionId,
          questionId,
          conceptId: concept.id,
          questionType: "real_case" as const,
          scope: "quick_check" as const,
          rubricScope: "quick_check" as const,
          phase: "EXPLAIN" as const,
          question: qText,
          questionText: qText,
          rubricId: rubric.id,
          rubricVersion: rubric.version,
          targetCriterionIds: rubric.criteria.map((c) => c.criterionId),
          evidenceIds: [
            ...new Set(rubric.criteria.flatMap((c) => c.evidenceIds)),
          ],
          difficulty: "basic" as const,
          questionSource: "curated_demo" as const,
          verificationStatus: "demo_fixture" as const,
          sampleAnswerId: `${concept.id}:quick_pass`,
        },
      ];
    }),
  );

export function quickCheckEvaluationKeyFor(
  conceptId: string,
  scenarioId: ScenarioId,
): string {
  if (scenarioId === "first_success" || scenarioId === "pause_resume") {
    return "quick_pass";
  }
  if (scenarioId === "hold" && conceptId === "isolation") {
    return "quick_hold";
  }
  if (
    (scenarioId === "misconception" || scenarioId === "transfer_retry") &&
    conceptId === "acid"
  ) {
    return "quick_misconception";
  }
  if (
    scenarioId === "missing" ||
    scenarioId === "gap_analysis" ||
    scenarioId === "weak_concept"
  ) {
    return sampleAnswerFor(conceptId, "quick_missing", "")
      ? "quick_missing"
      : "quick_pass";
  }
  return "quick_pass";
}

export function quickCheckStepFor(
  conceptId: string,
  scenarioId: ScenarioId,
): ScenarioStep | undefined {
  const q = quickCheckQuestions[conceptId];
  if (!q) return undefined;
  const evaluationKey = quickCheckEvaluationKeyFor(conceptId, scenarioId);
  const sampleAnswer =
    sampleAnswerFor(conceptId, evaluationKey, q.question) ||
    sampleAnswerFor(conceptId, "quick_pass", q.question);
  return {
    questionId: q.id,
    rubricId: q.rubricId,
    rubricScope: "quick_check",
    targetCriterionIds: q.targetCriterionIds,
    phase: "EXPLAIN",
    question: q.question,
    evaluationKey,
    sampleAnswer,
  };
}

export const learningQuestions: LearningQuestion[] = [
  ...Object.values(quickCheckQuestions),
  ...scenarios.flatMap((scenario) =>
    scenario.steps.map((step) => {
      const def =
        step.phase === "TRANSFER"
          ? transferRubrics[scenario.conceptId]
          : rubrics[scenario.conceptId];
      return {
        id: step.questionId!,
        questionId: step.questionId!,
        conceptId: scenario.conceptId,
        questionType:
          step.phase === "TRANSFER"
            ? ("transfer" as const)
            : step.phase === "REVISE"
              ? ("misconception_check" as const)
              : ("mechanism" as const),
        scope: step.rubricScope ?? ("full_explanation" as const),
        rubricScope: step.rubricScope ?? ("full_explanation" as const),
        phase: step.phase,
        question: step.question,
        questionText: step.question,
        rubricId: step.rubricId!,
        rubricVersion: def?.version ?? "DEMO-R2",
        targetCriterionIds: step.targetCriterionIds ?? [],
        evidenceIds: [
          ...new Set((def?.criteria ?? []).flatMap((c) => c.evidenceIds)),
        ],
        difficulty:
          step.phase === "TRANSFER"
            ? ("transfer" as const)
            : ("intermediate" as const),
        questionSource: "curated_demo" as const,
        verificationStatus: "demo_fixture" as const,
        sampleAnswerId: `${scenario.conceptId}:${step.evaluationKey}`,
      };
    }),
  ),
];

export const getQuestionById = (questionId: string) =>
  learningQuestions.find((q) => q.id === questionId);

export const getConcept = (id: string) =>
  concepts.find((item) => item.id === id) ?? concepts[0];
export const getScenario = (id: string) =>
  scenarios.find((item) => item.id === id) ?? scenarios[0];

const hintsByConcept: Record<string, string[]> = {
  acid: [
    "차감과 입금을 하나의 작업으로 묶어야 하는 이유와 네 특성의 역할을 각각 떠올려 보세요.",
    "원자성은 부분 이체를, 일관성은 잔액 제약을, 격리성은 동시 이체 간섭을 다룹니다. 확정 이후에는 무엇이 보장되어야 할까요?",
    "원자성은 전부 성공하거나 취소, 일관성은 제약 유지, 격리성은 동시 간섭 제어, 지속성은 확정 결과의 장애 후 유지입니다.",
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
  hintsByConcept[conceptId] ??
  getExpandedHints(conceptId) ?? [
    "핵심 개념의 정의와 왜 필요한지부터 내 말로 정리해 보세요.",
    "작동 원리나 다른 개념과의 차이점을 연결해 보세요.",
    "강의자료 원문 근거 또는 구체적인 적용 사례를 한 가지 덧붙여 보세요.",
  ];
