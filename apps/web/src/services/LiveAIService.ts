import type { LiveEvaluation, Phase, RubricScope } from "../types";
import { liveRubricFor } from "../data/liveRubrics";
import { evaluatePolicy, type Candidate } from "./PolicyEngine";

export interface LiveEvaluateOptions {
  question?: string;
  questionId?: string;
  rubricId?: string;
  rubricScope?: RubricScope;
}

export type LiveAIErrorCode =
  | "UNSUPPORTED_CONCEPT"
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
): Promise<LiveEvaluation> {
  if (!answer.trim()) {
    throw new LiveAIError("EMPTY_OR_SHORT", "설명을 입력한 뒤 제출해 주세요.");
  }

  const rubric = liveRubricFor(conceptId, phase, {
    rubricId: options?.rubricId,
    scope: options?.rubricScope,
  });
  if (!rubric) {
    throw new LiveAIError(
      "UNSUPPORTED_CONCEPT",
      "이 개념은 현재 실제 AI 평가를 지원하지 않습니다. Mock 모드(체험 모드)를 선택해 주세요.",
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(apiEvaluateUrl(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        concept_id: conceptId,
        phase,
        question: options?.question,
        question_id: options?.questionId,
        rubric_id: rubric.rubricId,
        rubric_scope: rubric.scope,
        answer,
        approved_sources: rubric.approvedSources,
        rubric_items: rubric.rubricItems,
      }),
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
    if (response.status === 429) {
      throw new LiveAIError(
        "RATE_LIMIT",
        "Gemini 호출 한도에 도달했습니다. 잠시 후 다시 시도하거나 Mock 모드(체험 모드)로 전환해 주세요.",
      );
    }
    if (response.status === 503) {
      throw new LiveAIError(
        "API_KEY_MISSING",
        "서버에 Gemini API 키가 설정되지 않았습니다. Mock 모드(체험 모드)로 전환해 시연을 계속할 수 있습니다.",
      );
    }
    throw new LiveAIError(
      "SERVER_ERROR",
      `실제 AI 평가 요청이 실패했습니다 (${response.status}). 잠시 후 다시 시도하거나 Mock 모드(체험 모드)로 전환해 주세요.`,
    );
  }

  try {
    const data = (await response.json()) as { candidate?: Candidate };
    if (!data || !data.candidate) throw new Error("empty");
    return evaluatePolicy({
      candidate: data.candidate,
      rubric,
      answerLength: answer.trim().length,
      selfScore,
      phase,
      attemptCount,
    });
  } catch {
    throw new LiveAIError(
      "INVALID_RESPONSE",
      "실제 AI 평가 응답 형식이나 근거를 검증하지 못했습니다. 잠시 후 다시 시도하거나 Mock 모드(체험 모드)로 전환해 주세요.",
    );
  }
}
