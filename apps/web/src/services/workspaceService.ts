import { concepts as dbConcepts } from "../data/catalog";
import {
  defaultSubjects,
  expandedConcepts,
  expandedQuestions,
  getCuratedConceptSpec,
} from "../data/expandedContent";
import { isLiveConceptSupported } from "../data/liveRubrics";
import { generateStableId } from "../infrastructure/id";
import {
  assertWorkspaceWriteSafe,
  withWorkspaceLock,
} from "../infrastructure/crossTabLock";
import { deleteMaterialChunks } from "../infrastructure/materialStore";
import type {
  EvaluationCapability,
  LearningConcept,
  LearningMaterial,
  LearningQuestion,
  LearningSession,
  MaterialPersistenceStatus,
  Phase,
  QuestionType,
  RubricScope,
  SelfCheckCriterion,
  StudyPlan,
  Subject,
  WorkspaceState,
} from "../types";

const WORKSPACE_KEY = "explain-it-workspace-v1";
const WORKSPACE_BACKUP_KEY = "explain-it-workspace-v1-backup";

export function initialWorkspaceState(): WorkspaceState {
  return {
    version: 1,
    customSubjects: [],
    editedSubjectOverrides: {},
    customConcepts: [],
    editedConceptOverrides: {},
    deletedConceptIds: [],
    materials: [],
    customQuestions: [],
    studyPlans: [],
  };
}

function parseWorkspace(raw: string | null): WorkspaceState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<WorkspaceState>;
    if (parsed.version !== 1) return null;
    if (!Array.isArray(parsed.customSubjects)) return null;
    if (!Array.isArray(parsed.customConcepts)) return null;
    if (!Array.isArray(parsed.materials)) return null;
    if (!Array.isArray(parsed.studyPlans)) return null;
    return {
      version: 1,
      customSubjects: parsed.customSubjects,
      editedSubjectOverrides: parsed.editedSubjectOverrides ?? {},
      customConcepts: parsed.customConcepts,
      editedConceptOverrides: parsed.editedConceptOverrides ?? {},
      deletedConceptIds: Array.isArray(parsed.deletedConceptIds)
        ? parsed.deletedConceptIds
        : [],
      materials: parsed.materials,
      customQuestions: Array.isArray(parsed.customQuestions)
        ? parsed.customQuestions
        : [],
      studyPlans: parsed.studyPlans,
    };
  } catch {
    return null;
  }
}

export function readWorkspaceState(): WorkspaceState {
  try {
    const primary = parseWorkspace(localStorage.getItem(WORKSPACE_KEY));
    if (primary) return primary;
    const backup = parseWorkspace(localStorage.getItem(WORKSPACE_BACKUP_KEY));
    return backup ?? initialWorkspaceState();
  } catch {
    return initialWorkspaceState();
  }
}

export function writeWorkspaceState(state: WorkspaceState): void {
  // FIX-03: Refuse unsafe multi-tab LocalStorage writes when Web Locks API is unavailable in a real browser.
  assertWorkspaceWriteSafe();
  const serialized = JSON.stringify(state);
  try {
    const prev = localStorage.getItem(WORKSPACE_KEY);
    if (prev && parseWorkspace(prev)) {
      try {
        localStorage.setItem(WORKSPACE_BACKUP_KEY, prev);
      } catch {
        // Best-effort backup
      }
    }
    localStorage.setItem(WORKSPACE_KEY, serialized);
  } catch {
    try {
      localStorage.removeItem(WORKSPACE_BACKUP_KEY);
      localStorage.setItem(WORKSPACE_KEY, serialized);
    } catch {
      throw new Error(
        "학습 공간 메타데이터를 브라우저에 저장하지 못했습니다. 저장 공간을 확인해 주세요.",
      );
    }
  }
}

export function clearWorkspaceState(): void {
  try {
    localStorage.removeItem(WORKSPACE_KEY);
    localStorage.removeItem(WORKSPACE_BACKUP_KEY);
  } catch {
    // Ignore
  }
}

/**
 * Generates collision-resistant UUID-backed identifiers for newly created user entities.
 * Never derives IDs from mutable names so deleted subjects/concepts never collide with newly created ones.
 */
function nextUniqueId(prefix: string, existingIds: Set<string>): string {
  let candidate = generateStableId(prefix);
  while (existingIds.has(candidate)) {
    candidate = generateStableId(prefix);
  }
  return candidate;
}

export interface BuildConceptRecordInput {
  subject: Subject;
  existingIds: Set<string>;
  customSequenceNumber: number;
  unit?: string;
  title: string;
  description?: string;
  definition?: string;
  explainQuestion?: string;
  quickQuestion?: string;
  questionType?: QuestionType;
  linkedMaterialIds?: string[];
  linkedChunkIds?: string[];
}

export function buildDefaultUserSelfCheckCriteria(
  questionId: string,
  title: string,
  scope: RubricScope = "full_explanation",
  evidenceIds: string[] = [],
  version = "USER-SC-R1",
): SelfCheckCriterion[] {
  if (scope === "quick_check") {
    return [
      {
        id: `${questionId}-SC1`,
        questionId,
        title: `'${title}' 핵심 결론 판단`,
        description: "질문이 묻는 핵심 상황의 올바른 판단을 내 말로 설명했다.",
        required: true,
        evidenceIds: [...evidenceIds],
        version,
      },
      {
        id: `${questionId}-SC2`,
        questionId,
        title: "핵심 이유 연결",
        description: "그렇게 판단한 핵심 이유를 빠뜨리지 않고 연결했다.",
        required: true,
        evidenceIds: [...evidenceIds],
        version,
      },
    ];
  }
  if (scope === "transfer") {
    return [
      {
        id: `${questionId}-SC1`,
        questionId,
        title: "새 상황의 조건 파악",
        description: "제시된 새로운 문제 상황의 제약과 핵심 쟁점을 정리했다.",
        required: true,
        evidenceIds: [...evidenceIds],
        version,
      },
      {
        id: `${questionId}-SC2`,
        questionId,
        title: `'${title}' 원리 적용`,
        description: "배운 개념을 새 상황의 해결·판단에 구체적으로 적용했다.",
        required: true,
        evidenceIds: [...evidenceIds],
        version,
      },
      {
        id: `${questionId}-SC3`,
        questionId,
        title: "주의점·근거 제시",
        description: "적용 시 발생할 수 있는 한계나 근거를 자료와 연결했다.",
        required: false,
        evidenceIds: [...evidenceIds],
        version,
      },
    ];
  }
  return [
    {
      id: `${questionId}-SC1`,
      questionId,
      title: "핵심 정의와 목적 설명",
      description: `'${title}'의 핵심 정의와 필요한 이유를 자신의 말로 설명했다.`,
      required: true,
      evidenceIds: [...evidenceIds],
      version,
    },
    {
      id: `${questionId}-SC2`,
      questionId,
      title: "작동 원리 및 이유 연결",
      description: "개념이 동작하는 원리나 조건을 빠뜨리지 않고 연결했다.",
      required: true,
      evidenceIds: [...evidenceIds],
      version,
    },
    {
      id: `${questionId}-SC3`,
      questionId,
      title: "자료 원문 근거·사례 일치",
      description: "강의자료 원문 근거 또는 구체적 사례와 모순되지 않는다.",
      required: false,
      evidenceIds: [...evidenceIds],
      version,
    },
  ];
}

