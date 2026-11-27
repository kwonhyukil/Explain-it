import {
  advance,
  createSession,
  currentStep,
  pause,
  resume,
  submit,
} from "../scenarioEngine";
import { getScenario, scenarios } from "../data/catalog";
import { clearState, readState, writeState } from "../storage";
import type {
  DemoState,
  LearningService,
  LearningSession,
  ScenarioId,
} from "../types";

function updateSession(
  sessionId: string,
  change: (session: LearningSession) => LearningSession,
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
  writeState(state);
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
    if (!recommended) throw new Error("데모 개념을 찾을 수 없습니다.");
    return updateState((state) => ({
      ...state,
      selectedConceptId: conceptId,
      selectedScenarioId: recommended.id,
    }));
  },
  async startSession(scenarioId: ScenarioId, conceptId?: string) {
    const scenario = getScenario(scenarioId);
    if (conceptId && conceptId !== scenario.conceptId)
      throw new Error("선택한 개념과 시나리오가 일치하지 않습니다.");
    const session = createSession(scenarioId, scenario.conceptId);
    updateState((state) => ({
      ...state,
      sessions: [session, ...state.sessions],
      activeSessionId: session.id,
      selectedScenarioId: scenarioId,
      selectedConceptId: session.conceptId,
    }));
    return session;
  },
  async saveDraft(sessionId, draft, selfScore) {
    return updateSession(sessionId, (session) => ({
      ...session,
      draft,
      selfScore,
      updatedAt: new Date().toISOString(),
    }));
  },
  async submitAnswer(sessionId, answer, selfScore) {
    return updateSession(sessionId, (session) =>
      submit(session, answer, selfScore),
    );
  },
  async requestHint(sessionId) {
    return updateSession(sessionId, (session) => {
      if (
        session.status !== "WAITING_INPUT" ||
        currentStep(session)?.phase === "TRANSFER"
      )
        throw new Error("이 단계에서는 힌트를 볼 수 없습니다.");
      return {
        ...session,
        hintLevel: Math.min(3, session.hintLevel + 1),
        updatedAt: new Date().toISOString(),
      };
    });
  },
  async continueSession(sessionId) {
    return updateSession(sessionId, advance);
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
};
