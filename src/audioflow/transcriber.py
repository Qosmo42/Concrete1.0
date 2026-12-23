"""Offline faster-whisper transcription with soundfile+scipy decoding, Silero VAD pre-gate, and warm cache."""

from __future__ import annotations

import gc
import inspect
import json
import math
import os
import threading
import time
from collections.abc import Callable
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any

import numpy as np
import soundfile as sf
from faster_whisper import WhisperModel
from faster_whisper.vad import VadOptions, get_speech_timestamps
from scipy.signal import resample_poly

from audioflow.audio_diagnostics import (
    analyze_audio_track,
    diagnose_session_interlocutors,
    normalize_low_volume_speech,
)
from audioflow.config import AppConfig, TranscriptionConfig, resolve_whisper_model_path


@dataclass(frozen=True, slots=True)
class TranscriptSegment:
    """Single timestamped transcript utterance attributed to ME or SYSTEM AUDIO."""

    start: float
    end: float
    source: str
    text: str
    language: str


@dataclass(slots=True)
class TranscriptionResult:
    """Complete transcription output for a recorded session."""

    segments: list[TranscriptSegment]
    detected_languages: dict[str, dict[str, Any]]
    elapsed_seconds: float
    audio_duration_seconds: float
    real_time_factor: float
    transcript_txt_path: Path
    transcript_json_path: Path
    model_info: dict[str, Any]
    model_load_seconds: float = 0.0
    inference_seconds: float = 0.0
    inference_rtf: float = 0.0
    provider: str = "whisper_local"
    is_cloud: bool = False
    progressive: bool = False
    finalization_latency_seconds: float | None = None
    audio_warnings: list[str] = field(default_factory=list)
    audio_diagnostics: dict[str, Any] = field(default_factory=dict)


def load_audio_16k_mono(audio_path: Path) -> tuple[np.ndarray, float]:
    """Decode WAV/FLAC with soundfile and resample to 16 kHz mono float32 (bypasses av==19.1.0 bug)."""
    data, sample_rate = sf.read(str(audio_path), dtype="float32", always_2d=True)
    if data.size == 0 or sample_rate <= 0:
        return (np.zeros(0, dtype=np.float32), 0.0)

    if data.shape[1] == 1:
        mono = data[:, 0]
    else:
        mono = data.mean(axis=1, dtype=np.float32)

    duration = float(mono.shape[0]) / float(sample_rate)

    if sample_rate != 16000:
        divisor = math.gcd(16000, int(sample_rate))
        up = 16000 // divisor
        down = int(sample_rate) // divisor
        mono = resample_poly(mono, up, down).astype(np.float32)

    return (np.ascontiguousarray(mono, dtype=np.float32), duration)


def has_speech_silero_vad(audio_16k: np.ndarray, t_cfg: TranscriptionConfig) -> tuple[bool, float]:
    """Run faster-whisper's bundled Silero VAD v6 ONNX model without loading WhisperModel."""
    if audio_16k.size == 0:
        return (False, 0.0)
    vad_opts = VadOptions(
        threshold=t_cfg.vad_threshold,
        min_silence_duration_ms=t_cfg.vad_min_silence_ms,
    )
    chunks = get_speech_timestamps(audio_16k, vad_options=vad_opts, sampling_rate=16000)
    speech_sec = sum(max(0, int(c["end"]) - int(c["start"])) for c in chunks) / 16000.0
    return (len(chunks) > 0, round(speech_sec, 3))


def _format_ts(seconds: float) -> str:
    total = max(0, int(round(seconds)))
    hours, rem = divmod(total, 3600)
    minutes, secs = divmod(rem, 60)
    if hours > 0:
        return f"{hours:02d}:{minutes:02d}:{secs:02d}"
    return f"{minutes:02d}:{secs:02d}"


def _supports_kwarg(fn: Any, name: str) -> bool:
    try:
        sig = inspect.signature(fn)
    except (TypeError, ValueError):
        return False
    if name in sig.parameters:
        return True
    return any(p.kind == inspect.Parameter.VAR_KEYWORD for p in sig.parameters.values())


