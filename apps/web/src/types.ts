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
  | "local_ai_user"
  | "mock_sample"
  | "mock_free_ungraded"
  | "self_check"
  | "legacy_unverified";
export type VerificationStatus =
  | "verified_live"
  | "verified_local_ai"
  | "demo_simulated"
  | "ungraded_free"
  | "self_checked"
  | "hold"
  | "legacy_unverified";
export type LearningVerificationStatus =
  | "unlearned"
  | "ungraded"
  | "self_checked"
  | "partial_verified"
  | "explanation_verified"
  | "transfer_verified"
  | "full_journey_verified"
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
  | "local_ai_only"
  | "mock_only"
  | "mixed"
  | "ungraded_only"
  | "sample"
  | "empty";
export type DataFilter = "all" | "live" | "local_ai" | "mock" | "sample";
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

export type QuestionType =
  | "definition"
  | "mechanism"
  | "comparison"
  | "rationale"
  | "execution_order"
  | "real_case"
  | "misconception_check"
  | "transfer";

export type EvaluationCapability =
  | "live_and_demo"
  | "demo_only"
  | "curated_self_check"
  | "user_self_check";

export type MaterialProcessingStatus =
  | "pending"
  | "extracting"
  | "ready"
  | "image_scan_detected"
  | "error";

export type MaterialPersistenceStatus =
  | "pending"
  | "persisted"
  | "temporary"
  | "failed"
  | "missing_content";

export type OperationStatus =
  | "PENDING"
  | "COMMITTED"
  | "RECOVERY_REQUIRED"
  | "RECOVERING"
  | "ROLLED_BACK"
  | "FAILED";

export interface MaterialOperationSteps {
  chunksWritten?: boolean;
  workspaceCommitted?: boolean;
  chunksDeleted?: boolean;
  metadataDeleted?: boolean;
}

export interface MaterialOperation {
  operationId: string;
  type: "IMPORT" | "DELETE" | "DELETE_SUBJECT";
  documentId: string;
  subjectId?: string;
  targetMaterialIds?: string[];
  deletedMaterialIds?: string[];
  status: OperationStatus;
  steps?: MaterialOperationSteps;
  ownerTabId?: string;
  leaseExpiresAt?: string;
  recoveryAttempts?: number;
  createdConceptIds: string[];
  createdQuestionIds?: string[];
  createdChunkIds: string[];
  startedAt: string;
  updatedAt: string;
  compensated?: boolean;
  errorMessage?: string;
}

export type EvidenceSearchStatus =
  | "ok"
  | "empty"
  | "idb_error"
  | "cached_partial"
  | "temporary_only";

export type RetrievalExecutionMode =
  | "hybrid_reranked"
  | "hybrid_only"
  | "keyword_only"
  | "local_keyword"
  | "retrieval_failed";

export type MaterialIndexStatus =
  | "NOT_INDEXED"
  | "INDEXING"
  | "READY"
  | "STALE"
  | "FAILED"
  | "DELETING";

export interface WorkflowEvent {
  runId: string;
  sequence: number;
  stage: string;
  stageLabel?: string;
  status:
    | "pending"
    | "running"
    | "completed"
    | "failed"
    | "skipped"
    | "cancelled";
  startedAt?: string;
  finishedAt?: string;
  elapsedMs?: number;
  summary?: string;
}

export type EvidenceGroundingKind =
  | "verbatim_quote"
  | "ai_summary"
  | "related_excerpt"
  | "unverified";

export interface LocalContractCriterion {
  id: string;
  keyword: string;
  description: string;
  weight: number;
  required: boolean;
  evidenceIds: string[];
  sourceQuote?: string;
  groundingKind?: EvidenceGroundingKind;
}

export interface CriterionGroundingItem {
  criterionId: string;
  required: boolean;
  evidenceIdsValid: boolean;
  quoteVerified: boolean;
  exactSubstringMatch?: boolean;
  groundingKind?: EvidenceGroundingKind;
  quoteCoverage: number;
  lexicalSupport: number;
  remappedEvidenceIds: string[];
  note: string;
}

export interface GroundingReport {
  passed: boolean;
  questionAligned: boolean;
  requiredCriteriaPreserved: boolean;
  verifiedCriterionCount: number;
  totalCriterionCount: number;
  quoteCoverageThreshold: number;
  lexicalSupportThreshold: number;
  items: CriterionGroundingItem[];
  failureReasons: string[];
  disclaimer: string;
}

