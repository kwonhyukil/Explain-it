import { resolveEvaluationContract } from "../data/evaluationContracts";
import type { LiveRubric } from "../data/liveRubrics";
import { generateStableId } from "../infrastructure/id";
import type {
  GroundingReport,
  LiveEvaluation,
  LearningMaterial,
  LocalContractCriterion,
  LocalEvaluationContract,
  MaterialBlueprintResponse,
  MaterialChunk,
  MaterialIndexStatus,
  Phase,
  RetrievalExecutionMode,
  RubricScope,
  WorkflowEvent,
} from "../types";
import { evaluatePolicy, type Candidate } from "./PolicyEngine";

const LOCAL_SETTINGS_KEY = "explain-it-local-ai-settings-v1";
const PENDING_INDEX_DELETES_KEY = "explain-it-pending-index-deletes-v1";
const API_BASE = "/api/v1";

export interface PendingIndexDelete {
  documentId: string;
  title?: string;
  failedAt: string;
  lastError: string;
  attempts: number;
}

export interface ServerIndexDeleteResult {
  ok: boolean;
  status?: number;
  error?: string;
  offline?: boolean;
}

export function readPendingIndexDeletes(): PendingIndexDelete[] {
  try {
    const raw = localStorage.getItem(PENDING_INDEX_DELETES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PendingIndexDelete =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof (item as PendingIndexDelete).documentId === "string",
    );
  } catch {
    return [];
  }
}

export function writePendingIndexDeletes(items: PendingIndexDelete[]): void {
  try {
    if (items.length === 0) {
      localStorage.removeItem(PENDING_INDEX_DELETES_KEY);
      return;
    }
    localStorage.setItem(PENDING_INDEX_DELETES_KEY, JSON.stringify(items));
  } catch {
    // Best-effort persistence
  }
}

export function recordPendingIndexDelete(
  documentId: string,
  error: string,
  title?: string,
): PendingIndexDelete[] {
  const existing = readPendingIndexDeletes();
  const now = new Date().toISOString();
  const idx = existing.findIndex((item) => item.documentId === documentId);
  if (idx >= 0) {
    existing[idx] = {
      ...existing[idx],
      title: title ?? existing[idx].title,
      failedAt: now,
      lastError: error,
      attempts: existing[idx].attempts + 1,
    };
  } else {
    existing.unshift({
      documentId,
      title,
      failedAt: now,
      lastError: error,
      attempts: 1,
    });
  }
  writePendingIndexDeletes(existing);
  return existing;
}

export function clearPendingIndexDelete(documentId: string): PendingIndexDelete[] {
  const next = readPendingIndexDeletes().filter(
    (item) => item.documentId !== documentId,
  );
  writePendingIndexDeletes(next);
  return next;
}

export function isDocumentPendingServerDelete(documentId: string): boolean {
  return readPendingIndexDeletes().some((item) => item.documentId === documentId);
}

/**
 * P0-01: Strictly matches a confirmed local evaluation contract to the active step.
 * NEVER falls back to `contracts[0]` across different concepts, scopes, or incompatible phases!
 */
export function resolveMatchingLocalContract(
  contracts: LocalEvaluationContract[],
  target: {
    conceptId: string;
    phase: Phase;
    rubricScope: RubricScope;
    questionId?: string;
  },
): LocalEvaluationContract | null {
  const matching = contracts.filter((c) => {
    if (c.conceptId !== target.conceptId) return false;
    if (c.rubricScope !== target.rubricScope) return false;
    const phaseCompatible =
      c.phase === target.phase ||
      (target.phase === "REVISE" &&
        c.phase === "EXPLAIN" &&
        target.rubricScope === "full_explanation");
    return phaseCompatible;
  });
  if (matching.length === 0) return null;

  // Sort latest version first
  const sorted = [...matching].sort(
    (a, b) =>
      b.version - a.version || b.createdAt.localeCompare(a.createdAt),
  );
  if (target.questionId) {
    const exactQ = sorted.find((c) => c.questionId === target.questionId);
    if (exactQ) return exactQ;
  }
  return sorted[0] ?? null;
}

export interface LocalAiSettings {
  selectedChatModel: string;
  selectedEmbedModel: string;
  useReranker: boolean;
  numCtx: number;
  maxOutputTokens: number;
}

export const DEFAULT_LOCAL_AI_SETTINGS: LocalAiSettings = {
  selectedChatModel: "",
  selectedEmbedModel: "",
  useReranker: true,
  numCtx: 4096,
  maxOutputTokens: 1024,
};

