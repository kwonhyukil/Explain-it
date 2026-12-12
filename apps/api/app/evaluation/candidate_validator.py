"""Strict post-response candidate cross-validator shared by Gemini and Ollama providers (Spec 13.5).

Verifies:
- Every expected rubric criterion returned exactly once (no missing, duplicate, or unregistered IDs)
- Every non-null `evidenceId` belongs to:
  (a) approved contract evidence IDs
  (b) the specific criterion's allowed `evidenceIds`
  (c) `delivered_evidence_ids` actually included in the model context (when provided)
- Every `MATCHED` item MUST have a valid non-null `evidenceId`
Never silently fixes invalid IDs or relaxes evidence checks!
"""

from __future__ import annotations

from typing import Sequence

from fastapi import HTTPException, status

from app.providers.base import CandidatePayload


class CriterionContractView:
    def __init__(
        self,
        *,
        id: str,
        keyword: str,
        weight: int,
        required: bool,
        evidenceIds: Sequence[str],
    ) -> None:
        self.id = id
        self.keyword = keyword
        self.weight = weight
        self.required = required
        self.evidenceIds = list(evidenceIds)


def verified_student_quotes(
    candidate: CandidatePayload, answer: str
) -> CandidatePayload:
    """Keep only unique, verbatim answer spans. This does not verify semantic relevance."""
    results = []
    for item in candidate.rubricResults:
        quote = item.studentQuote
        if quote is not None:
            start = answer.find(quote)
            # count() would miss overlapping occurrences.
            if item.status == "MISSING" or start < 0 or start != answer.rfind(quote):
                item = item.model_copy(update={"studentQuote": None})
        results.append(item)
    return candidate.model_copy(update={"rubricResults": results})


def validate_candidate_strict(
    candidate: CandidatePayload,
    *,
    criteria: Sequence[CriterionContractView],
    approved_source_ids: set[str],
    delivered_evidence_ids: set[str] | None = None,
    answer: str = "",
) -> CandidatePayload:
    expected_ids = {c.id for c in criteria}
    criteria_by_id = {c.id: c for c in criteria}

    returned_ids = [item.rubricId for item in candidate.rubricResults]
    if len(returned_ids) != len(set(returned_ids)):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Duplicate rubricId returned by model.",
        )

    if set(returned_ids) != expected_ids:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Returned rubricId set does not match approved evaluation contract.",
        )

    for item in candidate.rubricResults:
        criterion = criteria_by_id[item.rubricId]
        if item.evidenceId is not None:
            in_approved = item.evidenceId in approved_source_ids
            in_criterion = item.evidenceId in criterion.evidenceIds
            in_delivered = (
                delivered_evidence_ids is None
                or item.evidenceId in delivered_evidence_ids
            )
            if not (in_approved and in_criterion and in_delivered):
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail="Candidate evidenceId is not allowed or was not delivered in context.",
                )
        if item.status == "MATCHED" and item.evidenceId is None:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="MATCHED criterion requires a valid approved evidenceId.",
            )

    return verified_student_quotes(candidate, answer)
