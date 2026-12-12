import { useEffect, useMemo, useState } from "react";
import { useLocation, useParams } from "react-router";
import { useAppContext } from "../appContext";
import { Icon } from "../components/Icon";
import { GROUNDING_KIND_META } from "../components/learning/EvidenceDisclosure";
import {
  Badge,
  Button,
  Empty,
  ErrorState,
  formatDate,
} from "../components/UiPrimitives";
import { PreparationSteps } from "../components/materials/PreparationSteps";
import { materialActivity, roadmapStatus } from "../components/materials/materialActivity";
import { buildReviewRecommendations } from "../features/review";
import { getMaterialChunksDetailed } from "../infrastructure/materialStore";
import { useAppNavigate } from "../navigation";
import {
  listLocalContracts,
  readLocalAiSettings,
} from "../services/LocalAIService";
import {
  prefetchConceptContractInBackground,
  prepareConceptContractWithAutoIndex,
  reanalyzeMaterialWithLocalAi,
} from "../services/pdfStudioPipeline";
import {
  buildTemplateQuestionDraft,
  getMaterialConcepts,
  getSubjectById,
  workspaceService,
} from "../services/workspaceService";
import type {
  LearningConcept,
  LocalEvaluationContract,
  MaterialChunk,
} from "../types";

interface DetailLocationState {
  fallbackNotice?: string;
  usedLocalAi?: boolean;
  reusedExisting?: boolean;
  geminiMaterialApproved?: boolean;
}

const LEGACY_OLLAMA = import.meta.env.VITE_LEGACY_OLLAMA === "true";

