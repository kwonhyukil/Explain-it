export type Phase = "EXPLAIN" | "REVISE" | "TRANSFER";
export type Verdict = "MATCH" | "MISSING" | "MISCONCEPTION" | "HOLD";
export type SessionStatus =
  | "WAITING_INPUT"
  | "SHOWING_RESULT"
  | "REVIEW_REQUIRED"
  | "COMPLETED"
  | "PAUSED";
export type ScenarioId =
  | "first_success"
  | "misconception"
  | "missing"
  | "hold"
  | "transfer_retry"
  | "pause_resume"
  | "gap_analysis"
  | "weak_concept";

export interface Concept {
  id: string;
  code: string;
  title: string;
  course: string;
  description: string;
  accent: string;
  initialMastery: number;
}

export interface Evidence {
  id: string;
  source: string;
  locator: string;
  quote: string;
}

export interface Judgment {
  code: string;
  title: string;
  verdict: Verdict;
  score: number | null;
  reason: string;
  evidence: Evidence[];
  highlight?: string;
}

export interface Evaluation {
  id: string;
  phase: Phase;
  rubricVersion: string;
  total: number | null;
  passed: boolean | null;
  judgments: Judgment[];
  summary: string;
  nextAction: "CONTINUE" | "REVISE" | "REQUEST_REVIEW" | "FINISH";
}

export interface ScenarioStep {
  phase: Phase;
  question: string;
  evaluationKey: string;
  nextPhase?: Phase;
}

export interface Scenario {
  id: ScenarioId;
  title: string;
  label: string;
  description: string;
  conceptId: string;
  tag: string;
  steps: ScenarioStep[];
}

export interface Attempt {
  id: string;
  stepIndex: number;
  phase: Phase;
  question: string;
  answer: string;
  selfScore: number;
  assisted: boolean;
  submittedAt: string;
  evaluation: Evaluation;
}

export interface LearningSession {
  id: string;
  scenarioId: ScenarioId;
  conceptId: string;
  stepIndex: number;
  status: SessionStatus;
  hintLevel: number;
  draft: string;
  selfScore: number;
  attempts: Attempt[];
  startedAt: string;
  updatedAt: string;
}

export interface DemoState {
  version: 1;
  sessions: LearningSession[];
  activeSessionId: string | null;
  selectedScenarioId: ScenarioId;
  selectedConceptId: string;
}

export interface ConceptProgress {
  conceptId: string;
  status:
    | "미시작"
    | "학습 중"
    | "교정 필요"
    | "판정 보류"
    | "설명 통과"
    | "응용 통과";
  mastery: number;
  attempts: number;
  lastAt: string | null;
}

export interface LearningService {
  getState(): Promise<DemoState>;
  chooseScenario(scenarioId: ScenarioId): Promise<DemoState>;
  chooseConcept(conceptId: string): Promise<DemoState>;
  startSession(
    scenarioId: ScenarioId,
    conceptId?: string,
  ): Promise<LearningSession>;
  saveDraft(
    sessionId: string,
    draft: string,
    selfScore: number,
  ): Promise<LearningSession>;
  submitAnswer(
    sessionId: string,
    answer: string,
    selfScore: number,
  ): Promise<LearningSession>;
  requestHint(sessionId: string): Promise<LearningSession>;
  continueSession(sessionId: string): Promise<LearningSession>;
  pauseSession(sessionId: string): Promise<LearningSession>;
  resumeSession(sessionId: string): Promise<LearningSession>;
  reset(): Promise<DemoState>;
}