class OfflineTranscriber:
    """Single-worker offline Whisper Small INT8 transcriber with Silero VAD pre-gating."""

    def __init__(
        self,
        config: AppConfig,
        model_factory: Callable[..., Any] | None = None,
        vad_pre_gate_fn: Callable[[np.ndarray, TranscriptionConfig], tuple[bool, float]] | None = None,
    ) -> None:
        self._config = config
        self._model_factory = model_factory
        self._vad_pre_gate_fn = vad_pre_gate_fn
        self._model_lock = threading.Lock()
        self._model: Any | None = None
        self._model_path: Path | None = None
        self._idle_timer: threading.Timer | None = None

    def _cancel_idle_timer_locked(self) -> None:
        if self._idle_timer is not None:
            self._idle_timer.cancel()
            self._idle_timer = None

    def _schedule_idle_unload(self) -> None:
        t_cfg = self._config.transcription
        if t_cfg.keep_model_loaded:
            return
        if t_cfg.model_idle_unload_sec <= 0.0:
            self.unload_model()
            return
        with self._model_lock:
            self._cancel_idle_timer_locked()
            if self._model is None:
                return
            timer = threading.Timer(t_cfg.model_idle_unload_sec, self.unload_model)
            timer.daemon = True
            timer.name = "AudioFlowModelIdleUnload"
            self._idle_timer = timer
            timer.start()

    def _ensure_model_loaded(self) -> tuple[Any, Path, float]:
        self._cancel_idle_timer_locked()
        os.environ["HF_HUB_OFFLINE"] = "1"
        os.environ["TRANSFORMERS_OFFLINE"] = "1"

        model_path = resolve_whisper_model_path(self._config)
        load_seconds = 0.0
        if self._model is None:
            t_load0 = time.perf_counter()
            t_cfg = self._config.transcription
            if self._model_factory is not None:
                self._model = self._model_factory(
                    str(model_path),
                    device=t_cfg.device,
                    compute_type=t_cfg.compute_type,
                    cpu_threads=t_cfg.cpu_threads,
                    num_workers=t_cfg.num_workers,
                    local_files_only=True,
                )
            else:
                self._model = WhisperModel(
                    str(model_path),
                    device=t_cfg.device,
                    compute_type=t_cfg.compute_type,
                    cpu_threads=t_cfg.cpu_threads,
                    num_workers=t_cfg.num_workers,
                    local_files_only=True,
                )
            self._model_path = model_path
            load_seconds = round(time.perf_counter() - t_load0, 3)
        return (self._model, model_path, load_seconds)

    def unload_model(self) -> None:
        """Release model memory when idle and cancel any pending unload timer."""
        with self._model_lock:
            self._cancel_idle_timer_locked()
            if self._model is not None:
                self._model = None
                gc.collect()

    def transcribe_array(
        self,
        audio_16k: np.ndarray,
        source_label: str,
        language: str | None = None,
        time_offset: float = 0.0,
        track_duration: float | None = None,
    ) -> tuple[list[TranscriptSegment], dict[str, Any]]:
        """Transcribe an in-memory 16 kHz mono float32 array offline using cached Whisper Small INT8."""
        duration = float(track_duration) if track_duration is not None else (float(audio_16k.size) / 16000.0)
        if audio_16k.size == 0:
            return ([], {"language": None, "probability": 0.0, "duration": 0.0, "skipped_empty": True})

        t_cfg = self._config.transcription
        peak = float(np.max(np.abs(audio_16k)))
        if peak < t_cfg.silence_peak_threshold:
            return (
                [],
                {
                    "language": None,
                    "probability": 0.0,
                    "duration": round(duration, 3),
                    "skipped_silence": True,
                    "peak": round(peak, 6),
                    "model_load_seconds": 0.0,
                    "inference_seconds": 0.0,
                },
            )

        working_audio = audio_16k
        gain_db = 0.0
        if t_cfg.normalize_low_volume:
            working_audio, gain_db = normalize_low_volume_speech(
                audio_16k,
                target_rms_dbfs=t_cfg.low_volume_target_dbfs,
                max_gain_db=t_cfg.low_volume_max_gain_db,
                silence_peak_threshold=t_cfg.silence_peak_threshold,
            )

        # Pre-gate with lightweight Silero VAD ONNX before loading WhisperModel
        vad_speech_sec: float | None = None
        should_pre_gate = t_cfg.vad_pre_gate and t_cfg.vad_filter and (
            self._vad_pre_gate_fn is not None or self._model_factory is None
        )
        if should_pre_gate:
            gate_fn = self._vad_pre_gate_fn or has_speech_silero_vad
            has_speech, vad_speech_sec = gate_fn(working_audio, t_cfg)
            if not has_speech:
                return (
                    [],
                    {
                        "language": None,
                        "probability": 0.0,
                        "duration": round(duration, 3),
                        "skipped_silence": True,
                        "skipped_vad_no_speech": True,
                        "vad_speech_seconds": 0.0,
                        "gain_applied_db": gain_db,
                        "model_load_seconds": 0.0,
                        "inference_seconds": 0.0,
                    },
                )

        effective_lang = None if (language or t_cfg.language).lower() == "auto" else (language or t_cfg.language)

        with self._model_lock:
            model, _, load_seconds = self._ensure_model_loaded()

            t_inf0 = time.perf_counter()
            transcribe_kwargs: dict[str, Any] = {
                "beam_size": t_cfg.beam_size,
                "language": effective_lang,
                "vad_filter": t_cfg.vad_filter,
                "vad_parameters": {
                    "threshold": t_cfg.vad_threshold,
                    "min_silence_duration_ms": t_cfg.vad_min_silence_ms,
                },
                "condition_on_previous_text": False,
            }
            optional_kwargs: dict[str, Any] = {
                "hallucination_silence_threshold": t_cfg.hallucination_silence_threshold,
                "language_detection_segments": t_cfg.language_detection_segments,
                "multilingual": t_cfg.multilingual,
                "initial_prompt": t_cfg.initial_prompt,
                "hotwords": t_cfg.hotwords,
            }
            for opt_key, opt_val in optional_kwargs.items():
                if opt_val is not None and _supports_kwarg(model.transcribe, opt_key):
                    transcribe_kwargs[opt_key] = opt_val

            raw_segments, info = model.transcribe(working_audio, **transcribe_kwargs)

            detected_lang = str(getattr(info, "language", None) or effective_lang or "unknown")
            lang_prob = float(getattr(info, "language_probability", 0.0) or 0.0)

            segments: list[TranscriptSegment] = []
            for seg in raw_segments:
                text = str(seg.text).strip()
                if not text:
                    continue
                segments.append(
                    TranscriptSegment(
                        start=round(time_offset + float(seg.start), 3),
                        end=round(time_offset + float(seg.end), 3),
                        source=source_label,
                        text=text,
                        language=detected_lang,
                    )
                )
            inference_seconds = round(time.perf_counter() - t_inf0, 3)

        track_info: dict[str, Any] = {
            "language": detected_lang,
            "probability": round(lang_prob, 4),
            "duration": round(duration, 3),
            "skipped_silence": False,
            "gain_applied_db": gain_db,
            "model_load_seconds": load_seconds,
            "inference_seconds": inference_seconds,
        }
        if vad_speech_sec is not None:
            track_info["vad_speech_seconds"] = vad_speech_sec
        return (segments, track_info)

    def transcribe_track(
        self,
        wav_path: Path,
        source_label: str,
        language: str | None = None,
    ) -> tuple[list[TranscriptSegment], dict[str, Any]]:
        """Transcribe a single WAV/FLAC track offline using cached Whisper Small INT8."""
        if not wav_path.is_file():
            return ([], {"language": None, "probability": 0.0, "duration": 0.0, "skipped_missing": True})

        audio_16k, duration = load_audio_16k_mono(wav_path)
        return self.transcribe_array(audio_16k, source_label, language=language, track_duration=duration)

    def transcribe_session(
        self,
        session_dir: Path,
        mic_wav: Path,
        system_wav: Path,
        metadata: dict[str, Any],
        progress_callback: Callable[[str], None] | None = None,
    ) -> TranscriptionResult:
        """Transcribe mic (ME) and loopback (SYSTEM AUDIO) tracks and write txt/json outputs."""
        session_dir.mkdir(parents=True, exist_ok=True)
        t0 = time.perf_counter()

        try:
            mic_audio = np.zeros(0, dtype=np.float32)
            sys_audio = np.zeros(0, dtype=np.float32)
            mic_dur = 0.0
            sys_dur = 0.0
            if mic_wav.is_file():
                mic_audio, mic_dur = load_audio_16k_mono(mic_wav)
            if system_wav.is_file():
                sys_audio, sys_dur = load_audio_16k_mono(system_wav)

            if progress_callback:
                progress_callback("Transcribing microphone track (ME)...")
            mic_segments, mic_info = (
                self.transcribe_array(mic_audio, "ME", track_duration=mic_dur)
                if mic_wav.is_file()
                else ([], {"language": None, "probability": 0.0, "duration": 0.0, "skipped_missing": True})
            )

            if progress_callback:
                progress_callback("Transcribing system audio track (SYSTEM AUDIO)...")
            sys_segments, sys_info = (
                self.transcribe_array(sys_audio, "SYSTEM AUDIO", track_duration=sys_dur)
                if system_wav.is_file()
                else ([], {"language": None, "probability": 0.0, "duration": 0.0, "skipped_missing": True})
            )

            merged = sorted(
                [*mic_segments, *sys_segments],
                key=lambda s: (s.start, s.end, s.source),
            )

            t_cfg = self._config.transcription
            mic_diag = analyze_audio_track(
                mic_audio,
                track_label="ME",
                silence_peak_threshold=t_cfg.silence_peak_threshold,
                gain_applied_db=float(mic_info.get("gain_applied_db", 0.0) or 0.0),
            )
            sys_diag = analyze_audio_track(
                sys_audio,
                track_label="SYSTEM AUDIO",
                silence_peak_threshold=t_cfg.silence_peak_threshold,
                gain_applied_db=float(sys_info.get("gain_applied_db", 0.0) or 0.0),
            )
            audio_warnings = diagnose_session_interlocutors(
                mic_diag,
                sys_diag,
                selected_loopback_name=metadata.get("loopback_device_name"),
            )
            audio_diagnostics = {"ME": mic_diag.to_dict(), "SYSTEM AUDIO": sys_diag.to_dict()}

            elapsed = round(time.perf_counter() - t0, 3)
            model_load_seconds = round(
                float(mic_info.get("model_load_seconds", 0.0) or 0.0)
                + float(sys_info.get("model_load_seconds", 0.0) or 0.0),
                3,
            )
            inference_seconds = round(
                float(mic_info.get("inference_seconds", 0.0) or 0.0)
                + float(sys_info.get("inference_seconds", 0.0) or 0.0),
                3,
            )
            audio_duration = max(
                float(metadata.get("duration_seconds", 0.0) or 0.0),
                float(mic_info.get("duration", 0.0) or 0.0),
                float(sys_info.get("duration", 0.0) or 0.0),
            )
            rtf = round(elapsed / max(audio_duration, 0.001), 4)
            inference_rtf = round(inference_seconds / max(audio_duration, 0.001), 4)

            model_info = {
                "provider": "whisper_local",
                "model": t_cfg.model_repo_folder,
                "snapshot": str(self._model_path) if self._model_path else str(resolve_whisper_model_path(self._config)),
                "device": t_cfg.device,
                "compute_type": t_cfg.compute_type,
                "cpu_threads": t_cfg.cpu_threads,
                "num_workers": t_cfg.num_workers,
                "beam_size": t_cfg.beam_size,
                "vad_filter": t_cfg.vad_filter,
                "vad_pre_gate": t_cfg.vad_pre_gate,
                "offline": True,
            }

            detected_languages = {
                "ME": mic_info,
                "SYSTEM AUDIO": sys_info,
            }

            txt_path = session_dir / "transcript.txt"
            json_path = session_dir / "transcript.json"

            write_transcript_outputs(
                txt_path=txt_path,
                json_path=json_path,
                metadata=metadata,
                segments=merged,
                detected_languages=detected_languages,
                model_info=model_info,
                elapsed=elapsed,
                audio_duration=audio_duration,
                rtf=rtf,
                model_load_seconds=model_load_seconds,
                inference_seconds=inference_seconds,
                inference_rtf=inference_rtf,
                provider="whisper_local",
                is_cloud=False,
                progressive=False,
                finalization_latency_seconds=elapsed,
                audio_warnings=audio_warnings,
                audio_diagnostics=audio_diagnostics,
            )

            return TranscriptionResult(
                segments=merged,
                detected_languages=detected_languages,
                elapsed_seconds=elapsed,
                audio_duration_seconds=round(audio_duration, 3),
                real_time_factor=rtf,
                transcript_txt_path=txt_path,
                transcript_json_path=json_path,
                model_info=model_info,
                model_load_seconds=model_load_seconds,
                inference_seconds=inference_seconds,
                inference_rtf=inference_rtf,
                provider="whisper_local",
                is_cloud=False,
                progressive=False,
                finalization_latency_seconds=elapsed,
                audio_warnings=audio_warnings,
                audio_diagnostics=audio_diagnostics,
            )
        finally:
            self._schedule_idle_unload()

    @staticmethod
    def _write_transcript_txt(
        txt_path: Path,
        metadata: dict[str, Any],
        segments: list[TranscriptSegment],
        detected_languages: dict[str, dict[str, Any]],
        elapsed: float,
        rtf: float,
        model_load_seconds: float,
        inference_seconds: float,
        inference_rtf: float,
    ) -> None:
        write_transcript_txt(
            txt_path=txt_path,
            metadata=metadata,
            segments=segments,
            detected_languages=detected_languages,
            elapsed=elapsed,
            rtf=rtf,
            model_load_seconds=model_load_seconds,
            inference_seconds=inference_seconds,
            inference_rtf=inference_rtf,
        )

    @staticmethod
    def _write_transcript_json(
        json_path: Path,
        metadata: dict[str, Any],
        segments: list[TranscriptSegment],
        detected_languages: dict[str, dict[str, Any]],
        model_info: dict[str, Any],
        elapsed: float,
        audio_duration: float,
        rtf: float,
        model_load_seconds: float,
        inference_seconds: float,
        inference_rtf: float,
    ) -> None:
        write_transcript_json(
            json_path=json_path,
            metadata=metadata,
            segments=segments,
            detected_languages=detected_languages,
            model_info=model_info,
            elapsed=elapsed,
            audio_duration=audio_duration,
            rtf=rtf,
            model_load_seconds=model_load_seconds,
            inference_seconds=inference_seconds,
            inference_rtf=inference_rtf,
        )


