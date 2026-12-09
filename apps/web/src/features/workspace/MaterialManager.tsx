import { useEffect, useState } from "react";
import { useAppContext } from "../../appContext";
import { Icon } from "../../components/Icon";
import { Badge, Button, ErrorState, formatDate } from "../../components/UiPrimitives";
import {
  getAllMaterialChunks,
  getMaterialChunksDetailed,
  getTemporaryMaterials,
  removeTemporaryMaterial,
} from "../../infrastructure/materialStore";
import {
  DocumentProcessingError,
  extractPastedText,
  extractPdfFile,
  type DocumentExtractionResult,
} from "../../services/documentService";
import {
  confirmLocalContract,
  deleteMaterialIndexOnServer,
  draftLocalContract,
  indexMaterialOnServer,
  listIndexedMaterials,
  listLocalContracts,
  readLocalAiSettings,
  recordPendingIndexDelete,
  retryPendingIndexDeletes,
  type LocalContractDraftResponse,
  type ServerMaterialIndexStatus,
} from "../../services/LocalAIService";
import {
  auditPersistedMaterials,
  deleteMaterialTransaction,
  importMaterialTransaction,
  MaterialOperationError,
  registerTemporaryMaterial,
  type MaterialAuditEntry,
} from "../../services/materialOperationService";
import {
  buildTemplateQuestionDraft,
  getAllConcepts,
  getAllSubjects,
  isDbDemoConcept,
  workspaceService,
} from "../../services/workspaceService";
import type {
  ConceptCandidate,
  EvidenceRecord,
  LearningConcept,
  LearningMaterial,
  LocalContractCriterion,
  LocalEvaluationContract,
  MaterialChunk,
  MaterialIndexStatus,
  QuestionType,
  WorkspaceState,
} from "../../types";
import {
  createCandidateFromSelection,
  extractConceptCandidates,
} from "../documents/conceptExtractor";
import {
  LOCAL_SEARCH_DISCLAIMER,
  searchLocalEvidence,
} from "../evidence/localEvidenceSearch";

const QUESTION_TYPE_OPTIONS: { value: QuestionType; label: string }[] = [
  { value: "definition", label: "개념 정의" },
  { value: "mechanism", label: "작동 원리" },
  { value: "comparison", label: "개념 비교" },
  { value: "rationale", label: "사용 이유" },
  { value: "execution_order", label: "실행 순서" },
  { value: "real_case", label: "실제 사례" },
  { value: "misconception_check", label: "오개념 확인" },
  { value: "transfer", label: "새로운 상황 응용" },
];

type WizardStep = 1 | 2 | 3;

