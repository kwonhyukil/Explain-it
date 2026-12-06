import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { useAppContext } from "../appContext";
import { Icon } from "../components/Icon";
import { Badge, Button, formatDate, Heading } from "../components/UiPrimitives";
import { progressFor } from "../features/analytics";
import { buildReviewRecommendations } from "../features/review";
import { MaterialManager } from "../features/workspace/MaterialManager";
import { StudyPlanManager } from "../features/workspace/StudyPlanManager";
import {
  buildTemplateQuestionDraft,
  getAllConcepts,
  getAllSubjects,
  getConceptEvaluationCapability,
  getSubjectDeleteImpact,
  isDbDemoConcept,
  workspaceService,
  type SubjectDeleteImpact,
} from "../services/workspaceService";
import type {
  EvaluationCapability,
  LearningConcept,
  LearningMaterial,
  QuestionType,
  ScenarioId,
} from "../types";

const CAPABILITY_LABEL: Record<
  EvaluationCapability,
  { text: string; tone: string }
> = {
  live_and_demo: { text: "실제 AI · 시연 지원", tone: "green" },
  demo_only: { text: "시연 체험 지원", tone: "violet" },
  curated_self_check: { text: "자기점검 · 공식 참고", tone: "teal" },
  user_self_check: { text: "내 개념 · 자기점검", tone: "slate" },
};

const DB_SCENARIO_MAP: Record<string, ScenarioId> = {
  acid: "misconception",
  isolation: "hold",
  rollback: "missing",
  index: "weak_concept",
};

type WorkspaceTab = "subjects" | "materials" | "plans";

