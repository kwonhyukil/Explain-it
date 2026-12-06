"""Tests for OllamaProvider, local security, and Local AI evaluation failures (AI-01 ~ AI-09)."""

from __future__ import annotations

import json
import httpx
import pytest
from fastapi.testclient import TestClient

from app.main import app, contract_registry, local_services
from app.providers.ollama import OllamaProvider, compute_tokens_per_second
from app.security import validate_loopback_base_url


def _static_payload(
    concept_id: str = "acid",
    question_id: str = "acid-quick-Q1",
    phase: str = "EXPLAIN",
    model_name: str = "qwen3:4b-instruct-2507-q4_K_M",
) -> dict:
    c = contract_registry.get_by_key(concept_id, question_id, phase)
    assert c is not None
    return {
        "model_name": model_name,
        "concept_id": c.conceptId,
        "question_id": c.questionId,
        "rubric_id": c.rubricId,
        "rubric_version": c.rubricVersion,
        "rubric_scope": c.rubricScope,
        "phase": c.phase,
        "answer": "트랜잭션은 계좌 이체를 하나의 원자적 작업으로 묶어 출금 후 입금 실패 시 전체를 취소합니다.",
    }


def _valid_candidate(concept_id="acid", question_id="acid-quick-Q1", phase="EXPLAIN") -> dict:
    c = contract_registry.get_by_key(concept_id, question_id, phase)
    assert c is not None
    return {
        "rubricResults": [
            {
                "rubricId": item.id,
                "status": "MATCHED",
                "evidenceId": item.evidenceIds[0],
                "detail": f"{item.keyword} 설명 확인",
            }
            for item in c.criteria
        ],
        "hasUnsupportedClaim": False,
        "evidenceConflict": False,
        "hintForNextStep": "다음 단계로 진행하세요.",
    }


def _ollama_chat_envelope(candidate: dict, *, done: bool = True, done_reason: str = "stop") -> dict:
    return {
        "model": "qwen3:4b-instruct-2507-q4_K_M",
        "done": done,
        "done_reason": done_reason,
        "total_duration": 1_500_000_000,
        "load_duration": 300_000_000,
        "eval_duration": 1_000_000_000,
        "prompt_eval_count": 320,
        "eval_count": 64,
        "message": {
            "role": "assistant",
            "content": json.dumps(candidate, ensure_ascii=False),
        },
    }


@pytest.fixture()
def client():
    local_services.local_concurrency.reset()
    local_services.run_store.reset()
    local_services.metrics_tracker.reset()
    with TestClient(app) as tc:
        yield tc


def _set_ollama_transport(handler):
    local_services._ollama_http_client = httpx.AsyncClient(
        transport=httpx.MockTransport(handler),
        follow_redirects=False,
        trust_env=False,
    )


def test_security_blocks_non_loopback_ollama_url():
    assert validate_loopback_base_url("http://127.0.0.1:11434") == "http://127.0.0.1:11434"
    assert validate_loopback_base_url("http://localhost:11434/") == "http://localhost:11434"
    with pytest.raises(ValueError):
        validate_loopback_base_url("https://api.example.com")
    with pytest.raises(ValueError):
        validate_loopback_base_url("http://192.168.1.50:11434")
    with pytest.raises(ValueError):
        validate_loopback_base_url("http://user:pass@127.0.0.1:11434")


def test_ai01_ollama_not_running_returns_503_without_calling_gemini(client, monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "should-never-be-used")
    gemini_called = False

    def gemini_handler(_req):
        nonlocal gemini_called
        gemini_called = True
        return httpx.Response(200, json={})

    app.state.http_client = httpx.AsyncClient(transport=httpx.MockTransport(gemini_handler))

    def ollama_down(_req):
        raise httpx.ConnectError("connection refused")

    _set_ollama_transport(ollama_down)

    status_res = client.get("/api/v1/local/status")
    assert status_res.status_code == 200
    assert status_res.json()["ollama"]["available"] is False
    assert status_res.json()["ollama"]["error_code"] == "OLLAMA_UNAVAILABLE"

    eval_res = client.post("/api/v1/local/evaluate", json=_static_payload())
    assert eval_res.status_code == 503
    assert eval_res.json()["detail"]["code"] == "OLLAMA_UNAVAILABLE"
    # AI-09: Local failure MUST NEVER fall back to paid Gemini API!
    assert gemini_called is False


def test_ai02_uninstalled_model_returns_404(client):
    _set_ollama_transport(
        lambda _req: httpx.Response(404, json={"error": "model 'missing:7b' not found"})
    )
    res = client.post(
        "/api/v1/local/evaluate",
        json=_static_payload(model_name="missing:7b"),
    )
    assert res.status_code == 404
    assert res.json()["detail"]["code"] == "OLLAMA_MODEL_NOT_FOUND"


