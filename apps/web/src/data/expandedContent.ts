import type {
  Criterion,
  EvidenceRecord,
  LearningConcept,
  LearningQuestion,
  QuestionType,
  RubricDefinition,
  RubricScope,
  SelfCheckCriterion,
  Subject,
} from "../types";

const CREATED_AT = "2026-12-06T00:00:00.000Z";

export const defaultSubjects: Subject[] = [
  {
    id: "db",
    name: "데이터베이스",
    description:
      "트랜잭션 ACID, 동시성 격리, COMMIT/ROLLBACK, 인덱스 성능 균형을 다룹니다.",
    accent: "violet",
    isBuiltIn: true,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
  },
  {
    id: "ai-agent",
    name: "AI Agent 및 LangGraph",
    description:
      "에이전트 패턴(PDA·ReAct·Workflow)부터 LangGraph 실행 구조(State·Node·Edge·Fan-out/in·Super-step·Checkpointer·Interrupt)와 RAG·MCP를 다룹니다.",
    accent: "teal",
    isBuiltIn: true,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
  },
  {
    id: "programming-basics",
    name: "프로그래밍 기초",
    description:
      "값/참조 전달, 스코프와 클로저, 비동기 실행과 이벤트 루프의 핵심 원리를 설명합니다.",
    accent: "blue",
    isBuiltIn: true,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
  },
  {
    id: "spring-oop",
    name: "Spring 및 객체지향",
    description:
      "객체지향 캡슐화·다형성, 의존성 주입(DI)·IoC 컨테이너, Spring 트랜잭션 프록시 동작을 학습합니다.",
    accent: "amber",
    isBuiltIn: true,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
  },
];

export interface CuratedConceptSpec {
  id: string;
  code: string;
  subjectId: string;
  course: string;
  unit: string;
  title: string;
  accent: string;
  description: string;
  definition: string;
  questionType: QuestionType;
  quickQuestion: string;
  explainQuestion: string;
  transferQuestion: string;
  criteria: {
    id: string;
    title: string;
    description: string;
    weight: number;
    isCore: boolean;
  }[];
  evidence: {
    materialName: string;
    locator: string;
    excerpt: string;
    sourceUrl: string;
  };
  hints: [string, string, string];
  referenceExample: string;
  transferExample: string;
}

