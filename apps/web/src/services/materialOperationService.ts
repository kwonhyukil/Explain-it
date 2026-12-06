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
const MAX_HISTORY_OPS = 25;

/**
 * In-flight lock keyed by `(subjectId::contentHash)` and `documentId` to prevent
 * double-click or concurrent duplicate material registrations.
 */
const activeOperationKeys = new Set<string>();

export type MaterialImportStage =
  | "before_idb_write"
  | "after_idb_write"
  | "during_concept_build"
  | "before_workspace_commit";

let importStageHookForTest:
  | ((stage: MaterialImportStage, op: MaterialOperation) => void | Promise<void>)
  | null = null;

export function __setMaterialImportHookForTest(
  hook:
    | ((stage: MaterialImportStage, op: MaterialOperation) => void | Promise<void>)
    | null,
): void {
  importStageHookForTest = hook;
}

export function readMaterialOperations(): MaterialOperation[] {
  try {
    const raw = localStorage.getItem(OPS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MaterialOperation[]) : [];
  } catch {
    return [];
  }
}

export function writeMaterialOperations(ops: MaterialOperation[]): void {
  try {
    const trimmed = ops.slice(0, MAX_HISTORY_OPS);
    localStorage.setItem(OPS_KEY, JSON.stringify(trimmed));
  } catch {
    // Best-effort journal write
  }
}

export function clearMaterialOperations(): void {
  try {
    localStorage.removeItem(OPS_KEY);
  } catch {
    // Ignore
  }
}

