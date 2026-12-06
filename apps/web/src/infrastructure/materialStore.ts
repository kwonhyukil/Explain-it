import type {
  EvidenceSearchStatus,
  LearningMaterial,
  MaterialChunk,
  MaterialPersistenceStatus,
} from "../types";

const DB_NAME = "explain-it-materials-v1";
const DB_VERSION = 1;
const STORE_CHUNKS = "chunks";

export type MaterialStorageErrorCode =
  | "IDB_UNAVAILABLE"
  | "IDB_WRITE_FAILED"
  | "IDB_VERIFY_FAILED"
  | "IDB_READ_FAILED"
  | "IDB_DELETE_FAILED";

export class MaterialStorageError extends Error {
  readonly code: MaterialStorageErrorCode;

  constructor(code: MaterialStorageErrorCode, message: string) {
    super(message);
    this.name = "MaterialStorageError";
    this.code = code;
  }
}

export interface PersistentChunkBackend {
  putChunks(documentId: string, chunks: MaterialChunk[]): Promise<void>;
  getChunks(documentId: string): Promise<MaterialChunk[]>;
  getAllChunks(): Promise<MaterialChunk[]>;
  deleteChunks(documentId: string): Promise<void>;
  clearAll(): Promise<void>;
}

/**
 * In-memory cache for verified persisted IndexedDB chunks (cleared on reload).
 */
const persistedCache = new Map<string, MaterialChunk[]>();

/**
 * Session-only temporary storage strictly separated from persistent IndexedDB.
 * Temporary materials and their chunks disappear cleanly on reload without leaving orphan LocalStorage metadata.
 */
const temporaryChunks = new Map<string, MaterialChunk[]>();
const temporaryMaterials = new Map<string, LearningMaterial>();

let forceStorageFailureForTest = false;
let mockPersistentBackend: PersistentChunkBackend | null = null;

export function __setMaterialStoreFailureForTest(fail: boolean): void {
  forceStorageFailureForTest = fail;
}

export function __setMockPersistentBackendForTest(
  backend: PersistentChunkBackend | null,
): void {
  mockPersistentBackend = backend;
}

/**
 * Simulates a page reload in tests: clears all in-memory caches and temporary session-only materials
 * while preserving the underlying persistent backend (IndexedDB / mock persistent backend).
 */
export function __simulateReloadMaterialStoreForTest(): void {
  persistedCache.clear();
  temporaryChunks.clear();
  temporaryMaterials.clear();
}

export function createInMemoryPersistentBackendForTest(options?: {
  failWrite?: () => boolean;
  failRead?: () => boolean;
  failDelete?: () => boolean;
  corruptCountOnVerify?: () => boolean;
}): PersistentChunkBackend {
  const disk = new Map<string, MaterialChunk[]>();
  return {
    async putChunks(documentId, chunks) {
      if (options?.failWrite?.()) {
        throw new Error("Simulated IndexedDB write failure");
      }
      disk.set(
        documentId,
        chunks.map((c) => ({ ...c })),
      );
    },
    async getChunks(documentId) {
      if (options?.failRead?.()) {
        throw new Error("Simulated IndexedDB read failure");
      }
      const list = disk.get(documentId) ?? [];
      if (options?.corruptCountOnVerify?.() && list.length > 0) {
        return list.slice(0, list.length - 1);
      }
      return list.map((c) => ({ ...c }));
    },
    async getAllChunks() {
      if (options?.failRead?.()) {
        throw new Error("Simulated IndexedDB read failure");
      }
      return [...disk.values()].flat().map((c) => ({ ...c }));
    },
    async deleteChunks(documentId) {
      if (options?.failDelete?.()) {
        throw new Error("Simulated IndexedDB delete failure");
      }
      disk.delete(documentId);
    },
    async clearAll() {
      disk.clear();
    },
  };
}

