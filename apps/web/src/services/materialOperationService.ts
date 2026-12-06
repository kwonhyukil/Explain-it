import {
  CrossTabLockError,
  getTabId,
  isOperationActivelyLocked,
  OPERATION_LEASE_MS,
  withOperationLeaseLock,
  withWorkspaceLock,
} from "../infrastructure/crossTabLock";
import { generateStableId } from "../infrastructure/id";
import {
  deleteMaterialChunks,
  getMaterialChunksDetailed,
  MaterialStorageError,
  removeTemporaryMaterial,
  saveMaterialChunks,
  saveTemporaryMaterialMeta,
} from "../infrastructure/materialStore";
import type {
  ConceptCandidate,
  LearningConcept,
  LearningMaterial,
  LearningQuestion,
  MaterialChunk,
  MaterialOperation,
  OperationStatus,
  QuestionType,
  WorkspaceState,
} from "../types";
import {
  toLearningMaterialMeta,
  type DocumentExtractionResult,
} from "./documentService";
import {
  buildTemplateQuestionDraft,
  buildUserConceptAndQuestion,
  getAllConcepts,
  getSubjectById,
  readWorkspaceState,
  writeWorkspaceState,
} from "./workspaceService";

const OPS_KEY = "explain-it-material-ops-v1";
const MAX_COMPLETED_HISTORY_OPS = 25;

const ACTIVE_OR_UNRECOVERED_STATUSES = new Set<OperationStatus>([
  "PENDING",
  "RECOVERY_REQUIRED",
  "RECOVERING",
]);

/**
 * In-flight lock keyed by `(subjectId::contentHash)` and `documentId` within the tab,
 * paired with cross-tab Web Locks API (`withWorkspaceLock` + `withOperationLeaseLock`).
 */
const activeOperationKeys = new Set<string>();

export type MaterialImportStage =
  | "before_idb_write"
  | "after_idb_write"
  | "during_concept_build"
  | "before_workspace_commit";

export type SubjectDeleteStage =
  | "before_first_material_delete"
  | "after_first_material_delete"
  | "before_workspace_commit";

let importStageHookForTest:
  | ((stage: MaterialImportStage, op: MaterialOperation) => void | Promise<void>)
  | null = null;

let subjectDeleteHookForTest:
  | ((stage: SubjectDeleteStage, op: MaterialOperation) => void | Promise<void>)
  | null = null;

let forceJournalWriteFailureForTest = false;

export function __setMaterialImportHookForTest(
  hook:
    | ((stage: MaterialImportStage, op: MaterialOperation) => void | Promise<void>)
    | null,
): void {
  importStageHookForTest = hook;
}

export function __setSubjectDeleteHookForTest(
  hook:
    | ((stage: SubjectDeleteStage, op: MaterialOperation) => void | Promise<void>)
    | null,
): void {
  subjectDeleteHookForTest = hook;
}

export function __setJournalWriteFailureForTest(fail: boolean): void {
  forceJournalWriteFailureForTest = fail;
}

export type JournalReadResult =
  | { status: "empty"; operations: MaterialOperation[] }
  | { status: "ok"; operations: MaterialOperation[] }
  | { status: "corrupt"; operations: MaterialOperation[]; error: string; rawLength: number };

/**
 * FIX-01: Strictly distinguishes missing/empty journal from corrupt JSON/schema.
 */
export function readMaterialOperationsDetailed(): JournalReadResult {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(OPS_KEY);
  } catch (err) {
    return {
      status: "corrupt",
      operations: [],
      error:
        err instanceof Error
          ? err.message
          : "작업 저널을 읽을 수 없습니다.",
      rawLength: 0,
    };
  }
  if (raw === null || raw.trim() === "") {
    return { status: "empty", operations: [] };
  }
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return {
        status: "corrupt",
        operations: [],
        error: "작업 저널 형식이 배열이 아닙니다.",
        rawLength: raw.length,
      };
    }
    return { status: "ok", operations: parsed as MaterialOperation[] };
  } catch (err) {
    return {
      status: "corrupt",
      operations: [],
      error:
        err instanceof Error ? err.message : "작업 저널 JSON이 손상되었습니다.",
      rawLength: raw.length,
    };
  }
}

export function readMaterialOperations(): MaterialOperation[] {
  return readMaterialOperationsDetailed().operations;
}

/**
 * FIX-01: Never trims active/unrecovered operations (`PENDING`, `RECOVERY_REQUIRED`, `RECOVERING`).
 * Only trims completed history (`COMMITTED`, `ROLLED_BACK`, `FAILED`) beyond `MAX_COMPLETED_HISTORY_OPS`.
 * Throws `MaterialOperationError("JOURNAL_WRITE_FAILED")` on write failure instead of swallowing it!
 */
