import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  __setMockPersistentBackendForTest,
  clearAllMaterialChunks,
  createInMemoryPersistentBackendForTest,
} from "./infrastructure/materialStore";
import {
  clearPendingIndexDelete,
  writeLocalAiSettings,
} from "./services/LocalAIService";
import { clearMaterialOperations } from "./services/materialOperationService";
import {
  prepareConceptContractWithAutoIndex,
  runPdfStudioUploadPipeline,
} from "./services/pdfStudioPipeline";
import { areAttemptsScoreComparable } from "./features/evaluationSource";
import { prepareConceptContract } from "./services/LocalAIService";
import { evaluatePolicy } from "./services/PolicyEngine";
import {
  clearWorkspaceState,
  getMaterialConcepts,
  getUserConcepts,
  getUserSubjects,
  readWorkspaceState,
} from "./services/workspaceService";
import { createSession, effectiveScenarioSteps, resolveNextTransition, submit } from "./scenarioEngine";

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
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
}

describe("Explain-It v4.0 PDF Studio Pipeline & User Workspace Isolation", () => {
  beforeEach(async () => {
    vi.stubGlobal("localStorage", createMemoryStorage());
    vi.stubGlobal("sessionStorage", createMemoryStorage());
    __setMockPersistentBackendForTest(createInMemoryPersistentBackendForTest());
    clearWorkspaceState();
    clearMaterialOperations();
    clearPendingIndexDelete("any");
    await clearAllMaterialChunks();
    writeLocalAiSettings({
      selectedChatModel: "qwen3:4b-instruct-2507-q4_K_M",
      selectedEmbedModel: "qwen3-embedding:0.6b",
      useReranker: false,
      numCtx: 4096,
      maxOutputTokens: 1024,
    });
  });

  it("blocks Gemini analysis without falling back and keeps a retryable material", async () => {
    let attempts = 0;
    const calls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push(url);
      const body = JSON.parse(String(init?.body));
      if (url.endsWith("/materials/index")) {
        expect(body.skip_embeddings).toBe(true);
        expect(body.embedding_model).toBeUndefined();
        return Response.json({ status: { index_status: "READY" }, chunk_ids: [] });
      }
      if (url.endsWith("/materials/blueprint")) {
        expect(body.ai_engine).toBe("gemini");
        expect(body.external_processing_confirmed).toBe(true);
        attempts += 1;
        return Response.json({ detail: "Gemini project not confirmed" }, { status: 503 });
      }
      throw new Error("Gemini should not probe the legacy AI service");
    });
    const input = {
      source: { kind: "text_paste" as const, title: "Synthetic lecture",
        text: "Sample study material describing atomic commit and rollback for a transaction." },
      geminiConsent: true as const,
      fetchImpl: fetchMock as unknown as typeof fetch,
    };
    await expect(runPdfStudioUploadPipeline(input)).rejects.toThrow("Gemini 서버 설정을 운영자에게 확인해 주세요. 별도 체험을 이용할 수 있어요.");
    const saved = readWorkspaceState().materials;
    expect(saved).toHaveLength(1);
    expect(getMaterialConcepts(saved[0].id, readWorkspaceState())).toHaveLength(0);
    await expect(runPdfStudioUploadPipeline(input)).rejects.toThrow("Gemini 서버 설정을 운영자에게 확인해 주세요. 별도 체험을 이용할 수 있어요.");
    expect(readWorkspaceState().materials).toHaveLength(1);
    expect(attempts).toBe(2);
    expect(calls).toHaveLength(4);
  });

  it("초기 상태에서는 사전 등록된 32개 기본 개념과 4과목을 일반 사용자 뷰(getUserSubjects/getUserConcepts)에 노출하지 않는다", () => {
    const ws = readWorkspaceState();
    expect(getUserSubjects(ws)).toHaveLength(0);
    expect(getUserConcepts(ws)).toHaveLength(0);
  });

  it("로컬 AI 정상 시 텍스트/PDF 업로드가 추출 → 색인 → Blueprint → 개념 생성 및 1번 개념 프리페치까지 원스텝으로 완료된다", async () => {
    const calls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.endsWith("/local/status")) {
        return new Response(
          JSON.stringify({
            ollama: {
              available: true,
              base_url: "http://127.0.0.1:11434",
              ollama_no_cloud_configured: true,
              installed_models: [
                { name: "qwen3:4b-instruct-2507-q4_K_M", model: "qwen3:4b-instruct-2507-q4_K_M" },
                { name: "qwen3-embedding:0.6b", model: "qwen3-embedding:0.6b" },
              ],
              running_models: [],
            },
            reranker: { enabled: false, available: false, model_name: "", device: "cpu", local_files_only: true },
            indexed_documents: 0,
            total_documents: 0,
            concurrency_limit: 1,
          }),
          { status: 200 },
        );
      }
      if (url.endsWith("/materials/index")) {
        return new Response(
          JSON.stringify({
            status: { document_id: "doc-1", index_status: "READY", total_chunks: 1, indexed_chunks: 1 },
            chunk_ids: ["c1"],
          }),
          { status: 200 },
        );
      }
      if (url.endsWith("/materials/blueprint")) {
        return new Response(
          JSON.stringify({
            blueprint: {
              documentId: "doc-1",
              inferredSubjectName: "운영체제",
              documentTitle: "교착 상태 핵심 노트",
              summaryOneLine: "교착 상태의 4가지 필요조건과 해결 기법을 정리합니다.",
              samplingStrategy: "full_document",
              includedChunkCount: 1,
              totalChunkCount: 1,
              totalPages: 1,
              modelName: "qwen3:4b-instruct-2507-q4_K_M",
              durationMs: 320,
              concepts: [
                {
                  order: 1,
                  title: "교착 상태의 4가지 필요조건",
                  learningGoal: "상호 배제, 점유와 대기, 비선점, 순환 대기를 설명할 수 있다.",
                  explainQuestion: "교착 상태가 발생하기 위한 4가지 필요조건을 설명해 보세요.",
                  sourcePages: [1],
                  anchorChunkIds: ["c1"],
                },
                {
                  order: 2,
                  title: "은행원 알고리즘과 안전 상태",
                  learningGoal: "안전 순서열 존재 여부를 시뮬레이션하는 원리를 설명할 수 있다.",
                  explainQuestion: "은행원 알고리즘이 안전 상태를 판별하는 방식을 설명해 보세요.",
                  sourcePages: [1],
                  anchorChunkIds: ["c1"],
                },
              ],
            },
          }),
          { status: 200 },
        );
      }
      if (url.endsWith("/materials/prepare-concept")) {
        return new Response(
          JSON.stringify({
            autoConfirmed: true,
            contract: null,
            groundingReport: {
              passed: true,
              questionAligned: true,
              requiredCriteriaPreserved: true,
              verifiedCriterionCount: 2,
              totalCriterionCount: 2,
              quoteCoverageThreshold: 0.55,
              lexicalSupportThreshold: 0.25,
              items: [],
              failureReasons: [],
              disclaimer: "ok",
            },
          }),
          { status: 200 },
        );
      }
      return new Response("not found", { status: 404 });
    });

    const stages: string[] = [];
    const res = await runPdfStudioUploadPipeline({
      source: {
        kind: "text_paste",
        title: "운영체제 데드락 노트",
        text: "교착 상태는 상호 배제, 점유와 대기, 비선점, 순환 대기 네 조건이 동시에 성립할 때 발생합니다. 은행원 알고리즘은 안전 순서열을 확인해 회피합니다.",
      },
      onProgress: (p) => stages.push(p.stage),
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    expect(res.usedLocalAi).toBe(true);
    expect(res.reusedExisting).toBe(false);
    expect(res.material.blueprintStatus).toBe("ready");
    expect(res.concepts).toHaveLength(2);
    expect(res.concepts[0].recommendedOrder).toBe(1);
    expect(stages).toEqual(["extract", "save_and_index", "blueprint", "ready"]);
    expect(calls.some((u) => u.endsWith("/materials/blueprint"))).toBe(true);
    // Non-blocking background prefetch fired for Concept #1
    await Promise.resolve();
    expect(calls.some((u) => u.endsWith("/materials/prepare-concept"))).toBe(true);

    const ws = readWorkspaceState();
    expect(getUserSubjects(ws).map((s) => s.name)).toContain("운영체제");
    expect(getMaterialConcepts(res.material.id, ws)).toHaveLength(2);

    // Uploading identical text again reuses existing material cleanly
    const dupRes = await runPdfStudioUploadPipeline({
      source: {
        kind: "text_paste",
        title: "운영체제 데드락 노트",
        text: "교착 상태는 상호 배제, 점유와 대기, 비선점, 순환 대기 네 조건이 동시에 성립할 때 발생합니다. 은행원 알고리즘은 안전 순서열을 확인해 회피합니다.",
      },
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(dupRes.reusedExisting).toBe(true);
    expect(dupRes.material.id).toBe(res.material.id);
  });

  it("로컬 AI 오프라인 시 AI 분석을 사칭하지 않고 규칙 기반 후보(fallback_rule)와 안내 메시지로 안전 전환한다", async () => {
    const offlineFetch = vi.fn(async () => {
      throw new Error("ECONNREFUSED");
    });

    const res = await runPdfStudioUploadPipeline({
      source: {
        kind: "text_paste",
        title: "네트워크 TCP 노트",
        text: "## 1. TCP 3-Way Handshake\nTCP는 SYN, SYN-ACK, ACK 세 단계로 연결을 수립합니다.\n\n## 2. 혼잡 제어\n슬로우 스타트와 혼잡 회피로 패킷 손실을 제어합니다.",
      },
      fetchImpl: offlineFetch as unknown as typeof fetch,
    });

    expect(res.usedLocalAi).toBe(false);
    expect(res.material.blueprintStatus).toBe("fallback_rule");
    expect(res.fallbackNotice).toContain("규칙 기반");
    expect(res.concepts.length).toBeGreaterThanOrEqual(1);
    expect(res.concepts[0].originType).toBe("pdf_rule_fallback");
  });

  it("사용자 PDF 개념의 로컬 AI 세션은 EXPLAIN -> REVISE -> COMPLETED 2단계 흐름으로 자연 완결되며 PDF 원문 라벨을 보존한다", () => {
    const session = createSession("misconception", "concept-pdf-dl1", "free", "deep", undefined, undefined, {
      subjectId: "subj-os",
      subjectTitleSnapshot: "운영체제",
      conceptTitleSnapshot: "교착 상태의 4가지 필요조건",
      materialId: "doc-os-1",
      materialTitleSnapshot: "운영체제 데드락 강의노트",
      customQuestionText: "교착 상태의 4가지 필요조건을 설명해 보세요.",
      sessionEvaluationMode: "live_ai",
    });

    const steps = effectiveScenarioSteps(session);
    expect(steps.map((s) => s.phase)).toEqual(["EXPLAIN", "REVISE"]);

    const pdfEval = evaluatePolicy({
      candidate: {
        rubricResults: [
          { rubricId: "C1", status: "MATCHED", evidenceId: "chunk-1", detail: "충족" },
          { rubricId: "C2", status: "MATCHED", evidenceId: "chunk-1", detail: "충족" },
        ],
        hasUnsupportedClaim: false,
        evidenceConflict: false,
        hintForNextStep: "",
      },
      rubric: {
        rubricId: "pdf-r1",
        scope: "full_explanation",
        version: "PDF-AI-V1",
        approvedSources: [{ id: "chunk-1", page: "p.1", text: "상호 배제, 점유와 대기, 비선점, 순환 대기" }],
        rubricItems: [
          { id: "C1", keyword: "상호 배제", weight: 50, required: true, evidenceIds: ["chunk-1"] },
          { id: "C2", keyword: "순환 대기", weight: 50, required: true, evidenceIds: ["chunk-1"] },
        ],
      },
      answerLength: 45,
      selfScore: 80,
      phase: "EXPLAIN",
      evidenceSourceLabel: "내 PDF 강의자료 원문",
      evidenceKind: "verified",
    });

    expect(pdfEval.judgments[0].evidence[0].source).toBe("내 PDF 강의자료 원문");
    expect(pdfEval.judgments[0].evidence[0].kind).toBe("verified");

    const afterPass = submit(
      session,
      "상호 배제, 점유와 대기, 비선점, 순환 대기 4가지 조건이 동시에 성립해야 데드락이 발생합니다.",
      80,
      pdfEval,
      {
        evaluationSource: "local_ai_user",
        provider: "ollama",
        contractId: "local-contract-1",
        contractVersion: 1,
        contractTrustLevel: "auto_verified_from_pdf",
      },
    );
    const transition = resolveNextTransition(afterPass);
    expect(transition.kind).toBe("COMPLETE");
  });

  it("P0-02 & P0-03: PolicyEngine은 원문 인용 유형(groundingKind)·studentQuote를 전달하고, v1↔v2 계약 버전 간 점수 비교를 차단한다", () => {
    const evalV1 = evaluatePolicy({
      candidate: {
        rubricResults: [
          {
            rubricId: "C1",
            status: "MATCHED",
            evidenceId: "chunk-1",
            detail: "충족",
            studentQuote: "상호 배제와 순환 대기가 필요합니다",
          },
          {
            rubricId: "C2",
            status: "MATCHED",
            evidenceId: "chunk-1",
            detail: "충족",
          },
        ],
        hasUnsupportedClaim: false,
        evidenceConflict: false,
        hintForNextStep: "",
      },
      rubric: {
        rubricId: "pdf-r1",
        scope: "full_explanation",
        version: "LOCAL-V1",
        approvedSources: [
          {
            id: "chunk-1",
            page: "1쪽",
            text: "상호 배제, 점유와 대기, 비선점, 순환 대기",
          },
        ],
        rubricItems: [
          {
            id: "C1",
            keyword: "4가지 조건",
            weight: 50,
            required: true,
            evidenceIds: ["chunk-1"],
            groundingKind: "verbatim_quote",
          },
          {
            id: "C2",
            keyword: "동시 성립",
            weight: 50,
            required: false,
            evidenceIds: ["chunk-1"],
            groundingKind: "ai_summary",
          },
        ],
      },
      answer: "상호 배제와 순환 대기가 필요합니다",
      answerLength: "상호 배제와 순환 대기가 필요합니다".length,
      selfScore: 60,
      phase: "EXPLAIN",
      evidenceSourceLabel: "내 PDF 강의자료 원문",
      evidenceKind: "verified",
    });

    expect(evalV1.judgments[0].evidence[0].groundingKind).toBe("verbatim_quote");
    expect(evalV1.judgments[1].evidence[0].groundingKind).toBe("ai_summary");
    expect(evalV1.judgments[0].highlight).toBe("상호 배제와 순환 대기가 필요합니다");

    const baseAttempt = {
      id: "att-1",
      conceptId: "concept-dl-1",
      stepIndex: 0,
      phase: "EXPLAIN" as const,
      rubricScope: "full_explanation" as const,
      question: "교착 상태 설명",
      answer: "원본 설명",
      selfScore: 60,
      evaluatedAnswer: "원본 설명",
      isSampleAnswer: false,
      evaluationSource: "local_ai_user" as const,
      verificationStatus: "verified_local_ai" as const,
      provider: "ollama" as const,
      modelName: "qwen3:4b-instruct-2507-q4_K_M",
      modelDigest: "sha256:abc",
      contractId: "local-contract-dl-1",
      contractVersion: 1,
      policyVersion: "v1",
      assisted: false,
      submittedAt: "2026-12-10T01:00:00.000Z",
      evaluation: evalV1,
      userEvaluation: null,
    };

    const revisedSameV1 = { ...baseAttempt, id: "att-2", phase: "REVISE" as const, contractVersion: 1 };
    const revisedNewV2 = { ...baseAttempt, id: "att-3", phase: "REVISE" as const, contractVersion: 2 };

    expect(areAttemptsScoreComparable(baseAttempt, revisedSameV1, "concept-dl-1", "concept-dl-1")).toBe(true);
    expect(areAttemptsScoreComparable(baseAttempt, revisedNewV2, "concept-dl-1", "concept-dl-1")).toBe(false);

    const source = [{ documentId: "doc-1", version: 1, contentHash: "pdf-v1" }];
    const initialWithSource = { ...baseAttempt, documentVersions: source, questionId: "question-1" };
    const revisedWithSource = { ...revisedSameV1, documentVersions: source, questionId: "question-1" };
    expect(areAttemptsScoreComparable(initialWithSource, revisedWithSource, "concept-dl-1", "concept-dl-1")).toBe(true);
    expect(areAttemptsScoreComparable(initialWithSource, { ...revisedWithSource, questionId: "question-2" }, "concept-dl-1", "concept-dl-1")).toBe(false);
    expect(areAttemptsScoreComparable(initialWithSource, {
      ...revisedWithSource, documentVersions: [{ ...source[0], version: 2, contentHash: "pdf-v2" }],
    }, "concept-dl-1", "concept-dl-1")).toBe(false);
  });

  it("P0-04: prepareConceptContract는 AbortSignal 유무가 다른 동시 호출도 단일 요청으로 중복 제거한다", async () => {
    let networkCalls = 0;
    let releaseFetch!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseFetch = resolve;
    });

    const slowFetch = vi.fn(async () => {
      networkCalls += 1;
      await gate;
      return new Response(
        JSON.stringify({
          autoConfirmed: true,
          contract: {
            contractId: "local-contract-dedup",
            version: 1,
            conceptId: "concept-dedup-1",
            subjectId: "subj-os",
            questionId: "q-1",
            questionText: "질문",
            phase: "EXPLAIN",
            rubricId: "r-1",
            rubricVersion: "LOCAL-V1",
            rubricScope: "full_explanation",
            criteria: [],
            evidenceSnapshotIds: [],
            documentVersions: [],
            trustLevel: "auto_verified_from_pdf",
            contentHash: "h1",
            createdAt: "2026-12-10T01:00:00.000Z",
          },
          groundingReport: {
            passed: true,
            questionAligned: true,
            requiredCriteriaPreserved: true,
            verifiedCriterionCount: 2,
            totalCriterionCount: 2,
            quoteCoverageThreshold: 0.65,
            lexicalSupportThreshold: 0.25,
            items: [],
            failureReasons: [],
            disclaimer: "",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const controller = new AbortController();
    const sharedInput = {
      modelName: "qwen3:4b-instruct-2507-q4_K_M",
      conceptId: "concept-dedup-1",
      conceptTitle: "교착 상태",
      subjectId: "subj-os",
      documentIds: ["doc-dedup-1"],
    };

    const pPrefetch = prepareConceptContract(
      sharedInput,
      slowFetch as unknown as typeof fetch,
    );
    const pSession = prepareConceptContract(
      { ...sharedInput, signal: controller.signal },
      slowFetch as unknown as typeof fetch,
    );

    // Abort only the navigated-away caller; prefetch must still complete cleanly
    controller.abort();
    await expect(pSession).rejects.toThrow();

    releaseFetch();
    const res = await pPrefetch;
    expect(res.autoConfirmed).toBe(true);
    expect(networkCalls).toBe(1);
  });

  it("Auto-Heal: 로컬 SQLite에 미색인된 자료로 CONTRACT_DOCUMENT_NOT_READY 발생 시 브라우저 IndexedDB 청크를 자동 색인 후 Stage 2를 재시도해 복구한다", async () => {
    // 1. Offline upload -> saved in browser LocalStorage + IndexedDB, NOT on server yet
    const offlineFetch = vi.fn(async () => new Response("offline", { status: 503 }));
    const uploaded = await runPdfStudioUploadPipeline({
      source: {
        kind: "text_paste",
        title: "운영체제 교착 상태 오프라인 등록 노트",
        text: "## 1. 교착 상태의 정의\n둘 이상의 프로세스가 서로 상대방 자원을 기다리며 무한 대기하는 상태입니다.",
      },
      fetchImpl: offlineFetch as unknown as typeof fetch,
    });
    expect(uploaded.usedLocalAi).toBe(false);

    // 2. Later, Local AI server is online (fresh SQLite DB without that doc yet!)
    let prepAttempts = 0;
    let indexCalls = 0;
    const healingFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/api/v1/materials/prepare-concept")) {
        prepAttempts += 1;
        if (prepAttempts === 1) {
          return new Response(
            JSON.stringify({
              detail: {
                code: "CONTRACT_DOCUMENT_NOT_READY",
                message: `자료 '${uploaded.material.id}'의 로컬 색인이 완료되지 않아 초안을 생성할 수 없습니다.`,
              },
            }),
            { status: 400, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({
            autoConfirmed: true,
            contract: {
              contractId: "local-contract-healed",
              version: 1,
              conceptId: uploaded.concepts[0].id,
              subjectId: uploaded.material.subjectId,
              questionId: "q-healed",
              questionText: "교착 상태의 정의를 설명해 주세요.",
              phase: "EXPLAIN",
              rubricId: "r-healed",
              rubricVersion: "LOCAL-V1",
              rubricScope: "full_explanation",
              criteria: [],
              evidenceSnapshotIds: [],
              documentVersions: [],
              trustLevel: "auto_verified_from_pdf",
              contentHash: "h-healed",
              createdAt: "2026-12-10T06:45:00.000Z",
            },
            groundingReport: {
              passed: true,
              questionAligned: true,
              requiredCriteriaPreserved: true,
              verifiedCriterionCount: 1,
              totalCriterionCount: 1,
              quoteCoverageThreshold: 0.65,
              lexicalSupportThreshold: 0.25,
              items: [],
              failureReasons: [],
              disclaimer: "",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/api/v1/materials/index")) {
        indexCalls += 1;
        return new Response(
          JSON.stringify({
            status: {
              document_id: uploaded.material.id,
              index_status: "READY",
              total_chunks: 1,
              indexed_chunks: 1,
            },
            chunk_ids: ["c1"],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ detail: "unexpected" }), { status: 404 });
    });

    const healed = await prepareConceptContractWithAutoIndex(
      {
        modelName: "qwen3:4b-instruct-2507-q4_K_M",
        embeddingModel: "qwen3-embedding:0.6b",
        conceptId: uploaded.concepts[0].id,
        conceptTitle: uploaded.concepts[0].title,
        subjectId: uploaded.material.subjectId,
        documentIds: [uploaded.material.id],
      },
      healingFetch as unknown as typeof fetch,
    );

    expect(indexCalls).toBe(1);
    expect(prepAttempts).toBe(2);
    expect(healed.autoConfirmed).toBe(true);
    expect(healed.contract?.contractId).toBe("local-contract-healed");
  });
});