export function isIndexedDbAvailable(): boolean {
  if (mockPersistentBackend) return true;
  try {
    return typeof indexedDB !== "undefined" && indexedDB !== null;
  } catch {
    return false;
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined" || indexedDB === null) {
      reject(
        new MaterialStorageError(
          "IDB_UNAVAILABLE",
          "브라우저 영구 저장소(IndexedDB)를 사용할 수 없습니다.",
        ),
      );
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_CHUNKS)) {
        const store = db.createObjectStore(STORE_CHUNKS, { keyPath: "chunkId" });
        store.createIndex("by_document", "documentId", { unique: false });
        store.createIndex("by_subject", "subjectId", { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(
        request.error ??
          new MaterialStorageError(
            "IDB_UNAVAILABLE",
            "IndexedDB를 열지 못했습니다.",
          ),
      );
  });
}

async function idbPutChunks(
  documentId: string,
  chunks: MaterialChunk[],
): Promise<void> {
  if (mockPersistentBackend) {
    await mockPersistentBackend.putChunks(documentId, chunks);
    return;
  }
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_CHUNKS, "readwrite");
      const store = tx.objectStore(STORE_CHUNKS);
      const idx = store.index("by_document");
      const cursorReq = idx.openCursor(IDBKeyRange.only(documentId));

      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          cursor.delete();
          cursor.continue();
        } else {
          for (const chunk of chunks) {
            store.put(chunk);
          }
        }
      };
      cursorReq.onerror = () => reject(cursorReq.error);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("IndexedDB write failed"));
      tx.onabort = () =>
        reject(
          tx.error ??
            new Error(
              "브라우저 저장 공간이 부족해 자료 원문을 저장하지 못했습니다.",
            ),
        );
    });
  } finally {
    db.close();
  }
}

async function idbGetChunks(documentId: string): Promise<MaterialChunk[]> {
  if (mockPersistentBackend) {
    return mockPersistentBackend.getChunks(documentId);
  }
  const db = await openDb();
  try {
    return await new Promise<MaterialChunk[]>((resolve, reject) => {
      const tx = db.transaction(STORE_CHUNKS, "readonly");
      const store = tx.objectStore(STORE_CHUNKS);
      const idx = store.index("by_document");
      const req = idx.getAll(IDBKeyRange.only(documentId));
      req.onsuccess = () => resolve((req.result as MaterialChunk[]) ?? []);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

async function idbGetAllChunks(): Promise<MaterialChunk[]> {
  if (mockPersistentBackend) {
    return mockPersistentBackend.getAllChunks();
  }
  const db = await openDb();
  try {
    return await new Promise<MaterialChunk[]>((resolve, reject) => {
      const tx = db.transaction(STORE_CHUNKS, "readonly");
      const store = tx.objectStore(STORE_CHUNKS);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as MaterialChunk[]) ?? []);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

async function idbDeleteChunks(documentId: string): Promise<void> {
  if (mockPersistentBackend) {
    await mockPersistentBackend.deleteChunks(documentId);
    return;
  }
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_CHUNKS, "readwrite");
      const store = tx.objectStore(STORE_CHUNKS);
      const idx = store.index("by_document");
      const cursorReq = idx.openCursor(IDBKeyRange.only(documentId));
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          cursor.delete();
          cursor.continue();
        }
      };
      cursorReq.onerror = () => reject(cursorReq.error);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("IndexedDB delete failed"));
      tx.onabort = () => reject(tx.error ?? new Error("IndexedDB delete aborted"));
    });
  } finally {
    db.close();
  }
}

export interface SaveChunksResult {
  backend: "indexeddb" | "memory_temporary";
  persistenceStatus: MaterialPersistenceStatus;
  savedCount: number;
  warning?: string;
}

export interface SaveChunksOptions {
  mode?: "persistent" | "temporary";
  /** When true, throws IDB_UNAVAILABLE instead of falling back to temporary memory. */
  requirePersistent?: boolean;
}