const curatedSpecs: CuratedConceptSpec[] = [
  // =========================================================================
  // AI Agent 및 LangGraph — Unit 1: 에이전트 기초 패턴
  // =========================================================================
  {
    id: "ai-agent",
    code: "A1",
    subjectId: "ai-agent",
    course: "AI Agent 및 LangGraph",
    unit: "에이전트 기초 패턴",
    title: "AI Agent",
    accent: "teal",
    description:
      "환경을 관찰하고 도구를 자율적으로 선택·실행하며 목표까지 반복하는 주체예요.",
    definition:
      "LLM이 환경 피드백을 바탕으로 다음 행동과 도구 사용을 동적으로 결정하고 목표 달성까지 루프를 수행하는 시스템.",
    questionType: "definition",
    quickQuestion:
      "단순히 질문에 한 번 답하는 챗봇과 AI Agent의 가장 큰 차이는 무엇인가요? 내 말로 설명해 주세요.",
    explainQuestion:
      "AI Agent의 정의와 구성 요소(추론 모델, 도구, 상태/메모리, 환경 피드백 루프)가 어떻게 협력해 목표를 달성하는지 설명해 주세요.",
    transferQuestion:
      "고객 문의를 읽고 주문 DB를 조회한 뒤 환불 규정을 확인해 티켓을 갱신하는 업무를 단순 프롬프트 호출 대신 AI Agent로 설계해야 하는 이유와 주의할 제어 조건을 설명해 주세요.",
    criteria: [
      {
        id: "AG-C1",
        title: "자율적 의사결정과 반복 루프",
        description: "단일 응답이 아니라 관찰 결과에 따라 다음 행동을 반복 결정함을 설명",
        weight: 40,
        isCore: true,
      },
      {
        id: "AG-C2",
        title: "도구·환경 상호작용",
        description: "외부 도구/API 실행과 그 결과를 다시 추론에 반영하는 구조 설명",
        weight: 35,
        isCore: true,
      },
      {
        id: "AG-C3",
        title: "종료 조건 및 제어 필요성",
        description: "목표 달성 판단, 최대 반복 제한 등 안전 제어의 필요성 언급",
        weight: 25,
        isCore: false,
      },
    ],
    evidence: {
      materialName: "Anthropic · Building Effective Agents (공식 가이드 요약)",
      locator: "Agents vs Workflows 절",
      excerpt:
        "Agents are systems where LLMs dynamically direct their own processes and tool usage, maintaining control over how they accomplish tasks through environment feedback loops.",
      sourceUrl: "https://www.anthropic.com/engineering/building-effective-agents",
    },
    hints: [
      "일반 챗봇이 1회 입력→1회 출력으로 끝나는 점과 비교해 보세요.",
      "모델이 도구를 실행한 결과를 다시 읽고 다음 단계를 고르는 순환 구조를 떠올려 보세요.",
      "무한 루프나 오동작을 막기 위해 종료 조건과 권한 제한이 왜 필요한지 덧붙여 보세요.",
    ],
    referenceExample:
      "AI Agent는 단일 질의응답으로 끝나지 않고, LLM이 현재 상태를 관찰해 필요한 도구를 선택·실행하고 그 결과를 다시 받아 목표를 달성할 때까지 반복적으로 다음 행동을 결정하는 자율 실행 시스템입니다. 예측 불가능한 반복을 막기 위해 종료 조건과 실행 한도를 함께 설계해야 합니다.",
    transferExample:
      "주문 상태에 따라 조회·검증·갱신 순서가 달라지므로 환경 피드백에 따라 도구를 선택하는 Agent가 적합합니다. 다만 환불 같은 고위험 쓰기 작업은 최대 반복 횟수 제한과 사람 승인(HITL)을 두어야 안전합니다.",
  },
  {
    id: "agentic-system",
    code: "A2",
    subjectId: "ai-agent",
    course: "AI Agent 및 LangGraph",
    unit: "에이전트 기초 패턴",
    title: "Agentic System",
    accent: "teal",
    description:
      "결정적 Workflow부터 자율 Agent까지를 포괄하는 설계 스펙트럼이에요.",
    definition:
      "Workflow(사전 정의된 코드 경로)와 Agent(모델이 흐름을 동적 제어)를 모두 포함하는 에이전트형 아키텍처 범주.",
    questionType: "comparison",
    quickQuestion:
      "모든 문제에 완전 자율 Agent를 쓰지 않고 Workflow와 구분해 선택해야 하는 이유는 무엇인가요?",
    explainQuestion:
      "Agentic System에서 Workflow와 자율 Agent의 차이를 제어권, 예측 가능성, 비용·지연 시간 관점에서 비교해 설명해 주세요.",
    transferQuestion:
      "정해진 3단계 문서 번역·검수 파이프라인과, 원인이 불명확한 장애 로그 분석 업무에 각각 Workflow와 Agent 중 무엇을 배치할지 근거와 함께 설명해 주세요.",
    criteria: [
      {
        id: "AGS-C1",
        title: "Workflow와 Agent의 제어권 차이",
        description: "코드가 흐름을 고정 제어하는 Workflow와 모델이 흐름을 결정하는 Agent 구분",
        weight: 40,
        isCore: true,
      },
      {
        id: "AGS-C2",
        title: "예측 가능성·비용 트레이드오프",
        description: "자율성이 높을수록 유연하지만 지연 시간·비용·오류 변동성이 커짐을 설명",
        weight: 35,
        isCore: true,
      },
      {
        id: "AGS-C3",
        title: "작업 특성에 맞는 선택 기준",
        description: "단순·정형 작업에는 Workflow, 탐색·변동이 큰 작업에는 Agent 선택",
        weight: 25,
        isCore: false,
      },
    ],
    evidence: {
      materialName: "Anthropic · Building Effective Agents (공식 가이드 요약)",
      locator: "What are agents? 절",
      excerpt:
        "We make an important architectural distinction between workflows (LLMs and tools orchestrated through predefined code paths) and agents (LLMs dynamically directing their own processes).",
      sourceUrl: "https://www.anthropic.com/engineering/building-effective-agents",
    },
    hints: [
      "누가 '다음 단계가 무엇인지' 결정하는지(개발자 코드 vs LLM)를 비교해 보세요.",
      "예측 가능성과 비용 측면에서 두 방식의 장단점을 정리해 보세요.",
      "가능한 가장 단순한 구조(Workflow)부터 시작해 필요할 때 자율성을 높이는 원칙을 연결해 보세요.",
    ],
    referenceExample:
      "Agentic System은 코드가 실행 경로를 미리 정해 두는 Workflow와 모델이 상황에 따라 다음 행동을 스스로 정하는 Agent를 모두 포괄합니다. Workflow는 예측 가능하고 비용 통제가 쉬우며, Agent는 경로를 미리 고정할 수 없는 탐색형 문제에 강하지만 비용과 변동성이 커 작업 특성에 맞게 선택해야 합니다.",
    transferExample:
      "3단계 번역·검수는 절차가 명확하므로 Workflow로 고정해 일관성과 비용을 최적화하고, 원인을 알 수 없는 장애 로그 분석은 추가 조회가 동적으로 필요하므로 Agent를 적용하되 조회 전용 도구와 반복 상한을 설정합니다.",
  },
  {
    id: "pda-loop",
    code: "A3",
    subjectId: "ai-agent",
    course: "AI Agent 및 LangGraph",
    unit: "에이전트 기초 패턴",
    title: "PDA Loop",
    accent: "teal",
    description:
      "Perceive(인지) → Decide(결정) → Act(행동)의 반복 제어 순환을 설명해요.",
    definition:
      "에이전트가 환경 입력을 인지(Perceive)하고 정책·추론으로 행동을 결정(Decide)한 뒤 실행(Act)하여 결과를 다시 인지하는 제어 루프.",
    questionType: "execution_order",
    quickQuestion:
      "PDA Loop에서 Act(행동) 이후 왜 다시 Perceive(인지) 단계로 돌아가야 하나요?",
    explainQuestion:
      "PDA Loop(Perceive → Decide → Act)의 각 단계 역할과, 한 번의 행동 결과가 다음 순환에 어떻게 연결되는지 설명해 주세요.",
    transferQuestion:
      "코드 수정 에이전트가 테스트 실패 로그를 보고 패치를 적용하는 과정을 Perceive·Decide·Act 각 단계에 대응시켜 설명해 주세요.",
    criteria: [
      {
        id: "PDA-C1",
        title: "Perceive·Decide·Act 3단계 역할",
        description: "관찰 입력 수집, 다음 행동 추론·선택, 실제 실행의 역할 구분",
        weight: 40,
        isCore: true,
      },
      {
        id: "PDA-C2",
        title: "피드백 폐루프(Closed Loop) 원리",
        description: "행동 결과로 변한 환경 상태를 다시 인지해 계획을 보정함을 설명",
        weight: 40,
        isCore: true,
      },
      {
        id: "PDA-C3",
        title: "종료 조건 연결",
        description: "목표 상태 확인 시 루프를 중단하는 조건 언급",
        weight: 20,
        isCore: false,
      },
    ],
    evidence: {
      materialName: "LangGraph Concepts · Agent Architectures (공식 문서 요약)",
      locator: "Agent Loop 개념",
      excerpt:
        "An agent runs in a loop: observing current state and tool outputs (Perceive), deciding the next step or tool call (Decide), and executing actions that update the environment/state (Act).",
      sourceUrl: "https://langchain-ai.github.io/langgraph/concepts/agentic_concepts/",
    },
    hints: [
      "P, D, A 세 단어가 각각 입력·판단·실행 중 무엇에 해당하는지 구분해 보세요.",
      "행동이 실패하거나 예상과 다른 결과를 낼 때 왜 재관찰이 필요한지 생각해 보세요.",
      "목표를 달성했을 때 반복을 멈추는 조건을 마지막에 연결해 보세요.",
    ],
    referenceExample:
      "PDA Loop는 환경의 현재 상태와 결과를 관찰하는 Perceive, 이를 바탕으로 다음 행동을 추론·선택하는 Decide, 실제 도구 호출이나 상태 변경을 수행하는 Act가 순환하는 구조입니다. 행동 후 변화된 결과를 다시 Perceive 단계로 받아 오류를 수정하고 목표 달성 시 루프를 종료합니다.",
    transferExample:
      "테스트 실패 메시지와 스택 트레이스를 읽는 단계가 Perceive, 원인 파일을 추론하고 수정안을 결정하는 단계가 Decide, 패치를 적용하고 테스트를 재실행하는 단계가 Act입니다. 재실행 결과를 다시 Perceive해 모두 통과하면 종료합니다.",
  },
  {
    id: "react",
    code: "A4",
    subjectId: "ai-agent",
    course: "AI Agent 및 LangGraph",
    unit: "에이전트 기초 패턴",
    title: "ReAct",
    accent: "teal",
    description:
      "Reasoning(추론)과 Acting(행동·관찰)을 교차 반복해 근거를 보강하는 패턴이에요.",
    definition:
      "모델이 언어적 추론(Thought)과 외부 도구 행동(Action) 및 결과 관찰(Observation)을 번갈아 수행해 근거 부족과 환각을 줄이는 패턴.",
    questionType: "mechanism",
    quickQuestion:
      "ReAct 패턴이 단순 Chain-of-Thought(추론만 수행)보다 최신 사실 확인에 유리한 이유는 무엇인가요?",
    explainQuestion:
      "ReAct(Reasoning + Acting)의 Thought → Action → Observation 순환 과정을 설명하고, 환각 감소에 기여하는 이유를 말해 주세요.",
    transferQuestion:
      "사내 최신 정책 문서에서 출장비 한도를 계산해 주는 에이전트에 ReAct 패턴을 적용할 때 Thought·Action·Observation이 어떻게 오가는지 구체적으로 설명해 주세요.",
    criteria: [
      {
        id: "REA-C1",
        title: "Thought·Action·Observation 교차 구조",
        description: "추론과 외부 행동 및 관찰 결과를 단계별로 번갈아 수행함을 설명",
        weight: 40,
        isCore: true,
      },
      {
        id: "REA-C2",
        title: "외부 근거 반영을 통한 환각 완화",
        description: "내부 기억에만 의존하지 않고 관찰 결과로 추론을 갱신함을 설명",
        weight: 35,
        isCore: true,
      },
      {
        id: "REA-C3",
        title: "도구 실패·재탐색 대응",
        description: "관찰 결과가 부족하면 다른 검색어·도구로 계획을 조정할 수 있음을 설명",
        weight: 25,
        isCore: false,
      },
    ],
    evidence: {
      materialName: "Yao et al. (2023) ReAct & LangGraph Prebuilt ReAct 문서 요약",
      locator: "ReAct Architecture",
      excerpt:
        "ReAct interleaves reasoning traces and task-specific actions, allowing the model to induce and update action plans while interacting with external sources to gather additional observations.",
      sourceUrl: "https://langchain-ai.github.io/langgraph/concepts/agentic_concepts/#react-implementation",
    },
    hints: [
      "추론(Reasoning)만 하면 모델이 모르는 최신 정보에서 어떤 문제가 생기는지 떠올려 보세요.",
      "Thought → Action(도구 호출) → Observation(결과 확인) 순서를 구체적으로 연결해 보세요.",
      "검색 결과가 부족할 때 다음 Thought에서 전략을 바꾸는 점을 덧붙여 보세요.",
    ],
    referenceExample:
      "ReAct는 모델이 다음 행동을 계획하는 추론(Thought)과 외부 도구를 실행하는 행동(Action), 그리고 반환된 결과(Observation)를 교차 반복하는 패턴입니다. 모델 내부 파라미터에만 의존하지 않고 외부 관찰 결과로 추론을 보정하므로 최신 정보나 근거 확인에 강하고 환각을 줄일 수 있습니다.",
    transferExample:
      "Thought에서 사내 최신 출장비 규정을 검색해야 한다고 판단하고, Action으로 문서 검색 도구를 호출합니다. Observation으로 받은 표에서 지역별 한도를 확인한 뒤 계산 도구를 호출하거나 최종 한도를 근거와 함께 답변합니다.",
  },
  {
    id: "workflow",
    code: "A5",
    subjectId: "ai-agent",
    course: "AI Agent 및 LangGraph",
    unit: "에이전트 기초 패턴",
    title: "Workflow",
    accent: "teal",
    description:
      "사전에 코드로 정의한 결정적 단계에 따라 LLM과 도구를 연결하는 구조예요.",
    definition:
      "프롬프트 체이닝, 라우팅, 병렬화, 평가자-최적화 루프처럼 개발자가 실행 경로를 명시적으로 제어하는 오케스트레이션 구조.",
    questionType: "rationale",
    quickQuestion:
      "규정 검수처럼 단계가 명확한 서비스에서 Workflow 패턴이 선호되는 핵심 이유는 무엇인가요?",
    explainQuestion:
      "AI 시스템에서 Workflow의 정의와 대표 패턴(체이닝·라우팅·병렬화), 그리고 운영 환경에서 갖는 장점을 설명해 주세요.",
    transferQuestion:
      "학생 보고서를 '요약 → 문법 점검 → 표절 위험 키워드 체크' 순으로 처리할 때 Workflow로 구성하면 어떤 이점이 있는지 설명해 주세요.",
    criteria: [
      {
        id: "WF-C1",
        title: "사전 정의된 실행 경로",
        description: "단계 순서와 분기가 코드로 명시되어 결정적으로 실행됨을 설명",
        weight: 40,
        isCore: true,
      },
      {
        id: "WF-C2",
        title: "예측 가능성·디버깅·비용 통제",
        description: "실행 횟수와 입출력 계약이 명확해 테스트·관측·비용 관리에 유리함 설명",
        weight: 35,
        isCore: true,
      },
      {
        id: "WF-C3",
        title: "대표 패턴 또는 한계 인식",
        description: "체이닝·라우팅·병렬화 예시 또는 비정형 문제에서의 유연성 한계 언급",
        weight: 25,
        isCore: false,
      },
    ],
    evidence: {
      materialName: "LangGraph Concepts · Workflows and Agents (공식 문서 요약)",
      locator: "Workflows 절",
      excerpt:
        "Workflows are systems where LLMs and tools are orchestrated through predefined code paths, providing predictability and consistency for well-defined tasks.",
      sourceUrl: "https://langchain-ai.github.io/langgraph/tutorials/workflows/",
    },
    hints: [
      "개발자가 코드로 단계 순서를 고정했을 때 실행 결과가 어떻게 달라지는지 생각해 보세요.",
      "비용, 지연 시간, 오류 재현(디버깅) 관점에서 장점을 정리해 보세요.",
      "순차 체이닝이나 병렬 처리 같은 구체적 예시를 하나 들어 보세요.",
    ],
    referenceExample:
      "Workflow는 개발자가 코드로 미리 정의한 경로에 따라 LLM 호출과 도구를 순서대로·분기별·병렬로 실행하는 구조입니다. 실행 흐름이 결정적이어서 예측 가능성, 테스트 용이성, 비용 통제가 뛰어나며 정형화된 업무에 적합합니다.",
    transferExample:
      "요약·문법·키워드 점검은 단계가 고정돼 있으므로 Workflow로 구성하면 각 단계의 입출력 스키마를 검증할 수 있고, 불필요한 LLM 재호출 없이 일정한 비용과 품질 기준을 유지할 수 있습니다.",
  },

  // =========================================================================
  // AI Agent 및 LangGraph — Unit 2: LangGraph 그래프 실행 구조
  // =========================================================================
  {
    id: "lg-state",
    code: "L1",
    subjectId: "ai-agent",
    course: "AI Agent 및 LangGraph",
    unit: "LangGraph 그래프 실행 구조",
    title: "State",
    accent: "violet",
    description:
      "LangGraph 실행 중 모든 노드가 공유하고 갱신하는 타입화된 상태 스키마예요.",
    definition:
      "그래프 전체에서 현재 스냅샷을 표현하며, 노드 입력으로 전달되고 각 노드의 부분 반환값과 Reducer를 통해 갱신되는 공유 데이터 구조.",
    questionType: "definition",
    quickQuestion:
      "LangGraph에서 노드가 전체 State를 직접 덮어쓰지 않고 변경된 키만 부분 반환하도록 설계하는 이유는 무엇인가요?",
    explainQuestion:
      "LangGraph에서 State의 역할, 스키마 정의(TypedDict/Pydantic), 그리고 노드 간 상태 갱신 방식을 설명해 주세요.",
    transferQuestion:
      "검색 결과 목록과 최종 요약문을 다루는 그래프에서 State 스키마를 설계할 때 어떤 키를 두고, 각 노드가 어떤 부분 업데이트를 반환해야 하는지 설명해 주세요.",
    criteria: [
      {
        id: "ST-C1",
        title: "공유 상태 스냅샷 역할",
        description: "그래프 실행 중 노드들이 공통으로 참조하는 현재 상태 스키마임을 설명",
        weight: 40,
        isCore: true,
      },
      {
        id: "ST-C2",
        title: "부분 업데이트(Partial Diff) 반환",
        description: "노드가 수정할 필드만 dict 형태로 반환하면 그래프가 상태에 병합함을 설명",
        weight: 35,
        isCore: true,
      },
      {
        id: "ST-C3",
        title: "타입 스키마·Reducer 연동",
        description: "TypedDict/Pydantic 구조 및 키별 병합 규칙(Reducer)과의 연결 언급",
        weight: 25,
        isCore: false,
      },
    ],
    evidence: {
      materialName: "LangGraph Official Docs · Graph API Concepts (요약)",
      locator: "State 절",
      excerpt:
        "State is a shared data structure (TypedDict, dataclass, or Pydantic model) that represents the current snapshot of your application; nodes return partial updates merged into state via reducers.",
      sourceUrl: "https://langchain-ai.github.io/langgraph/concepts/low_level/#state",
    },
    hints: [
      "그래프 안의 여러 노드가 데이터를 주고받을 때 공통으로 바라보는 저장소가 무엇인지 떠올려 보세요.",
      "노드 함수가 전체 상태를 다 다시 만들어 반환할 때 생길 병렬 충돌 문제를 생각해 보세요.",
      "TypedDict/Pydantic 스키마와 Reducer 병합 규칙을 함께 언급해 보세요.",
    ],
    referenceExample:
      "LangGraph의 State는 그래프 실행 전체의 현재 스냅샷을 담는 공유 데이터 구조(TypedDict·Pydantic 등)입니다. 각 노드는 State를 입력받아 자신이 갱신할 키만 부분 딕셔너리로 반환하며, 그래프 엔진이 키별 Reducer 규칙에 따라 안전하게 병합합니다.",
    transferExample:
      "State에 `query`, `docs`(리스트 Reducer), `summary` 키를 정의하고, 검색 노드는 `{\"docs\": [...]}`만, 요약 노드는 `{\"summary\": \"...\"}`만 부분 반환하도록 분리하면 다른 필드를 실수로 덮어쓰지 않습니다.",
  },
  {
    id: "lg-node",
    code: "L2",
    subjectId: "ai-agent",
    course: "AI Agent 및 LangGraph",
    unit: "LangGraph 그래프 실행 구조",
    title: "Node",
    accent: "violet",
    description:
      "현재 State를 받아 실제 작업(LLM·도구·로직)을 수행하고 상태 업데이트를 반환하는 함수예요.",
    definition:
      "State를 입력받아 비즈니스로직, LLM 추론, 또는 도구 실행을 수행한 뒤 상태에 반영할 부분 업데이트(또는 Command)를 반환하는 그래프의 실행 단위.",
    questionType: "mechanism",
    quickQuestion:
      "LangGraph의 Node가 외부 상태에 부작용을 직접 쌓기보다 State 업데이트를 반환하는 방식으로 동작해야 하는 이유는 무엇인가요?",
    explainQuestion:
      "LangGraph에서 Node의 입력과 출력 계약, 역할 분리 원칙, 그리고 Checkpointer/재실행과 연결되는 주의점을 설명해 주세요.",
    transferQuestion:
      "문서 검색과 답변 생성을 한 거대한 Node에 몰아넣는 대신 두 개의 Node로 분리했을 때 얻는 이점을 장애 복구와 테스트 관점에서 설명해 주세요.",
    criteria: [
      {
        id: "ND-C1",
        title: "Node의 입출력 계약",
        description: "현재 State를 입력받아 작업 수행 후 상태 업데이트(또는 Command)를 반환",
        weight: 40,
        isCore: true,
      },
      {
        id: "ND-C2",
        title: "단일 책임과 모듈화",
        description: "LLM 호출·도구 실행·검증 등 역할을 분리해 테스트·재사용성을 높임",
        weight: 35,
        isCore: true,
      },
      {
        id: "ND-C3",
        title: "체크포인트·멱등성 고려",
        description: "노드 경계에서 상태가 저장되므로 실패 시 재실행·부작용 주의 언급",
        weight: 25,
        isCore: false,
      },
    ],
    evidence: {
      materialName: "LangGraph Official Docs · Graph API Concepts (요약)",
      locator: "Nodes 절",
      excerpt:
        "Nodes are functions that encode the logic of your agents. They receive the current State as input, perform computation or side-effects, and return an updated State diff.",
      sourceUrl: "https://langchain-ai.github.io/langgraph/concepts/low_level/#nodes",
    },
    hints: [
      "Node가 함수로서 무엇을 입력받고 무엇을 반환하는지부터 설명해 보세요.",
      "기능을 작은 Node로 나누면 장애가 났을 때 어디서부터 다시 실행할 수 있을지 생각해 보세요.",
      "체크포인트가 노드 단위로 상태를 보존한다는 점과 연결해 보세요.",
    ],
    referenceExample:
      "LangGraph의 Node는 현재 State를 입력받아 LLM 호출, 도구 실행, 데이터 가공 같은 작업을 수행하고 변경할 상태 값만 반환하는 실행 단위입니다. 역할을 적절히 분리하면 노드 단위로 테스트·관측·체크포인트 복구가 쉬워지며, 재실행 가능성을 고려해 비멱등 부작용을 주의해야 합니다.",
    transferExample:
      "검색 Node와 생성 Node를 분리하면 생성 단계에서 LLM 오류가 나더라도 이미 체크포인트에 저장된 검색 결과를 재사용해 생성 Node만 재시도할 수 있고, 각 노드를 독립적으로 단위 테스트할 수 있습니다.",
  },
  {
    id: "lg-edge",
    code: "L3",
    subjectId: "ai-agent",
    course: "AI Agent 및 LangGraph",
    unit: "LangGraph 그래프 실행 구조",
    title: "Edge",
    accent: "violet",
    description:
      "노드 간 실행 흐름을 연결해 다음 실행 대상을 정의하는 전이 규칙이에요.",
    definition:
      "START에서 시작해 노드 간 순차·병렬 흐름과 종료(END)까지의 실행 경로를 정의하는 그래프 연결 구조.",
    questionType: "definition",
    quickQuestion:
      "LangGraph에서 일반 Edge(`add_edge`)와 `START`/`END` 특수 노드는 어떤 역할을 하나요?",
    explainQuestion:
      "LangGraph에서 Edge의 역할과 `START`, 일반 Edge, `END`가 그래프 실행 흐름을 어떻게 제어하는지 설명해 주세요.",
    transferQuestion:
      "입력 검증 → 검색 → 답변 생성 순으로 항상 실행되는 파이프라인을 Edge로 연결할 때 `START`와 `END`를 포함해 흐름을 설명해 주세요.",
    criteria: [
      {
        id: "ED-C1",
        title: "노드 간 실행 전이 정의",
        description: "한 노드 완료 후 다음에 실행할 노드를 연결하는 제어 흐름 역할 설명",
        weight: 40,
        isCore: true,
      },
      {
        id: "ED-C2",
        title: "START와 END 경계 역할",
        description: "그래프 진입점(START)과 실행 종료 지점(END)의 역할 설명",
        weight: 35,
        isCore: true,
      },
      {
        id: "ED-C3",
        title: "고정 Edge vs 조건부 분기 구분",
        description: "항상 동일 경로로 이동하는 일반 Edge와 조건부 Edge의 차이 언급",
        weight: 25,
        isCore: false,
      },
    ],
    evidence: {
      materialName: "LangGraph Official Docs · Graph API Concepts (요약)",
      locator: "Edges 절",
      excerpt:
        "Edges define how the logic is routed and how the graph decides to stop. Normal edges go directly from one node to the next; START marks entry and END terminates execution.",
      sourceUrl: "https://langchain-ai.github.io/langgraph/concepts/low_level/#edges",
    },
    hints: [
      "Node가 '무엇을 할지'라면 Edge는 무엇을 결정하는지 대비해 보세요.",
      "그래프가 어디서 시작하고 어디서 끝나는지 표시하는 특수 노드 이름을 떠올려 보세요.",
      "항상 같은 노드로 가는 고정 연결과 조건에 따라 갈라지는 연결의 차이를 언급해 보세요.",
    ],
    referenceExample:
      "Edge는 LangGraph에서 노드 간 실행 순서를 연결하는 전이 규칙입니다. `START`에서 첫 노드로 진입하고 일반 Edge는 지정된 다음 노드로 항상 이동하며, `END`에 도달하면 그래프 실행이 종료됩니다.",
    transferExample:
      "`START → validate`, `validate → retrieve`, `retrieve → generate`, `generate → END`로 일반 Edge를 연결하면 매 요청이 동일한 결정적 순서로 실행되고 답변 생성 후 안전하게 종료됩니다.",
  },
  {
    id: "lg-fan-out",
    code: "L4",
    subjectId: "ai-agent",
    course: "AI Agent 및 LangGraph",
    unit: "LangGraph 그래프 실행 구조",
    title: "Fan-out",
    accent: "violet",
    description:
      "한 지점에서 여러 병렬 분기(정적 Edge 또는 `Send` API)로 작업을 동시에 분배하는 패턴이에요.",
    definition:
      "단일 노드 이후 여러 다운스트림 노드를 같은 Super-step에서 동시 실행하도록 분기(정적 다중 Edge 또는 동적 map-reduce용 `Send`)하는 병렬화 패턴.",
    questionType: "mechanism",
    quickQuestion:
      "LangGraph에서 정적 다중 Edge Fan-out과 `Send` API를 활용한 동적 Fan-out은 언제 구분해서 사용하나요?",
    explainQuestion:
      "LangGraph의 Fan-out 패턴이 병렬 실행을 만드는 원리를 설명하고, 정적 Fan-out과 `Send` 기반 동적 Fan-out의 차이를 설명해 주세요.",
    transferQuestion:
      "사용자가 업로드한 PDF의 5개 섹션을 각각 독립 요약하려고 합니다. 섹션 수가 매번 달라질 때 어떤 Fan-out 방식을 써야 하며 어떤 이점이 있는지 설명해 주세요.",
    criteria: [
      {
        id: "FO-C1",
        title: "병렬 작업 분배 원리",
        description: "하나의 출발 노드에서 여러 병렬 분기를 동시에 활성화해 지연 시간을 줄임을 설명",
        weight: 40,
        isCore: true,
      },
      {
        id: "FO-C2",
        title: "정적 다중 Edge vs 동적 Send 구분",
        description: "분기 수가 고정이면 정적 Edge, 런타임 목록 크기에 따라 달라지면 `Send` 사용 설명",
        weight: 40,
        isCore: true,
      },
      {
        id: "FO-C3",
        title: "독립 입력 상태 및 병합 고려",
        description: "각 분기가 독립 입력을 처리하고 후속 Fan-in/Reducer로 결과를 합쳐야 함을 언급",
        weight: 20,
        isCore: false,
      },
    ],
    evidence: {
      materialName: "LangGraph Official Docs · Map-Reduce & Send API (요약)",
      locator: "Send / Parallel Execution",
      excerpt:
        "Fan-out launches multiple parallel branches in the same super-step. Use static edges when branches are fixed, or the Send API to dynamically dispatch parallel worker states when branch count is known only at runtime.",
      sourceUrl: "https://langchain-ai.github.io/langgraph/how-tos/map-reduce/",
    },
    hints: [
      "순차 실행 대비 여러 작업을 동시에 펼치는(Fan-out) 목적부터 떠올려 보세요.",
      "분기 개수를 코드를 작성할 때 이미 아는지, 실행 시점 데이터에 따라 달라지는지 비교해 보세요.",
      "동적 분기에 쓰이는 LangGraph의 `Send` API를 연결해 설명해 보세요.",
    ],
    referenceExample:
      "Fan-out은 한 노드에서 여러 병렬 분기로 작업을 동시에 분배해 같은 Super-step에서 실행하는 패턴입니다. 분기 수가 미리 고정돼 있으면 정적 다중 Edge를 쓰고, 문서 청크 수처럼 실행 시점에 분기 수가 결정되면 `Send` API로 각 분기에 개별 상태를 전달해 동적 Fan-out을 구현합니다.",
    transferExample:
      "PDF 섹션 수는 업로드 문서마다 달라지므로 조건부 엣지에서 각 섹션마다 `Send(\"summarize_section\", {\"section\": s})` 목록을 반환하는 동적 Fan-out을 사용합니다. 5개 섹션이 동시에 요약되어 전체 응답 시간이 크게 줄어듭니다.",
  },
  {
    id: "lg-fan-in",
    code: "L5",
    subjectId: "ai-agent",
    course: "AI Agent 및 LangGraph",
    unit: "LangGraph 그래프 실행 구조",
    title: "Fan-in",
    accent: "violet",
    description:
      "병렬 실행된 여러 분기의 결과를 후속 노드에서 안전하게 취합하는 패턴이에요.",
    definition:
      "Fan-out으로 실행된 모든 병렬 분기의 상태 업데이트가 Reducer로 병합된 뒤 단일 집계 노드로 합류하는 동기화·취합 패턴.",
    questionType: "mechanism",
    quickQuestion:
      "병렬 Fan-out 이후 Fan-in 노드에서 결과를 모을 때 State 키에 Reducer를 지정하지 않으면 어떤 문제가 생기나요?",
    explainQuestion:
      "LangGraph의 Fan-in 동작 원리와, Reducer 및 defer/동기화 관점에서 병렬 결과를 안전하게 합치는 방법을 설명해 주세요.",
    transferQuestion:
      "3개의 검색 소스(벡터, 키워드, FAQ)를 병렬 조회한 뒤 최종 답변을 작성할 때 Fan-in과 Reducer가 각각 어떤 역할을 하는지 설명해 주세요.",
    criteria: [
      {
        id: "FI-C1",
        title: "병렬 분기 결과 취합·합류",
        description: "여러 병렬 노드가 완료된 뒤 하나의 후속 집계 노드로 합쳐지는 흐름 설명",
        weight: 40,
        isCore: true,
      },
      {
        id: "FI-C2",
        title: "Reducer를 통한 동시 업데이트 충돌 방지",
        description: "같은 Super-step에서 동일 키를 갱신할 때 Reducer가 없으면 충돌(InvalidUpdateError)이 발생함을 설명",
        weight: 40,
        isCore: true,
      },
      {
        id: "FI-C3",
        title: "분기 길이 비대칭·동기화 고려",
        description: "분기 단계 수가 다를 때 대기(defer 등) 또는 정렬·중복 제거가 필요함을 언급",
        weight: 20,
        isCore: false,
      },
    ],
    evidence: {
      materialName: "LangGraph Official Docs · Branching & Fan-in (요약)",
      locator: "Parallel Node Execution & Reducers",
      excerpt:
        "When parallel branches converge (fan-in) and write to the same state key in the same super-step, a reducer (e.g., Annotated[list, operator.add]) is required to merge updates without raising InvalidUpdateError.",
      sourceUrl: "https://langchain-ai.github.io/langgraph/how-tos/branching/",
    },
    hints: [
      "Fan-out으로 갈라진 여러 갈래가 다시 한 노드로 모이는 그림을 떠올려 보세요.",
      "두 병렬 노드가 동시에 같은 State 키에 값을 쓰면 기본 덮어쓰기 규칙에서 어떤 오류가 날지 생각해 보세요.",
      "`operator.add` 같은 Reducer로 리스트를 누적 합병한 뒤 집계 노드가 읽는 구조를 설명해 보세요.",
    ],
    referenceExample:
      "Fan-in은 Fan-out으로 병렬 실행된 여러 분기의 결과를 후속 집계 노드로 합류시키는 패턴입니다. 같은 Super-step에서 여러 분기가 동일한 상태 키를 동시에 갱신하므로 `Annotated[list, operator.add]` 같은 Reducer를 정의해야 충돌(`InvalidUpdateError`) 없이 모든 결과를 합칠 수 있습니다.",
    transferExample:
      "벡터·키워드·FAQ 세 노드가 각자 찾은 문서를 `candidates` 리스트 키에 반환하면, Reducer(`add`)가 세 결과를 하나의 목록으로 병합합니다. 이후 Fan-in 노드가 합쳐진 전체 후보를 받아 중복을 제거하고 최종 답변을 생성합니다.",
  },
  {
    id: "lg-super-step",
    code: "L6",
    subjectId: "ai-agent",
    course: "AI Agent 및 LangGraph",
    unit: "LangGraph 그래프 실행 구조",
    title: "Super-step",
    accent: "violet",
    description:
      "Pregel 실행 모델에서 병렬 노드들이 한 라운드로 실행·커밋되는 단위예요.",
    definition:
      "LangGraph(Pregel 모델)에서 동시에 활성화된 노드들이 병렬 실행되고, 그 상태 업데이트가 일괄 적용·체크포인트되는 이산적 실행 라운드.",
    questionType: "execution_order",
    quickQuestion:
      "같은 Super-step 안에서 병렬 실행되는 두 노드는 서로의 방금 만든 상태 업데이트를 실시간으로 볼 수 있나요?",
    explainQuestion:
      "LangGraph의 Super-step 개념을 Pregel 실행 모델, 병렬 노드 실행, 상태 커밋 및 체크포인트 시점과 연결해 설명해 주세요.",
    transferQuestion:
      "병렬 분기 중 하나의 노드가 예외로 실패했을 때 Super-step의 원자적 상태 반영과 Checkpointer 복구가 어떻게 동작하는지 설명해 주세요.",
    criteria: [
      {
        id: "SS-C1",
        title: "이산적 라운드·동시 실행 단위",
        description: "같은 단계에 스케줄된 병렬 노드들이 하나의 Super-step으로 묶여 실행됨을 설명",
        weight: 40,
        isCore: true,
      },
      {
        id: "SS-C2",
        title: "스텝 경계 상태 반영·격리",
        description: "같은 Super-step 내 노드는 이전 커밋 상태를 보며, 완료 시 업데이트가 일괄 반영됨을 설명",
        weight: 35,
        isCore: true,
      },
      {
        id: "SS-C3",
        title: "체크포인트 및 장애 복구 연계",
        description: "각 Super-step 종료 시 체크포인트가 저장되어 실패 시 해당 스텝 기준으로 복구됨을 설명",
        weight: 25,
        isCore: false,
      },
    ],
    evidence: {
      materialName: "LangGraph Official Docs · Pregel / Super-steps (요약)",
      locator: "Graph Execution Model",
      excerpt:
        "LangGraph models execution as discrete super-steps inspired by Google Pregel: parallel nodes run in the same super-step, updates commit atomically at the step boundary, and checkpoints are saved after each super-step.",
      sourceUrl: "https://langchain-ai.github.io/langgraph/concepts/low_level/#graphs",
    },
    hints: [
      "순차 노드들은 서로 다른 Super-step에, 병렬 노드들은 같은 Super-step에 속한다는 점을 떠올려 보세요.",
      "같은 라운드 안의 병렬 노드가 서로 중간 상태를 읽지 않고 스텝 끝에 한꺼번에 커밋되는 특성을 생각해 보세요.",
      "Checkpointer가 어느 시점마다 상태를 저장하는지 연결해 보세요.",
    ],
    referenceExample:
      "Super-step은 Pregel 모델에서 유래한 LangGraph의 실행 라운드 단위입니다. 순차 노드는 별도의 Super-step으로, 병렬 노드는 같은 Super-step 안에서 실행되며, 각 스텝이 끝날 때 상태 업데이트가 일괄 반영되고 체크포인트가 기록됩니다.",
    transferExample:
      "같은 Super-step의 병렬 노드 중 하나가 실패하면 해당 스텝의 커밋이 완결되지 않고 체크포인트는 직전 성공 스텝을 유지하므로, 원인 해결 후 재개 시 완료된 이전 단계 작업을 버리지 않고 복구할 수 있습니다.",
  },
  {
    id: "lg-reducer",
    code: "L7",
    subjectId: "ai-agent",
    course: "AI Agent 및 LangGraph",
    unit: "LangGraph 그래프 실행 구조",
    title: "Reducer",
    accent: "violet",
    description:
      "같은 State 키에 대한 상태 업데이트를 덮어쓰지 않고 병합하는 규칙 함수예요.",
    definition:
      "State 필드에 지정되어 기존 값과 노드가 반환한 새 값을 어떻게 결합할지 정의하는 함수(예: `add_messages`, `operator.add`).",
    questionType: "rationale",
    quickQuestion:
      "대화 히스토리(`messages`) 필드에 기본 덮어쓰기 대신 `add_messages` 같은 Reducer를 사용하는 이유는 무엇인가요?",
    explainQuestion:
      "LangGraph에서 Reducer의 역할, 기본 동작(덮어쓰기)과의 차이, 그리고 리스트 누적·메시지 병합 사례를 설명해 주세요.",
    transferQuestion:
      "여러 분석 노드가 발견한 오류 목록을 `issues` 키에 누적하되, 같은 `issue_id`가 들어오면 중복 추가 대신 갱신해야 합니다. 어떤 방식으로 Reducer를 설계해야 할까요?",
    criteria: [
      {
        id: "RD-C1",
        title: "상태 병합 함수 정의",
        description: "이전 상태 값과 새 업데이트 값을 받아 합쳐진 값을 반환하는 규칙임을 설명",
        weight: 40,
        isCore: true,
      },
      {
        id: "RD-C2",
        title: "기본 덮어쓰기와의 차이 및 필요성",
        description: "Reducer 미지정 시 이전 값이 덮어씌워지고 병렬 동시 쓰기 시 충돌이 발생함을 설명",
        weight: 35,
        isCore: true,
      },
      {
        id: "RD-C3",
        title: "구체적 활용 예시",
        description: "`operator.add` 또는 `add_messages` 등 누적/ID 기반 갱신 예시 제시",
        weight: 25,
        isCore: false,
      },
    ],
    evidence: {
      materialName: "LangGraph Official Docs · State Reducers (요약)",
      locator: "Reducers 절",
      excerpt:
        "Reducers specify how updates from nodes are applied to each key in the State. Without a reducer, updates overwrite the key; custom reducers or add_messages merge lists and preserve history.",
      sourceUrl: "https://langchain-ai.github.io/langgraph/concepts/low_level/#reducers",
    },
    hints: [
      "Reducer가 없을 때 노드가 `{\"messages\": [new_msg]}`를 반환하면 기존 대화 기록이 어떻게 되는지 생각해 보세요.",
      "이전 값(existing)과 새 값(update) 두 인자를 받아 합치는 함수 형태를 떠올려 보세요.",
      "병렬 노드 결과 병합이나 메시지 ID 기반 업데이트(`add_messages`)를 예로 들어 보세요.",
    ],
    referenceExample:
      "Reducer는 State의 각 키에 대해 기존 값과 노드가 반환한 새 값을 어떻게 병합할지 지정하는 함수입니다. Reducer가 없으면 새 값이 기존 값을 덮어쓰지만, `operator.add`나 `add_messages` 같은 Reducer를 지정하면 대화 이력 누적이나 병렬 분기 결과 병합을 손실·충돌 없이 처리할 수 있습니다.",
    transferExample:
      "`(existing, incoming)`을 받아 `issue_id`를 키로 하는 맵으로 병합하는 커스텀 Reducer 함수를 `Annotated[list[Issue], merge_issues]`로 지정하면, 새 오류는 추가되고 동일 `issue_id`는 최신 내용으로 덮어써져 중복을 막을 수 있습니다.",
  },

  // =========================================================================
  // AI Agent 및 LangGraph — Unit 3: 제어 흐름 · 상태 영속성
  // =========================================================================
  {
    id: "lg-conditional-edge",
    code: "L8",
    subjectId: "ai-agent",
    course: "AI Agent 및 LangGraph",
    unit: "제어 흐름 · 상태 영속성",
    title: "Conditional Edge",
    accent: "blue",
    description:
      "현재 State를 평가해 다음 실행 노드를 동적으로 분기하는 조건부 엣지예요.",
    definition:
      "노드 실행 후 라우팅 함수가 현재 State를 검사하여 조건에 따라 서로 다른 다음 노드(또는 `END`)로 흐름을 보내는 분기 구조.",
    questionType: "mechanism",
    quickQuestion:
      "ReAct 에이전트에서 LLM 노드 뒤에 Conditional Edge가 꼭 필요한 이유는 무엇인가요?",
    explainQuestion:
      "LangGraph의 Conditional Edge 동작 방식(라우팅 함수, 경로 매핑)과 일반 Edge와의 차이를 설명해 주세요.",
    transferQuestion:
      "평가 노드 결과(`PASS` / `RETRY` / `HOLD`)에 따라 응용 단계, 재설명 단계, 또는 종료(`END`)로 분기하는 Conditional Edge 설계를 설명해 주세요.",
    criteria: [
      {
        id: "CE-C1",
        title: "State 기반 동적 라우팅",
        description: "라우팅 함수가 현재 State 값을 검사해 다음 노드를 런타임에 결정함을 설명",
        weight: 45,
        isCore: true,
      },
      {
        id: "CE-C2",
        title: "라우팅 함수의 순수성·역할 분리",
        description: "조건부 엣지는 상태를 변경하지 않고 분기 대상 이름만 반환함을 설명",
        weight: 30,
        isCore: true,
      },
      {
        id: "CE-C3",
        title: "루프·종료 분기 활용",
        description: "도구 호출 여부나 재시도 횟수에 따라 루프 또는 END로 분기하는 사례 제시",
        weight: 25,
        isCore: false,
      },
    ],
    evidence: {
      materialName: "LangGraph Official Docs · Conditional Edges (요약)",
      locator: "Conditional Edges 절",
      excerpt:
        "Conditional edges call a routing function on the current State to determine which node(s) to execute next, enabling branching, tool-call loops, and termination to END.",
      sourceUrl: "https://langchain-ai.github.io/langgraph/concepts/low_level/#conditional-edges",
    },
    hints: [
      "LLM 응답에 tool_calls가 있을 때와 최종 텍스트 답변일 때 각각 어디로 가야 하는지 떠올려 보세요.",
      "라우팅 함수가 State를 수정하는지, 아니면 읽기만 하고 다음 노드 이름을 돌려주는지 구분해 보세요.",
      "경로 매핑(`path_map`)을 명시하면 그래프 시각화에도 도움이 된다는 점을 생각해 보세요.",
    ],
    referenceExample:
      "Conditional Edge는 노드 완료 후 라우팅 함수가 현재 State를 읽어 조건에 맞는 다음 노드 이름(또는 `END`)을 동적으로 반환하는 분기 엣지입니다. 라우팅 함수는 상태를 직접 수정하지 않고 경로 결정만 담당하며, 도구 호출 루프나 재시도 분기 구현에 핵심적입니다.",
    transferExample:
      "라우팅 함수가 `state[\"decision\"]`을 확인해 `PASS`면 `transfer` 노드, `RETRY`면 `revise` 노드, `HOLD`면 `END`(검토 대기)를 반환하도록 Conditional Edge를 연결하면 평가 결과에 따라 흐름이 명확히 제어됩니다.",
  },
  {
    id: "lg-command",
    code: "L9",
    subjectId: "ai-agent",
    course: "AI Agent 및 LangGraph",
    unit: "제어 흐름 · 상태 영속성",
    title: "Command",
    accent: "blue",
    description:
      "노드 안에서 상태 업데이트(`update`)와 다음 이동(`goto`)을 동시에 제어하는 프리미티브예요.",
    definition:
      "LangGraph에서 노드가 `Command(update=..., goto=...)`를 반환해 상태 변경과 라우팅을 한 번에 수행하거나 Subgraph에서 부모 그래프로 이동(`graph=Command.PARENT`)할 수 있는 객체.",
    questionType: "comparison",
    quickQuestion:
      "Conditional Edge만 쓸 때와 비교해 `Command(update=..., goto=...)`를 사용하면 어떤 상황에서 유리한가요?",
    explainQuestion:
      "LangGraph의 `Command` 객체가 제공하는 기능(`update`, `goto`, `resume`, `graph=Command.PARENT`)과 Conditional Edge와의 선택 기준을 설명해 주세요.",
    transferQuestion:
      "멀티 에이전트 핸드오프에서 예약 에이전트가 결제 정보를 상태에 기록하면서 동시에 결제 에이전트로 제어권을 넘길 때 `Command`를 어떻게 활용하는지 설명해 주세요.",
    criteria: [
      {
        id: "CM-C1",
        title: "update와 goto의 결합 제어",
        description: "노드 반환 시 상태 갱신과 다음 노드 지정을 하나의 Command로 동시에 수행함을 설명",
        weight: 45,
        isCore: true,
      },
      {
        id: "CM-C2",
        title: "Conditional Edge와의 비교 기준",
        description: "상태 갱신과 라우팅을 함께 해야 하거나 멀티에이전트 핸드오프 시 Command가 유용함을 설명",
        weight: 30,
        isCore: true,
      },
      {
        id: "CM-C3",
        title: "확장 기능(resume / PARENT)",
        description: "Interrupt 재개(`Command(resume=...)`)나 부모 그래프 이동(`Command.PARENT`) 활용 언급",
        weight: 25,
        isCore: false,
      },
    ],
    evidence: {
      materialName: "LangGraph Official Docs · Command Primitive (요약)",
      locator: "Command 절",
      excerpt:
        "Command lets a node combine state updates (update) and control flow routing (goto) in one return value, navigate to a parent graph (graph=Command.PARENT), or resume after interrupt(resume=...).",
      sourceUrl: "https://langchain-ai.github.io/langgraph/concepts/low_level/#command",
    },
    hints: [
      "Conditional Edge는 상태 업데이트를 못 하고 라우팅만 한다는 제약과 비교해 보세요.",
      "`Command(update={...}, goto=\"next_node\")`의 두 핵심 필드를 설명해 보세요.",
      "Subgraph에서 부모 그래프로 핸드오프하거나 interrupt를 재개할 때도 쓰인다는 점을 떠올려 보세요.",
    ],
    referenceExample:
      "`Command`는 노드 내부에서 상태 업데이트(`update`)와 다음 실행 노드 지정(`goto`)을 한 번에 반환할 수 있는 LangGraph 제어 객체입니다. 단순 분기는 Conditional Edge로 그래프 구조를 명확히 두고, 상태 갱신과 동적 핸드오프를 함께 처리하거나 `Command(resume=...)`로 interrupt를 재개할 때 유용합니다.",
    transferExample:
      "예약 에이전트 노드가 좌석 임시 확보 결과를 `update={\"reservation\": ...}`에 담고 `goto=\"payment_agent\"`를 지정한 `Command`를 반환하면, 상태 전달과 에이전트 전환을 한 번의 원자적 단계로 처리할 수 있습니다.",
  },
  {
    id: "lg-checkpointer",
    code: "L10",
    subjectId: "ai-agent",
    course: "AI Agent 및 LangGraph",
    unit: "제어 흐름 · 상태 영속성",
    title: "Checkpointer",
    accent: "blue",
    description:
      "매 Super-step의 상태 스냅샷을 `thread_id`별로 저장해 재개·기억·복구를 지원하는 계층이에요.",
    definition:
      "그래프 실행 중 각 Super-step의 State 스냅샷(Checkpoint)을 `thread_id` 단위로 영속 저장해 멀티턴 메모리, 장애 복구, Interrupt 재개, 타임트래블을 가능하게 하는 저장 계층.",
    questionType: "rationale",
    quickQuestion:
      "LangGraph에서 `interrupt()` 기능을 쓰려면 왜 반드시 Checkpointer와 `thread_id`가 필요한가요?",
    explainQuestion:
      "Checkpointer의 동작 원리(`thread_id`, Super-step 스냅샷)와 이를 통해 가능해지는 기능(영속 메모리·장애 복구·Interrupt·타임트래블)을 설명해 주세요.",
    transferQuestion:
      "개발 환경에서는 `MemorySaver`를 썼지만 실제 운영 서버(다중 워커/재시작)에서는 PostgreSQL 기반 Checkpointer로 교체해야 하는 이유를 설명해 주세요.",
    criteria: [
      {
        id: "CP-C1",
        title: "Super-step 단위 상태 스냅샷 저장",
        description: "각 실행 스텝의 State를 `thread_id`로 구분해 영속 저장함을 설명",
        weight: 40,
        isCore: true,
      },
      {
        id: "CP-C2",
        title: "Interrupt 재개·멀티턴·복구 기반",
        description: "중단된 지점부터 이어 실행하거나 과거 스냅샷으로 되돌아갈 수 있음을 설명",
        weight: 35,
        isCore: true,
      },
      {
        id: "CP-C3",
        title: "메모리 저장소 vs DB 저장소 구분",
        description: "프로세스 종료 시 사라지는 인메모리 saver와 운영용 영속 DB checkpointer의 차이 언급",
        weight: 25,
        isCore: false,
      },
    ],
    evidence: {
      materialName: "LangGraph Official Docs · Persistence & Checkpointers (요약)",
      locator: "Checkpoints & Threads 절",
      excerpt:
        "A checkpointer saves a checkpoint of the graph state at every super-step under a thread_id, enabling human-in-the-loop interrupts, memory across turns, fault-tolerance, and time travel.",
      sourceUrl: "https://langchain-ai.github.io/langgraph/concepts/persistence/",
    },
    hints: [
      "실행이 일시 중단됐을 때 서버 메모리 없이도 이전 상태를 어떻게 다시 불러오는지 생각해 보세요.",
      "서로 다른 사용자/세션 상태를 구분하는 키(`thread_id`)의 역할을 언급해 보세요.",
      "운영 환경에서 서버가 재시작되면 `MemorySaver`에 저장된 상태가 어떻게 되는지 연결해 보세요.",
    ],
    referenceExample:
      "Checkpointer는 그래프가 매 Super-step을 마칠 때마다 State 스냅샷을 `thread_id` 단위로 저장하는 영속 계층입니다. 덕분에 멀티턴 대화 기억, 장애 시 중단 스텝 복구, `interrupt()` 후 재개, 과거 시점 상태 재실행(Time Travel)이 가능합니다.",
    transferExample:
      "`MemorySaver`는 프로세스 메모리에만 저장되어 서버가 재시작되거나 다른 워커가 요청을 받으면 스냅샷이 유실됩니다. 운영에서는 PostgreSQL 같은 공유 영속 Checkpointer를 사용해야 어떤 워커에서도 동일한 `thread_id`를 안전하게 재개할 수 있습니다.",
  },
  {
    id: "lg-interrupt",
    code: "L11",
    subjectId: "ai-agent",
    course: "AI Agent 및 LangGraph",
    unit: "제어 흐름 · 상태 영속성",
    title: "Interrupt",
    accent: "blue",
    description:
      "실행 도중 그래프를 멈추고 외부 입력을 기다린 뒤 `Command(resume=...)`로 재개하는 기능이에요.",
    definition:
      "노드 내에서 `interrupt(payload)`를 호출해 실행을 일시 중단하고 체크포인트를 남긴 뒤, 외부(사용자) 입력을 `Command(resume=value)`로 전달해 재개하는 메커니즘.",
    questionType: "misconception_check",
    quickQuestion:
      "`interrupt()` 호출 후 `Command(resume=...)`로 재개할 때, 해당 노드는 `interrupt()` 바로 다음 줄부터 실행되나요, 아니면 노드 처음부터 다시 실행되나요?",
    explainQuestion:
      "LangGraph의 `interrupt()` 동작 원리(중단·체크포인트·`Command(resume=...)` 재개)와 재실행 시 비멱등 부작용을 피해야 하는 이유를 설명해 주세요.",
    transferQuestion:
      "결제 API를 호출한 직후 `interrupt()`로 사용자 확인을 받도록 노드를 작성하면 어떤 심각한 버그가 생길 수 있으며 어떻게 수정해야 할까요?",
    criteria: [
      {
        id: "IN-C1",
        title: "중단 및 Command(resume) 재개 흐름",
        description: "`interrupt()`로 일시 정지 후 동일 `thread_id`에서 `Command(resume=...)`로 값 주입해 재개",
        weight: 40,
        isCore: true,
      },
      {
        id: "IN-C2",
        title: "노드 처음부터 재실행 특성",
        description: "재개 시 해당 노드 시작 부분부터 다시 실행되며 `interrupt()`가 resume 값을 반환함을 설명",
        weight: 40,
        isCore: true,
      },
      {
        id: "IN-C3",
        title: "interrupt 이전 비멱등 부작용 금지",
        description: "결제·이메일 발송 같은 비멱등 작업은 `interrupt()` 이후나 별도 노드에 배치해야 함을 설명",
        weight: 20,
        isCore: false,
      },
    ],
    evidence: {
      materialName: "LangGraph Official Docs · Interrupts (요약)",
      locator: "interrupt() & Resuming 절",
      excerpt:
        "Calling interrupt() pauses execution and persists state via the checkpointer. Resuming with Command(resume=...) re-runs the node from its beginning, so side effects must not be placed before interrupt().",
      sourceUrl: "https://langchain-ai.github.io/langgraph/concepts/human_in_the_loop/",
    },
    hints: [
      "파이썬 함수가 중단됐다가 재개될 때 실제로는 노드 함수의 첫 줄부터 다시 호출된다는 점을 떠올려 보세요.",
      "만약 `interrupt()` 위에 결제 요청이나 DB 삽입 코드가 있다면 재개 시 몇 번 실행될지 생각해 보세요.",
      "승인 요청(`interrupt`)을 먼저 두고 승인 후 별도 실행이나 아래쪽에서 부작용을 수행하는 구조를 설명해 보세요.",
    ],
    referenceExample:
      "LangGraph의 `interrupt()`는 Checkpointer에 상태를 저장하고 실행을 멈춘 뒤 외부 입력을 기다리며, `Command(resume=...)`로 재개합니다. 재개 시 해당 노드는 처음부터 다시 실행되어 `interrupt()` 호출이 resume 값을 돌려주므로, `interrupt()` 이전에 비멱등 부작용(결제·외부 쓰기)을 두면 중복 실행 버그가 발생합니다.",
    transferExample:
      "결제 API 호출 뒤에 `interrupt()`를 두면 사용자가 확인해 재개하는 순간 노드가 처음부터 재실행되어 결제가 두 번 청구됩니다. 반드시 `interrupt()`로 승인을 먼저 받은 뒤 결제 API를 호출하거나 승인 노드와 결제 노드를 분리해야 합니다.",
  },
  {
    id: "lg-hitl",
    code: "L12",
    subjectId: "ai-agent",
    course: "AI Agent 및 LangGraph",
    unit: "제어 흐름 · 상태 영속성",
    title: "Human-in-the-loop",
    accent: "blue",
    description:
      "고위험 결정·상태 수정·근거 검토 지점에 사람의 승인이나 피드백을 결합하는 설계예요.",
    definition:
      "자동화 워크플로우의 중요 의사결정 지점에서 사람이 승인·거절·상태 편집·추가 입력을 개입시켜 안전성과 신뢰성을 확보하는 설계 패턴.",
    questionType: "real_case",
    quickQuestion:
      "에이전트 시스템에서 모든 단계마다 사람에게 묻지 않고 특정 지점에만 Human-in-the-loop을 배치해야 하는 이유는 무엇인가요?",
    explainQuestion:
      "Human-in-the-loop(HITL)의 주요 개입 유형(승인/거절, 상태 수정, 검토 대기)과 어떤 작업에 적용해야 하는지 설명해 주세요.",
    transferQuestion:
      "Explain-It 학습 평가 시스템에서 근거가 부족하거나 충돌할 때 자동 합격/불합격 대신 판정 보류(HOLD)와 사람 검토를 두는 설계가 HITL 원칙과 어떻게 연결되는지 설명해 주세요.",
    criteria: [
      {
        id: "HI-C1",
        title: "고위험·불확실 지점의 사람 개입",
        description: "되돌리기 어렵거나 근거가 불확실한 판단에 사람 승인·검토를 배치함을 설명",
        weight: 40,
        isCore: true,
      },
      {
        id: "HI-C2",
        title: "개입 방식(승인·수정·거절)",
        description: "단순 확인 외에 도구 인자 수정, 상태 보정, 실행 중단 등 개입 행태 설명",
        weight: 35,
        isCore: true,
      },
      {
        id: "HI-C3",
        title: "자동화 효율과 안전성 균형",
        description: "과도한 개입의 피로도를 피하고 위험도 기준으로 중단점을 설계함을 언급",
        weight: 25,
        isCore: false,
      },
    ],
    evidence: {
      materialName: "LangGraph Official Docs · Human-in-the-loop Patterns (요약)",
      locator: "HITL Patterns 절",
      excerpt:
        "Common human-in-the-loop patterns include approving or rejecting sensitive tool calls, editing graph state before continuing, reviewing ambiguous outputs, and validating human input via interrupts.",
      sourceUrl: "https://langchain-ai.github.io/langgraph/concepts/human_in_the_loop/",
    },
    hints: [
      "읽기 전용 검색과 실제 DB 삭제/이메일 발송 중 어디에 사람 승인이 필요할지 구분해 보세요.",
      "사람이 단순히 '예/아니오'만 누르는 것 외에 잘못된 파라미터를 수정해 이어갈 수도 있음을 떠올려 보세요.",
      "근거가 부족한 AI 판단을 강행하지 않고 보류하는 신뢰성 원칙과 연결해 보세요.",
    ],
    referenceExample:
      "Human-in-the-loop은 고위험 외부 작업이나 AI의 근거가 불확실한 지점에 사람의 승인·거절·상태 수정을 결합해 안전성과 신뢰성을 확보하는 패턴입니다. 모든 단계에 개입하면 자동화 이점이 사라지므로 위험도와 불확실성이 높은 지점에 선별적으로 중단점을 둡니다.",
    transferExample:
      "근거가 부족하거나 충돌하는 학생 답변을 AI가 억지로 채점하면 잘못된 오개념 판정이나 가짜 통과가 발생합니다. 이를 HOLD로 보류해 사람 검토로 넘기는 것은 불확실한 판단을 차단하는 대표적인 HITL 안전장치입니다.",
  },

  // =========================================================================
  // AI Agent 및 LangGraph — Unit 4: 확장 아키텍처 · 도구 연동
  // =========================================================================
  {
    id: "lg-subgraph",
    code: "L13",
    subjectId: "ai-agent",
    course: "AI Agent 및 LangGraph",
    unit: "확장 아키텍처 · 도구 연동",
    title: "Subgraph",
    accent: "amber",
    description:
      "독립된 하위 그래프를 상위 그래프의 하나의 노드로 캡슐화해 재사용하는 구조예요.",
    definition:
      "자체 노드·엣지·내부 상태를 가진 컴파일된 그래프를 부모 그래프의 노드로 포함해 복잡한 에이전트를 모듈화하는 구조.",
    questionType: "mechanism",
    quickQuestion:
      "Subgraph가 부모 그래프와 완전히 다른 State 스키마를 가질 때는 데이터를 어떻게 주고받나요?",
    explainQuestion:
      "LangGraph에서 Subgraph를 사용하는 이유와, 공유 State 방식 대 변환 래퍼(별도 State) 방식의 차이를 설명해 주세요.",
    transferQuestion:
      "문서 검색·재정렬·요약을 담당하는 RAG 파이프라인을 여러 서비스 그래프에서 재사용하려고 합니다. Subgraph로 분리할 때 상태 경계를 어떻게 설계할지 설명해 주세요.",
    criteria: [
      {
        id: "SG-C1",
        title: "모듈화와 캡슐화 목적",
        description: "복잡한 하위 흐름을 독립 그래프로 분리해 재사용·유지보수·팀 협업을 용이하게 함",
        weight: 40,
        isCore: true,
      },
      {
        id: "SG-C2",
        title: "공유 State vs 독립 State 변환",
        description: "공유 키로 직접 연결하거나 래퍼 노드에서 입출력 상태를 변환해 호출함을 설명",
        weight: 40,
        isCore: true,
      },
      {
        id: "SG-C3",
        title: "내부 상태 은닉 및 체크포인트 전파",
        description: "하위 그래프의 내부 임시 키가 부모 상태를 오염시키지 않도록 경계를 관리함 언급",
        weight: 20,
        isCore: false,
      },
    ],
    evidence: {
      materialName: "LangGraph Official Docs · Subgraphs (요약)",
      locator: "Subgraphs 절",
      excerpt:
        "A subgraph is a graph used as a node in another graph. Subgraphs can share state keys directly with the parent or maintain private schemas via wrapper nodes that transform inputs and outputs.",
      sourceUrl: "https://langchain-ai.github.io/langgraph/concepts/subgraphs/",
    },
    hints: [
      "큰 함수를 작은 모듈로 나누듯 그래프를 계층화하는 이유부터 떠올려 보세요.",
      "부모와 자식이 같은 키를 쓸 때와 서로 다른 스키마를 쓸 때의 연결 방법을 구분해 보세요.",
      "자식 그래프 내부의 임시 검색 후보 리스트가 부모 상태에 노출될 필요가 있는지 생각해 보세요.",
    ],
    referenceExample:
      "Subgraph는 독립된 그래프를 부모 그래프의 노드로 포함시켜 복잡한 워크플로우를 모듈화·재사용하는 구조입니다. 부모와 공유 키가 있으면 컴파일된 그래프를 그대로 노드로 등록하고, 스키마가 다르면 래퍼 함수가 입력을 변환해 Subgraph를 호출하고 필요한 출력만 부모 상태에 반영합니다.",
    transferExample:
      "RAG Subgraph 내부에서는 쿼리 재작성·초기 후보·재정렬 점수 같은 비공개 상태를 유지하고, 부모 그래프와는 `question` 입력과 최종 `evidence` 출력만 주고받도록 래퍼 경계를 설계하면 여러 서비스에서 깔끔하게 재사용할 수 있습니다.",
  },
  {
    id: "multi-agent",
    code: "L14",
    subjectId: "ai-agent",
    course: "AI Agent 및 LangGraph",
    unit: "확장 아키텍처 · 도구 연동",
    title: "Multi-Agent System",
    accent: "amber",
    description:
      "역할·도구·컨텍스트가 분리된 전문 에이전트들이 협업하는 아키텍처예요.",
    definition:
      "단일 에이전트에 모든 도구와 지침을 몰아넣지 않고, 역할이 분리된 여러 에이전트가 Supervisor·Handoff·Network 방식으로 협력하는 구조.",
    questionType: "comparison",
    quickQuestion:
      "단일 에이전트로 충분한 작업에도 무조건 Multi-Agent를 도입하면 어떤 부작용이 생기나요?",
    explainQuestion:
      "Multi-Agent System이 필요한 상황과 대표 협업 패턴(Supervisor vs Handoff/Network), 그리고 도입 시 고려해야 할 복잡성·비용을 설명해 주세요.",
    transferQuestion:
      "도구가 25개 이상이고 리서치·코드 작성·보안 검토 역할이 뚜렷한 시스템을 단일 에이전트 대신 Multi-Agent로 분리할 때 어떤 구조와 장단점이 있는지 설명해 주세요.",
    criteria: [
      {
        id: "MA-C1",
        title: "전문성·도구·컨텍스트 분리 필요성",
        description: "도구가 너무 많거나 프롬프트/컨텍스트가 비대해질 때 역할 분리로 정확도를 높임을 설명",
        weight: 40,
        isCore: true,
      },
      {
        id: "MA-C2",
        title: "협업 아키텍처 패턴 구분",
        description: "중앙 조정자가 위임하는 Supervisor와 에이전트 간 직접 전환하는 Handoff/Network 설명",
        weight: 35,
        isCore: true,
      },
      {
        id: "MA-C3",
        title: "오버헤드 및 과잉 설계 주의",
        description: "에이전트 간 통신 비용·지연 증가·디버깅 난이도를 고려해 단일 에이전트와 비교 선택",
        weight: 25,
        isCore: false,
      },
    ],
    evidence: {
      materialName: "LangGraph Official Docs · Multi-Agent Systems (요약)",
      locator: "Multi-Agent Architectures 절",
      excerpt:
        "Multi-agent architectures split complex responsibilities into specialized agents (e.g., supervisor or swarm/handoffs) when tool sets or context grow too large for a single prompt, at the cost of extra coordination overhead.",
      sourceUrl: "https://langchain-ai.github.io/langgraph/concepts/multi_agent/",
    },
    hints: [
      "한 에이전트에게 수십 개의 도구와 긴 규칙을 모두 주었을 때 생기는 문제를 떠올려 보세요.",
      "감독자(Supervisor)가 작업을 분배하는 구조와 에이전트가 서로 바통을 넘기는(Handoff) 구조를 비교해 보세요.",
      "지연 시간, 토큰 비용, 실패 추적 복잡성 같은 트레이드오프도 꼭 언급해 보세요.",
    ],
    referenceExample:
      "Multi-Agent System은 도구 수와 역할이 커져 단일 에이전트의 컨텍스트와 도구 선택 정확도가 떨어질 때, 전문 에이전트로 책임을 나누어 Supervisor(중앙 위임)나 Handoff(직접 전환) 형태로 협업하는 구조입니다. 다만 호출 비용과 조정 복잡도가 늘어나므로 단일 에이전트로 해결 가능한 문제에는 과잉 설계를 피해야 합니다.",
    transferExample:
      "리서치·코딩·보안 검토 에이전트마다 관련 도구만 제한적으로 부여하고 Supervisor가 단계별 산출물을 검증해 다음 에이전트로 전달하면 도구 혼동을 줄일 수 있습니다. 단, 에이전트 간 요약 컨텍스트 규격과 최대 위임 횟수를 제한해 비용 폭증을 막아야 합니다.",
  },
  {
    id: "tool-calling",
    code: "L15",
    subjectId: "ai-agent",
    course: "AI Agent 및 LangGraph",
    unit: "확장 아키텍처 · 도구 연동",
    title: "Tool Calling",
    accent: "amber",
    description:
      "LLM이 함수 스키마에 맞춰 호출 인자를 생성하고 호스트가 실행 결과를 되돌려 주는 방식이에요.",
    definition:
      "LLM이 직접 외부 코드를 실행하는 것이 아니라 선언된 JSON Schema에 따라 함수명과 인자를 구조화해 요청하면, 애플리케이션(호스트)이 검증·실행 후 결과를 모델에 다시 전달하는 메커니즘.",
    questionType: "misconception_check",
    quickQuestion:
      "Tool Calling에서 실제로 외부 API나 DB 쿼리를 실행하는 주체는 LLM 모델 자체인가요, 아니면 호스트 애플리케이션인가요?",
    explainQuestion:
      "Tool Calling의 전체 실행 흐름(스키마 제공 → 구조화 호출 생성 → 호스트 검증·실행 → 결과 반환)과 보안·오류 처리 원칙을 설명해 주세요.",
    transferQuestion:
      "LLM이 생성한 `delete_user(user_id=...)` 도구 호출 요청을 호스트 애플리케이션이 그대로 실행하지 않고 검증해야 하는 이유와 방어 조치를 설명해 주세요.",
    criteria: [
      {
        id: "TC-C1",
        title: "실행 주체 구분(모델 요청 vs 호스트 실행)",
        description: "LLM은 호출 의도와 JSON 인자만 생성하고 실제 실행은 호스트 앱이 수행함을 명확히 설명",
        weight: 45,
        isCore: true,
      },
      {
        id: "TC-C2",
        title: "스키마 정의와 결과 피드백 루프",
        description: "함수 이름·설명·매개변수 스키마 제공 및 도구 반환 결과를 다시 모델 컨텍스트에 전달",
        weight: 30,
        isCore: true,
      },
      {
        id: "TC-C3",
        title: "인자 검증·권한 제어·오류 처리",
        description: "스키마/권한 검증, 최소 권한 원칙, 실행 오류 시 안전한 에러 메시지 반환 언급",
        weight: 25,
        isCore: false,
      },
    ],
    evidence: {
      materialName: "LangChain / OpenAI / Anthropic Tool Calling Specification (요약)",
      locator: "Tool Calling Lifecycle",
      excerpt:
        "In tool calling, the model never executes code directly; it emits structured tool-call arguments matching declared schemas, and the host runtime validates, executes the tool, and feeds results back.",
      sourceUrl: "https://python.langchain.com/docs/concepts/tool_calling/",
    },
    hints: [
      "LLM은 텍스트/구조화 토큰만 생성할 뿐 직접 네트워크 요청을 보내지 못한다는 점을 짚어 보세요.",
      "호스트가 도구 스키마를 모델에 넘겨주고, 모델의 요청을 받아 실행한 뒤 결과를 돌려주는 순서를 정리해 보세요.",
      "프롬프트 인젝션이나 잘못된 인자에 대비해 호스트 측 검증이 필요한 이유를 덧붙여 보세요.",
    ],
    referenceExample:
      "Tool Calling은 LLM이 외부 시스템을 직접 실행하는 것이 아니라, 호스트가 제공한 함수 스키마에 맞춰 호출할 도구 이름과 구조화된 인자를 생성하면 호스트 애플리케이션이 권한·인자를 검증해 실행하고 결과를 다시 모델에 전달하는 방식입니다.",
    transferExample:
      "모델 출력은 프롬프트 인젝션이나 오판에 노출될 수 있으므로 신뢰할 수 없는 입력으로 취급해야 합니다. 호스트는 `user_id` 소유권·관리자 권한을 서버 측에서 검증하고, 삭제 같은 파괴적 도구는 승인 단계나 화이트리스트로 제한해야 합니다.",
  },
  {
    id: "rag",
    code: "L16",
    subjectId: "ai-agent",
    course: "AI Agent 및 LangGraph",
    unit: "확장 아키텍처 · 도구 연동",
    title: "RAG",
    accent: "amber",
    description:
      "답변 생성 전에 외부 자료에서 관련 문단을 검색해 근거로 주입하는 검색 증강 생성 기법이에요.",
    definition:
      "Retrieval-Augmented Generation: 문서를 청킹·색인해 두고 질의 시 관련 청크를 검색(Retrieval)해 컨텍스트에 포함시켜 LLM이 근거 기반으로 생성(Generation)하도록 돕는 아키텍처.",
    questionType: "mechanism",
    quickQuestion:
      "키워드 검색만으로 문단을 찾아 보여 주는 기능과 완전한 의미 기반 RAG 파이프라인은 어떤 차이가 있나요?",
    explainQuestion:
      "RAG의 핵심 단계(문서 적재·청킹·색인·검색·근거 기반 생성)와 한계(검색 실패·청킹 품질·근거 검증 필요)를 설명해 주세요.",
    transferQuestion:
      "강의자료 PDF에서 답변 근거를 찾을 때 청크 크기를 너무 작게 또는 너무 크게 잡으면 각각 어떤 검색·생성 문제가 생기는지 설명해 주세요.",
    criteria: [
      {
        id: "RG-C1",
        title: "검색(Retrieval)과 생성(Generation) 결합",
        description: "외부 문서에서 관련 청크를 먼저 검색해 프롬프트 컨텍스트로 주입함을 설명",
        weight: 40,
        isCore: true,
      },
      {
        id: "RG-C2",
        title: "청킹·색인·출처 연결의 중요성",
        description: "문서 분할(페이지/문단 메타 보존)과 실제 원문 출처 인용 구조를 설명",
        weight: 35,
        isCore: true,
      },
      {
        id: "RG-C3",
        title: "검색 품질 한계와 정답 비보장 인식",
        description: "검색된 문서가 부적절하거나 키워드만 겹치면 오답이 나올 수 있어 재정렬·검증이 필요함을 언급",
        weight: 25,
        isCore: false,
      },
    ],
    evidence: {
      materialName: "Lewis et al. (2020) RAG & LangChain Retrieval Docs (요약)",
      locator: "Retrieval-Augmented Generation",
      excerpt:
        "RAG indexes chunked documents and retrieves relevant passages at query time to ground generation. Retrieval quality and chunking directly bound generation reliability; keyword matches alone do not prove semantic correctness.",
      sourceUrl: "https://python.langchain.com/docs/concepts/rag/",
    },
    hints: [
      "모델을 매번 재학습(파인튜닝)하지 않고 최신·개인 문서를 반영하는 방법을 떠올려 보세요.",
      "문서를 통째로 넣지 않고 청크로 나누어 페이지·위치 정보와 함께 색인하는 이유를 설명해 보세요.",
      "검색된 문단이 틀리거나 맥락이 잘리면 생성 결과도 흔들린다는 한계를 연결해 보세요.",
    ],
    referenceExample:
      "RAG(검색 증강 생성)는 외부 문서를 페이지·문단 단위로 청킹·색인해 두고, 질의 시 관련 문단을 먼저 검색해 컨텍스트로 제공함으로써 모델이 근거를 바탕으로 응답하게 하는 구조입니다. 다만 검색이 빗나가거나 청크 문맥이 깨지면 오답이 생기므로 검색 품질과 출처 검증이 중요합니다.",
    transferExample:
      "청크가 너무 작으면 조건절이나 주어가 잘려 의미가 왜곡되고, 반대로 너무 크면 무관한 내용이 섞여 검색 정밀도가 떨어지고 토큰 비용이 늘어납니다. 문단 경계와 적당한 중첩(overlap)을 두고 페이지 메타데이터를 함께 보존해야 합니다.",
  },
  {
    id: "mcp",
    code: "L17",
    subjectId: "ai-agent",
    course: "AI Agent 및 LangGraph",
    unit: "확장 아키텍처 · 도구 연동",
    title: "MCP",
    accent: "amber",
    description:
      "LLM 호스트와 외부 도구·데이터 소스를 표준 인터페이스로 연결하는 개방형 프로토콜이에요.",
    definition:
      "Model Context Protocol: AI 애플리케이션(Host/Client)과 외부 도구·리소스·프롬프트를 제공하는 MCP Server 간 통신을 표준화해 N×M 통합 문제를 줄이는 개방형 규격.",
    questionType: "rationale",
    quickQuestion:
      "각 AI 앱마다 외부 도구 연동 코드를 따로 작성하는 방식과 비교해 MCP가 해결하려는 핵심 문제는 무엇인가요?",
    explainQuestion:
      "MCP(Model Context Protocol)의 아키텍처 구성(Host·Client·Server)과 제공하는 핵심 기능(Tools·Resources·Prompts), 그리고 표준화의 이점을 설명해 주세요.",
    transferQuestion:
      "사내 Git 저장소, 이슈 트래커, 문서 위키를 여러 AI IDE와 챗봇에서 공통으로 연결해야 할 때 MCP 서버로 추상화하면 어떤 장점과 보안 고려사항이 있는지 설명해 주세요.",
    criteria: [
      {
        id: "MC-C1",
        title: "표준 프로토콜과 N×M 통합 해소",
        description: "앱과 도구마다 개별 어댑터를 만들던 N×M 문제를 표준 규격(N+M)으로 단순화함을 설명",
        weight: 40,
        isCore: true,
      },
      {
        id: "MC-C2",
        title: "Host·Client·Server 구조 및 기능",
        description: "Host/Client가 MCP Server의 Tools, Resources, Prompts를 표준 방식으로 탐색·호출",
        weight: 35,
        isCore: true,
      },
      {
        id: "MC-C3",
        title: "권한·동의·신뢰 경계 고려",
        description: "외부 서버 도구 실행 시 사용자 동의, 접근 권한 최소화, 출력 검증의 필요성 언급",
        weight: 25,
        isCore: false,
      },
    ],
    evidence: {
      materialName: "Model Context Protocol Official Specification (요약)",
      locator: "Architecture Overview",
      excerpt:
        "MCP is an open protocol standardizing how LLM host applications connect via clients to external servers exposing tools, resources, and prompts over a unified JSON-RPC interface.",
      sourceUrl: "https://modelcontextprotocol.io/docs/concepts/architecture",
    },
    hints: [
      "USB-C처럼 서로 다른 AI 앱과 외부 도구를 하나의 규격으로 잇는 역할을 떠올려 보세요.",
      "MCP의 3요소(Host, Client, Server)와 서버가 노출하는 기능(Tools, Resources, Prompts)을 정리해 보세요.",
      "외부 MCP 서버를 연결할 때 권한 범위와 사용자 확인이 왜 필요한지 덧붙여 보세요.",
    ],
    referenceExample:
      "MCP(Model Context Protocol)는 LLM 호스트 애플리케이션과 외부 도구·데이터 소스를 표준 JSON-RPC 인터페이스로 연결하는 개방형 프로토콜입니다. Host 안의 Client가 MCP Server가 제공하는 Tools·Resources·Prompts를 일관되게 탐색·호출해 N×M 연동 중복을 줄이며, 도구 실행 시 권한과 사용자 동의를 명확히 통제해야 합니다.",
    transferExample:
      "Git·이슈·위키를 각각 MCP 서버로 한 번 구현해 두면 여러 AI IDE와 챗봇 클라이언트가 재작성 없이 그대로 연동할 수 있습니다. 다만 쓰기 권한 도구는 토큰 스코프 분리와 실행 전 승인 정책을 서버와 호스트 양쪽에서 강제해야 합니다.",
  },

  // =========================================================================
  // 프로그래밍 기초
  // =========================================================================
  {
    id: "prog-ref",
    code: "P1",
    subjectId: "programming-basics",
    course: "프로그래밍 기초",
    unit: "메모리와 데이터",
    title: "값 복사와 참조 복사",
    accent: "blue",
    description:
      "원시 타입 값 복사와 객체 참조 공유가 변수 수정에 미치는 차이를 이해해요.",
    definition:
      "원시 값은 값 자체가 복사되어 독립적이지만, 객체/배열 변수는 힙 메모리의 참조(주소)를 공유해 한쪽의 내부 수정이 다른 변수에도 반영되는 동작.",
    questionType: "comparison",
    quickQuestion:
      "배열 `b = a`로 대입한 뒤 `b.push(4)`를 실행했을 때 `a`까지 함께 바뀌는 이유는 무엇인가요?",
    explainQuestion:
      "원시 타입의 값 복사와 객체·배열의 참조 복사가 메모리 관점에서 어떻게 다르며, 의도치 않은 부작용을 막기 위해 얕은 복사와 깊은 복사를 어떻게 구분하는지 설명해 주세요.",
    transferQuestion:
      "React 상태에서 `state.items.push(newItem)`으로 배열을 직접 수정하면 화면이 갱신되지 않거나 예기치 않게 동작하는 이유를 참조 비교 관점에서 설명해 주세요.",
    criteria: [
      {
        id: "PR-C1",
        title: "원시 값 복사 vs 참조 공유 구분",
        description: "값 자체 복사는 독립적이고 객체 대입은 같은 메모리 참조를 공유함을 설명",
        weight: 45,
        isCore: true,
      },
      {
        id: "PR-C2",
        title: "내부 변경 부작용과 불변 복사",
        description: "공유 참조 수정 시 원본이 변하며 전개 연산자/깊은 복사로 분리해야 함을 설명",
        weight: 35,
        isCore: true,
      },
      {
        id: "PR-C3",
        title: "얕은 복사 vs 깊은 복사 차이",
        description: "중첩 객체가 있을 때 얕은 복사는 내부 참조를 여전히 공유함을 언급",
        weight: 20,
        isCore: false,
      },
    ],
    evidence: {
      materialName: "MDN Web Docs · Data Structures & Object References (요약)",
      locator: "Primitive vs Object Reference",
      excerpt:
        "Primitives are immutable values copied by value, whereas objects and arrays are held by reference; mutating a shared reference affects all bindings pointing to the same object.",
      sourceUrl: "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Data_structures",
    },
    hints: [
      "숫자/문자열 변수와 배열/객체 변수가 메모리에 무엇을 저장하는지 비교해 보세요.",
      "같은 주소(참조)를 가리키는 두 변수 중 하나가 내부 요소를 바꾸면 어떤 일이 벌어지는지 설명해 보세요.",
      "중첩 객체에서 `[...arr]` 같은 얕은 복사의 한계도 함께 떠올려 보세요.",
    ],
    referenceExample:
      "원시 타입은 값 자체가 복사되어 한 변수를 바꿔도 다른 변수에 영향이 없지만, 객체와 배열은 같은 힙 메모리 참조를 공유하므로 내부 속성을 수정하면 원본에도 반영됩니다. 중첩 구조까지 독립시키려면 얕은 복사가 아닌 깊은 복사가 필요합니다.",
    transferExample:
      "React는 이전 상태와 새 상태의 객체 참조를 비교(`Object.is`)해 변경을 감지합니다. `push`로 기존 배열을 직접 수정하면 참조가 동일해 변경을 놓치거나 다른 컴포넌트가 참조하는 데이터까지 오염되므로 새 배열을 생성해 교체해야 합니다.",
  },
  {
    id: "prog-scope",
    code: "P2",
    subjectId: "programming-basics",
    course: "프로그래밍 기초",
    unit: "함수와 실행 컨텍스트",
    title: "함수 스코프와 클로저",
    accent: "blue",
    description:
      "렉시컬 스코프 규칙과 외부 변수를 기억하는 클로저의 동작 원리를 설명해요.",
    definition:
      "함수가 선언된 위치의 렉시컬 환경을 기억하여 외부 함수 실행이 끝난 뒤에도 해당 자유 변수에 접근할 수 있는 함수와 환경의 조합.",
    questionType: "mechanism",
    quickQuestion:
      "외부 함수가 이미 반환되어 종료되었는데도 내부 함수가 외부 함수의 지역 변수를 계속 읽고 수정할 수 있는 이유는 무엇인가요?",
    explainQuestion:
      "렉시컬 스코프와 클로저(Closure)의 동작 원리를 설명하고, 상태 은닉이나 콜백에서 자주 생기는 실수(반복문 캡처·메모리 유지)를 함께 설명해 주세요.",
    transferQuestion:
      "카운터 함수 `createCounter()`가 외부에서 `count` 변수를 직접 조작하지 못하게 막으면서 `increment()`로만 증가시키도록 클로저를 활용하는 이유를 설명해 주세요.",
    criteria: [
      {
        id: "PS-C1",
        title: "렉시컬 스코프 정의",
        description: "변수의 유효 범위가 호출 위치가 아니라 코드 선언 위치에 따라 결정됨을 설명",
        weight: 40,
        isCore: true,
      },
      {
        id: "PS-C2",
        title: "클로저의 환경 기억 원리",
        description: "외부 함수 종료 후에도 내부 함수가 참조하는 렉시컬 환경이 유지됨을 설명",
        weight: 40,
        isCore: true,
      },
      {
        id: "PS-C3",
        title: "캡슐화 활용 또는 주의점",
        description: "비공개 상태 은닉 장점 또는 불필요한 참조 유지로 인한 메모리 점유 주의 언급",
        weight: 20,
        isCore: false,
      },
    ],
    evidence: {
      materialName: "MDN Web Docs · Closures (요약)",
      locator: "Lexical Scoping & Closure",
      excerpt:
        "A closure is the combination of a function bundled together with references to its surrounding lexical environment, allowing access to an outer function's scope even after it returns.",
      sourceUrl: "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Closures",
    },
    hints: [
      "스코프가 '어디서 호출됐는지'가 아니라 '어디서 선언됐는지'로 결정된다는 점부터 시작해 보세요.",
      "내부 함수가 외부 변수를 참조하고 있으면 가비지 컬렉터가 그 변수를 바로 지우지 않는 이유를 생각해 보세요.",
      "전역 변수 오염 없이 비공개 상태를 유지하는 활용 예를 연결해 보세요.",
    ],
    referenceExample:
      "렉시컬 스코프는 함수가 호출된 곳이 아니라 선언된 위치를 기준으로 상위 변수 접근 범위를 결정합니다. 클로저는 내부 함수가 자신이 선언된 외부 렉시컬 환경에 대한 참조를 함께 유지해, 외부 함수가 종료된 뒤에도 해당 변수를 안전하게 기억·갱신할 수 있게 합니다.",
    transferExample:
      "`createCounter` 내부의 `count` 변수는 외부 스코프에서 직접 접근할 수 없고 반환된 `increment` 클로저만 접근할 수 있습니다. 이를 통해 전역 변수를 오염시키지 않고 정해진 연산으로만 상태를 안전하게 변경할 수 있습니다.",
  },
  {
    id: "prog-async",
    code: "P3",
    subjectId: "programming-basics",
    course: "프로그래밍 기초",
    unit: "비동기 실행",
    title: "비동기 처리와 이벤트 루프",
    accent: "blue",
    description:
      "싱글 스레드 환경에서 Call Stack, Microtask, Macrotask가 협력해 UI 멈춤을 막는 원리예요.",
    definition:
      "시간이 걸리는 I/O 작업을 비동기로 위임하고, Call Stack이 비었을 때 이벤트 루프가 Microtask(Promise)와 Macrotask(타이머/이벤트) 큐에서 콜백을 순서대로 실행하는 모델.",
    questionType: "execution_order",
    quickQuestion:
      "`setTimeout(..., 0)`과 `Promise.resolve().then(...)`이 함께 있을 때 어느 콜백이 먼저 실행되며 그 이유는 무엇인가요?",
    explainQuestion:
      "JavaScript/브라우저의 이벤트 루프에서 Call Stack, Microtask Queue, Macrotask(Task) Queue의 역할과 실행 순서를 설명해 주세요.",
    transferQuestion:
      "대용량 PDF 파싱을 메인 UI 스레드에서 동기 루프로 처리하면 버튼 클릭이 멈추는 이유와, 이를 비동기 분할 또는 Web Worker로 분리해야 하는 이유를 설명해 주세요.",
    criteria: [
      {
        id: "PA-C1",
        title: "논블로킹 I/O와 Call Stack 개념",
        description: "싱글 스레드 메인 스택이 오래 점유되면 UI와 이벤트 처리가 멈춤을 설명",
        weight: 35,
        isCore: true,
      },
      {
        id: "PA-C2",
        title: "Microtask vs Macrotask 우선순위",
        description: "Call Stack이 비면 Microtask(Promise)를 모두 비운 뒤 다음 Macrotask(setTimeout 등)를 실행함을 설명",
        weight: 45,
        isCore: true,
      },
      {
        id: "PA-C3",
        title: "async/await 및 Worker 활용 연결",
        description: "`await` 이후 코드가 Microtask로 예약되거나 CPU 집중 작업은 Worker 분리가 필요함을 언급",
        weight: 20,
        isCore: false,
      },
    ],
    evidence: {
      materialName: "MDN Web Docs · The Event Loop & Microtasks (요약)",
      locator: "Event Loop Execution Model",
      excerpt:
        "After the call stack clears, the event loop drains the entire microtask queue (Promise callbacks) before dequeuing the next macrotask (timers, I/O callbacks) and rendering frames.",
      sourceUrl: "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Event_loop",
    },
    hints: [
      "메인 스레드의 Call Stack이 한 번에 하나의 동기 코드만 실행한다는 점부터 떠올려 보세요.",
      "Promise 콜백(Microtask)과 setTimeout 콜백(Macrotask)이 들어가는 큐가 다르다는 점을 구분해 보세요.",
      "CPU 연산이 길어지면 비동기 큐가 기다려도 실행되지 못하므로 Worker가 필요한 이유를 생각해 보세요.",
    ],
    referenceExample:
      "이벤트 루프는 Call Stack에서 현재 동기 코드가 모두 끝나면 Microtask Queue(Promise `.then`/`await` 후속)를 우선 모두 비운 뒤, Macrotask Queue(`setTimeout`, DOM 이벤트)의 다음 작업을 꺼내 실행합니다. 따라서 `Promise` 콜백이 `setTimeout(..., 0)`보다 먼저 실행됩니다.",
    transferExample:
      "무거운 동기 연산이 Call Stack을 오래 점유하면 이벤트 루프가 클릭 이벤트나 화면 렌더링을 처리하지 못해 브라우저가 멈춥니다. PDF 파싱을 Web Worker로 분리하면 메인 스레드가 자유롭게 유지되어 UI 반응성을 지킬 수 있습니다.",
  },

  // =========================================================================
  // Spring 및 객체지향
  // =========================================================================
  {
    id: "oop-polymorphism",
    code: "S1",
    subjectId: "spring-oop",
    course: "Spring 및 객체지향",
    unit: "객체지향 설계 원칙",
    title: "캡슐화와 다형성",
    accent: "amber",
    description:
      "내부 상태를 숨기고(캡슐화) 역할 인터페이스로 구현을 교체(다형성)하는 원리예요.",
    definition:
      "객체의 내부 데이터와 구현을 은닉해 무결성을 지키고(캡슐화), 동일한 인터페이스 호출이 런타임 실제 구현체에 따라 다르게 동작하게 하여(다형성) 변경에 유연한 설계를 만드는 원칙.",
    questionType: "rationale",
    quickQuestion:
      "결제 수단이 늘어날 때마다 `if/else`로 분기하는 코드 대신 인터페이스 기반 다형성을 적용하면 어떤 점이 좋아지나요?",
    explainQuestion:
      "객체지향에서 캡슐화와 다형성의 의미를 각각 설명하고, 둘이 결합될 때 유지보수성과 확장성(OCP)이 높아지는 이유를 설명해 주세요.",
    transferQuestion:
      "Explain-It에서 로컬 키워드 검색(`LocalKeywordRetriever`)을 나중에 벡터 검색으로 교체할 수 있게 인터페이스(`EvidenceRetriever`)로 분리하는 설계가 다형성·캡슐화와 어떻게 연결되는지 설명해 주세요.",
    criteria: [
      {
        id: "OP-C1",
        title: "캡슐화와 상태 무결성 보호",
        description: "내부 필드를 감추고 검증된 메서드로만 접근해 잘못된 상태 변경을 막음을 설명",
        weight: 35,
        isCore: true,
      },
      {
        id: "OP-C2",
        title: "다형성과 역할·구현 분리",
        description: "클라이언트가 구체 클래스가 아닌 인터페이스(역할)에 의존해 구현을 교체할 수 있음을 설명",
        weight: 45,
        isCore: true,
      },
      {
        id: "OP-C3",
        title: "확장성(OCP)과 결합도 감소",
        description: "새 구현 추가 시 호출부 코드를 수정하지 않아도 됨을 연결",
        weight: 20,
        isCore: false,
      },
    ],
    evidence: {
      materialName: "OOP & SOLID Design Principles Reference (요약)",
      locator: "Encapsulation & Polymorphism",
      excerpt:
        "Encapsulation hides internal state behind validated behavior, while polymorphism lets clients depend on abstractions so new implementations can be introduced without modifying callers (Open-Closed Principle).",
      sourceUrl: "https://docs.oracle.com/javase/tutorial/java/concepts/",
    },
    hints: [
      "캡슐화가 단순히 getter/setter를 만드는 것이 아니라 내부 규칙 보호라는 점을 떠올려 보세요.",
      "호출하는 쪽이 '구현 클래스'가 아니라 '인터페이스(역할)'만 알 때 생기는 유연성을 설명해 보세요.",
      "새 기능을 추가할 때 기존 코드를 고치지 않는 개방-폐쇄 원칙(OCP)과 연결해 보세요.",
    ],
    referenceExample:
      "캡슐화는 객체 내부 데이터를 외부에서 임의로 수정하지 못하도록 숨기고 검증된 메서드로만 상태를 다루게 해 무결성을 지킵니다. 다형성은 클라이언트가 인터페이스(역할)에만 의존하도록 분리해, 새 구현체를 추가하거나 교체할 때 호출부 코드를 수정하지 않고 확장할 수 있게 합니다.",
    transferExample:
      "세션 화면이 `EvidenceRetriever` 인터페이스에만 의존하면, 현재는 로컬 키워드 검색 구현을 쓰다가 향후 임베딩·벡터 검색 구현으로 교체할 때도 내부 검색 세부사항이 캡슐화되어 있어 호출 측 코드를 바꾸지 않고 확장할 수 있습니다.",
  },
  {
    id: "spring-di",
    code: "S2",
    subjectId: "spring-oop",
    course: "Spring 및 객체지향",
    unit: "Spring 핵심 컨테이너",
    title: "의존성 주입(DI)과 제어의 역전(IoC)",
    accent: "amber",
    description:
      "객체 생성·연결 제어권을 컨테이너에 위임하고 필요한 의존 객체를 외부에서 주입받는 구조예요.",
    definition:
      "클래스 내부에서 `new`로 구체 구현체를 직접 생성하지 않고, IoC 컨테이너가 객체 생명주기와 의존성 연결을 관리하며 생성자 등으로 필요한 의존 객체를 주입(DI)하는 패턴.",
    questionType: "rationale",
    quickQuestion:
      "Spring에서 필드 주입(`@Autowired`)보다 생성자 주입이 권장되는 핵심 이유는 무엇인가요?",
    explainQuestion:
      "제어의 역전(IoC)과 의존성 주입(DI)의 관계를 설명하고, 테스트 용이성·결합도 감소·생성자 주입의 장점을 함께 말해 주세요.",
    transferQuestion:
      "`OrderService`가 내부에서 `new RealPaymentClient()`를 직접 생성할 때 단위 테스트가 어려운 이유와, 생성자 DI로 바꿨을 때 어떻게 해결되는지 설명해 주세요.",
    criteria: [
      {
        id: "DI-C1",
        title: "IoC와 DI의 개념 및 관계",
        description: "객체 생성·조립 제어권의 외부(컨테이너) 위임(IoC)과 그 구현 수단인 외부 의존성 주입(DI) 설명",
        weight: 40,
        isCore: true,
      },
      {
        id: "DI-C2",
        title: "결합도 감소와 테스트 용이성",
        description: "구체 구현 대신 인터페이스에 의존해 테스트 시 Mock/Fake 객체로 쉽게 교체 가능함을 설명",
        weight: 35,
        isCore: true,
      },
      {
        id: "DI-C3",
        title: "생성자 주입 장점(불변성·누락 방지)",
        description: "`final` 불변 보장, 순환 참조 조기 탐지, 순수 단위 테스트 가능성 언급",
        weight: 25,
        isCore: false,
      },
    ],
    evidence: {
      materialName: "Spring Framework Official Docs · Core Technologies (요약)",
      locator: "The IoC Container & Dependency Injection",
      excerpt:
        "IoC (Inversion of Control) delegates object creation and wiring to the Spring container; constructor-based DI promotes immutability, makes required dependencies explicit, and simplifies unit testing.",
      sourceUrl: "https://docs.spring.io/spring-framework/reference/core/beans/dependencies/factory-collaborators.html",
    },
    hints: [
      "클래스가 직접 `new ConcreteImpl()`을 부를 때 어떤 제어권이 클래스 안에 묶여 있는지 생각해 보세요.",
      "Spring 컨테이너가 객체를 대신 만들어 생성자로 넘겨줄 때 단위 테스트가 어떻게 달라지는지 비교해 보세요.",
      "`final` 키워드와 컴파일 시점 의존성 누락 방지 관점에서 생성자 주입의 이점을 덧붙여 보세요.",
    ],
    referenceExample:
      "제어의 역전(IoC)은 객체의 생성과 생명주기·의존 관계 연결 제어권을 개발자 코드가 아닌 Spring 컨테이너에 위임하는 원칙이며, 의존성 주입(DI)은 필요한 협력 객체를 외부에서 주입받는 구현 방식입니다. 특히 생성자 주입은 의존성 불변(`final`)과 필수 값 보장, 컨테이너 없는 순수 단위 테스트를 가능하게 합니다.",
    transferExample:
      "내부에서 `new RealPaymentClient()`를 직접 만들면 테스트마다 실제 결제 서버가 호출되어 격리된 단위 테스트가 불가능합니다. `PaymentClient` 인터페이스를 생성자로 주입받으면 테스트에서는 Fake/Mock 구현체를 넘겨 비용 없이 빠르고 안정적으로 검증할 수 있습니다.",
  },
  {
    id: "spring-tx",
    code: "S3",
    subjectId: "spring-oop",
    course: "Spring 및 객체지향",
    unit: "Spring 트랜잭션 관리",
    title: "Spring @Transactional과 프록시",
    accent: "amber",
    description:
      "AOP 프록시가 메서드 전후에 트랜잭션을 시작·커밋·롤백하는 구조와 주의점을 이해해요.",
    definition:
      "Spring 선언적 트랜잭션은 AOP 프록시 객체를 통해 외부 호출 시 트랜잭션을 시작하고 정상 종료 시 커밋, 런타임 예외 시 기본 롤백을 수행하는 메커니즘.",
    questionType: "misconception_check",
    quickQuestion:
      "같은 클래스 내부에서 `this.saveOrder()`처럼 `@Transactional` 메서드를 자기 호출(Self-Invocation)하면 트랜잭션이 적용되지 않는 이유는 무엇인가요?",
    explainQuestion:
      "Spring `@Transactional`의 AOP 프록시 동작 원리, 기본 롤백 예외 규칙(Unchecked vs Checked), 그리고 자기 호출(Self-Invocation) 함정을 설명해 주세요.",
    transferQuestion:
      "주문 처리 서비스에서 외부 메서드 `process()`는 트랜잭션이 없고, 내부에서 `@Transactional`이 붙은 `saveAndDeduct()`를 호출했을 때 롤백이 동작하지 않는 원인과 해결 방법을 설명해 주세요.",
    criteria: [
      {
        id: "TX-C1",
        title: "AOP 프록시 기반 트랜잭션 경계",
        description: "프록시 객체가 호출을 가로채 트랜잭션 시작·커밋·롤백을 수행함을 설명",
        weight: 40,
        isCore: true,
      },
      {
        id: "TX-C2",
        title: "자기 호출(Self-Invocation) 우회 문제",
        description: "내부 `this` 호출은 프록시를 거치지 않아 `@Transactional`이 적용되지 않음을 설명",
        weight: 35,
        isCore: true,
      },
      {
        id: "TX-C3",
        title: "예외별 롤백 규칙 및 해결 방법",
        description: "기본적으로 RuntimeException/Error만 롤백(`rollbackFor` 필요 시 명시) 및 별도 빈 분리 해결책 언급",
        weight: 25,
        isCore: false,
      },
    ],
    evidence: {
      materialName: "Spring Framework Official Docs · Declarative Transaction Management (요약)",
      locator: "Understanding the Spring Framework's Declarative Transaction Implementation",
      excerpt:
        "In proxy mode (the default), only external method calls coming in through the proxy are intercepted; self-invocation within the target object bypasses the proxy and does not start a transaction.",
      sourceUrl: "https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/understanding.html",
    },
    hints: [
      "`@Transactional` 코드가 실제로는 원본 객체 앞을 감싼 프록시 객체에서 실행된다는 점을 떠올려 보세요.",
      "객체 안에서 `this.method()`를 호출할 때 프록시를 통하는지 원본 자신을 직접 부르는지 구분해 보세요.",
      "별도 서비스 빈으로 분리하는 해결책과 Checked/Unchecked 예외의 기본 롤백 차이도 연결해 보세요.",
    ],
    referenceExample:
      "Spring의 `@Transactional`은 기본 프록시 모드에서 AOP 프록시가 외부 호출을 가로채 트랜잭션을 시작하고, 정상 종료 시 커밋, `RuntimeException`/`Error` 발생 시 기본 롤백합니다. 같은 클래스 내부에서 `this`로 메서드를 직접 호출(Self-Invocation)하면 프록시를 우회하므로 트랜잭션이 적용되지 않으며, 책임을 별도 빈으로 분리해 외부 호출로 만들어야 합니다.",
    transferExample:
      "`process()`가 같은 객체 안의 `saveAndDeduct()`를 직접 호출하면 프록시를 거치지 않아 트랜잭션이 열리지 않으므로 오류가 나도 부분 반영이 롤백되지 않습니다. 트랜잭션 경계가 필요한 로직을 별도의 서비스 빈으로 분리해 주입받아 호출하도록 리팩터링해야 합니다.",
  },
];