export function buildUserConceptAndQuestion(input: BuildConceptRecordInput): {
  concept: LearningConcept;
  question: LearningQuestion;
} {
  const title = input.title.trim();
  if (!title) throw new Error("학습 개념 이름을 입력해 주세요.");
  const now = new Date().toISOString();
  const id = nextUniqueId("concept", input.existingIds);
  const questionId = generateStableId("q");
  const questionType = input.questionType ?? "definition";
  const explainQuestion =
    input.explainQuestion?.trim() ||
    buildTemplateQuestionDraft(title, questionType);
  const quickQuestion =
    input.quickQuestion?.trim() ||
    buildTemplateQuestionDraft(title, "real_case");

  const concept: LearningConcept = {
    id,
    code: `U${input.customSequenceNumber}`,
    title,
    subjectId: input.subject.id,
    course: input.subject.name,
    unit: input.unit?.trim() || "사용자 등록 단원",
    description:
      input.description?.trim() ||
      "사용자가 등록한 개념입니다. 자기설명과 자료 근거 확인, 자기점검을 지원합니다.",
    definition: input.definition?.trim(),
    explainQuestion,
    quickQuestion,
    accent: input.subject.accent,
    isBuiltIn: false,
    evaluationCapability: "user_self_check",
    linkedMaterialIds: input.linkedMaterialIds ?? [],
    linkedChunkIds: input.linkedChunkIds ?? [],
    createdAt: now,
    updatedAt: now,
  };

  const defaultCriteria = buildDefaultUserSelfCheckCriteria(
    questionId,
    title,
    "full_explanation",
    input.linkedChunkIds ?? [],
    "USER-SC-R1",
  );

  const question: LearningQuestion = {
    id: questionId,
    questionId,
    conceptId: id,
    questionType,
    scope: "full_explanation",
    rubricScope: "full_explanation",
    phase: "EXPLAIN",
    question: explainQuestion,
    questionText: explainQuestion,
    rubricId: `${id}-self-check`,
    rubricVersion: "USER-SELF-CHECK-R1",
    criteriaVersion: "USER-SC-R1",
    targetCriterionIds: defaultCriteria.map((c) => c.id),
    selfCheckCriteria: defaultCriteria,
    evidenceIds: input.linkedChunkIds ?? [],
    difficulty: "basic",
    questionSource: input.explainQuestion?.trim()
      ? "user_authored"
      : "template_draft",
    verificationStatus: "self_check_only",
  };

  return { concept, question };
}

export function getAllSubjects(ws: WorkspaceState = readWorkspaceState()): Subject[] {
  const builtIns = defaultSubjects.map((subj) => {
    const override = ws.editedSubjectOverrides[subj.id];
    return override
      ? {
          ...subj,
          name: override.name,
          description: override.description,
        }
      : subj;
  });
  const seen = new Set(builtIns.map((s) => s.id));
  const custom = ws.customSubjects.filter((s) => !seen.has(s.id));
  return [...builtIns, ...custom];
}

export function getSubjectById(
  subjectId: string,
  ws: WorkspaceState = readWorkspaceState(),
): Subject | undefined {
  return getAllSubjects(ws).find((s) => s.id === subjectId);
}

/**
 * v4.0 PDF-First helper: returns ONLY user-created subjects (plus any built-in subject
 * that actually owns a pre-existing user-uploaded material for backward compatibility).
 * Built-in demo subjects with zero user materials are hidden from general student views.
 */
export function getUserSubjects(ws: WorkspaceState = readWorkspaceState()): Subject[] {
  const materialSubjectIds = new Set(ws.materials.map((m) => m.subjectId));
  const legacyOwnedBuiltIns = defaultSubjects
    .filter((s) => materialSubjectIds.has(s.id))
    .map((subj) => {
      const override = ws.editedSubjectOverrides[subj.id];
      return override
        ? { ...subj, name: override.name, description: override.description }
        : subj;
    });
  const seen = new Set(legacyOwnedBuiltIns.map((s) => s.id));
  const custom = ws.customSubjects.filter((s) => !seen.has(s.id));
  return [...custom, ...legacyOwnedBuiltIns];
}

/**
 * v4.0 PDF-First helper: returns ONLY user/PDF-derived concepts (never the 32 built-in demo concepts).
 */
export function getUserConcepts(
  ws: WorkspaceState = readWorkspaceState(),
): LearningConcept[] {
  const subjectsById = new Map(getAllSubjects(ws).map((s) => [s.id, s]));
  const deletedSet = new Set(ws.deletedConceptIds);
  const builtInIds = new Set([
    ...dbConcepts.map((c) => c.id),
    ...expandedConcepts.map((c) => c.id),
  ]);
  return ws.customConcepts
    .filter((c) => !builtInIds.has(c.id) && !deletedSet.has(c.id))
    .map((c) => {
      const override = ws.editedConceptOverrides[c.id];
      const subj = c.subjectId ? subjectsById.get(c.subjectId) : undefined;
      return {
        ...c,
        ...(override ?? {}),
        course: subj?.name ?? c.course,
      };
    });
}

/**
 * Returns concepts linked to a specific uploaded material, ordered by recommended learning sequence.
 */