export function writeMaterialOperationsStrict(ops: MaterialOperation[]): void {
  if (forceJournalWriteFailureForTest) {
    throw new MaterialOperationError(
      "JOURNAL_WRITE_FAILED",
      "복구 저널(LocalStorage)에 작업 상태를 기록하지 못했습니다. 저장 공간이 부족해 영구 자료 등록을 중단했습니다.",
    );
  }
  const activeOrUnrecovered = ops.filter((op) =>
    ACTIVE_OR_UNRECOVERED_STATUSES.has(op.status),
  );
  const completed = ops
    .filter((op) => !ACTIVE_OR_UNRECOVERED_STATUSES.has(op.status))
    .slice(0, MAX_COMPLETED_HISTORY_OPS);

  const merged = [...activeOrUnrecovered, ...completed];
  const serialized = JSON.stringify(merged);
  try {
    localStorage.setItem(OPS_KEY, serialized);
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "LocalStorage 쓰기 오류";
    throw new MaterialOperationError(
      "JOURNAL_WRITE_FAILED",
      `복구 저널 저장에 실패해 작업을 중단했습니다 (${msg}).`,
    );
  }
}

/** Backward-compatible helper that now enforces strict journal durability. */
export function writeMaterialOperations(ops: MaterialOperation[]): void {
  writeMaterialOperationsStrict(ops);
}

export function clearMaterialOperations(): void {
  try {
    localStorage.removeItem(OPS_KEY);
  } catch {
    // Ignore
  }
}

function nextLeaseIso(nowMs: number = Date.now()): string {
  return new Date(nowMs + OPERATION_LEASE_MS).toISOString();
}

function upsertOperationStrict(op: MaterialOperation): void {
  const read = readMaterialOperationsDetailed();
  if (read.status === "corrupt") {
    throw new MaterialOperationError(
      "JOURNAL_CORRUPT",
      `기존 복구 저널이 손상되어 안전한 저장을 진행할 수 없습니다 (${read.error}).`,
    );
  }
  const existing = [...read.operations];
  const idx = existing.findIndex((item) => item.operationId === op.operationId);
  if (idx >= 0) {
    existing[idx] = op;
  } else {
    existing.unshift(op);
  }
  writeMaterialOperationsStrict(existing);
}

function tryUpsertOperation(op: MaterialOperation): boolean {
  try {
    upsertOperationStrict(op);
    return true;
  } catch {
    return false;
  }
}

/**
 * Targeted rollback that removes ONLY artifacts created by `op` from the LATEST workspace state.
 * - NEVER deletes pre-existing concepts or materials.
 * - NEVER overwrites concurrent edits from another tab/operation with a stale snapshot.
 */
async function compensateImportOperation(
  op: MaterialOperation,
): Promise<{ ok: boolean; error?: string }> {
  const errors: string[] = [];

  try {
    await deleteMaterialChunks(op.documentId);
  } catch (err) {
    errors.push(
      err instanceof Error ? err.message : "IndexedDB 청크 롤백 실패",
    );
  }

  try {
    const latest = readWorkspaceState();
    const createdConceptSet = new Set(op.createdConceptIds);
    const createdQuestionSet = new Set(op.createdQuestionIds ?? []);
    const chunkPrefix = `${op.documentId}-`;

    const hasMaterial = latest.materials.some((m) => m.id === op.documentId);
    const hasCreatedConcepts = latest.customConcepts.some((c) =>
      createdConceptSet.has(c.id),
    );
    const hasCreatedQuestions = latest.customQuestions.some((q) =>
      createdQuestionSet.has(q.id),
    );

    if (hasMaterial || hasCreatedConcepts || hasCreatedQuestions) {
      const cleaned: WorkspaceState = {
        ...latest,
        materials: latest.materials.filter((m) => m.id !== op.documentId),
        customConcepts: latest.customConcepts
          .filter((c) => !createdConceptSet.has(c.id))
          .map((c) => ({
            ...c,
            linkedMaterialIds: (c.linkedMaterialIds ?? []).filter(
              (id) => id !== op.documentId,
            ),
            linkedChunkIds: (c.linkedChunkIds ?? []).filter(
              (cid) => !cid.startsWith(chunkPrefix),
            ),
          })),
        customQuestions: latest.customQuestions.filter(
          (q) => !createdQuestionSet.has(q.id),
        ),
      };
      writeWorkspaceState(cleaned);
    }
  } catch (err) {
    errors.push(
      err instanceof Error ? err.message : "LocalStorage 메타데이터 롤백 실패",
    );
  }

  return errors.length === 0
    ? { ok: true }
    : { ok: false, error: errors.join(" / ") };
}

function rebindDocumentId(
  extraction: DocumentExtractionResult,
  finalDocumentId: string,
  version: number,
  candidates: ConceptCandidate[],
): {
  chunks: MaterialChunk[];
  chunkIdMap: Map<string, string>;
  reboundCandidates: ConceptCandidate[];
} {
  const chunkIdMap = new Map<string, string>();
  const chunks: MaterialChunk[] = extraction.chunks.map((ch, idx) => {
    const nextChunkId =
      ch.documentId === finalDocumentId
        ? ch.chunkId
        : `${finalDocumentId}-p${ch.pageNumber}-c${idx + 1}`;
    chunkIdMap.set(ch.chunkId, nextChunkId);
    return {
      ...ch,
      documentId: finalDocumentId,
      chunkId: nextChunkId,
      version,
    };
  });

  const reboundCandidates = candidates.map((cand) => ({
    ...cand,
    documentId: finalDocumentId,
    chunkIds: cand.chunkIds.map((oldId) => chunkIdMap.get(oldId) ?? oldId),
  }));

  return { chunks, chunkIdMap, reboundCandidates };
}

