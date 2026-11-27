import { initialState } from "./scenarioEngine";
import { concepts, scenarios } from "./data/catalog";
import type { DemoState } from "./types";

const KEY = "explain-it-demo-v1";

export function readState(): DemoState {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return initialState();
    const value = JSON.parse(raw) as DemoState;
    const validScenario = (id: unknown) =>
      typeof id === "string" &&
      scenarios.some((scenario) => scenario.id === id);
    const validConcept = (id: unknown) =>
      typeof id === "string" && concepts.some((concept) => concept.id === id);
    if (
      value.version !== 1 ||
      !Array.isArray(value.sessions) ||
      !validScenario(value.selectedScenarioId) ||
      !validConcept(value.selectedConceptId) ||
      !value.sessions.every(
        (session) =>
          session &&
          typeof session.id === "string" &&
          validScenario(session.scenarioId) &&
          validConcept(session.conceptId) &&
          Number.isInteger(session.stepIndex) &&
          session.stepIndex >= 0 &&
          session.stepIndex <=
            scenarios.find((item) => item.id === session.scenarioId)!.steps
              .length &&
          Array.isArray(session.attempts),
      )
    )
      return initialState();
    const scenarioConcept = scenarios.find(
      (item) => item.id === value.selectedScenarioId,
    )!.conceptId;
    return value.selectedConceptId === scenarioConcept
      ? value
      : { ...value, selectedConceptId: scenarioConcept };
  } catch {
    return initialState();
  }
}

export function writeState(state: DemoState): void {
  localStorage.setItem(KEY, JSON.stringify(state));
}

export function clearState(): void {
  localStorage.removeItem(KEY);
}