export const curatedConceptSpecMap = new Map<string, CuratedConceptSpec>(
  curatedSpecs.map((spec) => [spec.id, spec]),
);

export const expandedConcepts: LearningConcept[] = curatedSpecs.map((spec) => ({
  id: spec.id,
  code: spec.code,
  title: spec.title,
  subjectId: spec.subjectId,
  course: spec.course,
  unit: spec.unit,
  description: spec.description,
  definition: spec.definition,
  quickQuestion: spec.quickQuestion,
  explainQuestion: spec.explainQuestion,
  transferQuestion: spec.transferQuestion,
  accent: spec.accent,
  isBuiltIn: true,
  evaluationCapability: "curated_self_check",
  sourceNote: spec.evidence.materialName,
  createdAt: CREATED_AT,
  updatedAt: CREATED_AT,
}));

export const expandedEvidenceRecords: Record<string, EvidenceRecord> =
  Object.fromEntries(
    curatedSpecs.map((spec) => [
      `ref-${spec.id}`,
      {
        id: `ref-${spec.id}`,
        materialName: spec.evidence.materialName,
        documentId: `official-doc-${spec.subjectId}`,
        pageNumber: null,
        locator: spec.evidence.locator,
        chunkId: `ref-chunk-${spec.id}`,
        excerpt: spec.evidence.excerpt,
        evidenceType: "official_doc" as const,
        reviewStatus: "curated_reference" as const,
        sourceUrl: spec.evidence.sourceUrl,
      },
    ]),
  );