export async function saveMaterialChunks(
  documentId: string,
  chunks: MaterialChunk[],
  options?: SaveChunksOptions,
): Promise<SaveChunksResult> {
  const mode = options?.mode ?? "persistent";

  // Verify every chunk belongs to this documentId before storing
  if (chunks.some((c) => c.documentId !== documentId)) {
    throw new MaterialStorageError(
      "IDB_VERIFY_FAILED",
      "자료 청크의 문서 식별자(documentId)가 메타데이터와 일치하지 않습니다.",
    );
  }

  if (mode === "temporary") {
    temporaryChunks.set(
      documentId,
      chunks.map((c) => ({ ...c })),
    );
    return {
      backend: "memory_temporary",
      persistenceStatus: "temporary",
      savedCount: chunks.length,
      warning:
        "임시 이용 모드로 현재 세션 메모리에만 원문을 보관합니다. 새로고침하면 자료가 사라집니다.",
    };
  }

  if (forceStorageFailureForTest) {
    throw new MaterialStorageError(
      "IDB_WRITE_FAILED",
      "로컬 자료 저장소(IndexedDB)에 기록하지 못했습니다. 브라우저 저장 공간과 권한을 확인해 주세요.",
    );
  }

  if (!isIndexedDbAvailable()) {
    if (options?.requirePersistent) {
      throw new MaterialStorageError(
        "IDB_UNAVAILABLE",
        "브라우저 영구 저장소(IndexedDB)를 사용할 수 없습니다. 저장 재시도, 임시 이용 또는 등록 취소를 선택해 주세요.",
      );
    }
    temporaryChunks.set(
      documentId,
      chunks.map((c) => ({ ...c })),
    );
    return {
      backend: "memory_temporary",
      persistenceStatus: "temporary",
      savedCount: chunks.length,
      warning:
        "IndexedDB를 사용할 수 없어 현재 세션 임시 메모리로만 원문을 보관합니다.",
    };
  }

  try {
    await idbPutChunks(documentId, chunks);
    // Post-write verification: confirm persisted chunk count & documentId consistency
    const verified = await idbGetChunks(documentId);
    if (
      verified.length !== chunks.length ||
      verified.some((c) => c.documentId !== documentId)
    ) {
      throw new MaterialStorageError(
        "IDB_VERIFY_FAILED",
        `영구 저장 검증에 실패했습니다 (기대 ${chunks.length}개, 실제 ${verified.length}개).`,
      );
    }
    const sorted = [...verified].sort(
      (a, b) => a.pageNumber - b.pageNumber || a.paragraphIndex - b.paragraphIndex,
    );
    persistedCache.set(documentId, sorted);
    temporaryChunks.delete(documentId);
    return {
      backend: "indexeddb",
      persistenceStatus: "persisted",
      savedCount: verified.length,
    };
  } catch (err) {
    persistedCache.delete(documentId);
    if (err instanceof MaterialStorageError) throw err;
    const msg = err instanceof Error ? err.message : "IndexedDB 저장 오류";
    throw new MaterialStorageError(
      "IDB_WRITE_FAILED",
      `로컬 자료 저장소(IndexedDB) 영구 저장에 실패했습니다 (${msg}).`,
    );
  }
}

export type ChunkLookupResult =
  | { status: "found"; chunks: MaterialChunk[]; source: "indexeddb" | "temporary" }
  | { status: "missing"; chunks: [] }
  | { status: "read_error"; chunks: []; error: string };

/**
 * Distinguishes actual missing chunks from IndexedDB read errors (Task 05).
 */
export async function getMaterialChunksDetailed(
  documentId: string,
  options?: { bypassCache?: boolean },
): Promise<ChunkLookupResult> {
  if (temporaryChunks.has(documentId)) {
    const temp = temporaryChunks.get(documentId)!;
    return temp.length > 0
      ? { status: "found", chunks: temp, source: "temporary" }
      : { status: "missing", chunks: [] };
  }

  if (!options?.bypassCache && persistedCache.has(documentId)) {
    const cached = persistedCache.get(documentId)!;
    return cached.length > 0
      ? { status: "found", chunks: cached, source: "indexeddb" }
      : { status: "missing", chunks: [] };
  }

  if (!isIndexedDbAvailable()) {
    return {
      status: "read_error",
      chunks: [],
      error: "IndexedDB를 사용할 수 없어 영구 저장된 원문을 조회할 수 없습니다.",
    };
  }

  try {
    const list = await idbGetChunks(documentId);
    const sorted = [...list].sort(
      (a, b) => a.pageNumber - b.pageNumber || a.paragraphIndex - b.paragraphIndex,
    );
    if (sorted.length === 0) {
      persistedCache.delete(documentId);
      return { status: "missing", chunks: [] };
    }
    persistedCache.set(documentId, sorted);
    return { status: "found", chunks: sorted, source: "indexeddb" };
  } catch (err) {
    return {
      status: "read_error",
      chunks: [],
      error:
        err instanceof Error
          ? err.message
          : "IndexedDB에서 자료 원문을 읽는 중 오류가 발생했습니다.",
    };
  }
}

