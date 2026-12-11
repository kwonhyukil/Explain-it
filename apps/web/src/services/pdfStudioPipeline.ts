import type { BundledSamplePdf } from "../data/samplePdfs";
import { extractConceptCandidates } from "../features/documents/conceptExtractor";
import { getMaterialChunksDetailed } from "../infrastructure/materialStore";
import type {
  LearningConcept,
  LearningMaterial,
  MaterialBlueprintResponse,
} from "../types";
import {
  extractPastedText,
  extractPdfFile,
  extractPdfFromBytes,
  type DocumentExtractionResult,
} from "./documentService";
import {
  generateMaterialBlueprint,
  GEMINI_MATERIAL_MODEL,
  getLocalStatus,
  indexMaterialOnServer,
  LocalAIError,
  prepareConceptContract,
  readLocalAiSettings,
  resolvePreferredLocalModels,
  writeLocalAiSettings,
  type PrepareConceptResponse,
} from "./LocalAIService";
import { importMaterialTransaction } from "./materialOperationService";
import {
  buildTemplateQuestionDraft,
  getMaterialConcepts,
  readWorkspaceState,
  workspaceService,
} from "./workspaceService";

export type StudioPipelineStage =
  | "extract"
  | "save_and_index"
  | "blueprint"
  | "ready";

export interface StudioPipelineProgress {
  stage: StudioPipelineStage;
  label: string;
  detail: string;
  completedStages: StudioPipelineStage[];
  pageCount?: number;
  charCount?: number;
  chunkCount?: number;
  warning?: string;
}

export type PdfStudioUploadSource =
  | {
      kind: "pdf_file";
      file: File;
      subjectName?: string;
      title?: string;
    }
  | {
      kind: "sample_pdf";
      sample: BundledSamplePdf;
    }
  | {
      kind: "text_paste";
      title: string;
      text: string;
      subjectName?: string;
    };

export interface PdfStudioPipelineResult {
  material: LearningMaterial;
  concepts: LearningConcept[];
  blueprint: MaterialBlueprintResponse | null;
  usedLocalAi: boolean;
  reusedExisting: boolean;
  fallbackNotice?: string;
  lowTextSlideWarning?: string;
}

function checkAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException("PDF 분석을 취소했습니다.", "AbortError");
  }
}

function waitAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  if (!signal) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
  if (signal.aborted) {
    return Promise.reject(new DOMException("요청을 취소했습니다.", "AbortError"));
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("요청을 취소했습니다.", "AbortError"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Re-indexes one or more browser-persisted materials (IndexedDB chunks) into the
 * currently running FastAPI local SQLite RAG store. Heals mismatches caused by
 * offline uploads, worktree/DB switches, or SQLite resets.
 */
export async function syncMaterialsToLocalServer(
  documentIds: string[],
  subjectIdOverride?: string,
  options?: {
    embeddingModel?: string;
    signal?: AbortSignal;
    fetchImpl?: typeof fetch;
  },
): Promise<number> {
  const fetchFn = options?.fetchImpl ?? fetch;
  const ws = readWorkspaceState();
  let embedModel =
    options?.embeddingModel?.trim() ||
    readLocalAiSettings().selectedEmbedModel.trim();

  if (!embedModel) {
    try {
      const st = await getLocalStatus(fetchFn);
      if (st.ollama.available) {
        const resolved = resolvePreferredLocalModels(st, readLocalAiSettings());
        writeLocalAiSettings(resolved);
        embedModel = resolved.selectedEmbedModel.trim();
      }
    } catch {
      // Best-effort embedding model lookup; skipEmbeddings fallback still indexes BM25 cleanly
    }
  }

  let synced = 0;
  for (const docId of [...new Set(documentIds)]) {
    const mat = ws.materials.find((m) => m.id === docId);
    if (!mat) continue;
    const lookup = await getMaterialChunksDetailed(docId);
    if (lookup.status !== "found" || lookup.chunks.length === 0) {
      throw new LocalAIError(
        "LOCAL_CHUNKS_MISSING",
        `‘${mat.title}’ 자료의 원문 데이터가 이 브라우저에 남아 있지 않습니다. '내 강의실'에서 해당 PDF를 다시 등록해 주세요.`,
      );
    }
    await indexMaterialOnServer(
      {
        documentId: mat.id,
        subjectId: subjectIdOverride || mat.subjectId,
        title: mat.title,
        documentVersion: mat.version,
        contentHash: mat.contentHash,
        chunks: lookup.chunks,
        isPastedText: mat.sourceType === "text_paste",
        embeddingModel: embedModel || undefined,
        skipEmbeddings: !embedModel,
        signal: options?.signal,
      },
      fetchFn,
    );
    synced += 1;
  }
  return synced;
}

/**
 * Wraps `prepareConceptContract` with automatic self-healing:
 * 1) If FastAPI reports `CONTRACT_DOCUMENT_NOT_READY` or `CONTRACT_SUBJECT_MISMATCH`
 *    (e.g., PDF was uploaded while offline or under a different SQLite DB), automatically
 *    re-indexes the browser's IndexedDB chunks into the local server and retries once.
 * 2) If FastAPI reports `LOCAL_AI_BUSY` (429 from single-GPU prefetch slot), waits briefly
 *    and retries once cleanly.
 */
export async function prepareConceptContractWithAutoIndex(
  input: Parameters<typeof prepareConceptContract>[0],
  fetchImpl: typeof fetch = fetch,
): Promise<PrepareConceptResponse> {
  try {
    return await prepareConceptContract(input, fetchImpl);
  } catch (err) {
    const isIndexMismatch =
      err instanceof LocalAIError &&
      (err.code === "CONTRACT_DOCUMENT_NOT_READY" ||
        err.code === "CONTRACT_SUBJECT_MISMATCH" ||
        /로컬 색인이 완료되지 않아|소속이 아닙니다/.test(err.message));

    if (!input.geminiConsent && isIndexMismatch && input.documentIds.length > 0) {
      const synced = await syncMaterialsToLocalServer(
        input.documentIds,
        input.subjectId,
        {
          embeddingModel: input.embeddingModel,
          signal: input.signal,
          fetchImpl,
        },
      );
      if (synced > 0) {
        return await prepareConceptContract(input, fetchImpl);
      }
    }

    const isBusy =
      err instanceof LocalAIError &&
      (err.code === "LOCAL_AI_BUSY" || (!input.geminiConsent && err.httpStatus === 429));
    if (isBusy) {
      await waitAbortable(1800, input.signal);
      return await prepareConceptContract(input, fetchImpl);
    }

    throw err;
  }
}

/**
 * Triggers Stage 2 background prefetch for a single concept (e.g. Concept #1)
 * without blocking UI transition. Uses LocalAIService in-flight deduplication.
 */
export function prefetchConceptContractInBackground(input: {
  material: LearningMaterial;
  concept: LearningConcept;
  geminiConsent?: true;
  fetchImpl?: typeof fetch;
}): void {
  const settings = readLocalAiSettings();
  const modelName = input.geminiConsent ? GEMINI_MATERIAL_MODEL : settings.selectedChatModel;
  if (!modelName.trim()) return;
  void prepareConceptContractWithAutoIndex(
    {
      modelName,
      geminiConsent: input.geminiConsent,
      embeddingModel: input.geminiConsent ? undefined : settings.selectedEmbedModel || undefined,
      conceptId: input.concept.id,
      conceptTitle: input.concept.title,
      subjectId: input.material.subjectId,
      documentIds: [input.material.id],
      learningGoal: input.concept.learningGoal ?? input.concept.description,
      explainQuestion: input.concept.explainQuestion,
      sourcePages: input.concept.sourcePages,
      autoConfirm: true,
    },
    input.fetchImpl,
  ).catch(() => {
    // Silent best-effort prefetch: SessionPage / learningService handles Stage 2 on demand if needed
  });
}

/**
 * End-to-end v4.0 Stage 1 One-Step PDF Upload Pipeline:
 * 1. Extract real PDF/text + repeated header/footer cleanup + low-text slide detection
 * 2. Durable browser save (IndexedDB + Web Locks) + Local server RAG indexing (if available)
 * 3. Length-adaptive LLM Document Blueprint (if local AI available) OR honest rule-based fallback
 * 4. Persist concepts + start non-blocking background Stage-2 prefetch for Concept #1
 */
export async function runPdfStudioUploadPipeline(input: {
  source: PdfStudioUploadSource;
  geminiConsent?: true;
  allowLegacyProbe?: boolean;
  allowDuplicate?: boolean;
  onProgress?: (progress: StudioPipelineProgress) => void;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}): Promise<PdfStudioPipelineResult> {
  const fetchFn = input.fetchImpl ?? fetch;
  const useGemini = input.geminiConsent === true;
  const useLegacyProbe = !useGemini && input.allowLegacyProbe !== false;
  const completed: StudioPipelineStage[] = [];
  const report = (
    stage: StudioPipelineStage,
    label: string,
    detail: string,
    extra?: Partial<StudioPipelineProgress>,
  ) => {
    input.onProgress?.({
      stage,
      label,
      detail,
      completedStages: [...completed],
      ...extra,
    });
  };

  checkAborted(input.signal);

  // ── Stage 1: Real PDF / Text Extraction ──────────────────────────────────
  report(
    "extract",
    "강의자료 원문을 추출하고 있어요",
    input.source.kind === "sample_pdf"
      ? `체험용 제작 PDF(‘${input.source.sample.title}’)를 읽고 있습니다.`
      : "PDF 텍스트를 추출하고 반복 머리글·바닥글을 정리하고 있습니다.",
  );

  const initialSubjectName =
    input.source.kind === "sample_pdf"
      ? input.source.sample.subjectHint
      : input.source.subjectName?.trim() || "내 강의자료";
  const { subject: initialSubject } =
    await workspaceService.findOrCreateUserSubjectLocked(initialSubjectName);

  let extraction: DocumentExtractionResult;
  const isSample = input.source.kind === "sample_pdf";
  const sampleDisclaimer =
    input.source.kind === "sample_pdf"
      ? input.source.sample.originNotice
      : undefined;

  if (input.source.kind === "pdf_file") {
    extraction = await extractPdfFile(
      input.source.file,
      initialSubject.id,
      input.source.title,
    );
  } else if (input.source.kind === "sample_pdf") {
    const res = await fetchFn(input.source.sample.publicUrl, {
      signal: input.signal,
    });
    if (!res.ok) {
      throw new Error(
        `체험용 샘플 PDF를 불러오지 못했습니다 (HTTP ${res.status}).`,
      );
    }
    const bytes = new Uint8Array(await res.arrayBuffer());
    extraction = await extractPdfFromBytes({
      bytes,
      fileName: input.source.sample.fileName,
      subjectId: initialSubject.id,
      title: input.source.sample.title,
    });
  } else {
    extraction = extractPastedText({
      title: input.source.title,
      text: input.source.text,
      subjectId: initialSubject.id,
    });
  }

  checkAborted(input.signal);

  // Duplicate check: reuse existing material cleanly unless caller requested new version
  const latestWs = readWorkspaceState();
  const existingDup = latestWs.materials.find(
    (m) => m.contentHash === extraction.contentHash,
  );
  const retryGeminiDraft = Boolean(
    useGemini && existingDup && !input.allowDuplicate &&
    existingDup.blueprintStatus !== "ready" &&
    getMaterialConcepts(existingDup.id, latestWs).length === 0,
  );
  if (existingDup && !input.allowDuplicate && !retryGeminiDraft) {
    // If local AI is now online and this previously saved material is either missing
    // from the local SQLite index or only had a rule-based roadmap, heal it cleanly.
    if (useLegacyProbe) {
      try {
        const status = await getLocalStatus(fetchFn);
        if (
          status.ollama.available &&
          (status.ollama.installed_models?.length ?? 0) > 0
        ) {
          if (existingDup.blueprintStatus !== "ready") {
            completed.push("extract");
            report(
              "blueprint",
              "로컬 AI로 기존 자료를 다시 분석하고 있어요",
              `‘${existingDup.title}’ 자료를 로컬 서버에 색인하고 핵심 개념을 갱신 중입니다.`,
              {
                pageCount: existingDup.pageCount,
                charCount: existingDup.charCount,
                chunkCount: existingDup.chunkCount,
              },
            );
            const upgraded = await reanalyzeMaterialWithLocalAi(existingDup.id, {
              signal: input.signal,
              fetchImpl: fetchFn,
            });
            completed.push("save_and_index", "blueprint", "ready");
            return {
              material: upgraded.material,
              concepts: upgraded.concepts,
              blueprint: upgraded.blueprint,
              usedLocalAi: true,
              reusedExisting: true,
              lowTextSlideWarning: upgraded.material.lowTextSlideWarning,
            };
          }

          // Blueprint already ready: ensure the local SQLite server also holds this document's index
          const idxRes = await fetchFn(
            `/api/v1/materials/${encodeURIComponent(existingDup.id)}/index-status`,
            { signal: input.signal },
          ).catch(() => null);
          if (idxRes && idxRes.ok) {
            const idxBody = (await idxRes.json().catch(() => null)) as
              | { index_status?: string; subject_id?: string }
              | null;
            if (
              idxBody &&
              (idxBody.index_status !== "READY" ||
                (idxBody.subject_id && idxBody.subject_id !== existingDup.subjectId))
            ) {
              await syncMaterialsToLocalServer(
                [existingDup.id],
                existingDup.subjectId,
                { signal: input.signal, fetchImpl: fetchFn },
              );
            }
          }
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") throw err;
        // Offline or transient failure: continue safely with existing browser-saved material
      }

    }

    const existingConcepts = getMaterialConcepts(existingDup.id, readWorkspaceState());
    completed.push("extract", "save_and_index", "blueprint", "ready");
    report(
      "ready",
      "이미 등록된 강의자료로 바로 이동합니다",
      `‘${existingDup.title}’ 자료와 ${existingConcepts.length}개 개념을 불러왔습니다.`,
      {
        pageCount: existingDup.pageCount,
        charCount: existingDup.charCount,
        chunkCount: existingDup.chunkCount,
      },
    );
    return {
      material: existingDup,
      concepts: existingConcepts,
      blueprint: null,
      usedLocalAi: existingDup.blueprintStatus === "ready",
      reusedExisting: true,
      lowTextSlideWarning: existingDup.lowTextSlideWarning,
    };
  }

  completed.push("extract");

  // ── Stage 2: Durable Local Save + Server RAG Indexing ────────────────────
  report(
    "save_and_index",
    "원문을 저장하고 검색 색인을 준비하고 있어요",
    `${extraction.pageCount}쪽 · ${extraction.charCount.toLocaleString()}자 · ${extraction.chunks.length}개 문단 추출 완료`,
    {
      pageCount: extraction.pageCount,
      charCount: extraction.charCount,
      chunkCount: extraction.chunks.length,
      warning: extraction.lowTextSlideWarning,
    },
  );

  // Save chunks + material record first without creating premature template concepts
  const tx = retryGeminiDraft && existingDup ? { material: existingDup } : await importMaterialTransaction({
    extraction,
    subjectId: initialSubject.id,
    selectedCandidates: [],
    questionType: "definition",
    questionDrafts: {},
    allowDuplicateAsNewVersion: Boolean(input.allowDuplicate),
  });

  checkAborted(input.signal);

  // Check local AI server availability & auto-pick preferred installed models if unset
  let localChatModel = "";
  let localEmbedModel = "";
  let localAiHealthy = false;
  let fallbackNotice: string | undefined;

  if (useGemini) {
    localChatModel = GEMINI_MATERIAL_MODEL;
    localAiHealthy = true;
  } else if (useLegacyProbe) {
    try {
      const status = await getLocalStatus(fetchFn);
      if (
        status.ollama.available &&
        (status.ollama.installed_models?.length ?? 0) > 0
      ) {
        const resolved = resolvePreferredLocalModels(status, readLocalAiSettings());
        writeLocalAiSettings(resolved);
        localChatModel = resolved.selectedChatModel;
        localEmbedModel = resolved.selectedEmbedModel;
        localAiHealthy = Boolean(localChatModel);
      } else {
        fallbackNotice =
          "로컬 Ollama가 실행 중이지 않아 규칙 기반 핵심 개념 후보로 로드맵을 구성했어요. 로컬 AI 서버를 실행한 뒤 자료 화면에서 'AI로 다시 분석'을 누르면 정밀 분석할 수 있습니다.";
      }
    } catch {
      fallbackNotice =
        "로컬 AI 서버에 연결되지 않아 브라우저 규칙 기반 분석으로 로드맵을 구성했어요(자기점검 모드로 바로 학습할 수 있습니다).";
    }
  }

  let serverIndexed = false;
  if (localAiHealthy) {
    try {
      await indexMaterialOnServer(
        {
          documentId: tx.material.id,
          subjectId: tx.material.subjectId,
          title: tx.material.title,
          documentVersion: tx.material.version,
          contentHash: tx.material.contentHash,
          chunks: extraction.chunks,
          isPastedText: extraction.sourceType === "text_paste",
          embeddingModel: localEmbedModel || undefined,
          skipEmbeddings: !localEmbedModel,
          signal: input.signal,
        },
        fetchFn,
      );
      serverIndexed = true;
    } catch (err) {
      if (useGemini || (err instanceof DOMException && err.name === "AbortError")) throw err;
      fallbackNotice =
        err instanceof Error
          ? `로컬 서버 색인 중 문제가 발생해 브라우저 규칙 기반 로드맵으로 전환했어요 (${err.message}).`
          : "로컬 서버 색인에 실패해 브라우저 규칙 기반 로드맵으로 전환했어요.";
    }
  }

  checkAborted(input.signal);
  completed.push("save_and_index");

  // ── Stage 3: Stage-1 LLM Document Blueprint OR Honest Rule Fallback ──────
  report(
    "blueprint",
    serverIndexed
      ? "로컬 AI가 핵심 개념과 역설명 질문을 구성하고 있어요"
      : "문서 소제목과 핵심 용어로 학습 개념을 정리하고 있어요",
    serverIndexed
      ? `모델 ${localChatModel}로 문서 구조와 핵심 개념을 추출 중입니다.`
      : "오프라인 규칙 기반 후보를 생성하고 있습니다.",
    {
      pageCount: extraction.pageCount,
      charCount: extraction.charCount,
      chunkCount: extraction.chunks.length,
      warning: extraction.lowTextSlideWarning,
    },
  );

  let blueprint: MaterialBlueprintResponse | null = null;
  let finalSubject = latestWs.customSubjects.find((subject) => subject.id === tx.material.subjectId) ?? initialSubject;
  let conceptsInput: {
    order: number;
    title: string;
    learningGoal: string;
    explainQuestion: string;
    sourcePages: number[];
    anchorChunkIds: string[];
    originType: NonNullable<LearningConcept["originType"]>;
  }[] = [];

  if (serverIndexed && localChatModel) {
    try {
      blueprint = await generateMaterialBlueprint(
        {
          documentId: tx.material.id,
          modelName: localChatModel,
          geminiConsent: input.geminiConsent,
          titleHint: tx.material.title,
          maxConcepts: 5,
          signal: input.signal,
        },
        fetchFn,
      );

      if (
        blueprint.inferredSubjectName &&
        blueprint.inferredSubjectName.trim() !== initialSubject.name &&
        input.source.kind !== "sample_pdf"
      ) {
        const matchedSubj =
          await workspaceService.findOrCreateUserSubjectLocked(
            blueprint.inferredSubjectName,
          );
        finalSubject = matchedSubj.subject;
        // Re-index subject_id association if subject changed so contract subject checks stay consistent
        if (finalSubject.id !== tx.material.subjectId) {
          await indexMaterialOnServer(
            {
              documentId: tx.material.id,
              subjectId: finalSubject.id,
              title: blueprint.documentTitle || tx.material.title,
              documentVersion: tx.material.version,
              contentHash: tx.material.contentHash,
              chunks: extraction.chunks,
              isPastedText: extraction.sourceType === "text_paste",
              embeddingModel: localEmbedModel || undefined,
              skipEmbeddings: !localEmbedModel,
              signal: input.signal,
            },
            fetchFn,
          );
        }
      }

      conceptsInput = blueprint.concepts.map((c) => ({
        order: c.order,
        title: c.title,
        learningGoal: c.learningGoal,
        explainQuestion: c.explainQuestion,
        sourcePages: c.sourcePages,
        anchorChunkIds: c.anchorChunkIds,
        originType: "pdf_ai_blueprint",
      }));
    } catch (err) {
      if (useGemini || (err instanceof DOMException && err.name === "AbortError")) throw err;
      fallbackNotice =
        err instanceof Error
          ? `로컬 AI 개념 추출이 실패해 규칙 기반 개념 후보로 대체했어요 (${err.message}).`
          : "로컬 AI 개념 추출이 실패해 규칙 기반 개념 후보로 대체했어요.";
    }
  }

  // Honest rule-based fallback when local AI is offline or Blueprint failed
  if (conceptsInput.length === 0) {
    const ruleCands = extractConceptCandidates({
      documentId: tx.material.id,
      title: tx.material.title,
      chunks: extraction.chunks,
      maxCandidates: 5,
    });
    conceptsInput = ruleCands.map((cand, idx) => ({
      order: idx + 1,
      title: cand.name,
      learningGoal: `${cand.sourceReasonLabel} — 원문 ${cand.pageNumbers.map((p) => `${p}쪽`).join(", ")}의 핵심 내용을 자신의 언어로 설명합니다.`,
      explainQuestion: buildTemplateQuestionDraft(cand.name, "definition"),
      sourcePages: cand.pageNumbers.length > 0 ? cand.pageNumbers : [1],
      anchorChunkIds: cand.chunkIds,
      originType: "pdf_rule_fallback",
    }));
  }

  checkAborted(input.signal);

  const applied = await workspaceService.applyMaterialBlueprintLocked({
    materialId: tx.material.id,
    subjectId: finalSubject.id,
    subjectName: finalSubject.name,
    documentTitle: blueprint?.documentTitle || tx.material.title,
    inferredSubjectName: blueprint?.inferredSubjectName || finalSubject.name,
    summaryOneLine:
      blueprint?.summaryOneLine ||
      `${extraction.pageCount}쪽 강의자료에서 핵심 개념 ${conceptsInput.length}개를 정리했습니다.`,
    blueprintStatus: blueprint ? "ready" : "fallback_rule",
    samplingStrategy: blueprint?.samplingStrategy,
    sampledSourcePages: blueprint?.sampledSourcePages,
    lowTextSlideWarning: extraction.lowTextSlideWarning,
    isSampleMaterial: isSample,
    sampleDisclaimer,
    replaceLinkedConcepts: true,
    concepts: conceptsInput,
  });

  completed.push("blueprint", "ready");
  report(
    "ready",
    "맞춤형 학습 로드맵이 준비되었어요",
    `${applied.concepts.length}개 핵심 개념과 역설명 질문을 구성했습니다.`,
    {
      pageCount: extraction.pageCount,
      charCount: extraction.charCount,
      chunkCount: extraction.chunks.length,
      warning: extraction.lowTextSlideWarning,
    },
  );

  // Stage 2 non-blocking background prefetch for Concept #1 (only when Local AI & server index succeeded!)
  if (useLegacyProbe && blueprint && applied.concepts.length > 0) {
    prefetchConceptContractInBackground({
      material: applied.material,
      concept: applied.concepts[0],
      fetchImpl: fetchFn,
    });
  }

  return {
    material: applied.material,
    concepts: applied.concepts,
    blueprint,
    usedLocalAi: Boolean(blueprint) && !useGemini,
    reusedExisting: false,
    fallbackNotice,
    lowTextSlideWarning: extraction.lowTextSlideWarning,
  };
}

/**
 * P1: Re-indexes and re-runs Stage-1 LLM Blueprint on an already uploaded material
 * (e.g., when a user originally uploaded offline and later starts Ollama).
 */
export async function reanalyzeMaterialWithLocalAi(
  materialId: string,
  options?: { signal?: AbortSignal; fetchImpl?: typeof fetch },
): Promise<{
  material: LearningMaterial;
  concepts: LearningConcept[];
  blueprint: MaterialBlueprintResponse;
}> {
  const fetchFn = options?.fetchImpl ?? fetch;
  const ws = readWorkspaceState();
  const mat = ws.materials.find((m) => m.id === materialId);
  if (!mat) throw new Error("다시 분석할 강의자료를 찾을 수 없습니다.");

  const lookup = await getMaterialChunksDetailed(materialId);
  if (lookup.status !== "found" || lookup.chunks.length === 0) {
    throw new Error(
      "브라우저에서 원문 텍스트를 찾을 수 없습니다. PDF를 다시 등록해 주세요.",
    );
  }

  const status = await getLocalStatus(fetchFn);
  if (!status.ollama.available) {
    throw new Error(
      "로컬 Ollama 서버가 실행 중이지 않습니다. Ollama를 켠 뒤 다시 시도해 주세요.",
    );
  }
  const resolved = resolvePreferredLocalModels(status, readLocalAiSettings());
  writeLocalAiSettings(resolved);
  if (!resolved.selectedChatModel) {
    throw new Error("설치된 로컬 AI 채팅 모델을 찾지 못했습니다.");
  }

  await indexMaterialOnServer(
    {
      documentId: mat.id,
      subjectId: mat.subjectId,
      title: mat.title,
      documentVersion: mat.version,
      contentHash: mat.contentHash,
      chunks: lookup.chunks,
      isPastedText: mat.sourceType === "text_paste",
      embeddingModel: resolved.selectedEmbedModel || undefined,
      skipEmbeddings: !resolved.selectedEmbedModel,
      signal: options?.signal,
    },
    fetchFn,
  );

  const blueprint = await generateMaterialBlueprint(
    {
      documentId: mat.id,
      modelName: resolved.selectedChatModel,
      titleHint: mat.title,
      maxConcepts: 5,
      signal: options?.signal,
    },
    fetchFn,
  );

  const applied = await workspaceService.applyMaterialBlueprintLocked({
    materialId: mat.id,
    subjectId: mat.subjectId,
    subjectName: mat.inferredSubjectName || "내 강의자료",
    documentTitle: blueprint.documentTitle || mat.title,
    inferredSubjectName: blueprint.inferredSubjectName,
    summaryOneLine: blueprint.summaryOneLine,
    blueprintStatus: "ready",
    samplingStrategy: blueprint.samplingStrategy,
    sampledSourcePages: blueprint.sampledSourcePages,
    replaceLinkedConcepts: true,
    concepts: blueprint.concepts.map((c) => ({
      order: c.order,
      title: c.title,
      learningGoal: c.learningGoal,
      explainQuestion: c.explainQuestion,
      sourcePages: c.sourcePages,
      anchorChunkIds: c.anchorChunkIds,
      originType: "pdf_ai_blueprint",
    })),
  });

  if (applied.concepts.length > 0) {
    prefetchConceptContractInBackground({
      material: applied.material,
      concept: applied.concepts[0],
      fetchImpl: fetchFn,
    });
  }

  return {
    material: applied.material,
    concepts: applied.concepts,
    blueprint,
  };
}