def write_transcript_txt(
    txt_path: Path,
    metadata: dict[str, Any],
    segments: list[TranscriptSegment],
    detected_languages: dict[str, dict[str, Any]],
    elapsed: float,
    rtf: float,
    model_load_seconds: float,
    inference_seconds: float,
    inference_rtf: float,
    provider: str = "whisper_local",
    is_cloud: bool = False,
    progressive: bool = False,
    finalization_latency_seconds: float | None = None,
    audio_warnings: list[str] | None = None,
) -> None:
    """Write human-readable transcript.txt with header metadata, timings, and warnings."""
    mode_tag = "cloud" if is_cloud else "offline"
    prog_tag = "progressive" if progressive else "batch"
    fin_part = (
        f", finalization={finalization_latency_seconds:.2f}s"
        if finalization_latency_seconds is not None
        else ""
    )
    lines = [
        f"AudioFlow Session Transcript ({metadata.get('session_id', txt_path.parent.name)})",
    ]
    if metadata.get("meeting_title"):
        lines.append(f"Title: {metadata['meeting_title']}")
    lines.extend([
        f"Date: {metadata.get('started_at', '')}",
        f"Duration: {_format_ts(float(metadata.get('duration_seconds', 0.0)))} ({metadata.get('duration_seconds', 0.0)}s)",
        f"Trigger: {metadata.get('trigger_mode', 'manual')} | Meeting App: {metadata.get('meeting_app') or 'N/A'}",
        f"Engine: {provider} ({mode_tag}, {prog_tag})",
        f"Languages: ME={detected_languages['ME'].get('language') or 'none'}, SYSTEM AUDIO={detected_languages['SYSTEM AUDIO'].get('language') or 'none'}",
        (
            f"Processing Status: completed in {elapsed:.2f}s "
            f"(load={model_load_seconds:.2f}s, inference={inference_seconds:.2f}s, "
            f"inf_RTF={inference_rtf:.2f}x, total_RTF={rtf:.2f}x{fin_part})"
        ),
    ])
    for warning in audio_warnings or []:
        lines.append(f"Audio Warning: {warning}")
    lines.extend(["-" * 72, ""])

    has_timestamps = metadata.get("has_timestamps", True)
    if not segments:
        lines.append("[No speech detected in microphone or system audio tracks.]")
    else:
        for seg in segments:
            if has_timestamps is False and seg.start == 0.0 and seg.end == 0.0:
                lines.append(f"[{seg.source}] {seg.text}")
            else:
                lines.append(
                    f"[{_format_ts(seg.start)} - {_format_ts(seg.end)}] [{seg.source}] {seg.text}"
                )
    txt_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_txt = txt_path.with_name(f"{txt_path.name}.tmp")
    tmp_txt.write_text("\n".join(lines) + "\n", encoding="utf-8")
    os.replace(tmp_txt, txt_path)