function toCriteria(spec: CuratedConceptSpec): Criterion[] {
  return spec.criteria.map((c) => ({
    criterionId: c.id,
    title: c.title,
    description: c.description,
    maxScore: Number((c.weight / 10).toFixed(1)),
    weight: c.weight,
    isCore: c.isCore,
    evidenceIds: [`ref-${spec.id}`],
    partialScoreRule:
      "핵심 개념을 정확히 설명했는지 자기점검 체크리스트로 직접 확인합니다.",
  }));
}

export const expandedRubrics: Record<string, RubricDefinition> =
  Object.fromEntries(
    curatedSpecs.map((spec) => [
      spec.id,
      {
        id: `${spec.id}-explain`,
        conceptId: spec.id,
        scope: "full_explanation" as const,
        version: `CURATED-${spec.code}-R1`,
        maxScore: 10,
        passThreshold: 80,
        criteria: toCriteria(spec),
      },
    ]),
  );

function buildQuickSelfCheckCriteria(
  spec: CuratedConceptSpec,
  questionId: string,
): SelfCheckCriterion[] {
  const version = `CURATED-${spec.code}-QUICK-R1`;
  const evIds = [`ref-${spec.id}`];
  // Include ONLY criteria directly required by the focused quick question (never unrelated full-explanation items!)
  const primaryCore =
    spec.criteria.find((c) => c.isCore) ?? spec.criteria[0];
  const secondaryCore = spec.criteria.find(
    (c) => c.id !== primaryCore.id && c.isCore,
  );
  const items: SelfCheckCriterion[] = [
    {
      id: `${spec.code}-Q1`,
      questionId,
      title: `핵심 판단 · ${primaryCore.title}`,
      description: `빠른 질문이 묻는 핵심 개념(${primaryCore.description})을 자신의 말로 설명했다.`,
      required: true,
      evidenceIds: evIds,
      version,
    },
    {
      id: `${spec.code}-Q2`,
      questionId,
      title: secondaryCore
        ? `이유 연결 · ${secondaryCore.title}`
        : `${spec.title} 선택 이유 설명`,
      description: secondaryCore
        ? `질문 상황에 맞춰 ${secondaryCore.description}을(를) 이유와 연결해 설명했다.`
        : `빠른 질문의 상황에서 '${spec.title}'이(가) 왜 필요한지 이유를 제시했다.`,
      required: true,
      evidenceIds: evIds,
      version,
    },
  ];
  return items;
}

