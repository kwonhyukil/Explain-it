import type { LiveEvaluation, Phase } from "../types";
import { liveRubricFor } from "../data/liveRubrics";
import { evaluatePolicy, type Candidate } from "./PolicyEngine";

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
): Promise<LiveEvaluation> {
  const rubric = liveRubricFor(conceptId, phase);
  if (!rubric)
    throw new Error("이 개념은 Live AI를 지원하지 않습니다. Mock 모드를 선택해 주세요.");

  let response: Response;
  try {
    response = await fetch(apiEvaluateUrl(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        concept_id: conceptId,
        phase,
        answer,
        approved_sources: rubric.approvedSources,
        rubric_items: rubric.rubricItems,
      }),
    });
  } catch {
    throw new Error(
      "평가 서버(/api/v1/evaluate)에 연결하지 못했습니다. 백엔드 서버를 실행하거나 Mock 모드로 전환해 주세요.",
    );
  }

  if (!response.ok) {
    if (response.status === 429) {
      throw new Error(
        "Gemini 호출 한도에 도달했습니다. 잠시 후 다시 시도하거나 Mock 모드로 전환해 주세요.",
      );
    }
    if (response.status === 503) {
      throw new Error(
        "서버에 Gemini API 키가 설정되지 않았습니다. Mock 모드로 전환해 시연을 계속할 수 있습니다.",
      );
    }
    throw new Error(
      `Live AI 평가 요청이 실패했습니다 (${response.status}). Mock 모드로 전환해 주세요.`,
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
    throw new Error(
      "Live AI 평가 형식이나 근거를 검증하지 못했습니다. Mock 모드로 전환해 주세요.",
    );
  }
}
