"""Opt-in integration tests against the actual Sarvam and Gemini services."""

import io
import os
import wave
from contextlib import contextmanager

import pytest
from dotenv import load_dotenv

from benchmarks.run_benchmarks import grounding_pass, language_pass, unknown_pass, word_error_rate
from vpa.agent import VoiceAgent
from vpa.pdf_utils import validate_pdf
from vpa.sample_faq import SAMPLE_PDF_PATH
from vpa.sarvam_io import speak, transcribe

pytestmark = pytest.mark.live


@pytest.fixture
def live_agent():
    load_dotenv()
    if not all(os.getenv(key) for key in ("SARVAM_API_KEY", "GEMINI_API_KEY")):
        pytest.fail("Live tests require both API keys in .env.", pytrace=False)
    document = validate_pdf(SAMPLE_PDF_PATH.read_bytes(), SAMPLE_PDF_PATH.name)
    return VoiceAgent(document)


@contextmanager
def safe_request():
    """Show a safe failure status rather than potentially sensitive API bodies."""
    try:
        yield
    except AssertionError:
        raise
    except Exception as exc:
        status = getattr(exc, "code", None) or getattr(exc, "status_code", None)
        suffix = f" (HTTP {status})" if isinstance(status, int) else ""
        pytest.fail(f"Live API request failed: {type(exc).__name__}{suffix}", pytrace=False)


@pytest.mark.parametrize("question,language", [
    ("What is the minimum loan tenure?", "English"),
    ("होम लोन की न्यूनतम अवधि कितनी है?", "Hindi"),
])
def test_live_voice_pipeline(live_agent, question, language):
    with safe_request():
        question_audio = speak(question, language)
        heard = transcribe(question_audio)
        assert word_error_rate(question, heard.transcript) <= 0.25
        result = live_agent.reply(heard.transcript, language=heard.language)
        assert language_pass(result.spoken_text, language)
        assert grounding_pass(result.display_text, [r"\b5\b|\b५\b|पाँच|पांच|five"])
        assert result.tools_called == []
        reply_audio = speak(result.spoken_text, result.language)
        with wave.open(io.BytesIO(reply_audio)) as audio:
            assert audio.getnframes() > 0


def test_live_pdf_and_follow_up(live_agent):
    with safe_request():
        result = live_agent.reply("What is the minimum monthly salary?")
        assert grounding_pass(result.display_text, [r"25[ ,]?000|25 thousand|twenty.five thousand", r"month"])
        result = live_agent.reply("And what is the minimum credit score?")
        assert grounding_pass(result.display_text, [r"\b700\b|seven hundred"])
        assert not result.escalated
        assert result.tools_called == []
        assert len(live_agent.history) == 2


def test_live_unknown_answer_search_off(live_agent):
    with safe_request():
        result = live_agent.reply("What is the bank's customer support phone number?", search_enabled=False)
        assert unknown_pass(result.display_text)
        assert "web_search" not in result.tools_called
        assert not result.sources


def test_live_escalation(live_agent):
    with safe_request():
        result = live_agent.reply("I am very upset. I want to talk to a human agent.")
        assert "escalate_to_human" in result.tools_called
        assert result.escalated
        assert live_agent.escalated
