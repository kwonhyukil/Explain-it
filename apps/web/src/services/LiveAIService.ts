import type { LiveEvaluation, Phase, RubricScope } from "../types";
import { resolveEvaluationContract } from "../data/evaluationContracts";
import { liveRubricFor } from "../data/liveRubrics";
import { evaluatePolicy, type Candidate } from "./PolicyEngine";

export interface LiveEvaluateOptions {
  /** Retained for call-site display metadata only; NEVER sent to server as trusted grading prompt. */
  question?: string;
  questionId?: string;
  rubricId?: string;
  rubricScope?: RubricScope;
  externalProcessingConfirmed?: true;
  /** Optional criterion IDs to emphasize in server-approved REVISE template. */
  revisionFocusCriterionIds?: string[];
}

export type LiveAIErrorCode =
  | "UNSUPPORTED_CONCEPT"
  | "CONTRACT_MISMATCH"
  | "EMPTY_OR_SHORT"
  | "SERVER_UNREACHABLE"
  | "API_KEY_MISSING"
  | "RATE_LIMIT"
  | "TIMEOUT"
  | "INVALID_RESPONSE"
  | "SERVER_ERROR";

export class LiveAIError extends Error {
  readonly code: LiveAIErrorCode;
  readonly recoverable: boolean;

  constructor(code: LiveAIErrorCode, message: string, recoverable = true) {
    super(message);
    this.name = "LiveAIError";
    this.code = code;
    this.recoverable = recoverable;
  }
}

export const DEFAULT_LIVE_TIMEOUT_MS = 15_000;

function apiEvaluateUrl(): string {
  const base = (import.meta.env.VITE_API_BASE_URL ?? "").trim().replace(/\/+$/, "");
  return `${base}/api/v1/evaluate`;
}

export async function evaluateLive(
  conceptId: string,
  phase: Phase,
  answer: string,
  selfScore: number | null,
  attemptCount = 1,
  timeoutMs = DEFAULT_LIVE_TIMEOUT_MS,
  options?: LiveEvaluateOptions,
): Promise<LiveEvaluation & { modelName?: string }> {
  if (!answer.trim()) {
    throw new LiveAIError("EMPTY_OR_SHORT", "설명을 입력한 뒤 제출해 주세요.");
  }

  const rubric = liveRubricFor(conceptId, phase, {
    rubricId: options?.rubricId,
    scope: options?.rubricScope,
  });
  const contract = resolveEvaluationContract(conceptId, phase, {
    questionId: options?.questionId,
    rubricId: options?.rubricId ?? rubric?.rubricId,
    rubricScope: options?.rubricScope ?? rubric?.scope,
  });
  if (!rubric || !contract) {
    throw new LiveAIError(
      "UNSUPPORTED_CONCEPT",
      "이 개념 또는 질문은 현재 서버 평가 계약에 등록된 실제 AI 평가 대상이 아닙니다. Mock 모드(체험 모드)를 선택해 주세요.",
    );
  }

  const requestBody: Record<string, unknown> = {
    concept_id: contract.conceptId,
    question_id: contract.questionId,
    rubric_id: contract.rubricId,
    rubric_version: contract.rubricVersion,
    rubric_scope: contract.rubricScope,
    phase: contract.phase,
    answer,
    external_processing_confirmed: options?.externalProcessingConfirmed === true,
  };
  if (
    contract.phase === "REVISE" &&
    options?.revisionFocusCriterionIds &&
    options.revisionFocusCriterionIds.length > 0
  ) {
    const allowedIds = new Set(contract.criteria.map((c) => c.id));
    const filtered = options.revisionFocusCriterionIds.filter((id) =>
      allowedIds.has(id),
    );
    if (filtered.length > 0) {
      requestBody.revision_focus_criterion_ids = filtered;
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(apiEvaluateUrl(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify(requestBody),
    });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new LiveAIError(
        "TIMEOUT",
        "평가 응답 시간이 초과되었습니다. 잠시 후 다시 시도하거나 Mock 모드(체험 모드)로 전환해 주세요.",
      );
    }
    throw new LiveAIError(
      "SERVER_UNREACHABLE",
      "평가 서버(/api/v1/evaluate)에 연결하지 못했습니다. 백엔드 서버를 실행하거나 Mock 모드(체험 모드)로 전환해 주세요.",
    );
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    if (response.status === 400) {
      throw new LiveAIError(
        "CONTRACT_MISMATCH",
        "평가 질문·루브릭 계약이 서버 정의와 일치하지 않아 요청이 거부되었습니다. 화면을 새로고침하거나 Mock 모드(체험 모드)를 이용해 주세요.",
      );
    }
    if (response.status === 422) {
      throw new LiveAIError(
        "EMPTY_OR_SHORT",
        "답변 형식이 올바르지 않거나 최대 길이(4,000자)를 초과했습니다. 내용을 확인한 뒤 다시 제출해 주세요.",
      );
    }
    if (response.status === 429) {
      throw new LiveAIError(
        "RATE_LIMIT",
        "평가 요청 한도에 도달했습니다. 잠시 후 다시 시도하거나 Mock 모드(체험 모드)로 전환해 주세요.",
      );
    }
    if (response.status === 503) {
      throw new LiveAIError(
        "API_KEY_MISSING",
        "Gemini 서버 설정을 운영자에게 확인해 주세요. Mock 모드(체험 모드)로 전환해 시연을 계속할 수 있습니다.",
      );
    }
    if (response.status === 502) {
      throw new LiveAIError(
        "INVALID_RESPONSE",
        "AI 평가 응답 검증 또는 업스트림 호출에 실패했습니다. 작성한 초안은 보존되었으니 잠시 후 다시 시도하거나 Mock 모드(체험 모드)로 전환해 주세요.",
      );
    }
    throw new LiveAIError(
      "SERVER_ERROR",
      `실제 AI 평가 요청이 실패했습니다 (${response.status}). 잠시 후 다시 시도하거나 Mock 모드(체험 모드)로 전환해 주세요.`,
    );
  }

  try {
    const data = (await response.json()) as { candidate?: Candidate; modelName?: unknown };
    if (!data || !data.candidate) throw new Error("empty");
    const evaluation = evaluatePolicy({
      candidate: data.candidate,
      rubric,
      answer,
      answerLength: answer.trim().length,
      selfScore,
      phase,
      attemptCount,
    });
    return typeof data.modelName === "string" ? { ...evaluation, modelName: data.modelName } : evaluation;
  } catch {
    throw new LiveAIError(
      "INVALID_RESPONSE",
      "실제 AI 평가 응답 형식이나 근거를 검증하지 못했습니다. 잠시 후 다시 시도하거나 Mock 모드(체험 모드)로 전환해 주세요.",
    );
  }
}
