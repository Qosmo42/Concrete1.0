from __future__ import annotations

import hashlib
import io
import math
import wave
from array import array
from collections.abc import Sequence
from dataclasses import dataclass

from app.core.errors import AppError


@dataclass(frozen=True, slots=True)
class ValidatedVoiceAudio:
    content: bytes
    duration_ms: int
    rms: int


@dataclass(frozen=True, slots=True)
class ValidatedAnswerWav:
    content: bytes
    duration_ms: int
    sample_rate: int
    channels: int
    sample_width_bits: int
    sha256: str


def validate_answer_wav(content: bytes) -> ValidatedAnswerWav:
    """Validate the complete synthesized WAV object before save or download."""

    if not content:
        raise AppError(
            code="VOICE_ANSWER_AUDIO_EMPTY",
            message="The synthesized answer audio is empty.",
            status_code=422,
        )
    if not content.startswith(b"RIFF") or len(content) < 44 or content[8:12] != b"WAVE":
        raise AppError(
            code="VOICE_ANSWER_AUDIO_FORMAT_INVALID",
            message="The synthesized answer audio is not an approved WAV file.",
            status_code=422,
        )
    try:
        with wave.open(io.BytesIO(content), "rb") as stream:
            channels = stream.getnchannels()
            sample_rate = stream.getframerate()
            sample_width = stream.getsampwidth()
            frame_count = stream.getnframes()
            compression = stream.getcomptype()
            frames = stream.readframes(frame_count)
    except (EOFError, wave.Error) as exc:
        raise AppError(
            code="VOICE_ANSWER_AUDIO_FORMAT_INVALID",
            message="The synthesized answer WAV header is invalid.",
            status_code=422,
        ) from exc
    if (
        compression != "NONE"
        or channels not in {1, 2}
        or sample_rate not in {8_000, 16_000, 22_050, 24_000, 44_100, 48_000}
        or sample_width != 2
        or frame_count <= 0
        or len(frames) != frame_count * channels * sample_width
    ):
        raise AppError(
            code="VOICE_ANSWER_AUDIO_PARAMETERS_INVALID",
            message="The synthesized answer WAV parameters are unsupported.",
            status_code=422,
        )
    duration_ms = round(frame_count * 1_000 / sample_rate)
    if duration_ms <= 0:
        raise AppError(
            code="VOICE_ANSWER_AUDIO_PARAMETERS_INVALID",
            message="The synthesized answer WAV duration is invalid.",
            status_code=422,
        )
    return ValidatedAnswerWav(
        content=content,
        duration_ms=duration_ms,
        sample_rate=sample_rate,
        channels=channels,
        sample_width_bits=sample_width * 8,
        sha256=hashlib.sha256(content).hexdigest(),
    )


def validate_voice_wav(
    content: bytes,
    *,
    maximum_bytes: int,
    maximum_duration_ms: int,
    minimum_rms: int,
    declared_duration_ms: int,
) -> ValidatedVoiceAudio:
    if not content:
        raise AppError(
            code="VOICE_AUDIO_INVALID",
            message="The voice question is empty.",
            status_code=422,
        )
    if len(content) > maximum_bytes:
        raise AppError(
            code="VOICE_AUDIO_TOO_LARGE",
            message="The voice question exceeds the 20 MiB limit.",
            status_code=413,
        )
    if not content.startswith(b"RIFF") or content[8:12] != b"WAVE":
        raise AppError(
            code="VOICE_AUDIO_INVALID",
            message="The voice question is not a valid RIFF/WAVE file.",
            status_code=415,
        )
    try:
        with wave.open(io.BytesIO(content), "rb") as stream:
            channels = stream.getnchannels()
            frame_rate = stream.getframerate()
            sample_width = stream.getsampwidth()
            frames = stream.getnframes()
            payload = stream.readframes(frames)
    except (EOFError, wave.Error) as exc:
        raise AppError(
            code="VOICE_AUDIO_INVALID",
            message="The voice question WAV header is invalid.",
            status_code=415,
        ) from exc
    if channels not in {1, 2} or frame_rate <= 0 or sample_width not in {1, 2, 3, 4} or frames <= 0:
        raise AppError(
            code="VOICE_AUDIO_INVALID",
            message="The voice question WAV parameters are unsupported.",
            status_code=415,
        )
    duration_ms = round(frames * 1000 / frame_rate)
    if duration_ms <= 0 or duration_ms > maximum_duration_ms:
        raise AppError(
            code="VOICE_AUDIO_TOO_LONG",
            message="The voice question exceeds 60 seconds.",
            status_code=422,
        )
    tolerance = max(1000, round(duration_ms * 0.15))
    if abs(declared_duration_ms - duration_ms) > tolerance:
        raise AppError(
            code="VOICE_AUDIO_DURATION_MISMATCH",
            message="The declared recording duration does not match the WAV file.",
            status_code=422,
        )
    samples: Sequence[int]
    if sample_width == 1:
        samples = [value - 128 for value in payload]
    elif sample_width == 2:
        values = array("h")
        values.frombytes(payload)
        samples = values
    else:
        samples = [
            int.from_bytes(payload[index : index + sample_width], "little", signed=True)
            for index in range(0, len(payload) - sample_width + 1, sample_width)
        ]
    rms = round(math.sqrt(sum(value * value for value in samples) / len(samples))) if samples else 0
    if rms < minimum_rms:
        raise AppError(
            code="VOICE_AUDIO_SILENT",
            message="No audible question was detected.",
            status_code=422,
        )
    return ValidatedVoiceAudio(content=content, duration_ms=duration_ms, rms=rms)
