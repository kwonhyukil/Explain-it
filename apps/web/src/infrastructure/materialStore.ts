import type { MaterialChunk } from "../types";

const DB_NAME = "explain-it-materials-v1";
const DB_VERSION = 1;
const STORE_CHUNKS = "chunks";

/**
 * Fallback in-memory chunk store used when IndexedDB is unavailable (e.g. restricted private mode or Vitest Node env).
 */
const memoryChunks = new Map<string, MaterialChunk[]>();

let forceStorageFailureForTest = false;

export function __setMaterialStoreFailureForTest(fail: boolean): void {
  forceStorageFailureForTest = fail;
}

export function isIndexedDbAvailable(): boolean {
  try {
    return typeof indexedDB !== "undefined" && indexedDB !== null;
  } catch {
    return false;
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!isIndexedDbAvailable()) {
      reject(new Error("IndexedDB unavailable"));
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
      reject(request.error ?? new Error("IndexedDB open failed"));
  });
}

export interface SaveChunksResult {
  backend: "indexeddb" | "memory_fallback";
  savedCount: number;
  warning?: string;
}

export async function saveMaterialChunks(
  documentId: string,
  chunks: MaterialChunk[],
): Promise<SaveChunksResult> {
  if (forceStorageFailureForTest) {
    throw new Error(
      "로컬 자료 저장소(IndexedDB)에 기록하지 못했습니다. 브라우저 저장 공간과 권한을 확인해 주세요.",
    );
  }

  memoryChunks.set(documentId, chunks);

  if (!isIndexedDbAvailable()) {
    return {
      backend: "memory_fallback",
      savedCount: chunks.length,
      warning:
        "IndexedDB를 사용할 수 없어 현재 세션 메모리로만 원문을 보관합니다.",
    };
  }

  try {
    const db = await openDb();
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
    db.close();
    return { backend: "indexeddb", savedCount: chunks.length };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "IndexedDB 저장 오류";
    return {
      backend: "memory_fallback",
      savedCount: chunks.length,
      warning: `IndexedDB 저장에 실패해 임시 메모리 보관으로 전환했습니다 (${msg}). 새로고침 시 원문이 유지되지 않을 수 있습니다.`,
    };
  }
}

export async function getMaterialChunks(
  documentId: string,
): Promise<MaterialChunk[]> {
  if (memoryChunks.has(documentId)) {
    return memoryChunks.get(documentId)!;
  }
  if (!isIndexedDbAvailable()) {
    return [];
  }
  try {
    const db = await openDb();
    const list = await new Promise<MaterialChunk[]>((resolve, reject) => {
      const tx = db.transaction(STORE_CHUNKS, "readonly");
      const store = tx.objectStore(STORE_CHUNKS);
      const idx = store.index("by_document");
      const req = idx.getAll(IDBKeyRange.only(documentId));
      req.onsuccess = () => resolve((req.result as MaterialChunk[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    const sorted = [...list].sort(
      (a, b) => a.pageNumber - b.pageNumber || a.paragraphIndex - b.paragraphIndex,
    );
    memoryChunks.set(documentId, sorted);
    return sorted;
  } catch {
    return memoryChunks.get(documentId) ?? [];
  }
}

export async function getAllMaterialChunks(
  filter?: { subjectId?: string; documentIds?: string[] },
): Promise<MaterialChunk[]> {
  let all: MaterialChunk[] = [];
  if (isIndexedDbAvailable()) {
    try {
      const db = await openDb();
      all = await new Promise<MaterialChunk[]>((resolve, reject) => {
        const tx = db.transaction(STORE_CHUNKS, "readonly");
        const store = tx.objectStore(STORE_CHUNKS);
        const req = store.getAll();
        req.onsuccess = () => resolve((req.result as MaterialChunk[]) ?? []);
        req.onerror = () => reject(req.error);
      });
      db.close();
    } catch {
      all = [...memoryChunks.values()].flat();
    }
  } else {
    all = [...memoryChunks.values()].flat();
  }

  // Merge any memory-only chunks not persisted to IDB
  const seen = new Set(all.map((c) => c.chunkId));
  for (const chunk of [...memoryChunks.values()].flat()) {
    if (!seen.has(chunk.chunkId)) {
      all.push(chunk);
    }
  }

  return all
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
}

export async function deleteMaterialChunks(documentId: string): Promise<void> {
  memoryChunks.delete(documentId);
  if (!isIndexedDbAvailable()) return;
  try {
    const db = await openDb();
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
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Best-effort cleanup
  }
}

export async function clearAllMaterialChunks(): Promise<void> {
  memoryChunks.clear();
  if (!isIndexedDbAvailable()) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_CHUNKS, "readwrite");
      tx.objectStore(STORE_CHUNKS).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore cleanup errors
  }
}