export interface MaterialImportInput {
  extraction: DocumentExtractionResult;
  subjectId: string;
  selectedCandidates: ConceptCandidate[];
  questionType: QuestionType;
  questionDrafts: Record<string, string>;
  allowDuplicateAsNewVersion?: boolean;
}

export interface MaterialImportResult {
  material: LearningMaterial;
  concepts: LearningConcept[];
  operation: MaterialOperation;
}

export class MaterialOperationError extends Error {
  readonly code:
    | "IN_PROGRESS"
    | "VALIDATION_ERROR"
    | "DUPLICATE_MATERIAL"
    | "JOURNAL_WRITE_FAILED"
    | "JOURNAL_CORRUPT"
    | "LOCKS_UNSUPPORTED"
    | "IDB_UNAVAILABLE"
    | "IDB_WRITE_FAILED"
    | "COMMIT_FAILED"
    | "DELETE_FAILED";
  readonly operationId?: string;
  readonly compensated?: boolean;
  readonly recoveryError?: string;

  constructor(
    code: MaterialOperationError["code"],
    message: string,
    extra?: {
      operationId?: string;
      compensated?: boolean;
      recoveryError?: string;
    },
  ) {
    super(message);
    this.name = "MaterialOperationError";
    this.code = code;
    this.operationId = extra?.operationId;
    this.compensated = extra?.compensated;
    this.recoveryError = extra?.recoveryError;
  }
}

/**
 * Atomic logical import of material chunks (IndexedDB) + new concepts/questions + material metadata (LocalStorage).
 * FIX-01: Aborts BEFORE writing any chunks if initial PENDING journal write fails.
 * FIX-02: Tracks step completion and transitions unrecovered failures to RECOVERY_REQUIRED for automatic retry.
 * FIX-03: Serializes across browser tabs via Web Locks API + per-operation lease lock.
 */
