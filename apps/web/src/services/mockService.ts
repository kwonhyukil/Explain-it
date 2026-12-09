import {
  advance,
  createSession,
  currentStep,
  pause,
  resume,
  submit,
  updateAttemptSelfCheck,
} from "../scenarioEngine";
import { getScenario, scenarios } from "../data/catalog";
import { isDbDemoConcept } from "./workspaceService";
import { clearState, readState, writeState } from "../storage";
import type {
  Attempt,
  DemoState,
  LearningService,
  LearningSession,
  ReviewSessionOptions,
  ScenarioId,
  SessionStartContext,
} from "../types";

function updateSession(
  sessionId: string,
  change: (session: LearningSession) => LearningSession,
  options?: { skipBackup?: boolean },
): LearningSession {
  const state = readState();
  const index = state.sessions.findIndex((session) => session.id === sessionId);
  if (index < 0) throw new Error("학습 기록을 찾을 수 없습니다.");
  const next = change(state.sessions[index]);
  state.sessions[index] = next;
  state.activeSessionId =
    next.status === "COMPLETED" || next.status === "REVIEW_REQUIRED"
      ? null
      : next.id;
  writeState(state, options);
  return next;
}

function updateState(change: (state: DemoState) => DemoState): DemoState {
  const next = change(readState());
  writeState(next);
  return next;
}

export const mockService: LearningService = {
  async getState() {
    return readState();
  },
  async chooseScenario(scenarioId) {
    return updateState((state) => ({
      ...state,
      selectedScenarioId: scenarioId,
      selectedConceptId: getScenario(scenarioId).conceptId,
    }));
  },
  async chooseConcept(conceptId) {
    const recommended = scenarios.find(
      (scenario) => scenario.conceptId === conceptId,
    );
    return updateState((state) => ({
      ...state,
      selectedConceptId: conceptId,
      selectedScenarioId: recommended?.id ?? state.selectedScenarioId,
    }));
  },
  async startSession(
    scenarioId: ScenarioId,
    conceptId?: string,
    mode: "guided" | "free" = "guided",
    learningMode: LearningSession["learningMode"] = "deep",
    parentSessionId?: string,
    reviewOptions?: ReviewSessionOptions,
    context?: SessionStartContext,
  ) {
    const scenario = getScenario(scenarioId);
    const targetConceptId = conceptId ?? scenario.conceptId;
    if (
      conceptId &&
      isDbDemoConcept(conceptId) &&
      conceptId !== scenario.conceptId
    ) {
      throw new Error("선택한 개념과 시나리오가 일치하지 않습니다.");
    }
    const session = createSession(
      scenarioId,
      targetConceptId,
      mode,
      learningMode,
      parentSessionId,
      reviewOptions,
      context,
    );
    updateState((state) => ({
      ...state,
      sessions: [session, ...state.sessions],
      activeSessionId: session.id,
      selectedScenarioId: scenarioId,
      selectedConceptId: session.conceptId,
    }));
    return session;
  },
  async saveDraft(sessionId, draft, selfScore, options) {
    return updateSession(
      sessionId,
      (session) => {
        if (session.status !== "WAITING_INPUT" || !currentStep(session))
          throw new Error("현재 질문의 답변 초안만 저장할 수 있습니다.");
        // FIX-01: Once a draft is populated with a sample answer, editing text must NEVER auto-clear draftUsedSampleAnswer.
        // It can only be cleared when explicitly reset to an empty draft (`options.usedSampleAnswer === false && draft.trim() === ""`).
        let draftUsedSampleAnswer = Boolean(session.draftUsedSampleAnswer);
        if (options?.usedSampleAnswer === true) {
          draftUsedSampleAnswer = true;
        } else if (options?.usedSampleAnswer === false && draft.trim() === "") {
          draftUsedSampleAnswer = false;
        }
        return {
          ...session,
          draft,
          draftUsedSampleAnswer,
          selfScore,
          updatedAt: new Date().toISOString(),
        };
      },
      { skipBackup: true },
    );
  },
  async submitAnswer(sessionId, answer, selfScore) {
    return updateSession(sessionId, (session) =>
      submit(session, answer, selfScore),
    );
  },
  async submitSelfCheckAnswer(
    sessionId: string,
    answer: string,
    selfScore: number | null,
  ) {
    return updateSession(sessionId, (session) =>
      submit(session, answer, selfScore, undefined, { forceSelfCheck: true }),
    );
  },
  async updateSelfCheck(
    sessionId: string,
    attemptId: string,
    items: NonNullable<Attempt["selfCheckItems"]>,
    note?: string,
  ) {
    return updateSession(sessionId, (session) =>
      updateAttemptSelfCheck(session, attemptId, items, note),
    );
  },
  async requestHint(sessionId) {
    return updateSession(sessionId, (session) => {
      if (
        session.status !== "WAITING_INPUT" ||
        currentStep(session)?.phase !== "REVISE"
      )
        throw new Error("이 단계에서는 힌트를 볼 수 없습니다.");
      return {
        ...session,
        hintLevel: Math.min(3, session.hintLevel + 1),
        updatedAt: new Date().toISOString(),
      };
    });
  },
  async continueSession(sessionId, options) {
    return updateSession(sessionId, (session) => advance(session, options));
  },
  async pauseSession(sessionId) {
    return updateSession(sessionId, pause);
  },
  async resumeSession(sessionId) {
    return updateSession(sessionId, resume);
  },
  async reset() {
    clearState();
    const state = readState();
    writeState(state);
    return state;
  },
  async loadSampleHistory() {
    return updateState(state => {
      if (state.sessions.some(session => session.origin === "sample")) return state;
      const generated = (["misconception", "weak_concept", "hold"] as ScenarioId[]).map(scenarioId => {
        let session = createSession(scenarioId);
        for (const step of getScenario(scenarioId).steps) {
          session = submit(session, step.sampleAnswer ?? "시연 예시 답변", 90);
          if (session.status === "REVIEW_REQUIRED") break;
          session = advance(session);
        }
        return { ...session, origin: "sample" as const };
      });
      return { ...state, sessions: [...state.sessions, ...generated] };
    });
  },
  async clearSampleHistory() {
    return updateState(state => ({ ...state, sessions: state.sessions.filter(session => session.origin !== "sample") }));
  },
};
