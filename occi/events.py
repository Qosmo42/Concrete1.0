"""Typed event dataclasses passed between OCCI pipeline threads and the UI."""

from __future__ import annotations

from dataclasses import dataclass, field
from enum import StrEnum
from typing import Literal

import numpy as np
import numpy.typing as npt

Speaker = Literal["you", "other"]
StreamState = Literal[
    "idle", "connecting", "connected", "reconnecting", "error", "stopped"
]


class FallbackReason(StrEnum):
    """Unified fallback cause codes shared across recommender, UI, and reports."""

    TIMEOUT = "timeout"
    INVALID_JSON = "invalid_json"
    REPETITION = "repetition"
    BANNED_PHRASE = "banned_phrase"
    UNVERIFIED_NUMBER = "unverified_number"
    NO_LLM = "no_llm"
    CANCELLED = "cancelled"
    WORKER_CRASHED = "worker_crashed"


@dataclass(frozen=True)
class AudioFrame:
    """A single 16 kHz mono int16 audio chunk captured from one stream."""

    speaker: Speaker
    pcm16: npt.NDArray[np.int16]
    timestamp_s: float
    sample_rate: int = 16000
    rms: float = 0.0
    peak: float = 0.0
    is_synthetic_silence: bool = False


@dataclass(frozen=True)
class AudioLevelUpdate:
    """Normalized audio meter reading (0.0 to 1.0) for the UI."""

    speaker: Speaker
    rms: float
    peak: float
    timestamp_s: float


@dataclass(frozen=True)
class StreamHealthEvent:
    """Status update emitted when an audio stream connects, drops, or recovers."""

    speaker: Speaker
    state: StreamState
    message: str


@dataclass(frozen=True)
class EchoWarningEvent:
    """Warning emitted when the microphone appears to be picking up speaker audio."""

    active: bool
    message: str
    similarity: float = 0.0


@dataclass
class Utterance:
    """A partial or final transcribed speech segment from one speaker."""

    id: str
    session_id: str
    speaker: Speaker
    start_time: float
    end_time: float
    text: str
    normalized_text: str
    language: str
    is_final: bool
    eot_detected_s: float | None = None
    asr_final_s: float | None = None
    words: list[tuple[str, float, float, float]] = field(default_factory=list)
    avg_confidence: float | None = None
    asr_pass: int = 1


@dataclass
class Suggestion:
    """A validated recommendation produced by the intelligence pipeline."""

    id: str
    utterance_id: str
    should_suggest: bool
    intent: str
    suggested_reply: str
    reason: str
    strategy: str
    confidence: Literal["low", "medium", "high"]
    card_ids_used: list[str] = field(default_factory=list)
    needs_info: str | None = None
    topic: str = ""
    customer_need: str | None = None
    has_unverified_numbers: bool = False
    unverified_numbers: list[str] = field(default_factory=list)
    needs_check_before_quoting: bool = False
    stage: Literal["card", "ai"] = "ai"