function buildExplainSelfCheckCriteria(
  spec: CuratedConceptSpec,
  questionId: string,
): SelfCheckCriterion[] {
  const version = `CURATED-${spec.code}-EXPLAIN-R1`;
  const evIds = [`ref-${spec.id}`];
  return spec.criteria.map((c) => ({
    id: c.id,
    questionId,
    title: c.title,
    description: c.description,
    required: c.isCore,
    evidenceIds: evIds,
    version,
  }));
}

function buildTransferSelfCheckCriteria(
  spec: CuratedConceptSpec,
  questionId: string,
): SelfCheckCriterion[] {
  const version = `CURATED-${spec.code}-TRANSFER-R1`;
  const evIds = [`ref-${spec.id}`];
  const coreTitles = spec.criteria
    .filter((c) => c.isCore)
    .map((c) => c.title)
    .join(" · ");
  return [
    {
      id: `${spec.code}-T1`,
      questionId,
      title: "새 상황의 핵심 문제 조건 파악",
      description: `제시된 응용 상황에서 해결해야 할 제약과 요구 조건을 정확히 짚었다.`,
      required: true,
      evidenceIds: evIds,
      version,
    },
    {
      id: `${spec.code}-T2`,
      questionId,
      title: `${spec.title} 원리의 상황 적용`,
      description: `${coreTitles || spec.title} 원리를 새 문제 상황의 구체적 설계·판단에 연결했다.`,
      required: true,
      evidenceIds: evIds,
      version,
    },
    {
      id: `${spec.code}-T3`,
      questionId,
      title: "부작용·제약 또는 대안 근거 제시",
      description: `선택한 방식의 주의점, 제어 조건 또는 트레이드오프를 근거와 함께 제시했다.`,
      required: false,
      evidenceIds: evIds,
      version,
    },
  ];
}

