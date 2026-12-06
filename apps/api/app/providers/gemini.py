"""Gemini cloud candidate extraction provider (opt-in only, never auto-called on local AI failure)."""

from __future__ import annotations

import json
import time

import httpx
from fastapi import HTTPException, status
from pydantic import ValidationError

from app.providers.base import (
    CANDIDATE_JSON_SCHEMA,
    CandidateExtractionRequest,
    CandidatePayload,
    ProviderExtractionResult,
    ProviderMetrics,
    read_bounded_stream_response,
)


class GeminiProvider:
    def __init__(
        self,
        api_key: str,
        http_client: httpx.AsyncClient | None = None,
    ) -> None:
        self.api_key = api_key
        self._http_client = http_client

    def _build_request_body(self, request: CandidateExtractionRequest) -> dict:
        return {
            "systemInstruction": {"parts": [{"text": request.system_instruction}]},
            "contents": [
                {
                    "role": "user",
                    "parts": [
                        {
                            "text": json.dumps(
                                {
                                    "question": request.question,
                                    "questionId": request.question_id,
                                    "rubricId": request.rubric_id,
                                    "rubricVersion": request.rubric_version,
                                    "rubricScope": request.rubric_scope,
                                    "approvedSources": request.approved_sources,
                                    "rubricItems": request.rubric_items,
                                    "answer": request.answer,
                                },
                                ensure_ascii=False,
                            )
                        }
                    ],
                }
            ],
            "generationConfig": {
                "responseMimeType": "application/json",
                "responseJsonSchema": CANDIDATE_JSON_SCHEMA,
                "temperature": 0,
                "maxOutputTokens": request.max_output_tokens,
            },
        }

    async def extract_candidate(
        self,
        request: CandidateExtractionRequest,
    ) -> ProviderExtractionResult:
        endpoint = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{request.model_name}:generateContent"
        )
        headers = {
            "Content-Type": "application/json",
            "x-goog-api-key": self.api_key,
        }
        body = self._build_request_body(request)
        started = time.perf_counter()

        try:
            if self._http_client is not None:
                upstream_status, raw_bytes = await read_bounded_stream_response(
                    self._http_client,
                    "POST",
                    endpoint,
                    request.max_response_bytes,
                    headers=headers,
                    json_body=body,
                )
            else:
                async with httpx.AsyncClient(timeout=25.0) as client:
                    upstream_status, raw_bytes = await read_bounded_stream_response(
                        client,
                        "POST",
                        endpoint,
                        request.max_response_bytes,
                        headers=headers,
                        json_body=body,
                    )
        except HTTPException:
            raise
        except httpx.HTTPError as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Upstream Gemini network failure.",
            ) from exc

        elapsed_ms = round((time.perf_counter() - started) * 1000.0, 2)

        if upstream_status == status.HTTP_429_TOO_MANY_REQUESTS:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Upstream Gemini rate limit exceeded.",
            )
        if upstream_status >= 400:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"Upstream Gemini returned status {upstream_status}.",
            )

        try:
            data = json.loads(raw_bytes.decode("utf-8"))
            raw_text = data["candidates"][0]["content"]["parts"][0]["text"]
            if not isinstance(raw_text, str):
                raise ValueError("Missing candidate text")
            if len(raw_text.encode("utf-8")) > request.max_response_bytes:
                raise ValueError("Candidate text exceeded maximum allowed size")
            parsed = json.loads(raw_text)
            candidate = CandidatePayload.model_validate(parsed)
        except (
            KeyError,
            IndexError,
            TypeError,
            ValueError,
            UnicodeDecodeError,
            ValidationError,
        ) as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Invalid structured candidate returned by Gemini.",
            ) from exc

        return ProviderExtractionResult(
            candidate=candidate,
            metrics=ProviderMetrics(
                provider="gemini",
                model_name=request.model_name,
                total_duration_ms=elapsed_ms,
            ),
        )
