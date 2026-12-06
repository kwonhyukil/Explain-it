export type Phase = "EXPLAIN" | "REVISE" | "TRANSFER";
export type Verdict = "MATCH" | "MISSING" | "MISCONCEPTION" | "HOLD";
export type MetacognitiveRisk =
  | "OVERCONFIDENT"
  | "CALIBRATED"
  | "UNDERCONFIDENT";
export type LearningMode = "quick_check" | "deep" | "review";
export type RubricScope =
  | "quick_check"
  | "full_explanation"
  | "transfer"
  | "targeted_review";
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
export type LearningVerificationStatus =
  | "unlearned"
  | "ungraded"
  | "hold"
  | "passed"
  | "failed"
  | "demo_completed";
export type DemoFlowStatus =
  | "NOT_STARTED"
  | "NEEDS_CORRECTION"
  | "EXPLANATION_PASSED"
  | "REVISION_PASSED"
  | "TRANSFER_PASSED"
  | "REVIEW_REQUIRED";
export type SessionSourceSummary =
  | "live_only"
  | "mock_only"
  | "mixed"
  | "ungraded_only"
  | "sample"
  | "empty";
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
  quickQuestionId?: string;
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
  weight?: number;
  isCore: boolean;
  evidenceIds: string[];
  partialScoreRule: string;
}

export interface RubricDefinition {
  id: string;
  conceptId: string;
  scope: RubricScope;
  version: string;
  maxScore: number;
  passThreshold: number;
  criteria: Criterion[];
}

export interface LearningQuestion {
  id: string;
  conceptId: string;
  scope: RubricScope;
  phase: Phase;
  question: string;
  rubricId: string;
  targetCriterionIds: string[];
  sampleAnswerId?: string;
}

export interface ReviewQuestion {
  id: string;
  conceptId: string;
  targetCriterionIds: string[];
  question: string;
  rubricId: string;
  difficulty: "basic" | "intermediate" | "transfer";
  approvedEvidenceIds: string[];
  evidenceKind: "fixture" | "verified";
  sampleAnswerId?: string;
  sampleAnswer?: string;
  evaluationKey?: string;
}

export interface Judgment {
  code: string;
  title: string;
  criterionId: string;
  verdict: Verdict;
  score: number | null;
  maxScore?: number;
  weight?: number;
  reason: string;
  evidence: Evidence[];
  highlight?: string;
  highlightRange?: { start: number; end: number };
}

export interface BaseEvaluation {
  id: string;
  phase: Phase;
  rubricId?: string;
  rubricScope?: RubricScope;
  rubricVersion: string;
  maxScore?: number;
  scorePercent?: number | null;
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
  rubricScope?: RubricScope;
  targetCriterionIds?: string[];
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
  questionId?: string;
  rubricId?: string;
  rubricScope?: RubricScope;
  targetCriterionIds?: string[];
  question: string;
  answer: string;
  selfScore: number | null;
  evaluatedAnswer: string;
  demoSampleAnswer?: string;
  isSampleAnswer: boolean;
  evaluationSource: EvaluationSource;
  verificationStatus: VerificationStatus;
  assisted: boolean;
  hintCount?: number;
  submittedAt: string;
  /** Actual Live AI evaluation of the user's own answer (null unless evaluationSource === "live_user"). */
  userEvaluation: LiveEvaluation | null;
  /** Demo/simulation evaluation for mock sample answers or reference-only display on ungraded free input. */
  demoEvaluation?: MockEvaluation;
  /**
   * Effective evaluation for analytics/scoring of this attempt's source:
   * - live_user: equals userEvaluation
   * - mock_sample: equals demoEvaluation
   * - mock_free_ungraded / legacy_unverified: null (NEVER attaches demo evaluation as user score!)
   */
  evaluation: Evaluation | null;
}

export interface ReviewSessionOptions {
  targetCriterionIds?: string[];
  reviewQuestionId?: string;
  basisSource?: "live" | "mock_experience";
  reasonText?: string;
}

export interface LearningSession {
  id: string;
  scenarioId: ScenarioId;
  conceptId: string;
  learningMode?: LearningMode;
  parentSessionId?: string;
  reviewTargetCriterionIds?: string[];
  reviewQuestionId?: string;
  reviewBasisSource?: "live" | "mock_experience";
  reviewReasonText?: string;
  stepIndex: number;
  stepRound?: number;
  status: SessionStatus;
  hintLevel: number;
  draft: string;
  selfScore: number | null;
  mode?: "guided" | "free";
  origin?: "sample" | "user";
  learningStatus?: DemoFlowStatus;
  demoFlowStatus?: DemoFlowStatus;
  learningVerificationStatus?: LearningVerificationStatus;
  attempts: Attempt[];
  startedAt: string;
  updatedAt: string;
}

export interface DemoState {
  version: 2 | 3 | 4;
  sessions: LearningSession[];
  activeSessionId: string | null;
  selectedScenarioId: ScenarioId;
  selectedConceptId: string;
}

export interface ConceptProgress {
  conceptId: string;
  status:
    | "미시작"
    | "미평가"
    | "학습 중"
    | "교정 필요"
    | "판정 보류"
    | "설명 통과"
    | "재설명 통과"
    | "응용 통과"
    | "체험 완료";
  verificationStatus?: LearningVerificationStatus;
  source: "live" | "experience" | "mixed" | "sample" | "unverified" | "none";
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
  ungradedAttempts?: number;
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
    reviewOptions?: ReviewSessionOptions,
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