export function getMaterialConcepts(
  materialId: string,
  ws: WorkspaceState = readWorkspaceState(),
): LearningConcept[] {
  const mat = ws.materials.find((m) => m.id === materialId);
  const linkedSet = new Set(mat?.linkedConceptIds ?? []);
  return getUserConcepts(ws)
    .filter(
      (c) =>
        linkedSet.has(c.id) || (c.linkedMaterialIds?.includes(materialId) ?? false),
    )
    .sort((a, b) => {
      const oa = a.recommendedOrder ?? 999;
      const ob = b.recommendedOrder ?? 999;
      if (oa !== ob) return oa - ob;
      const pa = a.sourcePages?.[0] ?? 999;
      const pb = b.sourcePages?.[0] ?? 999;
      if (pa !== pb) return pa - pb;
      return (a.createdAt ?? "").localeCompare(b.createdAt ?? "");
    });
}

export function getAllConcepts(
  ws: WorkspaceState = readWorkspaceState(),
): LearningConcept[] {
  const subjectsById = new Map(getAllSubjects(ws).map((s) => [s.id, s]));
  const deletedSet = new Set(ws.deletedConceptIds);

  const builtInCombined: LearningConcept[] = [
    ...dbConcepts,
    ...expandedConcepts,
  ].map((c) => {
    const override = ws.editedConceptOverrides[c.id];
    const subj = c.subjectId ? subjectsById.get(c.subjectId) : undefined;
    return {
      ...c,
      ...(override ?? {}),
      course: subj?.name ?? c.course,
    };
  });

  const builtInIds = new Set(builtInCombined.map((c) => c.id));
  const custom = ws.customConcepts
    .filter((c) => !builtInIds.has(c.id) && !deletedSet.has(c.id))
    .map((c) => {
      const override = ws.editedConceptOverrides[c.id];
      const subj = c.subjectId ? subjectsById.get(c.subjectId) : undefined;
      return {
        ...c,
        ...(override ?? {}),
        course: subj?.name ?? c.course,
      };
    });

  return [...builtInCombined, ...custom];
}

/**
 * Resolves any concept ID safely, including user-created concepts and previously deleted concepts
 * via session snapshot metadata so historical learning records never lose referential integrity.
 */
export function resolveConcept(
  conceptId: string,
  ws: WorkspaceState = readWorkspaceState(),
  fallback?: { title?: string; course?: string; subjectId?: string },
): LearningConcept {
  const found = getAllConcepts(ws).find((c) => c.id === conceptId);
  if (found) return found;
  return {
    id: conceptId,
    code: "MY",
    title: fallback?.title ?? conceptId,
    subjectId: fallback?.subjectId,
    course: fallback?.course ?? "개인 학습",
    unit: "보관된 개념",
    description: "삭제되었거나 이전 버전에서 기록된 개념입니다.",
    accent: "slate",
    isBuiltIn: false,
    evaluationCapability: "user_self_check",
  };
}

export function getConceptEvaluationCapability(
  conceptId: string,
  ws: WorkspaceState = readWorkspaceState(),
): EvaluationCapability {
  if (isLiveConceptSupported(conceptId)) return "live_and_demo";
  if (dbConcepts.some((c) => c.id === conceptId)) return "demo_only";
  if (getCuratedConceptSpec(conceptId)) return "curated_self_check";
  const found = getAllConcepts(ws).find((c) => c.id === conceptId);
  return found?.evaluationCapability ?? "user_self_check";
}

export function isDbDemoConcept(conceptId: string): boolean {
  return dbConcepts.some((c) => c.id === conceptId);
}

export function buildTemplateQuestionDraft(
  conceptTitle: string,
  questionType: QuestionType = "definition",
): string {
  switch (questionType) {
    case "definition":
      return `'${conceptTitle}'의 핵심 정의와 왜 이 개념이 필요한지 자신의 말로 설명해 주세요.`;
    case "mechanism":
      return `'${conceptTitle}'이(가) 내부적으로 어떻게 작동하는지 단계와 원리를 중심으로 설명해 주세요.`;
    case "comparison":
      return `'${conceptTitle}'을(를) 관련된 다른 개념과 비교해 차이점과 선택 기준을 설명해 주세요.`;
    case "rationale":
      return `'${conceptTitle}'을(를) 실제 설계나 개발에서 사용하는 이유와 사용하지 않았을 때의 문제를 설명해 주세요.`;
    case "execution_order":
      return `'${conceptTitle}'의 실행 순서와 각 단계에서 상태가 어떻게 변하는지 설명해 주세요.`;
    case "real_case":
      return `'${conceptTitle}'이(가) 실제 서비스나 프로젝트에서 적용되는 구체적 사례를 들어 설명해 주세요.`;
    case "misconception_check":
      return `'${conceptTitle}'에 대해 흔히 혼동하거나 오해하기 쉬운 지점과 올바른 기준을 설명해 주세요.`;
    case "transfer":
      return `새로운 문제 상황에 '${conceptTitle}'을(를) 적용해야 한다면 어떤 판단과 근거를 제시할지 설명해 주세요.`;
  }
}

export interface SubjectDeleteImpact {
  subjectId: string;
  subjectName: string;
  canDelete: boolean;
  blockReason?: string;
  materialCount: number;
  conceptCount: number;
  sessionCount: number;
  studyPlanCount: number;
}

export function getSubjectDeleteImpact(
  subjectId: string,
  ws: WorkspaceState,
  sessions: LearningSession[],
): SubjectDeleteImpact {
  const subject = getSubjectById(subjectId, ws);
  const subjectName = subject?.name ?? subjectId;
  const materialCount = ws.materials.filter(
    (m) => m.subjectId === subjectId,
  ).length;
  const subjectConcepts = getAllConcepts(ws).filter(
    (c) => c.subjectId === subjectId,
  );
  const conceptIdSet = new Set(subjectConcepts.map((c) => c.id));
  const sessionCount = sessions.filter(
    (s) => s.origin !== "sample" && (s.subjectId === subjectId || conceptIdSet.has(s.conceptId)),
  ).length;
  const studyPlanCount = ws.studyPlans.filter(
    (p) => p.subjectId === subjectId,
  ).length;

  if (subject?.isBuiltIn) {
    return {
      subjectId,
      subjectName,
      canDelete: false,
      blockReason:
        "기본 제공 과목은 삭제할 수 없습니다. 과목 이름과 설명은 자유롭게 수정할 수 있어요.",
      materialCount,
      conceptCount: subjectConcepts.length,
      sessionCount,
      studyPlanCount,
    };
  }

  return {
    subjectId,
    subjectName,
    canDelete: Boolean(subject),
    materialCount,
    conceptCount: subjectConcepts.length,
    sessionCount,
    studyPlanCount,
  };
}