def write_transcript_json(
    json_path: Path,
    metadata: dict[str, Any],
    segments: list[TranscriptSegment],
    detected_languages: dict[str, dict[str, Any]],
    model_info: dict[str, Any],
    elapsed: float,
    audio_duration: float,
    rtf: float,
    model_load_seconds: float,
    inference_seconds: float,
    inference_rtf: float,
    provider: str = "whisper_local",
    is_cloud: bool = False,
    progressive: bool = False,
    finalization_latency_seconds: float | None = None,
    audio_warnings: list[str] | None = None,
    audio_diagnostics: dict[str, Any] | None = None,
) -> None:
    """Write structured transcript.json with segments, diagnostics, and timing metrics."""
    payload = {
        "session_id": metadata.get("session_id", json_path.parent.name),
        "started_at": metadata.get("started_at"),
        "ended_at": metadata.get("ended_at"),
        "duration_seconds": round(audio_duration, 3),
        "processing_status": "completed",
        "trigger_mode": metadata.get("trigger_mode", "manual"),
        "meeting_app": metadata.get("meeting_app"),
        "provider": provider,
        "is_cloud": is_cloud,
        "progressive": progressive,
        "audio_sources": {
            "ME": metadata.get("mic_device_name"),
            "SYSTEM AUDIO": metadata.get("loopback_device_name"),
        },
        "detected_languages": detected_languages,
        "model_info": model_info,
        "transcription_elapsed_seconds": elapsed,
        "model_load_seconds": model_load_seconds,
        "inference_seconds": inference_seconds,
        "inference_rtf": inference_rtf,
        "real_time_factor": rtf,
        "finalization_latency_seconds": finalization_latency_seconds,
        "audio_warnings": list(audio_warnings or []),
        "audio_diagnostics": dict(audio_diagnostics or {}),
        "segments": [asdict(s) for s in segments],
    }
    json_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_json = json_path.with_name(f"{json_path.name}.tmp")
    tmp_json.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    os.replace(tmp_json, json_path)