export const expandedQuestions: LearningQuestion[] = curatedSpecs.flatMap(
  (spec) => {
    const rubric = expandedRubrics[spec.id];
    const evIds = [`ref-${spec.id}`];
    const quickQId = `${spec.id}-quick-Q1`;
    const explainQId = `${spec.id}-explain-Q1`;
    const transferQId = `${spec.id}-transfer-Q1`;

    const quickCriteria = buildQuickSelfCheckCriteria(spec, quickQId);
    const explainCriteria = buildExplainSelfCheckCriteria(spec, explainQId);
    const transferCriteria = buildTransferSelfCheckCriteria(spec, transferQId);

    return [
      {
        id: quickQId,
        questionId: quickQId,
        conceptId: spec.id,
        questionType: spec.questionType,
        scope: "quick_check" as const,
        rubricScope: "quick_check" as const,
        phase: "EXPLAIN" as const,
        question: spec.quickQuestion,
        questionText: spec.quickQuestion,
        rubricId: `${spec.id}-quick_check`,
        rubricVersion: `CURATED-${spec.code}-QUICK-R1`,
        criteriaVersion: `CURATED-${spec.code}-QUICK-R1`,
        targetCriterionIds: quickCriteria.map((c) => c.id),
        selfCheckCriteria: quickCriteria,
        evidenceIds: evIds,
        difficulty: "basic" as const,
        questionSource: "curated_official_ref" as const,
        verificationStatus: "self_check_only" as const,
      },
      {
        id: explainQId,
        questionId: explainQId,
        conceptId: spec.id,
        questionType: spec.questionType,
        scope: "full_explanation" as const,
        rubricScope: "full_explanation" as const,
        phase: "EXPLAIN" as const,
        question: spec.explainQuestion,
        questionText: spec.explainQuestion,
        rubricId: rubric.id,
        rubricVersion: rubric.version,
        criteriaVersion: `CURATED-${spec.code}-EXPLAIN-R1`,
        targetCriterionIds: explainCriteria.map((c) => c.id),
        selfCheckCriteria: explainCriteria,
        evidenceIds: evIds,
        difficulty: "intermediate" as const,
        questionSource: "curated_official_ref" as const,
        verificationStatus: "self_check_only" as const,
      },
      {
        id: transferQId,
        questionId: transferQId,
        conceptId: spec.id,
        questionType: "transfer" as const,
        scope: "transfer" as const,
        rubricScope: "transfer" as const,
        phase: "TRANSFER" as const,
        question: spec.transferQuestion,
        questionText: spec.transferQuestion,
        rubricId: `${spec.id}-transfer`,
        rubricVersion: `CURATED-${spec.code}-TRANSFER-R1`,
        criteriaVersion: `CURATED-${spec.code}-TRANSFER-R1`,
        targetCriterionIds: transferCriteria.map((c) => c.id),
        selfCheckCriteria: transferCriteria,
        evidenceIds: evIds,
        difficulty: "transfer" as const,
        questionSource: "curated_official_ref" as const,
        verificationStatus: "self_check_only" as const,
      },
    ];
  },
);

export function getCuratedQuestionForScope(
  conceptId: string,
  scope: RubricScope,
): LearningQuestion | undefined {
  return expandedQuestions.find(
    (q) => q.conceptId === conceptId && q.scope === scope,
  );
}

export function getCuratedConceptSpec(
  conceptId: string,
): CuratedConceptSpec | undefined {
  return curatedConceptSpecMap.get(conceptId);
}

export function getExpandedHints(conceptId: string): string[] | undefined {
  return curatedConceptSpecMap.get(conceptId)?.hints;
}