export async function importMaterialTransaction(
  input: MaterialImportInput,
): Promise<MaterialImportResult> {
  const { extraction, subjectId, selectedCandidates, questionType, questionDrafts } =
    input;

  if (!extraction || extraction.chunks.length === 0) {
    throw new MaterialOperationError(
      "VALIDATION_ERROR",
      "저장할 추출 텍스트 청크가 없습니다.",
    );
  }
  for (const cand of selectedCandidates) {
    if (!cand.name.trim()) {
      throw new MaterialOperationError(
        "VALIDATION_ERROR",
        "선택한 학습 개념 후보 중 이름이 비어 있는 항목이 있습니다.",
      );
    }
  }

  const lockKey = `${subjectId}::${extraction.contentHash}`;
  if (
    activeOperationKeys.has(lockKey) ||
    activeOperationKeys.has(extraction.documentId)
  ) {
    throw new MaterialOperationError(
      "IN_PROGRESS",
      "같은 자료의 저장 작업이 이미 진행 중입니다. 잠시만 기다려 주세요.",
    );
  }

  activeOperationKeys.add(lockKey);
  activeOperationKeys.add(extraction.documentId);

  try {
    // Phase 1 under workspace lock: validate + claim deterministic documentId + strictly persist PENDING journal
    let operation!: MaterialOperation;
    let finalDocumentId!: string;
    let finalVersion!: number;
    let chunks!: MaterialChunk[];
    let reboundCandidates!: ConceptCandidate[];

    try {
      await withWorkspaceLock(async () => {
        const initialWs = readWorkspaceState();
        const subject = getSubjectById(subjectId, initialWs);
        if (!subject) {
          throw new MaterialOperationError(
            "VALIDATION_ERROR",
            "선택한 과목을 찾을 수 없습니다.",
          );
        }

        const existingDup = initialWs.materials.find(
          (m) =>
            m.contentHash === extraction.contentHash &&
            m.subjectId === subjectId,
        );
        if (existingDup && !input.allowDuplicateAsNewVersion) {
          throw new MaterialOperationError(
            "DUPLICATE_MATERIAL",
            `이미 같은 내용의 자료('${existingDup.title}')가 등록되어 있습니다.`,
          );
        }

        const existingMaterialIds = new Set(initialWs.materials.map((m) => m.id));
        finalDocumentId = existingMaterialIds.has(extraction.documentId)
          ? generateStableId("doc")
          : extraction.documentId;
        finalVersion = existingDup ? existingDup.version + 1 : 1;

        const rebound = rebindDocumentId(
          extraction,
          finalDocumentId,
          finalVersion,
          selectedCandidates,
        );
        chunks = rebound.chunks;
        reboundCandidates = rebound.reboundCandidates;

        const startedAt = new Date().toISOString();
        operation = {
          operationId: generateStableId("op"),
          type: "IMPORT",
          documentId: finalDocumentId,
          subjectId,
          status: "PENDING",
          steps: {
            chunksWritten: false,
            workspaceCommitted: false,
          },
          ownerTabId: getTabId(),
          leaseExpiresAt: nextLeaseIso(),
          recoveryAttempts: 0,
          createdConceptIds: [],
          createdQuestionIds: [],
          createdChunkIds: chunks.map((c) => c.chunkId),
          startedAt,
          updatedAt: startedAt,
        };

        // FIX-01: Must succeed BEFORE any IndexedDB write starts!
        upsertOperationStrict(operation);
      });
    } catch (err) {
      if (err instanceof CrossTabLockError) {
        throw new MaterialOperationError("LOCKS_UNSUPPORTED", err.message);
      }
      throw err;
    }

    activeOperationKeys.add(finalDocumentId);

    // Phase 2: Hold per-operation lease lock across IDB write + final workspace commit
    return await withOperationLeaseLock(operation.operationId, async () => {
      try {
        if (importStageHookForTest) {
          await importStageHookForTest("before_idb_write", operation);
        }

        await saveMaterialChunks(finalDocumentId, chunks, {
          mode: "persistent",
          requirePersistent: true,
        });

        operation.steps = { ...operation.steps, chunksWritten: true };
        operation.leaseExpiresAt = nextLeaseIso();
        operation.updatedAt = new Date().toISOString();
        tryUpsertOperation(operation);

        if (importStageHookForTest) {
          await importStageHookForTest("after_idb_write", operation);
        }

        // Phase 3: Re-acquire cross-tab workspace lock for atomic latest-read + commit
        return await withWorkspaceLock(async () => {
          const latestWs = readWorkspaceState();
          const latestSubject = getSubjectById(subjectId, latestWs);
          if (!latestSubject) {
            throw new Error("저장 직전 선택한 과목이 삭제되었습니다.");
          }
          const latestDup = latestWs.materials.find(
            (m) =>
              m.contentHash === extraction.contentHash &&
              m.subjectId === subjectId,
          );
          if (latestDup && !input.allowDuplicateAsNewVersion) {
            throw new MaterialOperationError(
              "DUPLICATE_MATERIAL",
              `다른 탭 또는 작업에서 같은 자료('${latestDup.title}')가 이미 등록되었습니다.`,
            );
          }

          const latestConcepts = getAllConcepts(latestWs);
          const existingConceptIds = new Set(latestConcepts.map((c) => c.id));
          const newConcepts: LearningConcept[] = [];
          const newQuestions: LearningQuestion[] = [];
          const linkedConceptIds: string[] = [];
          const resultingConcepts: LearningConcept[] = [];

          let seq = latestWs.customConcepts.length + 1;
          for (let i = 0; i < reboundCandidates.length; i++) {
            const cand = reboundCandidates[i];
            const existingMatch = cand.matchedConceptId
              ? latestConcepts.find((c) => c.id === cand.matchedConceptId)
              : undefined;

            if (existingMatch && existingMatch.title === cand.name) {
              linkedConceptIds.push(existingMatch.id);
              resultingConcepts.push(existingMatch);
            } else {
              const { concept, question } = buildUserConceptAndQuestion({
                subject: latestSubject,
                existingIds: existingConceptIds,
                customSequenceNumber: seq++,
                unit: extraction.title,
                title: cand.name,
                description: `'${extraction.title}' (${cand.pageNumbers.map((p) => `${p}쪽`).join(", ")})에서 선택한 학습 개념`,
                explainQuestion:
                  questionDrafts[cand.candidateId] ||
                  buildTemplateQuestionDraft(cand.name, questionType),
                questionType,
                linkedMaterialIds: [finalDocumentId],
                linkedChunkIds: cand.chunkIds,
              });
              existingConceptIds.add(concept.id);
              newConcepts.push(concept);
              newQuestions.push(question);
              linkedConceptIds.push(concept.id);
              resultingConcepts.push(concept);
              operation.createdConceptIds.push(concept.id);
              operation.createdQuestionIds = [
                ...(operation.createdQuestionIds ?? []),
                question.id,
              ];
            }

            if (i === 0 && importStageHookForTest) {
              operation.leaseExpiresAt = nextLeaseIso();
              operation.updatedAt = new Date().toISOString();
              tryUpsertOperation(operation);
              await importStageHookForTest("during_concept_build", operation);
            }
          }

          operation.leaseExpiresAt = nextLeaseIso();
          operation.updatedAt = new Date().toISOString();
          upsertOperationStrict(operation);

          const materialMeta: LearningMaterial = {
            ...toLearningMaterialMeta(
              { ...extraction, documentId: finalDocumentId, chunks },
              subjectId,
              [...new Set(linkedConceptIds)],
              "persisted",
            ),
            version: latestDup ? latestDup.version + 1 : finalVersion,
          };

          const allNextConceptIds = new Set([
            ...latestConcepts.map((c) => c.id),
            ...newConcepts.map((c) => c.id),
          ]);
          for (const cid of materialMeta.linkedConceptIds) {
            if (!allNextConceptIds.has(cid)) {
              throw new Error(
                `참조 무결성 오류: 개념 '${cid}'을(를) 찾을 수 없습니다.`,
              );
            }
          }
          if (latestWs.materials.some((m) => m.id === materialMeta.id)) {
            throw new Error(`중복 문서 식별자 충돌: '${materialMeta.id}'`);
          }

          const nextWorkspace: WorkspaceState = {
            ...latestWs,
            customConcepts: [...latestWs.customConcepts, ...newConcepts],
            customQuestions: [...latestWs.customQuestions, ...newQuestions],
            materials: [materialMeta, ...latestWs.materials],
          };

          if (importStageHookForTest) {
            await importStageHookForTest("before_workspace_commit", operation);
          }

          writeWorkspaceState(nextWorkspace);

          operation.steps = { ...operation.steps, workspaceCommitted: true };
          operation.status = "COMMITTED";
          operation.leaseExpiresAt = undefined;
          operation.updatedAt = new Date().toISOString();
          tryUpsertOperation(operation);

          return {
            material: materialMeta,
            concepts: resultingConcepts,
            operation,
          };
        });
      } catch (err) {
        // FIX-02: Targeted compensation under workspace lock; if compensation fails, mark RECOVERY_REQUIRED!
        const compensation = await withWorkspaceLock(() =>
          compensateImportOperation(operation),
        ).catch((lockErr) => ({
          ok: false,
          error:
            lockErr instanceof Error
              ? lockErr.message
              : "복구 잠금 획득 실패",
        }));

        const errorMsg =
          err instanceof Error
            ? err.message
            : "자료 저장 중 오류가 발생했습니다.";
        operation.status = compensation.ok ? "ROLLED_BACK" : "RECOVERY_REQUIRED";
        operation.compensated = compensation.ok;
        operation.leaseExpiresAt = undefined;
        operation.errorMessage = compensation.ok
          ? errorMsg
          : `${errorMsg} (복구 필요: ${compensation.error})`;
        operation.updatedAt = new Date().toISOString();
        tryUpsertOperation(operation);

        if (err instanceof MaterialOperationError) {
          throw new MaterialOperationError(err.code, err.message, {
            operationId: operation.operationId,
            compensated: compensation.ok,
            recoveryError: compensation.error,
          });
        }
        if (err instanceof MaterialStorageError) {
          throw new MaterialOperationError(
            err.code === "IDB_UNAVAILABLE" ? "IDB_UNAVAILABLE" : "IDB_WRITE_FAILED",
            err.message,
            {
              operationId: operation.operationId,
              compensated: compensation.ok,
              recoveryError: compensation.error,
            },
          );
        }
        throw new MaterialOperationError("COMMIT_FAILED", errorMsg, {
          operationId: operation.operationId,
          compensated: compensation.ok,
          recoveryError: compensation.error,
        });
      } finally {
        activeOperationKeys.delete(finalDocumentId);
      }
    });
  } finally {
    activeOperationKeys.delete(lockKey);
    activeOperationKeys.delete(extraction.documentId);
  }
}

