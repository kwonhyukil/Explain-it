import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { progressFor, recurringWeaknesses, summaryMetrics } from "./features/analytics";
import {
  areAttemptsScoreComparable,
  attemptMatchesFilter,
  getAttemptSource,
  getSessionSourceSummary,
  sessionMatchesFilter,
} from "./features/evaluationSource";
import { buildReviewRecommendations } from "./features/review";
import { createLearningService } from "./services/learningService";
import { evaluateWithLocalAI, LocalAIError, writeLocalAiSettings } from "./services/LocalAIService";
import { readState, writeState } from "./storage";
import { createSession } from "./scenarioEngine";
import type { Attempt, LearningSession, LiveEvaluation, LocalEvaluationContract, WorkflowEvent } from "./types";

function installLocalStorageMock() {
  const store = new Map<string, string>();
  const mock: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return [...store.keys()][index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  vi.stubGlobal("localStorage", mock);
  return mock;
}

function makeLiveEval(
  id: string,
  total: number,
  passed: boolean | null,
  verdict: "MATCH" | "MISSING" | "MISCONCEPTION" | "HOLD" = "MATCH",
): LiveEvaluation {
  return {
    id,
    origin: "live",
    phase: "EXPLAIN",
    rubricId: "acid-explain-v1",
    rubricScope: "full_explanation",
    rubricVersion: "ACID-V1",
    maxScore: 10,
    scorePercent: total * 10,
    total,
    passed,
    decision: passed === null ? "HOLD" : passed ? "PASS" : "RETRY",
    citations: [{ sourceId: "acid-s1", page: "p.1", excerpt: "원자성은 All or Nothing" }],
    judgments: [
      {
        code: "ACID-R1",
        criterionId: "ACID-R1",
        title: "트랜잭션 정의",
        verdict,
        score: verdict === "MATCH" ? 2 : verdict === "HOLD" ? null : 0,
        maxScore: 2,
        reason: "근거 확인",
        evidence: [],
      },
    ],
    summary: "테스트 요약",
    nextAction: passed ? "CONTINUE" : "REVISE",
  };
}

function makeAttempt(overrides: Partial<Attempt>): Attempt {
  const ev = overrides.userEvaluation ?? makeLiveEval("ev-1", 8, true);
  return {
    id: overrides.id ?? "att-1",
    conceptId: overrides.conceptId ?? "acid",
    stepIndex: 0,
    phase: "EXPLAIN",
    rubricId: "acid-explain-v1",
    rubricScope: "full_explanation",
    question: "ACID를 설명하세요",
    answer: "원자성은 전부 성공하거나 전부 취소됩니다.",
    selfScore: 80,
    evaluatedAnswer: "원자성은 전부 성공하거나 전부 취소됩니다.",
    isSampleAnswer: false,
    usedSampleAnswer: false,
    evaluationSource: "local_ai_user",
    verificationStatus: "verified_local_ai",
    assisted: false,
    submittedAt: "2026-12-06T10:00:00.000Z",
    provider: "ollama",
    modelName: "qwen2.5:3b",
    contractId: "acid-explain-v1",
    contractVersion: 1,
    userEvaluation: ev,
    evaluation: ev,
    ...overrides,
  };
}

describe("v3.5 Local AI & RAG Frontend Integration Tests (AI-09, AI-10, CT-07)", () => {
  beforeEach(() => {
    installLocalStorageMock();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("AI-09: Local AI failure NEVER falls back to Gemini (/api/v1/evaluate) or assigns fake score", async () => {
    const calledUrls: string[] = [];
    const failingFetch = vi.fn(async (input: RequestInfo | URL) => {
      calledUrls.push(String(input));
      throw new TypeError("ECONNREFUSED");
    }) as unknown as typeof fetch;

    await expect(
      evaluateWithLocalAI({
        conceptId: "acid",
        phase: "EXPLAIN",
        answer: "트랜잭션 원자성은 전부 반영되거나 전부 롤백되는 성질입니다.",
        selfScore: 70,
        attemptCount: 1,
        modelName: "qwen2.5:3b",
        fetchImpl: failingFetch,
      }),
    ).rejects.toThrow(LocalAIError);

    expect(calledUrls).toEqual(["/api/v1/local/evaluate"]);
    expect(calledUrls.some((u) => u.includes("/api/v1/evaluate"))).toBe(false);
  });

  it("evaluateWithLocalAI feeds Ollama candidates through deterministic PolicyEngine", async () => {
    const mockFetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          runId: "run-123",
          provider: "ollama",
          contractSource: "user_reviewed_material",
          contractId: "local-contract-1",
          contractVersion: 1,
          evidenceSnapshotId: "snap-1",
          retrievalMode: "hybrid_only",
          rubricId: "local-contract-1",
          rubricVersion: "LOCAL-V1",
          rubricScope: "full_explanation",
          approvedSources: [
            { id: "chk-1", page: "p.1", text: "Super-step commits state atomically." },
          ],
          rubricItems: [
            { id: "LC-1", keyword: "Super-step 정의", weight: 60, required: true, evidenceIds: ["chk-1"] },
            { id: "LC-2", keyword: "원자적 커밋", weight: 40, required: false, evidenceIds: ["chk-1"] },
          ],
          candidate: {
            rubricResults: [
              { rubricId: "LC-1", status: "MATCHED", evidenceId: "chk-1", detail: "핵심 정의 포함" },
              { rubricId: "LC-2", status: "MATCHED", evidenceId: "chk-1", detail: "원자적 반영 설명" },
            ],
            hasUnsupportedClaim: false,
            evidenceConflict: false,
            hintForNextStep: "",
          },
          providerMetrics: { modelName: "qwen2.5:3b", modelDigest: "sha256:abc" },
          events: [
            { runId: "run-123", sequence: 1, stage: "validate_request", stageLabel: "요청 검증", status: "completed" },
          ],
          holdForcedReason: null,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }) as unknown as typeof fetch;

    const contract: LocalEvaluationContract = {
      contractId: "local-contract-1",
      version: 1,
      conceptId: "custom-superstep",
      subjectId: "ai-agent",
      questionId: "q-1",
      questionText: "Super-step이란 무엇인가요?",
      phase: "EXPLAIN",
      rubricId: "local-contract-1",
      rubricVersion: "LOCAL-V1",
      rubricScope: "full_explanation",
      criteria: [
        { id: "LC-1", keyword: "Super-step 정의", description: "설명", weight: 60, required: true, evidenceIds: ["chk-1"] },
        { id: "LC-2", keyword: "원자적 커밋", description: "설명", weight: 40, required: false, evidenceIds: ["chk-1"] },
      ],
      evidenceSnapshotIds: ["chk-1"],
      documentVersions: [{ documentId: "doc-1", version: 1, contentHash: "h1" }],
      trustLevel: "user_reviewed_material",
      contentHash: "ch1",
      createdAt: "2026-12-06T10:00:00.000Z",
    };

    const result = await evaluateWithLocalAI({
      conceptId: "custom-superstep",
      phase: "EXPLAIN",
      answer: "Super-step은 LangGraph에서 노드 실행 결과를 원자적으로 커밋하는 단위입니다.",
      selfScore: 80,
      attemptCount: 1,
      modelName: "qwen2.5:3b",
      confirmedContract: contract,
      fetchImpl: mockFetch,
    });

    expect(result.evaluation.origin).toBe("live");
    expect(result.evaluation.decision).toBe("PASS");
    expect(result.evaluation.passed).toBe(true);
    expect(result.evaluation.total).toBe(10);
    expect(result.retrievalMode).toBe("hybrid_only");
    expect(result.contractSource).toBe("user_reviewed_material");
    expect(result.modelName).toBe("qwen2.5:3b");
    expect(result.events).toHaveLength(1);
  });

  it("CT-07: blocks score comparison across different models, providers, and contract versions", () => {
    const a3b = makeAttempt({
      id: "att-3b",
      provider: "ollama",
      modelName: "qwen2.5:3b",
      contractId: "acid-explain-v1",
      contractVersion: 1,
    });
    const a3bSame = makeAttempt({
      id: "att-3b-2",
      provider: "ollama",
      modelName: "qwen2.5:3b",
      contractId: "acid-explain-v1",
      contractVersion: 1,
    });
    const a7b = makeAttempt({
      id: "att-7b",
      provider: "ollama",
      modelName: "qwen2.5:7b",
      contractId: "acid-explain-v1",
      contractVersion: 1,
    });
    const aContractV2 = makeAttempt({
      id: "att-v2",
      provider: "ollama",
      modelName: "qwen2.5:3b",
      contractId: "acid-explain-v1",
      contractVersion: 2,
    });
    const aGemini = makeAttempt({
      id: "att-gemini",
      evaluationSource: "live_user",
      verificationStatus: "verified_live",
      provider: "gemini",
      modelName: "gemini-2.5-flash",
      contractId: "acid-explain-v1",
      contractVersion: 1,
    });

    expect(areAttemptsScoreComparable(a3b, a3bSame, "acid", "acid")).toBe(true);
    expect(areAttemptsScoreComparable(a3b, a7b, "acid", "acid")).toBe(false);
    expect(areAttemptsScoreComparable(a3b, aContractV2, "acid", "acid")).toBe(false);
    expect(areAttemptsScoreComparable(a3b, aGemini, "acid", "acid")).toBe(false);
  });

  it("AI-10: strictly separates Mock, Local AI (Ollama), and Live AI (Gemini) across analytics, filters, and review", () => {
    const localAttempt = makeAttempt({
      id: "att-local",
      conceptId: "custom-rag-concept",
      evaluationSource: "local_ai_user",
      verificationStatus: "verified_local_ai",
      provider: "ollama",
      modelName: "qwen2.5:3b",
      userEvaluation: makeLiveEval("ev-local", 4, false, "MISCONCEPTION"),
      evaluation: makeLiveEval("ev-local", 4, false, "MISCONCEPTION"),
    });
    const geminiAttempt = makeAttempt({
      id: "att-gemini",
      conceptId: "acid",
      evaluationSource: "live_user",
      verificationStatus: "verified_live",
      provider: "gemini",
      modelName: "gemini-2.5-flash",
      userEvaluation: makeLiveEval("ev-gem", 10, true, "MATCH"),
      evaluation: makeLiveEval("ev-gem", 10, true, "MATCH"),
    });

    const localSession: LearningSession = {
      ...createSession("misconception", "custom-rag-concept", "free", "deep", undefined, undefined, {
        sessionEvaluationMode: "self_check",
      }),
      id: "sess-local",
      attempts: [localAttempt],
    };
    const geminiSession: LearningSession = {
      ...createSession("misconception", "acid", "guided", "deep"),
      id: "sess-gemini",
      attempts: [geminiAttempt],
    };

    expect(getAttemptSource(localAttempt)).toBe("local_ai_user");
    expect(getSessionSourceSummary(localSession)).toBe("local_ai_only");
    expect(sessionMatchesFilter(localSession, "local_ai")).toBe(true);
    expect(sessionMatchesFilter(localSession, "live")).toBe(false);
    expect(sessionMatchesFilter(localSession, "mock")).toBe(false);
    expect(attemptMatchesFilter(localSession, localAttempt, "local_ai")).toBe(true);
    expect(attemptMatchesFilter(localSession, localAttempt, "live")).toBe(false);

    const sessions = [localSession, geminiSession];

    // Analytics metrics strictly separate Local AI avg (40%) from Gemini Live avg (100%)
    const metricsAll = summaryMetrics(sessions, "all");
    expect(metricsAll.liveAvg).toBe(100);
    expect(metricsAll.localAiAvg).toBe(40);
    expect(metricsAll.liveAttemptCount).toBe(1);
    expect(metricsAll.localAiAttemptCount).toBe(1);

    const metricsLocal = summaryMetrics(sessions, "local_ai");
    expect(metricsLocal.avg).toBe(40);
    expect(metricsLocal.liveAttemptCount).toBe(0);
    expect(metricsLocal.localAiAttemptCount).toBe(1);

    const weaknessesLocal = recurringWeaknesses(sessions, "local_ai");
    expect(weaknessesLocal).toHaveLength(1);
    expect(weaknessesLocal[0].basis).toBe("local_ai");
    expect(weaknessesLocal[0].conceptId).toBe("custom-rag-concept");

    const progLocal = progressFor(sessions, "local_ai", [
      { id: "acid", code: "AC", title: "ACID", course: "DB", description: "", accent: "violet" },
      { id: "custom-rag-concept", code: "RG", title: "RAG", course: "AI", description: "", accent: "teal" },
    ]);
    expect(progLocal.find((p) => p.conceptId === "acid")?.source).toBe("none");
    expect(progLocal.find((p) => p.conceptId === "custom-rag-concept")?.source).toBe("local_ai");

    // Review recommendations include user-material concept evaluated by Local AI without leaking into Gemini filter
    const localReviews = buildReviewRecommendations(sessions, new Date("2026-12-06T12:00:00Z"), "local_ai");
    expect(localReviews).toHaveLength(1);
    expect(localReviews[0].conceptId).toBe("custom-rag-concept");
    expect(localReviews[0].source).toBe("local_ai");
    expect(localReviews[0].reasonKind).toBe("MISCONCEPTION");

    const liveReviews = buildReviewRecommendations(sessions, new Date("2026-12-06T12:00:00Z"), "live");
    expect(liveReviews.every((r) => r.source === "live")).toBe(true);
    expect(liveReviews.some((r) => r.conceptId === "custom-rag-concept")).toBe(false);
  });

  it("learningService local_ai mode stores full provenance and emits workflow event hooks", async () => {
    writeLocalAiSettings({
      selectedChatModel: "qwen2.5:3b",
      selectedEmbedModel: "bge-m3",
      useReranker: false,
      numCtx: 4096,
      maxOutputTokens: 1024,
    });

    const session = createSession("misconception", "acid", "guided", "deep");
    const st = readState();
    st.sessions = [session];
    st.activeSessionId = session.id;
    writeState(st);

    const mockEvents: WorkflowEvent[] = [
      { runId: "run-hook", sequence: 1, stage: "validate_request", stageLabel: "요청 검증", status: "completed", summary: "ok" },
      { runId: "run-hook", sequence: 2, stage: "model_loading_and_extract", stageLabel: "로컬 LLM 후보 생성", status: "completed", summary: "ok" },
    ];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: RequestInfo | URL) => {
        const s = String(url);
        if (s.includes("/api/v1/local/evaluate")) {
          return new Response(
            JSON.stringify({
              runId: "run-hook",
              provider: "ollama",
              contractSource: "static_db",
              contractId: "acid-explain-v1",
              evidenceSnapshotId: "snap-acid",
              retrievalMode: "keyword_only",
              rubricId: "acid-explain-v1",
              rubricVersion: "ACID-V1",
              rubricScope: "full_explanation",
              approvedSources: [
                { id: "acid-s1", page: "p.1", text: "원자성은 All or Nothing" },
              ],
              rubricItems: [
                { id: "ACID-R1", keyword: "트랜잭션", weight: 20, required: false, evidenceIds: ["acid-s1"] },
                { id: "ACID-R2", keyword: "원자성", weight: 20, required: true, evidenceIds: ["acid-s1"] },
                { id: "ACID-R3", keyword: "일관성", weight: 20, required: true, evidenceIds: ["acid-s1"] },
                { id: "ACID-R4", keyword: "격리성", weight: 20, required: false, evidenceIds: ["acid-s1"] },
                { id: "ACID-R5", keyword: "지속성", weight: 20, required: false, evidenceIds: ["acid-s1"] },
              ],
              candidate: {
                rubricResults: [
                  { rubricId: "ACID-R1", status: "MATCHED", evidenceId: "acid-s1", detail: "트랜잭션 정의 정확" },
                  { rubricId: "ACID-R2", status: "MATCHED", evidenceId: "acid-s1", detail: "원자성 설명 정확" },
                  { rubricId: "ACID-R3", status: "MATCHED", evidenceId: "acid-s1", detail: "일관성 설명 정확" },
                  { rubricId: "ACID-R4", status: "MATCHED", evidenceId: "acid-s1", detail: "격리성 설명 정확" },
                  { rubricId: "ACID-R5", status: "MATCHED", evidenceId: "acid-s1", detail: "지속성 설명 정확" },
                ],
                hasUnsupportedClaim: false,
                evidenceConflict: false,
                hintForNextStep: "",
              },
              providerMetrics: { modelName: "qwen2.5:3b", modelDigest: "sha256:def" },
              events: mockEvents,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(JSON.stringify({ finished: true, cancelled: false, events: [] }), { status: 200 });
      }),
    );

    const started: string[] = [];
    const seenEvents: WorkflowEvent[] = [];
    const finished: string[] = [];

    const service = createLearningService(() => "local_ai", {
      onRunStarted: (id) => started.push(id),
      onEventsUpdated: (_id, evs) => seenEvents.push(...evs),
      onRunFinished: (id) => finished.push(id),
    });

    const updated = await service.submitAnswer(
      session.id,
      "트랜잭션은 하나의 논리적 작업 단위이며 원자성, 일관성, 격리성, 지속성을 보장합니다.",
      80,
    );

    expect(started).toHaveLength(1);
    expect(finished).toHaveLength(1);
    expect(seenEvents.length).toBeGreaterThanOrEqual(2);
    expect(updated.attempts).toHaveLength(1);

    const attempt = updated.attempts[0];
    expect(attempt.evaluationSource).toBe("local_ai_user");
    expect(attempt.verificationStatus).toBe("verified_local_ai");
    expect(attempt.provider).toBe("ollama");
    expect(attempt.modelName).toBe("qwen2.5:3b");
    expect(attempt.modelDigest).toBe("sha256:def");
    expect(attempt.retrievalMode).toBe("keyword_only");
    expect(attempt.userEvaluation?.passed).toBe(true);
    expect(attempt.userEvaluation?.total).toBe(10);
  });
});
