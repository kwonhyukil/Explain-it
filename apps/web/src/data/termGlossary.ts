export interface GlossaryTerm {
  term: string;
  aliases: string[];
  subjectId: string;
  matchedConceptId?: string;
  category: string;
}

/**
 * Curated domain glossary for zero-cost, rule-based concept candidate matching.
 * Matching a term here produces a "규칙 기반 학습 개념 후보" (NEVER claims AI semantic understanding).
 */
export const domainGlossary: GlossaryTerm[] = [
  // Database
  { term: "ACID", aliases: ["ACID", "트랜잭션 ACID", "원자성", "일관성", "격리성", "지속성", "Atomicity", "Consistency", "Isolation", "Durability"], subjectId: "db", matchedConceptId: "acid", category: "데이터베이스" },
  { term: "트랜잭션", aliases: ["트랜잭션", "Transaction"], subjectId: "db", matchedConceptId: "acid", category: "데이터베이스" },
  { term: "트랜잭션 격리", aliases: ["격리 수준", "Isolation Level", "Dirty Read", "동시성 제어", "트랜잭션 격리"], subjectId: "db", matchedConceptId: "isolation", category: "데이터베이스" },
  { term: "COMMIT과 ROLLBACK", aliases: ["COMMIT", "ROLLBACK", "커밋", "롤백"], subjectId: "db", matchedConceptId: "rollback", category: "데이터베이스" },
  { term: "인덱스", aliases: ["인덱스", "Index", "B-Tree", "B+Tree", "조회 성능"], subjectId: "db", matchedConceptId: "index", category: "데이터베이스" },

  // AI Agent & LangGraph (All 22 spec terms!)
  { term: "AI Agent", aliases: ["AI Agent", "AI 에이전트", "에이전트"], subjectId: "ai-agent", matchedConceptId: "ai-agent", category: "AI Agent" },
  { term: "Agentic System", aliases: ["Agentic System", "에이전틱 시스템", "Agentic"], subjectId: "ai-agent", matchedConceptId: "agentic-system", category: "AI Agent" },
  { term: "PDA Loop", aliases: ["PDA Loop", "Perceive-Decide-Act", "PDA 루프"], subjectId: "ai-agent", matchedConceptId: "pda-loop", category: "AI Agent" },
  { term: "ReAct", aliases: ["ReAct", "Reasoning and Acting", "Thought Action Observation"], subjectId: "ai-agent", matchedConceptId: "react", category: "AI Agent" },
  { term: "Workflow", aliases: ["Workflow", "워크플로우", "워크플로"], subjectId: "ai-agent", matchedConceptId: "workflow", category: "AI Agent" },
  { term: "State", aliases: ["LangGraph State", "Graph State", "StateGraph", "TypedDict State", "상태 스키마"], subjectId: "ai-agent", matchedConceptId: "lg-state", category: "LangGraph" },
  { term: "Node", aliases: ["LangGraph Node", "add_node", "그래프 노드"], subjectId: "ai-agent", matchedConceptId: "lg-node", category: "LangGraph" },
  { term: "Edge", aliases: ["LangGraph Edge", "add_edge", "그래프 엣지"], subjectId: "ai-agent", matchedConceptId: "lg-edge", category: "LangGraph" },
  { term: "Fan-out", aliases: ["Fan-out", "Fanout", "팬아웃", "Send API"], subjectId: "ai-agent", matchedConceptId: "lg-fan-out", category: "LangGraph" },
  { term: "Fan-in", aliases: ["Fan-in", "Fanin", "팬인"], subjectId: "ai-agent", matchedConceptId: "lg-fan-in", category: "LangGraph" },
  { term: "Super-step", aliases: ["Super-step", "Superstep", "슈퍼스텝", "Pregel"], subjectId: "ai-agent", matchedConceptId: "lg-super-step", category: "LangGraph" },
  { term: "Reducer", aliases: ["Reducer", "리듀서", "add_messages", "operator.add"], subjectId: "ai-agent", matchedConceptId: "lg-reducer", category: "LangGraph" },
  { term: "Conditional Edge", aliases: ["Conditional Edge", "조건부 엣지", "add_conditional_edges"], subjectId: "ai-agent", matchedConceptId: "lg-conditional-edge", category: "LangGraph" },
  { term: "Command", aliases: ["Command", "Command(goto", "Command(resume", "Command.PARENT"], subjectId: "ai-agent", matchedConceptId: "lg-command", category: "LangGraph" },
  { term: "Checkpointer", aliases: ["Checkpointer", "체크포인터", "MemorySaver", "PostgresSaver", "thread_id"], subjectId: "ai-agent", matchedConceptId: "lg-checkpointer", category: "LangGraph" },
  { term: "Interrupt", aliases: ["Interrupt", "interrupt()", "인터럽트"], subjectId: "ai-agent", matchedConceptId: "lg-interrupt", category: "LangGraph" },
  { term: "Human-in-the-loop", aliases: ["Human-in-the-loop", "HITL", "사람 개입"], subjectId: "ai-agent", matchedConceptId: "lg-hitl", category: "LangGraph" },
  { term: "Subgraph", aliases: ["Subgraph", "서브그래프", "하위 그래프"], subjectId: "ai-agent", matchedConceptId: "lg-subgraph", category: "LangGraph" },
  { term: "Multi-Agent System", aliases: ["Multi-Agent", "멀티 에이전트", "Supervisor", "Handoff"], subjectId: "ai-agent", matchedConceptId: "multi-agent", category: "AI Agent" },
  { term: "Tool Calling", aliases: ["Tool Calling", "Function Calling", "도구 호출", "툴 콜링"], subjectId: "ai-agent", matchedConceptId: "tool-calling", category: "AI Agent" },
  { term: "RAG", aliases: ["RAG", "Retrieval-Augmented Generation", "검색 증강 생성"], subjectId: "ai-agent", matchedConceptId: "rag", category: "AI Agent" },
  { term: "MCP", aliases: ["MCP", "Model Context Protocol"], subjectId: "ai-agent", matchedConceptId: "mcp", category: "AI Agent" },

  // Programming Basics
  { term: "값 복사와 참조 복사", aliases: ["값 복사", "참조 복사", "Call by Value", "Call by Reference", "얕은 복사", "깊은 복사"], subjectId: "programming-basics", matchedConceptId: "prog-ref", category: "프로그래밍 기초" },
  { term: "스코프와 클로저", aliases: ["클로저", "Closure", "렉시컬 스코프", "Lexical Scope"], subjectId: "programming-basics", matchedConceptId: "prog-scope", category: "프로그래밍 기초" },
  { term: "이벤트 루프와 비동기", aliases: ["이벤트 루프", "Event Loop", "Microtask", "Macrotask", "Promise", "async/await"], subjectId: "programming-basics", matchedConceptId: "prog-async", category: "프로그래밍 기초" },

  // Spring & OOP
  { term: "캡슐화와 다형성", aliases: ["캡슐화", "다형성", "Encapsulation", "Polymorphism", "OCP"], subjectId: "spring-oop", matchedConceptId: "oop-polymorphism", category: "Spring · 객체지향" },
  { term: "의존성 주입(DI)과 IoC", aliases: ["의존성 주입", "Dependency Injection", "IoC", "제어의 역전", "생성자 주입"], subjectId: "spring-oop", matchedConceptId: "spring-di", category: "Spring · 객체지향" },
  { term: "Spring @Transactional", aliases: ["@Transactional", "AOP 프록시", "Self-Invocation", "선언적 트랜잭션"], subjectId: "spring-oop", matchedConceptId: "spring-tx", category: "Spring · 객체지향" },
];