export interface BlueprintConceptItem {
  order: number;
  title: string;
  learningGoal: string;
  explainQuestion: string;
  sourcePages: number[];
  anchorChunkIds: string[];
}

export interface MaterialBlueprintResponse {
  documentId: string;
  inferredSubjectName: string;
  documentTitle: string;
  summaryOneLine: string;
  concepts: BlueprintConceptItem[];
  samplingStrategy: "full_document" | "toc_and_stratified";
  sampledSourcePages?: number[];
  includedChunkCount: number;
  totalChunkCount: number;
  totalPages: number;
  modelName: string;
  modelDigest?: string | null;
  durationMs: number;
}

export interface LocalEvaluationContract {
  contractId: string;
  version: number;
  conceptId: string;
  subjectId: string;
  questionId: string;
  questionText: string;
  phase: Phase;
  rubricId: string;
  rubricVersion: string;
  rubricScope: RubricScope;
  criteria: LocalContractCriterion[];
  evidenceSnapshotIds: string[];
  documentVersions: { documentId: string; version: number; contentHash: string }[];
  trustLevel: "auto_verified_from_pdf" | "user_reviewed_material";
  learningGoal?: string;
  possibleMisconceptions?: string[];
  transferQuestion?: string;
  groundingReport?: GroundingReport | null;
  contentHash: string;
  createdAt: string;
}

export type MaterialSourceType =
  | "pdf_upload"
  | "text_paste"
  | "sample_fixture"
  | "manual_note";

export type EvidenceSourceType =
  | "demo_fixture"
  | "official_doc"
  | "user_material"
  | "user_authored";

