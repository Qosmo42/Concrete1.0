from __future__ import annotations

import asyncio
import logging
import os
import tempfile
import time
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any

from app.config import Settings
from app.hardware import HardwareSnapshot, RuntimeProfile, detect_hardware, select_runtime_profile

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class SegmentInfo:
    id: int
    start: float
    end: float
    text: str


@dataclass(frozen=True)
class TranscriptionResult:
    text: str
    language: str
    language_probability: float
    duration_seconds: float
    inference_ms: int
    segments: tuple[SegmentInfo, ...]
    model_id: str
    device: str
    compute_type: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "text": self.text,
            "language": self.language,
            "language_probability": self.language_probability,
            "duration_seconds": self.duration_seconds,
            "inference_ms": self.inference_ms,
            "segments": [asdict(s) for s in self.segments],
            "model": self.model_id,
            "device": self.device,
            "compute_type": self.compute_type,
        }


class EngineNotReadyError(RuntimeError):
    """Raised when the Whisper model has not finished loading."""


class WhisperEngine:
    """Thread/async-safe wrapper around faster-whisper with single-flight locking."""

    def __init__(
        self,
        settings: Settings,
        hardware: HardwareSnapshot | None = None,
        profile: RuntimeProfile | None = None,
    ) -> None:
        self.settings = settings
        self.hardware = hardware or detect_hardware()
        self.profile = profile or select_runtime_profile(self.hardware, settings)
        self._model: Any = None
        self._load_error: str | None = None
        self._lock = asyncio.Lock()
        self._load_ms: int | None = None

    @property
    def is_loaded(self) -> bool:
        return self._model is not None

    @property
    def load_error(self) -> str | None:
        return self._load_error

    @property
    def load_ms(self) -> int | None:
        return self._load_ms

    def _build_model_sync(self) -> Any:
        from faster_whisper import WhisperModel

        download_root = self.settings.resolved_download_root()
        logger.info(
            "Loading faster-whisper model=%s device=%s compute_type=%s download_root=%s",
            self.profile.model_id,
            self.profile.device,
            self.profile.compute_type,
            download_root,
        )
        t0 = time.perf_counter()
        model = WhisperModel(
            self.profile.model_id,
            device=self.profile.device,
            device_index=self.profile.device_index,
            compute_type=self.profile.compute_type,
            cpu_threads=self.profile.cpu_threads,
            download_root=download_root,
        )
        self._load_ms = int((time.perf_counter() - t0) * 1000)
        logger.info("Loaded faster-whisper model '%s' in %d ms", self.profile.model_id, self._load_ms)
        return model

    async def load(self) -> None:
        """Load the model into VRAM (or RAM on CPU). Safe to call multiple times."""
        async with self._lock:
            if self._model is not None:
                return
            try:
                self._load_error = None
                self._model = await asyncio.to_thread(self._build_model_sync)
            except Exception as exc:
                self._load_error = str(exc)
                logger.exception("Failed to load faster-whisper model '%s'", self.profile.model_id)
                raise

    def _transcribe_sync(
        self,
        audio_path: str,
        language: str | None,
        initial_prompt: str | None,
    ) -> TranscriptionResult:
        if self._model is None:
            raise EngineNotReadyError("Whisper model is not loaded")

        t0 = time.perf_counter()
        segments_iter, info = self._model.transcribe(
            audio_path,
            language=language,
            beam_size=self.settings.whisper_beam_size,
            vad_filter=self.settings.whisper_vad_filter,
            vad_parameters={"min_silence_duration_ms": 500} if self.settings.whisper_vad_filter else None,
            initial_prompt=initial_prompt or None,
            condition_on_previous_text=True,
        )

        collected: list[SegmentInfo] = []
        text_parts: list[str] = []
        for idx, seg in enumerate(segments_iter):
            piece = seg.text.strip()
            if piece:
                text_parts.append(piece)
                collected.append(
                    SegmentInfo(
                        id=idx,
                        start=round(float(seg.start), 3),
                        end=round(float(seg.end), 3),
                        text=piece,
                    )
                )

        inference_ms = int((time.perf_counter() - t0) * 1000)
        return TranscriptionResult(
            text=" ".join(text_parts).strip(),
            language=str(getattr(info, "language", language or "unknown")),
            language_probability=round(float(getattr(info, "language_probability", 0.0)), 4),
            duration_seconds=round(float(getattr(info, "duration", 0.0)), 3),
            inference_ms=inference_ms,
            segments=tuple(collected),
            model_id=self.profile.model_id,
            device=self.profile.device,
            compute_type=self.profile.compute_type,
        )

    async def transcribe_bytes(
        self,
        audio_bytes: bytes,
        filename: str = "audio.webm",
        language: str | None = None,
        initial_prompt: str | None = None,
    ) -> TranscriptionResult:
        """Transcribe uploaded audio bytes with single-flight GPU protection."""
        if not self.is_loaded:
            await self.load()

        suffix = Path(filename).suffix or ".webm"
        tmp_path: str | None = None
        try:
            with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
                tmp.write(audio_bytes)
                tmp_path = tmp.name

            # Serialize GPU inference so concurrent requests cannot spike VRAM on 4-6 GB GPUs.
            async with self._lock:
                return await asyncio.to_thread(
                    self._transcribe_sync,
                    tmp_path,
                    language,
                    initial_prompt,
                )
        finally:
            if tmp_path and os.path.exists(tmp_path):
                try:
                    os.remove(tmp_path)
                except OSError:
                    pass