export function readLocalAiSettings(): LocalAiSettings {
  try {
    const raw = localStorage.getItem(LOCAL_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_LOCAL_AI_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<LocalAiSettings>;
    return {
      selectedChatModel:
        typeof parsed.selectedChatModel === "string"
          ? parsed.selectedChatModel
          : "",
      selectedEmbedModel:
        typeof parsed.selectedEmbedModel === "string"
          ? parsed.selectedEmbedModel
          : "",
      useReranker:
        typeof parsed.useReranker === "boolean" ? parsed.useReranker : true,
      numCtx:
        typeof parsed.numCtx === "number" && parsed.numCtx >= 1024
          ? parsed.numCtx
          : 4096,
      maxOutputTokens:
        typeof parsed.maxOutputTokens === "number" &&
        parsed.maxOutputTokens >= 256
          ? parsed.maxOutputTokens
          : 1024,
    };
  } catch {
    return { ...DEFAULT_LOCAL_AI_SETTINGS };
  }
}

export function writeLocalAiSettings(settings: LocalAiSettings): void {
  try {
    localStorage.setItem(LOCAL_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Best-effort preference persistence
  }
}

export interface OllamaModelInfo {
  name: string;
  model: string;
  digest?: string | null;
  size_bytes?: number | null;
  parameter_size?: string | null;
  quantization_level?: string | null;
  family?: string | null;
}

export interface OllamaRunningModelInfo {
  name: string;
  digest?: string | null;
  size_bytes?: number | null;
  size_vram_bytes?: number | null;
  context_length?: number | null;
  expires_at?: string | null;
}

export interface LocalStatusResponse {
  ollama: {
    available: boolean;
    base_url: string;
    ollama_no_cloud_configured: boolean;
    installed_models: OllamaModelInfo[];
    running_models: OllamaRunningModelInfo[];
    error_code?: string | null;
    error_message?: string | null;
  };
  reranker: {
    enabled: boolean;
    available: boolean;
    model_name: string;
    device: string;
    local_files_only: boolean;
    error?: string | null;
  };
  indexed_documents: number;
  total_documents: number;
  default_chat_model?: string | null;
  default_embed_model?: string | null;
  concurrency_limit: number;
}

export interface ServerMaterialIndexStatus {
  document_id: string;
  subject_id?: string;
  title?: string;
  document_version?: number;
  content_hash?: string;
  index_status: MaterialIndexStatus;
  total_chunks: number;
  indexed_chunks: number;
  embedding_model?: string | null;
  embedding_dimension?: number | null;
  error_message?: string | null;
  updated_at?: string;
}

export interface LocalContractDraftResponse {
  draftId: string;
  conceptId: string;
  subjectId: string;
  questionText: string;
  phase: Phase;
  rubricScope: RubricScope;
  criteria: LocalContractCriterion[];
  possibleMisconceptions: string[];
  transferQuestion: string;
  selfCheckPrompts: string[];
  evidenceSnapshotIds: string[];
  documentVersions: { documentId: string; version: number; contentHash: string }[];
  trustLevel: "draft_unapproved";
  modelName: string;
  createdAt: string;
}

export interface SystemGpuTelemetry {
  gpu: {
    available: boolean;
    name?: string | null;
    driver_version?: string | null;
    utilization_gpu_percent?: number | null;
    memory_total_mib?: number | null;
    memory_used_mib?: number | null;
    memory_free_mib?: number | null;
    vram_usage_percent?: number | null;
    temperature_c?: number | null;
    power_draw_w?: number | null;
    note?: string;
    error_code?: string | null;
    error_message?: string | null;
  };
  ollama: LocalStatusResponse["ollama"];
  system: {
    active_ai_requests: number;
    queued_ai_requests: number;
    indexing_documents: number;
    indexed_chunks_total: number;
    recent_failures: { stage: string; code: string; message: string; at: string }[];
    last_run_metrics?: {
      run_id: string;
      model_name: string;
      retrieval_mode: string;
      total_ms: number;
      load_duration_ms?: number | null;
      eval_duration_ms?: number | null;
      tokens_per_second?: number | null;
      retrieval_timings_ms?: Record<string, number>;
    } | null;
  };
}

export class LocalAIError extends Error {
  readonly code: string;
  readonly httpStatus?: number;

  constructor(code: string, message: string, httpStatus?: number) {
    super(message);
    this.name = "LocalAIError";
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

const setupMessage = "Gemini 서버 설정을 운영자에게 확인해 주세요. 별도 체험을 이용할 수 있어요.";
const geminiErrorMessages: Readonly<Record<string, string>> = {
  GEMINI_PROJECT_UNCONFIRMED: setupMessage,
  GEMINI_KEY_MISSING: setupMessage,
  GEMINI_CONSENT_REQUIRED: "자료와 답변의 외부 처리 동의를 먼저 확인해 주세요.",
  GEMINI_AUTH: "Gemini 인증에 실패했어요. 관리자에게 연결 설정을 확인해 달라고 요청해 주세요.",
  GEMINI_FORBIDDEN: "이 Gemini 프로젝트에 요청 권한이 없어요. 관리자에게 설정을 확인해 달라고 요청해 주세요.",
  GEMINI_MODEL_NOT_FOUND: "설정된 Gemini 모델을 이 프로젝트에서 사용할 수 없어요.",
  GEMINI_DAILY_QUOTA: "Gemini 일일 사용량 한도를 모두 사용했어요. 한도가 초기화되면 다시 시도해 주세요.",
  GEMINI_RATE_LIMIT: "Gemini 요청이 제한됐어요. 잠시 후 다시 시도해 주세요.",
  GEMINI_NETWORK: "Gemini에 연결할 수 없어요. 네트워크를 확인하고 다시 시도해 주세요.",
  GEMINI_TIMEOUT: "Gemini 응답 시간이 초과됐어요. 저장된 답변으로 다시 시도할 수 있어요.",
  GEMINI_INVALID_RESPONSE: "이번 설명을 충분히 확인하기 어려웠어요. 조금 더 구체적으로 설명하거나 다시 시도해 주세요.",
};

function extractApiError(body: unknown, fallback: string): { code: string; message: string } {
  if (body && typeof body === "object" && "detail" in body) {
    const detail = (body as { detail: unknown }).detail;
    if (typeof detail === "string") {
      const setup = /project not confirmed|billing and quota|GEMINI_API_KEY/i.test(detail);
      return { code: setup ? "GEMINI_PROJECT_UNCONFIRMED" : "LOCAL_API_ERROR",
        message: setup ? setupMessage : fallback };
    }
    if (detail && typeof detail === "object") {
      const obj = detail as { code?: string; message?: string };
      const code = typeof obj.code === "string" ? obj.code : "LOCAL_API_ERROR";
      return {
        code,
        message: Object.hasOwn(geminiErrorMessages, code) ? geminiErrorMessages[code]
          : fallback,
      };
    }
  }
  return { code: "LOCAL_API_ERROR", message: fallback };
}

export async function getLocalStatus(
  fetchImpl: typeof fetch = fetch,
): Promise<LocalStatusResponse> {
  const res = await fetchImpl(`${API_BASE}/local/status`);
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    const err = extractApiError(body, "로컬 AI 상태 조회에 실패했습니다.");
    throw new LocalAIError(err.code, err.message, res.status);
  }
  return (await res.json()) as LocalStatusResponse;
}

export async function getSystemGpuTelemetry(
  fetchImpl: typeof fetch = fetch,
): Promise<SystemGpuTelemetry> {
  const res = await fetchImpl(`${API_BASE}/system/gpu`);
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    const err = extractApiError(body, "GPU 모니터링 조회에 실패했습니다.");
    throw new LocalAIError(err.code, err.message, res.status);
  }
  return (await res.json()) as SystemGpuTelemetry;
}

export async function listIndexedMaterials(
  subjectId?: string,
  fetchImpl: typeof fetch = fetch,
  activeEmbeddingModel?: string,
): Promise<ServerMaterialIndexStatus[]> {
  const params = new URLSearchParams();
  if (subjectId) params.set("subject_id", subjectId);
  if (activeEmbeddingModel) {
    params.set("active_embedding_model", activeEmbeddingModel);
  }
  const query = params.toString() ? `?${params.toString()}` : "";
  const res = await fetchImpl(`${API_BASE}/materials/index-list${query}`);
  if (!res.ok) return [];
  const data = (await res.json()) as { documents?: ServerMaterialIndexStatus[] };
  return data.documents ?? [];
}

export async function indexMaterialOnServer(
  input: {
    documentId: string;
    subjectId: string;
    title: string;
    documentVersion: number;
    contentHash: string;
    chunks: MaterialChunk[];
    isPastedText?: boolean;
    embeddingModel?: string;
    skipEmbeddings?: boolean;
    unloadAfterEmbed?: boolean;
    signal?: AbortSignal;
  },
  fetchImpl: typeof fetch = fetch,
): Promise<{
  status: ServerMaterialIndexStatus;
  chunkIds: string[];
  embedDurationMs?: number | null;
}> {
  const res = await fetchImpl(`${API_BASE}/materials/index`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: input.signal,
    body: JSON.stringify({
      document_id: input.documentId,
      subject_id: input.subjectId,
      title: input.title,
      document_version: input.documentVersion,
      content_hash: input.contentHash,
      embedding_model: input.embeddingModel || undefined,
      skip_embeddings: Boolean(input.skipEmbeddings),
      unload_after_embed: Boolean(input.unloadAfterEmbed),
      chunks: input.chunks.map((c) => ({
        chunk_id: c.chunkId,
        page_number: input.isPastedText ? null : c.pageNumber,
        heading: c.heading ?? null,
        text: c.text,
      })),
    }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const err = extractApiError(body, "로컬 자료 색인에 실패했습니다.");
    throw new LocalAIError(err.code, err.message, res.status);
  }
  return {
    status: body.status as ServerMaterialIndexStatus,
    chunkIds: (body.chunk_ids as string[]) ?? [],
    embedDurationMs: body.embed_duration_ms ?? null,
  };
}

export async function deleteMaterialIndexOnServer(
  documentId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ServerIndexDeleteResult> {
  try {
    const res = await fetchImpl(
      `${API_BASE}/materials/${encodeURIComponent(documentId)}/index`,
      {
        method: "DELETE",
      },
    );
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      const err = extractApiError(
        body,
        `서버 색인 삭제 동기화에 실패했습니다 (HTTP ${res.status}).`,
      );
      return { ok: false, status: res.status, error: err.message };
    }
    clearPendingIndexDelete(documentId);
    return { ok: true, status: res.status };
  } catch (err) {
    return {
      ok: false,
      offline: true,
      error:
        err instanceof Error
          ? err.message
          : "로컬 서버에 연결할 수 없어 색인 삭제가 보류되었습니다.",
    };
  }
}

export async function retryPendingIndexDeletes(
  fetchImpl: typeof fetch = fetch,
): Promise<{
  syncedIds: string[];
  remaining: PendingIndexDelete[];
}> {
  const pending = readPendingIndexDeletes();
  if (pending.length === 0) return { syncedIds: [], remaining: [] };
  const syncedIds: string[] = [];
  for (const item of pending) {
    const res = await deleteMaterialIndexOnServer(item.documentId, fetchImpl);
    if (res.ok) {
      syncedIds.push(item.documentId);
    } else {
      recordPendingIndexDelete(
        item.documentId,
        res.error ?? "서버 삭제 동기화 실패",
        item.title,
      );
    }
  }
  return { syncedIds, remaining: readPendingIndexDeletes() };
}

export async function draftLocalContract(
  input: {
    modelName: string;
    conceptId: string;
    conceptTitle: string;
    subjectId: string;
    documentIds: string[];
    phase?: Phase;
    rubricScope?: RubricScope;
  },
  fetchImpl: typeof fetch = fetch,
): Promise<LocalContractDraftResponse> {
  const settings = readLocalAiSettings();
  const res = await fetchImpl(`${API_BASE}/contracts/draft`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model_name: input.modelName,
      concept_id: input.conceptId,
      concept_title: input.conceptTitle,
      subject_id: input.subjectId,
      document_ids: input.documentIds,
      phase: input.phase ?? "EXPLAIN",
      rubric_scope: input.rubricScope ?? "full_explanation",
      num_ctx: settings.numCtx,
      max_output_tokens: settings.maxOutputTokens,
    }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const err = extractApiError(body, "평가 계약 초안 생성에 실패했습니다.");
    throw new LocalAIError(err.code, err.message, res.status);
  }
  return body.draft as LocalContractDraftResponse;
}

export interface PrepareConceptResponse {
  autoConfirmed: boolean;
  contract?: LocalEvaluationContract | null;
  draft?: LocalContractDraftResponse | null;
  groundingReport: GroundingReport;
}

export interface WarmupModelResponse {
  warmed: boolean;
  modelName: string;
  modelDigest?: string | null;
  loadDurationMs: number;
  totalDurationMs: number;
  keepAlive: string;
}

const inflightBlueprintMap = new Map<string, Promise<MaterialBlueprintResponse>>();
const inflightPrepareConceptMap = new Map<string, Promise<PrepareConceptResponse>>();

/**
 * Picks practical default Ollama chat & embedding models from `/local/status`
 * when user settings are not yet chosen (prefers `qwen3:4b-instruct-2507-q4_K_M` & `qwen3-embedding:0.6b`).
 */
export function resolvePreferredLocalModels(
  status: LocalStatusResponse,
  current: LocalAiSettings = readLocalAiSettings(),
): LocalAiSettings {
  const installed = status.ollama.installed_models ?? [];
  const isEmbedModel = (name: string) => /embed|bge-m3|nomic-embed|mxbai/i.test(name);
  const chatModels = installed.filter((m) => !isEmbedModel(m.name));
  const embedModels = installed.filter((m) => isEmbedModel(m.name));

  let selectedChatModel = current.selectedChatModel;
  if (
    !selectedChatModel ||
    (chatModels.length > 0 && !chatModels.some((m) => m.name === selectedChatModel))
  ) {
    const preferredChat =
      (status.default_chat_model &&
        chatModels.find((m) => m.name === status.default_chat_model)?.name) ||
      chatModels.find((m) => /qwen3:4b/i.test(m.name))?.name ||
      chatModels.find((m) => /qwen2\.5:7b/i.test(m.name))?.name ||
      chatModels[0]?.name ||
      selectedChatModel;
    selectedChatModel = preferredChat ?? "";
  }

  let selectedEmbedModel = current.selectedEmbedModel;
  if (
    !selectedEmbedModel ||
    (embedModels.length > 0 && !embedModels.some((m) => m.name === selectedEmbedModel))
  ) {
    const preferredEmbed =
      (status.default_embed_model &&
        embedModels.find((m) => m.name === status.default_embed_model)?.name) ||
      embedModels.find((m) => /qwen3-embedding/i.test(m.name))?.name ||
      embedModels.find((m) => /bge-m3/i.test(m.name))?.name ||
      embedModels[0]?.name ||
      selectedEmbedModel;
    selectedEmbedModel = preferredEmbed ?? "";
  }

  return {
    ...current,
    selectedChatModel,
    selectedEmbedModel,
  };
}

function raceWithAbortSignal<T>(
  promise: Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) {
    return Promise.reject(new DOMException("요청이 취소되었습니다.", "AbortError"));
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      reject(new DOMException("요청이 취소되었습니다.", "AbortError"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (err) => {
        signal.removeEventListener("abort", onAbort);
        reject(err);
      },
    );
  });
}

export const GEMINI_MATERIAL_MODEL = "gemini-3.5-flash-lite";

export async function generateMaterialBlueprint(
  input: {
    documentId: string;
    modelName: string;
    geminiConsent?: true;
    titleHint?: string;
    maxConcepts?: number;
    signal?: AbortSignal;
  },
  fetchImpl: typeof fetch = fetch,
): Promise<MaterialBlueprintResponse> {
  const dedupKey = (input.geminiConsent ? "gemini|" : "local|") + `${input.documentId}|${input.modelName}|${input.maxConcepts ?? 5}`;
  const existing = inflightBlueprintMap.get(dedupKey);
  if (existing) {
    return raceWithAbortSignal(existing, input.signal);
  }

  const settings = readLocalAiSettings();
  const promise = (async () => {
    const res = await fetchImpl(`${API_BASE}/materials/blueprint`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: input.signal,
      body: JSON.stringify({
        document_id: input.documentId,
        model_name: input.modelName,
        ...(input.geminiConsent ? { ai_engine: "gemini", external_processing_confirmed: true } : {}),
        title_hint: input.titleHint,
        max_concepts: input.maxConcepts ?? 5,
        num_ctx: settings.numCtx,
        max_output_tokens: settings.maxOutputTokens,
      }),
    });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      const err = extractApiError(body, "강의자료 핵심 개념 추출에 실패했습니다.");
      throw new LocalAIError(err.code, err.message, res.status);
    }
    return body.blueprint as MaterialBlueprintResponse;
  })();

  inflightBlueprintMap.set(dedupKey, promise);
  const cleanupBlueprint = () => {
    if (inflightBlueprintMap.get(dedupKey) === promise) {
      inflightBlueprintMap.delete(dedupKey);
    }
  };
  void promise.then(cleanupBlueprint, cleanupBlueprint);
  return raceWithAbortSignal(promise, input.signal);
}

