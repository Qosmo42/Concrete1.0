import base64
import io
import wave
from types import SimpleNamespace
from unittest.mock import Mock

import pytest
from sarvamai.core.api_error import ApiError

from vpa import sarvam_io
from vpa.config import STT_MODEL, TTS_MODEL


def make_wav(frames=100, rate=16000):
    output = io.BytesIO()
    with wave.open(output, "wb") as writer:
        writer.setparams((1, 2, rate, 0, "NONE", "not compressed"))
        writer.writeframes(b"\x01\x02" * frames)
    return output.getvalue()


def frame_count(audio):
    with wave.open(io.BytesIO(audio), "rb") as reader:
        return reader.getnframes()


def test_join_wav_chunks():
    audio = sarvam_io.join_wav_chunks([make_wav(100), make_wav(200)])
    assert frame_count(audio) == 300
    with wave.open(io.BytesIO(audio), "rb") as reader:
        assert reader.readframes(300) == b"\x01\x02" * 300


def test_reject_mismatched_wav_formats():
    with pytest.raises(ValueError, match="different formats"):
        sarvam_io.join_wav_chunks([make_wav(rate=16000), make_wav(rate=22050)])


def test_speak_chunking_and_language():
    service = Mock()
    service.text_to_speech.convert.return_value = SimpleNamespace(
        audios=[base64.b64encode(make_wav()).decode()]
    )
    result = sarvam_io.speak("**Loan details.** " * 300, "Hinglish", client=service)
    calls = service.text_to_speech.convert.call_args_list
    assert len(calls) > 1
    assert frame_count(result) == 100 * len(calls)
    for call in calls:
        assert len(call.kwargs["text"]) <= 2500
        assert "*" not in call.kwargs["text"]
        assert call.kwargs["language_code"] == "hi-IN"
        assert call.kwargs["model"] == TTS_MODEL


def test_transcription():
    service = Mock()
    service.speech_to_text.transcribe.return_value = SimpleNamespace(
        transcript="  आपका लोन  ", language_code="hi-IN"
    )
    result = sarvam_io.transcribe(make_wav(), client=service)
    assert result.transcript == "आपका लोन"
    assert result.language == "Hindi"
    call = service.speech_to_text.transcribe.call_args.kwargs
    assert call["model"] == STT_MODEL
    assert call["file"].name == "recording.wav"


def test_retry_once_with_fresh_file(monkeypatch):
    monkeypatch.setattr(sarvam_io.time, "sleep", Mock())
    service = Mock()

    def request(**kwargs):
        assert kwargs["file"].tell() == 0
        kwargs["file"].read()
        if service.speech_to_text.transcribe.call_count == 1:
            raise ApiError(status_code=503)
        return SimpleNamespace(transcript="Hello", language_code="en-IN")

    service.speech_to_text.transcribe.side_effect = request
    assert sarvam_io.transcribe(make_wav(), client=service).transcript == "Hello"
    assert service.speech_to_text.transcribe.call_count == 2


def test_no_retry_for_invalid_credentials(monkeypatch):
    monkeypatch.setattr(sarvam_io.time, "sleep", Mock())
    operation = Mock(side_effect=ApiError(status_code=401))
    with pytest.raises(ApiError):
        sarvam_io._with_retry(operation)
    operation.assert_called_once()


def test_retry_only_once(monkeypatch):
    monkeypatch.setattr(sarvam_io.time, "sleep", Mock())
    operation = Mock(side_effect=ApiError(status_code=429))
    with pytest.raises(ApiError):
        sarvam_io._with_retry(operation)
    assert operation.call_count == 2


def test_reject_long_recording_without_api_call():
    service = Mock()
    with pytest.raises(ValueError, match="30 seconds"):
        sarvam_io.transcribe(make_wav(frames=31 * 16000), client=service)
    service.speech_to_text.transcribe.assert_not_called()


def test_reject_invalid_recording():
    with pytest.raises(ValueError, match="WAV"):
        sarvam_io.transcribe(b"invalid", client=Mock())


def test_reject_empty_speech():
    service = Mock()
    with pytest.raises(ValueError, match="no text"):
        sarvam_io.speak("  ", client=service)
    service.text_to_speech.convert.assert_not_called()
