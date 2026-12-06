import { concepts as dbConcepts } from "../data/catalog";
import {
  defaultSubjects,
  expandedConcepts,
  expandedQuestions,
  getCuratedConceptSpec,
} from "../data/expandedContent";
import { isLiveConceptSupported } from "../data/liveRubrics";
import { deleteMaterialChunks } from "../infrastructure/materialStore";
import type {
  EvaluationCapability,
  LearningConcept,
  LearningMaterial,
  LearningQuestion,
  LearningSession,
  QuestionType,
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

function slugifyId(prefix: string, name: string, existingIds: Set<string>): string {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9가-힣]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 28) || "item";
  let candidate = `${prefix}-${base}`;
  let suffix = 2;
  while (existingIds.has(candidate)) {
    candidate = `${prefix}-${base}-${suffix++}`;
  }
  return candidate;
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
      id: slugifyId("subj", trimmed, existingIds),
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
    const ws = readWorkspaceState();
    if (defaultSubjects.some((s) => s.id === subjectId)) {
      throw new Error("기본 제공 과목은 삭제할 수 없습니다.");
    }
    const materialsToRemove = ws.materials.filter(
      (m) => m.subjectId === subjectId,
    );
    for (const m of materialsToRemove) {
      await deleteMaterialChunks(m.id);
    }
    const removedConceptIds = new Set(
      ws.customConcepts
        .filter((c) => c.subjectId === subjectId)
        .map((c) => c.id),
    );
    const next: WorkspaceState = {
      ...ws,
      customSubjects: ws.customSubjects.filter((s) => s.id !== subjectId),
      customConcepts: ws.customConcepts.filter((c) => c.subjectId !== subjectId),
      materials: ws.materials.filter((m) => m.subjectId !== subjectId),
      customQuestions: ws.customQuestions.filter(
        (q) => !removedConceptIds.has(q.conceptId),
      ),
      studyPlans: ws.studyPlans.filter((p) => p.subjectId !== subjectId),
    };
    writeWorkspaceState(next);
    return next;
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
    const now = new Date().toISOString();
    const id = slugifyId("concept", title, existingIds);
    const questionType = input.questionType ?? "definition";
    const explainQuestion =
      input.explainQuestion?.trim() ||
      buildTemplateQuestionDraft(title, questionType);
    const quickQuestion =
      input.quickQuestion?.trim() ||
      buildTemplateQuestionDraft(title, "real_case");

    const customNum = ws.customConcepts.length + 1;
    const concept: LearningConcept = {
      id,
      code: `U${customNum}`,
      title,
      subjectId: subject.id,
      course: subject.name,
      unit: input.unit?.trim() || "사용자 등록 단원",
      description:
        input.description?.trim() ||
        "사용자가 등록한 개념입니다. 자기설명과 자료 근거 확인, 자기점검을 지원합니다.",
      definition: input.definition?.trim(),
      explainQuestion,
      quickQuestion,
      accent: subject.accent,
      isBuiltIn: false,
      evaluationCapability: "user_self_check",
      linkedMaterialIds: input.linkedMaterialIds ?? [],
      linkedChunkIds: input.linkedChunkIds ?? [],
      createdAt: now,
      updatedAt: now,
    };

    const customQuestion: LearningQuestion = {
      id: `${id}-user-Q1`,
      questionId: `${id}-user-Q1`,
      conceptId: id,
      questionType,
      scope: "full_explanation",
      rubricScope: "full_explanation",
      phase: "EXPLAIN",
      question: explainQuestion,
      questionText: explainQuestion,
      rubricId: `${id}-self-check`,
      rubricVersion: "USER-SELF-CHECK-R1",
      targetCriterionIds: [],
      evidenceIds: input.linkedChunkIds ?? [],
      difficulty: "basic",
      questionSource: input.explainQuestion?.trim()
        ? "user_authored"
        : "template_draft",
      verificationStatus: "self_check_only",
    };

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
    let id = material.id;
    let suffix = 2;
    while (existingIds.has(id)) {
      id = `${material.id}-${suffix++}`;
    }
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

  async deleteMaterial(materialId: string): Promise<WorkspaceState> {
    const ws = readWorkspaceState();
    await deleteMaterialChunks(materialId);
    const next: WorkspaceState = {
      ...ws,
      materials: ws.materials.filter((m) => m.id !== materialId),
      customConcepts: ws.customConcepts.map((c) => ({
        ...c,
        linkedMaterialIds: (c.linkedMaterialIds ?? []).filter(
          (id) => id !== materialId,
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

  createStudyPlan(input: {
    title: string;
    subjectId: string;
    unitName?: string;
    conceptIds: string[];
    targetDate: string;
    availableMinutesPerDay: number;
    estimatedMinutesPerConcept?: number;
  }): { state: WorkspaceState; plan: StudyPlan } {
    const title = input.title.trim();
    if (!title) throw new Error("학습 목표 제목을 입력해 주세요.");
    if (!input.targetDate) throw new Error("목표 날짜를 선택해 주세요.");
    if (input.conceptIds.length === 0) {
      throw new Error("학습할 개념을 1개 이상 선택해 주세요.");
    }
    const ws = readWorkspaceState();
    const now = new Date().toISOString();
    const plan: StudyPlan = {
      id: `plan-${crypto.randomUUID().slice(0, 8)}`,
      title,
      subjectId: input.subjectId,
      unitName: input.unitName?.trim() || undefined,
      conceptIds: [...new Set(input.conceptIds)],
      targetDate: input.targetDate,
      availableMinutesPerDay: Math.max(10, Math.min(480, input.availableMinutesPerDay)),
      estimatedMinutesPerConcept: Math.max(
        5,
        Math.min(120, input.estimatedMinutesPerConcept ?? 15),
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
};