export async function prepareConceptContract(
  input: {
    modelName: string;
    geminiConsent?: true;
    embeddingModel?: string;
    conceptId: string;
    conceptTitle: string;
    subjectId: string;
    documentIds: string[];
    learningGoal?: string;
    explainQuestion?: string;
    sourcePages?: number[];
    phase?: Phase;
    rubricScope?: RubricScope;
    autoConfirm?: boolean;
    signal?: AbortSignal;
  },
  fetchImpl: typeof fetch = fetch,
): Promise<PrepareConceptResponse> {
  const dedupKey = JSON.stringify([
    input.geminiConsent === true, input.modelName, input.embeddingModel, input.conceptId,
    input.subjectId, input.conceptTitle, input.documentIds, input.learningGoal ?? "",
    input.explainQuestion ?? "", input.sourcePages, input.phase ?? "EXPLAIN",
    input.rubricScope ?? "full_explanation", input.autoConfirm ?? true,
  ]);
  const existing = inflightPrepareConceptMap.get(dedupKey);
  if (existing) {
    // P0-04: Share in-flight prefetch even when a caller provides an AbortSignal
    return raceWithAbortSignal(existing, input.signal);
  }

  const settings = readLocalAiSettings();
  const promise = (async () => {
    const res = await fetchImpl(`${API_BASE}/materials/prepare-concept`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model_name: input.modelName,
        ...(input.geminiConsent ? { ai_engine: "gemini", external_processing_confirmed: true } : {}),
        embedding_model: input.geminiConsent ? undefined : input.embeddingModel || settings.selectedEmbedModel || undefined,
        concept_id: input.conceptId,
        concept_title: input.conceptTitle,
        subject_id: input.subjectId,
        document_ids: input.documentIds,
        learning_goal: input.learningGoal ?? "",
        explain_question: input.explainQuestion ?? "",
        source_pages: input.sourcePages,
        phase: input.phase ?? "EXPLAIN",
        rubric_scope: input.rubricScope ?? "full_explanation",
        auto_confirm: input.autoConfirm ?? true,
        num_ctx: settings.numCtx,
        max_output_tokens: settings.maxOutputTokens,
      }),
    });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      const err = extractApiError(body, "개념 평가 기준 준비에 실패했습니다.");
      throw new LocalAIError(err.code, err.message, res.status);
    }
    return body as PrepareConceptResponse;
  })();

  inflightPrepareConceptMap.set(dedupKey, promise);
  const cleanupPrep = () => {
    if (inflightPrepareConceptMap.get(dedupKey) === promise) {
      inflightPrepareConceptMap.delete(dedupKey);
    }
  };
  void promise.then(cleanupPrep, cleanupPrep);
  return raceWithAbortSignal(promise, input.signal);
}