def write_transcript_outputs(
    txt_path: Path,
    json_path: Path,
    metadata: dict[str, Any],
    segments: list[TranscriptSegment],
    detected_languages: dict[str, dict[str, Any]],
    model_info: dict[str, Any],
    elapsed: float,
    audio_duration: float,
    rtf: float,
    model_load_seconds: float,
    inference_seconds: float,
    inference_rtf: float,
    provider: str = "whisper_local",
    is_cloud: bool = False,
    progressive: bool = False,
    finalization_latency_seconds: float | None = None,
    audio_warnings: list[str] | None = None,
    audio_diagnostics: dict[str, Any] | None = None,
) -> None:
    """Write both transcript.txt and transcript.json consistently."""
    write_transcript_txt(
        txt_path=txt_path,
        metadata=metadata,
        segments=segments,
        detected_languages=detected_languages,
        elapsed=elapsed,
        rtf=rtf,
        model_load_seconds=model_load_seconds,
        inference_seconds=inference_seconds,
        inference_rtf=inference_rtf,
        provider=provider,
        is_cloud=is_cloud,
        progressive=progressive,
        finalization_latency_seconds=finalization_latency_seconds,
        audio_warnings=audio_warnings,
    )
    write_transcript_json(
        json_path=json_path,
        metadata=metadata,
        segments=segments,
        detected_languages=detected_languages,
        model_info=model_info,
        elapsed=elapsed,
        audio_duration=audio_duration,
        rtf=rtf,
        model_load_seconds=model_load_seconds,
        inference_seconds=inference_seconds,
        inference_rtf=inference_rtf,
        provider=provider,
        is_cloud=is_cloud,
        progressive=progressive,
        finalization_latency_seconds=finalization_latency_seconds,
        audio_warnings=audio_warnings,
        audio_diagnostics=audio_diagnostics,
    )