export const workspaceService = {
  getState(): WorkspaceState {
    return readWorkspaceState();
  },

  createSubject(input: {
    name: string;
    description?: string;
    accent?: string;
  }): { state: WorkspaceState; subject: Subject } {
    const trimmed = input.name.trim();
    if (!trimmed) throw new Error("과목 이름을 입력해 주세요.");
    const ws = readWorkspaceState();
    const all = getAllSubjects(ws);
    if (all.some((s) => s.name.trim().toLowerCase() === trimmed.toLowerCase())) {
      throw new Error("이미 같은 이름의 과목이 등록되어 있습니다.");
    }
    const existingIds = new Set(all.map((s) => s.id));
    const now = new Date().toISOString();
    const subject: Subject = {
      id: nextUniqueId("subj", existingIds),
      name: trimmed,
      description:
        input.description?.trim() || "사용자가 생성한 개인 학습 과목입니다.",
      accent: input.accent ?? "violet",
      isBuiltIn: false,
      createdAt: now,
      updatedAt: now,
    };
    const next: WorkspaceState = {
      ...ws,
      customSubjects: [...ws.customSubjects, subject],
    };
    writeWorkspaceState(next);
    return { state: next, subject };
  },

  updateSubject(
    subjectId: string,
    input: { name: string; description?: string },
  ): WorkspaceState {
    const trimmed = input.name.trim();
    if (!trimmed) throw new Error("과목 이름을 입력해 주세요.");
    const ws = readWorkspaceState();
    const all = getAllSubjects(ws);
    if (
      all.some(
        (s) =>
          s.id !== subjectId &&
          s.name.trim().toLowerCase() === trimmed.toLowerCase(),
      )
    ) {
      throw new Error("이미 같은 이름의 다른 과목이 존재합니다.");
    }
    const isBuiltIn = defaultSubjects.some((s) => s.id === subjectId);
    const now = new Date().toISOString();
    let next: WorkspaceState;
    if (isBuiltIn) {
      const base = defaultSubjects.find((s) => s.id === subjectId)!;
      next = {
        ...ws,
        editedSubjectOverrides: {
          ...ws.editedSubjectOverrides,
          [subjectId]: {
            name: trimmed,
            description: input.description?.trim() || base.description,
          },
        },
      };
    } else {
      next = {
        ...ws,
        customSubjects: ws.customSubjects.map((s) =>
          s.id === subjectId
            ? {
                ...s,
                name: trimmed,
                description: input.description?.trim() || s.description,
                updatedAt: now,
              }
            : s,
        ),
      };
    }
    writeWorkspaceState(next);
    return next;
  },

  async deleteSubject(subjectId: string): Promise<WorkspaceState> {
    if (defaultSubjects.some((s) => s.id === subjectId)) {
      throw new Error("기본 제공 과목은 삭제할 수 없습니다.");
    }
    const { deleteSubjectTransaction } = await import(
      "./materialOperationService"
    );
    const { state } = await deleteSubjectTransaction(subjectId);
    return state;
  },

  /** Cross-tab Web Locks serialized workspace mutation helper (FIX-03). */
  async mutateLocked<T>(
    mutator: (latest: WorkspaceState) => { next: WorkspaceState; result: T },
  ): Promise<T> {
    return withWorkspaceLock(() => {
      const latest = readWorkspaceState();
      const { next, result } = mutator(latest);
      writeWorkspaceState(next);
      return result;
    });
  },

  createConcept(input: {
    subjectId: string;
    unit?: string;
    title: string;
    description?: string;
    definition?: string;
    explainQuestion?: string;
    quickQuestion?: string;
    questionType?: QuestionType;
    linkedMaterialIds?: string[];
    linkedChunkIds?: string[];
  }): { state: WorkspaceState; concept: LearningConcept } {
    const title = input.title.trim();
    if (!title) throw new Error("학습 개념 이름을 입력해 주세요.");
    const ws = readWorkspaceState();
    const subject = getSubjectById(input.subjectId, ws);
    if (!subject) throw new Error("선택한 과목을 찾을 수 없습니다.");

    const existing = getAllConcepts(ws);
    const existingIds = new Set(existing.map((c) => c.id));
    const { concept, question: customQuestion } = buildUserConceptAndQuestion({
      subject,
      existingIds,
      customSequenceNumber: ws.customConcepts.length + 1,
      unit: input.unit,
      title,
      description: input.description,
      definition: input.definition,
      explainQuestion: input.explainQuestion,
      quickQuestion: input.quickQuestion,
      questionType: input.questionType,
      linkedMaterialIds: input.linkedMaterialIds,
      linkedChunkIds: input.linkedChunkIds,
    });

    const next: WorkspaceState = {
      ...ws,
      customConcepts: [...ws.customConcepts, concept],
      customQuestions: [...ws.customQuestions, customQuestion],
    };
    writeWorkspaceState(next);
    return { state: next, concept };
  },

  updateConcept(
    conceptId: string,
    input: Partial<
      Pick<
        LearningConcept,
        "title" | "unit" | "description" | "explainQuestion" | "quickQuestion"
      >
    >,
  ): WorkspaceState {
    const ws = readWorkspaceState();
    const trimmedTitle = input.title?.trim();
    if (input.title !== undefined && !trimmedTitle) {
      throw new Error("학습 개념 이름을 입력해 주세요.");
    }
    const now = new Date().toISOString();
    const isCustom = ws.customConcepts.some((c) => c.id === conceptId);
    let next: WorkspaceState;
    if (isCustom) {
      next = {
        ...ws,
        customConcepts: ws.customConcepts.map((c) =>
          c.id === conceptId
            ? {
                ...c,
                ...(trimmedTitle ? { title: trimmedTitle } : {}),
                ...(input.unit !== undefined
                  ? { unit: input.unit.trim() || c.unit }
                  : {}),
                ...(input.description !== undefined
                  ? { description: input.description.trim() || c.description }
                  : {}),
                ...(input.explainQuestion !== undefined
                  ? { explainQuestion: input.explainQuestion.trim() }
                  : {}),
                ...(input.quickQuestion !== undefined
                  ? { quickQuestion: input.quickQuestion.trim() }
                  : {}),
                updatedAt: now,
              }
            : c,
        ),
      };
    } else {
      next = {
        ...ws,
        editedConceptOverrides: {
          ...ws.editedConceptOverrides,
          [conceptId]: {
            ...(ws.editedConceptOverrides[conceptId] ?? {}),
            ...(trimmedTitle ? { title: trimmedTitle } : {}),
            ...(input.unit !== undefined ? { unit: input.unit.trim() } : {}),
            ...(input.description !== undefined
              ? { description: input.description.trim() }
              : {}),
            ...(input.explainQuestion !== undefined
              ? { explainQuestion: input.explainQuestion.trim() }
              : {}),
            ...(input.quickQuestion !== undefined
              ? { quickQuestion: input.quickQuestion.trim() }
              : {}),
          },
        },
      };
    }
    writeWorkspaceState(next);
    return next;
  },

  deleteConcept(conceptId: string): WorkspaceState {
    const ws = readWorkspaceState();
    const isBuiltIn =
      dbConcepts.some((c) => c.id === conceptId) ||
      expandedConcepts.some((c) => c.id === conceptId);
    if (isBuiltIn) {
      throw new Error("기본 제공 학습 개념은 삭제할 수 없습니다.");
    }
    const next: WorkspaceState = {
      ...ws,
      customConcepts: ws.customConcepts.filter((c) => c.id !== conceptId),
      customQuestions: ws.customQuestions.filter((q) => q.conceptId !== conceptId),
      materials: ws.materials.map((m) => ({
        ...m,
        linkedConceptIds: m.linkedConceptIds.filter((id) => id !== conceptId),
      })),
      studyPlans: ws.studyPlans.map((p) => ({
        ...p,
        conceptIds: p.conceptIds.filter((id) => id !== conceptId),
        completedConceptIds: p.completedConceptIds.filter(
          (id) => id !== conceptId,
        ),
      })),
    };
    writeWorkspaceState(next);
    return next;
  },

  findDuplicateMaterial(
    contentHash: string,
    subjectId: string,
  ): LearningMaterial | undefined {
    const ws = readWorkspaceState();
    return ws.materials.find(
      (m) => m.contentHash === contentHash && m.subjectId === subjectId,
    );
  },

  registerMaterial(
    material: LearningMaterial,
    options?: { allowDuplicateAsNewVersion?: boolean },
  ): { state: WorkspaceState; material: LearningMaterial } {
    const ws = readWorkspaceState();
    const dup = ws.materials.find(
      (m) =>
        m.contentHash === material.contentHash &&
        m.subjectId === material.subjectId,
    );
    if (dup && !options?.allowDuplicateAsNewVersion) {
      throw new Error(
        `이미 같은 내용의 자료('${dup.title}')가 등록되어 있습니다.`,
      );
    }
    const existingIds = new Set(ws.materials.map((m) => m.id));
    const id = existingIds.has(material.id)
      ? nextUniqueId("doc", existingIds)
      : material.id;
    const saved: LearningMaterial = {
      ...material,
      id,
      version: dup ? dup.version + 1 : material.version,
    };
    const next: WorkspaceState = {
      ...ws,
      materials: [saved, ...ws.materials],
    };
    writeWorkspaceState(next);
    return { state: next, material: saved };
  },

  updateMaterialPersistenceStatus(
    materialId: string,
    persistenceStatus: MaterialPersistenceStatus,
    processingNote?: string,
  ): WorkspaceState {
    const ws = readWorkspaceState();
    const now = new Date().toISOString();
    const next: WorkspaceState = {
      ...ws,
      materials: ws.materials.map((m) =>
        m.id === materialId
          ? {
              ...m,
              persistenceStatus,
              ...(processingNote !== undefined ? { processingNote } : {}),
              updatedAt: now,
            }
          : m,
      ),
    };
    writeWorkspaceState(next);
    return next;
  },

  async deleteMaterial(materialId: string): Promise<WorkspaceState> {
    await deleteMaterialChunks(materialId);
    const ws = readWorkspaceState();
    const chunkPrefix = `${materialId}-`;
    const next: WorkspaceState = {
      ...ws,
      materials: ws.materials.filter((m) => m.id !== materialId),
      customConcepts: ws.customConcepts.map((c) => ({
        ...c,
        linkedMaterialIds: (c.linkedMaterialIds ?? []).filter(
          (id) => id !== materialId,
        ),
        linkedChunkIds: (c.linkedChunkIds ?? []).filter(
          (cid) => !cid.startsWith(chunkPrefix),
        ),
      })),
      customQuestions: ws.customQuestions.map((q) => ({
        ...q,
        evidenceIds: (q.evidenceIds ?? []).filter(
          (cid) => !cid.startsWith(chunkPrefix),
        ),
      })),
    };
    writeWorkspaceState(next);
    return next;
  },

  getQuestionsForConcept(
    conceptId: string,
    ws: WorkspaceState = readWorkspaceState(),
  ): LearningQuestion[] {
    const expanded = expandedQuestions.filter((q) => q.conceptId === conceptId);
    const custom = ws.customQuestions.filter((q) => q.conceptId === conceptId);
    return [...expanded, ...custom];
  },

  /**
   * Creates a user-authored question with editable per-question self-check criteria (Task 14).
   * Explicitly never claims AI-generated rubric authority.
   */
  createCustomQuestion(input: {
    conceptId: string;
    scope: RubricScope;
    question: string;
    questionType?: QuestionType;
    criteria?: {
      title: string;
      description: string;
      required: boolean;
      evidenceIds?: string[];
    }[];
    evidenceIds?: string[];
  }): { state: WorkspaceState; question: LearningQuestion } {
    const text = input.question.trim();
    if (!text) throw new Error("학습 질문을 입력해 주세요.");
    const ws = readWorkspaceState();
    const concept = resolveConcept(input.conceptId, ws);
    const questionId = generateStableId("q");
    const version = "USER-SC-R1";
    const phase: Phase = input.scope === "transfer" ? "TRANSFER" : "EXPLAIN";
    const criteria: SelfCheckCriterion[] =
      input.criteria && input.criteria.length > 0
        ? input.criteria
            .filter((c) => c.title.trim())
            .map((c, idx) => ({
              id: `${questionId}-SC${idx + 1}`,
              questionId,
              title: c.title.trim(),
              description: c.description.trim() || c.title.trim(),
              required: Boolean(c.required),
              evidenceIds: c.evidenceIds ?? input.evidenceIds ?? [],
              version,
            }))
        : buildDefaultUserSelfCheckCriteria(
            questionId,
            concept.title,
            input.scope,
            input.evidenceIds ?? concept.linkedChunkIds ?? [],
            version,
          );

    const created: LearningQuestion = {
      id: questionId,
      questionId,
      conceptId: input.conceptId,
      questionType: input.questionType ?? "definition",
      scope: input.scope,
      rubricScope: input.scope,
      phase,
      question: text,
      questionText: text,
      rubricId: `${input.conceptId}-self-${input.scope}`,
      rubricVersion: version,
      criteriaVersion: version,
      targetCriterionIds: criteria.map((c) => c.id),
      selfCheckCriteria: criteria,
      evidenceIds: input.evidenceIds ?? concept.linkedChunkIds ?? [],
      difficulty:
        input.scope === "transfer"
          ? "transfer"
          : input.scope === "quick_check"
            ? "basic"
            : "intermediate",
      questionSource: "user_authored",
      verificationStatus: "self_check_only",
    };

    const next: WorkspaceState = {
      ...ws,
      customQuestions: [created, ...ws.customQuestions],
    };
    writeWorkspaceState(next);
    return { state: next, question: created };
  },

  /**
   * Updates an existing user-authored question and bumps its criteriaVersion without
   * mutating any previously saved Attempt snapshot (Task 14 / LEARN-12).
   */
  updateCustomQuestion(
    questionId: string,
    input: {
      question?: string;
      scope?: RubricScope;
      criteria?: {
        id?: string;
        title: string;
        description: string;
        required: boolean;
        evidenceIds?: string[];
      }[];
    },
  ): { state: WorkspaceState; question: LearningQuestion } {
    const ws = readWorkspaceState();
    const target = ws.customQuestions.find((q) => q.id === questionId);
    if (!target) {
      throw new Error("수정할 사용자 질문을 찾을 수 없습니다.");
    }
    const nextText =
      input.question !== undefined ? input.question.trim() : target.question;
    if (!nextText) throw new Error("학습 질문을 입력해 주세요.");

    const prevRevMatch = /-R(\d+)$/.exec(target.criteriaVersion ?? "USER-SC-R1");
    const nextRevNum = prevRevMatch ? Number(prevRevMatch[1]) + 1 : 2;
    const nextVersion = `USER-SC-R${nextRevNum}`;
    const nextScope = input.scope ?? target.scope;
    const nextPhase: Phase = nextScope === "transfer" ? "TRANSFER" : "EXPLAIN";

    const nextCriteria: SelfCheckCriterion[] = input.criteria
      ? input.criteria
          .filter((c) => c.title.trim())
          .map((c, idx) => ({
            id: c.id?.trim() || `${questionId}-SC${idx + 1}`,
            questionId,
            title: c.title.trim(),
            description: c.description.trim() || c.title.trim(),
            required: Boolean(c.required),
            evidenceIds: c.evidenceIds ?? target.evidenceIds ?? [],
            version: nextVersion,
          }))
      : (target.selfCheckCriteria ?? []).map((c) => ({
          ...c,
          version: nextVersion,
        }));

    const updated: LearningQuestion = {
      ...target,
      scope: nextScope,
      rubricScope: nextScope,
      phase: nextPhase,
      question: nextText,
      questionText: nextText,
      rubricVersion: nextVersion,
      criteriaVersion: nextVersion,
      targetCriterionIds: nextCriteria.map((c) => c.id),
      selfCheckCriteria: nextCriteria,
      questionSource: "user_authored",
    };

    const next: WorkspaceState = {
      ...ws,
      customQuestions: ws.customQuestions.map((q) =>
        q.id === questionId ? updated : q,
      ),
    };
    writeWorkspaceState(next);
    return { state: next, question: updated };
  },

  createStudyPlan(input: {
    title: string;
    subjectId: string;
    unitName?: string;
    conceptIds: string[];
    targetDate: string;
    includeTargetDate?: boolean;
    availableMinutesPerDay: number;
    estimatedMinutesPerConcept?: number;
  }): { state: WorkspaceState; plan: StudyPlan } {
    const title = input.title.trim();
    if (!title) throw new Error("학습 목표 제목을 입력해 주세요.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.targetDate.trim())) {
      throw new Error("목표 날짜를 올바른 형식(YYYY-MM-DD)으로 선택해 주세요.");
    }
    if (
      !Number.isFinite(input.availableMinutesPerDay) ||
      input.availableMinutesPerDay <= 0
    ) {
      throw new Error("하루 학습 가능 시간은 1분 이상이어야 합니다.");
    }
    const estMins = input.estimatedMinutesPerConcept ?? 15;
    if (!Number.isFinite(estMins) || estMins <= 0) {
      throw new Error("개념당 예상 시간은 1분 이상이어야 합니다.");
    }
    if (input.conceptIds.length === 0) {
      throw new Error("학습할 개념을 1개 이상 선택해 주세요.");
    }
    const ws = readWorkspaceState();
    const now = new Date().toISOString();
    const plan: StudyPlan = {
      id: generateStableId("plan"),
      title,
      subjectId: input.subjectId,
      unitName: input.unitName?.trim() || undefined,
      conceptIds: [...new Set(input.conceptIds)],
      targetDate: input.targetDate.trim(),
      includeTargetDate: input.includeTargetDate !== false,
      availableMinutesPerDay: Math.max(
        1,
        Math.min(720, Math.floor(input.availableMinutesPerDay)),
      ),
      estimatedMinutesPerConcept: Math.max(
        1,
        Math.min(240, Math.floor(estMins)),
      ),
      completedConceptIds: [],
      status: "active",
      createdAt: now,
      updatedAt: now,
    };
    const next: WorkspaceState = {
      ...ws,
      studyPlans: [plan, ...ws.studyPlans],
    };
    writeWorkspaceState(next);
    return { state: next, plan };
  },

  togglePlanConcept(planId: string, conceptId: string): WorkspaceState {
    const ws = readWorkspaceState();
    const now = new Date().toISOString();
    const next: WorkspaceState = {
      ...ws,
      studyPlans: ws.studyPlans.map((plan) => {
        if (plan.id !== planId) return plan;
        const exists = plan.completedConceptIds.includes(conceptId);
        const completedConceptIds = exists
          ? plan.completedConceptIds.filter((id) => id !== conceptId)
          : [...plan.completedConceptIds, conceptId];
        const allDone = plan.conceptIds.every((id) =>
          completedConceptIds.includes(id),
        );
        return {
          ...plan,
          completedConceptIds,
          status: allDone ? "completed" : "active",
          updatedAt: now,
        };
      }),
    };
    writeWorkspaceState(next);
    return next;
  },

  deleteStudyPlan(planId: string): WorkspaceState {
    const ws = readWorkspaceState();
    const next: WorkspaceState = {
      ...ws,
      studyPlans: ws.studyPlans.filter((p) => p.id !== planId),
    };
    writeWorkspaceState(next);
    return next;
  },

  // P1-05: Cross-tab Web Locks serialized async mutations for subjects, concepts, questions, and study plans!
  async createSubjectLocked(input: {
    name: string;
    description?: string;
    accent?: string;
  }): Promise<{ state: WorkspaceState; subject: Subject }> {
    return withWorkspaceLock(() => workspaceService.createSubject(input));
  },

  async updateSubjectLocked(
    subjectId: string,
    input: { name: string; description?: string },
  ): Promise<WorkspaceState> {
    return withWorkspaceLock(() =>
      workspaceService.updateSubject(subjectId, input),
    );
  },

  async createConceptLocked(input: {
    subjectId: string;
    unit?: string;
    title: string;
    description?: string;
    definition?: string;
    explainQuestion?: string;
    quickQuestion?: string;
    questionType?: QuestionType;
    linkedMaterialIds?: string[];
    linkedChunkIds?: string[];
  }): Promise<{ state: WorkspaceState; concept: LearningConcept }> {
    return withWorkspaceLock(() => workspaceService.createConcept(input));
  },

  async findOrCreateKeywordConceptLocked(subjectId: string, title: string): Promise<LearningConcept> {
    const keyword = title.trim();
    return withWorkspaceLock(() => {
      const { customConcepts } = readWorkspaceState();
      const existing = customConcepts.find((concept) =>
        concept.subjectId === subjectId && concept.title.toLowerCase() === keyword.toLowerCase(),
      );
      return existing ?? workspaceService.createConcept({ subjectId, title: keyword }).concept;
    });
  },

  async updateConceptLocked(
    conceptId: string,
    input: Partial<
      Pick<
        LearningConcept,
        "title" | "unit" | "description" | "explainQuestion" | "quickQuestion"
      >
    >,
  ): Promise<WorkspaceState> {
    return withWorkspaceLock(() =>
      workspaceService.updateConcept(conceptId, input),
    );
  },

  async deleteConceptLocked(conceptId: string): Promise<WorkspaceState> {
    return withWorkspaceLock(() => workspaceService.deleteConcept(conceptId));
  },

  async createCustomQuestionLocked(input: {
    conceptId: string;
    scope: RubricScope;
    question: string;
    questionType?: QuestionType;
    criteria?: {
      title: string;
      description: string;
      required: boolean;
      evidenceIds?: string[];
    }[];
    evidenceIds?: string[];
  }): Promise<{ state: WorkspaceState; question: LearningQuestion }> {
    return withWorkspaceLock(() => workspaceService.createCustomQuestion(input));
  },

  async updateCustomQuestionLocked(
    questionId: string,
    input: {
      question?: string;
      scope?: RubricScope;
      criteria?: {
        id?: string;
        title: string;
        description: string;
        required: boolean;
        evidenceIds?: string[];
      }[];
    },
  ): Promise<{ state: WorkspaceState; question: LearningQuestion }> {
    return withWorkspaceLock(() =>
      workspaceService.updateCustomQuestion(questionId, input),
    );
  },

  async createStudyPlanLocked(input: {
    title: string;
    subjectId: string;
    unitName?: string;
    conceptIds: string[];
    targetDate: string;
    includeTargetDate?: boolean;
    availableMinutesPerDay: number;
    estimatedMinutesPerConcept?: number;
  }): Promise<{ state: WorkspaceState; plan: StudyPlan }> {
    return withWorkspaceLock(() => workspaceService.createStudyPlan(input));
  },

  async togglePlanConceptLocked(
    planId: string,
    conceptId: string,
  ): Promise<WorkspaceState> {
    return withWorkspaceLock(() =>
      workspaceService.togglePlanConcept(planId, conceptId),
    );
  },

  async deleteStudyPlanLocked(planId: string): Promise<WorkspaceState> {
    return withWorkspaceLock(() => workspaceService.deleteStudyPlan(planId));
  },

  /**
   * v4.0: Finds an existing user subject by normalized name or creates a brand-new user subject
   * inside Web Locks (never colliding with or mutating built-in demo subjects).
   */
  async findOrCreateUserSubjectLocked(
    rawName: string,
    description?: string,
  ): Promise<{ state: WorkspaceState; subject: Subject }> {
    return withWorkspaceLock(() => {
      const ws = readWorkspaceState();
      const trimmed = rawName.trim() || "내 강의자료";
      const key = trimmed.toLowerCase();
      const existingUser = ws.customSubjects.find(
        (s) => s.name.trim().toLowerCase() === key,
      );
      if (existingUser) {
        return { state: ws, subject: existingUser };
      }
      const existingIds = new Set(getAllSubjects(ws).map((s) => s.id));
      const now = new Date().toISOString();
      const accents = ["violet", "teal", "blue", "amber"];
      const accent = accents[ws.customSubjects.length % accents.length];
      const subject: Subject = {
        id: nextUniqueId("subj", existingIds),
        name: trimmed,
        description:
          description?.trim() || `${trimmed} 강의자료 기반 개인 역설명 학습 공간`,
        accent,
        isBuiltIn: false,
        createdAt: now,
        updatedAt: now,
      };
      const next: WorkspaceState = {
        ...ws,
        customSubjects: [subject, ...ws.customSubjects],
      };
      writeWorkspaceState(next);
      return { state: next, subject };
    });
  },

  /**
   * v4.0: Atomically applies Stage-1 Blueprint (or rule-based fallback) metadata & concepts
   * to an uploaded material inside Web Locks. Existing historical sessions remain intact.
   */
  async applyMaterialBlueprintLocked(input: {
    materialId: string;
    subjectId: string;
    subjectName: string;
    documentTitle?: string;
    inferredSubjectName?: string;
    summaryOneLine?: string;
    blueprintStatus: NonNullable<LearningMaterial["blueprintStatus"]>;
    samplingStrategy?: LearningMaterial["samplingStrategy"];
    sampledSourcePages?: number[];
    lowTextSlideWarning?: string;
    isSampleMaterial?: boolean;
    sampleDisclaimer?: string;
    replaceLinkedConcepts?: boolean;
    concepts: {
      order: number;
      title: string;
      learningGoal: string;
      explainQuestion: string;
      sourcePages: number[];
      anchorChunkIds: string[];
      originType: NonNullable<LearningConcept["originType"]>;
    }[];
  }): Promise<{
    state: WorkspaceState;
    material: LearningMaterial;
    concepts: LearningConcept[];
  }> {
    return withWorkspaceLock(() => {
      const ws = readWorkspaceState();
      const mat = ws.materials.find((m) => m.id === input.materialId);
      if (!mat) {
        throw new Error("강의자료 정보를 찾을 수 없습니다.");
      }
      const subject =
        getSubjectById(input.subjectId, ws) ??
        ws.customSubjects.find((s) => s.id === input.subjectId);
      const resolvedSubject: Subject = subject ?? {
        id: input.subjectId,
        name: input.subjectName || "내 강의자료",
        description: "개인 강의자료 학습 과목",
        accent: "violet",
        isBuiltIn: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      const existingIds = new Set(getAllConcepts(ws).map((c) => c.id));
      const now = new Date().toISOString();
      const newConcepts: LearningConcept[] = [];
      const newQuestions: LearningQuestion[] = [];

      let seq = ws.customConcepts.length + 1;
      for (const item of input.concepts) {
        const { concept, question } = buildUserConceptAndQuestion({
          subject: resolvedSubject,
          existingIds,
          customSequenceNumber: seq++,
          unit: input.documentTitle?.trim() || mat.title,
          title: item.title,
          description: item.learningGoal,
          explainQuestion: item.explainQuestion,
          linkedMaterialIds: [mat.id],
          linkedChunkIds: item.anchorChunkIds,
        });
        existingIds.add(concept.id);
        newConcepts.push({
          ...concept,
          learningGoal: item.learningGoal,
          recommendedOrder: item.order,
          sourcePages: item.sourcePages,
          originType: item.originType,
        });
        newQuestions.push(question);
      }

      const oldLinkedSet = new Set(
        input.replaceLinkedConcepts ? mat.linkedConceptIds : [],
      );
      const retainedConcepts = input.replaceLinkedConcepts
        ? ws.customConcepts.filter((c) => !oldLinkedSet.has(c.id))
        : ws.customConcepts;
      const retainedQuestions = input.replaceLinkedConcepts
        ? ws.customQuestions.filter((q) => !oldLinkedSet.has(q.conceptId))
        : ws.customQuestions;

      const nextLinkedIds = input.replaceLinkedConcepts
        ? newConcepts.map((c) => c.id)
        : [
            ...new Set([
              ...mat.linkedConceptIds,
              ...newConcepts.map((c) => c.id),
            ]),
          ];

      const updatedMaterial: LearningMaterial = {
        ...mat,
        subjectId: resolvedSubject.id,
        title: input.documentTitle?.trim() || mat.title,
        inferredSubjectName: input.inferredSubjectName ?? mat.inferredSubjectName,
        summaryOneLine: input.summaryOneLine ?? mat.summaryOneLine,
        blueprintStatus: input.blueprintStatus,
        samplingStrategy: input.samplingStrategy ?? mat.samplingStrategy,
        sampledSourcePages: input.sampledSourcePages ?? mat.sampledSourcePages,
        lowTextSlideWarning: input.lowTextSlideWarning ?? mat.lowTextSlideWarning,
        isSampleMaterial: input.isSampleMaterial ?? mat.isSampleMaterial,
        sampleDisclaimer: input.sampleDisclaimer ?? mat.sampleDisclaimer,
        linkedConceptIds: nextLinkedIds,
        updatedAt: now,
      };

      const next: WorkspaceState = {
        ...ws,
        materials: ws.materials.map((m) =>
          m.id === mat.id ? updatedMaterial : m,
        ),
        customConcepts: [...retainedConcepts, ...newConcepts],
        customQuestions: [...retainedQuestions, ...newQuestions],
      };
      writeWorkspaceState(next);
      return { state: next, material: updatedMaterial, concepts: newConcepts };
    });
  },

  async updateMaterialMetaLocked(
    materialId: string,
    patch: Partial<
      Pick<LearningMaterial, "title" | "subjectId" | "inferredSubjectName" | "summaryOneLine">
    >,
  ): Promise<WorkspaceState> {
    return withWorkspaceLock(() => {
      const ws = readWorkspaceState();
      const now = new Date().toISOString();
      const targetSubject = patch.subjectId
        ? getSubjectById(patch.subjectId, ws)
        : undefined;
      const next: WorkspaceState = {
        ...ws,
        materials: ws.materials.map((m) =>
          m.id === materialId ? { ...m, ...patch, updatedAt: now } : m,
        ),
        customConcepts: patch.subjectId
          ? ws.customConcepts.map((c) =>
              c.linkedMaterialIds?.includes(materialId)
                ? {
                    ...c,
                    subjectId: patch.subjectId,
                    course: targetSubject?.name ?? c.course,
                    updatedAt: now,
                  }
                : c,
            )
          : ws.customConcepts,
      };
      writeWorkspaceState(next);
      return next;
    });
  },
};
