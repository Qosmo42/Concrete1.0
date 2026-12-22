"""Sarvam speech-to-text and text-to-speech integration."""

import base64
import io
import os
import time
import wave
from dataclasses import dataclass
from typing import Callable, TypeVar

import httpx
from dotenv import load_dotenv
from sarvamai import SarvamAI

from vpa.config import (
    API_TIMEOUT_SECONDS,
    DEFAULT_VOICE,
    RETRY_DELAY_SECONDS,
    STT_MAX_SECONDS,
    STT_MODEL,
    TTS_MODEL,
    TTS_SAMPLE_RATE,
)
from vpa.text_utils import chunk_text, detect_language, language_code, strip_markdown

T = TypeVar("T")


@dataclass(frozen=True)
class SpeechTranscript:
    transcript: str
    language_code: str | None
    language: str


def _client() -> SarvamAI:
    load_dotenv()
    key = os.getenv("SARVAM_API_KEY")
    if not key:
        raise ValueError("Set SARVAM_API_KEY in .env.")
    return SarvamAI(api_subscription_key=key, timeout=API_TIMEOUT_SECONDS)


def _with_retry(operation: Callable[[], T]) -> T:
    """Retry once only for temporary network errors or retryable HTTP statuses."""
    try:
        return operation()
    except Exception as exc:
        status = getattr(exc, "status_code", None)
        transient = isinstance(exc, (httpx.TransportError, TimeoutError, ConnectionError))
        if not transient and status not in {408, 429, 500, 502, 503, 504}:
            raise
        time.sleep(RETRY_DELAY_SECONDS)
        return operation()


def _wav_duration(audio: bytes) -> float:
    try:
        with wave.open(io.BytesIO(audio), "rb") as reader:
            duration = reader.getnframes() / reader.getframerate()
            if duration <= 0:
                raise ValueError("The recording is empty.")
            return duration
    except (wave.Error, EOFError) as exc:
        raise ValueError("Expected a valid WAV recording.") from exc


def transcribe(audio: bytes, *, client: SarvamAI | None = None) -> SpeechTranscript:
    """Transcribe a short WAV recording and identify its language."""
    if _wav_duration(audio) > STT_MAX_SECONDS:
        raise ValueError(f"Record at most {STT_MAX_SECONDS} seconds at a time.")
    service = client if client is not None else _client()

    def request():
        # Each retry needs a fresh file positioned at the beginning.
        file = io.BytesIO(audio)
        file.name = "recording.wav"
        return service.speech_to_text.transcribe(
            file=file,
            model=STT_MODEL,
            mode="transcribe",
            language_code="unknown",
            request_options={"max_retries": 0},
        )

    result = _with_retry(request)
    text = (result.transcript or "").strip()
    if not text:
        raise ValueError("No speech was recognized. Please try again.")
    code = result.language_code
    return SpeechTranscript(text, code, detect_language(text, code))


def join_wav_chunks(chunks: list[bytes]) -> bytes:
    """Combine WAV PCM frames into one playable WAV, not multiple headers."""
    if not chunks:
        raise ValueError("No audio was generated.")
    output = io.BytesIO()
    expected = None
    try:
        with wave.open(output, "wb") as writer:
            for chunk in chunks:
                with wave.open(io.BytesIO(chunk), "rb") as reader:
                    audio_format = (
                        reader.getnchannels(),
                        reader.getsampwidth(),
                        reader.getframerate(),
                        reader.getcomptype(),
                    )
                    if expected is None:
                        expected = audio_format
                        writer.setnchannels(audio_format[0])
                        writer.setsampwidth(audio_format[1])
                        writer.setframerate(audio_format[2])
                        writer.setcomptype(audio_format[3], reader.getcompname())
                    elif audio_format != expected:
                        raise ValueError("TTS audio chunks have different formats.")
                    frames = reader.readframes(reader.getnframes())
                    if len(frames) != reader.getnframes() * audio_format[0] * audio_format[1]:
                        raise ValueError("TTS returned incomplete audio.")
                    writer.writeframes(frames)
    except (wave.Error, EOFError) as exc:
        raise ValueError("TTS returned an invalid WAV audio chunk.") from exc
    return output.getvalue()


def speak(
    text: str,
    language: str = "English",
    voice: str = DEFAULT_VOICE,
    *,
    client: SarvamAI | None = None,
) -> bytes:
    """Synthesize clean text in chunks and return one WAV file in memory."""
    parts = chunk_text(strip_markdown(text))
    if not parts:
        raise ValueError("There is no text to speak.")
    service = client if client is not None else _client()
    audio_chunks = []
    for part in parts:
        response = _with_retry(
            lambda: service.text_to_speech.convert(
                text=part,
                language_code=language_code(language),
                model=TTS_MODEL,
                speaker=voice,
                speech_sample_rate=TTS_SAMPLE_RATE,
                output_audio_codec="wav",
                request_options={"max_retries": 0},
            )
        )
        if not response.audios:
            raise ValueError("Sarvam returned no audio.")
        audio_chunks.extend(base64.b64decode(item, validate=True) for item in response.audios)
    return join_wav_chunks(audio_chunks)
