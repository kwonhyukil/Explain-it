import { generateStableId } from "./id";

const TAB_ID_SESSION_KEY = "explain-it-tab-id-v1";
export const WORKSPACE_LOCK_NAME = "explain-it-workspace-lock-v1";
export const OPERATION_LEASE_MS = 20_000;

export class CrossTabLockError extends Error {
  readonly code: "LOCKS_UNSUPPORTED" | "LOCK_CONTENDED";

  constructor(code: CrossTabLockError["code"], message: string) {
    super(message);
    this.name = "CrossTabLockError";
    this.code = code;
  }
}

export type CrossTabLockMode =
  | "web_locks"
  | "test_mutex"
  | "unsupported_readonly";

type TestLockOverride = "auto" | "test_mutex" | "unsupported";
let testLockOverride: TestLockOverride = "auto";
let cachedTabId: string | null = null;
const inProcessMutexes = new Map<string, Promise<unknown>>();
const activeTestOperationLocks = new Set<string>();

export function __setCrossTabLockModeForTest(mode: TestLockOverride): void {
  testLockOverride = mode;
}

export function __resetCrossTabLocksForTest(): void {
  testLockOverride = "auto";
  cachedTabId = null;
  inProcessMutexes.clear();
  activeTestOperationLocks.clear();
}

export function getTabId(): string {
  if (cachedTabId) return cachedTabId;
  try {
    const existing =
      typeof sessionStorage !== "undefined"
        ? sessionStorage.getItem(TAB_ID_SESSION_KEY)
        : null;
    if (existing) {
      cachedTabId = existing;
      return existing;
    }
    const created = generateStableId("tab");
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.setItem(TAB_ID_SESSION_KEY, created);
    }
    cachedTabId = created;
    return created;
  } catch {
    cachedTabId = generateStableId("tab");
    return cachedTabId;
  }
}

function isVitestRuntime(): boolean {
  try {
    return Boolean(
      typeof globalThis !== "undefined" &&
        (globalThis as { process?: { env?: Record<string, string> } }).process
          ?.env?.VITEST,
    );
  } catch {
    return false;
  }
}

export function getCrossTabLockMode(): CrossTabLockMode {
  if (testLockOverride === "unsupported") return "unsupported_readonly";
  if (testLockOverride === "test_mutex") return "test_mutex";
  if (
    typeof navigator !== "undefined" &&
    navigator.locks &&
    typeof navigator.locks.request === "function"
  ) {
    return "web_locks";
  }
  if (isVitestRuntime()) return "test_mutex";
  return "unsupported_readonly";
}

export function getMultiTabSafetyNotice(): string | null {
  if (getCrossTabLockMode() === "unsupported_readonly") {
    return "현재 브라우저는 다중 탭 동시성 잠금(Web Locks API)을 지원하지 않아 데이터 보호를 위해 영구 저장 쓰기가 제한됩니다. 최신 Chromium/Edge/Firefox 또는 단일 탭 지원 환경을 이용해 주세요.";
  }
  return null;
}

function assertCrossTabLockWritable(): CrossTabLockMode {
  const mode = getCrossTabLockMode();
  if (mode === "unsupported_readonly") {
    throw new CrossTabLockError(
      "LOCKS_UNSUPPORTED",
      "현재 브라우저 환경은 탭 간 배타적 잠금(Web Locks API)을 지원하지 않아 안전한 영구 저장을 수행할 수 없습니다. 읽기 전용으로 보호되었습니다.",
    );
  }
  return mode;
}

/**
 * Guard for synchronous LocalStorage workspace writes: refuses unsafe multi-tab
 * mutation when Web Locks API is unavailable in a real browser environment.
 */
export function assertWorkspaceWriteSafe(): void {
  assertCrossTabLockWritable();
}

async function runWithInProcessMutex<T>(
  lockName: string,
  task: () => Promise<T> | T,
): Promise<T> {
  const previous = inProcessMutexes.get(lockName) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = previous.catch(() => undefined).then(() => gate);
  inProcessMutexes.set(lockName, chained);

  await previous.catch(() => undefined);
  try {
    return await task();
  } finally {
    release();
    if (inProcessMutexes.get(lockName) === chained) {
      inProcessMutexes.delete(lockName);
    }
  }
}

/**
 * Executes `task` while holding an exclusive cross-tab Web Lock (FIX-03).
 * Refuses unsafe writes when Web Locks API is unavailable in a browser environment.
 */
export async function withWorkspaceLock<T>(
  task: () => Promise<T> | T,
  lockName: string = WORKSPACE_LOCK_NAME,
): Promise<T> {
  const mode = assertCrossTabLockWritable();
  if (mode === "web_locks") {
    return navigator.locks.request(lockName, { mode: "exclusive" }, async () =>
      task(),
    );
  }
  return runWithInProcessMutex(lockName, task);
}

export function operationLockName(operationId: string): string {
  return `explain-it-op-lock-${operationId}`;
}

/**
 * Holds a per-operation exclusive lock across the lifetime of an operation so that
 * another tab's startup recovery can accurately tell whether the operation is still running (STB-06).
 */
export async function withOperationLeaseLock<T>(
  operationId: string,
  task: () => Promise<T>,
): Promise<T> {
  const mode = assertCrossTabLockWritable();
  const lockName = operationLockName(operationId);
  if (mode === "web_locks") {
    return navigator.locks.request(lockName, { mode: "exclusive" }, async () =>
      task(),
    );
  }
  activeTestOperationLocks.add(lockName);
  try {
    return await task();
  } finally {
    activeTestOperationLocks.delete(lockName);
  }
}

/**
 * Non-blocking probe used by recovery (STB-06): returns true if another live tab
 * currently holds the exclusive lock for `operationId`.
 */
export async function isOperationActivelyLocked(
  operationId: string,
  leaseExpiresAt?: string,
  nowMs: number = Date.now(),
): Promise<boolean> {
  const lockName = operationLockName(operationId);
  const mode = getCrossTabLockMode();
  if (mode === "web_locks") {
    const acquired = await navigator.locks.request(
      lockName,
      { mode: "exclusive", ifAvailable: true },
      async (lock) => Boolean(lock),
    );
    if (!acquired) return true;
  } else if (activeTestOperationLocks.has(lockName)) {
    return true;
  }

  // Secondary check: valid future lease from another tab
  if (leaseExpiresAt) {
    const expires = Date.parse(leaseExpiresAt);
    if (Number.isFinite(expires) && expires > nowMs) {
      return true;
    }
  }
  return false;
}
