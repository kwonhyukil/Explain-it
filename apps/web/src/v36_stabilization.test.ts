import { beforeEach, describe, expect, it, vi } from "vitest";
import { areAttemptsScoreComparable } from "./features/evaluationSource";
import {
  clearPendingIndexDelete,
  deleteMaterialIndexOnServer,
  evaluateWithLocalAI,
  readPendingIndexDeletes,
  recordPendingIndexDelete,
  resolveMatchingLocalContract,
  retryPendingIndexDeletes,
  writeLocalAiSettings,
} from "./services/LocalAIService";
import {
  countConsecutiveLiveRetries,
  createLearningService,
} from "./services/learningService";
import { evaluatePolicy } from "./services/PolicyEngine";
import { clearWorkspaceState, readWorkspaceState, workspaceService } from "./services/workspaceService";
import { clearState, readState, writeState } from "./storage";
import { createSession, initialState } from "./scenarioEngine";
import type { Attempt, LearningSession, LocalEvaluationContract } from "./types";

function makeMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (i: number) => [...map.keys()][i] ?? null,
    removeItem: (key: string) => {
      map.delete(key);
    },
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

function makeContract(
  overrides: Partial<LocalEvaluationContract> = {},
): LocalEvaluationContract {
  return {
    contractId: "local-contract-reducer",
    version: 1,
    conceptId: "langgraph-reducer",
    subjectId: "ai-agent",
    questionId: "q-reducer-explain-1",
    questionText: "LangGraph에서 여러 Node가 동일한 State를 업데이트할 때 Reducer가 필요한 이유를 설명해 주세요.",
    phase: "EXPLAIN",
    rubricId: "local-rubric-reducer",
    rubricVersion: "LOCAL-R1",
    rubricScope: "full_explanation",
    criteria: [
      {
        id: "LC-1",
        keyword: "병렬 상태 병합",
        description: "여러 노드의 State 업데이트를 충돌 없이 병합한다.",
        weight: 60,
        required: true,
        evidenceIds: ["doc-1-p1-c1"],
      },
      {
        id: "LC-2",
        keyword: "덮어쓰기 방지",
        description: "기본 덮어쓰기 동작과의 차이를 설명한다.",
        weight: 40,
        required: false,
        evidenceIds: ["doc-1-p1-c1"],
      },
    ],
    evidenceSnapshotIds: ["doc-1-p1-c1"],
    documentVersions: [{ documentId: "doc-1", version: 1, contentHash: "hash-1" }],
    trustLevel: "user_reviewed_material",
    contentHash: "contract-hash-1",
    createdAt: "2026-12-07T01:00:00Z",
    ...overrides,
  };
}

function makeLocalAttempt(overrides: Partial<Attempt> = {}): Attempt {
  return {
    id: "att-1",
    conceptId: "acid",
    stepIndex: 0,
    phase: "EXPLAIN",
    questionId: "acid-explain-Q1",
    rubricId: "acid-explain",
    rubricScope: "full_explanation",
    question: "ACID를 설명하세요.",
    answer: "원자성은 전부 성공하거나 실패 시 취소되는 성질입니다.",
    selfScore: 60,
    evaluatedAnswer: "원자성은 전부 성공하거나 실패 시 취소되는 성질입니다.",
    isSampleAnswer: false,
    usedSampleAnswer: false,
    evaluationSource: "local_ai_user",
    verificationStatus: "verified_local_ai",
    assisted: false,
    submittedAt: "2026-12-07T01:00:00Z",
    provider: "ollama",
    modelName: "qwen3:4b-instruct-2507-q4_K_M",
    modelDigest: "sha256:digest-a",
    contractId: "static:acid:acid-explain-Q1",
    contractVersion: 1,
    policyVersion: "policy-v3.6",
    userEvaluation: {
      id: "ev-1",
      origin: "live",
      decision: "RETRY",
      phase: "EXPLAIN",
      rubricId: "acid-explain",
      rubricScope: "full_explanation",
      rubricVersion: "DEMO-R2",
      maxScore: 10,
      scorePercent: 50,
      total: 5,
      passed: false,
      judgments: [
        {
          code: "ACID-R1",
          criterionId: "ACID-R1",
          title: "트랜잭션",
          verdict: "MATCH",
          score: 2,
          reason: "좋음",
          evidence: [],
        },
        {
          code: "ACID-R2",
          criterionId: "ACID-R2",
          title: "원자성",
          verdict: "MISSING",
          score: 0,
          reason: "누락",
          evidence: [],
        },
      ],
      summary: "보충 필요",
      nextAction: "REVISE",
      citations: [],
    },
    evaluation: null,
    ...overrides,
  };
}

