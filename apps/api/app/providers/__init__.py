"""Provider abstraction layer for structured candidate extraction (Spec 7.2)."""

from app.providers.base import (
    CANDIDATE_JSON_SCHEMA,
    MAX_DETAIL_LENGTH,
    MAX_HINT_LENGTH,
    SYSTEM_INSTRUCTION,
    CandidateExtractionRequest,
    CandidateItem,
    CandidatePayload,
    CandidateProvider,
    ProviderError,
    ProviderExtractionResult,
    ProviderMetrics,
    read_bounded_stream_response,
)

__all__ = [
    "CANDIDATE_JSON_SCHEMA",
    "MAX_DETAIL_LENGTH",
    "MAX_HINT_LENGTH",
    "SYSTEM_INSTRUCTION",
    "CandidateExtractionRequest",
    "CandidateItem",
    "CandidatePayload",
    "CandidateProvider",
    "ProviderError",
    "ProviderExtractionResult",
    "ProviderMetrics",
    "read_bounded_stream_response",
]
