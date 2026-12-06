import { useEffect, useState } from "react";
import { Icon } from "../../components/Icon";
import { Badge, Button, formatDate } from "../../components/UiPrimitives";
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
  auditPersistedMaterials,
  deleteMaterialTransaction,
  importMaterialTransaction,
  MaterialOperationError,
  registerTemporaryMaterial,
  type MaterialAuditEntry,
} from "../../services/materialOperationService";
import {
  confirmLocalContract,
  deleteMaterialIndexOnServer,
  draftLocalContract,
  indexMaterialOnServer,
  listIndexedMaterials,
  listLocalContracts,
  readLocalAiSettings,
  type LocalContractDraftResponse,
  type ServerMaterialIndexStatus,
} from "../../services/LocalAIService";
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

type WizardStep = 1 | 2 | 3 | 4 | 5;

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

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<EvidenceRecord[] | null>(
    null,
  );

  // v3.5 Local AI RAG indexing & user-reviewed contract state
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
      const [indexedList, contractsList] = await Promise.all([
        listIndexedMaterials(),
        listLocalContracts(),
      ]);
      const map: Record<string, ServerMaterialIndexStatus> = {};
      for (const item of indexedList) {
        map[item.document_id] = item;
      }
      setIndexStatusMap(map);
      setLocalContracts(contractsList);
    } catch {
      // Pure frontend / offline Mock mode: silently keep empty server state
    }
  };

  useEffect(() => {
    void refreshServerRagState();
  }, [materialIdsSignature]);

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
              : "PDF 텍스트 추출에 실패했습니다.",
          suggestion:
            "다른 PDF를 선택하거나 '텍스트 직접 붙여넣기'로 등록해 주세요.",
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
        title: titleInput || "붙여넣은 강의자료",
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
            err instanceof Error ? err.message : "텍스트 처리에 실패했습니다.",
          suggestion: "최소 10자 이상의 학습 내용을 입력해 주세요.",
        });
      }
    }
  };

  const addSentenceCandidate = () => {
    if (!extraction || !selectedSentence.trim() || !selectedSentenceTitle.trim()) {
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
      sourceReasonLabel: "사용자 직접 추가",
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
      setStep(5);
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
            : "자료를 저장하는 중 오류가 발생했습니다.",
        suggestion:
          err instanceof MaterialOperationError && err.compensated
            ? "중단된 임시 데이터를 안전하게 되돌렸습니다. 저장 공간을 확인한 뒤 재시도하거나 임시 이용을 선택할 수 있습니다."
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
      setStep(5);
    } catch (err) {
      setExtractionError({
        code: "TEMP_FAILED",
        message:
          err instanceof Error
            ? err.message
            : "임시 자료 보관에 실패했습니다.",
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
        `브라우저 저장소 조회 오류가 발생했습니다 (${lookup.error}). 원문 삭제가 아니라 일시적 접근 오류일 수 있으니 다시 시도해 주세요.`,
      );
    } else {
      setViewedChunks([]);
      setViewedError(
        "이 자료의 원문 청크가 IndexedDB에 존재하지 않습니다(원문 사용 불가). 과거 학습 기록은 보존되며, 필요 시 자료를 재등록하거나 목록에서 정리할 수 있습니다.",
      );
    }
    setExpandedMaterialId(materialId);
  };

  const handleDeleteMaterial = async (materialId: string) => {
    setDeleteError(null);
    try {
      await deleteMaterialTransaction(materialId);
      void deleteMaterialIndexOnServer(materialId);
      setIndexStatusMap((prev) => {
        const next = { ...prev };
        delete next[materialId];
        return next;
      });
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
          ? `${err.message} IndexedDB 원문이 삭제되지 않아 자료 목록을 유지했습니다.`
          : "자료를 삭제하지 못했습니다. 다시 시도해 주세요.",
      );
    }
  };

  const resolveMaterialIndexBadge = (
    m: LearningMaterial,
  ): { status: MaterialIndexStatus; label: string; tone: string } => {
    if (indexingId === m.id) {
      return { status: "INDEXING", label: "색인 진행 중", tone: "violet" };
    }
    const st = indexStatusMap[m.id];
    if (!st) {
      return { status: "NOT_INDEXED", label: "미색인", tone: "slate" };
    }
    if (st.index_status === "FAILED") {
      return { status: "FAILED", label: "색인 실패", tone: "amber" };
    }
    if (st.index_status === "DELETING") {
      return { status: "DELETING", label: "색인 삭제 중", tone: "slate" };
    }
    const versionDrift =
      (typeof st.document_version === "number" &&
        st.document_version !== m.version) ||
      (st.content_hash && st.content_hash !== m.contentHash);
    if (st.index_status === "STALE" || versionDrift) {
      return {
        status: "STALE",
        label: "재색인 필요",
        tone: "amber",
      };
    }
    if (st.index_status === "READY") {
      return {
        status: "READY",
        label: `색인 완료 (${st.indexed_chunks}/${st.total_chunks} 청크)`,
        tone: "green",
      };
    }
    return { status: "NOT_INDEXED", label: "미색인", tone: "slate" };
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
            "IndexedDB에서 자료 청크를 읽지 못해 로컬 색인을 시작할 수 없습니다.",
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
        message: `‘${m.title}’ 로컬 색인 완료 (${res.status.indexed_chunks}/${res.status.total_chunks} 청크${res.status.embedding_model ? ` · ${res.status.embedding_model}` : ""}).`,
      });
    } catch (err) {
      setIndexFeedback({
        tone: "error",
        message:
          err instanceof Error
            ? err.message
            : "로컬 서버(127.0.0.1) 색인에 실패했습니다. 백엔드와 Ollama 실행 상태를 확인해 주세요.",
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
        message: "먼저 개념과 색인 완료된 강의자료를 선택해 주세요.",
      });
      return;
    }
    const settings = readLocalAiSettings();
    if (!settings.selectedChatModel.trim()) {
      setContractFeedback({
        tone: "error",
        message:
          "로컬 AI 모델이 선택되지 않았습니다. '이용 방법 · 설정'에서 Ollama 채팅 모델을 먼저 선택하거나 '직접 기준 작성'을 이용해 주세요.",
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
          "미승인 초안이 생성되었습니다. 항목·가중치(합계 100)·필수 여부를 검토한 뒤 '평가 계약 확정'을 눌러 주세요.",
      });
    } catch (err) {
      setContractFeedback({
        tone: "error",
        message:
          err instanceof Error
            ? err.message
            : "평가 계약 초안 생성에 실패했습니다.",
      });
    } finally {
      setDraftBusy(false);
    }
  };

  const handleStartManualContractDraft = async () => {
    if (!selectedContractConcept || effectiveSelectedMaterialIds.length === 0) {
      setContractFeedback({
        tone: "error",
        message: "먼저 개념과 색인 완료된 강의자료를 선택해 주세요.",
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
        message: "선택한 자료의 원문 청크를 찾을 수 없습니다.",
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
        "직접 편집 가능한 미승인 초안을 열었습니다. 가중치 합계 100과 필수 항목을 확인한 뒤 확정해 주세요.",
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
        message: `평가 계약 확정 완료 (${confirmed.contractId} · v${confirmed.version}). 이제 상단에서 '로컬 AI' 모드를 선택해 실제 RAG 평가를 실행할 수 있습니다.`,
      });
    } catch (err) {
      setContractFeedback({
        tone: "error",
        message:
          err instanceof Error
            ? err.message
            : "평가 계약 확정에 실패했습니다.",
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
      <section className="surface material-wizard" aria-label="강의자료 등록 5단계">
        <div className="surface-head">
          <div>
            <span className="eyebrow">실제 PDF · 텍스트 로컬 처리</span>
            <h2>내 강의자료 등록하기</h2>
          </div>
          <Badge tone="teal">무비용 · 브라우저 로컬 추출</Badge>
        </div>

        <ol className="wizard-steps" aria-label="등록 진행 단계">
          {[
            { num: 1, label: "1. 자료 선택" },
            { num: 2, label: "2. 추출 확인" },
            { num: 3, label: "3. 개념 후보" },
            { num: 4, label: "4. 질문 확인" },
            { num: 5, label: "5. 저장 완료" },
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
                텍스트 붙여넣기로 전환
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
                <span>자료 제목 (선택 · 비우면 파일명 사용)</span>
                <input
                  value={titleInput}
                  onChange={(e) => setTitleInput(e.target.value)}
                  placeholder="예: LangGraph 3주차 실행 모델"
                />
              </label>
            </div>

            <div className="filter-pills" role="tablist" aria-label="자료 입력 방식">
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
                <Icon name="upload" size={15} /> PDF 파일 업로드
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
                <Icon name="fileText" size={15} /> 텍스트 직접 붙여넣기
              </button>
            </div>

            {inputMode === "pdf" ? (
              <div className="pdf-drop-box">
                <label className="pdf-upload-label">
                  <Icon name="upload" size={22} />
                  <strong>PDF 파일 선택 (.pdf · 최대 20MB · 한국어/일본어/영어 지원)</strong>
                  <small>
                    외부 서버로 전송하지 않고 브라우저에서 PDF 텍스트와 페이지
                    번호를 직접 추출합니다. (이미지 스캔 PDF는 OCR 미지원으로
                    별도 안내)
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
                    PDF 페이지별 텍스트를 추출하고 청킹하는 중입니다...
                  </p>
                )}
              </div>
            ) : (
              <div className="text-paste-box">
                <label className="ws-field">
                  <span>강의자료 또는 학습 노트 텍스트</span>
                  <textarea
                    rows={7}
                    value={pastedText}
                    onChange={(e) => setPastedText(e.target.value)}
                    placeholder={
                      "강의 슬라이드나 노트 내용을 붙여넣으세요.\n페이지를 나누고 싶다면 줄 사이에 --- 를 넣으면 쪽 번호가 구분됩니다."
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

            <p className="wizard-note">
              <Icon name="info" size={14} /> 추출된 원문은 브라우저 IndexedDB에
              저장되며, AI가 문서 의미를 완전 분석한 것이 아니라 실제 추출
              텍스트와 규칙 기반 후보만 제공합니다.
            </p>
          </div>
        )}

        {step === 2 && extraction && (
          <div className="wizard-body">
            <div className="extraction-summary-bar">
              <Badge tone="green">텍스트 추출 완료</Badge>
              <span>
                <strong>{extraction.title}</strong> · {extraction.pageCount}쪽 ·
                청크 {extraction.chunks.length}개 ·{" "}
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
                    {duplicateFound.version})가 이미 등록되어 있습니다
                  </strong>
                  <p>
                    계속 진행하면 새 버전(v{duplicateFound.version + 1})으로
                    저장하거나 취소할 수 있습니다.
                  </p>
                </div>
              </div>
            )}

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
              {extraction.pages.length > 20 && (
                <small>외 {extraction.pages.length - 20}쪽</small>
              )}
            </div>

            <div className="extracted-text-box" aria-label="추출된 원문 미리보기">
              <small>
                {previewPage}쪽 추출 원문 ({currentPageData?.charCount ?? 0}자 ·
                청크{" "}
                {
                  extraction.chunks.filter((c) => c.pageNumber === previewPage)
                    .length
                }
                개)
              </small>
              <pre>{currentPageData?.text || "(이 페이지에 텍스트 없음)"}</pre>
            </div>

            <details className="ws-inline-details">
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
                  <span>근거로 연결할 문장 ({previewPage}쪽)</span>
                  <input
                    value={selectedSentence}
                    onChange={(e) => setSelectedSentence(e.target.value)}
                    placeholder="원문에서 핵심 문장을 복사해 붙여넣으세요"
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

            <div className="wizard-actions">
              <Button kind="ghost" onClick={resetWizard}>
                다시 선택
              </Button>
              <Button onClick={() => setStep(3)}>
                개념 후보 검토하기 ({candidates.length}건){" "}
                <Icon name="arrow" size={15} />
              </Button>
            </div>
          </div>
        )}

        {step === 3 && extraction && (
          <div className="wizard-body">
            <div className="caution">
              <Icon name="info" size={16} /> 아래 목록은{" "}
              <strong>규칙 기반 학습 개념 후보</strong>(제목·소제목·반복
              용어·용어 사전 일치)입니다. AI가 문서 의미를 완전 분석한 결과가
              아니므로 학습할 개념을 직접 선택하거나 이름을 수정해 주세요.
            </div>

            <div className="inline-add-row">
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
                      {cand.matchedConceptId && (
                        <Badge tone="teal">기존 등록 개념 일치</Badge>
                      )}
                    </div>
                    {cand.excerpt && (
                      <p className="candidate-excerpt">“{cand.excerpt}”</p>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="wizard-actions">
              <Button kind="ghost" onClick={() => setStep(2)}>
                이전 (추출 원문)
              </Button>
              <Button onClick={() => setStep(4)}>
                질문 초안 확인 ({selectedCandidates.length}개 선택){" "}
                <Icon name="arrow" size={15} />
              </Button>
            </div>
          </div>
        )}

        {step === 4 && extraction && (
          <div className="wizard-body">
            <div className="form-grid-two">
              <label className="ws-field">
                <span>기본 질문 유형 템플릿 (AI 생성 아님)</span>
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
                <span>저장 및 평가 안내</span>
                <small className="wizard-note">
                  신규 등록 개념은 검증된 평가 기준이 별도 등록되기 전까지
                  <strong> 자기설명·근거 확인·자기점검</strong>으로 학습하며,
                  자동 AI 채점 점수를 임의로 만들지 않습니다.
                </small>
              </div>
            </div>

            {selectedCandidates.length > 0 ? (
              <div className="draft-question-list">
                {selectedCandidates.map((cand) => (
                  <div className="draft-question-card" key={cand.candidateId}>
                    <div className="review-rec-head">
                      <strong>{cand.name}</strong>
                      <Badge tone="slate">템플릿 질문 초안 · 직접 수정 가능</Badge>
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
                선택한 개념 후보가 없습니다. 강의자료 원문만 저장해 두고 나중에
                개념을 추가할 수 있습니다.
              </p>
            )}

            <div className="wizard-actions">
              <Button kind="ghost" onClick={() => setStep(3)}>
                이전 (후보 선택)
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

        {step === 5 && savedResult && (
          <div className="wizard-body wizard-done">
            <div className="extraction-summary-bar">
              <Badge tone={savedResult.isTemporary ? "amber" : "green"}>
                {savedResult.isTemporary
                  ? "임시 이용 중 (영구 저장 아님)"
                  : "영구 저장 완료"}
              </Badge>
              <strong>
                {savedResult.material.title} (v{savedResult.material.version}) ·{" "}
                {savedResult.material.pageCount}쪽 · 청크{" "}
                {savedResult.material.chunkCount}개
              </strong>
            </div>
            {saveWarning && (
              <p className="topic-feedback warning" role="status">
                {saveWarning}
              </p>
            )}
            <p>
              {savedResult.isTemporary
                ? "이 자료는 현재 탭 메모리에만 임시 보관되며 영구 자료 목록에는 등록되지 않았습니다. 새로고침하면 사라집니다."
                : "원문 청크의 IndexedDB 영구 저장과 개수 검증을 마쳤으며, 학습 중 언제든 실제 페이지 원문을 근거 후보로 검색할 수 있습니다."}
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
              <Button kind="secondary" onClick={resetWizard}>
                다른 자료 추가 등록
              </Button>
            </div>
          </div>
        )}
      </section>

      {tempMaterials.length > 0 && (
        <section
          className="surface ws-card"
          aria-label="임시 이용 중인 자료 (세션 전용)"
        >
          <div className="surface-head">
            <div>
              <span className="eyebrow">임시 메모리 보관 · 영구 저장 아님</span>
              <h2>임시 이용 자료 ({tempMaterials.length})</h2>
            </div>
            <Badge tone="amber">새로고침 시 사라짐</Badge>
          </div>
          <p className="wizard-note">
            IndexedDB 영구 저장 대신 임시 이용으로 등록된 자료입니다. 영구 자료
            목록에는 포함되지 않으며 페이지를 새로고침하면 사라집니다.
          </p>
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
                      {tm.pageCount}쪽 · 청크 {tm.chunkCount}개 ·{" "}
                      {tm.charCount.toLocaleString()}자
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
                        if (expandedMaterialId === tm.id) {
                          setExpandedMaterialId(null);
                          setViewedChunks([]);
                        }
                      }}
                    >
                      닫기
                    </Button>
                  </div>
                </div>
                {expandedMaterialId === tm.id && (
                  <div className="material-chunks-preview">
                    {viewedChunks.map((ch) => (
                      <div className="chunk-card" key={ch.chunkId}>
                        <small>
                          {ch.pageNumber}쪽 · 문단 {ch.paragraphIndex + 1}
                        </small>
                        <p>{ch.text}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="surface ws-card" aria-label="등록된 강의자료 목록">
        <div className="surface-head">
          <div>
            <span className="eyebrow">내 자료 보관함 · 영구 저장 · 로컬 RAG 색인</span>
            <h2>등록된 강의자료 ({workspace.materials.length})</h2>
          </div>
          <Button
            kind="ghost"
            onClick={() => void refreshServerRagState()}
          >
            색인 상태 새로고침
          </Button>
        </div>
        <p className="wizard-note">
          <Icon name="info" size={14} /> <strong>로컬 색인</strong> 버튼을 누르면
          선택한 자료의 원문 청크가 내 PC 로컬 백엔드(127.0.0.1) SQLite에
          저장·임베딩됩니다. 외부 서버나 클라우드 AI로 전송되지 않습니다.
        </p>
        {indexFeedback && (
          <p
            className={`topic-feedback ${indexFeedback.tone === "error" ? "warning" : ""}`}
            role="status"
          >
            {indexFeedback.message}
          </p>
        )}
        {deleteError && (
          <div className="pre-submit-warning" role="alert">
            <Icon name="alert" size={16} />
            <div>
              <strong>자료 삭제 실패</strong>
              <p>{deleteError}</p>
            </div>
          </div>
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
              return (
                <div className="material-item" key={m.id}>
                  <div className="material-item-head">
                    <div>
                      <div className="review-rec-head">
                        <strong>{m.title}</strong>
                        <Badge tone="slate">{subjName}</Badge>
                        <Badge tone="teal">
                          {m.sourceType === "pdf_upload" ? "PDF 추출" : "텍스트 입력"}{" "}
                          · v{m.version}
                        </Badge>
                        {isMissingContent ? (
                          <Badge tone="amber">원문 사용 불가 · 재업로드 필요</Badge>
                        ) : isReadError ? (
                          <Badge tone="slate">저장소 조회 오류</Badge>
                        ) : (
                          <Badge tone="green">영구 저장</Badge>
                        )}
                        <Badge tone={idxBadge.tone}>{idxBadge.label}</Badge>
                      </div>
                      <small>
                        {m.pageCount}쪽 · 청크 {m.chunkCount}개 ·{" "}
                        {m.charCount.toLocaleString()}자 · 연결 개념{" "}
                        {m.linkedConceptIds.length}개 · {formatDate(m.createdAt)}
                      </small>
                      {isMissingContent && (
                        <p className="topic-feedback warning" role="status">
                          원문 청크를 찾을 수 없습니다. 기존 학습 기록은 보존되며,
                          자료를 다시 올리거나 확인 후 목록에서 정리할 수 있습니다.
                        </p>
                      )}
                      {isReadError && (
                        <p className="topic-feedback" role="status">
                          IndexedDB 조회 오류({audit?.error})가 발생했습니다. 원문
                          부재로 단정하지 않으며 다시 열기를 시도할 수 있습니다.
                        </p>
                      )}
                    </div>
                    <div className="material-item-actions">
                      <Button
                        kind="secondary"
                        disabled={indexingId !== null || isMissingContent}
                        onClick={() => void handleIndexMaterial(m)}
                      >
                        {indexingId === m.id
                          ? "색인 중..."
                          : idxBadge.status === "READY"
                            ? "다시 색인"
                            : "로컬 색인"}
                      </Button>
                      <Button
                        kind="secondary"
                        onClick={() => void toggleViewMaterial(m.id)}
                      >
                        {isOpen ? "원문 닫기" : "원문 · 페이지 보기"}
                      </Button>
                      {deleteConfirmId === m.id ? (
                        <div className="inline-confirm">
                          <Button
                            kind="danger"
                            onClick={() => void handleDeleteMaterial(m.id)}
                          >
                            {isMissingContent ? "메타데이터 정리 확인" : "삭제 확인"}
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
                          <Icon name="trash" size={14} />{" "}
                          {isMissingContent ? "정리" : "삭제"}
                        </Button>
                      )}
                    </div>
                  </div>
                  {isOpen && (
                    <div className="material-chunks-preview">
                      {viewedChunks.length > 0 ? (
                        viewedChunks.map((ch) => (
                          <div className="chunk-card" key={ch.chunkId}>
                            <small>
                              {ch.pageNumber}쪽 · 문단 {ch.paragraphIndex + 1} ·{" "}
                              <code>{ch.chunkId}</code>
                              {ch.heading ? ` · ${ch.heading}` : ""}
                            </small>
                            <p>{ch.text}</p>
                          </div>
                        ))
                      ) : (
                        <small>
                          {viewedError ??
                            "저장된 원문 청크를 찾을 수 없습니다. (브라우저 저장소 초기화 시 재등록 필요)"}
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
            아직 등록한 PDF나 텍스트 강의자료가 없습니다. 위에서 자료를 올리면
            페이지별 원문과 개념 후보를 바로 확인할 수 있어요.
          </p>
        )}
      </section>

      <section
        className="surface ws-card"
        aria-label="로컬 AI 평가 계약 구성"
      >
        <div className="surface-head">
          <div>
            <span className="eyebrow">로컬 AI RAG 평가 기준 · 사용자 검토 후 확정</span>
            <h2>로컬 AI 평가 계약 구성 ({localContracts.length}건 확정)</h2>
          </div>
          <Badge tone="violet">사용자 검토 기준 · 공식/교수자 승인 아님</Badge>
        </div>

        <p className="wizard-note">
          <Icon name="shield" size={14} /> 로컬 AI로 내 강의자료 개념을 평가하려면
          먼저 위에서 자료를 <strong>로컬 색인</strong>한 뒤, 평가 기준 초안을
          검토·수정해 확정해야 합니다. 미승인 초안은 평가에 사용되지 않습니다.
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
          <div className="material-list">
            {localContracts.map((c) => {
              const matchedConcept = allConcepts.find(
                (item) => item.id === c.conceptId,
              );
              return (
                <div className="chunk-card" key={`${c.contractId}-v${c.version}`}>
                  <div className="material-item-head">
                    <div>
                      <div className="review-rec-head">
                        <strong>
                          {matchedConcept?.title ?? c.conceptId}
                        </strong>
                        <Badge tone="green">확정됨 · v{c.version}</Badge>
                        <Badge tone="slate">
                          사용자 검토 기준 · 공식/교수자 승인 아님
                        </Badge>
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
                </div>
              );
            })}
          </div>
        )}

        {indexedMaterials.length > 0 && nonDbConcepts.length > 0 ? (
          <div className="contract-builder-box">
            <div className="form-grid-two">
              <label className="ws-field">
                <span>평가 계약을 만들 개념</span>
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
                <span>근거로 연결할 색인 완료 자료</span>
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
                  <Badge tone="amber">
                    미승인 초안 (확정 전 평가에 사용 불가)
                  </Badge>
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
                      <small>
                        연결 근거 청크:{" "}
                        <code>{cr.evidenceIds.join(", ")}</code>
                        {draftAvailableChunkIds.length > 0
                          ? ` (사용 가능 ${draftAvailableChunkIds.length}개)`
                          : ""}
                      </small>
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
            로컬 AI 평가 계약을 만들려면 먼저 위 목록에서 강의자료를{" "}
            <strong>로컬 색인</strong>해 주세요.
          </p>
        )}
      </section>

      <section className="surface ws-card" aria-label="자료 기반 근거 검색">
        <div className="surface-head">
          <div>
            <span className="eyebrow">로컬 근거 후보 검색</span>
            <h2>강의자료 · 공식 참고 원문 검색</h2>
          </div>
          <Badge tone="slate">로컬 키워드 · 문단 검색</Badge>
        </div>
        <div className="inline-add-row">
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void handleLocalSearch();
            }}
            placeholder="검색할 용어나 문장을 입력하세요 (예: Fan-out, 원자성, Checkpointer)"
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
        <p className="wizard-note">{LOCAL_SEARCH_DISCLAIMER}</p>
        {searchResults !== null && (
          <div className="evidence-search-list">
            {searchResults.length > 0 ? (
              searchResults.map((ev) => (
                <div className="chunk-card" key={ev.id}>
                  <div className="review-rec-head">
                    <strong>{ev.materialName}</strong>
                    <Badge
                      tone={
                        ev.evidenceType === "user_material"
                          ? "teal"
                          : ev.evidenceType === "official_doc"
                            ? "violet"
                            : "slate"
                      }
                    >
                      {ev.evidenceType === "user_material"
                        ? "내 강의자료"
                        : ev.evidenceType === "official_doc"
                          ? "공식 문서 참고"
                          : "시연 개념 카드"}
                    </Badge>
                    <small>{ev.locator}</small>
                  </div>
                  <p>“{ev.excerpt}”</p>
                  {ev.sourceUrl && (
                    <a href={ev.sourceUrl} target="_blank" rel="noreferrer">
                      공식 문서 출처 열기
                    </a>
                  )}
                </div>
              ))
            ) : (
              <p className="review-empty-inline">
                ‘{searchQuery}’와 일치하는 문단을 찾지 못했습니다.
              </p>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
