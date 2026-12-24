"""Cloud transport and consent tests using explicit network test doubles."""
import json
from pathlib import Path

import pytest
from pypdf import PdfReader
from io import BytesIO
from streamlit.testing.v1 import AppTest

from market_pulse import groq_client
from market_pulse.domain import Classifications, PrivacyReview, Redactions, StrategyDrafts, VerificationReview
from market_pulse.groq_client import GroqClient, MAX_CLOUD_COMMENTS, cloud_preview
from market_pulse.ingestion import InputError
from market_pulse.ollama_client import AnalysisError, OllamaClient
from market_pulse.pipeline import analyze
from market_pulse.report import generate_pdf
from test_pipeline import ScriptedClient


class Response:
    def __init__(self, status, body=None, headers=None):
        self.status_code = status
        self.body = body or {}
        self.headers = headers or {}

    def json(self):
        return self.body


@pytest.fixture
def transport(monkeypatch):
    client = GroqClient("test-only-key")
    scripted = ScriptedClient()
    calls = []
    monkeypatch.setattr(groq_client._QUOTA, "acquire", lambda: None)
    monkeypatch.setattr(client.session, "get", lambda *args, **kwargs: Response(200, {"data": [{"id": client.model}]}))
    schemas = {schema.__name__: schema for schema in (Classifications, PrivacyReview, Redactions,
                                                        StrategyDrafts, VerificationReview)}

    def post(url, *, json, timeout, allow_redirects):
        assert url == "https://api.groq.com/openai/v1/chat/completions"
        assert allow_redirects is False
        calls.append(json)
        schema = schemas[json["response_format"]["json_schema"]["name"]]
        data = __import__("json").loads(json["messages"][1]["content"])
        result = scripted.ask(json["messages"][0]["content"], data, schema)
        return Response(200, {"choices": [{"message": {"content": result.model_dump_json()}, "finish_reason": "stop"}]})

    monkeypatch.setattr(client.session, "post", post)
    return client, scripted, calls


def test_cloud_requires_confirmation_and_limits(transport):
    client, _, calls = transport
    with pytest.raises(InputError, match="تأكيد"):
        analyze(["في مقاس أكبر؟"], client)
    with pytest.raises(InputError, match=str(MAX_CLOUD_COMMENTS)):
        cloud_preview([f"تعليق اختبار {i}" for i in range(MAX_CLOUD_COMMENTS + 1)], confirmed=True)
    assert not calls


def test_cloud_four_agents_sanitized_grounded_pdf(transport):
    client, scripted, calls = transport
    result = analyze(["في مقاس أكبر؟ اتصلوا على 0591234567", "في لون أخضر ومقاس واسع؟"], client,
                     cloud_confirmed=True, synthetic=True)
    assert result.source == "groq" and result.synthetic
    assert result.sentiment_counts["neutral"] == 2
    assert scripted.calls == {"Redactions": 1, "Classifications": 1, "VerificationReview": 2, "StrategyDrafts": 1}
    assert all("0591234567" not in json.dumps(payload, ensure_ascii=False) for payload in calls)
    assert all("test-only-key" not in json.dumps(payload) for payload in calls)
    assert all(payload["response_format"]["json_schema"]["strict"] for payload in calls)
    assert all(set(topic.evidence_ids) <= {comment.id for comment in result.comments} for topic in result.topics)
    assert all(topic.count == len(topic.evidence_ids) for topic in result.topics)
    assert result.recommendations
    pdf = PdfReader(BytesIO(generate_pdf(result)))
    assert any("Groq" in page.extract_text() for page in pdf.pages)
    assert client._approved is False


def test_cloud_blocks_identifiers_at_transport(transport):
    client, _, calls = transport
    with client.analysis_slot(), pytest.raises(AnalysisError, match="الخصوصية"):
        client.ask("test", {"nested": [{"text": "email test@example.com"}]}, PrivacyReview)
    assert not calls


def test_rate_limit_retry_and_terminal_failure(transport, monkeypatch):
    client, _, calls = transport
    normal = client.session.post
    sleeps = []
    monkeypatch.setattr(groq_client, "sleep", sleeps.append)
    responses = iter([Response(429, headers={"retry-after": "2"}), None])

    def post(*args, **kwargs):
        response = next(responses)
        return response if response else normal(*args, **kwargs)

    monkeypatch.setattr(client.session, "post", post)
    with client.analysis_slot():
        result = client.ask("privacy", {"comments": [{"id": "C0001", "text": "في مقاس أكبر؟"}]}, PrivacyReview)
        assert result.clear_ids == ["C0001"]
    assert sleeps == [2]
    monkeypatch.setattr(client.session, "post", lambda *args, **kwargs: Response(429, headers={"retry-after": "1200"}))
    with client.analysis_slot(), pytest.raises(AnalysisError, match="الحد|حد Groq"):
        client.ask("privacy", {}, PrivacyReview)
    assert sleeps == [2]


def test_cloud_app_missing_key_keeps_labeled_demo(monkeypatch):
    monkeypatch.setenv("MARKET_PULSE_MODE", "cloud")
    monkeypatch.setenv("GROQ_API_KEY", "")
    def no_local_probe(self):
        raise AssertionError("hosted mode must not probe Ollama")
    monkeypatch.setattr(OllamaClient, "models", no_local_probe)
    app = AppTest.from_file(Path(__file__).resolve().parents[1] / "app.py").run()
    assert not app.exception and app.session_state.result.source == "demo"
    assert not app.text_area
    app.checkbox[0].check().run()
    assert not app.exception and app.text_area
    assert app.button[0].disabled