/**
 * Registers a material strictly in temporary session memory when IndexedDB is unavailable
 * and the user explicitly chooses "임시 이용".
 * NEVER writes this material into permanent LocalStorage `workspace.materials`.
 */
export async function registerTemporaryMaterial(input: {
  extraction: DocumentExtractionResult;
  subjectId: string;
}): Promise<{ material: LearningMaterial; warning: string }> {
  const tempDocId = generateStableId("tmpdoc");
  const chunks: MaterialChunk[] = input.extraction.chunks.map((c, idx) => ({
    ...c,
    documentId: tempDocId,
    chunkId: `${tempDocId}-p${c.pageNumber}-c${idx + 1}`,
  }));
  const res = await saveMaterialChunks(tempDocId, chunks, { mode: "temporary" });
  const material = toLearningMaterialMeta(
    { ...input.extraction, documentId: tempDocId, chunks },
    input.subjectId,
    [],
    "temporary",
  );
  saveTemporaryMaterialMeta(material);
  return {
    material,
    warning:
      res.warning ??
      "임시 이용 자료입니다. 새로고침하면 원문과 목록이 사라집니다.",
  };
}

function applyMaterialDeletionToWorkspace(
  latest: WorkspaceState,
  materialId: string,
): WorkspaceState {
  const chunkPrefix = `${materialId}-`;
  return {
    ...latest,
    materials: latest.materials.filter((m) => m.id !== materialId),
    customConcepts: latest.customConcepts.map((c) => ({
      ...c,
      linkedMaterialIds: (c.linkedMaterialIds ?? []).filter(
        (id) => id !== materialId,
      ),
      linkedChunkIds: (c.linkedChunkIds ?? []).filter(
        (cid) => !cid.startsWith(chunkPrefix),
      ),
    })),
    customQuestions: latest.customQuestions.map((q) => ({
      ...q,
      evidenceIds: (q.evidenceIds ?? []).filter(
        (cid) => !cid.startsWith(chunkPrefix),
      ),
    })),
  };
}

