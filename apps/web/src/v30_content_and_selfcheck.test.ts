import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  expandedConcepts,
  expandedEvidenceRecords,
  expandedQuestions,
  expandedRubrics,
} from "./data/expandedContent";
import { isLiveConceptSupported } from "./data/liveRubrics";
import { masterySummary } from "./features/achievements";
import { progressFor, summaryMetrics } from "./features/analytics";
import {
  getAttemptSource,
  getEffectiveEvaluation,
} from "./features/evaluationSource";
import {
  advance,
  createSession,
  currentStep,
  submit,
  updateAttemptSelfCheck,
} from "./scenarioEngine";
import { createLearningService } from "./services/learningService";
import { clearState } from "./storage";
import {
  clearWorkspaceState,
  getAllConcepts,
  workspaceService,
} from "./services/workspaceService";

describe("v3.0 콘텐츠 확장(AI Agent·LangGraph 22종 + 프로그래밍 + Spring) 및 자기점검 격리 검증", () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
    });
    clearState();
    clearWorkspaceState();
  });

  it("신규 AI Agent·LangGraph 22종, 프로그래밍 기초 3종, Spring·객체지향 3종이 루브릭 가중치 100·공식 근거·질문 계약을 충족하며 Live AI 지원 여부를 과장하지 않는다", () => {
    const aiAgentConcepts = expandedConcepts.filter(
      (c) => c.subjectId === "ai-agent",
    );
    expect(aiAgentConcepts).toHaveLength(22);

    const requiredAiTerms = [
      "AI Agent", "Agentic System", "PDA Loop", "ReAct", "Workflow",
      "State", "Node", "Edge", "Fan-out", "Fan-in", "Super-step",
      "Reducer", "Conditional Edge", "Command", "Checkpointer",
      "Interrupt", "Human-in-the-loop", "Subgraph", "Multi-Agent System",
      "Tool Calling", "RAG", "MCP",
    ];
    for (const term of requiredAiTerms) {
      expect(aiAgentConcepts.some((c) => c.title === term)).toBe(true);
    }

    // 모든 확장 개념의 루브릭 가중치 합 100, 질문·근거 연결, Live AI 미지원 명시 확인
    for (const concept of expandedConcepts) {
      const rubric = expandedRubrics[concept.id];
      expect(rubric).toBeDefined();
      expect(
        rubric.criteria.reduce((sum, c) => sum + (c.weight ?? 0), 0),
      ).toBe(100);
      expect(expandedEvidenceRecords[`ref-${concept.id}`]).toBeDefined();
      expect(
        expandedQuestions.filter((q) => q.conceptId === concept.id).length,
      ).toBe(3);
      expect(isLiveConceptSupported(concept.id)).toBe(false);
    }
  });

  it("신규 및 사용자 등록 개념은 Live 모드에서도 외부 AI API를 호출하지 않고 자기점검으로 안전하게 격리된다", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    const { concept } = workspaceService.createConcept({
      subjectId: "ai-agent",
      title: "커스텀 메모리 정책",
      explainQuestion: "단기 메모리와 장기 메모리의 차이를 설명해 주세요.",
    });

    const liveService = createLearningService(() => "live");
    let session = await liveService.startSession(
      "misconception",
      concept.id,
      "free",
      "deep",
      undefined,
      undefined,
      {
        subjectId: "ai-agent",
        subjectTitleSnapshot: "AI Agent 및 LangGraph",
        conceptTitleSnapshot: concept.title,
        customQuestionText: concept.explainQuestion,
        sessionEvaluationMode: "self_check",
      },
    );

    session = await liveService.submitAnswer(
      session.id,
      "단기 메모리는 thread_id 스냅샷 기반이고 장기 메모리는 세션을 넘어 유지됩니다.",
      80,
    );

    // 외부 AI fetch 호출 0건!
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(getAttemptSource(session.attempts[0])).toBe("self_check");
    expect(getEffectiveEvaluation(session.attempts[0])).toBeNull();
    expect(session.attempts[0].userEvaluation).toBeNull();
    expect(session.learningVerificationStatus).toBe("self_checked");

    // 실제 AI 평균 및 정복률에 절대 합산되지 않고 자기점검 수로만 분리 집계됨
    const allConcepts = getAllConcepts();
    expect(summaryMetrics([session], "live").liveAvg).toBeNull();
    expect(summaryMetrics([session], "all").selfCheckCount).toBe(1);
    const mastery = masterySummary([session], allConcepts);
    expect(mastery.liveMasteredCount).toBe(0);
    expect(mastery.selfCheckedCount).toBe(1);

    const prog = progressFor([session], "all", allConcepts).find(
      (p) => p.conceptId === concept.id,
    )!;
    expect(prog.status).toBe("자기점검");
    expect(prog.mastery).toBeNull();
  });

  it("확장 개념(Fan-out)의 자기설명 → 자기점검(보완 필요) → 재설명 → 응용 전체 여정이 무비용으로 완주된다", () => {
    let session = createSession("misconception", "lg-fan-out", "free", "deep");
    expect(currentStep(session)?.phase).toBe("EXPLAIN");
    expect(currentStep(session)?.question).toContain("Fan-out");

    // 1. EXPLAIN 제출
    session = submit(
      session,
      "Fan-out은 여러 병렬 분기를 실행하는 패턴입니다.",
      70,
    );
    expect(session.status).toBe("SHOWING_RESULT");

    // 2. 자기점검에서 '다시 확인 필요' 체크 -> REVISE 단계로 분기
    session = updateAttemptSelfCheck(
      session,
      session.attempts[0].id,
      session.attempts[0].selfCheckItems!.map((item, idx) =>
        idx === 1 ? { ...item, status: "needs_review" } : { ...item, status: "understood" },
      ),
    );
    session = advance(session);
    expect(currentStep(session)?.phase).toBe("REVISE");

    // 3. REVISE 제출 -> 자기점검 완료 후 TRANSFER로 이동
    session = submit(
      session,
      "고정 분기는 정적 Edge, 런타임 목록 크기가 가변이면 Send API로 동적 Fan-out을 구성합니다.",
      85,
    );
    const reviseAttempt = session.attempts[session.attempts.length - 1];
    session = updateAttemptSelfCheck(
      session,
      reviseAttempt.id,
      reviseAttempt.selfCheckItems!.map((item) => ({
        ...item,
        status: "understood",
      })),
    );
    session = advance(session);
    expect(currentStep(session)?.phase).toBe("TRANSFER");
    expect(currentStep(session)?.question).toContain("PDF");

    // 4. TRANSFER 제출 -> 자기점검 완료 후 종료
    session = submit(
      session,
      "PDF 섹션 수가 문서마다 달라지므로 Send API로 섹션별 요약 노드를 병렬 실행합니다.",
      90,
    );
    const transferAttempt = session.attempts[session.attempts.length - 1];
    session = updateAttemptSelfCheck(
      session,
      transferAttempt.id,
      transferAttempt.selfCheckItems!.map((item) => ({
        ...item,
        status: "understood",
      })),
    );
    session = advance(session);
    expect(session.status).toBe("COMPLETED");
    expect(session.learningVerificationStatus).toBe("self_checked");
  });
});
