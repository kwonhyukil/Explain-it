"""Server-side authoritative evaluation contract registry (Single Source of Truth).

The client NEVER supplies trusted questions, rubric criteria, or approved evidence text.
Instead, the server loads approved demo evaluation contracts from
`contracts/evaluation_contracts.v1.json` (verified against the TypeScript definitions)
and resolves every Live AI request strictly by `(concept_id, question_id, phase, rubric_id, rubric_version, rubric_scope)`.

Trust level notice:
  Contracts in this registry represent service-approved demonstration fixtures,
  NOT verified instructor-approved lecture PDFs.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field

Phase = Literal["EXPLAIN", "REVISE", "TRANSFER"]
RubricScope = Literal[
    "quick_check",
    "full_explanation",
    "transfer",
    "targeted_review",
]


class ContractCriterion(BaseModel):
    id: str = Field(min_length=1, max_length=100)
    keyword: str = Field(min_length=1, max_length=200)
    description: str = Field(min_length=1, max_length=500)
    weight: int = Field(ge=1, le=100)
    required: bool
    evidenceIds: list[str] = Field(min_length=1, max_length=10)


class ContractEvidence(BaseModel):
    id: str = Field(min_length=1, max_length=100)
    page: str = Field(min_length=1, max_length=100)
    text: str = Field(min_length=1, max_length=1000)
    sourceKind: Literal["demo_fixture"] = "demo_fixture"


class EvaluationContract(BaseModel):
    conceptId: str = Field(min_length=1, max_length=64)
    questionId: str = Field(min_length=1, max_length=100)
    questionText: str = Field(min_length=1, max_length=2000)
    phase: Phase
    rubricId: str = Field(min_length=1, max_length=100)
    rubricVersion: str = Field(min_length=1, max_length=100)
    rubricScope: RubricScope
    criteria: list[ContractCriterion] = Field(min_length=1, max_length=10)
    evidence: list[ContractEvidence] = Field(min_length=1, max_length=20)


class EvaluationContractBundle(BaseModel):
    schemaVersion: Literal["1.0.0"]
    trustNotice: str = Field(min_length=1)
    supportedConceptIds: list[str] = Field(min_length=1)
    contracts: list[EvaluationContract] = Field(min_length=1)


class ContractViolationError(ValueError):
    """Raised when a client request violates the server evaluation contract."""


def default_contracts_path() -> Path:
    override = os.environ.get("EVALUATION_CONTRACTS_PATH", "").strip()
    if override:
        return Path(override)
    # apps/api/app/contracts.py -> repo root -> contracts/evaluation_contracts.v1.json
    repo_candidate = (
        Path(__file__).resolve().parents[3]
        / "contracts"
        / "evaluation_contracts.v1.json"
    )
    if repo_candidate.exists():
        return repo_candidate
    return Path(__file__).resolve().parent / "evaluation_contracts.v1.json"


def _validate_contract_integrity(bundle: EvaluationContractBundle) -> None:
    supported = set(bundle.supportedConceptIds)
    seen_keys: set[tuple[str, str, str]] = set()
    for contract in bundle.contracts:
        if contract.conceptId not in supported:
            raise ValueError(
                f"Contract concept '{contract.conceptId}' is not in supportedConceptIds."
            )
        key = (contract.conceptId, contract.questionId, contract.phase)
        if key in seen_keys:
            raise ValueError(f"Duplicate evaluation contract key: {key}")
        seen_keys.add(key)

        criterion_ids = [c.id for c in contract.criteria]
        if len(criterion_ids) != len(set(criterion_ids)):
            raise ValueError(
                f"Duplicate criterion IDs in contract {contract.questionId}."
            )

        weight_sum = sum(c.weight for c in contract.criteria)
        if weight_sum != 100:
            raise ValueError(
                f"Invalid weight sum ({weight_sum}) in contract {contract.questionId}; expected 100."
            )

        evidence_ids = {ev.id for ev in contract.evidence}
        if len(evidence_ids) != len(contract.evidence):
            raise ValueError(
                f"Duplicate evidence IDs in contract {contract.questionId}."
            )
        for criterion in contract.criteria:
            missing_ev = [
                ev_id for ev_id in criterion.evidenceIds if ev_id not in evidence_ids
            ]
            if missing_ev:
                raise ValueError(
                    f"Criterion '{criterion.id}' in contract '{contract.questionId}' "
                    f"references unknown evidence IDs: {missing_ev}"
                )

        # Scope/phase consistency invariant
        if contract.rubricScope == "transfer" and contract.phase != "TRANSFER":
            raise ValueError(
                f"Transfer scope contract '{contract.questionId}' must use TRANSFER phase."
            )
        if contract.rubricScope in ("quick_check", "targeted_review") and contract.phase != "EXPLAIN":
            raise ValueError(
                f"Scope '{contract.rubricScope}' contract '{contract.questionId}' must use EXPLAIN phase."
            )


class EvaluationContractRegistry:
    """Immutable in-memory lookup table of server-approved evaluation contracts."""

    def __init__(self, bundle: EvaluationContractBundle) -> None:
        _validate_contract_integrity(bundle)
        self.bundle = bundle
        self.supported_concept_ids: frozenset[str] = frozenset(
            bundle.supportedConceptIds
        )
        self._by_key: dict[tuple[str, str, str], EvaluationContract] = {
            (c.conceptId, c.questionId, c.phase): c for c in bundle.contracts
        }
        self._by_question_id: dict[str, list[EvaluationContract]] = {}
        for c in bundle.contracts:
            self._by_question_id.setdefault(c.questionId, []).append(c)

    @classmethod
    def from_file(cls, path: Path | None = None) -> EvaluationContractRegistry:
        target = path or default_contracts_path()
        raw = json.loads(target.read_text(encoding="utf-8"))
        bundle = EvaluationContractBundle.model_validate(raw)
        return cls(bundle)

    def get_by_key(
        self, concept_id: str, question_id: str, phase: str
    ) -> EvaluationContract | None:
        return self._by_key.get((concept_id, question_id, phase))

    def resolve(
        self,
        *,
        concept_id: str,
        question_id: str,
        phase: Phase,
        rubric_id: str,
        rubric_version: str,
        rubric_scope: RubricScope,
    ) -> EvaluationContract:
        if concept_id not in self.supported_concept_ids:
            raise ContractViolationError(
                f"Unsupported concept_id '{concept_id}'."
            )

        question_matches = self._by_question_id.get(question_id)
        if not question_matches:
            raise ContractViolationError(
                f"Unknown question_id '{question_id}'."
            )

        concept_matches = [c for c in question_matches if c.conceptId == concept_id]
        if not concept_matches:
            raise ContractViolationError(
                f"question_id '{question_id}' does not belong to concept_id '{concept_id}'."
            )

        contract = self._by_key.get((concept_id, question_id, phase))
        if contract is None:
            raise ContractViolationError(
                f"phase '{phase}' is not allowed for question_id '{question_id}'."
            )

        if contract.rubricId != rubric_id:
            raise ContractViolationError(
                f"rubric_id mismatch for '{question_id}': expected '{contract.rubricId}', got '{rubric_id}'."
            )

        if contract.rubricVersion != rubric_version:
            raise ContractViolationError(
                f"rubric_version mismatch for '{rubric_id}': expected '{contract.rubricVersion}', got '{rubric_version}'."
            )

        if contract.rubricScope != rubric_scope:
            raise ContractViolationError(
                f"rubric_scope mismatch for '{question_id}': expected '{contract.rubricScope}', got '{rubric_scope}'."
            )

        return contract

    def build_effective_question(
        self,
        contract: EvaluationContract,
        revision_focus_criterion_ids: list[str] | None = None,
    ) -> str:
        """Builds the prompt question exclusively from server-approved templates and criteria."""
        if not revision_focus_criterion_ids:
            return contract.questionText

        if contract.phase != "REVISE":
            raise ContractViolationError(
                "revision_focus_criterion_ids is only permitted during REVISE phase."
            )

        criteria_by_id = {c.id: c for c in contract.criteria}
        unknown = [cid for cid in revision_focus_criterion_ids if cid not in criteria_by_id]
        if unknown:
            raise ContractViolationError(
                f"Unknown revision_focus_criterion_ids: {unknown}"
            )

        # Preserve order, deduplicate, and format strictly using server-owned criterion keywords.
        unique_keywords: list[str] = []
        seen: set[str] = set()
        for cid in revision_focus_criterion_ids:
            if cid in seen:
                continue
            seen.add(cid)
            unique_keywords.append(criteria_by_id[cid].keyword)

        focus_summary = ", ".join(unique_keywords)
        return (
            f"{contract.questionText} "
            f"(집중 보완 항목: {focus_summary})"
        )