/**
 * Atomic material deletion with FIX-01/02/03:
 * - Strictly persists PENDING journal BEFORE removing chunks
 * - Uses cross-tab Web Locks + per-op lease lock
 * - On failure, marks RECOVERY_REQUIRED (forward recovery completes the user-approved deletion safely
 *   without falsely promising to restore already-removed chunks!)
 */
export async function deleteMaterialTransaction(
  materialId: string,
): Promise<{ state: WorkspaceState; operation: MaterialOperation }> {
  const startedAt = new Date().toISOString();
  const operation: MaterialOperation = {
    operationId: generateStableId("op"),
    type: "DELETE",
    documentId: materialId,
    status: "PENDING",
    steps: { chunksDeleted: false, metadataDeleted: false },
    ownerTabId: getTabId(),
    leaseExpiresAt: nextLeaseIso(),
    recoveryAttempts: 0,
    createdConceptIds: [],
    createdChunkIds: [],
    startedAt,
    updatedAt: startedAt,
  };

  try {
    await withWorkspaceLock(() => {
      upsertOperationStrict(operation);
    });
  } catch (err) {
    if (err instanceof CrossTabLockError) {
      throw new MaterialOperationError("LOCKS_UNSUPPORTED", err.message);
    }
    throw err;
  }

  return withOperationLeaseLock(operation.operationId, async () => {
    try {
      await deleteMaterialChunks(materialId);
      removeTemporaryMaterial(materialId);
      operation.steps = { ...operation.steps, chunksDeleted: true };
      operation.leaseExpiresAt = nextLeaseIso();
      operation.updatedAt = new Date().toISOString();
      tryUpsertOperation(operation);

      const next = await withWorkspaceLock(() => {
        const latest = readWorkspaceState();
        const updated = applyMaterialDeletionToWorkspace(latest, materialId);
        writeWorkspaceState(updated);
        return updated;
      });

      operation.steps = { ...operation.steps, metadataDeleted: true };
      operation.status = "COMMITTED";
      operation.leaseExpiresAt = undefined;
      operation.updatedAt = new Date().toISOString();
      tryUpsertOperation(operation);
      return { state: next, operation };
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "자료 삭제 중 오류가 발생했습니다.";
      // FIX-02: Mark RECOVERY_REQUIRED so startup/manual recovery can safely finish or clean up!
      operation.status = "RECOVERY_REQUIRED";
      operation.compensated = false;
      operation.leaseExpiresAt = undefined;
      operation.errorMessage = msg;
      operation.updatedAt = new Date().toISOString();
      tryUpsertOperation(operation);
      throw new MaterialOperationError("DELETE_FAILED", msg, {
        operationId: operation.operationId,
        compensated: false,
        recoveryError: msg,
      });
    }
  });
}

function applySubjectDeletionToWorkspace(
  latest: WorkspaceState,
  subjectId: string,
  targetMaterialIds: string[],
): WorkspaceState {
  const matSet = new Set(targetMaterialIds);
  const removedConceptIds = new Set(
    latest.customConcepts
      .filter((c) => c.subjectId === subjectId)
      .map((c) => c.id),
  );
  return {
    ...latest,
    customSubjects: latest.customSubjects.filter((s) => s.id !== subjectId),
    customConcepts: latest.customConcepts
      .filter((c) => c.subjectId !== subjectId)
      .map((c) => ({
        ...c,
        linkedMaterialIds: (c.linkedMaterialIds ?? []).filter(
          (id) => !matSet.has(id),
        ),
        linkedChunkIds: (c.linkedChunkIds ?? []).filter(
          (cid) => !targetMaterialIds.some((mid) => cid.startsWith(`${mid}-`)),
        ),
      })),
    materials: latest.materials.filter(
      (m) => m.subjectId !== subjectId && !matSet.has(m.id),
    ),
    customQuestions: latest.customQuestions.filter(
      (q) => !removedConceptIds.has(q.conceptId),
    ),
    studyPlans: latest.studyPlans.filter((p) => p.subjectId !== subjectId),
  };
}

/**
 * FIX-02 & FIX-03: Journaled subject deletion with forward-recovery for multi-material cleanup.
 * Preserves ALL historical learning sessions and attempt questionSnapshots cleanly.
 */
