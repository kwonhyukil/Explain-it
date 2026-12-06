import { useEffect, useState } from "react";
import { Icon } from "../../components/Icon";
import { Badge, Button, formatDate } from "../../components/UiPrimitives";
import {
  getAllMaterialChunks,
  getMaterialChunks,
  saveMaterialChunks,
} from "../../infrastructure/materialStore";
import {
  DocumentProcessingError,
  extractPastedText,
  extractPdfFile,
  toLearningMaterialMeta,
  type DocumentExtractionResult,
} from "../../services/documentService";
import {
  buildTemplateQuestionDraft,
  getAllConcepts,
  getAllSubjects,
  workspaceService,
} from "../../services/workspaceService";
import type {
  ConceptCandidate,
  EvidenceRecord,
  LearningConcept,
  LearningMaterial,
  MaterialChunk,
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
  const [savedResult, setSavedResult] = useState<{
    material: LearningMaterial;
    concepts: LearningConcept[];
  } | null>(null);

  // Material viewer & local evidence search state
  const [expandedMaterialId, setExpandedMaterialId] = useState<string | null>(
    null,
  );
  const [viewedChunks, setViewedChunks] = useState<MaterialChunk[]>([]);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<EvidenceRecord[] | null>(
    null,
  );

  useEffect(() => {
    if (subjects.some((s) => s.id === defaultSubjectId)) {
      setSubjectId(defaultSubjectId);
    }
  }, [defaultSubjectId]);

  const resetWizard = () => {
    setStep(1);
    setExtraction(null);
    setExtractionError(null);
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
    if (!extraction) return;
    setSaving(true);
    setSaveWarning("");
    setExtractionError(null);
    try {
      const storeResult = await saveMaterialChunks(
        extraction.documentId,
        extraction.chunks,
      );
      if (storeResult.warning) {
        setSaveWarning(storeResult.warning);
      }

      const createdConcepts: LearningConcept[] = [];
      const linkedConceptIds: string[] = [];

      for (const cand of selectedCandidates) {
        const existingMatch = cand.matchedConceptId
          ? allConcepts.find((c) => c.id === cand.matchedConceptId)
          : undefined;
        if (existingMatch && existingMatch.title === cand.name) {
          linkedConceptIds.push(existingMatch.id);
          createdConcepts.push(existingMatch);
        } else {
          const { concept } = workspaceService.createConcept({
            subjectId,
            unit: extraction.title,
            title: cand.name,
            description: `'${extraction.title}' (${cand.pageNumbers.map((p) => `${p}쪽`).join(", ")})에서 선택한 학습 개념`,
            explainQuestion:
              questionDrafts[cand.candidateId] ||
              buildTemplateQuestionDraft(cand.name, questionType),
            questionType,
            linkedMaterialIds: [extraction.documentId],
            linkedChunkIds: cand.chunkIds,
          });
          linkedConceptIds.push(concept.id);
          createdConcepts.push(concept);
        }
      }

      const meta = toLearningMaterialMeta(
        extraction,
        subjectId,
        linkedConceptIds,
      );
      const { material } = workspaceService.registerMaterial(meta, {
        allowDuplicateAsNewVersion: allowDuplicateVersion || Boolean(duplicateFound),
      });

      setSavedResult({ material, concepts: createdConcepts });
      setStep(5);
      onRefresh();
    } catch (err) {
      setExtractionError({
        code: "STORAGE_FAILED",
        message:
          err instanceof Error
            ? err.message
            : "자료를 저장하는 중 오류가 발생했습니다.",
        suggestion:
          "브라우저 저장 공간을 확인하거나 불필요한 자료를 정리한 뒤 다시 시도해 주세요.",
      });
    } finally {
      setSaving(false);
    }
  };

  const toggleViewMaterial = async (materialId: string) => {
    if (expandedMaterialId === materialId) {
      setExpandedMaterialId(null);
      setViewedChunks([]);
      return;
    }
    const chunks = await getMaterialChunks(materialId);
    setViewedChunks(chunks);
    setExpandedMaterialId(materialId);
  };

  const handleDeleteMaterial = async (materialId: string) => {
    await workspaceService.deleteMaterial(materialId);
    setDeleteConfirmId(null);
    if (expandedMaterialId === materialId) {
      setExpandedMaterialId(null);
      setViewedChunks([]);
    }
    onRefresh();
  };

  const handleLocalSearch = async () => {
    if (!searchQuery.trim()) return;
    const chunks = await getAllMaterialChunks();
    const res = searchLocalEvidence({
      query: searchQuery,
      chunks,
      materials: workspace.materials,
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
          <div className="pre-submit-warning" role="alert">
            <Icon name="alert" size={18} />
            <div>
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
              <Badge tone="green">저장 완료</Badge>
              <strong>
                {savedResult.material.title} (v{savedResult.material.version}) ·{" "}
                {savedResult.material.pageCount}쪽 · 청크{" "}
                {savedResult.material.chunkCount}개 저장됨
              </strong>
            </div>
            {saveWarning && (
              <p className="topic-feedback warning" role="status">
                {saveWarning}
              </p>
            )}
            <p>
              원문 청크는 브라우저 IndexedDB에 저장되었으며, 학습 중 언제든
              실제 페이지 원문을 근거 후보로 검색할 수 있습니다.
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

      <section className="surface ws-card" aria-label="등록된 강의자료 목록">
        <div className="surface-head">
          <div>
            <span className="eyebrow">내 자료 보관함</span>
            <h2>등록된 강의자료 ({workspace.materials.length})</h2>
          </div>
        </div>
        {workspace.materials.length > 0 ? (
          <div className="material-list">
            {workspace.materials.map((m) => {
              const subjName =
                subjects.find((s) => s.id === m.subjectId)?.name ?? m.subjectId;
              const isOpen = expandedMaterialId === m.id;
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
                      </div>
                      <small>
                        {m.pageCount}쪽 · 청크 {m.chunkCount}개 ·{" "}
                        {m.charCount.toLocaleString()}자 · 연결 개념{" "}
                        {m.linkedConceptIds.length}개 · {formatDate(m.createdAt)}
                      </small>
                    </div>
                    <div className="material-item-actions">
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
                          저장된 원문 청크를 찾을 수 없습니다. (브라우저 저장소
                          초기화 시 재등록 필요)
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
