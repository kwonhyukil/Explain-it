"""Gemini cloud candidate extraction provider (opt-in only, never auto-called on local AI failure)."""

from __future__ import annotations

import asyncio
import json
import logging
import os
import re
import time
from collections import deque
from typing import Any, NoReturn
from uuid import uuid4

import httpx
from fastapi import HTTPException, status
from pydantic import BaseModel

from app.providers.base import (
    CANDIDATE_JSON_SCHEMA,
    DIAGNOSTIC_INSTRUCTION,
    CandidateExtractionRequest,
    CandidatePayload,
    ProviderError,
    ProviderExtractionResult,
    ProviderMetrics,
    read_bounded_stream_response,
)


DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"
_usage_logger = logging.getLogger("uvicorn.error")


class GeminiRequestBudget:
    """Process-wide admission for actual requests, including retries and repairs."""

    def __init__(self, per_minute: int, per_day: int) -> None:
        self.per_minute = max(1, per_minute)
        self.per_day = max(1, per_day)
        self.minute: deque[float] = deque()
        self.day: deque[float] = deque()

    def reserve(self) -> None:
        now = time.monotonic()
        for entries, window in ((self.minute, 60), (self.day, 86_400)):
            while entries and entries[0] <= now - window:
                entries.popleft()
        if len(self.day) >= self.per_day:
            raise ProviderError("GEMINI_DAILY_QUOTA", "The server's daily Gemini request budget is exhausted.", 429)
        if len(self.minute) >= self.per_minute:
            raise ProviderError("GEMINI_RATE_LIMIT", "The server's Gemini request rate is limited.", 429)
        self.minute.append(now)
        self.day.append(now)


def require_gemini_project_confirmation(*, structured: bool = False) -> None:
    # This is an operator attestation, not an automatic Google billing check.
    if os.environ.get("GEMINI_PROJECT_CONFIRMED", "").strip().lower() != "true":
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "GEMINI_PROJECT_UNCONFIRMED",
                "message": "Gemini 사용 준비가 끝나지 않았어요. 운영자에게 결제와 사용 한도 확인을 요청해 주세요.",
            } if structured else "Live Gemini is disabled until project billing and quota are confirmed.",
        )