function upsertOperation(op: MaterialOperation): void {
  const existing = readMaterialOperations();
  const idx = existing.findIndex((item) => item.operationId === op.operationId);
  if (idx >= 0) {
    existing[idx] = op;
  } else {
    existing.unshift(op);
  }
  writeMaterialOperations(existing);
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
 * Uses a write-ahead MaterialOperation journal, verifies permanent IndexedDB storage before committing,
 * re-reads latest WorkspaceState right before commit (tab-safe), and performs targeted compensation on any failure.
 */
export async function importMaterialTransaction(
  input: MaterialImportInput,
): Promise<MaterialImportResult> {
  const { extraction, subjectId, selectedCandidates, questionType, questionDrafts } =
    input;

  // 1-2. Validate inputs & subject existence
  if (!extraction || extraction.chunks.length === 0) {
    throw new MaterialOperationError(
      "VALIDATION_ERROR",
      "저장할 추출 텍스트 청크가 없습니다.",
    );
  }
  const initialWs = readWorkspaceState();
  const subject = getSubjectById(subjectId, initialWs);
  if (!subject) {
    throw new MaterialOperationError(
      "VALIDATION_ERROR",
      "선택한 과목을 찾을 수 없습니다.",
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

  // 3. Check duplicate & in-flight lock (prevents double-click duplicate registration)
  const lockKey = `${subjectId}::${extraction.contentHash}`;
  if (activeOperationKeys.has(lockKey) || activeOperationKeys.has(extraction.documentId)) {
    throw new MaterialOperationError(
      "IN_PROGRESS",
      "같은 자료의 저장 작업이 이미 진행 중입니다. 잠시만 기다려 주세요.",
    );
  }

  const existingDup = initialWs.materials.find(
    (m) =>
      m.contentHash === extraction.contentHash && m.subjectId === subjectId,
  );
  if (existingDup && !input.allowDuplicateAsNewVersion) {
    throw new MaterialOperationError(
      "DUPLICATE_MATERIAL",
      `이미 같은 내용의 자료('${existingDup.title}')가 등록되어 있습니다.`,
    );
  }

  // 4. Finalize documentId & version deterministically BEFORE writing chunks so IDB and LocalStorage IDs always match
  const existingMaterialIds = new Set(initialWs.materials.map((m) => m.id));
  const finalDocumentId = existingMaterialIds.has(extraction.documentId)
    ? generateStableId("doc")
    : extraction.documentId;
  const finalVersion = existingDup ? existingDup.version + 1 : 1;

  const { chunks, reboundCandidates } = rebindDocumentId(
    extraction,
    finalDocumentId,
    finalVersion,
    selectedCandidates,
  );

  // 5-6. Create PENDING journal entry
  const startedAt = new Date().toISOString();
  const operation: MaterialOperation = {
    operationId: generateStableId("op"),
    type: "IMPORT",
    documentId: finalDocumentId,
    status: "PENDING",
    createdConceptIds: [],
    createdQuestionIds: [],
    createdChunkIds: chunks.map((c) => c.chunkId),
    startedAt,
    updatedAt: startedAt,
  };

  activeOperationKeys.add(lockKey);
  activeOperationKeys.add(finalDocumentId);
  upsertOperation(operation);

  try {
    if (importStageHookForTest) {
      await importStageHookForTest("before_idb_write", operation);
    }

    // 7-8. Write chunks to IndexedDB and verify permanent storage
    await saveMaterialChunks(finalDocumentId, chunks, {
      mode: "persistent",
      requirePersistent: true,
    });

    if (importStageHookForTest) {
      await importStageHookForTest("after_idb_write", operation);
    }

    // 9. Re-read LATEST WorkspaceState right before preparing commit so concurrent tab edits are preserved
    const latestWs = readWorkspaceState();
    const latestSubject = getSubjectById(subjectId, latestWs);
    if (!latestSubject) {
      throw new Error("저장 직전 선택한 과목이 삭제되었습니다.");
    }
    const latestDup = latestWs.materials.find(
      (m) =>
        m.contentHash === extraction.contentHash && m.subjectId === subjectId,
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
        operation.updatedAt = new Date().toISOString();
        upsertOperation(operation);
        await importStageHookForTest("during_concept_build", operation);
      }
    }

    // Persist updated createdConceptIds into PENDING journal BEFORE final workspace commit
    operation.updatedAt = new Date().toISOString();
    upsertOperation(operation);

    const materialMeta: LearningMaterial = {
      ...toLearningMaterialMeta(
        { ...extraction, documentId: finalDocumentId, chunks },
        subjectId,
        [...new Set(linkedConceptIds)],
        "persisted",
      ),
      version: latestDup ? latestDup.version + 1 : finalVersion,
    };

    // 10. Validate referential integrity before atomic LocalStorage write
    const allNextConceptIds = new Set([
      ...latestConcepts.map((c) => c.id),
      ...newConcepts.map((c) => c.id),
    ]);
    for (const cid of materialMeta.linkedConceptIds) {
      if (!allNextConceptIds.has(cid)) {
        throw new Error(`참조 무결성 오류: 개념 '${cid}'을(를) 찾을 수 없습니다.`);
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

    // 11. Single atomic LocalStorage commit
    writeWorkspaceState(nextWorkspace);

    operation.status = "COMMITTED";
    operation.updatedAt = new Date().toISOString();
    upsertOperation(operation);

    return {
      material: materialMeta,
      concepts: resultingConcepts,
      operation,
    };
  } catch (err) {
    // Targeted compensation: rollback ONLY artifacts created by this operation
    const compensation = await compensateImportOperation(operation);
    const errorMsg =
      err instanceof Error ? err.message : "자료 저장 중 오류가 발생했습니다.";
    operation.status = "FAILED";
    operation.compensated = compensation.ok;
    operation.errorMessage = compensation.ok
      ? errorMsg
      : `${errorMsg} (복구 오류: ${compensation.error})`;
    operation.updatedAt = new Date().toISOString();
    upsertOperation(operation);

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
    activeOperationKeys.delete(lockKey);
    activeOperationKeys.delete(finalDocumentId);
  }
}

/**
 * Registers a material strictly in temporary session memory when IndexedDB is unavailable
 * and the user explicitly chooses "임시 이용" (Task 05).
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

/**
 * Atomic material deletion: deletes IndexedDB chunks FIRST and only removes
 * LocalStorage metadata/references if IndexedDB deletion succeeds (Task 04).
 * Preserves existing learning sessions and study plans cleanly.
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
    createdConceptIds: [],
    createdChunkIds: [],
    startedAt,
    updatedAt: startedAt,
  };
  upsertOperation(operation);

  try {
    // Step 1: Delete actual IndexedDB chunks first (throws on IDB delete failure!)
    await deleteMaterialChunks(materialId);
    removeTemporaryMaterial(materialId);

    // Step 2: Re-read latest workspace (tab-safe) and remove metadata + material/chunk references
    const latest = readWorkspaceState();
    const chunkPrefix = `${materialId}-`;
    const next: WorkspaceState = {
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
    writeWorkspaceState(next);

    operation.status = "COMMITTED";
    operation.updatedAt = new Date().toISOString();
    upsertOperation(operation);
    return { state: next, operation };
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "자료 삭제 중 오류가 발생했습니다.";
    operation.status = "FAILED";
    operation.errorMessage = msg;
    operation.updatedAt = new Date().toISOString();
    upsertOperation(operation);
    throw new MaterialOperationError("DELETE_FAILED", msg, {
      operationId: operation.operationId,
    });
  }
}

export interface RecoverySummary {
  recoveredCount: number;
  rolledBackIds: string[];
  finalizedIds: string[];
  failedIds: string[];
}

/**
 * Idempotent startup recovery for interrupted PENDING IMPORT/DELETE operations (Task 04).
 * Safe to invoke repeatedly across reloads.
 */
export async function recoverPendingMaterialOperations(): Promise<RecoverySummary> {
  const ops = readMaterialOperations();
  const pending = ops.filter((op) => op.status === "PENDING");
  const rolledBackIds: string[] = [];
  const finalizedIds: string[] = [];
  const failedIds: string[] = [];

  for (const op of pending) {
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
        op.status = "COMMITTED";
        op.updatedAt = new Date().toISOString();
        upsertOperation(op);
        finalizedIds.push(op.operationId);
      } else {
        const comp = await compensateImportOperation(op);
        op.status = "FAILED";
        op.compensated = comp.ok;
        op.errorMessage = comp.ok
          ? "중단된 미완료 저장 작업을 안전하게 정리했습니다."
          : `중단된 저장 작업 복구 실패: ${comp.error}`;
        op.updatedAt = new Date().toISOString();
        upsertOperation(op);
        if (comp.ok) rolledBackIds.push(op.operationId);
        else failedIds.push(op.operationId);
      }
    } else if (op.type === "DELETE") {
      try {
        await deleteMaterialChunks(op.documentId);
        const latest = readWorkspaceState();
        const chunkPrefix = `${op.documentId}-`;
        const next: WorkspaceState = {
          ...latest,
          materials: latest.materials.filter((m) => m.id !== op.documentId),
          customConcepts: latest.customConcepts.map((c) => ({
            ...c,
            linkedMaterialIds: (c.linkedMaterialIds ?? []).filter(
              (id) => id !== op.documentId,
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
        writeWorkspaceState(next);
        op.status = "COMMITTED";
        op.updatedAt = new Date().toISOString();
        upsertOperation(op);
        finalizedIds.push(op.operationId);
      } catch (err) {
        op.status = "FAILED";
        op.errorMessage =
          err instanceof Error ? err.message : "중단된 삭제 복구 실패";
        op.updatedAt = new Date().toISOString();
        upsertOperation(op);
        failedIds.push(op.operationId);
      }
    }
  }

  return {
    recoveredCount: rolledBackIds.length + finalizedIds.length,
    rolledBackIds,
    finalizedIds,
    failedIds,
  };
}

export interface MaterialAuditEntry {
  materialId: string;
  status: "persisted" | "missing_content" | "read_error";
  chunkCount: number;
  error?: string;
}

/**
 * Verifies persisted material metadata against actual IndexedDB chunks (Task 05).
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
