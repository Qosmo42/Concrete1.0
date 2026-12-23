"""Pluggable ASR engine protocols (streaming pass 1 and offline pass 2)."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Protocol, runtime_checkable

import numpy as np
import numpy.typing as npt

from occi.events import Utterance


@dataclass(frozen=True)
class Hotword:
    """Single contextual biasing phrase with weight and provenance."""

    phrase: str
    boost: float = 1.5
    source: str = "pack"


@dataclass(frozen=True)
class AsrResult:
    """Output returned by an offline second-pass ASR decoder."""

    text: str
    normalized_text: str = ""
    words: list[tuple[str, float, float, float]] = field(default_factory=list)
    avg_confidence: float | None = None
    raw_metadata: dict[str, Any] = field(default_factory=dict)


@runtime_checkable
class StreamingAsrEngine(Protocol):
    """Streaming first-pass recognizer protocol (Vosk or sherpa-onnx)."""

    def accept_pcm16(
        self,
        samples: npt.NDArray[np.int16],
        ts: float,
    ) -> list[Utterance]:
        """Accept 16 kHz mono PCM16 frames and emit partial or final utterances."""
        ...

    def finalize(
        self,
        ts: float,
        eot_detected_s: float | None = None,
    ) -> Utterance | None:
        """Flush buffered turn audio when VAD detects end-of-turn silence."""
        ...

    def set_hotwords(self, hotwords: list[Hotword]) -> None:
        """Update active contextual biasing terms if supported by the engine."""
        ...

    def reset(self) -> None:
        """Reset per-turn decoder state without unloading the model."""
        ...


@runtime_checkable
class OfflineAsrEngine(Protocol):
    """Offline second-pass recognizer protocol (Moonshine, Zipformer, or Whisper)."""

    def decode(
        self,
        pcm16: npt.NDArray[np.int16],
        hotwords: list[Hotword] | None = None,
    ) -> AsrResult:
        """Re-decode an isolated 16 kHz mono turn with optional hotword biasing."""
        ...