describe("v3.6 Phase 0 stabilization (P0-01, P0-02, P0-03, P1-03, P1-05)", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", makeMemoryStorage());
    clearState();
    clearWorkspaceState();
    clearPendingIndexDelete("doc-1");
  });

  it("P0-01: resolveMatchingLocalContract never falls back to contracts[0] across scope/phase mismatch", () => {
    const explainContract = makeContract({
      phase: "EXPLAIN",
      rubricScope: "full_explanation",
    });

    // Exact match on EXPLAIN full_explanation
    expect(
      resolveMatchingLocalContract([explainContract], {
        conceptId: "langgraph-reducer",
        phase: "EXPLAIN",
        rubricScope: "full_explanation",
      })?.contractId,
    ).toBe("local-contract-reducer");

    // Compatible REVISE on same full_explanation scope
    expect(
      resolveMatchingLocalContract([explainContract], {
        conceptId: "langgraph-reducer",
        phase: "REVISE",
        rubricScope: "full_explanation",
      })?.contractId,
    ).toBe("local-contract-reducer");

    // TRANSFER scope MUST NOT fall back to EXPLAIN contracts[0]
    expect(
      resolveMatchingLocalContract([explainContract], {
        conceptId: "langgraph-reducer",
        phase: "TRANSFER",
        rubricScope: "transfer",
      }),
    ).toBeNull();

    // quick_check scope MUST NOT fall back to full_explanation contracts[0]
    expect(
      resolveMatchingLocalContract([explainContract], {
        conceptId: "langgraph-reducer",
        phase: "EXPLAIN",
        rubricScope: "quick_check",
      }),
    ).toBeNull();
  });

  it("P0-01: learningService blocks Local AI evaluation when no matching contract exists for step scope", async () => {
    const explainOnlyContract = makeContract({
      phase: "EXPLAIN",
      rubricScope: "full_explanation",
    });
    const session = createSession(
      "misconception",
      "langgraph-reducer",
      "free",
      "quick_check",
    );
    const st = initialState();
    st.sessions = [session];
    st.activeSessionId = session.id;
    writeState(st);
    writeLocalAiSettings({
      selectedChatModel: "qwen3:4b-instruct-2507-q4_K_M",
      selectedEmbedModel: "bge-m3:latest",
      useReranker: true,
      numCtx: 4096,
      maxOutputTokens: 1024,
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("/api/v1/contracts")) {
          return new Response(
            JSON.stringify({ contracts: [explainOnlyContract] }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        throw new Error(`Unexpected fetch to ${url}`);
      }),
    );

    const svc = createLearningService(() => "local_ai");
    await expect(
      svc.submitAnswer(
        session.id,
        "여러 노드가 같은 State를 동시에 갱신할 때 Reducer가 값을 병합합니다.",
        70,
      ),
    ).rejects.toThrow(/일치하는 확정된 평가 계약이 없습니다/);
  });

  it("P0-03: deleteMaterialIndexOnServer checks HTTP status, tracks pending queue, and blocks deleted docs from Local AI eval", async () => {
    const failFetch = vi.fn(
      async () => new Response(JSON.stringify({ detail: "SQLite busy" }), { status: 500 }),
    );
    const failRes = await deleteMaterialIndexOnServer("doc-1", failFetch as unknown as typeof fetch);
    expect(failRes.ok).toBe(false);
    expect(failRes.status).toBe(500);

    recordPendingIndexDelete("doc-1", failRes.error ?? "fail", "LangGraph 노트");
    expect(readPendingIndexDeletes()).toHaveLength(1);

    const contract = makeContract({
      documentVersions: [{ documentId: "doc-1", version: 1, contentHash: "hash-1" }],
    });
    await expect(
      evaluateWithLocalAI({
        conceptId: "langgraph-reducer",
        phase: "EXPLAIN",
        answer: "여러 노드가 동시에 상태를 업데이트할 때 Reducer로 병합합니다.",
        selfScore: 70,
        attemptCount: 1,
        modelName: "qwen3:4b",
        confirmedContract: contract,
      }),
    ).rejects.toThrow(/삭제된 학습자료의 서버 동기화가 완료되지 않아/);

    // Retry succeeds and clears pending queue
    const okFetch = vi.fn(
      async () => new Response(JSON.stringify({ document_id: "doc-1", deleted: true }), { status: 200 }),
    );
    const retryRes = await retryPendingIndexDeletes(okFetch as unknown as typeof fetch);
    expect(retryRes.syncedIds).toEqual(["doc-1"]);
    expect(retryRes.remaining).toHaveLength(0);
  });

  it("P1-03: isolates retry counts by model/contract and blocks comparison across modelDigest or policyVersion", () => {
    const a1 = makeLocalAttempt({
      id: "att-1",
      modelName: "qwen2.5:3b",
      modelDigest: "sha256:d1",
      contractId: "c1",
      contractVersion: 1,
      policyVersion: "policy-v3.5",
      submittedAt: "2026-12-07T01:00:00Z",
    });
    a1.evaluation = a1.userEvaluation;
    const a2 = makeLocalAttempt({
      id: "att-2",
      modelName: "qwen2.5:3b",
      modelDigest: "sha256:d1",
      contractId: "c1",
      contractVersion: 1,
      policyVersion: "policy-v3.5",
      submittedAt: "2026-12-07T01:05:00Z",
    });
    a2.evaluation = a2.userEvaluation;

    const session: LearningSession = {
      ...createSession("misconception", "acid", "free", "deep"),
      attempts: [a1, a2],
    };

    // Same model & contract -> 2 retries
    expect(
      countConsecutiveLiveRetries([session], "acid", "full_explanation", {
        evaluationSource: "local_ai_user",
        provider: "ollama",
        modelName: "qwen2.5:3b",
        contractId: "c1",
        contractVersion: 1,
      }),
    ).toBe(2);

    // Different model -> 0 retries!
    expect(
      countConsecutiveLiveRetries([session], "acid", "full_explanation", {
        evaluationSource: "local_ai_user",
        provider: "ollama",
        modelName: "qwen3:4b",
        contractId: "c1",
        contractVersion: 1,
      }),
    ).toBe(0);

    // Different contract version -> 0 retries!
    expect(
      countConsecutiveLiveRetries([session], "acid", "full_explanation", {
        evaluationSource: "local_ai_user",
        provider: "ollama",
        modelName: "qwen2.5:3b",
        contractId: "c1",
        contractVersion: 2,
      }),
    ).toBe(0);

    // Different modelDigest -> NOT comparable
    const diffDigest = makeLocalAttempt({
      id: "att-3",
      modelName: "qwen2.5:3b",
      modelDigest: "sha256:d2",
      contractId: "c1",
      contractVersion: 1,
      policyVersion: "policy-v3.5",
    });
    diffDigest.evaluation = diffDigest.userEvaluation;
    expect(areAttemptsScoreComparable(a1, diffDigest, "acid", "acid")).toBe(false);

    // Different policyVersion -> NOT comparable
    const diffPolicy = makeLocalAttempt({
      id: "att-4",
      modelName: "qwen2.5:3b",
      modelDigest: "sha256:d1",
      contractId: "c1",
      contractVersion: 1,
      policyVersion: "policy-v3.6",
    });
    diffPolicy.evaluation = diffPolicy.userEvaluation;
    expect(areAttemptsScoreComparable(a1, diffPolicy, "acid", "acid")).toBe(false);

    // Matching all fields -> comparable
    expect(areAttemptsScoreComparable(a1, a2, "acid", "acid")).toBe(true);
  });

  it("P0-02: TS PolicyEngine rules parity check (short answer < 15 -> HOLD, misconception overrides unsupportedClaim -> RETRY)", () => {
    const rubric = {
      rubricId: "test-rubric",
      scope: "full_explanation" as const,
      version: "R1",
      approvedSources: [{ id: "S1", page: "1쪽", text: "근거" }],
      rubricItems: [
        { id: "C1", keyword: "핵심1", weight: 60, required: true, evidenceIds: ["S1"] },
        { id: "C2", keyword: "핵심2", weight: 40, required: false, evidenceIds: ["S1"] },
      ],
    };

    // Short answer (< 15 chars, e.g. eval-edge-08 "인덱스 좋아요.") => HOLD
    const shortRes = evaluatePolicy({
      candidate: {
        rubricResults: [
          { rubricId: "C1", status: "MISSING", evidenceId: null, detail: "짧음" },
          { rubricId: "C2", status: "MISSING", evidenceId: null, detail: "짧음" },
        ],
        hasUnsupportedClaim: false,
        evidenceConflict: false,
        hintForNextStep: "보완",
      },
      rubric,
      answerLength: 8,
      selfScore: null,
      phase: "EXPLAIN",
      attemptCount: 1,
    });
    expect(shortRes.decision).toBe("HOLD");
    expect(shortRes.passed).toBeNull();

    // Misconception + hasUnsupportedClaim => RETRY (not HOLD)
    const miscRes = evaluatePolicy({
      candidate: {
        rubricResults: [
          { rubricId: "C1", status: "MISCONCEPTION", evidenceId: null, detail: "오개념" },
          { rubricId: "C2", status: "MATCHED", evidenceId: "S1", detail: "일치" },
        ],
        hasUnsupportedClaim: true,
        evidenceConflict: false,
        hintForNextStep: "교정",
      },
      rubric,
      answerLength: 40,
      selfScore: null,
      phase: "EXPLAIN",
      attemptCount: 1,
    });
    expect(miscRes.decision).toBe("RETRY");
  });

  it("P1-05: locked workspace mutations preserve concurrent subject, concept, and plan additions", async () => {
    const [r1, r2] = await Promise.all([
      workspaceService.createSubjectLocked({ name: "운영체제", description: "OS" }),
      workspaceService.createSubjectLocked({ name: "컴퓨터네트워크", description: "NET" }),
    ]);
    const ws = readWorkspaceState();
    expect(ws.customSubjects.map((s) => s.id)).toContain(r1.subject.id);
    expect(ws.customSubjects.map((s) => s.id)).toContain(r2.subject.id);

    await Promise.all([
      workspaceService.createConceptLocked({ subjectId: r1.subject.id, title: "교착 상태" }),
      workspaceService.createConceptLocked({ subjectId: r2.subject.id, title: "TCP 3-Way Handshake" }),
    ]);
    const ws2 = readWorkspaceState();
    expect(ws2.customConcepts.map((c) => c.title)).toContain("교착 상태");
    expect(ws2.customConcepts.map((c) => c.title)).toContain("TCP 3-Way Handshake");

    // Verify storage state remains valid
    expect(readState().version).toBe(5);
  });
});
