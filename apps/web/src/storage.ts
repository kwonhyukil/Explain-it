import { initialState } from "./scenarioEngine";
import { concepts, scenarios } from "./data/catalog";
import type { DemoState } from "./types";

const KEY = "explain-it-demo-v1";
const BACKUP_KEY = "explain-it-demo-v1-backup";

function parseState(raw: string | null): DemoState | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as DemoState;
    const validScenario = (id: unknown) => typeof id === "string" && scenarios.some(s => s.id === id);
    const validConcept = (id: unknown) => typeof id === "string" && concepts.some(c => c.id === id);
    const validScore = (score: unknown) => score === null || typeof score === "number" && Number.isFinite(score) && score >= 0 && score <= 100;
    const validAttempt = (attempt: DemoState["sessions"][number]["attempts"][number]) => attempt && typeof attempt.id === "string" && Number.isInteger(attempt.stepIndex) && attempt.stepIndex >= 0 && ["EXPLAIN", "REVISE", "TRANSFER"].includes(attempt.phase) && typeof attempt.question === "string" && typeof attempt.answer === "string" && validScore(attempt.selfScore) && attempt.evaluation && Array.isArray(attempt.evaluation.judgments) && [null, true, false].includes(attempt.evaluation.passed) && (attempt.evaluation.total === null || Number.isFinite(attempt.evaluation.total));
    const validSession = (s: DemoState["sessions"][number]) => s && typeof s.id === "string" && validScenario(s.scenarioId) && validConcept(s.conceptId) && Number.isInteger(s.stepIndex) && s.stepIndex >= 0 && s.stepIndex <= scenarios.find(item => item.id === s.scenarioId)!.steps.length && ["WAITING_INPUT", "SHOWING_RESULT", "REVIEW_REQUIRED", "COMPLETED", "PAUSED"].includes(s.status) && typeof s.draft === "string" && validScore(s.selfScore) && Number.isInteger(s.hintLevel) && s.hintLevel >= 0 && s.hintLevel <= 3 && Array.isArray(s.attempts) && s.attempts.every(validAttempt);
    if (![1, 2].includes(value.version) || !Array.isArray(value.sessions) || !validScenario(value.selectedScenarioId) || !validConcept(value.selectedConceptId) || !value.sessions.every(validSession)) return null;
    if (value.activeSessionId !== null && !value.sessions.some(s => s.id === value.activeSessionId)) value.activeSessionId = null;
    if (value.version === 2) return value;
    return { ...value, version: 2, sessions: value.sessions.map(session => ({ ...session, mode: "free" as const, origin: "user" as const, learningStatus: session.status === "REVIEW_REQUIRED" ? "REVIEW_REQUIRED" as const : session.status === "COMPLETED" ? "TRANSFER_PASSED" as const : "NOT_STARTED" as const, attempts: session.attempts.map(attempt => { const step = scenarios.find(s => s.id === session.scenarioId)?.steps[attempt.stepIndex]; return { ...attempt, evaluatedAnswer: step?.sampleAnswer ?? "", isSampleAnswer: attempt.answer === step?.sampleAnswer, hintCount: attempt.assisted ? 1 : 0 }; }) })) };
  } catch { return null; }
}

export function readState(): DemoState {
  try {
    const value = parseState(localStorage.getItem(KEY)) ?? parseState(localStorage.getItem(BACKUP_KEY));
    if (!value) return initialState();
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
  const previous = localStorage.getItem(KEY);
  if (parseState(previous)) localStorage.setItem(BACKUP_KEY, previous!);
  localStorage.setItem(KEY, JSON.stringify(state));
}

export function clearState(): void {
  localStorage.removeItem(KEY);
  localStorage.removeItem(BACKUP_KEY);
}
