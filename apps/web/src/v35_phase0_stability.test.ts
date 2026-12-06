import { beforeEach, describe, expect, it } from "vitest";
import {
  __resetCrossTabLocksForTest,
  __setCrossTabLockModeForTest,
  withOperationLeaseLock,
} from "./infrastructure/crossTabLock";
import {
  __setMaterialStoreFailureForTest,
  __setMockPersistentBackendForTest,
  __simulateReloadMaterialStoreForTest,
  clearAllMaterialChunks,
  createInMemoryPersistentBackendForTest,
  getAllMaterialChunksWithStatus,
  getMaterialChunksDetailed,
  saveMaterialChunks,
} from "./infrastructure/materialStore";
import { extractConceptCandidates } from "./features/documents/conceptExtractor";
import {
  buildTodayStudyRecommendations,
  computeSelfCheckCriterionStates,
} from "./features/studyPlan";
import { extractPastedText } from "./services/documentService";
import {
  __setJournalWriteFailureForTest,
  __setMaterialImportHookForTest,
  __setSubjectDeleteHookForTest,
  clearMaterialOperations,
  deleteMaterialTransaction,
  deleteSubjectTransaction,
  importMaterialTransaction,
  MaterialOperationError,
  readMaterialOperations,
  readMaterialOperationsDetailed,
  recoverPendingMaterialOperations,
  registerTemporaryMaterial,
  writeMaterialOperationsStrict,
} from "./services/materialOperationService";
import {
  clearWorkspaceState,
  readWorkspaceState,
  workspaceService,
} from "./services/workspaceService";
import type { LearningSession, MaterialOperation } from "./types";

function installLocalStorageMock() {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, String(value));
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
      clear: () => {
        store.clear();
      },
    },
  });
}

function makeExtraction(title: string, text: string) {
  return extractPastedText({ title, text, subjectId: "ai-agent" });
}

beforeEach(async () => {
  installLocalStorageMock();
  localStorage.clear();
  clearWorkspaceState();
  clearMaterialOperations();
  __setMaterialStoreFailureForTest(false);
  __setMockPersistentBackendForTest(createInMemoryPersistentBackendForTest());
  await clearAllMaterialChunks();
  __resetCrossTabLocksForTest();
  __setMaterialImportHookForTest(null);
  __setSubjectDeleteHookForTest(null);
  __setJournalWriteFailureForTest(false);
});

