"""Silero VAD (ONNX) voice activity detection and speech-turn segmentation.

Runs the Silero VAD ONNX model on 512-sample (32 ms) 16 kHz mono chunks via
``onnxruntime`` (CPU only, no PyTorch). Buffers ~300 ms of pre-roll audio so
the start of each utterance is never clipped, and signals end-of-turn once
trailing silence exceeds ``min_silence_ms``.
"""

from __future__ import annotations

import math
from collections import deque
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import numpy as np
import numpy.typing as npt
import onnxruntime as ort  # type: ignore[import-untyped]

from occi.events import AudioFrame


@dataclass
class VadDecision:
    """Result of processing one 512-sample frame through ``VadSegmenter``."""

    emit_frames: list[AudioFrame] = field(default_factory=list)
    in_speech: bool = False
    end_of_turn: bool = False
    speech_prob: float = 0.0


class SileroVadSession:
    """Per-stream ONNX state wrapper for Silero VAD (supports v5 and v4 ONNX layouts)."""

    def __init__(
        self,
        ort_session: ort.InferenceSession,
        sample_rate: int = 16000,
    ) -> None:
        self._session = ort_session
        self._sample_rate = int(sample_rate)

        input_meta = {inp.name: inp for inp in ort_session.get_inputs()}
        self._is_v5 = "state" in input_meta
        sr_meta = input_meta.get("sr")
        self._sr_is_1d = bool(sr_meta is not None and len(sr_meta.shape) == 1)

        self._context_size = 64 if self._sample_rate == 16000 else 32
        self.reset()

    def reset(self) -> None:
        """Reset recurrent LSTM state and context window between calls."""
        if self._is_v5:
            self._state = np.zeros((2, 1, 128), dtype=np.float32)
            self._context = np.zeros((1, self._context_size), dtype=np.float32)
        else:
            self._h = np.zeros((2, 1, 64), dtype=np.float32)
            self._c = np.zeros((2, 1, 64), dtype=np.float32)

    def score_chunk(self, pcm16: npt.NDArray[np.int16]) -> float:
        """Return speech probability ``[0.0, 1.0]`` for a 512-sample ``int16`` chunk."""
        expected = 512 if self._sample_rate == 16000 else 256
        arr = np.asarray(pcm16, dtype=np.int16).ravel()
        if arr.size != expected:
            raise ValueError(
                f"Expected {expected} samples for {self._sample_rate} Hz VAD, got {arr.size}"
            )

        audio_f32 = (arr.astype(np.float32) / 32768.0).reshape(1, expected)
        sr_val = (
            np.array([self._sample_rate], dtype=np.int64)
            if self._sr_is_1d
            else np.array(self._sample_rate, dtype=np.int64)
        )

        if self._is_v5:
            x = np.concatenate((self._context, audio_f32), axis=1)
            out_prob, new_state = self._session.run(
                None,
                {"input": x, "state": self._state, "sr": sr_val},
            )
            self._state = np.asarray(new_state, dtype=np.float32)
            self._context = x[:, -self._context_size :]
        else:
            out_prob, new_h, new_c = self._session.run(
                None,
                {"input": audio_f32, "h": self._h, "c": self._c, "sr": sr_val},
            )
            self._h = np.asarray(new_h, dtype=np.float32)
            self._c = np.asarray(new_c, dtype=np.float32)

        return float(np.asarray(out_prob).reshape(-1)[0])


class SileroVadModel:
    """Loads ``silero_vad.onnx`` once and creates lightweight per-stream sessions."""

    def __init__(self, model_path: Path, sample_rate: int = 16000) -> None:
        if not model_path.is_file():
            raise FileNotFoundError(f"Silero VAD ONNX model not found: {model_path}")
        self.model_path = model_path
        self.sample_rate = sample_rate

        opts = ort.SessionOptions()
        opts.inter_op_num_threads = 1
        opts.intra_op_num_threads = 1
        providers = (
            ["CPUExecutionProvider"]
            if "CPUExecutionProvider" in ort.get_available_providers()
            else None
        )
        self._ort_session = ort.InferenceSession(
            str(model_path),
            sess_options=opts,
            providers=providers,
        )

    def create_stream_session(self) -> SileroVadSession:
        """Create an independent stateful VAD scorer for one audio stream."""
        return SileroVadSession(self._ort_session, sample_rate=self.sample_rate)


class VadSegmenter:
    """Turns per-chunk speech probabilities into padded speech segments and end-of-turn events."""

    def __init__(
        self,
        scorer: Callable[[npt.NDArray[np.int16]], float],
        threshold: float = 0.5,
        min_silence_ms: int = 700,
        speech_pad_ms: int = 300,
        chunk_ms: int = 32,
    ) -> None:
        self._scorer = scorer
        self.threshold = float(threshold)
        self.min_silence_ms = int(min_silence_ms)
        self.speech_pad_ms = int(speech_pad_ms)
        self.chunk_ms = int(chunk_ms)

        pre_chunks = max(1, math.ceil(self.speech_pad_ms / max(1, self.chunk_ms)))
        self._pre_roll: deque[AudioFrame] = deque(maxlen=pre_chunks)
        self._in_speech = False
        self._silence_ms = 0

    @property
    def in_speech(self) -> bool:
        """Return True when currently inside an active speech turn."""
        return self._in_speech

    def reset(self) -> None:
        """Clear pre-roll buffer and speech state."""
        self._pre_roll.clear()
        self._in_speech = False
        self._silence_ms = 0

    def process_frame(self, frame: AudioFrame) -> VadDecision:
        """Evaluate one 512-sample frame and decide what audio to pass to Vosk."""
        prob = 0.0 if frame.is_synthetic_silence else self._scorer(frame.pcm16)

        is_speech = prob >= self.threshold

        if not self._in_speech:
            if is_speech:
                self._in_speech = True
                self._silence_ms = 0
                emit = list(self._pre_roll)
                self._pre_roll.clear()
                emit.append(frame)
                return VadDecision(
                    emit_frames=emit,
                    in_speech=True,
                    end_of_turn=False,
                    speech_prob=prob,
                )

            self._pre_roll.append(frame)
            return VadDecision(
                emit_frames=[],
                in_speech=False,
                end_of_turn=False,
                speech_prob=prob,
            )

        # Currently inside an active speech turn.
        if is_speech:
            self._silence_ms = 0
            return VadDecision(
                emit_frames=[frame],
                in_speech=True,
                end_of_turn=False,
                speech_prob=prob,
            )

        self._silence_ms += self.chunk_ms
        if self._silence_ms >= self.min_silence_ms:
            self._in_speech = False
            self._silence_ms = 0
            self._pre_roll.clear()
            return VadDecision(
                emit_frames=[],
                in_speech=False,
                end_of_turn=True,
                speech_prob=prob,
            )

        # Forward every frame while the turn remains open so 300-700 ms pauses are preserved.
        return VadDecision(
            emit_frames=[frame],
            in_speech=True,
            end_of_turn=False,
            speech_prob=prob,
        )


def create_ort_vad_session(model_path: Path, sample_rate: int = 16000) -> Any:
    """Convenience helper returning a ``SileroVadModel``."""
    return SileroVadModel(model_path=model_path, sample_rate=sample_rate)
