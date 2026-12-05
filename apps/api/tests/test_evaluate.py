from __future__ import annotations

import json
import pytest
from fastapi.testclient import TestClient

from app.main import CandidatePayload, app, rate_limiter

client = TestClient(app)


def _sample_payload() -> dict:
    return {
        "concept_id": "acid",
        "phase": "EXPLAIN",
        "answer": "트랜잭션은 여러 변경을 하나의 단위로 묶고 ACID 속성을 만족해야 합니다.",
        "approved_sources": [
            {
                "id": "transaction",
                "page": "개념 카드 1",
                "text": "트랜잭션은 관련 변경을 하나의 작업 단위로 묶는다.",
            }
        ],
        "rubric_items": [
            {
                "id": "ACID-R1",
                "keyword": "트랜잭션 정의와 필요성",
                "weight": 20,
                "required": False,
                "evidenceIds": ["transaction"],
            }
        ],
    }


@pytest.fixture(autouse=True)
def _reset_rate_limiter():
    rate_limiter.reset()
    yield
    rate_limiter.reset()


def test_evaluate_returns_503_when_api_key_missing(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("LLM_API_KEY", raising=False)
    response = client.post("/api/v1/evaluate", json=_sample_payload())
    assert response.status_code == 503
    assert "GEMINI_API_KEY" in response.json()["detail"]


def test_evaluate_rejects_blank_answer(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    payload = _sample_payload()
    payload["answer"] = "   "
    response = client.post("/api/v1/evaluate", json=payload)
    assert response.status_code == 422


def test_evaluate_returns_validated_candidate(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")

    async def _fake_call_gemini(api_key: str, model: str, payload):
        assert api_key == "test-key"
        assert model == "gemini-2.5-flash"
        return CandidatePayload.model_validate(
            {
                "rubricResults": [
                    {
                        "rubricId": "ACID-R1",
                        "status": "MATCHED",
                        "evidenceId": "transaction",
                        "detail": "정의와 필요성을 설명함",
                    }
                ],
                "hasUnsupportedClaim": False,
                "evidenceConflict": False,
                "hintForNextStep": "사례를 구체화해 보세요.",
            }
        )

    monkeypatch.setattr("app.main._call_gemini", _fake_call_gemini)
    response = client.post("/api/v1/evaluate", json=_sample_payload())
    assert response.status_code == 200
    body = response.json()
    assert body["candidate"]["rubricResults"][0]["status"] == "MATCHED"
    assert body["candidate"]["hintForNextStep"] == "사례를 구체화해 보세요."


def test_evaluate_enforces_rate_limit(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(rate_limiter, "max_requests", 2)

    async def _fake_call_gemini(api_key: str, model: str, payload):
        return CandidatePayload.model_validate(
            {
                "rubricResults": [
                    {
                        "rubricId": "ACID-R1",
                        "status": "MATCHED",
                        "evidenceId": "transaction",
                        "detail": "ok",
                    }
                ],
                "hasUnsupportedClaim": False,
                "evidenceConflict": False,
                "hintForNextStep": "",
            }
        )

    monkeypatch.setattr("app.main._call_gemini", _fake_call_gemini)
    assert client.post("/api/v1/evaluate", json=_sample_payload()).status_code == 200
    assert client.post("/api/v1/evaluate", json=_sample_payload()).status_code == 200
    assert client.post("/api/v1/evaluate", json=_sample_payload()).status_code == 429


def test_call_gemini_parses_upstream_json(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "secret-server-key")

    class _FakeResponse:
        status_code = 200

        def json(self):
            return {
                "candidates": [
                    {
                        "content": {
                            "parts": [
                                {
                                    "text": json.dumps(
                                        {
                                            "rubricResults": [
                                                {
                                                    "rubricId": "ACID-R1",
                                                    "status": "MATCHED",
                                                    "evidenceId": "transaction",
                                                    "detail": "일치",
                                                }
                                            ],
                                            "hasUnsupportedClaim": False,
                                            "evidenceConflict": False,
                                            "hintForNextStep": "잘했습니다.",
                                        }
                                    )
                                }
                            ]
                        }
                    }
                ]
            }

    class _FakeAsyncClient:
        def __init__(self, timeout: float):
            self.timeout = timeout

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb):
            return False

        async def post(self, url: str, headers: dict, json: dict):
            assert headers["x-goog-api-key"] == "secret-server-key"
            assert "generativelanguage.googleapis.com" in url
            return _FakeResponse()

    monkeypatch.setattr("app.main.httpx.AsyncClient", _FakeAsyncClient)
    response = client.post("/api/v1/evaluate", json=_sample_payload())
    assert response.status_code == 200
    assert response.json()["candidate"]["rubricResults"][0]["rubricId"] == "ACID-R1"