describe("v3.5 Phase 0 — 데이터 무결성·복구·동시성·검색상태·항목별 자기점검 (STB-01 ~ STB-10)", () => {
  it("STB-01: 최초 PENDING 저널 저장 실패 시 IndexedDB 청크를 쓰지 않고 즉시 중단한다", async () => {
    const ext = makeExtraction(
      "저널 실패 테스트",
      "Write-Ahead Journal 기록이 실패하면 IndexedDB에도 청크가 남아서는 안 됩니다.",
    );
    const cands = extractConceptCandidates(ext);
    __setJournalWriteFailureForTest(true);

    await expect(
      importMaterialTransaction({
        extraction: ext,
        subjectId: "ai-agent",
        selectedCandidates: cands.slice(0, 1),
        questionType: "definition",
        questionDrafts: {},
      }),
    ).rejects.toMatchObject({ code: "JOURNAL_WRITE_FAILED" });

    // Zero chunks written to IndexedDB and zero materials in LocalStorage!
    const lookup = await getMaterialChunksDetailed(ext.documentId, {
      bypassCache: true,
    });
    expect(lookup.status).toBe("missing");
    expect(readWorkspaceState().materials).toHaveLength(0);
  });

  it("STB-01b: 저널 JSON 손상과 빈 저널을 명확히 구분한다", () => {
    expect(readMaterialOperationsDetailed().status).toBe("empty");
    localStorage.setItem("explain-it-material-ops-v1", "{corrupt-json");
    const corrupt = readMaterialOperationsDetailed();
    expect(corrupt.status).toBe("corrupt");
  });

  it("STB-02: 완료 기록이 25개를 넘어도 미완료(PENDING / RECOVERY_REQUIRED) 저널은 절대 삭제되지 않는다", () => {
    const now = new Date().toISOString();
    const ops: MaterialOperation[] = [];
    for (let i = 0; i < 30; i++) {
      ops.push({
        operationId: `op-done-${i}`,
        type: "IMPORT",
        documentId: `doc-${i}`,
        status: "COMMITTED",
        createdConceptIds: [],
        createdChunkIds: [],
        startedAt: now,
        updatedAt: now,
      });
    }
    // Append active/unrecovered ops at the tail — old slice(0, 25) would have dropped them!
    ops.push({
      operationId: "op-keep-pending",
      type: "IMPORT",
      documentId: "doc-pending",
      status: "PENDING",
      createdConceptIds: [],
      createdChunkIds: [],
      startedAt: now,
      updatedAt: now,
    });
    ops.push({
      operationId: "op-keep-recovery",
      type: "DELETE",
      documentId: "doc-del",
      status: "RECOVERY_REQUIRED",
      createdConceptIds: [],
      createdChunkIds: [],
      startedAt: now,
      updatedAt: now,
    });

    writeMaterialOperationsStrict(ops);
    const saved = readMaterialOperations();
    expect(saved.some((o) => o.operationId === "op-keep-pending")).toBe(true);
    expect(saved.some((o) => o.operationId === "op-keep-recovery")).toBe(true);
    expect(saved.filter((o) => o.status === "COMMITTED").length).toBeLessThanOrEqual(25);
  });

  it("STB-03: 실패한 삭제 작업은 RECOVERY_REQUIRED로 기록되고 이후 복구 실행 시 안전하게 전진 완료된다", async () => {
    const ext = makeExtraction(
      "삭제 복구 자료",
      "삭제 중 IndexedDB 오류가 발생하면 RECOVERY_REQUIRED로 남아 재복구되어야 합니다.",
    );
    const { material } = await importMaterialTransaction({
      extraction: ext,
      subjectId: "ai-agent",
      selectedCandidates: [],
      questionType: "definition",
      questionDrafts: {},
    });

    // Fail IDB deletion on first attempt
    __setMaterialStoreFailureForTest(true);
    await expect(deleteMaterialTransaction(material.id)).rejects.toThrow(
      MaterialOperationError,
    );

    const failedOp = readMaterialOperations().find(
      (o) => o.type === "DELETE" && o.documentId === material.id,
    );
    expect(failedOp?.status).toBe("RECOVERY_REQUIRED");
    // Metadata was NOT prematurely removed
    expect(readWorkspaceState().materials.some((m) => m.id === material.id)).toBe(true);

    // Storage recovers -> idempotent forward-recovery completes deletion cleanly!
    __setMaterialStoreFailureForTest(false);
    const summary = await recoverPendingMaterialOperations();
    expect(summary.finalizedIds).toContain(failedOp?.operationId);
    expect(readWorkspaceState().materials.some((m) => m.id === material.id)).toBe(false);
    expect(
      (await getMaterialChunksDetailed(material.id, { bypassCache: true })).status,
    ).toBe("missing");
  });

  it("STB-04: 다중 자료가 포함된 과목 삭제 도중 오류 발생 시 전진 복구로 마무리되며 기존 학습 기록을 보존한다", async () => {
    const { subject } = workspaceService.createSubject({ name: "임시 운영체제" });
    const ext1 = extractPastedText({
      title: "OS 1주차",
      text: "프로세스와 스레드의 주소 공간 분리에 대한 정리입니다.",
      subjectId: subject.id,
    });
    const ext2 = extractPastedText({
      title: "OS 2주차",
      text: "데드락의 4가지 필요 조건과 회피 알고리즘 설명입니다.",
      subjectId: subject.id,
    });

    const m1 = await importMaterialTransaction({
      extraction: ext1,
      subjectId: subject.id,
      selectedCandidates: [],
      questionType: "definition",
      questionDrafts: {},
    });
    const m2 = await importMaterialTransaction({
      extraction: ext2,
      subjectId: subject.id,
      selectedCandidates: [],
      questionType: "definition",
      questionDrafts: {},
    });

    // Simulate failure right after first material chunk deletion
    __setSubjectDeleteHookForTest((stage) => {
      if (stage === "after_first_material_delete") {
        __setMaterialStoreFailureForTest(true);
      }
    });

    await expect(deleteSubjectTransaction(subject.id)).rejects.toThrow(
      MaterialOperationError,
    );

    const subjOp = readMaterialOperations().find(
      (o) => o.type === "DELETE_SUBJECT" && o.subjectId === subject.id,
    );
    expect(subjOp?.status).toBe("RECOVERY_REQUIRED");
    expect(subjOp?.deletedMaterialIds?.length).toBe(1);

    // Storage recovers -> forward recovery finishes remaining material & subject deletion
    __setSubjectDeleteHookForTest(null);
    __setMaterialStoreFailureForTest(false);
    const summary = await recoverPendingMaterialOperations();
    expect(summary.finalizedIds).toContain(subjOp?.operationId);
    const wsAfter = readWorkspaceState();
    expect(wsAfter.customSubjects.some((s) => s.id === subject.id)).toBe(false);
    expect(wsAfter.materials.some((m) => m.id === m1.material.id || m.id === m2.material.id)).toBe(false);
  });

  it("STB-06: 다른 탭에서 활성 잠금으로 실행 중인 PENDING 작업은 복구기가 중단 작업으로 오인하지 않는다", async () => {
    const now = new Date();
    const op: MaterialOperation = {
      operationId: "op-live-other-tab",
      type: "IMPORT",
      documentId: "doc-live-tab",
      status: "PENDING",
      ownerTabId: "tab-other",
      leaseExpiresAt: new Date(now.getTime() + 15_000).toISOString(),
      createdConceptIds: [],
      createdChunkIds: [],
      startedAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };
    writeMaterialOperationsStrict([op]);

    await withOperationLeaseLock(op.operationId, async () => {
      const summary = await recoverPendingMaterialOperations({
        nowMs: now.getTime(),
      });
      expect(summary.skippedActiveIds).toContain(op.operationId);
      expect(summary.rolledBackIds).not.toContain(op.operationId);
      expect(
        readMaterialOperations().find((o) => o.operationId === op.operationId)
          ?.status,
      ).toBe("PENDING");
    });
  });

  it("FIX-03: Web Locks 미지원 환경에서는 안전하지 않은 영구 쓰기를 차단한다", async () => {
    __setCrossTabLockModeForTest("unsupported");
    expect(() => workspaceService.createSubject({ name: "차단 대상" })).toThrow(
      /Web Locks/,
    );
  });

  it("STB-09: 근거 검색에서 정상·빈 결과·IDB 오류·캐시 부분 검색·임시 자료 상태를 명확히 분리한다", async () => {
    // 1. Empty healthy store
    const emptyRes = await getAllMaterialChunksWithStatus();
    expect(emptyRes.status).toBe("empty");
    expect(emptyRes.usableForAiEvaluation).toBe(true);

    // 2. Persisted material -> ok
    const ext = makeExtraction(
      "캐시 분리 노트",
      "IndexedDB 조회 오류 시 캐시 일부 결과를 정상 전체 검색으로 오표기하면 안 됩니다.",
    );
    await saveMaterialChunks(ext.documentId, ext.chunks, {
      mode: "persistent",
      requirePersistent: true,
    });
    const okRes = await getAllMaterialChunksWithStatus();
    expect(okRes.status).toBe("ok");
    expect(okRes.usableForAiEvaluation).toBe(true);

    // 3. IDB outage while cache holds chunks -> cached_partial (NEVER ok, NOT usable for AI evaluation!)
    __setMaterialStoreFailureForTest(true);
    const partialRes = await getAllMaterialChunksWithStatus();
    expect(partialRes.status).toBe("cached_partial");
    expect(partialRes.usableForAiEvaluation).toBe(false);
    expect(partialRes.chunks.length).toBeGreaterThan(0);

    // 4. Clean cache + IDB failure -> idb_error
    __simulateReloadMaterialStoreForTest();
    __setMaterialStoreFailureForTest(true);
    const errRes = await getAllMaterialChunksWithStatus();
    expect(errRes.status).toBe("idb_error");
    expect(errRes.usableForAiEvaluation).toBe(false);

    // 5. Temporary material only -> temporary_only (NOT usable for permanent AI evaluation!)
    __setMaterialStoreFailureForTest(false);
    __setMockPersistentBackendForTest(createInMemoryPersistentBackendForTest());
    await clearAllMaterialChunks();
    await registerTemporaryMaterial({ extraction: ext, subjectId: "ai-agent" });
    const tempRes = await getAllMaterialChunksWithStatus();
    expect(tempRes.status).toBe("temporary_only");
    expect(tempRes.usableForAiEvaluation).toBe(false);
  });

  it("STB-10: quick_check 자기점검 통과가 이전 full_explanation의 미해결 항목 복습 상태를 지우지 않는다", () => {
    const sessions: LearningSession[] = [
      {
        id: "sess-full",
        scenarioId: "misconception",
        conceptId: "langgraph-reducer",
        subjectId: "ai-agent",
        learningMode: "deep",
        stepIndex: 0,
        status: "COMPLETED",
        hintLevel: 0,
        draft: "",
        selfScore: 60,
        origin: "user",
        startedAt: "2026-12-06T09:00:00.000Z",
        updatedAt: "2026-12-06T09:05:00.000Z",
        attempts: [
          {
            id: "att-full",
            conceptId: "langgraph-reducer",
            stepIndex: 0,
            phase: "EXPLAIN",
            questionId: "q-reducer-full",
            rubricId: "rubric-reducer-full",
            rubricScope: "full_explanation",
            question: "Reducer의 전체 원리를 설명하세요.",
            answer: "병합 함수입니다.",
            selfScore: 60,
            evaluatedAnswer: "병합 함수입니다.",
            isSampleAnswer: false,
            evaluationSource: "self_check",
            verificationStatus: "self_checked",
            assisted: false,
            submittedAt: "2026-12-06T09:05:00.000Z",
            selfCheckItems: [
              {
                criterionId: "RED-F1",
                title: "병합 함수 정의",
                status: "understood",
                version: "v1",
              },
              {
                criterionId: "RED-F2",
                title: "병렬 충돌 방지",
                status: "needs_review",
                version: "v1",
              },
            ],
            userEvaluation: null,
            evaluation: null,
          },
        ],
      },
      {
        id: "sess-quick",
        scenarioId: "misconception",
        conceptId: "langgraph-reducer",
        subjectId: "ai-agent",
        learningMode: "quick_check",
        stepIndex: 0,
        status: "COMPLETED",
        hintLevel: 0,
        draft: "",
        selfScore: 90,
        origin: "user",
        startedAt: "2026-12-06T10:00:00.000Z",
        updatedAt: "2026-12-06T10:02:00.000Z",
        attempts: [
          {
            id: "att-quick",
            conceptId: "langgraph-reducer",
            stepIndex: 0,
            phase: "EXPLAIN",
            questionId: "q-reducer-quick",
            rubricId: "rubric-reducer-quick",
            rubricScope: "quick_check",
            question: "Reducer의 핵심 역할 한 줄 요약",
            answer: "상태 키 업데이트를 병합합니다.",
            selfScore: 90,
            evaluatedAnswer: "상태 키 업데이트를 병합합니다.",
            isSampleAnswer: false,
            evaluationSource: "self_check",
            verificationStatus: "self_checked",
            assisted: false,
            submittedAt: "2026-12-06T10:02:00.000Z",
            selfCheckItems: [
              {
                criterionId: "RED-Q1",
                title: "핵심 역할 요약",
                status: "understood",
                version: "v1",
              },
            ],
            userEvaluation: null,
            evaluation: null,
          },
        ],
      },
    ];

    const states = computeSelfCheckCriterionStates(
      sessions,
      "langgraph-reducer",
    );
    const unresolved = [...states.values()].filter(
      (r) => r.status === "needs_review",
    );
    expect(unresolved).toHaveLength(1);
    expect(unresolved[0].criterionId).toBe("RED-F2");
    expect(unresolved[0].rubricScope).toBe("full_explanation");

    const recs = buildTodayStudyRecommendations(
      sessions,
      readWorkspaceState(),
      new Date("2026-12-06T12:00:00.000Z"),
      "all",
    );
    const scRec = recs.find(
      (r) =>
        r.kind === "self_check_review" && r.conceptId === "langgraph-reducer",
    );
    expect(scRec).toBeDefined();
    expect(scRec?.reasonText).toContain("병렬 충돌 방지");

    // Strictly excluded from live/local_ai review pools!
    const liveOnly = buildTodayStudyRecommendations(
      sessions,
      readWorkspaceState(),
      new Date("2026-12-06T12:00:00.000Z"),
      "live",
    );
    expect(liveOnly.some((r) => r.kind === "self_check_review")).toBe(false);
  });

  it("FIX-02: write-only 실패 후 롤백이 성공하면 ROLLED_BACK으로, 롤백까지 실패하면 RECOVERY_REQUIRED로 기록된다", async () => {
    const ext = makeExtraction(
      "상태 분리 테스트",
      "보상 성공 시 ROLLED_BACK, 보상 실패 시 RECOVERY_REQUIRED로 분리합니다.",
    );
    __setMockPersistentBackendForTest(
      createInMemoryPersistentBackendForTest({ failWrite: () => true }),
    );
    await expect(
      importMaterialTransaction({
        extraction: ext,
        subjectId: "ai-agent",
        selectedCandidates: [],
        questionType: "definition",
        questionDrafts: {},
      }),
    ).rejects.toThrow(MaterialOperationError);

    expect(readMaterialOperations()[0]?.status).toBe("ROLLED_BACK");

    __setMockPersistentBackendForTest(createInMemoryPersistentBackendForTest());
    __setMaterialStoreFailureForTest(true);
    await expect(
      importMaterialTransaction({
        extraction: ext,
        subjectId: "ai-agent",
        selectedCandidates: [],
        questionType: "definition",
        questionDrafts: {},
      }),
    ).rejects.toThrow(MaterialOperationError);

    expect(readMaterialOperations()[0]?.status).toBe("RECOVERY_REQUIRED");
  });
});
