import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  __setMaterialStoreFailureForTest,
  __setMockPersistentBackendForTest,
  __simulateReloadMaterialStoreForTest,
  clearAllMaterialChunks,
  createInMemoryPersistentBackendForTest,
  getMaterialChunksDetailed,
  getTemporaryMaterials,
} from "./infrastructure/materialStore";
import { createSession, submit } from "./scenarioEngine";
import { extractPastedText, toLearningMaterialMeta } from "./services/documentService";
import {
  __setMaterialImportHookForTest,
  auditPersistedMaterials,
  clearMaterialOperations,
  deleteMaterialTransaction,
  importMaterialTransaction,
  readMaterialOperations,
  recoverPendingMaterialOperations,
  registerTemporaryMaterial,
  writeMaterialOperations,
} from "./services/materialOperationService";
import {
  clearWorkspaceState,
  getAllConcepts,
  readWorkspaceState,
  resolveConcept,
  workspaceService,
  writeWorkspaceState,
} from "./services/workspaceService";
import type { ConceptCandidate, MaterialOperation } from "./types";

function makeCandidate(
  documentId: string,
  name: string,
  chunkId: string,
): ConceptCandidate {
  return {
    candidateId: `cand-${name}`,
    documentId,
    name,
    sourceReason: "heading",
    sourceReasonLabel: "소제목",
    chunkIds: [chunkId],
    pageNumbers: [1],
    excerpt: `${name} 설명 원문입니다.`,
    frequency: 2,
    selected: true,
  };
}