export async function getMaterialChunks(
  documentId: string,
): Promise<MaterialChunk[]> {
  const result = await getMaterialChunksDetailed(documentId);
  return result.chunks;
}

export interface MaterialChunkSearchLoadResult {
  status: EvidenceSearchStatus;
  chunks: MaterialChunk[];
  /** True ONLY when IndexedDB read succeeded cleanly (never true on cached_partial, idb_error, or temporary_only). */
  usableForAiEvaluation: boolean;
  warning?: string;
  error?: string;
}

/**
 * FIX-05: Explicitly separates healthy IDB retrieval, empty retrieval, IDB read errors,
 * partial in-memory cache fallback, and session-only temporary materials.
 * Never disguises a partial cache hit during an IDB outage as full healthy retrieval!
 */
export async function getAllMaterialChunksWithStatus(
  filter?: { subjectId?: string; documentIds?: string[] },
): Promise<MaterialChunkSearchLoadResult> {
  const applyFilter = (list: MaterialChunk[]) =>
    list
      .filter((chunk) => {
        if (filter?.subjectId && chunk.subjectId !== filter.subjectId) {
          return false;
        }
        if (
          filter?.documentIds &&
          filter.documentIds.length > 0 &&
          !filter.documentIds.includes(chunk.documentId)
        ) {
          return false;
        }
        return true;
      })
      .sort(
        (a, b) =>
          a.documentId.localeCompare(b.documentId) ||
          a.pageNumber - b.pageNumber ||
          a.paragraphIndex - b.paragraphIndex,
      );

  const tempFiltered = applyFilter([...temporaryChunks.values()].flat());
  let idbChunks: MaterialChunk[] = [];
  let idbFailed = false;
  let idbErrorMsg: string | undefined;

  if (forceStorageFailureForTest) {
    idbFailed = true;
    idbErrorMsg = "IndexedDB 저장소 조회 중 오류가 발생했습니다.";
  } else if (!isIndexedDbAvailable()) {
    idbFailed = true;
    idbErrorMsg = "브라우저 IndexedDB를 사용할 수 없습니다.";
  } else {
    try {
      idbChunks = applyFilter(await idbGetAllChunks());
    } catch (err) {
      idbFailed = true;
      idbErrorMsg =
        err instanceof Error
          ? err.message
          : "IndexedDB 원문 조회 중 오류가 발생했습니다.";
    }
  }

  if (idbFailed) {
    const cachedFiltered = applyFilter([...persistedCache.values()].flat());
    const combined: MaterialChunk[] = [...cachedFiltered];
    const seen = new Set(combined.map((c) => c.chunkId));
    for (const c of tempFiltered) {
      if (!seen.has(c.chunkId)) combined.push(c);
    }

    if (cachedFiltered.length > 0) {
      return {
        status: "cached_partial",
        chunks: combined,
        usableForAiEvaluation: false,
        warning:
          "IndexedDB 조회에 실패해 현재 세션 캐시에 남아 있는 일부 자료만 제한적으로 검색했습니다. 전체 자료 기반 AI 평가 근거로 사용할 수 없습니다.",
        error: idbErrorMsg,
      };
    }
    if (tempFiltered.length > 0) {
      return {
        status: "temporary_only",
        chunks: tempFiltered,
        usableForAiEvaluation: false,
        warning:
          "임시 이용 자료(세션 메모리)에서만 검색했습니다. 새로고침 시 사라지며 영구 AI 평가 근거로 사용할 수 없습니다.",
        error: idbErrorMsg,
      };
    }
    return {
      status: "idb_error",
      chunks: [],
      usableForAiEvaluation: false,
      error: idbErrorMsg ?? "IndexedDB 원문 조회에 실패했습니다.",
    };
  }

  // IndexedDB read succeeded cleanly
  const combined: MaterialChunk[] = [...idbChunks];
  const seen = new Set(combined.map((c) => c.chunkId));
  for (const c of tempFiltered) {
    if (!seen.has(c.chunkId)) combined.push(c);
  }

  if (idbChunks.length === 0 && tempFiltered.length > 0) {
    return {
      status: "temporary_only",
      chunks: tempFiltered,
      usableForAiEvaluation: false,
      warning:
        "현재 검색 결과는 영구 저장 자료가 아닌 임시 이용 자료 기반입니다.",
    };
  }

  if (combined.length === 0) {
    return {
      status: "empty",
      chunks: [],
      usableForAiEvaluation: true,
    };
  }

  return {
    status: "ok",
    chunks: combined,
    usableForAiEvaluation: true,
  };
}

