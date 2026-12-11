"""Offline tests for structured Gemini requests; all transport is in-memory."""
import asyncio
import json

import httpx
import pytest
from fastapi import HTTPException
from pydantic import BaseModel

from app.providers.base import ProviderError
from app.providers.gemini import DEFAULT_GEMINI_MODEL, GeminiProvider, GeminiRequestBudget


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


def test_project_budget_and_usage_logs_are_shared_without_logging_payload(monkeypatch, caplog):
    monkeypatch.setenv("GEMINI_PROJECT_CONFIRMED", "true")
    caplog.set_level("INFO", logger="uvicorn.error")
    calls = []
    budget = GeminiRequestBudget(per_minute=2, per_day=10)

    def handler(request):
        calls.append(request)
        if len(calls) == 1:
            return httpx.Response(503, text="private upstream detail")
        return httpx.Response(200, json={
            "candidates": [{"content": {"parts": [{"text": "{}"}]}}],
            "usageMetadata": {"promptTokenCount": 27, "totalTokenCount": 35},
        })

    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            for stage in ("roadmap", "prepare_concept"):
                await GeminiProvider("secret-key", client, budget=budget, stage=stage).chat_json(
                    model=DEFAULT_GEMINI_MODEL, system_prompt="private prompt", user_payload={"answer": "private answer"},
                    json_schema={"type": "object"},
                )

    with pytest.raises(ProviderError) as error:
        asyncio.run(run())
    assert error.value.code == "GEMINI_RATE_LIMIT"
    assert len(calls) == 2
    audit = [record.message for record in caplog.records if record.message.startswith("Gemini request")]
    assert len(audit) == 2
    assert "HTTP_503" in audit[0]
    assert "'totalTokenCount': 35" in audit[1]
    assert not any(secret in " ".join(audit) for secret in ("secret-key", "private prompt", "private answer", "private upstream detail"))


def test_project_budget_obeys_daily_window():
    budget = GeminiRequestBudget(per_minute=15, per_day=1)
    budget.reserve()
    with pytest.raises(ProviderError) as error:
        budget.reserve()
    assert error.value.code == "GEMINI_DAILY_QUOTA"


@pytest.mark.parametrize(("statuses", "success"), [
    ([200, 200], True),
    ([200, 200], False),
    ([503, 200, 200], True),
    ([503, 503, 200], False),
    ([200, 503, 200], True),
])
def test_invalid_structured_response_shares_the_transport_retry_budget(monkeypatch, statuses, success):
    class Result(BaseModel):
        complete: bool

    monkeypatch.setenv("GEMINI_PROJECT_CONFIRMED", "true")
    attempts = []

    def handler(request):
        index = len(attempts)
        attempts.append(json.loads(request.content)["systemInstruction"]["parts"])
        content = '{"complete":true}' if success and index == len(statuses) - 1 else '{}'
        return httpx.Response(statuses[index], json={
            "candidates": [{"content": {"parts": [{"text": content}]}}],
        })

    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            return await GeminiProvider("fake-key", client).chat_json(
                model=DEFAULT_GEMINI_MODEL, system_prompt="Return JSON", user_payload={},
                json_schema={"type": "object"}, response_model=Result,
            )

    if success:
        assert asyncio.run(run())[0] == {"complete": True}
    else:
        with pytest.raises(ProviderError, match="invalid structured data"):
            asyncio.run(run())
    assert len(attempts) == len(statuses)
    assert sum(len(parts) == 2 for parts in attempts) == (0 if statuses[:2] == [503, 503] else 1)


@pytest.mark.parametrize(("detail", "expected", "count"), [
    ("requests per minute", "GEMINI_RATE_LIMIT", 3),
    ("generateRequestsPerDay", "GEMINI_DAILY_QUOTA", 1),
])
def test_rate_limit_respects_short_retry_window_and_daily_exhaustion(monkeypatch, detail, expected, count):
    monkeypatch.setenv("GEMINI_PROJECT_CONFIRMED", "true")
    calls = []

    def handler(request):
        calls.append(request)
        return httpx.Response(429, headers={"Retry-After": "0"}, json={"error": {"general": detail}})

    with pytest.raises(ProviderError) as error:
        generate(handler)
    assert error.value.code == expected
    assert len(calls) == count