export default function MaterialDetailPage() {
  const { documentId } = useParams();
  const location = useLocation();
  const routeState = (location.state ?? null) as DetailLocationState | null;
  const { state, workspace, aiMode, refreshWorkspace, start } = useAppContext();
  const navigate = useAppNavigate();

  const material = workspace.materials.find((m) => m.id === documentId);
  const concepts = useMemo(
    () => (material ? getMaterialConcepts(material.id, workspace) : []),
    [material?.id, workspace],
  );
  const subject = material
    ? getSubjectById(material.subjectId, workspace)
    : undefined;

  const { passed } = materialActivity(state.sessions, material);
  const [chosenId, setChosenId] = useState<string>();
  const reviews = buildReviewRecommendations(
    state.sessions,
    new Date(),
    aiMode === "local_ai" ? "local_ai" : aiMode === "live" ? "live" : "all",
  );

  // Contracts state (per concept readiness)
  const [contractsByConcept, setContractsByConcept] = useState<
    Record<string, LocalEvaluationContract>
  >({});
  const [preparingConceptId, setPreparingConceptId] = useState<string | null>(
    null,
  );
  const [prepFeedback, setPrepFeedback] = useState<string>("");

  // PDF raw text viewer
  const [showSource, setShowSource] = useState(false);
  const [sourceChunks, setSourceChunks] = useState<MaterialChunk[]>([]);
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [selectedSourcePage, setSelectedSourcePage] = useState<number | "all">(
    "all",
  );

  // Re-analyze & inline concept/material editing (P1-ready)
  const [reanalyzing, setReanalyzing] = useState(false);
  const [reanalyzeError, setReanalyzeError] = useState<string | null>(null);
  const [showAddConcept, setShowAddConcept] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newGoal, setNewGoal] = useState("");
  const [newQuestion, setNewQuestion] = useState("");

  const [editingMeta, setEditingMeta] = useState(false);
  const [editMatTitle, setEditMatTitle] = useState("");
  const [editSubjName, setEditSubjName] = useState("");

  const [editingConceptId, setEditingConceptId] = useState<string | null>(null);
  const [editConceptTitle, setEditConceptTitle] = useState("");
  const [editConceptQuestion, setEditConceptQuestion] = useState("");

  const refreshContracts = async () => {
    if (!material) return;
    try {
      const list = await listLocalContracts({ subjectId: material.subjectId });
      const latestMap: Record<string, LocalEvaluationContract> = {};
      for (const c of list) {
        const prev = latestMap[c.conceptId];
        if (!prev || c.version > prev.version) {
          latestMap[c.conceptId] = c;
        }
      }
      setContractsByConcept(latestMap);
      return latestMap;
    } catch {
      return {};
    }
  };

  // Load contracts & kick off non-blocking Stage-2 background prefetch for the first unstudied concept
  useEffect(() => {
    if (!material || !LEGACY_OLLAMA) return;
    let active = true;
    void refreshContracts().then((map) => {
      if (!active || !map) return;
      if (
        aiMode === "local_ai" &&
        material.blueprintStatus === "ready" &&
        concepts.length > 0
      ) {
        const firstUnprepared =
          concepts.find(
            (c) =>
              !passed.has(c.id) && !map[c.id],
          ) ?? (!map[concepts[0].id] ? concepts[0] : undefined);
        if (firstUnprepared) {
          prefetchConceptContractInBackground({
            material,
            concept: firstUnprepared,
          });
        }
      }
    });
    return () => {
      active = false;
    };
  }, [material?.id, material?.blueprintStatus, concepts.length, aiMode]);

  const toggleSourceViewer = async () => {
    if (!material) return;
    if (showSource) {
      setShowSource(false);
      return;
    }
    setSourceError(null);
    const lookup = await getMaterialChunksDetailed(material.id);
    if (lookup.status === "found") {
      setSourceChunks(lookup.chunks);
    } else {
      setSourceChunks([]);
      setSourceError(
        "브라우저에서 원문 텍스트를 찾지 못했어요. PDF를 다시 등록하면 원문을 확인할 수 있습니다.",
      );
    }
    setShowSource(true);
  };

  const handleStartConcept = (concept: LearningConcept) => {
    if (!material) return;
    if (aiMode === "live" && routeState?.geminiMaterialApproved) {
      prefetchConceptContractInBackground({ material, concept, geminiConsent: true });
    }
    const useLocalAi = aiMode === "local_ai" || aiMode === "live";
    void start(
      "misconception",
      concept.id,
      "free",
      "deep",
      undefined,
      undefined,
      {
        subjectId: material.subjectId,
        subjectTitleSnapshot:
          subject?.name ?? material.inferredSubjectName ?? "내 강의자료",
        conceptTitleSnapshot: concept.title,
        materialId: material.id,
        materialTitleSnapshot: material.title,
        customQuestionText:
          contractsByConcept[concept.id]?.questionText ??
          concept.explainQuestion,
        customTransferQuestionText: concept.transferQuestion,
        sessionEvaluationMode: useLocalAi ? "live_ai" : "self_check",
      },
    );
  };

  const handlePrepareConceptNow = async (concept: LearningConcept) => {
    if (!material || preparingConceptId) return;
    const settings = readLocalAiSettings();
    if (!settings.selectedChatModel.trim()) {
      setPrepFeedback(
        "로컬 AI 모델이 선택되지 않았어요. 설정 > AI 설정에서 설치된 Ollama 모델을 확인해 주세요.",
      );
      return;
    }
    setPreparingConceptId(concept.id);
    setPrepFeedback("");
    try {
      const res = await prepareConceptContractWithAutoIndex({
        modelName: settings.selectedChatModel,
        embeddingModel: settings.selectedEmbedModel || undefined,
        conceptId: concept.id,
        conceptTitle: concept.title,
        subjectId: material.subjectId,
        documentIds: [material.id],
        learningGoal: concept.learningGoal ?? concept.description,
        explainQuestion: concept.explainQuestion,
        sourcePages: concept.sourcePages,
        autoConfirm: true,
      });
      await refreshContracts();
      if (res.autoConfirmed) {
        setPrepFeedback(
          `‘${concept.title}’의 PDF 원문 기반 AI 평가 기준을 준비했어요.`,
        );
      } else {
        setPrepFeedback(
          `자동 근거 검증을 통과하지 못했습니다 (${res.groundingReport.failureReasons[0] ?? "인용 불일치"}). 자기점검으로 학습하거나 질문을 다듬어 다시 시도해 주세요.`,
        );
      }
    } catch (err) {
      setPrepFeedback(
        err instanceof Error
          ? err.message
          : "평가 기준 준비 중 오류가 발생했습니다.",
      );
    } finally {
      setPreparingConceptId(null);
    }
  };

  const handleReanalyze = async () => {
    if (!material || reanalyzing) return;
    setReanalyzing(true);
    setReanalyzeError(null);
    try {
      await reanalyzeMaterialWithLocalAi(material.id);
      refreshWorkspace();
      await refreshContracts();
    } catch (err) {
      setReanalyzeError(
        err instanceof Error ? err.message : "AI 재분석에 실패했어요.",
      );
    } finally {
      setReanalyzing(false);
    }
  };

  const handleSaveMeta = async () => {
    if (!material || !editMatTitle.trim()) return;
    let nextSubjectId = material.subjectId;
    if (editSubjName.trim()) {
      const { subject: s } =
        await workspaceService.findOrCreateUserSubjectLocked(
          editSubjName.trim(),
        );
      nextSubjectId = s.id;
    }
    await workspaceService.updateMaterialMetaLocked(material.id, {
      title: editMatTitle.trim(),
      subjectId: nextSubjectId,
      inferredSubjectName: editSubjName.trim() || material.inferredSubjectName,
    });
    setEditingMeta(false);
    refreshWorkspace();
  };

  const handleAddConcept = async () => {
    if (!material || !newTitle.trim()) return;
    const { concept } = await workspaceService.createConceptLocked({
      subjectId: material.subjectId,
      unit: material.title,
      title: newTitle.trim(),
      description:
        newGoal.trim() ||
        `${newTitle.trim()}의 핵심 원리와 역할을 자신의 말로 설명합니다.`,
      explainQuestion:
        newQuestion.trim() ||
        buildTemplateQuestionDraft(newTitle.trim(), "definition"),
      linkedMaterialIds: [material.id],
    });
    // Link new concept to material's linkedConceptIds inside lock
    await workspaceService.mutateLocked((ws) => ({
      next: {
        ...ws,
        materials: ws.materials.map((m) =>
          m.id === material.id
            ? {
                ...m,
                linkedConceptIds: [...m.linkedConceptIds, concept.id],
                updatedAt: new Date().toISOString(),
              }
            : m,
        ),
        customConcepts: ws.customConcepts.map((c) =>
          c.id === concept.id
            ? {
                ...c,
                learningGoal: newGoal.trim() || c.description,
                recommendedOrder: concepts.length + 1,
                originType: "user_manual",
              }
            : c,
        ),
      },
      result: undefined,
    }));
    setNewTitle("");
    setNewGoal("");
    setNewQuestion("");
    setShowAddConcept(false);
    refreshWorkspace();
  };

  const handleSaveConceptEdit = async (conceptId: string) => {
    if (!editConceptTitle.trim()) return;
    await workspaceService.updateConceptLocked(conceptId, {
      title: editConceptTitle.trim(),
      explainQuestion: editConceptQuestion.trim() || undefined,
    });
    setEditingConceptId(null);
    refreshWorkspace();
  };

  if (!material) {
    return (
      <div className="v36-page-stack">
        <Empty
          title="강의자료를 찾을 수 없어요"
          detail="삭제되었거나 잘못된 주소입니다. 내 강의실에서 등록된 자료를 확인해 주세요."
          action={
            <Button onClick={() => navigate("/materials")}>
              내 강의실로 이동
            </Button>
          }
        />
      </div>
    );
  }

  const availablePages = [
    ...new Set(sourceChunks.map((c) => c.pageNumber)),
  ].sort((a, b) => a - b);
  const filteredChunks =
    selectedSourcePage === "all"
      ? sourceChunks
      : sourceChunks.filter((c) => c.pageNumber === selectedSourcePage);

  const masteredCount = concepts.filter((c) =>
    passed.has(c.id),
  ).length;
  const progressPct =
    concepts.length > 0 ? Math.round((masteredCount / concepts.length) * 100) : 0;
  const recommendedConcept =
    concepts.find((c) =>
      reviews.some(
        (r) =>
          r.conceptId === c.id &&
          (r.reasonKind === "MISCONCEPTION" || r.reasonKind === "MISSING_CORE"),
      ),
    ) ??
    concepts.find((c) => !passed.has(c.id)) ??
    concepts[0] ??
    null;
  const selected = concepts.find(c => c.id === chosenId) ?? recommendedConcept;
  const selectedPages = [...new Set(selected?.sourcePages ?? [])].filter(p => availablePages.includes(p));

  return (
    <div className="v36-page-stack v41-enter studio-material">
      {!LEGACY_OLLAMA && concepts.length > 0 && <PreparationSteps selected />}
      {/* Top Breadcrumb & Material Header */}
      <div className="v4-detail-topbar">
        <button
          type="button"
          className="v36-back-link"
          onClick={() => navigate("/materials")}
        >
          <Icon name="arrowLeft" size={16} /> {LEGACY_OLLAMA ? "내 강의실" : "내 학습자료"}
        </button>
        <div className="v4-detail-topbar-actions">
          <Button kind="secondary" onClick={() => void toggleSourceViewer()}>
            <Icon name="fileText" size={15} />
            {showSource ? "원문 닫기" : "자료 원문 보기"}
          </Button>
          <details className="v41-manage-details">
            <summary>
              <Icon name="settings" size={14} /> 자료 관리
            </summary>
            <div className="v41-manage-menu">
              <Button
                kind="secondary"
                onClick={() => {
                  setEditMatTitle(material.title);
                  setEditSubjName(
                    subject?.name ?? material.inferredSubjectName ?? "",
                  );
                  setEditingMeta(true);
                }}
              >
                <Icon name="edit" size={14} /> 제목·과목 수정
              </Button>
              <Button
                kind="secondary"
                onClick={() => setShowAddConcept((v) => !v)}
              >
                <Icon name="plus" size={14} /> 개념 추가
              </Button>
              {import.meta.env.VITE_LEGACY_OLLAMA === "true" && (
                <Button
                  kind="secondary"
                  disabled={reanalyzing}
                  onClick={() => void handleReanalyze()}
                >
                  <Icon name="refresh" size={14} />
                  {reanalyzing ? "AI 재분석 중..." : "AI로 다시 분석"}
                </Button>
              )}
            </div>
          </details>
        </div>
      </div>

      <section className="v4-detail-hero" aria-label="강의자료 정보">
        <div className="v4-detail-badges">
          <Badge tone="violet">
            {subject?.name ?? material.inferredSubjectName ?? "내 강의자료"}
          </Badge>
          {material.isSampleMaterial && (
            <Badge tone="amber">
              {material.sampleDisclaimer ?? "체험용 제작 자료"}
            </Badge>
          )}
          <Badge
            tone={material.blueprintStatus === "ready" ? "green" : "slate"}
          >
            {roadmapStatus(material)}
          </Badge>
          {material.samplingStrategy && (
            <Badge tone="slate">
              {material.samplingStrategy === "full_document"
                ? "전체 원문 분석"
                : "목차·구간별 대표 분석"}
            </Badge>
          )}
        </div>

        {material.samplingStrategy === "toc_and_stratified" && (
          <p className="v4-detail-meta-copy">
            {material.sampledSourcePages?.length
              ? `본문 발췌를 분석한 쪽 · ${material.sampledSourcePages.join(", ")}쪽. `
              : "전체 목차와 구간별 본문 발췌를 분석했어요. "}
            발췌에 포함되지 않은 본문은 로드맵에 빠질 수 있어요.
          </p>
        )}

        {editingMeta ? (
          <div className="ws-inline-edit-box" style={{ marginTop: "10px" }}>
            <div className="form-grid-two">
              <label className="ws-field">
                <span>강의자료 제목</span>
                <input
                  value={editMatTitle}
                  onChange={(e) => setEditMatTitle(e.target.value)}
                />
              </label>
              <label className="ws-field">
                <span>과목명</span>
                <input
                  value={editSubjName}
                  onChange={(e) => setEditSubjName(e.target.value)}
                />
              </label>
            </div>
            <div className="wizard-actions">
              <Button kind="ghost" onClick={() => setEditingMeta(false)}>
                취소
              </Button>
              <Button onClick={() => void handleSaveMeta()}>저장</Button>
            </div>
          </div>
        ) : (
          <div className="v4-detail-title-row">
            <div>
              <h1>{material.title}</h1>
              {material.summaryOneLine && (
                <p className="v4-detail-summary">{material.summaryOneLine}</p>
              )}
              <details className="detail-meta44">
                <summary>자료 정보</summary>
              <small className="v4-detail-meta-copy">
                {material.fileName && material.fileName !== material.title && <>{material.fileName} · </>}
                {material.pageCount}쪽 · {material.charCount.toLocaleString()}자
                · 핵심 개념 {concepts.length}개 · 등록{" "}
                {formatDate(material.createdAt)}
              </small>
              </details>
            </div>
            <Button
              kind="ghost"
              ariaLabel="자료 제목과 과목 수정"
              onClick={() => {
                setEditMatTitle(material.title);
                setEditSubjName(
                  subject?.name ?? material.inferredSubjectName ?? "",
                );
                setEditingMeta(true);
              }}
            >
              <Icon name="edit" size={15} /> 수정
            </Button>
          </div>
        )}

        {routeState?.fallbackNotice && (
          <div className="pre-submit-warning" role="status" style={{ marginTop: "12px" }}>
            <Icon name="info" size={16} />
            <span>{routeState.fallbackNotice}</span>
          </div>
        )}
        {material.lowTextSlideWarning && (
          <div className="pre-submit-warning" role="status" style={{ marginTop: "10px" }}>
            <Icon name="alert" size={16} />
            <span>{material.lowTextSlideWarning}</span>
          </div>
        )}
        {reanalyzeError && (
          <div style={{ marginTop: "10px" }}>
            <ErrorState title="AI 재분석 실패" detail={reanalyzeError} />
          </div>
        )}

        {concepts.length > 0 && (
          <div className="v41-progress-summary" aria-label="강의자료 학습 진행 상태">
            <div className="v41-progress-label-row">
              <span>
                전체 핵심 개념 <strong>{concepts.length}개</strong> 중{" "}
                <strong>{masteredCount}개</strong> 응용 통과
              </span>
              <strong>{progressPct}%</strong>
            </div>
            <div className="v41-progress-track" role="progressbar" aria-valuenow={progressPct} aria-valuemin={0} aria-valuemax={100}>
              <div
                className="v41-progress-fill"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}
      </section>

      {/* Recommended Next Concept Spotlight */}
      {LEGACY_OLLAMA && recommendedConcept && (
        <section className="v41-next-spotlight" aria-label="다음 추천 개념">
          <div className="v41-next-spotlight-copy">
            <div className="v36-inline-actions">
              <Badge tone="violet" icon="spark">
                {masteredCount === concepts.length
                  ? "복습 추천 개념"
                  : "다음에 설명할 추천 개념"}
              </Badge>
              {recommendedConcept.sourcePages &&
                recommendedConcept.sourcePages.length > 0 && (
                  <Badge tone="slate">
                    원문{" "}
                    {recommendedConcept.sourcePages
                      .map((p) => `${p}쪽`)
                      .join("·")}
                  </Badge>
                )}
            </div>
            <h2>{recommendedConcept.title}</h2>
            <p>
              {recommendedConcept.learningGoal ??
                recommendedConcept.description}
            </p>
          </div>
          <Button onClick={() => handleStartConcept(recommendedConcept)}>
            바로 설명 시작 <Icon name="arrow" size={16} />
          </Button>
        </section>
      )}

      {/* Optional Expandable PDF Source Text Viewer */}
      {showSource && (
        <section className="v36-card v4-source-viewer" aria-label="PDF 원문 텍스트 확인">
          <div className="v36-card-head">
            <div>
              <span className="eyebrow">추출된 원문</span>
              <h2>{material.title} · 자료 원문 ({material.pageCount}쪽)</h2>
            </div>
            {availablePages.length > 1 && (
              <div className="v4-page-pills">
                <button
                  type="button"
                  className={`v4-page-pill ${selectedSourcePage === "all" ? "active" : ""}`}
                  onClick={() => setSelectedSourcePage("all")}
                >
                  전체
                </button>
                {availablePages.map((p) => (
                  <button
                    key={p}
                    type="button"
                    className={`v4-page-pill ${selectedSourcePage === p ? "active" : ""}`}
                    onClick={() => setSelectedSourcePage(p)}
                  >
                    {p}쪽
                  </button>
                ))}
              </div>
            )}
          </div>

          {!sourceError && selected && selectedPages.length > 0 && (
            <div className="source-guide44">
              <strong>‘{selected.title}’ 개념과 연결된 쪽</strong>
              <div>
                {selectedPages.map(p => (
                  <button key={p} type="button" aria-pressed={selectedSourcePage === p}
                    className={`v4-page-pill ${selectedSourcePage === p ? "active" : ""}`}
                    onClick={() => setSelectedSourcePage(p)}>{p}쪽 보기</button>
                ))}
              </div>
              <small>개념을 만들 때 연결된 자료예요. 각 답변의 평가에 인용한 문장은 상세 진단에서 확인할 수 있어요.</small>
            </div>
          )}
          {sourceError ? (
            <ErrorState title="원문 조회 불가" detail={sourceError} />
          ) : (
            <div className="material-chunks-preview">
              {filteredChunks.map((ch) => (
                <div className="chunk-card" key={ch.chunkId}>
                  <small>
                    {ch.pageNumber}쪽 · 문단 {ch.paragraphIndex + 1}
                    {ch.heading ? ` · ${ch.heading}` : ""}
                  </small>
                  <p>{ch.text}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Core Concept Learning Roadmap */}
      <section aria-label="추천 학습 순서별 핵심 개념">
        <div className="v36-section-head">
          <div>
            <h2>{LEGACY_OLLAMA ? "핵심 개념 학습 로드맵" : "어떤 개념을 공부할까요?"}</h2>
            <p>
              설명할 개념을 하나 선택하세요. {aiMode === "mock" ? "자기점검은 점수 없이 기록해요." : "먼저 내 말로 설명한 뒤 진단을 확인해요."}
            </p>
          </div>
        </div>

        {prepFeedback && (
          <p className="topic-feedback" role="status" style={{ marginBottom: "12px" }}>
            {prepFeedback}
          </p>
        )}

        {showAddConcept && (
          <div className="v36-card ws-inline-edit-box" style={{ marginBottom: "14px" }}>
            <h3>이 강의자료에 개념 직접 추가</h3>
            <div className="form-grid-two">
              <label className="ws-field">
                <span>개념 이름</span>
                <input
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="예: 은행원 알고리즘의 안전 상태"
                />
              </label>
              <label className="ws-field">
                <span>한 줄 학습 목표 (선택)</span>
                <input
                  value={newGoal}
                  onChange={(e) => setNewGoal(e.target.value)}
                  placeholder="예: 안전 상태와 불안전 상태의 차이를 설명할 수 있다."
                />
              </label>
            </div>
            <label className="ws-field">
              <span>역설명 질문 (비워두면 자동 초안 생성)</span>
              <textarea
                rows={2}
                value={newQuestion}
                onChange={(e) => setNewQuestion(e.target.value)}
                placeholder="개념 이름을 입력한 뒤 원하는 질문으로 바꿀 수 있어요."
              />
            </label>
            <div className="wizard-actions">
              <Button kind="ghost" onClick={() => setShowAddConcept(false)}>
                취소
              </Button>
              <Button
                disabled={!newTitle.trim()}
                onClick={() => void handleAddConcept()}
              >
                개념 추가하기
              </Button>
            </div>
          </div>
        )}

        {concepts.length > 0 ? (
          <>
          <ol className="v41-roadmap-timeline">
            {concepts.map((concept, idx) => {
              const isMastered = passed.has(
                concept.id,
              );
              const needsReview = reviews.some(
                (r) =>
                  r.conceptId === concept.id &&
                  (r.reasonKind === "MISCONCEPTION" ||
                    r.reasonKind === "MISSING_CORE"),
              );
              const prior = state.sessions.find(session => session.origin !== "sample"
                && session.materialId === material.id && session.conceptId === concept.id);
              const isRecommended = recommendedConcept?.id === concept.id;
              const contract = contractsByConcept[concept.id];
              const isEditing = editingConceptId === concept.id;
              const orderLabel = String(
                concept.recommendedOrder ?? idx + 1,
              ).padStart(2, "0");

              return (
                <li
                  key={concept.id}
                  className={`v41-roadmap-node ${
                    isMastered
                      ? "completed"
                      : isRecommended
                        ? "recommended"
                        : "upcoming"
                  }`}
                >
                  <div className="v41-roadmap-rail" aria-hidden="true">
                    <span className="v41-roadmap-step-badge">
                      {isMastered ? <Icon name="check" size={16} /> : orderLabel}
                    </span>
                    <span className="v41-roadmap-connector" />
                  </div>

                  <div className={`v4-roadmap-card ${!LEGACY_OLLAMA && selected?.id === concept.id ? "studio-selected" : ""}`}>
                  <div className="v4-roadmap-card-main">
                    <div className="v4-roadmap-body">
                      <div className="v4-roadmap-badges">
                        {LEGACY_OLLAMA && concept.sourcePages &&
                          concept.sourcePages.length > 0 && (
                            <Badge tone="slate">
                              원문 {concept.sourcePages.map((p) => `${p}쪽`).join("·")}
                            </Badge>
                          )}
                        <Badge
                          tone={
                            isMastered
                              ? "green"
                              : needsReview
                                ? "amber"
                                : "slate"
                          }
                          icon={
                            isMastered
                              ? "check"
                              : needsReview
                                ? "alert"
                                : undefined
                          }
                        >
                          {isMastered
                            ? "응용 통과"
                            : needsReview
                              ? "복습 필요"
                              : prior ? "학습 기록 있음" : "학습 전"}
                        </Badge>
                        {concepts.length > 1 && isRecommended && !isMastered && (
                          <Badge tone="violet">추천 순서</Badge>
                        )}
                        {LEGACY_OLLAMA && (aiMode === "local_ai" ? (
                          <Badge tone={contract ? "teal" : "slate"}>
                            {contract
                              ? contract.trustLevel === "user_reviewed_material"
                                ? `내 검토 기준 · v${contract.version}`
                                : "AI 진단 준비됨"
                              : "설명 시작 시 자동 준비"}
                          </Badge>
                        ) : (
                          <Badge tone="slate">자기점검 모드</Badge>
                        ))}
                      </div>

                      <h3>{LEGACY_OLLAMA ? concept.title : (
                        <label className="studio-choice">
                          <input type="radio" name="study-concept" value={concept.id}
                            checked={selected?.id === concept.id}
                            onChange={() => setChosenId(concept.id)} />
                          {concept.title}
                        </label>
                      )}</h3>
                      <p className="v4-roadmap-goal">
                        {concept.learningGoal ?? concept.description}
                      </p>

                      {/* Spoiler-protected collapsible inspection & editing */}
                      {LEGACY_OLLAMA && <details className="v4-roadmap-details">
                        <summary>
                          질문 · 평가 기준 확인 및 수정 (스포일러 주의)
                        </summary>
                        <div className="v4-roadmap-details-body">
                          <p className="v4-spoiler-warn">
                            <Icon name="info" size={14} /> 평가 기준을 먼저 읽으면
                            독립 역설명 연습 효과가 줄어들 수 있어요.
                          </p>
                          {isEditing ? (
                            <div className="ws-inline-edit-box compact">
                              <label className="ws-field">
                                <span>개념 이름</span>
                                <input
                                  value={editConceptTitle}
                                  onChange={(e) =>
                                    setEditConceptTitle(e.target.value)
                                  }
                                />
                              </label>
                              <label className="ws-field">
                                <span>역설명 질문</span>
                                <textarea
                                  rows={2}
                                  value={editConceptQuestion}
                                  onChange={(e) =>
                                    setEditConceptQuestion(e.target.value)
                                  }
                                />
                              </label>
                              <div className="wizard-actions">
                                <Button
                                  kind="ghost"
                                  onClick={() => setEditingConceptId(null)}
                                >
                                  취소
                                </Button>
                                <Button
                                  onClick={() =>
                                    void handleSaveConceptEdit(concept.id)
                                  }
                                >
                                  저장
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <>
                              <div className="v4-detail-question-preview">
                                <strong>역설명 질문</strong>
                                <p>
                                  {contract?.questionText ??
                                    concept.explainQuestion}
                                </p>
                              </div>
                              {contract ? (
                                <div className="v4-detail-criteria-preview">
                                  <div className="v4-detail-criteria-head">
                                    <strong>
                                      {contract.trustLevel ===
                                      "user_reviewed_material"
                                        ? `내가 검토한 기준 (v${contract.version})`
                                        : `PDF 원문 기반 AI 생성 기준 (v${contract.version})`}
                                    </strong>
                                  </div>
                                  <ul>
                                    {contract.criteria.map((cr) => (
                                      <li key={cr.id}>
                                        <span>
                                          <strong>{cr.keyword}</strong>{" "}
                                          {cr.required ? "(필수)" : ""} —{" "}
                                          {cr.description}
                                        </span>
                                        {cr.sourceQuote && (
                                          <small>
                                            {cr.groundingKind
                                              ? `${GROUNDING_KIND_META[cr.groundingKind].label}: `
                                              : "관련 근거: "}
                                            {cr.groundingKind === "ai_summary"
                                              ? cr.sourceQuote
                                              : `“${cr.sourceQuote}”`}
                                          </small>
                                        )}
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              ) : (
                                aiMode === "local_ai" && (
                                  <Button
                                    kind="secondary"
                                    disabled={preparingConceptId !== null}
                                    onClick={() =>
                                      void handlePrepareConceptNow(concept)
                                    }
                                  >
                                    {preparingConceptId === concept.id
                                      ? "AI 평가 기준 준비 중..."
                                      : "지금 평가 기준 미리 준비하기"}
                                  </Button>
                                )
                              )}
                              <div className="v4-detail-edit-row">
                                <Button
                                  kind="ghost"
                                  onClick={() => {
                                    setEditingConceptId(concept.id);
                                    setEditConceptTitle(concept.title);
                                    setEditConceptQuestion(
                                      concept.explainQuestion ?? "",
                                    );
                                  }}
                                >
                                  <Icon name="edit" size={14} /> 개념·질문 수정
                                </Button>
                              </div>
                            </>
                          )}
                        </div>
                      </details>}
                    </div>
                  </div>

                  {LEGACY_OLLAMA && <div className="v4-roadmap-cta">
                    <Button
                      kind={isRecommended && !isMastered ? "primary" : "secondary"}
                      onClick={() => handleStartConcept(concept)}
                    >
                      설명 시작 <Icon name="arrow" size={15} />
                    </Button>
                  </div>}
                  </div>
                </li>
              );
            })}
          </ol>
          {!LEGACY_OLLAMA && selected && (
            <div className="studio-start">
              <span>선택한 주제 · <strong>{selected.title}</strong>
                {!!selected.sourcePages?.length && <small>연결된 원문 · {selected.sourcePages.map(p => p + "쪽").join(" · ")}</small>}
              </span>
              <Button ariaLabel="선택한 개념 학습 시작 · 바로 설명 시작" onClick={() => handleStartConcept(selected)}>
                선택한 개념 학습 시작 <Icon name="arrow" size={16} />
              </Button>
            </div>
          )}
          </>
        ) : (
          <Empty
            title="아직 생성된 개념이 없어요"
            detail="개념 추가로 직접 역설명 주제를 만들거나 같은 자료를 다시 등록해 보세요."
            action={<Button onClick={() => navigate("/learn")}>자료 다시 선택</Button>}
          />
        )}
      </section>
    </div>
  );
}