class GeminiProvider:
    def __init__(
        self,
        api_key: str,
        http_client: httpx.AsyncClient | None = None,
        *,
        budget: GeminiRequestBudget | None = None,
        stage: str = "evaluation",
    ) -> None:
        self.api_key = api_key
        self._http_client = http_client
        self._budget = budget
        self._stage = stage

    async def chat_json(
        self,
        *,
        model: str,
        system_prompt: str,
        user_payload: dict[str, Any],
        json_schema: dict[str, Any],
        num_ctx: int = 4096,
        num_predict: int = 1024,
        max_response_bytes: int = 65_536,
        keep_alive: str | None = None,
        response_model: type[BaseModel] | None = None,
    ) -> tuple[dict[str, Any], ProviderMetrics]:
        """Share one attempt budget across transport retries and schema repair."""
        require_gemini_project_confirmation()
        if not self.api_key or not re.fullmatch(r"gemini-[a-z0-9.-]+", model):
            raise ProviderError("GEMINI_CONFIG", "Gemini key or model is not configured.", 503)
        user_text = json.dumps(user_payload, ensure_ascii=False, separators=(",", ":"))
        # Byte budget is intentionally conservative; do not estimate exact provider tokens.
        if len((system_prompt + user_text).encode("utf-8")) > num_ctx * 4:
            raise ProviderError("GEMINI_INPUT_LIMIT", "The input exceeds the request budget.", 422)
        body = {
            "systemInstruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"role": "user", "parts": [{"text": user_text}]}],
            "generationConfig": {
                "responseMimeType": "application/json",
                "responseJsonSchema": json_schema,
                "temperature": 0,
                "maxOutputTokens": min(max(num_predict, 1), 2048),
            },
        }
        endpoint = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
        headers = {"x-goog-api-key": self.api_key}
        started = time.perf_counter()

        async def request_once(client: httpx.AsyncClient) -> tuple[int, bytes, str]:
            if self._budget is not None:
                self._budget.reserve()
            request_id = uuid4().hex
            request_started = time.perf_counter()
            response_headers: dict[str, str] = {}
            code = None
            error_code = None
            tokens: dict[str, int] = {}
            try:
                code, raw = await read_bounded_stream_response(
                    client, "POST", endpoint, max_response_bytes, headers=headers, json_body=body,
                    response_headers=response_headers,
                )
                if code == 200:
                    tokens = _gemini_usage(raw)
                else:
                    error_code = f"HTTP_{code}"
            except (httpx.HTTPError, HTTPException) as exc:
                error_code = type(exc).__name__
                raise
            finally:
                _usage_logger.info("Gemini request %s", {
                    "request_id": request_id, "stage": self._stage, "model": model,
                    "status": code, "duration_ms": round((time.perf_counter() - request_started) * 1000, 2),
                    "tokens": tokens, "error_code": error_code, "cached": False,
                })
            return code, raw, response_headers.get("retry-after", "")

        def reject_status(code: int) -> NoReturn:
            error_code = {
                400: "GEMINI_BAD_REQUEST", 401: "GEMINI_AUTH", 403: "GEMINI_FORBIDDEN",
                404: "GEMINI_MODEL_NOT_FOUND", 429: "GEMINI_RATE_LIMIT",
            }.get(code, "GEMINI_UPSTREAM")
            http_status = code if code in (400, 401, 403, 404, 429) else 502
            raise ProviderError(error_code, f"Gemini rejected the request (HTTP {code}).", http_status)

        def parse_response(raw: bytes) -> tuple[dict[str, Any], ProviderMetrics]:
            try:
                data = json.loads(raw)
                candidate = data["candidates"][0]
                reason = candidate.get("finishReason")
                if reason not in (None, "STOP"):
                    raise ValueError("Incomplete result")
                parts = candidate["content"]["parts"]
                content = "".join(p["text"] for p in parts if "text" in p and not p.get("thought"))
                parsed = json.loads(content)
                if not isinstance(parsed, dict):
                    raise ValueError("Expected a JSON object")
                if response_model is not None:
                    response_model.model_validate(parsed)
                usage = data.get("usageMetadata") or {}
                if not isinstance(usage, dict):
                    usage = {}
            except (KeyError, IndexError, AttributeError, TypeError, ValueError):
                raise ProviderError("GEMINI_INVALID_RESPONSE", "Gemini returned invalid structured data.", 502) from None

            def count(key: str) -> int | None:
                value = usage.get(key)
                return value if type(value) is int and value >= 0 else None

            return parsed, ProviderMetrics(
                provider="gemini",
                model_name=model,
                total_duration_ms=round((time.perf_counter() - started) * 1000, 2),
                prompt_eval_count=count("promptTokenCount"),
                eval_count=count("candidatesTokenCount"),
                done_reason=reason,
            )

        async def bounded_request(client: httpx.AsyncClient) -> tuple[dict[str, Any], ProviderMetrics]:
            repaired = False
            repair_pending = False
            system_parts = body["systemInstruction"]["parts"]
            for attempt in range(3):
                repairing = repair_pending
                repair_pending = False
                if repairing:
                    system_parts.append({
                        "text": "The last result failed structural validation. Return one JSON object matching the supplied schema, including all required fields."
                    })
                try:
                    code, raw, retry_after = await request_once(client)
                except httpx.TimeoutException:
                    if attempt == 2:
                        raise ProviderError("GEMINI_TIMEOUT", "Gemini request timed out.", 504) from None
                except (httpx.NetworkError, httpx.RemoteProtocolError):
                    if attempt == 2:
                        raise ProviderError("GEMINI_NETWORK", "Gemini could not be reached.", 502) from None
                except httpx.HTTPError:
                    raise ProviderError("GEMINI_NETWORK", "Gemini could not be reached.", 502) from None
                except HTTPException:
                    raise ProviderError("GEMINI_RESPONSE_LIMIT", "Gemini response exceeded the budget.", 502) from None
                else:
                    if code == 200:
                        try:
                            return parse_response(raw)
                        except ProviderError:
                            if repaired or attempt == 2:
                                raise
                            repaired = True
                            repair_pending = True
                            continue
                    if code == 429:
                        # Only a short, explicit retry window indicates a transient limit.
                        # Never repeatedly probe an exhausted daily quota or an unknown limit.
                        daily = any(marker in raw.lower() for marker in (b"perday", b"per_day", b"daily"))
                        if daily:
                            raise ProviderError("GEMINI_DAILY_QUOTA", "Gemini daily quota is exhausted.", 429)
                        if attempt < 2 and retry_after.strip() in {"0", "1", "2", "3", "4", "5"}:
                            await asyncio.sleep(max(0.5 * (2 ** attempt), int(retry_after)))
                            continue
                        reject_status(code)
                    if code not in (500, 502, 503, 504) or attempt == 2:
                        reject_status(code)
                finally:
                    if repairing:
                        system_parts.pop()
                await asyncio.sleep(0.5 * (2 ** attempt))
            raise AssertionError("bounded retry loop exhausted")

        if self._http_client is not None:
            return await bounded_request(self._http_client)
        async with httpx.AsyncClient(timeout=25.0, follow_redirects=False) as client:
            return await bounded_request(client)

    async def extract_candidate(
        self, request: CandidateExtractionRequest,
    ) -> ProviderExtractionResult:
        parsed, metrics = await self.chat_json(
            model=request.model_name,
            system_prompt=request.system_instruction + DIAGNOSTIC_INSTRUCTION,
            user_payload={
                "question": request.question,
                "questionId": request.question_id,
                "rubricId": request.rubric_id,
                "rubricVersion": request.rubric_version,
                "rubricScope": request.rubric_scope,
                "approvedSources": request.approved_sources,
                "rubricItems": request.rubric_items,
                "answer": request.answer,
            },
            json_schema=CANDIDATE_JSON_SCHEMA,
            num_ctx=request.num_ctx,
            num_predict=request.max_output_tokens,
            max_response_bytes=request.max_response_bytes,
            response_model=CandidatePayload,
        )
        return ProviderExtractionResult(
            candidate=CandidatePayload.model_validate(parsed), metrics=metrics,
        )


def _gemini_usage(raw: bytes) -> dict[str, int]:
    try:
        usage = json.loads(raw).get("usageMetadata")
    except (ValueError, AttributeError):
        return {}
    if not isinstance(usage, dict):
        return {}
    return {
        field: usage[field]
        for field in ("promptTokenCount", "candidatesTokenCount", "thoughtsTokenCount", "totalTokenCount")
        if type(usage.get(field)) is int and usage[field] >= 0
    }