export async function deleteSubjectTransaction(
  subjectId: string,
): Promise<{ state: WorkspaceState; operation: MaterialOperation }> {
  let operation!: MaterialOperation;
  let targetMaterialIds: string[] = [];

  try {
    await withWorkspaceLock(() => {
      const ws = readWorkspaceState();
      const subj = getSubjectById(subjectId, ws);
      if (subj?.isBuiltIn) {
        throw new MaterialOperationError(
          "VALIDATION_ERROR",
          "기본 제공 과목은 삭제할 수 없습니다.",
        );
      }
      targetMaterialIds = ws.materials
        .filter((m) => m.subjectId === subjectId)
        .map((m) => m.id);
      const startedAt = new Date().toISOString();
      operation = {
        operationId: generateStableId("op"),
        type: "DELETE_SUBJECT",
        documentId: `subject:${subjectId}`,
        subjectId,
        targetMaterialIds,
        deletedMaterialIds: [],
        status: "PENDING",
        steps: { chunksDeleted: false, metadataDeleted: false },
        ownerTabId: getTabId(),
        leaseExpiresAt: nextLeaseIso(),
        recoveryAttempts: 0,
        createdConceptIds: [],
        createdChunkIds: [],
        startedAt,
        updatedAt: startedAt,
      };
      upsertOperationStrict(operation);
    });
  } catch (err) {
    if (err instanceof CrossTabLockError) {
      throw new MaterialOperationError("LOCKS_UNSUPPORTED", err.message);
    }
    throw err;
  }

  return withOperationLeaseLock(operation.operationId, async () => {
    try {
      if (subjectDeleteHookForTest) {
        await subjectDeleteHookForTest("before_first_material_delete", operation);
      }

      for (let i = 0; i < targetMaterialIds.length; i++) {
        const matId = targetMaterialIds[i];
        await deleteMaterialChunks(matId);
        removeTemporaryMaterial(matId);
        operation.deletedMaterialIds = [
          ...(operation.deletedMaterialIds ?? []),
          matId,
        ];
        operation.leaseExpiresAt = nextLeaseIso();
        operation.updatedAt = new Date().toISOString();
        tryUpsertOperation(operation);
        if (i === 0 && subjectDeleteHookForTest) {
          await subjectDeleteHookForTest("after_first_material_delete", operation);
        }
      }

      operation.steps = { ...operation.steps, chunksDeleted: true };

      if (subjectDeleteHookForTest) {
        await subjectDeleteHookForTest("before_workspace_commit", operation);
      }

      const next = await withWorkspaceLock(() => {
        const latest = readWorkspaceState();
        const updated = applySubjectDeletionToWorkspace(
          latest,
          subjectId,
          targetMaterialIds,
        );
        writeWorkspaceState(updated);
        return updated;
      });

      operation.steps = { ...operation.steps, metadataDeleted: true };
      operation.status = "COMMITTED";
      operation.leaseExpiresAt = undefined;
      operation.updatedAt = new Date().toISOString();
      tryUpsertOperation(operation);
      return { state: next, operation };
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "과목 삭제 중 오류가 발생했습니다.";
      operation.status = "RECOVERY_REQUIRED";
      operation.compensated = false;
      operation.leaseExpiresAt = undefined;
      operation.errorMessage = `과목 삭제가 중단되어 전진 복구가 필요합니다 (${msg}).`;
      operation.updatedAt = new Date().toISOString();
      tryUpsertOperation(operation);
      throw new MaterialOperationError("DELETE_FAILED", msg, {
        operationId: operation.operationId,
        compensated: false,
        recoveryError: msg,
      });
    }
  });
}

export interface RecoverySummary {
  recoveredCount: number;
  rolledBackIds: string[];
  finalizedIds: string[];
  failedIds: string[];
  skippedActiveIds: string[];
  journalCorrupt?: boolean;
  journalError?: string;
}

/**
 * FIX-01/02/03: Idempotent startup/manual recovery for BOTH `PENDING` and `RECOVERY_REQUIRED` operations.
 * - Probes active cross-tab operation lease locks so an in-flight operation in another tab is NEVER mistaken as crashed (STB-06).
 * - Never deletes already-committed healthy data.
 * - Uses forward-recovery for interrupted `DELETE` and `DELETE_SUBJECT` operations (never promises impossible chunk rollback).
 */