describe("v3.1 Phase 2 — Browser Data Integrity & Persistence (DATA-01 ~ DATA-12)", () => {
  const lsStore = new Map<string, string>();
  let failLocalStorageWrite = false;

  beforeEach(async () => {
    lsStore.clear();
    failLocalStorageWrite = false;
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => lsStore.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (failLocalStorageWrite && key === "explain-it-workspace-v1") {
          throw new Error("QuotaExceededError");
        }
        lsStore.set(key, value);
      },
      removeItem: (key: string) => {
        lsStore.delete(key);
      },
    });
    clearWorkspaceState();
    clearMaterialOperations();
    __setMaterialImportHookForTest(null);
    __setMaterialStoreFailureForTest(false);
    __setMockPersistentBackendForTest(createInMemoryPersistentBackendForTest());
    await clearAllMaterialChunks();
  });

  afterEach(() => {
    __setMaterialImportHookForTest(null);
    __setMaterialStoreFailureForTest(false);
    __setMockPersistentBackendForTest(null);
  });

  it("DATA-01: IndexedDB 저장 실패 시 불완전한 자료나 개념이 LocalStorage에 남지 않고 복구 실패도 숨기지 않는다", async () => {
    const ext = extractPastedText({
      title: "분산 시스템 노트",
      text: "Raft 합의 알고리즘은 리더 선출과 로그 복제를 통해 클러스터 상태를 일치시킵니다.",
      subjectId: "db",
    });

    // Case 1: Realistic write failure (delete cleanup succeeds -> compensated: true)
    __setMockPersistentBackendForTest(
      createInMemoryPersistentBackendForTest({ failWrite: () => true }),
    );
    await expect(
      importMaterialTransaction({
        extraction: ext,
        subjectId: "db",
        selectedCandidates: [
          makeCandidate(ext.documentId, "Raft 합의", ext.chunks[0].chunkId),
        ],
        questionType: "definition",
        questionDrafts: {},
      }),
    ).rejects.toMatchObject({ code: "IDB_WRITE_FAILED", compensated: true });

    // Case 2: Both write and cleanup delete fail -> compensated: false (never fakes recovery success!)
    __setMaterialStoreFailureForTest(true);
    await expect(
      importMaterialTransaction({
        extraction: ext,
        subjectId: "db",
        selectedCandidates: [
          makeCandidate(ext.documentId, "Raft 합의", ext.chunks[0].chunkId),
        ],
        questionType: "definition",
        questionDrafts: {},
      }),
    ).rejects.toMatchObject({ code: "IDB_WRITE_FAILED", compensated: false });

    const ws = readWorkspaceState();
    expect(ws.materials).toHaveLength(0);
    expect(ws.customConcepts).toHaveLength(0);
    expect(ws.customQuestions).toHaveLength(0);
  });

  it("DATA-02 & DATA-06: 일부 개념 생성 후 오류 발생 시 신규 청크·개념만 롤백하고 기존 개념은 보존한다", async () => {
    const { concept: existingConcept } = workspaceService.createConcept({
      subjectId: "db",
      title: "기존 보관 개념",
    });

    const ext = extractPastedText({
      title: "동시성 심화",
      text: "MVCC는 다중 버전 동시성 제어로 읽기와 쓰기의 충돌을 줄입니다. 스냅샷 격리는 트랜잭션 시작 시점의 버전을 읽습니다.",
      subjectId: "db",
    });

    __setMaterialImportHookForTest((stage) => {
      if (stage === "during_concept_build") {
        throw new Error("Simulated mid-concept failure");
      }
    });

    await expect(
      importMaterialTransaction({
        extraction: ext,
        subjectId: "db",
        selectedCandidates: [
          makeCandidate(ext.documentId, "MVCC", ext.chunks[0].chunkId),
          makeCandidate(ext.documentId, "스냅샷 격리", ext.chunks[0].chunkId),
        ],
        questionType: "definition",
        questionDrafts: {},
      }),
    ).rejects.toMatchObject({ code: "COMMIT_FAILED", compensated: true });

    const ws = readWorkspaceState();
    expect(ws.materials).toHaveLength(0);
    expect(ws.customConcepts.map((c) => c.id)).toEqual([existingConcept.id]);
    const lookup = await getMaterialChunksDetailed(ext.documentId, {
      bypassCache: true,
    });
    expect(lookup.status).toBe("missing");
  });

  it("DATA-03: 최종 메타데이터 LocalStorage 커밋 실패 시 IndexedDB 청크까지 보상 삭제한다", async () => {
    const ext = extractPastedText({
      title: "WAL 로그 정리",
      text: "Write-Ahead Logging은 데이터 페이지 변경보다 먼저 로그를 디스크에 기록해 지속성을 보장합니다.",
      subjectId: "db",
    });

    __setMaterialImportHookForTest((stage) => {
      if (stage === "before_workspace_commit") {
        failLocalStorageWrite = true;
      }
    });

    await expect(
      importMaterialTransaction({
        extraction: ext,
        subjectId: "db",
        selectedCandidates: [
          makeCandidate(ext.documentId, "WAL", ext.chunks[0].chunkId),
        ],
        questionType: "definition",
        questionDrafts: {},
      }),
    ).rejects.toMatchObject({ code: "COMMIT_FAILED", compensated: true });

    failLocalStorageWrite = false;
    expect(readWorkspaceState().materials).toHaveLength(0);
    expect(readWorkspaceState().customConcepts).toHaveLength(0);
    const lookup = await getMaterialChunksDetailed(ext.documentId, {
      bypassCache: true,
    });
    expect(lookup.status).toBe("missing");
  });

  it("DATA-04: 저장 실패 후 재시도는 정상 완료되고, 동시 중복 제출은 차단된다", async () => {
    const ext = extractPastedText({
      title: "B+Tree 인덱스",
      text: "B+Tree는 모든 실제 키-포인터를 리프 노드에 저장하고 리프 간 연결 리스트로 범위 검색을 가속합니다.",
      subjectId: "db",
    });

    // 1st attempt fails
    __setMaterialStoreFailureForTest(true);
    await expect(
      importMaterialTransaction({
        extraction: ext,
        subjectId: "db",
        selectedCandidates: [
          makeCandidate(ext.documentId, "B+Tree", ext.chunks[0].chunkId),
        ],
        questionType: "definition",
        questionDrafts: {},
      }),
    ).rejects.toThrow();

    // Retry succeeds cleanly without duplicate
    __setMaterialStoreFailureForTest(false);
    let releaseFirst!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    __setMaterialImportHookForTest(async (stage) => {
      if (stage === "after_idb_write") {
        await gate;
      }
    });

    const firstPromise = importMaterialTransaction({
      extraction: ext,
      subjectId: "db",
      selectedCandidates: [
        makeCandidate(ext.documentId, "B+Tree", ext.chunks[0].chunkId),
      ],
      questionType: "definition",
      questionDrafts: {},
    });

    // Concurrent double-click attempt rejected immediately
    await expect(
      importMaterialTransaction({
        extraction: ext,
        subjectId: "db",
        selectedCandidates: [
          makeCandidate(ext.documentId, "B+Tree", ext.chunks[0].chunkId),
        ],
        questionType: "definition",
        questionDrafts: {},
      }),
    ).rejects.toMatchObject({ code: "IN_PROGRESS" });

    releaseFirst();
    const res = await firstPromise;
    expect(res.material.persistenceStatus).toBe("persisted");
    expect(readWorkspaceState().materials).toHaveLength(1);
    expect(readWorkspaceState().customConcepts).toHaveLength(1);
  });

  it("DATA-05: 브라우저 강제 종료 후 남은 PENDING 작업은 재실행 시 멱등하게 복구된다", async () => {
    const ext = extractPastedText({
      title: "중단된 업로드",
      text: "체크포인트는 복구 시점을 줄여 장애 복구 시간을 단축하는 데이터베이스 메커니즘입니다.",
      subjectId: "db",
    });
    const backend = createInMemoryPersistentBackendForTest();
    __setMockPersistentBackendForTest(backend);
    await backend.putChunks(ext.documentId, ext.chunks);

    // Simulate crash: chunks exist in IDB + orphan concept written, but material metadata never committed & op left PENDING
    const { concept: preExisting } = workspaceService.createConcept({
      subjectId: "db",
      title: "사전 개념",
    });
    const { concept: orphanConcept } = workspaceService.createConcept({
      subjectId: "db",
      title: "미완료 고아 개념",
      linkedMaterialIds: [ext.documentId],
    });

    const crashedOp: MaterialOperation = {
      operationId: "op-crashed-1",
      type: "IMPORT",
      documentId: ext.documentId,
      status: "PENDING",
      createdConceptIds: [orphanConcept.id],
      createdQuestionIds: [],
      createdChunkIds: ext.chunks.map((c) => c.chunkId),
      startedAt: "2026-12-06T00:00:00.000Z",
      updatedAt: "2026-12-06T00:00:00.000Z",
    };
    writeMaterialOperations([crashedOp]);

    const firstRecovery = await recoverPendingMaterialOperations();
    expect(firstRecovery.rolledBackIds).toEqual(["op-crashed-1"]);

    // Orphan concept and IDB chunks removed; pre-existing concept preserved!
    expect(readWorkspaceState().customConcepts.map((c) => c.id)).toEqual([
      preExisting.id,
    ]);
    expect(
      (await getMaterialChunksDetailed(ext.documentId, { bypassCache: true }))
        .status,
    ).toBe("missing");

    // Re-running recovery is strictly idempotent
    const secondRecovery = await recoverPendingMaterialOperations();
    expect(secondRecovery.recoveredCount).toBe(0);
    expect(readMaterialOperations()[0].status).toBe("ROLLED_BACK");
  });

  it("DATA-07: 임시 저장 자료는 영구 LocalStorage 목록에 등록되지 않고 새로고침 시 깨끗이 사라진다", async () => {
    __setMockPersistentBackendForTest(null); // Simulate no IndexedDB
    const ext = extractPastedText({
      title: "임시 세션 노트",
      text: "임시 메모리에만 보관되는 테스트 강의자료 본문입니다.",
      subjectId: "db",
    });

    const temp = await registerTemporaryMaterial({
      extraction: ext,
      subjectId: "db",
    });
    expect(temp.material.persistenceStatus).toBe("temporary");
    expect(readWorkspaceState().materials).toHaveLength(0);
    expect(getTemporaryMaterials()).toHaveLength(1);

    // Simulate reload -> temporary data disappears cleanly with zero orphan LocalStorage metadata
    __simulateReloadMaterialStoreForTest();
    expect(getTemporaryMaterials()).toHaveLength(0);
    expect(readWorkspaceState().materials).toHaveLength(0);
  });

  it("DATA-08: 원문이 없는 기존 자료(missing_content)와 IndexedDB 조회 오류(read_error)를 명확히 구분한다", async () => {
    let failRead = false;
    const backend = createInMemoryPersistentBackendForTest({
      failRead: () => failRead,
    });
    __setMockPersistentBackendForTest(backend);

    const ext = extractPastedText({
      title: "원문 누락 테스트 자료",
      text: "원문 청크가 사라졌을 때 메타데이터 복구 상태를 확인하는 본문입니다.",
      subjectId: "db",
    });
    const meta = toLearningMaterialMeta(ext, "db", [], "persisted");
    workspaceService.registerMaterial(meta);

    // Case 1: IDB is readable, but 0 chunks exist -> missing_content
    const auditMissing = await auditPersistedMaterials();
    expect(auditMissing[0].status).toBe("missing_content");

    // Case 2: IDB throws read error -> read_error (NEVER falsely classified as missing_content!)
    failRead = true;
    const auditErr = await auditPersistedMaterials();
    expect(auditErr[0].status).toBe("read_error");
    expect(auditErr[0].error).toBeTruthy();
  });

  it("DATA-09 & DATA-10: 삭제한 개념과 동일 이름으로 재생성해도 과거 ID가 재사용되지 않으며 과거 학습 기록 스냅샷은 보존된다", () => {
    const { concept: first } = workspaceService.createConcept({
      subjectId: "db",
      title: "해시 조인",
    });
    expect(first.id).toMatch(/^concept-[0-9a-f-]{36}$/i);

    let pastSession = createSession(
      "misconception",
      first.id,
      "free",
      "deep",
      undefined,
      undefined,
      {
        subjectId: "db",
        subjectTitleSnapshot: "데이터베이스",
        conceptTitleSnapshot: first.title,
        sessionEvaluationMode: "self_check",
      },
    );
    pastSession = submit(pastSession, "빌드 단계와 프로브 단계로 조인합니다.", 80);

    workspaceService.deleteConcept(first.id);
    expect(getAllConcepts().some((c) => c.id === first.id)).toBe(false);

    // Re-create same-named concept -> brand new UUID, never reuses old ID!
    const { concept: second } = workspaceService.createConcept({
      subjectId: "db",
      title: "해시 조인",
    });
    expect(second.id).not.toBe(first.id);
    expect(pastSession.conceptId).toBe(first.id);
    expect(pastSession.conceptId).not.toBe(second.id);

    // Past record still resolves cleanly via snapshots without misidentifying `second` as original
    const resolvedPast = resolveConcept(pastSession.conceptId, readWorkspaceState(), {
      title: pastSession.conceptTitleSnapshot,
      course: pastSession.subjectTitleSnapshot,
      subjectId: pastSession.subjectId,
    });
    expect(resolvedPast.id).toBe(first.id);
    expect(resolvedPast.title).toBe("해시 조인");
  });

  it("DATA-11: IndexedDB 삭제 실패 시 삭제 완료로 위장하지 않고 메타데이터를 유지하며 복구 후 정상 삭제된다", async () => {
    let failDelete = true;
    const backend = createInMemoryPersistentBackendForTest({
      failDelete: () => failDelete,
    });
    __setMockPersistentBackendForTest(backend);

    const ext = extractPastedText({
      title: "삭제 실패 테스트",
      text: "삭제 트랜잭션 중 IndexedDB 오류가 발생했을 때 일관성을 유지해야 합니다.",
      subjectId: "db",
    });
    const imported = await importMaterialTransaction({
      extraction: ext,
      subjectId: "db",
      selectedCandidates: [
        makeCandidate(ext.documentId, "삭제 검증 개념", ext.chunks[0].chunkId),
      ],
      questionType: "definition",
      questionDrafts: {},
    });

    // Delete fails at IDB -> throws DELETE_FAILED and preserves metadata!
    await expect(
      deleteMaterialTransaction(imported.material.id),
    ).rejects.toMatchObject({ code: "DELETE_FAILED" });
    expect(readWorkspaceState().materials).toHaveLength(1);

    // Once IDB recovers -> delete succeeds and removes both material & chunk references
    failDelete = false;
    await deleteMaterialTransaction(imported.material.id);
    expect(readWorkspaceState().materials).toHaveLength(0);
    const remainingConcept = readWorkspaceState().customConcepts[0];
    expect(remainingConcept.linkedMaterialIds).toEqual([]);
    expect(remainingConcept.linkedChunkIds).toEqual([]);
  });

  it("DATA-12: 저장 도중 다른 탭에서 추가한 데이터는 커밋 및 롤백 시 덮어쓰지 않고 보존한다", async () => {
    const ext = extractPastedText({
      title: "동시 탭 테스트",
      text: "다른 탭에서 추가한 과목이나 개념을 이전 스냅샷으로 덮어쓰면 안 됩니다.",
      subjectId: "db",
    });

    let concurrentConceptId = "";
    __setMaterialImportHookForTest((stage) => {
      if (stage === "after_idb_write") {
        // Simulate another browser tab creating a concept concurrently!
        const { concept } = workspaceService.createConcept({
          subjectId: "db",
          title: "다른 탭에서 만든 개념",
        });
        concurrentConceptId = concept.id;
      }
      if (stage === "before_workspace_commit") {
        // Now trigger failure to test rollback also preserves the other tab's data!
        throw new Error("Simulated late failure");
      }
    });

    await expect(
      importMaterialTransaction({
        extraction: ext,
        subjectId: "db",
        selectedCandidates: [
          makeCandidate(ext.documentId, "실패할 개념", ext.chunks[0].chunkId),
        ],
        questionType: "definition",
        questionDrafts: {},
      }),
    ).rejects.toThrow();

    // Concurrent tab's concept MUST still be present!
    const wsAfterRollback = readWorkspaceState();
    expect(wsAfterRollback.customConcepts.map((c) => c.id)).toEqual([
      concurrentConceptId,
    ]);
    expect(wsAfterRollback.materials).toHaveLength(0);

    // Also test successful commit preserves concurrent tab edits!
    let secondConcurrentId = "";
    __setMaterialImportHookForTest((stage) => {
      if (stage === "after_idb_write") {
        const ws = readWorkspaceState();
        const { concept } = workspaceService.createConcept({
          subjectId: "db",
          title: "커밋 중 다른 탭 개념",
        });
        secondConcurrentId = concept.id;
        void ws;
      }
    });

    const committed = await importMaterialTransaction({
      extraction: ext,
      subjectId: "db",
      selectedCandidates: [
        makeCandidate(ext.documentId, "정상 등록 개념", ext.chunks[0].chunkId),
      ],
      questionType: "definition",
      questionDrafts: {},
    });
    const wsAfterCommit = readWorkspaceState();
    expect(wsAfterCommit.materials.some((m) => m.id === committed.material.id)).toBe(
      true,
    );
    expect(wsAfterCommit.customConcepts.map((c) => c.id)).toContain(
      concurrentConceptId,
    );
    expect(wsAfterCommit.customConcepts.map((c) => c.id)).toContain(
      secondConcurrentId,
    );
    // Avoid unused import warning
    expect(typeof writeWorkspaceState).toBe("function");
  });
});