export async function warmupLocalModel(
  modelName: string,
  keepAlive = "10m",
  fetchImpl: typeof fetch = fetch,
): Promise<WarmupModelResponse> {
  const res = await fetchImpl(`${API_BASE}/local/warmup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model_name: modelName,
      keep_alive: keepAlive,
    }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const err = extractApiError(body, "로컬 모델 워밍업에 실패했습니다.");
    throw new LocalAIError(err.code, err.message, res.status);
  }
  return body as WarmupModelResponse;
}

export async function confirmLocalContract(
  input: {
    contractId?: string;
    conceptId: string;
    subjectId: string;
    questionText: string;
    phase?: Phase;
    rubricScope?: RubricScope;
    criteria: LocalContractCriterion[];
    documentIds: string[];
    learningGoal?: string;
    possibleMisconceptions?: string[];
    transferQuestion?: string;
  },
  fetchImpl: typeof fetch = fetch,
): Promise<LocalEvaluationContract> {
  const res = await fetchImpl(`${API_BASE}/contracts/confirm`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contract_id: input.contractId,
      concept_id: input.conceptId,
      subject_id: input.subjectId,
      question_text: input.questionText,
      phase: input.phase ?? "EXPLAIN",
      rubric_scope: input.rubricScope ?? "full_explanation",
      criteria: input.criteria,
      document_ids: input.documentIds,
      learning_goal: input.learningGoal ?? "",
      possible_misconceptions: input.possibleMisconceptions ?? [],
      transfer_question: input.transferQuestion ?? "",
    }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const err = extractApiError(body, "평가 계약 확정에 실패했습니다.");
    throw new LocalAIError(err.code, err.message, res.status);
  }
  return body.contract as LocalEvaluationContract;
}

export async function listLocalContracts(
  filter?: { conceptId?: string; subjectId?: string },
  fetchImpl: typeof fetch = fetch,
): Promise<LocalEvaluationContract[]> {
  const params = new URLSearchParams();
  if (filter?.conceptId) params.set("concept_id", filter.conceptId);
  if (filter?.subjectId) params.set("subject_id", filter.subjectId);
  const qs = params.toString() ? `?${params.toString()}` : "";
  try {
    const res = await fetchImpl(`${API_BASE}/contracts${qs}`);
    if (!res.ok) return [];
    const body = (await res.json()) as { contracts?: LocalEvaluationContract[] };
    return body.contracts ?? [];
  } catch {
    return [];
  }
}

export async function getRunEvents(
  runId: string,
  afterSequence = 0,
  fetchImpl: typeof fetch = fetch,
): Promise<{ finished: boolean; cancelled: boolean; events: WorkflowEvent[] }> {
  const res = await fetchImpl(
    `${API_BASE}/runs/${encodeURIComponent(runId)}/events?after_sequence=${afterSequence}`,
  );
  if (!res.ok) {
    return { finished: false, cancelled: false, events: [] };
  }
  const body = await res.json();
  return {
    finished: Boolean(body.finished),
    cancelled: Boolean(body.cancelled),
    events: (body.events as WorkflowEvent[]) ?? [],
  };
}

export async function cancelWorkflowRun(
  runId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{
  found: boolean;
  backend_cancelled: boolean;
  already_finished: boolean;
  message: string;
}> {
  try {
    const res = await fetchImpl(`${API_BASE}/runs/${encodeURIComponent(runId)}/cancel`, {
      method: "POST",
    });
    if (!res.ok) {
      return {
        found: false,
        backend_cancelled: false,
        already_finished: false,
        message: "취소 요청 전송에 실패했습니다.",
      };
    }
    return await res.json();
  } catch {
    return {
      found: false,
      backend_cancelled: false,
      already_finished: false,
      message: "백엔드 취소 연결에 실패했습니다 (화면 표시만 중단됨).",
    };
  }
}

export interface LocalEvaluateResult {
  runId: string;
  evaluation: LiveEvaluation;
  retrievalMode: RetrievalExecutionMode;
  contractSource: "static_db" | "auto_verified_from_pdf" | "user_reviewed_material";
  contractId: string;
  contractVersion?: number;
  questionText?: string;
  evidenceSnapshotId: string;
  modelName: string;
  modelDigest?: string;
  events: WorkflowEvent[];
  holdForcedReason?: string | null;
}

/**
 * Runs Local AI evaluation via loopback FastAPI `/api/v1/local/evaluate` (Ollama)
 * and computes final score / PASS / RETRY / HOLD deterministically through PolicyEngine!
 * NEVER falls back to Gemini or any external paid API on failure (AI-09).
 */
export async function evaluateWithLocalAI(input: {
  materials?: Pick<LearningMaterial, "id" | "title" | "fileName" | "version" | "contentHash">[];
  materialSnapshot?: { id: string; title: string };
  conceptId: string;
  phase: Phase;
  answer: string;
  selfScore: number | null;
  attemptCount: number;
  modelName: string;
  geminiConsent?: true;
  embeddingModel?: string;
  useReranker?: boolean;
  numCtx?: number;
  maxOutputTokens?: number;
  confirmedContract?: LocalEvaluationContract;
  questionId?: string;
  rubricId?: string;
  rubricScope?: RubricScope;
  revisionFocusCriterionIds?: string[];
  runId?: string;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}): Promise<LocalEvaluateResult> {
  const fetchFn = input.fetchImpl ?? fetch;
  const runId = input.runId ?? generateStableId("run");

  if (!input.modelName.trim()) {
    throw new LocalAIError(
      "LOCAL_MODEL_NOT_SELECTED",
      "로컬 AI 모델이 선택되지 않았습니다. '이용 방법 · 설정'에서 설치된 Ollama 모델을 선택해 주세요.",
    );
  }
  if (!input.answer.trim()) {
    throw new LocalAIError("EMPTY_ANSWER", "답변을 입력해 주세요.");
  }

  let requestBody: Record<string, unknown>;
  if (input.confirmedContract) {
    // P0-03: Block using any material whose server delete sync is still pending!
    const deletedRef = input.confirmedContract.documentVersions.find((ref) =>
      isDocumentPendingServerDelete(ref.documentId),
    );
    if (deletedRef) {
      throw new LocalAIError(
        "DELETED_MATERIAL_PENDING_SYNC",
        "삭제된 학습자료의 서버 동기화가 완료되지 않아 이 평가 계약을 사용할 수 없습니다. '내 학습자료'에서 삭제 동기화를 먼저 완료해 주세요.",
      );
    }
    requestBody = {
      run_id: runId,
      model_name: input.modelName,
      embedding_model: input.embeddingModel || undefined,
      answer: input.answer,
      contract_id: input.confirmedContract.contractId,
      contract_version: input.confirmedContract.version,
      use_reranker: input.useReranker ?? true,
      num_ctx: input.numCtx ?? 4096,
      max_output_tokens: input.maxOutputTokens ?? 1024,
    };
  } else {
    const staticContract = resolveEvaluationContract(
      input.conceptId,
      input.phase,
      {
        questionId: input.questionId,
        rubricId: input.rubricId,
        rubricScope: input.rubricScope,
      },
    );
    if (!staticContract) {
      throw new LocalAIError(
        "NO_CONFIRMED_CONTRACT",
        "이 개념에 확정된 로컬 AI 평가 계약이 없습니다. '나의 학습 > 자료 등록'에서 자료를 색인하고 평가 계약을 확정한 뒤 시도하거나 자기점검 모드를 이용해 주세요.",
      );
    }
    requestBody = {
      run_id: runId,
      model_name: input.modelName,
      embedding_model: input.embeddingModel || undefined,
      answer: input.answer,
      concept_id: staticContract.conceptId,
      question_id: staticContract.questionId,
      rubric_id: staticContract.rubricId,
      rubric_version: staticContract.rubricVersion,
      rubric_scope: staticContract.rubricScope,
      phase: staticContract.phase,
      revision_focus_criterion_ids: input.revisionFocusCriterionIds,
      use_reranker: input.useReranker ?? true,
      num_ctx: input.numCtx ?? 4096,
      max_output_tokens: input.maxOutputTokens ?? 1024,
    };
  }

  if (input.geminiConsent) {
    requestBody.ai_engine = "gemini";
    requestBody.external_processing_confirmed = true;
  }

  let res: Response;
  try {
    res = await fetchFn(`${API_BASE}/local/evaluate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(requestBody),
      signal: input.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new LocalAIError(
        "RUN_CANCELLED",
        "로컬 AI 평가를 취소했습니다. 작성한 답변 초안은 그대로 보존되었습니다.",
      );
    }
    throw new LocalAIError(
      "LOCAL_API_UNREACHABLE",
      input.geminiConsent
        ? "평가 서버에 연결할 수 없어요. 네트워크를 확인한 뒤 저장된 답변으로 다시 시도해 주세요."
        : "로컬 백엔드 서버(FastAPI)에 연결할 수 없습니다. 답변은 보존되었으며 자기점검 또는 체험 모드로 전환할 수 있습니다.",
    );
  }

  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const err = extractApiError(
      body,
      `로컬 AI 평가에 실패했습니다 (HTTP ${res.status}).`,
    );
    throw new LocalAIError(err.code, err.message, res.status);
  }

  if (!body?.candidate || !Array.isArray(body.rubricItems) || !Array.isArray(body.approvedSources)) {
    throw new LocalAIError("INVALID_RESPONSE", "평가 응답 형식을 확인할 수 없어요. 초안을 확인하고 다시 시도해 주세요.");
  }
  const expected = input.confirmedContract;
  if (expected && input.geminiConsent && (
    body.contractId !== expected.contractId || body.contractVersion !== expected.version ||
    body.rubricId !== expected.rubricId || body.rubricVersion !== expected.rubricVersion ||
    body.rubricScope !== expected.rubricScope || body.questionText !== expected.questionText ||
    (body.runId && body.runId !== runId)
  )) {
    throw new LocalAIError("CONTRACT_MISMATCH", "질문 또는 평가 기준 버전이 달라서 결과를 저장하지 않았어요. 자료에서 학습을 다시 시작해 주세요.");
  }
  const candidate = body.candidate as Candidate;
  const delivered = body.approvedSources as { id: string; page: string; text: string }[];
  if (delivered.some(s => !s || typeof s.id !== "string" || !s.id ||
      typeof s.text !== "string" || !s.text.trim() || typeof s.page !== "string") ||
      new Set(delivered.map(s => s.id)).size !== delivered.length) {
    throw new LocalAIError("INVALID_RESPONSE", "참고한 원문을 구분할 수 없어요. 저장된 답변으로 다시 시도해 주세요.");
  }
  // Join display-only metadata locally. Never send material names or file paths to the model.
  const approvedSources = delivered.map(({ id, page, text }) => {
    const refs = expected?.documentVersions ?? [];
    const ref = refs.length === 1 ? refs[0] : refs.find(r =>
      id.startsWith(r.documentId + "-") && /^-p\d+-c\d+$/.test(id.slice(r.documentId.length)));
    if (!ref) return { id, page, text };
    const material = input.materials?.find(m => m.id === ref.documentId &&
      m.version === ref.version && m.contentHash === ref.contentHash);
    const title = material?.fileName || material?.title ||
      (input.materialSnapshot?.id === ref.documentId ? input.materialSnapshot.title : undefined);
    const fragment = id.startsWith(ref.documentId + "-")
      ? /^-p\d+-c(\d+)$/.exec(id.slice(ref.documentId.length))?.[1] : undefined;
    return {
      id, text, page: fragment ? page + " · 자료 구간 " + fragment : page,
      materialTitle: title, documentId: ref.documentId, documentVersion: ref.version,
    };
  });
  const rubricItems = (body.rubricItems as LiveRubric["rubricItems"]).map(item => {
    if (!expected) return item;
    const criterion = expected.criteria.find(c => c.id === item.id);
    return { ...item, sourceQuote: item.sourceQuote ?? criterion?.sourceQuote ?? null };
  });

  const liveRubric: LiveRubric = {
    rubricId: String(body.rubricId ?? ""),
    scope: (body.rubricScope as RubricScope) ?? "full_explanation",
    version: String(body.rubricVersion ?? "LOCAL-V1"),
    approvedSources,
    rubricItems,
  };

  const resolvedContractSource: LocalEvaluateResult["contractSource"] =
    body.contractSource === "auto_verified_from_pdf"
      ? "auto_verified_from_pdf"
      : body.contractSource === "user_reviewed_material"
        ? "user_reviewed_material"
        : "static_db";
  const isPdfMaterialContract = resolvedContractSource !== "static_db";

  // Deterministic PolicyEngine calculates final score & PASS / RETRY / HOLD!
  const evaluation = evaluatePolicy({
    candidate,
    rubric: liveRubric,
    answer: input.answer,
    forcedHold: Boolean(body.holdForcedReason),
    answerLength: input.answer.trim().length,
    selfScore: input.selfScore,
    phase: input.phase,
    attemptCount: input.attemptCount,
    evidenceSourceLabel: isPdfMaterialContract
      ? "등록한 학습자료"
      : "시연용 개념 카드 fixture",
    evidenceKind: isPdfMaterialContract ? "verified" : "fixture",
  });


  return {
    runId: String(body.runId ?? runId),
    evaluation,
    retrievalMode: (body.retrievalMode as RetrievalExecutionMode) ?? "keyword_only",
    contractSource: resolvedContractSource,
    contractId: String(body.contractId ?? ""),
    contractVersion:
      typeof body.contractVersion === "number" ? body.contractVersion : undefined,
    questionText:
      typeof body.questionText === "string"
        ? body.questionText
        : input.confirmedContract?.questionText,
    evidenceSnapshotId: String(body.evidenceSnapshotId ?? ""),
    modelName: String(body.providerMetrics?.modelName ?? input.modelName),
    modelDigest: body.providerMetrics?.modelDigest ?? undefined,
    events: (body.events as WorkflowEvent[]) ?? [],
    holdForcedReason: body.holdForcedReason ?? null,
  };
}