export async function recoverPendingMaterialOperations(options?: {
  nowMs?: number;
}): Promise<RecoverySummary> {
  const nowMs = options?.nowMs ?? Date.now();
  const read = readMaterialOperationsDetailed();
  if (read.status === "corrupt") {
    return {
      recoveredCount: 0,
      rolledBackIds: [],
      finalizedIds: [],
      failedIds: [],
      skippedActiveIds: [],
      journalCorrupt: true,
      journalError: read.error,
    };
  }

  const recoverable = read.operations.filter(
    (op) =>
      op.status === "PENDING" ||
      op.status === "RECOVERY_REQUIRED" ||
      op.status === "RECOVERING",
  );
  const rolledBackIds: string[] = [];
  const finalizedIds: string[] = [];
  const failedIds: string[] = [];
  const skippedActiveIds: string[] = [];

  for (const op of recoverable) {
    // STB-06: Skip if another live tab holds the operation lock or an active unexpired lease
    const activeElsewhere = await isOperationActivelyLocked(
      op.operationId,
      op.leaseExpiresAt,
      nowMs,
    );
    if (activeElsewhere) {
      skippedActiveIds.push(op.operationId);
      continue;
    }

    try {
      await withWorkspaceLock(async () => {
        op.status = "RECOVERING";
        op.recoveryAttempts = (op.recoveryAttempts ?? 0) + 1;
        op.ownerTabId = getTabId();
        op.leaseExpiresAt = nextLeaseIso(nowMs);
        op.updatedAt = new Date().toISOString();
        tryUpsertOperation(op);

        if (op.type === "IMPORT") {
          const ws = readWorkspaceState();
          const meta = ws.materials.find((m) => m.id === op.documentId);
          const lookup = await getMaterialChunksDetailed(op.documentId, {
            bypassCache: true,
          });

          const isComplete =
            Boolean(meta) &&
            lookup.status === "found" &&
            lookup.source === "indexeddb" &&
            lookup.chunks.length === (meta?.chunkCount ?? -1);

          if (isComplete) {
            op.steps = { chunksWritten: true, workspaceCommitted: true };
            op.status = "COMMITTED";
            op.leaseExpiresAt = undefined;
            op.updatedAt = new Date().toISOString();
            tryUpsertOperation(op);
            finalizedIds.push(op.operationId);
          } else {
            const comp = await compensateImportOperation(op);
            op.status = comp.ok ? "ROLLED_BACK" : "RECOVERY_REQUIRED";
            op.compensated = comp.ok;
            op.leaseExpiresAt = undefined;
            op.errorMessage = comp.ok
              ? "중단된 미완료 저장 작업을 안전하게 정리했습니다."
              : `중단된 저장 작업 복구 실패(재시도 필요): ${comp.error}`;
            op.updatedAt = new Date().toISOString();
            tryUpsertOperation(op);
            if (comp.ok) rolledBackIds.push(op.operationId);
            else failedIds.push(op.operationId);
          }
        } else if (op.type === "DELETE") {
          try {
            // Forward-recovery: finish the user-approved material deletion safely and idempotently
            await deleteMaterialChunks(op.documentId);
            removeTemporaryMaterial(op.documentId);
            const latest = readWorkspaceState();
            const next = applyMaterialDeletionToWorkspace(latest, op.documentId);
            writeWorkspaceState(next);

            op.steps = { chunksDeleted: true, metadataDeleted: true };
            op.status = "COMMITTED";
            op.compensated = true;
            op.leaseExpiresAt = undefined;
            op.errorMessage = undefined;
            op.updatedAt = new Date().toISOString();
            tryUpsertOperation(op);
            finalizedIds.push(op.operationId);
          } catch (err) {
            op.status = "RECOVERY_REQUIRED";
            op.compensated = false;
            op.leaseExpiresAt = undefined;
            op.errorMessage =
              err instanceof Error ? err.message : "중단된 삭제 전진 복구 실패";
            op.updatedAt = new Date().toISOString();
            tryUpsertOperation(op);
            failedIds.push(op.operationId);
          }
        } else if (op.type === "DELETE_SUBJECT" && op.subjectId) {
          try {
            const targets = op.targetMaterialIds ?? [];
            const alreadyDeleted = new Set(op.deletedMaterialIds ?? []);
            for (const matId of targets) {
              if (!alreadyDeleted.has(matId)) {
                await deleteMaterialChunks(matId);
                removeTemporaryMaterial(matId);
                alreadyDeleted.add(matId);
                op.deletedMaterialIds = [...alreadyDeleted];
              }
            }
            const latest = readWorkspaceState();
            const next = applySubjectDeletionToWorkspace(
              latest,
              op.subjectId,
              targets,
            );
            writeWorkspaceState(next);

            op.steps = { chunksDeleted: true, metadataDeleted: true };
            op.status = "COMMITTED";
            op.compensated = true;
            op.leaseExpiresAt = undefined;
            op.errorMessage = undefined;
            op.updatedAt = new Date().toISOString();
            tryUpsertOperation(op);
            finalizedIds.push(op.operationId);
          } catch (err) {
            op.status = "RECOVERY_REQUIRED";
            op.compensated = false;
            op.leaseExpiresAt = undefined;
            op.errorMessage =
              err instanceof Error
                ? err.message
                : "중단된 과목 삭제 전진 복구 실패";
            op.updatedAt = new Date().toISOString();
            tryUpsertOperation(op);
            failedIds.push(op.operationId);
          }
        }
      });
    } catch {
      failedIds.push(op.operationId);
    }
  }

  return {
    recoveredCount: rolledBackIds.length + finalizedIds.length,
    rolledBackIds,
    finalizedIds,
    failedIds,
    skippedActiveIds,
  };
}

export interface MaterialAuditEntry {
  materialId: string;
  status: "persisted" | "missing_content" | "read_error";
  chunkCount: number;
  error?: string;
}

/**
 * Verifies persisted material metadata against actual IndexedDB chunks.
 * Strictly distinguishes `missing_content` (0 chunks in readable IDB) from `read_error` (IDB query failed).
 * Never deletes user learning history!
 */
export async function auditPersistedMaterials(
  materials: LearningMaterial[] = readWorkspaceState().materials,
): Promise<MaterialAuditEntry[]> {
  const results: MaterialAuditEntry[] = [];
  for (const mat of materials) {
    const lookup = await getMaterialChunksDetailed(mat.id, { bypassCache: true });
    if (lookup.status === "found") {
      results.push({
        materialId: mat.id,
        status: "persisted",
        chunkCount: lookup.chunks.length,
      });
    } else if (lookup.status === "missing") {
      results.push({
        materialId: mat.id,
        status: "missing_content",
        chunkCount: 0,
      });
    } else {
      results.push({
        materialId: mat.id,
        status: "read_error",
        chunkCount: 0,
        error: lookup.error,
      });
    }
  }
  return results;
}