export async function getAllMaterialChunks(
  filter?: { subjectId?: string; documentIds?: string[] },
): Promise<MaterialChunk[]> {
  const res = await getAllMaterialChunksWithStatus(filter);
  return res.chunks;
}

/**
 * Deletes persisted or temporary chunks for a document.
 * Throws `MaterialStorageError("IDB_DELETE_FAILED")` if IndexedDB deletion fails — NEVER silently pretends deletion succeeded.
 */
export async function deleteMaterialChunks(documentId: string): Promise<void> {
  const wasTempOnly =
    temporaryChunks.has(documentId) && !persistedCache.has(documentId);
  temporaryChunks.delete(documentId);
  temporaryMaterials.delete(documentId);

  if (wasTempOnly && !isIndexedDbAvailable()) {
    return;
  }

  if (!isIndexedDbAvailable()) {
    persistedCache.delete(documentId);
    return;
  }

  if (forceStorageFailureForTest) {
    throw new MaterialStorageError(
      "IDB_DELETE_FAILED",
      "로컬 자료 저장소(IndexedDB)에서 원문 청크를 삭제하지 못했습니다.",
    );
  }

  try {
    await idbDeleteChunks(documentId);
    const remaining = await idbGetChunks(documentId);
    if (remaining.length > 0) {
      throw new MaterialStorageError(
        "IDB_DELETE_FAILED",
        "IndexedDB 삭제 후에도 일부 원문 청크가 남아 있습니다.",
      );
    }
    persistedCache.delete(documentId);
  } catch (err) {
    if (err instanceof MaterialStorageError) throw err;
    const msg = err instanceof Error ? err.message : "IndexedDB 삭제 오류";
    throw new MaterialStorageError(
      "IDB_DELETE_FAILED",
      `IndexedDB 원문 삭제에 실패했습니다 (${msg}).`,
    );
  }
}

export async function clearAllMaterialChunks(): Promise<void> {
  persistedCache.clear();
  temporaryChunks.clear();
  temporaryMaterials.clear();
  if (!isIndexedDbAvailable()) return;
  try {
    if (mockPersistentBackend) {
      await mockPersistentBackend.clearAll();
      return;
    }
    const db = await openDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_CHUNKS, "readwrite");
        tx.objectStore(STORE_CHUNKS).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  } catch {
    // Best-effort full clear
  }
}

// ---------------------------------------------------------------------------
// Temporary session-only material metadata registry (never persisted to LocalStorage)
// ---------------------------------------------------------------------------

export function saveTemporaryMaterialMeta(material: LearningMaterial): void {
  temporaryMaterials.set(material.id, {
    ...material,
    persistenceStatus: "temporary",
  });
}

export function getTemporaryMaterials(): LearningMaterial[] {
  return [...temporaryMaterials.values()];
}

export function removeTemporaryMaterial(documentId: string): void {
  temporaryMaterials.delete(documentId);
  temporaryChunks.delete(documentId);
}
