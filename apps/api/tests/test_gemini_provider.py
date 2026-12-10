"""Offline tests for structured Gemini requests; all transport is in-memory."""
import asyncio

import httpx
import pytest
from fastapi import HTTPException

from app.providers.base import ProviderError
from app.providers.gemini import DEFAULT_GEMINI_MODEL, GeminiProvider


def generate(handler):
    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            return await GeminiProvider("fake-key", client).chat_json(
                model=DEFAULT_GEMINI_MODEL,
                system_prompt="Return JSON",
                user_payload={"sample": "synthetic example"},
                json_schema={"type": "object"},
            )
    return asyncio.run(run())


def test_unconfirmed_project_has_no_network_io(monkeypatch):
    monkeypatch.delenv("GEMINI_PROJECT_CONFIRMED", raising=False)

    def handler(_request):
        pytest.fail("No upstream request should be sent")

    with pytest.raises(HTTPException) as error:
        generate(handler)
    assert error.value.status_code == 503


def test_parses_structured_content_and_records_counts(monkeypatch):
    monkeypatch.setenv("GEMINI_PROJECT_CONFIRMED", "true")

    def handler(request):
        assert request.url.path.endswith(f"/{DEFAULT_GEMINI_MODEL}:generateContent")
        assert request.headers["x-goog-api-key"] == "fake-key"
        assert "fake-key" not in str(request.url)
        return httpx.Response(200, json={
            "candidates": [{"finishReason": "STOP", "content": {"parts": [
                {"thought": True, "text": "not the answer"},
                {"text": '{"concepts": []}'},
            ]}}],
            "usageMetadata": {"promptTokenCount": 32, "candidatesTokenCount": 8},
        })

    result, metrics = generate(handler)
    assert result == {"concepts": []}
    assert (metrics.prompt_eval_count, metrics.eval_count) == (32, 8)


@pytest.mark.parametrize("status, expected", [
    (401, "GEMINI_AUTH"), (403, "GEMINI_FORBIDDEN"),
    (404, "GEMINI_MODEL_NOT_FOUND"), (429, "GEMINI_RATE_LIMIT"),
])
def test_upstream_errors_are_sanitized_and_not_retried(monkeypatch, status, expected):
    monkeypatch.setenv("GEMINI_PROJECT_CONFIRMED", "true")
    calls = []

    def handler(request):
        calls.append(request)
        return httpx.Response(status, text="private upstream detail")

    with pytest.raises(ProviderError) as error:
        generate(handler)
    assert error.value.code == expected
    assert "private upstream detail" not in str(error.value)
    assert len(calls) == 1



@pytest.mark.parametrize(("route", "fields"), [
    ("blueprint", {"document_id": "sample"}),
    ("evaluate", {"answer": "synthetic answer"}),
    ("prepare-concept", {"concept_id": "sample", "concept_title": "Sample",
                         "subject_id": "sample", "document_ids": ["sample"]}),
])
@pytest.mark.parametrize(("consent", "expected"), [(False, 403), (True, 503)])
def test_material_routes_require_consent_and_project_confirmation(monkeypatch, route, fields, consent, expected):
    from fastapi.testclient import TestClient
    from app.main import app, local_services

    def fail(*_args, **_kwargs):
        pytest.fail("Gemini path must not call Ollama or embeddings")

    monkeypatch.delenv("GEMINI_PROJECT_CONFIRMED", raising=False)
    monkeypatch.delenv("LOCAL_API_TOKEN", raising=False)
    monkeypatch.setenv("GEMINI_API_KEY", "fake-key")
    monkeypatch.setattr(local_services, "get_ollama_provider", fail)
    monkeypatch.setattr(local_services, "get_embedding_service", fail)
    with TestClient(app, base_url="http://localhost", client=("127.0.0.1", 50000)) as client:
        path = "/api/v1/local/evaluate" if route == "evaluate" else f"/api/v1/materials/{route}"
        response = client.post(path, json={
            "model_name": "client-model", "ai_engine": "gemini",
            "external_processing_confirmed": consent, **fields,
        })
    assert response.status_code == expected



def test_transient_upstream_errors_stop_after_three_attempts(monkeypatch):
    monkeypatch.setenv("GEMINI_PROJECT_CONFIRMED", "true")
    calls = []

    def handler(request):
        calls.append(request)
        return httpx.Response(503, text="transient private detail")

    with pytest.raises(ProviderError) as error:
        generate(handler)
    assert error.value.code == "GEMINI_UPSTREAM"
    assert len(calls) == 3
