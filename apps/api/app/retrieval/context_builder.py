"""Token-budgeted context assembly with explicit truncation and required-evidence tracking (Spec 13.2).

Important honesty guarantee:
- Uses conservative character-to-token heuristic (~2.0 chars/token for mixed Korean/Japanese/code text)
  and explicitly labels it as an estimated budget rather than an exact tokenizer count.
- Tracks delivered vs dropped evidence IDs and flags `missing_required_evidence` so the orchestrator
  NEVER silently discards required evidence and produces a normal PASS/FAIL score (RAG-10).
"""

from __future__ import annotations

from dataclasses import dataclass, field


def estimate_tokens_conservative(text: str) -> int:
    """Conservative upper-bound token estimate (~2.0 chars/token for Korean/Japanese/technical text)."""
    if not text:
        return 0
    return max(1, (len(text) + 1) // 2)


@dataclass
class BuiltContext:
    approved_sources: list[dict[str, str]]
    delivered_evidence_ids: set[str]
    dropped_evidence_ids: list[str]
    missing_required_criterion_ids: list[str]
    estimated_input_tokens: int
    input_token_budget: int
    budget_basis: str = "conservative_char_estimate_not_exact_tokenizer"
    truncated: bool = False
    warnings: list[str] = field(default_factory=list)


def build_bounded_evaluation_context(
    *,
    question: str,
    answer: str,
    rubric_items: list[dict[str, object]],
    available_evidence: list[dict[str, str]],
    num_ctx: int = 4096,
    max_output_tokens: int = 1024,
    safety_margin_tokens: int = 512,
    system_prompt_reserve_tokens: int = 400,
) -> BuiltContext:
    """Selects approved evidence within `input_token_budget`, prioritizing required criteria first."""
    input_budget = max(
        256,
        num_ctx - max_output_tokens - safety_margin_tokens - system_prompt_reserve_tokens,
    )

    fixed_tokens = estimate_tokens_conservative(question) + estimate_tokens_conservative(answer)
    for item in rubric_items:
        fixed_tokens += estimate_tokens_conservative(str(item.get("keyword", "")))
        fixed_tokens += estimate_tokens_conservative(str(item.get("description", "")))
        fixed_tokens += 24  # JSON structure overhead per item

    remaining_budget = max(0, input_budget - fixed_tokens)

    # Identify evidence IDs referenced by required criteria so they are prioritized first
    required_ev_ids: set[str] = set()
    for item in rubric_items:
        if item.get("required"):
            for eid in item.get("evidenceIds", []):  # type: ignore[union-attr]
                required_ev_ids.add(str(eid))

    prioritized = sorted(
        available_evidence,
        key=lambda ev: (0 if ev["id"] in required_ev_ids else 1),
    )

    delivered: list[dict[str, str]] = []
    delivered_ids: set[str] = set()
    dropped_ids: list[str] = []
    used_evidence_tokens = 0
    truncated = False

    for ev in prioritized:
        ev_tokens = (
            estimate_tokens_conservative(ev.get("text", ""))
            + estimate_tokens_conservative(ev.get("page", ""))
            + 20
        )
        if used_evidence_tokens + ev_tokens <= remaining_budget:
            delivered.append(ev)
            delivered_ids.add(ev["id"])
            used_evidence_tokens += ev_tokens
        else:
            dropped_ids.append(ev["id"])
            truncated = True

    missing_required_criteria: list[str] = []
    for item in rubric_items:
        if not item.get("required"):
            continue
        allowed = [str(eid) for eid in item.get("evidenceIds", [])]  # type: ignore[union-attr]
        if not any(eid in delivered_ids for eid in allowed):
            missing_required_criteria.append(str(item["id"]))

    warnings: list[str] = []
    if truncated:
        warnings.append(
            f"컨텍스트 예산({input_budget} 추정 토큰) 초과로 근거 {len(dropped_ids)}건이 제외되었습니다."
        )
    if missing_required_criteria:
        warnings.append(
            f"필수 평가 항목({', '.join(missing_required_criteria)})의 근거가 컨텍스트에 포함되지 않아 판정 보류가 필요합니다."
        )

    return BuiltContext(
        approved_sources=delivered,
        delivered_evidence_ids=delivered_ids,
        dropped_evidence_ids=dropped_ids,
        missing_required_criterion_ids=missing_required_criteria,
        estimated_input_tokens=fixed_tokens + used_evidence_tokens,
        input_token_budget=input_budget,
        truncated=truncated,
        warnings=warnings,
    )