def test_blueprint_cache_is_versioned_and_respects_consent(monkeypatch):
    from types import SimpleNamespace
    from fastapi.testclient import TestClient
    from app.main import app, local_services
    from app import local_routes

    monkeypatch.setenv("GEMINI_PROJECT_CONFIRMED", "true")
    monkeypatch.setenv("GEMINI_API_KEY", "fake-key")
    monkeypatch.delenv("LOCAL_API_TOKEN", raising=False)
    monkeypatch.setattr(local_services, "_blueprint_cache", {})
    document = SimpleNamespace(content_hash="synthetic-hash", document_version=1, preprocessing_version="v1")
    monkeypatch.setattr(local_services.doc_store, "get_document_status", lambda _: document)
    calls = []

    async def fake_blueprint(**_kwargs):
        calls.append(document.document_version)
        return SimpleNamespace(model_dump=lambda: {"version": calls[-1]})

    monkeypatch.setattr(local_routes, "generate_material_blueprint", fake_blueprint)
    with TestClient(app, base_url="http://localhost", client=("127.0.0.1", 50000)) as client:
        path = "/api/v1/materials/blueprint"
        payload = {"model_name": DEFAULT_GEMINI_MODEL, "ai_engine": "gemini",
                   "document_id": "stage1-cache-synthetic", "external_processing_confirmed": True}
        assert client.post(path, json=payload).json() == {"blueprint": {"version": 1}}
        assert client.post(path, json=payload).json() == {"blueprint": {"version": 1}}
        assert client.post(path, json={**payload, "external_processing_confirmed": False}).status_code == 403
        document.document_version += 1
        assert client.post(path, json=payload).json() == {"blueprint": {"version": 2}}
    assert calls == [1, 2]


def test_preparation_cache_reuses_only_verified_matching_inputs(monkeypatch):
    from types import SimpleNamespace
    from fastapi.testclient import TestClient
    from app.main import app, local_services
    from app import local_routes

    monkeypatch.setenv("GEMINI_PROJECT_CONFIRMED", "true")
    monkeypatch.setenv("GEMINI_API_KEY", "fake-key")
    monkeypatch.setenv("GEMINI_MODEL", DEFAULT_GEMINI_MODEL)
    monkeypatch.delenv("LOCAL_API_TOKEN", raising=False)
    monkeypatch.setattr(local_services, "_prepared_cache", {})
    doc = SimpleNamespace(content_hash="content-v1", document_version=1)
    monkeypatch.setattr(local_services.doc_store, "get_document_status", lambda _: doc)
    monkeypatch.setattr(local_services.doc_store, "delete_document", lambda _: True)
    calls = []

    async def fake_prepare(**kwargs):
        question = kwargs["explain_question"]
        calls.append((doc.document_version, question, kwargs["model_name"]))
        verified = question != "ungrounded"
        return SimpleNamespace(autoConfirmed=verified, contract=object() if verified else None,
                               model_dump=lambda: {"autoConfirmed": verified})

    monkeypatch.setattr(local_routes, "prepare_concept_contract", fake_prepare)
    with TestClient(app, base_url="http://localhost", client=("127.0.0.1", 50000)) as client:
        path = "/api/v1/materials/prepare-concept"
        payload = {"model_name": DEFAULT_GEMINI_MODEL, "ai_engine": "gemini", "external_processing_confirmed": True,
                   "concept_id": "synthetic-concept", "concept_title": "Atomicity", "subject_id": "synthetic",
                   "document_ids": ["prepare-cache-synthetic"], "explain_question": "initial"}
        assert client.post(path, json=payload).json() == {"autoConfirmed": True}
        assert client.post(path, json=payload).json() == {"autoConfirmed": True}
        assert client.post(path, json={**payload, "external_processing_confirmed": False}).status_code == 403
        for question in ("changed", "ungrounded", "ungrounded"):
            assert client.post(path, json={**payload, "explain_question": question}).status_code == 200
        doc.document_version = 2
        assert client.post(path, json=payload).status_code == 200
        monkeypatch.setenv("GEMINI_MODEL", "gemini-test-other")
        assert client.post(path, json=payload).status_code == 200
        assert calls[-1][-1] == "gemini-test-other"
        assert client.delete("/api/v1/materials/prepare-cache-synthetic/index").status_code == 200
        assert client.post(path, json=payload).status_code == 200
    assert [request[:2] for request in calls] == [
        (1, "initial"), (1, "changed"), (1, "ungrounded"), (1, "ungrounded"),
        (2, "initial"), (2, "initial"), (2, "initial"),
    ]