export default function WorkspacePage() {
  const { state, workspace, refreshWorkspace, start } = useAppContext();
  const [searchParams, setSearchParams] = useSearchParams();

  const tabParam = searchParams.get("tab");
  const initialTab: WorkspaceTab =
    tabParam === "materials" || tabParam === "plans" ? tabParam : "subjects";
  const [tab, setTab] = useState<WorkspaceTab>(initialTab);

  const subjects = getAllSubjects(workspace);
  const allConcepts = getAllConcepts(workspace);
  const subjectParam = searchParams.get("subject");
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(
    subjectParam && subjects.some((s) => s.id === subjectParam)
      ? subjectParam
      : subjects[0]?.id ?? "db",
  );

  // Subject create / edit / delete states
  const [showCreateSubject, setShowCreateSubject] = useState(false);
  const [newSubjName, setNewSubjName] = useState("");
  const [newSubjDesc, setNewSubjDesc] = useState("");
  const [newSubjAccent, setNewSubjAccent] = useState("violet");
  const [editingSubjectId, setEditingSubjectId] = useState<string | null>(null);
  const [editSubjName, setEditSubjName] = useState("");
  const [editSubjDesc, setEditSubjDesc] = useState("");
  const [deleteImpact, setDeleteImpact] = useState<SubjectDeleteImpact | null>(
    null,
  );

  // Concept create / edit states
  const [showCreateConcept, setShowCreateConcept] = useState(false);
  const [newConceptUnit, setNewConceptUnit] = useState("");
  const [newConceptTitle, setNewConceptTitle] = useState("");
  const [newConceptDesc, setNewConceptDesc] = useState("");
  const [newConceptQType, setNewConceptQType] =
    useState<QuestionType>("definition");
  const [newConceptQuestion, setNewConceptQuestion] = useState("");
  const [editingConceptId, setEditingConceptId] = useState<string | null>(null);
  const [editConceptTitle, setEditConceptTitle] = useState("");
  const [editConceptQuestion, setEditConceptQuestion] = useState("");
  const [editCriteriaDraft, setEditCriteriaDraft] = useState<
    { id?: string; title: string; description: string; required: boolean }[]
  >([]);

  const [wsError, setWsError] = useState("");

  useEffect(() => {
    const p = searchParams.get("tab");
    if (p === "materials" || p === "plans" || p === "subjects") {
      setTab(p);
    }
    const sp = searchParams.get("subject");
    if (sp && subjects.some((s) => s.id === sp)) {
      setSelectedSubjectId(sp);
    }
  }, [searchParams]);

  const switchTab = (next: WorkspaceTab) => {
    setTab(next);
    setWsError("");
    const nextParams: Record<string, string> = {};
    if (next !== "subjects") nextParams.tab = next;
    if (selectedSubjectId) nextParams.subject = selectedSubjectId;
    setSearchParams(nextParams, { replace: true });
  };

  const progress = progressFor(state.sessions, "all", allConcepts);
  const reviews = buildReviewRecommendations(state.sessions, new Date(), "all");
  const activeSubject =
    subjects.find((s) => s.id === selectedSubjectId) ?? subjects[0];
  const subjectConcepts = allConcepts.filter(
    (c) => c.subjectId === activeSubject.id,
  );
  const subjectUnits = [
    ...new Set(subjectConcepts.map((c) => c.unit ?? "핵심 단원")),
  ];

  const handleStartConcept = (
    concept: LearningConcept,
    material?: LearningMaterial,
  ) => {
    const isDb = isDbDemoConcept(concept.id);
    const scenarioId: ScenarioId = isDb
      ? DB_SCENARIO_MAP[concept.id] ?? "misconception"
      : "misconception";
    const linkedMat =
      material ??
      workspace.materials.find(
        (m) =>
          concept.linkedMaterialIds?.includes(m.id) ||
          m.linkedConceptIds.includes(concept.id),
      );
    void start(
      scenarioId,
      concept.id,
      isDb ? "guided" : "free",
      "deep",
      undefined,
      undefined,
      {
        subjectId: concept.subjectId,
        subjectTitleSnapshot: concept.course,
        conceptTitleSnapshot: concept.title,
        materialId: linkedMat?.id,
        materialTitleSnapshot: linkedMat?.title,
        customQuestionText: concept.explainQuestion,
        customTransferQuestionText: concept.transferQuestion,
        sessionEvaluationMode: isDb ? "demo_scenario" : "self_check",
      },
    );
  };

  const handleCreateSubject = () => {
    setWsError("");
    try {
      const { subject } = workspaceService.createSubject({
        name: newSubjName,
        description: newSubjDesc,
        accent: newSubjAccent,
      });
      setNewSubjName("");
      setNewSubjDesc("");
      setShowCreateSubject(false);
      setSelectedSubjectId(subject.id);
      refreshWorkspace();
    } catch (err) {
      setWsError(err instanceof Error ? err.message : "과목 생성 실패");
    }
  };

  const handleUpdateSubject = () => {
    if (!editingSubjectId) return;
    setWsError("");
    try {
      workspaceService.updateSubject(editingSubjectId, {
        name: editSubjName,
        description: editSubjDesc,
      });
      setEditingSubjectId(null);
      refreshWorkspace();
    } catch (err) {
      setWsError(err instanceof Error ? err.message : "과목 수정 실패");
    }
  };

  const handleConfirmDeleteSubject = async () => {
    if (!deleteImpact || !deleteImpact.canDelete) return;
    setWsError("");
    try {
      await workspaceService.deleteSubject(deleteImpact.subjectId);
      setDeleteImpact(null);
      setSelectedSubjectId("db");
      refreshWorkspace();
    } catch (err) {
      setWsError(err instanceof Error ? err.message : "과목 삭제 실패");
    }
  };

  const handleCreateConcept = () => {
    setWsError("");
    try {
      workspaceService.createConcept({
        subjectId: activeSubject.id,
        unit: newConceptUnit || "사용자 등록 단원",
        title: newConceptTitle,
        description: newConceptDesc,
        questionType: newConceptQType,
        explainQuestion:
          newConceptQuestion.trim() ||
          buildTemplateQuestionDraft(newConceptTitle, newConceptQType),
      });
      setNewConceptTitle("");
      setNewConceptUnit("");
      setNewConceptDesc("");
      setNewConceptQuestion("");
      setShowCreateConcept(false);
      refreshWorkspace();
    } catch (err) {
      setWsError(err instanceof Error ? err.message : "개념 추가 실패");
    }
  };

  const handleUpdateConcept = () => {
    if (!editingConceptId) return;
    setWsError("");
    try {
      workspaceService.updateConcept(editingConceptId, {
        title: editConceptTitle,
        explainQuestion: editConceptQuestion,
      });
      const existingCustomQ = workspace.customQuestions.find(
        (q) =>
          q.conceptId === editingConceptId && q.scope === "full_explanation",
      );
      const validCriteria = editCriteriaDraft.filter((c) => c.title.trim());
      if (existingCustomQ) {
        workspaceService.updateCustomQuestion(existingCustomQ.id, {
          question: editConceptQuestion,
          criteria: validCriteria.length > 0 ? validCriteria : undefined,
        });
      } else if (editConceptQuestion.trim() || validCriteria.length > 0) {
        workspaceService.createCustomQuestion({
          conceptId: editingConceptId,
          scope: "full_explanation",
          question: editConceptQuestion.trim() || editConceptTitle,
          criteria: validCriteria,
        });
      }
      setEditingConceptId(null);
      setEditCriteriaDraft([]);
      refreshWorkspace();
    } catch (err) {
      setWsError(err instanceof Error ? err.message : "개념 수정 실패");
    }
  };

  return (
    <div className="workspace-page">
      <Heading
        eyebrow="개인 학습 공간"
        title="나의 학습 공간"
        detail="과목·강의자료·학습 단원·개념과 개인 학습 계획을 한곳에서 관리하고 바로 역설명 학습을 시작할 수 있어요."
        action={
          tab === "subjects" ? (
            <Button
              onClick={() => {
                setShowCreateSubject((prev) => !prev);
                setWsError("");
              }}
            >
              <Icon name="plus" size={16} /> 새 과목 추가
            </Button>
          ) : undefined
        }
      />

      <div className="learn-tabs" role="tablist" aria-label="나의 학습 공간 탭">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "subjects"}
          className={tab === "subjects" ? "active" : ""}
          onClick={() => switchTab("subjects")}
        >
          <Icon name="workspace" size={16} /> 내 과목 ({subjects.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "materials"}
          className={tab === "materials" ? "active" : ""}
          onClick={() => switchTab("materials")}
        >
          <Icon name="fileText" size={16} /> 자료 등록 · 관리 (
          {workspace.materials.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "plans"}
          className={tab === "plans" ? "active" : ""}
          onClick={() => switchTab("plans")}
        >
          <Icon name="calendar" size={16} /> 학습 계획 (
          {workspace.studyPlans.length})
        </button>
      </div>

      {wsError && (
        <div className="global-error" role="alert">
          <Icon name="alert" size={16} /> {wsError}
        </div>
      )}

      {tab === "materials" ? (
        <MaterialManager
          workspace={workspace}
          defaultSubjectId={activeSubject.id}
          onRefresh={refreshWorkspace}
          onStartConcept={handleStartConcept}
        />
      ) : tab === "plans" ? (
        <StudyPlanManager
          workspace={workspace}
          sessions={state.sessions}
          defaultSubjectId={activeSubject.id}
          onRefresh={refreshWorkspace}
          onStartConcept={(concept) => handleStartConcept(concept)}
        />
      ) : (
        <div className="workspace-stack">
          {showCreateSubject && (
            <section className="surface ws-form-card" aria-label="새 과목 생성">
              <div className="surface-head">
                <div>
                  <span className="eyebrow">과목 추가</span>
                  <h2>새 과목 만들기</h2>
                </div>
              </div>
              <div className="form-grid-two">
                <label className="ws-field">
                  <span>과목명</span>
                  <input
                    value={newSubjName}
                    onChange={(e) => setNewSubjName(e.target.value)}
                    placeholder="예: 운영체제, 네트워크, 머신러닝"
                  />
                </label>
                <label className="ws-field">
                  <span>강조 색상</span>
                  <select
                    value={newSubjAccent}
                    onChange={(e) => setNewSubjAccent(e.target.value)}
                  >
                    <option value="violet">보라 (기본)</option>
                    <option value="teal">청록</option>
                    <option value="blue">파랑</option>
                    <option value="amber">호박</option>
                  </select>
                </label>
              </div>
              <label className="ws-field">
                <span>과목 설명 (선택)</span>
                <input
                  value={newSubjDesc}
                  onChange={(e) => setNewSubjDesc(e.target.value)}
                  placeholder="이 과목에서 집중 학습할 주제를 짧게 적어 보세요."
                />
              </label>
              <div className="wizard-actions">
                <Button
                  kind="ghost"
                  onClick={() => setShowCreateSubject(false)}
                >
                  취소
                </Button>
                <Button onClick={handleCreateSubject}>과목 생성</Button>
              </div>
            </section>
          )}

          <div className="subject-card-grid" aria-label="등록된 과목 목록">
            {subjects.map((subj) => {
              const conceptsInSubj = allConcepts.filter(
                (c) => c.subjectId === subj.id,
              );
              const conceptIds = new Set(conceptsInSubj.map((c) => c.id));
              const materialsCount = workspace.materials.filter(
                (m) => m.subjectId === subj.id,
              ).length;
              const subjProgress = progress.filter((p) =>
                conceptIds.has(p.conceptId),
              );
              const studiedCount = subjProgress.filter(
                (p) => p.attempts > 0,
              ).length;
              const dueReviewsCount = reviews.filter(
                (r) => conceptIds.has(r.conceptId) && r.isDue,
              ).length;
              const lastStudyAt = subjProgress
                .map((p) => p.lastAt)
                .filter((v): v is string => Boolean(v))
                .sort((a, b) => b.localeCompare(a))[0];

              const selected = activeSubject.id === subj.id;
              return (
                <button
                  key={subj.id}
                  type="button"
                  aria-pressed={selected}
                  className={`subject-card ${selected ? "selected" : ""}`}
                  onClick={() => setSelectedSubjectId(subj.id)}
                >
                  <div className="subject-card-top">
                    <span className={`concept-icon ${subj.accent}`}>
                      {subj.name.slice(0, 2)}
                    </span>
                    <Badge tone={studiedCount > 0 ? "teal" : "slate"}>
                      {studiedCount > 0
                        ? `학습 기록 ${studiedCount}/${conceptsInSubj.length}`
                        : "학습 기록 없음"}
                    </Badge>
                  </div>
                  <strong>{subj.name}</strong>
                  <div className="subject-card-stats">
                    <span>자료 {materialsCount}개</span>
                    <span>·</span>
                    <span>개념 {conceptsInSubj.length}개</span>
                    <span>·</span>
                    <span>복습 {dueReviewsCount}개</span>
                  </div>
                  <small className="subject-last-at">
                    {lastStudyAt
                      ? `마지막 학습: ${formatDate(lastStudyAt)}`
                      : "아직 학습 기록이 없어요"}
                  </small>
                </button>
              );
            })}
          </div>

          {activeSubject && (
            <section
              className="surface subject-detail-panel"
              aria-label={`${activeSubject.name} 상세 관리`}
            >
              <div className="surface-head subject-detail-head">
                <div>
                  <span className="eyebrow">
                    선택한 과목 ·{" "}
                    {activeSubject.isBuiltIn ? "기본 제공 과목" : "내 과목"}
                  </span>
                  <h2>{activeSubject.name}</h2>
                  <p className="subject-detail-desc">
                    {activeSubject.description}
                  </p>
                </div>
                <div className="subject-detail-actions">
                  <Button
                    kind="secondary"
                    onClick={() => switchTab("materials")}
                  >
                    <Icon name="upload" size={15} /> 자료 등록
                  </Button>
                  <Button
                    kind="secondary"
                    onClick={() => {
                      setShowCreateConcept((prev) => !prev);
                      setWsError("");
                    }}
                  >
                    <Icon name="plus" size={15} /> 개념 추가
                  </Button>
                  <Button
                    kind="ghost"
                    onClick={() => {
                      setEditingSubjectId(activeSubject.id);
                      setEditSubjName(activeSubject.name);
                      setEditSubjDesc(activeSubject.description);
                    }}
                  >
                    <Icon name="edit" size={14} /> 과목 수정
                  </Button>
                  {!activeSubject.isBuiltIn && (
                    <Button
                      kind="ghost"
                      onClick={() =>
                        setDeleteImpact(
                          getSubjectDeleteImpact(
                            activeSubject.id,
                            workspace,
                            state.sessions,
                          ),
                        )
                      }
                    >
                      <Icon name="trash" size={14} /> 삭제
                    </Button>
                  )}
                </div>
              </div>

              {editingSubjectId === activeSubject.id && (
                <div className="ws-inline-edit-box">
                  <div className="form-grid-two">
                    <label className="ws-field">
                      <span>과목 이름 수정</span>
                      <input
                        value={editSubjName}
                        onChange={(e) => setEditSubjName(e.target.value)}
                      />
                    </label>
                    <label className="ws-field">
                      <span>과목 설명 수정</span>
                      <input
                        value={editSubjDesc}
                        onChange={(e) => setEditSubjDesc(e.target.value)}
                      />
                    </label>
                  </div>
                  <div className="wizard-actions">
                    <Button
                      kind="ghost"
                      onClick={() => setEditingSubjectId(null)}
                    >
                      취소
                    </Button>
                    <Button onClick={handleUpdateSubject}>변경 저장</Button>
                  </div>
                </div>
              )}

              {deleteImpact && (
                <div className="pre-submit-warning" role="alertdialog" aria-label="과목 삭제 영향 확인">
                  <Icon name="alert" size={18} />
                  <div>
                    <strong>
                      ‘{deleteImpact.subjectName}’ 과목을 정말 삭제할까요?
                    </strong>
                    <p>
                      연결된 자료 {deleteImpact.materialCount}개, 개념{" "}
                      {deleteImpact.conceptCount}개, 학습 계획{" "}
                      {deleteImpact.studyPlanCount}개가 함께 삭제됩니다. 기존
                      학습 기록({deleteImpact.sessionCount}건)은 기록 손실을
                      막기 위해 개념 이름 스냅샷과 함께 학습 기록 화면에 보관됩니다.
                    </p>
                  </div>
                  <div className="inline-confirm">
                    <Button
                      kind="danger"
                      onClick={() => void handleConfirmDeleteSubject()}
                    >
                      확인 후 삭제
                    </Button>
                    <Button
                      kind="ghost"
                      onClick={() => setDeleteImpact(null)}
                    >
                      취소
                    </Button>
                  </div>
                </div>
              )}

              {showCreateConcept && (
                <div className="ws-inline-edit-box" aria-label="새 학습 개념 추가">
                  <h3>‘{activeSubject.name}’에 새 학습 개념 추가</h3>
                  <div className="form-grid-two">
                    <label className="ws-field">
                      <span>학습 단원</span>
                      <input
                        value={newConceptUnit}
                        onChange={(e) => setNewConceptUnit(e.target.value)}
                        placeholder="예: 3주차 · 그래프 실행"
                      />
                    </label>
                    <label className="ws-field">
                      <span>개념 이름</span>
                      <input
                        value={newConceptTitle}
                        onChange={(e) => {
                          setNewConceptTitle(e.target.value);
                          if (!newConceptQuestion.trim() && e.target.value.trim()) {
                            // Keep draft editable without overwriting user edits
                          }
                        }}
                        placeholder="예: 캐시 일관성 프로토콜"
                      />
                    </label>
                  </div>
                  <div className="form-grid-two">
                    <label className="ws-field">
                      <span>간단 설명 (선택)</span>
                      <input
                        value={newConceptDesc}
                        onChange={(e) => setNewConceptDesc(e.target.value)}
                        placeholder="이 개념의 핵심 주제를 한 줄로 요약하세요."
                      />
                    </label>
                    <label className="ws-field">
                      <span>질문 유형 템플릿 (AI 생성 아님)</span>
                      <select
                        value={newConceptQType}
                        onChange={(e) => {
                          const nextT = e.target.value as QuestionType;
                          setNewConceptQType(nextT);
                          if (newConceptTitle.trim()) {
                            setNewConceptQuestion(
                              buildTemplateQuestionDraft(newConceptTitle, nextT),
                            );
                          }
                        }}
                      >
                        <option value="definition">개념 정의</option>
                        <option value="mechanism">작동 원리</option>
                        <option value="comparison">개념 비교</option>
                        <option value="rationale">사용 이유</option>
                        <option value="execution_order">실행 순서</option>
                        <option value="real_case">실제 사례</option>
                        <option value="misconception_check">오개념 확인</option>
                        <option value="transfer">새로운 상황 응용</option>
                      </select>
                    </label>
                  </div>
                  <label className="ws-field">
                    <span>자기설명 질문 초안 (비우면 템플릿 자동 적용 · 직접 수정 가능)</span>
                    <textarea
                      rows={2}
                      value={newConceptQuestion}
                      onChange={(e) => setNewConceptQuestion(e.target.value)}
                      placeholder={
                        newConceptTitle.trim()
                          ? buildTemplateQuestionDraft(
                              newConceptTitle,
                              newConceptQType,
                            )
                          : "개념 이름을 입력하면 템플릿 질문 초안이 준비됩니다."
                      }
                    />
                  </label>
                  <div className="wizard-actions">
                    <Button
                      kind="ghost"
                      onClick={() => setShowCreateConcept(false)}
                    >
                      취소
                    </Button>
                    <Button
                      disabled={!newConceptTitle.trim()}
                      onClick={handleCreateConcept}
                    >
                      개념 추가
                    </Button>
                  </div>
                </div>
              )}

              {subjectUnits.length > 0 ? (
                subjectUnits.map((unit) => (
                  <div className="ws-unit-block" key={unit}>
                    <div className="unit-label">
                      {activeSubject.name} › {unit}
                    </div>
                    <div className="ws-concept-list">
                      {subjectConcepts
                        .filter((c) => (c.unit ?? "핵심 단원") === unit)
                        .map((c) => {
                          const p = progress.find(
                            (item) => item.conceptId === c.id,
                          );
                          const cap = getConceptEvaluationCapability(
                            c.id,
                            workspace,
                          );
                          const capMeta = CAPABILITY_LABEL[cap];
                          const isEditing = editingConceptId === c.id;
                          return (
                            <div className="ws-concept-row" key={c.id}>
                              <div className="ws-concept-main">
                                <div className="review-rec-head">
                                  <strong>{c.title}</strong>
                                  <Badge tone={capMeta.tone}>
                                    {capMeta.text}
                                  </Badge>
                                  <Badge
                                    tone={
                                      p?.status === "응용 통과"
                                        ? "green"
                                        : p?.status === "교정 필요"
                                          ? "amber"
                                          : "slate"
                                    }
                                  >
                                    {p?.status ?? "미시작"}
                                  </Badge>
                                </div>
                                <p>{c.description}</p>
                                {isEditing && (
                                  <div className="ws-inline-edit-box compact">
                                    <label className="ws-field">
                                      <span>개념 이름</span>
                                      <input
                                        value={editConceptTitle}
                                        onChange={(e) =>
                                          setEditConceptTitle(e.target.value)
                                        }
                                        aria-label="개념 이름 수정"
                                      />
                                    </label>
                                    <label className="ws-field">
                                      <span>자기설명 질문</span>
                                      <textarea
                                        rows={2}
                                        value={editConceptQuestion}
                                        onChange={(e) =>
                                          setEditConceptQuestion(e.target.value)
                                        }
                                        aria-label="개념 질문 수정"
                                      />
                                    </label>
                                    <div className="ws-field">
                                      <span>
                                        질문별 자기점검 기준 (직접 수정 가능 · AI
                                        생성 아님)
                                      </span>
                                      {editCriteriaDraft.map((crit, idx) => (
                                        <div
                                          className="inline-add-row"
                                          key={crit.id ?? idx}
                                        >
                                          <input
                                            value={crit.title}
                                            aria-label={`자기점검 기준 ${idx + 1}`}
                                            placeholder="점검 기준 제목"
                                            onChange={(e) =>
                                              setEditCriteriaDraft((prev) =>
                                                prev.map((item, i) =>
                                                  i === idx
                                                    ? {
                                                        ...item,
                                                        title: e.target.value,
                                                        description:
                                                          e.target.value,
                                                      }
                                                    : item,
                                                ),
                                              )
                                            }
                                          />
                                          <label className="ws-inline-number">
                                            <input
                                              type="checkbox"
                                              checked={crit.required}
                                              onChange={(e) =>
                                                setEditCriteriaDraft((prev) =>
                                                  prev.map((item, i) =>
                                                    i === idx
                                                      ? {
                                                          ...item,
                                                          required:
                                                            e.target.checked,
                                                        }
                                                      : item,
                                                  ),
                                                )
                                              }
                                            />
                                            <span>필수</span>
                                          </label>
                                        </div>
                                      ))}
                                      <Button
                                        kind="ghost"
                                        onClick={() =>
                                          setEditCriteriaDraft((prev) => [
                                            ...prev,
                                            {
                                              title: "",
                                              description: "",
                                              required: true,
                                            },
                                          ])
                                        }
                                      >
                                        <Icon name="plus" size={14} /> 자기점검
                                        기준 항목 추가
                                      </Button>
                                    </div>
                                    <div className="wizard-actions">
                                      <Button
                                        kind="ghost"
                                        onClick={() => {
                                          setEditingConceptId(null);
                                          setEditCriteriaDraft([]);
                                        }}
                                      >
                                        취소
                                      </Button>
                                      <Button onClick={handleUpdateConcept}>
                                        저장
                                      </Button>
                                    </div>
                                  </div>
                                )}
                              </div>
                              <div className="ws-concept-actions">
                                <Button
                                  kind="secondary"
                                  onClick={() => handleStartConcept(c)}
                                >
                                  학습 시작 <Icon name="arrow" size={14} />
                                </Button>
                                {!c.isBuiltIn && (
                                  <>
                                    <Button
                                      kind="ghost"
                                      onClick={() => {
                                        setEditingConceptId(c.id);
                                        setEditConceptTitle(c.title);
                                        setEditConceptQuestion(
                                          c.explainQuestion ?? "",
                                        );
                                        const cq = workspace.customQuestions.find(
                                          (q) =>
                                            q.conceptId === c.id &&
                                            q.scope === "full_explanation",
                                        );
                                        setEditCriteriaDraft(
                                          cq?.selfCheckCriteria?.map((sc) => ({
                                            id: sc.id,
                                            title: sc.title,
                                            description: sc.description,
                                            required: sc.required,
                                          })) ?? [],
                                        );
                                      }}
                                    >
                                      수정
                                    </Button>
                                    <Button
                                      kind="ghost"
                                      onClick={() => {
                                        workspaceService.deleteConcept(c.id);
                                        refreshWorkspace();
                                      }}
                                    >
                                      삭제
                                    </Button>
                                  </>
                                )}
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  </div>
                ))
              ) : (
                <p className="review-empty-inline">
                  이 과목에 등록된 개념이 아직 없습니다. ‘자료 등록’으로 PDF나
                  텍스트에서 후보를 찾거나 ‘개념 추가’로 직접 등록해 보세요.
                </p>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
