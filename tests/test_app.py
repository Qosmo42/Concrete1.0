from pathlib import Path

import pytest
from streamlit.testing.v1 import AppTest

from market_pulse.ollama_client import AnalysisError, OllamaClient

APP = Path(__file__).resolve().parent.parent / "app.py"


@pytest.fixture(autouse=True)
def local_mode(monkeypatch):
    monkeypatch.setenv("MARKET_PULSE_MODE", "local")
    monkeypatch.setenv("GROQ_API_KEY", "")


def test_dashboard_offline_demo(monkeypatch):
    def offline(self):
        raise AnalysisError("offline")

    monkeypatch.setattr(OllamaClient, "models", offline)
    app = AppTest.from_file(APP, default_timeout=30).run()
    assert not app.exception
    assert app.session_state.result.source == "demo"
    assert len(app.session_state.result.comments) == 100
    assert len(app.get("plotly_chart")) == 5
    assert app.button[1].disabled


def test_manual_entry_with_test_double(monkeypatch):
    from test_pipeline import ScriptedClient

    scripted = ScriptedClient()
    monkeypatch.setattr(OllamaClient, "models", lambda self: ["qwen3:8b"])
    monkeypatch.setattr(OllamaClient, "ensure_available", lambda self: None)
    monkeypatch.setattr(OllamaClient, "ask", lambda self, role, data, schema: scripted.ask(role, data, schema))
    app = AppTest.from_file(APP, default_timeout=30).run()
    assert not app.exception
    app.button[1].click().run()
    assert any("أدخل تعليقاً" in error.value for error in app.error)
    app.text_area[0].set_value("ممكن مقاس أكبر؟\nفي عندكم لون ثاني؟")
    app.button[1].click().run()
    assert not app.exception
    result = app.session_state.result
    assert result.source == "ollama"
    assert result.sentiment_counts["neutral"] == 2
    assert len(result.comments) == 2


def test_selected_model_missing_does_not_silently_start_alternative(monkeypatch):
    monkeypatch.setenv("MARKET_PULSE_MODEL", "qwen3:missing-test")
    monkeypatch.setattr(OllamaClient, "models", lambda self: ["qwen3:8b"])
    app = AppTest.from_file(APP, default_timeout=30).run()
    assert not app.exception
    assert app.session_state.result.source == "demo"
    assert app.selectbox[0].value is None
    assert app.button[1].disabled
    assert any("qwen3:missing-test" in alert.value for alert in app.warning)
