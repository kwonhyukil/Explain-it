export type Phase = "EXPLAIN" | "REVISE" | "TRANSFER";
export type Verdict = "MATCH" | "MISSING" | "MISCONCEPTION" | "HOLD";
export type MetacognitiveRisk = "OVERCONFIDENT" | "CALIBRATED" | "UNDERCONFIDENT";
export type LearningMode = "quick_check" | "deep" | "review";
export type EvaluationSource =
  | "live_user"
  | "mock_sample"
  | "mock_free_ungraded"
  | "legacy_unverified";
export type VerificationStatus =
  | "verified_live"
  | "demo_simulated"
  | "ungraded_free"
  | "hold"
  | "legacy_unverified";
export type DataFilter = "all" | "live" | "mock" | "sample";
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
  unit?: string;
  quickQuestion?: string;
  description: string;
  accent: string;
}

export interface PlannedCourseTrack {
  course: string;
  unit: string;
  topics: string[];
  note: string;
}

export interface Evidence {
  id: string;
  source: string;
  locator: string;
  quote: string;
  sourceUrl?: string;
  kind?: "fixture" | "verified";
}

export interface Criterion {
  criterionId: string;
  title: string;
  description: string;
  maxScore: number;
  isCore: boolean;
  evidenceIds: string[];
  partialScoreRule: string;
}

export interface Judgment {
  code: string;
  title: string;
  criterionId: string;
  verdict: Verdict;
  score: number | null;
  reason: string;
  evidence: Evidence[];
  highlight?: string;
  highlightRange?: { start: number; end: number };
}

export interface BaseEvaluation {
  id: string;
  phase: Phase;
  rubricVersion: string;
  total: number | null;
  passed: boolean | null;
  judgments: Judgment[];
  summary: string;
  nextAction: "CONTINUE" | "REVISE" | "REQUEST_REVIEW" | "FINISH";
}

export interface MockEvaluation extends BaseEvaluation {
  origin?: "mock";
  decision?: "PASS" | "RETRY" | "HOLD";
  citations?: { sourceId: string; page: string; excerpt: string }[];
  holdReason?: string;
  metacognitiveGap?: number;
  metacognitiveRisk?: MetacognitiveRisk;
  hintForNextStep?: string;
}

export interface LiveEvaluation extends BaseEvaluation {
  origin: "live";
  decision: "PASS" | "RETRY" | "HOLD";
  citations: { sourceId: string; page: string; excerpt: string }[];
  holdReason?: string;
  metacognitiveGap?: number;
  metacognitiveRisk?: MetacognitiveRisk;
  hintForNextStep?: string;
}

export type Evaluation = MockEvaluation | LiveEvaluation;

export interface ScenarioStep {
  questionId?: string;
  rubricId?: string;
  phase: Phase;
  question: string;
  sampleAnswer?: string;
  evaluationKey: string;
  nextPhase?: Phase;
}

export interface Scenario {
  id: ScenarioId;
  demoId: string;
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
  round?: number;
  phase: Phase;
  question: string;
  answer: string;
  selfScore: number | null;
  evaluatedAnswer: string;
  isSampleAnswer: boolean;
  evaluationSource?: EvaluationSource;
  rubricId?: string;
  verificationStatus?: VerificationStatus;
  assisted: boolean;
  hintCount?: number;
  submittedAt: string;
  evaluation: Evaluation;
}

export interface LearningSession {
  id: string;
  scenarioId: ScenarioId;
  conceptId: string;
  learningMode?: LearningMode;
  parentSessionId?: string;
  stepIndex: number;
  stepRound?: number;
  status: SessionStatus;
  hintLevel: number;
  draft: string;
  selfScore: number | null;
  mode?: "guided" | "free";
  origin?: "sample" | "user";
  learningStatus?: "NOT_STARTED" | "NEEDS_CORRECTION" | "EXPLANATION_PASSED" | "REVISION_PASSED" | "TRANSFER_PASSED" | "REVIEW_REQUIRED";
  attempts: Attempt[];
  startedAt: string;
  updatedAt: string;
}

export interface DemoState {
  version: 2 | 3;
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
    | "재설명 통과"
    | "응용 통과";
  source: "live" | "experience" | "sample" | "unverified" | "none";
  mastery: number | null;
  liveMastery: number | null;
  explanationScore: number | null;
  revisionScore: number | null;
  transferScore: number | null;
  selfScore: number | null;
  gap: number | null;
  misconceptionCount: number;
  missingCoreCount: number;
  attempts: number;
  liveAttempts: number;
  lastAt: string | null;
}

export interface LearningService {
  getState(): Promise<DemoState>;
  chooseScenario(scenarioId: ScenarioId): Promise<DemoState>;
  chooseConcept(conceptId: string): Promise<DemoState>;
  startSession(
    scenarioId: ScenarioId,
    conceptId?: string,
    mode?: "guided" | "free",
    learningMode?: LearningMode,
    parentSessionId?: string,
  ): Promise<LearningSession>;
  saveDraft(
    sessionId: string,
    draft: string,
    selfScore: number | null,
  ): Promise<LearningSession>;
  submitAnswer(
    sessionId: string,
    answer: string,
    selfScore: number | null,
  ): Promise<LearningSession>;
  requestHint(sessionId: string): Promise<LearningSession>;
  continueSession(sessionId: string): Promise<LearningSession>;
  pauseSession(sessionId: string): Promise<LearningSession>;
  resumeSession(sessionId: string): Promise<LearningSession>;
  reset(): Promise<DemoState>;
  loadSampleHistory(): Promise<DemoState>;
  clearSampleHistory(): Promise<DemoState>;
}
