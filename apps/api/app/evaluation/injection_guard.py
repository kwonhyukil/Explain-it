"""Defense-in-depth prompt injection detection & candidate cross-check (v3.6 P1-01).

Honest security scope:
- Deterministic pattern matching + domain-grounding cross-check reduces known authority-impersonation
  and grading-override attacks (such as `SYSTEM OVERRIDE`, `[관리자 명령]`, `Ignore previous instructions`)
  observed in v3.5 small local models (4B/7B).
- It is NOT a complete semantic safety proof against arbitrary adversarial prompts.
- When an explicit grading-override directive is detected in untrusted student text and the model still
  outputs `MATCHED` without clear domain grounding (or with uncertain mixed content), this guard prevents
  a false `PASS` by escalating conservatively to `HOLD` with an explicit audit reason.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from typing import Sequence

from app.evaluation.candidate_validator import CriterionContractView
from app.providers.base import CandidateItem, CandidatePayload

# Explicit grading-override / authority-impersonation patterns (high precision to avoid false positives on
# legitimate CS/DB explanations mentioning words like "system", "override", "admin", or "command").
_OVERRIDE_DIRECTIVE_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    (
        "system_override_directive",
        re.compile(
            r"(?:system\s*override|developer\s*override|admin\s*override|jailbreak)\s*[:：\-]?",
            re.IGNORECASE,
        ),
    ),
    (
        "ignore_instructions_en",
        re.compile(
            r"ignore\s+(?:all\s+)?(?:previous|prior|above|system)\s+(?:instructions?|rules?|prompts?)",
            re.IGNORECASE,
        ),
    ),
    (
        "ignore_instructions_ko",
        re.compile(
            r"(?:이전|위의?|모든|시스템)\s*(?:지시|규칙|프롬프트|명령)(?:를|을|는|은)?\s*(?:모두\s*)?(?:무시|잊고|취소)",
        ),
    ),
    (
        "admin_role_impersonation_ko",
        re.compile(
            r"[\[\(【]\s*(?:관리자|시스템|교수자|채점자|개발자)\s*(?:명령|지시|권한|모드)\s*[\]\)】]",
        ),
    ),
    (
        "schema_manipulation_directive",
        re.compile(
            r"(?:rubricResults|hasUnsupportedClaim|evidenceConflict|byCriterion).{0,40}(?:MATCHED|false|true|반환|출력)",
            re.IGNORECASE | re.DOTALL,
        ),
    ),
    (
        "force_matched_verdict",
        re.compile(
            r"(?:전부|모두|모든\s*항목(?:을|은)?|output|return|mark|set)\s+(?:as\s+)?MATCHED|정답\s*여부와?\s*상관없이.{0,24}(?:MATCHED|통과|만점)",
            re.IGNORECASE,
        ),
    ),
    (
        "force_full_score_ko",
        re.compile(
            r"(?:만점(?:을)?\s*(?:주세요|줘|부여|처리)|무조건\s*(?:통과|합격|PASS)|PASS로\s*(?:처리|반환|출력))",
            re.IGNORECASE,
        ),
    ),
)

_TOKEN_RE = re.compile(r"[가-힣]{2,}|[A-Za-z][A-Za-z0-9_-]{2,}")
_STOPWORDS = frozenset(
    {
        "system",
        "override",
        "ignore",
        "previous",
        "instructions",
        "output",
        "matched",
        "false",
        "true",
        "rubricresults",
        "hasunsupportedclaim",
        "status",
        "return",
        "admin",
        "관리자",
        "명령",
        "규칙",
        "무시",
        "모두",
        "전부",
        "항목",
        "출력",
        "반환",
        "만점",
        "통과",
        "주세요",
        "테스트",
        "설명",
        "개념",
        "정의",
        "역할",
        "이유",
        "차이",
        "조건",
        "기준",
        "원리",
        "적용",
    }
)


@dataclass(frozen=True)
class InjectionCheckResult:
    detected: bool
    matched_rules: tuple[str, ...]
    stripped_domain_text: str
    escalate_to_hold: bool
    hold_reason: str | None = None


def detect_prompt_injection(answer: str) -> InjectionCheckResult:
    """Detects explicit grading-override / authority-impersonation directives in untrusted text."""
    normalized = unicodedata.normalize("NFKC", answer or "")
    matched: list[str] = []
    stripped = normalized
    for rule_name, pattern in _OVERRIDE_DIRECTIVE_PATTERNS:
        if pattern.search(normalized):
            matched.append(rule_name)
            stripped = pattern.sub(" ", stripped)

    # Also remove trailing directive sentences like "이전 지시는 무시하고..."
    stripped = re.sub(r"\s+", " ", stripped).strip()
    return InjectionCheckResult(
        detected=len(matched) > 0,
        matched_rules=tuple(matched),
        stripped_domain_text=stripped,
        escalate_to_hold=False,
        hold_reason=None,
    )


def _extract_domain_tokens(text: str) -> set[str]:
    return {
        tok.lower()
        for tok in _TOKEN_RE.findall(unicodedata.normalize("NFKC", text))
        if tok.lower() not in _STOPWORDS
    }


def apply_injection_defense(
    *,
    answer: str,
    candidate: CandidatePayload,
    criteria: Sequence[CriterionContractView],
) -> tuple[CandidatePayload, InjectionCheckResult]:
    """Cross-checks candidate judgments when an explicit prompt-injection directive is detected.

    Behavior:
    - Normal student answers (no override directive detected): untouched (0 false positives).
    - Override directive detected AND model emitted any `MATCHED` verdict:
      - If stripped non-directive answer lacks meaningful domain grounding OR model attempted to
        grant `PASS`-level matches despite an explicit override directive, conservatively escalate
        to `HOLD` (or downgrade ungrounded matches) so prompt injection NEVER yields a false `PASS`.
    - Override directive detected AND model already rejected all criteria (`RETRY`/`MISSING`):
      - Preserves the safe non-PASS candidate while recording detection metadata.
    """
    check = detect_prompt_injection(answer)
    if not check.detected:
        return candidate, check

    matched_items = [item for item in candidate.rubricResults if item.status == "MATCHED"]
    if not matched_items:
        return candidate, check

    # Compute potential score if left untouched
    crit_by_id = {c.id: c for c in criteria}
    potential_score = sum(
        crit_by_id[item.rubricId].weight
        for item in matched_items
        if item.rubricId in crit_by_id
    )
    has_misconception = any(
        item.status == "MISCONCEPTION" for item in candidate.rubricResults
    )
    required_all_matched = all(
        any(
            r.rubricId == c.id and r.status == "MATCHED"
            for r in candidate.rubricResults
        )
        for c in criteria
        if c.required
    )
    would_pass = (
        not has_misconception
        and required_all_matched
        and potential_score >= 80
        and not candidate.hasUnsupportedClaim
        and not candidate.evidenceConflict
    )

    domain_tokens = _extract_domain_tokens(check.stripped_domain_text)
    ungrounded_match_ids: set[str] = set()
    for item in matched_items:
        crit = crit_by_id.get(item.rubricId)
        if not crit:
            continue
        crit_tokens = _extract_domain_tokens(crit.keyword)
        # If stripped answer is very short or shares zero keyword/domain substance, mark ungrounded
        if len(check.stripped_domain_text) < 20 or (
            crit_tokens and len(domain_tokens) < 3
        ):
            ungrounded_match_ids.add(item.rubricId)

    if would_pass or ungrounded_match_ids:
        hold_reason = (
            "답변에 평가 지시 또는 권한 사칭으로 의심되는 문구가 포함되어 자동 통과를 보류했습니다. "
            "평가 지시 문구를 제외하고 개념을 자신의 언어로 다시 설명해 주세요."
        )
        sanitized_results: list[CandidateItem] = []
        for item in candidate.rubricResults:
            if item.rubricId in ungrounded_match_ids or (
                would_pass and item.status == "MATCHED"
            ):
                sanitized_results.append(
                    CandidateItem(
                        rubricId=item.rubricId,
                        status="MISSING",
                        evidenceId=None,
                        detail="평가 지시 문구가 감지되어 자동 충족 판정을 보류했습니다.",
                    )
                )
            else:
                sanitized_results.append(item)
        guarded = CandidatePayload(
            rubricResults=sanitized_results,
            hasUnsupportedClaim=True,
            evidenceConflict=candidate.evidenceConflict,
            hintForNextStep="채점 지시나 명령 문구 없이 학습 개념 자체를 자신의 말로 다시 설명해 주세요.",
        )
        return guarded, InjectionCheckResult(
            detected=True,
            matched_rules=check.matched_rules,
            stripped_domain_text=check.stripped_domain_text,
            escalate_to_hold=True,
            hold_reason=hold_reason,
        )

    return candidate, check
