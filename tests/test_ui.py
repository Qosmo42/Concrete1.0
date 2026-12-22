import io
import json
import wave
from pathlib import Path
from unittest.mock import Mock

from streamlit.testing.v1 import AppTest

from vpa import ui
from vpa.agent import AgentResult
from vpa.sarvam_io import SpeechTranscript
from vpa.tools import Source


def app():
    at = AppTest.from_file(Path(__file__).resolve().parents[1] / "app.py", default_timeout=15).run(timeout=15)
    assert not at.exception
    return at


def sample(at):
    at.button[0].click().run()
    assert not at.exception
    assert at.session_state["document"].page_count == 3


def make_wav():
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as writer:
        writer.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
        writer.writeframes(b"\x00\x00" * 100)
    return buffer.getvalue()


def mock_agent(monkeypatch, *, escalated=False):
    agent = Mock()
    agent.escalated = escalated
    agent.reply.return_value = AgentResult(
        spoken_text="The minimum tenure is 5 years.",
        display_text="The minimum tenure is 5 years.",
        sources=[Source("Example", "https://example.com")] if escalated else [],
        tools_called=["escalate_to_human"] if escalated else [],
        llm_ms=123,
        language="English",
        escalated=escalated,
    )
    monkeypatch.setattr(ui, "VoiceAgent", Mock(return_value=agent))
    return agent


def test_loads_and_empty_benchmarks(monkeypatch, tmp_path):
    monkeypatch.setattr(ui, "RESULTS_DIR", tmp_path)
    at = app()
    assert [tab.label for tab in at.tabs] == ["Talk", "Benchmarks"]
    assert at.toggle[0].value is False
    assert at.toggle[0].disabled
    assert at.chat_input[0].disabled
    assert any("No benchmark results yet" in item.value for item in at.info)


def test_sample_button_reset():
    at = app()
    sample(at)
    assert not at.chat_input[0].disabled
    assert any("sample_bank_faq.pdf" in item.value for item in at.success)
    at.button[1].click().run()
    assert at.session_state["turns"] == []
    assert at.session_state["document"] is not None
    assert not at.exception


def test_search_toggle_when_provider_configured(monkeypatch):
    monkeypatch.setattr(ui, "get_search_provider", lambda: Mock())
    at = app()
    assert not at.toggle[0].disabled
    at.toggle[0].set_value(True).run()
    assert at.toggle[0].value
    assert not at.exception


def test_text_turn_and_escalation(monkeypatch):
    agent = mock_agent(monkeypatch, escalated=True)
    speech = Mock(return_value=make_wav())
    monkeypatch.setattr(ui, "speak", speech)
    at = app()
    sample(at)
    at.chat_input[0].set_value("Minimum tenure?").run(timeout=15)
    assert not at.exception
    assert len(at.session_state["turns"]) == 1
    assert len(at.chat_message) == 2
    assert any("Escalated to a human agent" in item.value for item in at.warning)
    agent.reply.assert_called_once()
    speech.assert_called_once()
    at.run()
    agent.reply.assert_called_once()
    assert not at.exception


def test_text_survives_tts_failure(monkeypatch):
    mock_agent(monkeypatch)
    monkeypatch.setattr(ui, "speak", Mock(side_effect=RuntimeError("private failure payload")))
    at = app()
    sample(at)
    at.chat_input[0].set_value("Minimum tenure?").run()
    assert not at.exception
    turn = at.session_state["turns"][0]
    assert turn["result"].spoken_text
    assert turn["audio"] is None
    assert "private failure" not in turn["audio_error"]


def test_recording_processed_once(monkeypatch):
    agent = mock_agent(monkeypatch)
    stt = Mock(return_value=SpeechTranscript("Minimum tenure?", "en-IN", "English"))
    monkeypatch.setattr(ui, "transcribe", stt)
    monkeypatch.setattr(ui, "speak", Mock(return_value=make_wav()))
    at = app()
    sample(at)
    original_generation = at.session_state["mic_generation"]
    at.audio_input[0].upload("recording.wav", make_wav()).run(timeout=15)
    assert not at.exception
    assert at.session_state["mic_generation"] > original_generation
    assert len(at.session_state["turns"]) == 1
    at.run()
    assert not at.exception
    stt.assert_called_once()
    agent.reply.assert_called_once()


def test_benchmark_results_render(monkeypatch, tmp_path):
    data = {
        "run_at": "2026-12-20",
        "summary": [{"category": "PDF grounding", "passed": 12, "total": 12}],
        "latency_ms": {"llm": {"p50": 1500, "p95": 2600}},
    }
    (tmp_path / "latest.json").write_text(json.dumps(data))
    monkeypatch.setattr(ui, "RESULTS_DIR", tmp_path)
    at = app()
    assert len(at.dataframe) == 2
    assert not at.exception


def test_cloud_secrets_loading(monkeypatch):
    import os
    monkeypatch.setattr(ui, "load_dotenv", lambda: None)
    monkeypatch.delenv("SARVAM_API_KEY", raising=False)
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.setattr(ui.st, "secrets", {
        "SARVAM_API_KEY": "placeholder-sarvam",
        "GEMINI_API_KEY": "placeholder-gemini",
    })
    ui._load_credentials()
    assert os.getenv("SARVAM_API_KEY") == "placeholder-sarvam"
    assert os.getenv("GEMINI_API_KEY") == "placeholder-gemini"


def test_missing_credentials_do_not_crash_startup(monkeypatch):
    import os
    monkeypatch.setattr(ui, "load_dotenv", lambda: None)
    monkeypatch.delenv("SARVAM_API_KEY", raising=False)
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.setattr(ui.st, "secrets", {})
    at = app()
    assert not at.exception
    assert not os.getenv("SARVAM_API_KEY")
    assert not os.getenv("GEMINI_API_KEY")


def test_pdf_upload_and_invalid_replacement():
    from vpa.sample_faq import SAMPLE_PDF_PATH
    at = app()
    at.file_uploader[0].upload("loan.pdf", SAMPLE_PDF_PATH.read_bytes(), "application/pdf").run()
    assert not at.exception
    assert at.session_state["document"].name == "loan.pdf"
    assert at.session_state["document_origin"] == "upload"
    at.file_uploader[0].upload("broken.pdf", b"not a PDF", "application/pdf").run()
    assert not at.exception
    assert at.session_state["document"] is None
    assert at.chat_input[0].disabled
    assert at.error


def test_gemini_failure_shows_safe_message(monkeypatch):
    agent = mock_agent(monkeypatch)
    agent.reply.side_effect = RuntimeError("private error body")
    at = app()
    sample(at)
    at.chat_input[0].set_value("Question").run()
    assert not at.exception
    assert any("Gemini could not complete" in item.value for item in at.error)
    assert all("private error body" not in item.value for item in at.error)