def test_ai03_model_timeout_returns_504(client):
    def timeout_handler(_req):
        raise httpx.ReadTimeout("timed out")

    _set_ollama_transport(timeout_handler)
    res = client.post("/api/v1/local/evaluate", json=_static_payload())
    assert res.status_code == 504
    assert res.json()["detail"]["code"] == "OLLAMA_TIMEOUT"


def test_ai04_invalid_json_and_truncated_length_return_502(client):
    _set_ollama_transport(
        lambda _req: httpx.Response(
            200,
            json={"model": "m", "done": True, "done_reason": "stop", "message": {"content": "not-json{"}},
        )
    )
    assert client.post("/api/v1/local/evaluate", json=_static_payload()).status_code == 502

    _set_ollama_transport(
        lambda _req: httpx.Response(
            200,
            json=_ollama_chat_envelope(_valid_candidate(), done_reason="length"),
        )
    )
    res = client.post("/api/v1/local/evaluate", json=_static_payload())
    assert res.status_code == 502
    assert res.json()["detail"]["code"] == "OLLAMA_MAX_TOKENS_EXCEEDED"


def test_ai05_ai06_ai07_ai08_candidate_cross_validation_on_local_ai(client):
    valid = _valid_candidate()

    # AI-05: missing rubric criterion -> 502
    missing = {**valid, "rubricResults": valid["rubricResults"][:-1]}
    _set_ollama_transport(lambda _r: httpx.Response(200, json=_ollama_chat_envelope(missing)))
    assert client.post("/api/v1/local/evaluate", json=_static_payload()).status_code == 502

    # AI-06: duplicate rubric criterion -> 502
    dup = {**valid, "rubricResults": [valid["rubricResults"][0], valid["rubricResults"][0], valid["rubricResults"][1]]}
    _set_ollama_transport(lambda _r: httpx.Response(200, json=_ollama_chat_envelope(dup)))
    assert client.post("/api/v1/local/evaluate", json=_static_payload()).status_code == 502

    # AI-07: fabricated evidenceId -> 502
    bad_ev = {
        **valid,
        "rubricResults": [
            {**valid["rubricResults"][0], "evidenceId": "FAKE-CHUNK-999"},
            *valid["rubricResults"][1:],
        ],
    }
    _set_ollama_transport(lambda _r: httpx.Response(200, json=_ollama_chat_envelope(bad_ev)))
    assert client.post("/api/v1/local/evaluate", json=_static_payload()).status_code == 502

    # AI-08: MATCHED with null evidenceId -> 502
    null_ev = {
        **valid,
        "rubricResults": [
            {**valid["rubricResults"][0], "status": "MATCHED", "evidenceId": None},
            *valid["rubricResults"][1:],
        ],
    }
    _set_ollama_transport(lambda _r: httpx.Response(200, json=_ollama_chat_envelope(null_ev)))
    assert client.post("/api/v1/local/evaluate", json=_static_payload()).status_code == 502


def test_local_ai_happy_path_returns_validated_candidate_metrics_and_events(client):
    captured_body = {}

    def handler(req: httpx.Request) -> httpx.Response:
        nonlocal captured_body
        captured_body = json.loads(req.content.decode("utf-8"))
        return httpx.Response(200, json=_ollama_chat_envelope(_valid_candidate()))

    _set_ollama_transport(handler)
    res = client.post("/api/v1/local/evaluate", json=_static_payload())
    assert res.status_code == 200
    body = res.json()
    assert body["contractSource"] == "static_db"
    assert len(body["candidate"]["rubricResults"]) == 3
    assert body["providerMetrics"]["provider"] == "ollama"
    assert body["providerMetrics"]["tokensPerSecond"] == 64.0
    assert body["providerMetrics"]["loadDurationMs"] == 300.0
    assert body["providerMetrics"]["evalDurationMs"] == 1000.0
    assert len(body["events"]) >= 5
    # Verify temperature=0 and JSON Schema format sent to Ollama
    assert captured_body["options"]["temperature"] == 0
    assert captured_body["stream"] is False
    assert "properties" in captured_body["format"]


def test_mon05_tokens_per_second_nanosecond_conversion():
    assert compute_tokens_per_second(100, 2_000_000_000) == 50.0
    assert compute_tokens_per_second(0, 1_000_000_000) is None
    assert compute_tokens_per_second(50, 0) is None
    assert compute_tokens_per_second(None, None) is None


def test_ollama_redirect_is_blocked(client):
    _set_ollama_transport(
        lambda _r: httpx.Response(302, headers={"Location": "https://evil.example.com/steal"})
    )
    res = client.post("/api/v1/local/evaluate", json=_static_payload())
    assert res.status_code == 502
    assert res.json()["detail"]["code"] == "OLLAMA_REDIRECT_BLOCKED"