export interface Subject {
  id: string;
  name: string;
  description: string;
  accent: string;
  isBuiltIn: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface LearningUnit {
  id: string;
  subjectId: string;
  name: string;
  order: number;
}

export interface LearningMaterial {
  id: string;
  subjectId: string;
  title: string;
  fileName?: string;
  sourceType: MaterialSourceType;
  contentHash: string;
  byteSize: number;
  pageCount: number;
  chunkCount: number;
  charCount: number;
  processingStatus: MaterialProcessingStatus;
  persistenceStatus?: MaterialPersistenceStatus;
  processingNote?: string;
  inferredSubjectName?: string;
  summaryOneLine?: string;
  blueprintStatus?: "pending" | "ready" | "fallback_rule" | "failed";
  samplingStrategy?: "full_document" | "toc_and_stratified";
  sampledSourcePages?: number[];
  lowTextSlideWarning?: string;
  isSampleMaterial?: boolean;
  sampleDisclaimer?: string;
  version: number;
  linkedConceptIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface MaterialChunk {
  chunkId: string;
  documentId: string;
  subjectId: string;
  pageNumber: number;
  paragraphIndex: number;
  charStart: number;
  charEnd: number;
  text: string;
  heading?: string;
  processingStatus: MaterialProcessingStatus;
  version: number;
}

export interface ConceptCandidate {
  candidateId: string;
  documentId: string;
  name: string;
  sourceReason:
    | "title"
    | "heading"
    | "repeated_term"
    | "glossary"
    | "user_selection";
  sourceReasonLabel: string;
  matchedConceptId?: string;
  chunkIds: string[];
  pageNumbers: number[];
  excerpt: string;
  frequency: number;
  selected: boolean;
}

export interface EvidenceRecord {
  id: string;
  materialName: string;
  documentId: string;
  pageNumber: number | null;
  locator: string;
  chunkId: string;
  excerpt: string;
  evidenceType: EvidenceSourceType;
  reviewStatus:
    | "demo_only"
    | "curated_reference"
    | "unverified_candidate"
    | "user_checked";
  sourceUrl?: string;
  matchedTerms?: string[];
  score?: number;
}

export interface StudyPlan {
  id: string;
  title: string;
  subjectId: string;
  unitName?: string;
  conceptIds: string[];
  targetDate: string;
  /** Whether `targetDate` itself is included as a study day (default true). */
  includeTargetDate?: boolean;
  availableMinutesPerDay: number;
  estimatedMinutesPerConcept: number;
  completedConceptIds: string[];
  status: "active" | "completed";
  createdAt: string;
  updatedAt: string;
}

export interface Concept {
  id: string;
  code: string;
  title: string;
  subjectId?: string;
  course: string;
  unitId?: string;
  unit?: string;
  quickQuestion?: string;
  quickQuestionId?: string;
  explainQuestion?: string;
  transferQuestion?: string;
  description: string;
  definition?: string;
  accent: string;
  isBuiltIn?: boolean;
  evaluationCapability?: EvaluationCapability;
  linkedMaterialIds?: string[];
  linkedChunkIds?: string[];
  learningGoal?: string;
  recommendedOrder?: number;
  sourcePages?: number[];
  originType?: "pdf_ai_blueprint" | "pdf_rule_fallback" | "user_manual" | "builtin_demo";
  sourceNote?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type LearningConcept = Concept;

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
  /** Original passage delivered to the model. Never reconstructed from an AI summary. */
  sourcePassage?: string;
  documentVersion?: number;
  criterionTitle?: string;
  sourceUrl?: string;
  kind?: "fixture" | "verified";
  evidenceType?: EvidenceSourceType;
  groundingKind?: EvidenceGroundingKind;
  documentId?: string;
  pageNumber?: number | null;
  chunkId?: string;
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

export type SelfCheckStatus =
  | "unchecked"
  | "understood"
  | "partial"
  | "needs_review";

export interface SelfCheckCriterion {
  id: string;
  questionId: string;
  title: string;
  description: string;
  required: boolean;
  evidenceIds: string[];
  version: string;
}

export interface SelfCheckItem {
  criterionId: string;
  title: string;
  description?: string;
  required?: boolean;
  evidenceIds?: string[];
  version?: string;
  status: SelfCheckStatus;
  /** True only for migrated pre-v3.1 `partial` items whose explicit user choice cannot be verified. */
  legacyDefaultUncertain?: boolean;
}

export interface AttemptQuestionSnapshot {
  questionId?: string;
  questionText: string;
  rubricId?: string;
  rubricScope: RubricScope;
  rubricVersion?: string;
  criteriaVersion?: string;
}

export interface LearningQuestion {
  id: string;
  questionId?: string;
  conceptId: string;
  questionType?: QuestionType;
  scope: RubricScope;
  rubricScope?: RubricScope;
  phase: Phase;
  question: string;
  questionText?: string;
  rubricId: string;
  rubricVersion?: string;
  criteriaVersion?: string;
  targetCriterionIds: string[];
  selfCheckCriteria?: SelfCheckCriterion[];
  evidenceIds?: string[];
  difficulty?: "basic" | "intermediate" | "transfer";
  questionSource?:
    | "curated_demo"
    | "curated_official_ref"
    | "template_draft"
    | "user_authored";
  verificationStatus?: "verified_rubric" | "demo_fixture" | "self_check_only";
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
  conceptId?: string;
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
  /** True whenever sample auto-fill or sample text was used, even if edited or later submitted in Live AI mode. */
  usedSampleAnswer?: boolean;
  evaluationSource: EvaluationSource;
  verificationStatus: VerificationStatus;
  assisted: boolean;
  hintCount?: number;
  submittedAt: string;
  /** Immutable snapshot of question & rubric scope/version at submission time (Task 14). */
  questionSnapshot?: AttemptQuestionSnapshot;
  /** Provenance metadata for real AI evaluations (Gemini Live vs Ollama Local AI — v3.5 5.2). */
  provider?: "gemini" | "ollama" | "mock" | "self_check";
  modelName?: string;
  modelDigest?: string;
  contractId?: string;
  contractVersion?: number;
  contractTrustLevel?: "static_db" | "auto_verified_from_pdf" | "user_reviewed_material";
  evidenceSnapshotId?: string;
  documentVersions?: LocalEvaluationContract["documentVersions"];
  policyVersion?: string;
  retrievalMode?: RetrievalExecutionMode;
  evaluatedAt?: string;
  /** Self-check checklist results for user-authored or rubric-referenced self-check sessions (never generates AI score). */
  selfCheckItems?: SelfCheckItem[];
  selfCheckCompleted?: boolean;
  selfCheckSkipped?: boolean;
  selfCheckNote?: string;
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
  basisSource?: "live" | "local_ai" | "mock_experience";
  reasonText?: string;
}

export interface SessionStartContext {
  subjectId?: string;
  subjectTitleSnapshot?: string;
  conceptTitleSnapshot?: string;
  materialId?: string;
  materialTitleSnapshot?: string;
  customQuestionId?: string;
  customQuestionText?: string;
  customTransferQuestionText?: string;
  sessionEvaluationMode?: "demo_scenario" | "self_check" | "live_ai";
}

export interface LearningSession {
  id: string;
  /** A failed transfer preparation is distinct from a skipped or ungraded attempt. */
  transferPreparationFailed?: boolean;
  scenarioId: ScenarioId;
  conceptId: string;
  subjectId?: string;
  subjectTitleSnapshot?: string;
  conceptTitleSnapshot?: string;
  materialId?: string;
  materialTitleSnapshot?: string;
  customQuestionId?: string;
  customQuestionText?: string;
  customTransferQuestionText?: string;
  sessionEvaluationMode?: "demo_scenario" | "self_check" | "live_ai";
  learningMode?: LearningMode;
  parentSessionId?: string;
  reviewTargetCriterionIds?: string[];
  reviewQuestionId?: string;
  reviewBasisSource?: "live" | "local_ai" | "mock_experience";
  reviewReasonText?: string;
  stepIndex: number;
  stepRound?: number;
  status: SessionStatus;
  hintLevel: number;
  draft: string;
  /** Persists whether the current step draft was populated from a sample answer; editing text does not auto-clear it. */
  draftUsedSampleAnswer?: boolean;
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

export interface WorkspaceState {
  version: 1;
  customSubjects: Subject[];
  editedSubjectOverrides: Record<string, { name: string; description: string }>;
  customConcepts: LearningConcept[];
  editedConceptOverrides: Record<
    string,
    Partial<
      Pick<
        LearningConcept,
        "title" | "unit" | "description" | "explainQuestion" | "quickQuestion"
      >
    >
  >;
  deletedConceptIds: string[];
  materials: LearningMaterial[];
  customQuestions: LearningQuestion[];
  studyPlans: StudyPlan[];
}

export interface DemoState {
  version: 2 | 3 | 4 | 5;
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
    | "자기점검"
    | "학습 중"
    | "교정 필요"
    | "판정 보류"
    | "부분 검증"
    | "설명 통과"
    | "재설명 통과"
    | "응용 통과"
    | "체험 완료";
  verificationStatus?: LearningVerificationStatus;
  source:
    | "live"
    | "local_ai"
    | "experience"
    | "mixed"
    | "sample"
    | "self_check"
    | "unverified"
    | "none";
  /** Full-explanation mastery percent (null when no full_explanation evaluation exists; NEVER substitutes quick_check). */
  mastery: number | null;
  liveMastery: number | null;
  quickCheckScore: number | null;
  quickCheckPercent: number | null;
  explanationScore: number | null;
  revisionScore: number | null;
  targetedReviewScore: number | null;
  targetedReviewPercent: number | null;
  transferScore: number | null;
  transferPercent: number | null;
  selfScore: number | null;
  gap: number | null;
  misconceptionCount: number;
  missingCoreCount: number;
  attempts: number;
  liveAttempts: number;
  ungradedAttempts?: number;
  selfCheckAttempts?: number;
  lastAt: string | null;
}

export interface SaveDraftOptions {
  usedSampleAnswer?: boolean;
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
    context?: SessionStartContext,
  ): Promise<LearningSession>;
  saveDraft(
    sessionId: string,
    draft: string,
    selfScore: number | null,
    options?: SaveDraftOptions,
  ): Promise<LearningSession>;
  submitAnswer(
    sessionId: string,
    answer: string,
    selfScore: number | null,
  ): Promise<LearningSession>;
  submitSelfCheckAnswer?(
    sessionId: string,
    answer: string,
    selfScore: number | null,
  ): Promise<LearningSession>;
  updateSelfCheck?(
    sessionId: string,
    attemptId: string,
    items: NonNullable<Attempt["selfCheckItems"]>,
    note?: string,
  ): Promise<LearningSession>;
  requestHint(sessionId: string): Promise<LearningSession>;
  continueSession(
    sessionId: string,
    options?: { skipSelfCheck?: boolean },
  ): Promise<LearningSession>;
  pauseSession(sessionId: string): Promise<LearningSession>;
  resumeSession(sessionId: string): Promise<LearningSession>;
  reset(): Promise<DemoState>;
  loadSampleHistory(): Promise<DemoState>;
  clearSampleHistory(): Promise<DemoState>;
}