export function MaterialManager({
  workspace,
  defaultSubjectId,
  onRefresh,
  onStartConcept,
}: {
  workspace: WorkspaceState;
  defaultSubjectId: string;
  onRefresh: () => void;
  onStartConcept: (concept: LearningConcept, material?: LearningMaterial) => void;
}) {
  const { aiMode, pendingIndexDeletes, refreshPendingIndexDeletes } =
    useAppContext();
  const subjects = getAllSubjects(workspace);
  const allConcepts = getAllConcepts(workspace);

  const [subjectId, setSubjectId] = useState(
    subjects.some((s) => s.id === defaultSubjectId)
      ? defaultSubjectId
      : subjects[0]?.id ?? "db",
  );
  const [inputMode, setInputMode] = useState<"pdf" | "text">("pdf");
  const [step, setStep] = useState<WizardStep>(1);
  const [titleInput, setTitleInput] = useState("");
  const [pastedText, setPastedText] = useState("");
  const [extracting, setExtracting] = useState(false);
  const [extractionError, setExtractionError] = useState<{
    code: string;
    message: string;
    suggestion: string;
  } | null>(null);
  const [duplicateFound, setDuplicateFound] = useState<LearningMaterial | null>(
    null,
  );
  const [extraction, setExtraction] = useState<DocumentExtractionResult | null>(
    null,
  );
  const [previewPage, setPreviewPage] = useState(1);
  const [candidates, setCandidates] = useState<ConceptCandidate[]>([]);
  const [customCandName, setCustomCandName] = useState("");
  const [selectedSentence, setSelectedSentence] = useState("");
  const [selectedSentenceTitle, setSelectedSentenceTitle] = useState("");
  const [questionType, setQuestionType] = useState<QuestionType>("definition");
  const [questionDrafts, setQuestionDrafts] = useState<Record<string, string>>(
    {},
  );
  const [saving, setSaving] = useState(false);
  const [saveWarning, setSaveWarning] = useState("");
  const [idbRecoveryOffer, setIdbRecoveryOffer] = useState<{
    message: string;
    allowDuplicate: boolean;
  } | null>(null);
  const [tempMaterials, setTempMaterials] = useState<LearningMaterial[]>(() =>
    getTemporaryMaterials(),
  );
  const [auditMap, setAuditMap] = useState<Record<string, MaterialAuditEntry>>(
    {},
  );
  const [savedResult, setSavedResult] = useState<{
    material: LearningMaterial;
    concepts: LearningConcept[];
    isTemporary?: boolean;
  } | null>(null);

  // Material viewer & local evidence search state
  const [expandedMaterialId, setExpandedMaterialId] = useState<string | null>(
    null,
  );
  const [viewedChunks, setViewedChunks] = useState<MaterialChunk[]>([]);
  const [viewedError, setViewedError] = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [syncingDeletes, setSyncingDeletes] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<EvidenceRecord[] | null>(
    null,
  );

  // Local AI RAG indexing & user-reviewed evaluation contract state
  const [indexStatusMap, setIndexStatusMap] = useState<
    Record<string, ServerMaterialIndexStatus>
  >({});
  const [indexingId, setIndexingId] = useState<string | null>(null);
  const [indexFeedback, setIndexFeedback] = useState<{
    tone: "ok" | "error";
    message: string;
  } | null>(null);
  const [localContracts, setLocalContracts] = useState<
    LocalEvaluationContract[]
  >([]);
  const nonDbConcepts = allConcepts.filter((c) => !isDbDemoConcept(c.id));
  const [contractConceptId, setContractConceptId] = useState(
    nonDbConcepts[0]?.id ?? "",
  );
  const [contractMaterialIds, setContractMaterialIds] = useState<string[]>([]);
  const [contractDraft, setContractDraft] =
    useState<LocalContractDraftResponse | null>(null);
  const [draftQuestionText, setDraftQuestionText] = useState("");
  const [draftCriteria, setDraftCriteria] = useState<LocalContractCriterion[]>(
    [],
  );
  const [draftAvailableChunkIds, setDraftAvailableChunkIds] = useState<
    string[]
  >([]);
  const [draftBusy, setDraftBusy] = useState(false);
  const [contractFeedback, setContractFeedback] = useState<{
    tone: "ok" | "error";
    message: string;
  } | null>(null);

  useEffect(() => {
    if (subjects.some((s) => s.id === defaultSubjectId)) {
      setSubjectId(defaultSubjectId);
    }
  }, [defaultSubjectId]);

  const materialIdsSignature = workspace.materials
    .map((m) => `${m.id}:${m.version}:${m.persistenceStatus ?? "persisted"}`)
    .join("|");

  useEffect(() => {
    let active = true;
    const runAudit = async () => {
      if (workspace.materials.length === 0) {
        if (active) setAuditMap({});
        return;
      }
      const entries = await auditPersistedMaterials(workspace.materials);
      if (!active) return;
      const nextMap: Record<string, MaterialAuditEntry> = {};
      for (const e of entries) {
        nextMap[e.materialId] = e;
      }
      setAuditMap(nextMap);
    };
    void runAudit();
    return () => {
      active = false;
    };
  }, [materialIdsSignature]);

  const refreshServerRagState = async () => {
    try {
      const settings = readLocalAiSettings();
      const [indexedList, contractsList] = await Promise.all([
        listIndexedMaterials(settings.selectedEmbedModel || undefined),
        listLocalContracts(),
      ]);
      const map: Record<string, ServerMaterialIndexStatus> = {};
      for (const item of indexedList) {
        map[item.document_id] = item;
      }
      setIndexStatusMap(map);
      setLocalContracts(contractsList);
    } catch {
      // Offline / Mock mode: keep empty server index state quietly
    }
  };

  useEffect(() => {
    if (aiMode !== "local_ai" && workspace.materials.length === 0) return;
    void refreshServerRagState();
  }, [aiMode, materialIdsSignature]);

  useEffect(() => {
    if (
      !contractConceptId ||
      !nonDbConcepts.some((c) => c.id === contractConceptId)
    ) {
      setContractConceptId(nonDbConcepts[0]?.id ?? "");
    }
  }, [nonDbConcepts.length]);

  const resetWizard = () => {
    setStep(1);
    setExtraction(null);
    setExtractionError(null);
    setIdbRecoveryOffer(null);
    setDuplicateFound(null);
    setCandidates([]);
    setQuestionDrafts({});
    setSaveWarning("");
    setSavedResult(null);
    setPreviewPage(1);
  };

  const applyExtraction = (result: DocumentExtractionResult) => {
    const dup = workspaceService.findDuplicateMaterial(
      result.contentHash,
      subjectId,
    );
    setDuplicateFound(dup ?? null);
    setExtraction(result);
    setPreviewPage(result.pages[0]?.pageNumber ?? 1);

    const extractedCands = extractConceptCandidates({
      documentId: result.documentId,
      title: result.title,
      chunks: result.chunks,
      existingConcepts: allConcepts,
    });
    setCandidates(extractedCands);

    const drafts: Record<string, string> = {};
    for (const c of extractedCands) {
      drafts[c.candidateId] = buildTemplateQuestionDraft(c.name, questionType);
    }
    setQuestionDrafts(drafts);
    setSavedResult(null);
    setStep(2);
  };

  const handlePdfUpload = async (file: File | undefined) => {
    if (!file) return;
    setExtracting(true);
    setExtractionError(null);
    setDuplicateFound(null);
    try {
      const result = await extractPdfFile(file, subjectId, titleInput);
      applyExtraction(result);
    } catch (err) {
      if (err instanceof DocumentProcessingError) {
        setExtractionError({
          code: err.code,
          message: err.message,
          suggestion: err.suggestion,
        });
      } else {
        setExtractionError({
          code: "EXTRACTION_FAILED",
          message:
            err instanceof Error
              ? err.message
              : "PDF 텍스트 추출에 실패했어요.",
          suggestion:
            "다른 PDF를 선택하거나 '텍스트 직접 입력'으로 등록해 주세요.",
        });
      }
    } finally {
      setExtracting(false);
    }
  };

  const handleTextExtract = () => {
    setExtractionError(null);
    setDuplicateFound(null);
    try {
      const result = extractPastedText({
        text: pastedText,
        title: titleInput || "직접 입력한 강의자료",
        subjectId,
      });
      applyExtraction(result);
    } catch (err) {
      if (err instanceof DocumentProcessingError) {
        setExtractionError({
          code: err.code,
          message: err.message,
          suggestion: err.suggestion,
        });
      } else {
        setExtractionError({
          code: "EXTRACTION_FAILED",
          message:
            err instanceof Error ? err.message : "텍스트 처리에 실패했어요.",
          suggestion: "최소 10자 이상의 학습 내용을 입력해 주세요.",
        });
      }
    }
  };

  const addSentenceCandidate = () => {
    if (
      !extraction ||
      !selectedSentence.trim() ||
      !selectedSentenceTitle.trim()
    ) {
      return;
    }
    const pageChunk =
      extraction.chunks.find((c) => c.pageNumber === previewPage) ??
      extraction.chunks[0];
    if (!pageChunk) return;
    const cand = createCandidateFromSelection({
      documentId: extraction.documentId,
      name: selectedSentenceTitle,
      selectedSentence,
      chunkId: pageChunk.chunkId,
      pageNumber: previewPage,
    });
    setCandidates((prev) => [cand, ...prev]);
    setQuestionDrafts((prev) => ({
      ...prev,
      [cand.candidateId]: buildTemplateQuestionDraft(cand.name, questionType),
    }));
    setSelectedSentence("");
    setSelectedSentenceTitle("");
  };

  const addManualCandidate = () => {
    if (!extraction || !customCandName.trim()) return;
    const firstChunk = extraction.chunks[0];
    const cand: ConceptCandidate = {
      candidateId: `cand-manual-${crypto.randomUUID().slice(0, 8)}`,
      documentId: extraction.documentId,
      name: customCandName.trim(),
      sourceReason: "user_selection",
      sourceReasonLabel: "직접 추가",
      chunkIds: firstChunk ? [firstChunk.chunkId] : [],
      pageNumbers: firstChunk ? [firstChunk.pageNumber] : [1],
      excerpt: firstChunk?.text.slice(0, 120) ?? "",
      frequency: 1,
      selected: true,
    };
    setCandidates((prev) => [cand, ...prev]);
    setQuestionDrafts((prev) => ({
      ...prev,
      [cand.candidateId]: buildTemplateQuestionDraft(cand.name, questionType),
    }));
    setCustomCandName("");
  };

  const selectedCandidates = candidates.filter((c) => c.selected);

  const handleSaveMaterial = async (allowDuplicateVersion = false) => {
    if (!extraction || saving) return;
    setSaving(true);
    setSaveWarning("");
    setExtractionError(null);
    setIdbRecoveryOffer(null);
    try {
      const result = await importMaterialTransaction({
        extraction,
        subjectId,
        selectedCandidates,
        questionType,
        questionDrafts,
        allowDuplicateAsNewVersion:
          allowDuplicateVersion || Boolean(duplicateFound),
      });

      setSavedResult({
        material: result.material,
        concepts: result.concepts,
        isTemporary: false,
      });
      setStep(3);
      onRefresh();
    } catch (err) {
      if (
        err instanceof MaterialOperationError &&
        (err.code === "IDB_UNAVAILABLE" || err.code === "IDB_WRITE_FAILED")
      ) {
        setIdbRecoveryOffer({
          message: err.message,
          allowDuplicate: allowDuplicateVersion || Boolean(duplicateFound),
        });
      }
      setExtractionError({
        code:
          err instanceof MaterialOperationError ? err.code : "STORAGE_FAILED",
        message:
          err instanceof Error
            ? err.message
            : "자료를 저장하는 중 문제가 발생했어요.",
        suggestion:
          err instanceof MaterialOperationError && err.compensated
            ? "중단된 임시 데이터를 안전하게 되돌렸어요. 저장 공간을 확인한 뒤 다시 시도하거나 임시 이용을 선택할 수 있어요."
            : "브라우저 저장 공간을 확인하거나 불필요한 자료를 정리한 뒤 다시 시도해 주세요.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleUseTemporaryMaterial = async () => {
    if (!extraction || saving) return;
    setSaving(true);
    setExtractionError(null);
    try {
      const { material, warning } = await registerTemporaryMaterial({
        extraction,
        subjectId,
      });
      setTempMaterials(getTemporaryMaterials());
      setIdbRecoveryOffer(null);
      setSaveWarning(warning);
      setSavedResult({
        material,
        concepts: [],
        isTemporary: true,
      });
      setStep(3);
    } catch (err) {
      setExtractionError({
        code: "TEMP_FAILED",
        message:
          err instanceof Error
            ? err.message
            : "임시 자료 보관에 실패했어요.",
        suggestion: "등록을 취소하고 다시 시도해 주세요.",
      });
    } finally {
      setSaving(false);
    }
  };

  const toggleViewMaterial = async (materialId: string) => {
    if (expandedMaterialId === materialId) {
      setExpandedMaterialId(null);
      setViewedChunks([]);
      setViewedError(null);
      return;
    }
    setViewedError(null);
    const lookup = await getMaterialChunksDetailed(materialId);
    if (lookup.status === "found") {
      setViewedChunks(lookup.chunks);
    } else if (lookup.status === "read_error") {
      setViewedChunks([]);
      setViewedError(
        `브라우저 저장소 조회 중 일시적 오류가 발생했어요 (${lookup.error}). 다시 시도해 주세요.`,
      );
    } else {
      setViewedChunks([]);
      setViewedError(
        "이 자료의 원문 내용을 브라우저에서 찾지 못했어요. 기존 학습 기록은 보존되며 자료를 다시 올릴 수 있어요.",
      );
    }
    setExpandedMaterialId(materialId);
  };

  // P0-03 & UX-19: Detect server index deletion failure, queue pending sync, and surface Retry UI
  const handleDeleteMaterial = async (materialId: string) => {
    setDeleteError(null);
    const targetMaterial = workspace.materials.find((m) => m.id === materialId);
    const wasIndexedOnServer = Boolean(indexStatusMap[materialId]);
    try {
      await deleteMaterialTransaction(materialId);
      const serverRes = await deleteMaterialIndexOnServer(materialId);
      if (
        !serverRes.ok &&
        (wasIndexedOnServer ||
          aiMode === "local_ai" ||
          ((serverRes.status ?? 0) > 0 && serverRes.status !== 404))
      ) {
        recordPendingIndexDelete(
          materialId,
          serverRes.error ?? `HTTP ${serverRes.status ?? "network"}`,
          targetMaterial?.title ?? materialId,
        );
        refreshPendingIndexDeletes();
      } else {
        setIndexStatusMap((prev) => {
          const next = { ...prev };
          delete next[materialId];
          return next;
        });
      }
      setDeleteConfirmId(null);
      if (expandedMaterialId === materialId) {
        setExpandedMaterialId(null);
        setViewedChunks([]);
        setViewedError(null);
      }
      onRefresh();
    } catch (err) {
      setDeleteError(
        err instanceof Error
          ? `${err.message} 브라우저 원문이 삭제되지 않아 자료 목록을 유지했어요.`
          : "자료를 삭제하지 못했어요. 다시 시도해 주세요.",
      );
    }
  };

  const handleRetryPendingDeletes = async () => {
    if (syncingDeletes) return;
    setSyncingDeletes(true);
    try {
      await retryPendingIndexDeletes();
      refreshPendingIndexDeletes();
      await refreshServerRagState();
    } finally {
      setSyncingDeletes(false);
    }
  };

  // Section 17.5: User-friendly index status labels (no raw enum strings!)
  const resolveMaterialIndexBadge = (
    m: LearningMaterial,
  ): { status: MaterialIndexStatus; label: string; tone: string } => {
    if (indexingId === m.id) {
      return {
        status: "INDEXING",
        label: "자료를 준비하고 있어요.",
        tone: "violet",
      };
    }
    const st = indexStatusMap[m.id];
    if (!st) {
      return { status: "NOT_INDEXED", label: "학습 준비 전", tone: "slate" };
    }
    if (st.index_status === "FAILED") {
      return {
        status: "FAILED",
        label: "자료 준비 중 문제가 발생했어요.",
        tone: "red",
      };
    }
    if (st.index_status === "DELETING") {
      return { status: "DELETING", label: "삭제 정리 중", tone: "slate" };
    }
    const versionDrift =
      (typeof st.document_version === "number" &&
        st.document_version !== m.version) ||
      (st.content_hash && st.content_hash !== m.contentHash);
    if (st.index_status === "STALE" || versionDrift) {
      return {
        status: "STALE",
        label: "자료를 다시 준비해야 해요.",
        tone: "amber",
      };
    }
    if (st.index_status === "READY") {
      return {
        status: "READY",
        label: "학습 준비 완료",
        tone: "green",
      };
    }
    return { status: "NOT_INDEXED", label: "학습 준비 전", tone: "slate" };
  };

  const handleIndexMaterial = async (m: LearningMaterial) => {
    if (indexingId) return;
    setIndexingId(m.id);
    setIndexFeedback(null);
    try {
      const lookup = await getMaterialChunksDetailed(m.id);
      if (lookup.status !== "found" || lookup.chunks.length === 0) {
        setIndexFeedback({
          tone: "error",
          message:
            "브라우저에서 자료 원문을 읽지 못해 AI 학습 준비를 시작할 수 없어요.",
        });
        return;
      }
      const settings = readLocalAiSettings();
      const res = await indexMaterialOnServer({
        documentId: m.id,
        subjectId: m.subjectId,
        title: m.title,
        documentVersion: m.version,
        contentHash: m.contentHash,
        chunks: lookup.chunks,
        isPastedText: m.sourceType === "text_paste",
        embeddingModel: settings.selectedEmbedModel || undefined,
      });
      setIndexStatusMap((prev) => ({ ...prev, [m.id]: res.status }));
      setContractMaterialIds((prev) =>
        prev.includes(m.id) ? prev : [...prev, m.id],
      );
      setIndexFeedback({
        tone: "ok",
        message: `‘${m.title}’ 자료의 AI 학습 준비를 마쳤어요. 이제 아래에서 평가 기준을 확정해 바로 학습할 수 있어요.`,
      });
    } catch (err) {
      setIndexFeedback({
        tone: "error",
        message:
          err instanceof Error
            ? err.message
            : "내 PC 로컬 서버에 연결하지 못했어요. 설정에서 로컬 AI 실행 상태를 확인해 주세요.",
      });
    } finally {
      setIndexingId(null);
    }
  };

  const indexedMaterials = workspace.materials.filter(
    (m) => resolveMaterialIndexBadge(m).status === "READY",
  );

  const selectedContractConcept = nonDbConcepts.find(
    (c) => c.id === contractConceptId,
  );

  const effectiveSelectedMaterialIds =
    contractMaterialIds.filter((id) =>
      indexedMaterials.some((m) => m.id === id),
    ).length > 0
      ? contractMaterialIds.filter((id) =>
          indexedMaterials.some((m) => m.id === id),
        )
      : indexedMaterials[0]
        ? [indexedMaterials[0].id]
        : [];

  const handleGenerateContractDraft = async () => {
    if (!selectedContractConcept || effectiveSelectedMaterialIds.length === 0) {
      setContractFeedback({
        tone: "error",
        message: "먼저 개념과 학습 준비가 완료된 자료를 선택해 주세요.",
      });
      return;
    }
    const settings = readLocalAiSettings();
    if (!settings.selectedChatModel.trim()) {
      setContractFeedback({
        tone: "error",
        message:
          "로컬 AI 모델이 선택되지 않았어요. 설정에서 채팅 모델을 고르거나 '직접 기준 작성'을 이용해 주세요.",
      });
      return;
    }
    setDraftBusy(true);
    setContractFeedback(null);
    try {
      const draft = await draftLocalContract({
        modelName: settings.selectedChatModel,
        conceptId: selectedContractConcept.id,
        conceptTitle: selectedContractConcept.title,
        subjectId: selectedContractConcept.subjectId ?? subjectId,
        documentIds: effectiveSelectedMaterialIds,
      });
      setContractDraft(draft);
      setDraftQuestionText(draft.questionText);
      setDraftCriteria(draft.criteria);
      setDraftAvailableChunkIds(draft.evidenceSnapshotIds);
      setContractFeedback({
        tone: "ok",
        message:
          "평가 기준 초안을 만들었어요. 항목과 가중치(합계 100)를 확인한 뒤 확정해 주세요.",
      });
    } catch (err) {
      setContractFeedback({
        tone: "error",
        message:
          err instanceof Error
            ? err.message
            : "평가 기준 초안 생성에 실패했어요.",
      });
    } finally {
      setDraftBusy(false);
    }
  };

  const handleStartManualContractDraft = async () => {
    if (!selectedContractConcept || effectiveSelectedMaterialIds.length === 0) {
      setContractFeedback({
        tone: "error",
        message: "먼저 개념과 학습 준비가 완료된 자료를 선택해 주세요.",
      });
      return;
    }
    const chunkIds: string[] = [];
    for (const docId of effectiveSelectedMaterialIds) {
      const lookup = await getMaterialChunksDetailed(docId);
      if (lookup.status === "found") {
        for (const ch of lookup.chunks.slice(0, 6)) {
          chunkIds.push(ch.chunkId);
        }
      }
    }
    const fallbackChunks = chunkIds.slice(0, 2);
    if (fallbackChunks.length === 0) {
      setContractFeedback({
        tone: "error",
        message: "선택한 자료의 원문 문단을 찾을 수 없어요.",
      });
      return;
    }
    const defaultQuestion =
      selectedContractConcept.explainQuestion ||
      `${selectedContractConcept.title}의 핵심 개념과 작동 원리를 자신의 언어로 설명해 보세요.`;
    setDraftAvailableChunkIds(chunkIds);
    setDraftQuestionText(defaultQuestion);
    setDraftCriteria([
      {
        id: "LC-1",
        keyword: `${selectedContractConcept.title} 핵심 정의`,
        description: "자료 근거에 기반해 핵심 개념과 역할을 정확히 설명한다.",
        weight: 40,
        required: true,
        evidenceIds: [fallbackChunks[0]],
      },
      {
        id: "LC-2",
        keyword: "작동 원리 및 조건",
        description: "구체적인 동작 흐름이나 적용 조건을 빠짐없이 설명한다.",
        weight: 30,
        required: true,
        evidenceIds: [fallbackChunks[0]],
      },
      {
        id: "LC-3",
        keyword: "혼동하기 쉬운 개념 구분",
        description: "유사 개념과의 차이 또는 잘못된 해석을 구분한다.",
        weight: 30,
        required: false,
        evidenceIds: [fallbackChunks[fallbackChunks.length - 1]],
      },
    ]);
    setContractDraft({
      draftId: `manual-draft-${Date.now()}`,
      conceptId: selectedContractConcept.id,
      subjectId: selectedContractConcept.subjectId ?? subjectId,
      questionText: defaultQuestion,
      phase: "EXPLAIN",
      rubricScope: "full_explanation",
      criteria: [],
      possibleMisconceptions: [],
      transferQuestion: "",
      selfCheckPrompts: [],
      evidenceSnapshotIds: chunkIds,
      documentVersions: [],
      trustLevel: "draft_unapproved",
      modelName: "manual-template",
      createdAt: new Date().toISOString(),
    });
    setContractFeedback({
      tone: "ok",
      message:
        "직접 편집할 수 있는 평가 기준 초안을 열었어요. 가중치 합계 100과 필수 항목을 확인해 확정해 주세요.",
    });
  };

  const draftWeightSum = draftCriteria.reduce(
    (acc, c) => acc + (Number.isFinite(c.weight) ? c.weight : 0),
    0,
  );
  const draftRequiredCount = draftCriteria.filter((c) => c.required).length;
  const draftCanConfirm =
    Boolean(contractDraft && selectedContractConcept) &&
    draftQuestionText.trim().length >= 5 &&
    draftCriteria.length >= 1 &&
    draftWeightSum === 100 &&
    draftRequiredCount >= 1 &&
    draftCriteria.every(
      (c) =>
        c.keyword.trim().length > 0 &&
        c.description.trim().length > 0 &&
        c.weight > 0 &&
        c.evidenceIds.length > 0,
    );

  const handleConfirmContract = async () => {
    if (!draftCanConfirm || !selectedContractConcept || draftBusy) return;
    setDraftBusy(true);
    setContractFeedback(null);
    try {
      const confirmed = await confirmLocalContract({
        conceptId: selectedContractConcept.id,
        subjectId: selectedContractConcept.subjectId ?? subjectId,
        questionText: draftQuestionText.trim(),
        phase: "EXPLAIN",
        rubricScope: "full_explanation",
        criteria: draftCriteria,
        documentIds: effectiveSelectedMaterialIds,
      });
      setContractDraft(null);
      setDraftCriteria([]);
      await refreshServerRagState();
      setContractFeedback({
        tone: "ok",
        message: `평가 기준을 확정했어요 (v${confirmed.version}). 이제 로컬 AI 모드에서 내 자료 근거로 진단받을 수 있어요.`,
      });
    } catch (err) {
      setContractFeedback({
        tone: "error",
        message:
          err instanceof Error ? err.message : "평가 기준 확정에 실패했어요.",
      });
    } finally {
      setDraftBusy(false);
    }
  };

  const handleLocalSearch = async () => {
    if (!searchQuery.trim()) return;
    const chunks = await getAllMaterialChunks();
    const res = searchLocalEvidence({
      query: searchQuery,
      chunks,
      materials: [...workspace.materials, ...tempMaterials],
      options: { limit: 8 },
    });
    setSearchResults(res.items);
  };

  const currentPageData = extraction?.pages.find(
    (p) => p.pageNumber === previewPage,
  );

  return (
    <div className="workspace-stack">
      {/* P0-03 & UX-19 Pending Server Index Deletion Sync Banner */}
      {pendingIndexDeletes.length > 0 && (
        <ErrorState
          title={`삭제 동기화 대기 중 (${pendingIndexDeletes.length}건)`}
          detail={`브라우저에서 삭제한 자료(${pendingIndexDeletes.map((p) => p.title).join(", ")})의 로컬 서버 색인이 아직 정리되지 않았어요. 동기화를 마칠 때까지 해당 자료 기준의 로컬 AI 평가는 잠시 차단돼요.`}
          actions={
            <Button
              kind="secondary"
              disabled={syncingDeletes}
              onClick={() => void handleRetryPendingDeletes()}
            >
              <Icon name="refresh" size={15} />
              {syncingDeletes ? "동기화 중..." : "다시 동기화"}
            </Button>
          }
        />
      )}

      {/* Simplified 3-Step Material Wizard */}
      <section className="v36-card material-wizard" aria-label="강의자료 등록 3단계">
        <div className="v36-card-head">
          <div>
            <span className="eyebrow">PDF · 노트 로컬 추출</span>
            <h2>내 강의자료 등록하기</h2>
          </div>
          <Badge tone="teal">외부 전송 없음 · 내 브라우저 처리</Badge>
        </div>

        <ol className="wizard-steps" aria-label="자료 등록 3단계">
          {[
            { num: 1, label: "1. 자료 추가" },
            { num: 2, label: "2. 내용 확인" },
            { num: 3, label: "3. 학습 준비" },
          ].map((s) => (
            <li
              key={s.num}
              className={
                step === s.num ? "current" : step > s.num ? "done" : ""
              }
            >
              {s.label}
            </li>
          ))}
        </ol>

        {extractionError && (
          <div className="pre-submit-warning stacked" role="alert">
            <Icon name="alert" size={18} />
            <div className="warning-copy">
              <strong>{extractionError.message}</strong>
              <p>{extractionError.suggestion}</p>
            </div>
            {extractionError.code === "IMAGE_SCAN_PDF" && (
              <Button
                kind="secondary"
                onClick={() => {
                  setInputMode("text");
                  setExtractionError(null);
                }}
              >
                텍스트 입력으로 전환
              </Button>
            )}
            {idbRecoveryOffer && (
              <div className="recovery-actions">
                <Button
                  kind="secondary"
                  disabled={saving}
                  onClick={() =>
                    void handleSaveMaterial(idbRecoveryOffer.allowDuplicate)
                  }
                >
                  저장 재시도
                </Button>
                <Button
                  kind="secondary"
                  disabled={saving}
                  onClick={() => void handleUseTemporaryMaterial()}
                >
                  임시 이용 (새로고침 시 사라짐)
                </Button>
                <Button kind="ghost" onClick={resetWizard}>
                  등록 취소
                </Button>
              </div>
            )}
          </div>
        )}

        {/* Step 1: Add Material */}
        {step === 1 && (
          <div className="wizard-body">
            <div className="form-grid-two">
              <label className="ws-field">
                <span>연결할 과목</span>
                <select
                  value={subjectId}
                  onChange={(e) => setSubjectId(e.target.value)}
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="ws-field">
                <span>자료 제목 (선택)</span>
                <input
                  value={titleInput}
                  onChange={(e) => setTitleInput(e.target.value)}
                  placeholder="예: LangGraph 3주차 실행 모델"
                />
              </label>
            </div>

            <div className="v36-mode-pills" role="tablist" aria-label="자료 입력 방식">
              <button
                type="button"
                role="tab"
                aria-selected={inputMode === "pdf"}
                className={inputMode === "pdf" ? "active" : ""}
                onClick={() => {
                  setInputMode("pdf");
                  setExtractionError(null);
                }}
              >
                PDF 업로드
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={inputMode === "text"}
                className={inputMode === "text" ? "active" : ""}
                onClick={() => {
                  setInputMode("text");
                  setExtractionError(null);
                }}
              >
                텍스트 직접 붙여넣기
              </button>
            </div>

            {inputMode === "pdf" ? (
              <div className="pdf-drop-box">
                <label className="pdf-upload-label">
                  <Icon name="upload" size={22} />
                  <strong>PDF 파일 선택 (.pdf · 최대 20MB · 한국어/영어 지원)</strong>
                  <small>
                    외부로 전송하지 않고 브라우저에서 텍스트와 페이지 번호를
                    직접 추출해요.
                  </small>
                  <input
                    type="file"
                    accept=".pdf,application/pdf"
                    disabled={extracting}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      void handlePdfUpload(f);
                    }}
                  />
                </label>
                {extracting && (
                  <p className="wizard-status" role="status">
                    PDF 페이지별 텍스트를 추출하고 있어요...
                  </p>
                )}
              </div>
            ) : (
              <div className="text-paste-box">
                <label className="ws-field">
                  <span>강의자료 또는 학습 노트 텍스트</span>
                  <textarea
                    rows={6}
                    value={pastedText}
                    onChange={(e) => setPastedText(e.target.value)}
                    placeholder={
                      "강의 슬라이드나 노트 내용을 붙여넣으세요.\n페이지를 나누고 싶다면 줄 사이에 --- 를 넣으면 쪽 번호가 구분돼요."
                    }
                  />
                </label>
                <div className="wizard-actions">
                  <Button
                    disabled={!pastedText.trim()}
                    onClick={handleTextExtract}
                  >
                    텍스트 추출 및 개념 후보 탐색 <Icon name="arrow" size={15} />
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Step 2: Review Extracted Content & Concept Candidates Together */}
        {step === 2 && extraction && (
          <div className="wizard-body">
            <div className="extraction-summary-bar">
              <Badge tone="green">텍스트 추출 완료</Badge>
              <span>
                <strong>{extraction.title}</strong> · {extraction.pageCount}쪽 ·{" "}
                {extraction.charCount.toLocaleString()}자
              </span>
            </div>

            {extraction.warning && (
              <p className="topic-feedback warning">{extraction.warning}</p>
            )}

            {duplicateFound && (
              <div className="pre-submit-warning" role="status">
                <Icon name="info" size={16} />
                <div>
                  <strong>
                    같은 내용의 자료(‘{duplicateFound.title}’, v
                    {duplicateFound.version})가 이미 있어요
                  </strong>
                  <p>
                    계속 진행하면 새 버전(v{duplicateFound.version + 1})으로
                    저장할 수 있어요.
                  </p>
                </div>
              </div>
            )}

            {/* Collapsible Page Preview */}
            <details className="ws-inline-details" open>
              <summary>추출된 원문 미리보기 ({extraction.pageCount}쪽)</summary>
              <div className="page-tabs" role="group" aria-label="페이지 선택">
                {extraction.pages.slice(0, 20).map((p) => (
                  <button
                    key={p.pageNumber}
                    type="button"
                    className={previewPage === p.pageNumber ? "active" : ""}
                    onClick={() => setPreviewPage(p.pageNumber)}
                  >
                    {p.pageNumber}쪽
                  </button>
                ))}
              </div>
              <div className="extracted-text-box">
                <small>
                  {previewPage}쪽 ({currentPageData?.charCount ?? 0}자)
                </small>
                <pre>{currentPageData?.text || "(이 페이지에 텍스트 없음)"}</pre>
              </div>
            </details>

            {/* Concept Candidates */}
            <div>
              <h3 style={{ margin: "0 0 6px", fontSize: "16px" }}>
                학습할 개념 후보 선택 ({selectedCandidates.length}개 선택됨)
              </h3>
              <p className="v36-subcopy" style={{ marginBottom: "12px" }}>
                규칙 기반 학습 개념 후보예요. 공부할 개념을 체크하거나 이름을
                직접 수정·추가할 수 있어요.
              </p>

              <div className="inline-add-row" style={{ marginBottom: "12px" }}>
                <input
                  value={customCandName}
                  onChange={(e) => setCustomCandName(e.target.value)}
                  placeholder="목록에 없는 개념 직접 추가 (예: 트랜잭션 로그)"
                  aria-label="새 학습 개념 후보 이름"
                />
                <Button
                  kind="secondary"
                  disabled={!customCandName.trim()}
                  onClick={addManualCandidate}
                >
                  <Icon name="plus" size={15} /> 후보 추가
                </Button>
              </div>

              <div className="candidate-list">
                {candidates.map((cand) => (
                  <div
                    key={cand.candidateId}
                    className={`candidate-row ${cand.selected ? "selected" : ""}`}
                  >
                    <label className="candidate-check">
                      <input
                        type="checkbox"
                        checked={cand.selected}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setCandidates((prev) =>
                            prev.map((item) =>
                              item.candidateId === cand.candidateId
                                ? { ...item, selected: checked }
                                : item,
                            ),
                          );
                        }}
                      />
                      <span className="sr-only">{cand.name} 선택</span>
                    </label>
                    <div className="candidate-main">
                      <div className="candidate-edit-head">
                        <input
                          className="candidate-name-input"
                          value={cand.name}
                          aria-label={`${cand.name} 개념 이름 수정`}
                          onChange={(e) => {
                            const nextName = e.target.value;
                            setCandidates((prev) =>
                              prev.map((item) =>
                                item.candidateId === cand.candidateId
                                  ? { ...item, name: nextName }
                                  : item,
                              ),
                            );
                            setQuestionDrafts((prev) => ({
                              ...prev,
                              [cand.candidateId]: buildTemplateQuestionDraft(
                                nextName,
                                questionType,
                              ),
                            }));
                          }}
                        />
                        <Badge tone="slate">{cand.sourceReasonLabel}</Badge>
                        <Badge tone="violet">
                          {cand.pageNumbers.map((p) => `${p}쪽`).join(", ")}
                        </Badge>
                      </div>
                      {cand.excerpt && (
                        <p className="candidate-excerpt">“{cand.excerpt}”</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <details
                className="ws-inline-details"
                style={{ marginTop: "12px" }}
              >
                <summary>원문 문장을 직접 지정해 개념 후보 추가하기</summary>
                <div className="form-grid-two">
                  <label className="ws-field">
                    <span>개념 이름</span>
                    <input
                      value={selectedSentenceTitle}
                      onChange={(e) => setSelectedSentenceTitle(e.target.value)}
                      placeholder="예: Super-step 커밋"
                    />
                  </label>
                  <label className="ws-field">
                    <span>근거 문장 ({previewPage}쪽)</span>
                    <input
                      value={selectedSentence}
                      onChange={(e) => setSelectedSentence(e.target.value)}
                      placeholder="원문에서 핵심 문장을 붙여넣으세요"
                    />
                  </label>
                </div>
                <Button
                  kind="secondary"
                  disabled={
                    !selectedSentenceTitle.trim() || !selectedSentence.trim()
                  }
                  onClick={addSentenceCandidate}
                >
                  <Icon name="plus" size={14} /> 후보에 추가
                </Button>
              </details>
            </div>

            <div className="wizard-actions">
              <Button kind="ghost" onClick={resetWizard}>
                다시 선택
              </Button>
              <Button onClick={() => setStep(3)}>
                질문 초안 확인 ({selectedCandidates.length}개 선택){" "}
                <Icon name="arrow" size={15} />
              </Button>
            </div>
          </div>
        )}

        {/* Step 3: Study Preparation (Review Questions -> Save -> Immediate Start / AI Ready) */}
        {step === 3 && extraction && !savedResult && (
          <div className="wizard-body">
            <div className="form-grid-two">
              <label className="ws-field">
                <span>기본 질문 유형</span>
                <select
                  value={questionType}
                  onChange={(e) => {
                    const nextType = e.target.value as QuestionType;
                    setQuestionType(nextType);
                    const nextDrafts: Record<string, string> = {};
                    for (const c of candidates) {
                      nextDrafts[c.candidateId] = buildTemplateQuestionDraft(
                        c.name,
                        nextType,
                      );
                    }
                    setQuestionDrafts(nextDrafts);
                  }}
                >
                  {QUESTION_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
              <div className="ws-field">
                <span>학습 안내</span>
                <small className="wizard-note">
                  저장한 개념은 바로 <strong>자기설명·자기점검</strong>으로
                  공부할 수 있고, 아래에서 AI 학습 준비와 평가 기준을 확정하면
                  로컬 AI 진단도 받을 수 있어요.
                </small>
              </div>
            </div>

            {selectedCandidates.length > 0 ? (
              <div className="draft-question-list">
                {selectedCandidates.map((cand) => (
                  <div className="draft-question-card" key={cand.candidateId}>
                    <div className="review-rec-head">
                      <strong>{cand.name}</strong>
                      <Badge tone="slate">템플릿 질문 초안 · 수정 가능</Badge>
                    </div>
                    <textarea
                      rows={2}
                      value={
                        questionDrafts[cand.candidateId] ??
                        buildTemplateQuestionDraft(cand.name, questionType)
                      }
                      aria-label={`${cand.name} 학습 질문 초안`}
                      onChange={(e) =>
                        setQuestionDrafts((prev) => ({
                          ...prev,
                          [cand.candidateId]: e.target.value,
                        }))
                      }
                    />
                  </div>
                ))}
              </div>
            ) : (
              <p className="wizard-note">
                선택한 개념이 없어도 강의자료 원문만 먼저 저장해 둘 수 있어요.
              </p>
            )}

            <div className="wizard-actions">
              <Button kind="ghost" onClick={() => setStep(2)}>
                이전 (내용 확인)
              </Button>
              <Button
                disabled={saving}
                onClick={() => void handleSaveMaterial(Boolean(duplicateFound))}
              >
                {saving
                  ? "저장 중..."
                  : duplicateFound
                    ? `새 버전(v${duplicateFound.version + 1})으로 저장`
                    : "강의자료 및 개념 저장"}{" "}
                <Icon name="check" size={15} />
              </Button>
            </div>
          </div>
        )}

        {/* Step 3 Completed State */}
        {step === 3 && savedResult && (
          <div className="wizard-body wizard-done">
            <div className="extraction-summary-bar">
              <Badge tone={savedResult.isTemporary ? "amber" : "green"}>
                {savedResult.isTemporary
                  ? "임시 이용 중 (영구 저장 아님)"
                  : "저장 완료"}
              </Badge>
              <strong>
                {savedResult.material.title} (v{savedResult.material.version}) ·{" "}
                {savedResult.material.pageCount}쪽
              </strong>
            </div>
            {saveWarning && (
              <p className="topic-feedback warning" role="status">
                {saveWarning}
              </p>
            )}
            <p>
              {savedResult.isTemporary
                ? "이 자료는 현재 탭 메모리에만 임시 보관되며 새로고침하면 사라져요."
                : "강의자료 원문을 안전하게 저장했어요. 바로 학습을 시작하거나 아래 목록에서 로컬 AI 학습 준비를 진행할 수 있어요."}
            </p>
            <div className="wizard-actions">
              {savedResult.concepts[0] && (
                <Button
                  onClick={() =>
                    onStartConcept(
                      savedResult.concepts[0],
                      savedResult.material,
                    )
                  }
                >
                  ‘{savedResult.concepts[0].title}’ 학습 시작하기{" "}
                  <Icon name="arrow" size={15} />
                </Button>
              )}
              {!savedResult.isTemporary && (
                <Button
                  kind="secondary"
                  disabled={indexingId !== null}
                  onClick={() => void handleIndexMaterial(savedResult.material)}
                >
                  {indexingId === savedResult.material.id
                    ? "자료를 준비하고 있어요..."
                    : "AI 학습 준비 (로컬 색인)"}
                </Button>
              )}
              <Button kind="ghost" onClick={resetWizard}>
                다른 자료 추가
              </Button>
            </div>
          </div>
        )}
      </section>

      {/* Temporary Materials (when IndexedDB fallback used) */}
      {tempMaterials.length > 0 && (
        <section
          className="v36-card"
          aria-label="임시 이용 중인 자료 (세션 전용)"
        >
          <div className="v36-card-head">
            <div>
              <span className="eyebrow">임시 메모리 보관</span>
              <h2>임시 이용 자료 ({tempMaterials.length})</h2>
            </div>
            <Badge tone="amber">새로고침 시 사라짐</Badge>
          </div>
          <div className="material-list">
            {tempMaterials.map((tm) => (
              <div className="material-item" key={tm.id}>
                <div className="material-item-head">
                  <div>
                    <div className="review-rec-head">
                      <strong>{tm.title}</strong>
                      <Badge tone="amber">임시 이용</Badge>
                    </div>
                    <small>
                      {tm.pageCount}쪽 · {tm.charCount.toLocaleString()}자
                    </small>
                  </div>
                  <div className="material-item-actions">
                    <Button
                      kind="secondary"
                      onClick={() => void toggleViewMaterial(tm.id)}
                    >
                      {expandedMaterialId === tm.id ? "원문 닫기" : "원문 보기"}
                    </Button>
                    <Button
                      kind="ghost"
                      onClick={() => {
                        removeTemporaryMaterial(tm.id);
                        setTempMaterials(getTemporaryMaterials());
                      }}
                    >
                      닫기
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Registered Materials List */}
      <section className="v36-card" aria-label="등록된 강의자료 목록">
        <div className="v36-card-head">
          <div>
            <span className="eyebrow">내 자료 보관함</span>
            <h2>등록된 강의자료 ({workspace.materials.length})</h2>
          </div>
          <Button
            kind="ghost"
            onClick={() => void refreshServerRagState()}
          >
            <Icon name="refresh" size={14} /> 상태 새로고침
          </Button>
        </div>

        {indexFeedback && (
          <p
            className={`topic-feedback ${indexFeedback.tone === "error" ? "warning" : ""}`}
            role="status"
          >
            {indexFeedback.message}
          </p>
        )}
        {deleteError && (
          <ErrorState title="자료 삭제 실패" detail={deleteError} />
        )}

        {workspace.materials.length > 0 ? (
          <div className="material-list">
            {workspace.materials.map((m) => {
              const subjName =
                subjects.find((s) => s.id === m.subjectId)?.name ?? m.subjectId;
              const isOpen = expandedMaterialId === m.id;
              const audit = auditMap[m.id];
              const isMissingContent =
                audit?.status === "missing_content" ||
                m.persistenceStatus === "missing_content";
              const isReadError = audit?.status === "read_error";
              const idxBadge = resolveMaterialIndexBadge(m);
              const serverStatus = indexStatusMap[m.id];

              return (
                <div className="material-item" key={m.id}>
                  <div className="material-item-head">
                    <div>
                      <div className="review-rec-head">
                        <strong>{m.title}</strong>
                        <Badge tone="slate">{subjName}</Badge>
                        {isMissingContent ? (
                          <Badge tone="amber">원문 재업로드 필요</Badge>
                        ) : isReadError ? (
                          <Badge tone="slate">저장소 확인 필요</Badge>
                        ) : (
                          <Badge tone={idxBadge.tone}>{idxBadge.label}</Badge>
                        )}
                      </div>
                      <small>
                        {m.sourceType === "pdf_upload" ? "PDF" : "텍스트"} ·{" "}
                        {m.pageCount}쪽 · 연결 개념 {m.linkedConceptIds.length}개
                        · {formatDate(m.createdAt)}
                      </small>
                    </div>
                    <div className="material-item-actions">
                      <Button
                        kind="secondary"
                        disabled={indexingId !== null || isMissingContent}
                        onClick={() => void handleIndexMaterial(m)}
                      >
                        {indexingId === m.id
                          ? "준비 중..."
                          : idxBadge.status === "READY"
                            ? "다시 준비"
                            : "로컬 색인"}
                      </Button>
                      <Button
                        kind="secondary"
                        onClick={() => void toggleViewMaterial(m.id)}
                      >
                        {isOpen ? "원문 닫기" : "원문 보기"}
                      </Button>
                      {deleteConfirmId === m.id ? (
                        <div className="inline-confirm">
                          <Button
                            kind="danger"
                            onClick={() => void handleDeleteMaterial(m.id)}
                          >
                            삭제 확인
                          </Button>
                          <Button
                            kind="ghost"
                            onClick={() => setDeleteConfirmId(null)}
                          >
                            취소
                          </Button>
                        </div>
                      ) : (
                        <Button
                          kind="ghost"
                          onClick={() => setDeleteConfirmId(m.id)}
                        >
                          <Icon name="trash" size={14} /> 삭제
                        </Button>
                      )}
                    </div>
                  </div>

                  {/* Progressive Disclosure for technical metadata */}
                  {serverStatus && (
                    <details
                      className="ws-inline-details"
                      style={{ marginTop: "8px" }}
                    >
                      <summary>고급 상세 정보 (색인 · 임베딩)</summary>
                      <div className="v36-dev-meta-strip" style={{ marginTop: "8px", paddingTop: "8px" }}>
                        <span>버전: v{m.version}</span>
                        <span>
                          청크: {serverStatus.indexed_chunks}/
                          {serverStatus.total_chunks}
                        </span>
                        {serverStatus.embedding_model && (
                          <span>
                            임베딩 모델: {serverStatus.embedding_model}
                          </span>
                        )}
                        {serverStatus.embedding_dimension && (
                          <span>차원: {serverStatus.embedding_dimension}</span>
                        )}
                      </div>
                    </details>
                  )}

                  {isOpen && (
                    <div className="material-chunks-preview">
                      {viewedChunks.length > 0 ? (
                        viewedChunks.map((ch) => (
                          <div className="chunk-card" key={ch.chunkId}>
                            <small>
                              {ch.pageNumber}쪽 · 문단 {ch.paragraphIndex + 1}
                              {ch.heading ? ` · ${ch.heading}` : ""}
                            </small>
                            <p>{ch.text}</p>
                          </div>
                        ))
                      ) : (
                        <small>
                          {viewedError ?? "저장된 원문을 찾을 수 없어요."}
                        </small>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <p className="review-empty-inline">
            아직 등록한 PDF나 텍스트 강의자료가 없어요. 위에서 자료를 올리면
            개념 후보와 질문을 바로 만들 수 있어요.
          </p>
        )}
      </section>

      {/* Local AI Evaluation Criteria Section (Progressive Disclosure for technical IDs) */}
      <section
        className="v36-card"
        aria-label="로컬 AI 평가 계약 구성"
      >
        <div className="v36-card-head">
          <div>
            <span className="eyebrow">내 자료 기반 로컬 AI 진단 기준</span>
            <h2>내 자료 AI 평가 기준 설정 ({localContracts.length}건 확정)</h2>
          </div>
          <Badge tone="violet">사용자 검토 기준 · 공식 승인 아님</Badge>
        </div>

        <p className="v36-subcopy" style={{ marginBottom: "14px" }}>
          내 강의자료로 로컬 AI 진단을 받으려면 먼저 자료의{" "}
          <strong>로컬 색인</strong>을 마친 뒤, 아래에서 평가 기준을 검토해
          확정해 주세요.
        </p>

        {contractFeedback && (
          <p
            className={`topic-feedback ${contractFeedback.tone === "error" ? "warning" : ""}`}
            role="status"
          >
            {contractFeedback.message}
          </p>
        )}

        {localContracts.length > 0 && (
          <div className="material-list" style={{ marginBottom: "16px" }}>
            {localContracts.map((c) => {
              const matchedConcept = allConcepts.find(
                (item) => item.id === c.conceptId,
              );
              return (
                <div className="chunk-card" key={`${c.contractId}-v${c.version}`}>
                  <div className="material-item-head">
                    <div>
                      <div className="review-rec-head">
                        <strong>{matchedConcept?.title ?? c.conceptId}</strong>
                        <Badge tone="green">확정됨 · v{c.version}</Badge>
                      </div>
                      <small>
                        질문: {c.questionText} · 평가 항목 {c.criteria.length}개
                        (필수 {c.criteria.filter((cr) => cr.required).length}개)
                      </small>
                    </div>
                    {matchedConcept && (
                      <Button
                        kind="secondary"
                        onClick={() => onStartConcept(matchedConcept)}
                      >
                        로컬 AI로 학습하기 <Icon name="arrow" size={14} />
                      </Button>
                    )}
                  </div>
                  <details style={{ marginTop: "6px" }}>
                    <summary style={{ fontSize: "12px", color: "var(--color-text-muted)", cursor: "pointer" }}>
                      고급 상세 정보
                    </summary>
                    <small>
                      계약 ID: <code>{c.contractId}</code> · 신뢰 수준:{" "}
                      {c.trustLevel}
                    </small>
                  </details>
                </div>
              );
            })}
          </div>
        )}

        {indexedMaterials.length > 0 && nonDbConcepts.length > 0 ? (
          <div className="contract-builder-box">
            <div className="form-grid-two">
              <label className="ws-field">
                <span>평가 기준을 만들 개념</span>
                <select
                  value={contractConceptId}
                  onChange={(e) => setContractConceptId(e.target.value)}
                >
                  {nonDbConcepts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title} ({c.course})
                    </option>
                  ))}
                </select>
              </label>
              <div className="ws-field">
                <span>근거로 연결할 자료</span>
                <div className="plan-concept-picker">
                  {indexedMaterials.map((m) => {
                    const checked = effectiveSelectedMaterialIds.includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        className={`plan-concept-chip ${checked ? "selected" : ""}`}
                        onClick={() =>
                          setContractMaterialIds((prev) =>
                            prev.includes(m.id)
                              ? prev.filter((id) => id !== m.id)
                              : [...prev, m.id],
                          )
                        }
                      >
                        {checked ? "✓ " : ""}
                        {m.title}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="wizard-actions">
              <Button
                kind="secondary"
                disabled={draftBusy}
                onClick={() => void handleStartManualContractDraft()}
              >
                직접 기준 작성
              </Button>
              <Button
                disabled={draftBusy}
                onClick={() => void handleGenerateContractDraft()}
              >
                {draftBusy ? "초안 생성 중..." : "초안 생성 (로컬 AI)"}{" "}
                <Icon name="spark" size={14} />
              </Button>
            </div>

            {contractDraft && (
              <div className="contract-draft-editor">
                <div className="review-rec-head">
                  <Badge tone="amber">미승인 초안 (확정 후 평가 적용)</Badge>
                  <Badge tone={draftWeightSum === 100 ? "green" : "amber"}>
                    가중치 합계: {draftWeightSum}/100
                  </Badge>
                  <Badge tone={draftRequiredCount >= 1 ? "teal" : "amber"}>
                    필수 항목: {draftRequiredCount}개
                  </Badge>
                </div>

                <label className="ws-field">
                  <span>학습 질문 (수정 가능)</span>
                  <textarea
                    rows={2}
                    value={draftQuestionText}
                    onChange={(e) => setDraftQuestionText(e.target.value)}
                  />
                </label>

                <div className="draft-criteria-list">
                  {draftCriteria.map((cr, idx) => (
                    <div className="draft-criterion-row" key={cr.id}>
                      <div className="draft-criterion-grid">
                        <input
                          value={cr.keyword}
                          aria-label={`항목 ${idx + 1} 제목`}
                          onChange={(e) => {
                            const val = e.target.value;
                            setDraftCriteria((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, keyword: val } : item,
                              ),
                            );
                          }}
                        />
                        <input
                          type="number"
                          min={5}
                          max={100}
                          value={cr.weight}
                          aria-label={`항목 ${idx + 1} 가중치`}
                          onChange={(e) => {
                            const val = Number(e.target.value) || 0;
                            setDraftCriteria((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, weight: val } : item,
                              ),
                            );
                          }}
                        />
                        <label className="ws-inline-check">
                          <input
                            type="checkbox"
                            checked={cr.required}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setDraftCriteria((prev) =>
                                prev.map((item, i) =>
                                  i === idx
                                    ? { ...item, required: checked }
                                    : item,
                                ),
                              );
                            }}
                          />
                          <span>필수</span>
                        </label>
                      </div>
                      <input
                        value={cr.description}
                        aria-label={`항목 ${idx + 1} 설명`}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraftCriteria((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, description: val } : item,
                            ),
                          );
                        }}
                      />
                    </div>
                  ))}
                </div>

                <div className="wizard-actions">
                  <Button
                    kind="ghost"
                    onClick={() => {
                      setContractDraft(null);
                      setDraftCriteria([]);
                    }}
                  >
                    초안 닫기
                  </Button>
                  <Button
                    disabled={!draftCanConfirm || draftBusy}
                    onClick={() => void handleConfirmContract()}
                  >
                    {draftBusy ? "확정 중..." : "평가 계약 확정"}{" "}
                    <Icon name="check" size={15} />
                  </Button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <p className="review-empty-inline">
            평가 기준을 만들려면 먼저 위 목록에서 강의자료의{" "}
            <strong>로컬 색인</strong>을 진행해 주세요.
          </p>
        )}
      </section>

      {/* Local Evidence Search */}
      <details className="v36-card" aria-label="자료 기반 근거 검색">
        <summary
          style={{
            cursor: "pointer",
            fontWeight: 700,
            fontSize: "15.5px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <span>등록된 강의자료에서 원문 문단 빠르게 찾기</span>
          <Badge tone="slate">로컬 검색</Badge>
        </summary>
        <div style={{ marginTop: "14px" }}>
          <div className="inline-add-row">
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleLocalSearch();
              }}
              placeholder="검색할 용어를 입력하세요 (예: Fan-out, 원자성, Checkpointer)"
              aria-label="자료 근거 검색어"
            />
            <Button
              kind="secondary"
              disabled={!searchQuery.trim()}
              onClick={() => void handleLocalSearch()}
            >
              <Icon name="search" size={15} /> 근거 찾기
            </Button>
          </div>
          <p className="wizard-note" style={{ marginTop: "8px" }}>
            {LOCAL_SEARCH_DISCLAIMER}
          </p>
          {searchResults !== null && (
            <div className="evidence-search-list">
              {searchResults.length > 0 ? (
                searchResults.map((ev) => (
                  <div className="chunk-card" key={ev.id}>
                    <div className="review-rec-head">
                      <strong>{ev.materialName}</strong>
                      <small>{ev.locator}</small>
                    </div>
                    <p>“{ev.excerpt}”</p>
                  </div>
                ))
              ) : (
                <p className="review-empty-inline">
                  ‘{searchQuery}’와 일치하는 문단을 찾지 못했어요.
                </p>
              )}
            </div>
          )}
        </div>
      </details>
    </div>
  );
}
