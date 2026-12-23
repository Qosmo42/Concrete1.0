"""Zero-cost ASR provider router: Parakeet ONNX local, Whisper Small local, and fail-closed free cloud."""

from __future__ import annotations

import base64
import gc
import json
import os
import threading
import time
import urllib.error
import urllib.request
import uuid
from collections import deque
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from enum import StrEnum
from pathlib import Path
from typing import Any

import numpy as np
import onnxruntime as ort
from faster_whisper.vad import VadOptions, get_speech_timestamps

from audioflow.audio_diagnostics import (
    analyze_audio_track,
    diagnose_session_interlocutors,
    normalize_low_volume_speech,
)
from audioflow.cloud_transcription import (
    CLOUD_PROVIDER_CATALOG,
    SELECTABLE_CLOUD_PROVIDERS,
    CloudNotAuthorizedError,
    QuotaExhaustedError,
    assign_speakers_to_cloud_output,
    build_ssl_context,
    encode_audio_bytes_16k,
    encode_wav_bytes_16k,
    resolve_api_key,
    resolve_model_name,
    run_local_sherpa_diarization,
    sdk_available,
    split_audio_for_cloud,
    transcribe_chunk_gemini_sdk,
    transcribe_chunk_groq_sdk,
)
from audioflow.config import (
    AppConfig,
    CloudTranscriptionConfig,
    resolve_parakeet_model_path,
)
from audioflow.transcriber import (
    OfflineTranscriber,
    TranscriptionResult,
    TranscriptSegment,
    load_audio_16k_mono,
    write_transcript_outputs,
)
from audioflow.upstream_pipeline import UpstreamWhisperXSherpaBackend


class ASRProviderMode(StrEnum):
    """Supported ASR routing modes (zero-cost only)."""

    WHISPERX_SHERPA = "whisperx_sherpa"
    AUTOMATIC_LOCAL = "automatic_local"
    WHISPER_LOCAL = "whisper_local"
    PARAKEET_LOCAL = "parakeet_local"
    FREE_CLOUD = "free_cloud"
    FAST_CLOUD = "fast_cloud"


_encode_wav_bytes_16k = encode_wav_bytes_16k


def _vad_chunk_speech(
    audio_16k: np.ndarray,
    threshold: float = 0.35,
    min_silence_ms: int = 400,
    max_chunk_sec: float = 25.0,
) -> tuple[list[tuple[float, float, np.ndarray]], float]:
    """Split 16 kHz mono audio into <=max_chunk_sec speech segments via Silero VAD v6."""
    raw_chunks = get_speech_timestamps(
        audio_16k,
        VadOptions(threshold=min(threshold, 0.4), min_silence_duration_ms=min_silence_ms),
        sampling_rate=16000,
    )
    if not raw_chunks:
        return ([], 0.0)

    speech_sec = sum(max(0, int(c["end"]) - int(c["start"])) for c in raw_chunks) / 16000.0
    max_samples = int(max_chunk_sec * 16000)
    pad = int(0.2 * 16000)
    merged: list[tuple[int, int]] = []
    for c in raw_chunks:
        s = max(0, int(c["start"]) - pad)
        e = min(len(audio_16k), int(c["end"]) + pad)
        if merged and (e - merged[-1][0]) <= max_samples and (s - merged[-1][1]) <= int(1.2 * 16000):
            merged[-1] = (merged[-1][0], max(merged[-1][1], e))
        else:
            while e - s > max_samples:
                merged.append((s, s + max_samples))
                s += max_samples
            if e > s:
                merged.append((s, e))

    chunks = [(s / 16000.0, e / 16000.0, audio_16k[s:e]) for s, e in merged]
    return (chunks, round(speech_sec, 3))


class FreeQuotaTracker:
    """Thread-safe free-tier quota tracker that fails closed when limits are reached."""

    def __init__(
        self,
        max_daily_audio_seconds: int = 28800,
        max_hourly_audio_seconds: int = 7200,
        max_requests_per_minute: int = 10,
        max_requests_per_day: int = 100,
        min_billed_seconds: float = 10.0,
        state_path: Path | None = None,
        clock_fn: Callable[[], float] | None = None,
    ) -> None:
        self._max_daily = max(0, int(max_daily_audio_seconds))
        self._max_hourly = max(0, int(max_hourly_audio_seconds))
        self._max_rpm = max(1, int(max_requests_per_minute))
        self._max_rpd = max(0, int(max_requests_per_day))
        self._min_billed = max(0.0, float(min_billed_seconds))
        self._state_path = state_path
        self._clock = clock_fn or time.time
        self._lock = threading.Lock()
        self._events: deque[tuple[float, float]] = deque()  # (timestamp, billed_seconds)
        self._load_state()

    def _load_state(self) -> None:
        if self._state_path is None or not self._state_path.is_file():
            return
        try:
            data = json.loads(self._state_path.read_text(encoding="utf-8"))
            for item in data.get("events", []):
                self._events.append((float(item[0]), float(item[1])))
        except (OSError, json.JSONDecodeError, ValueError, TypeError, IndexError):
            self._events.clear()

    def _save_state_locked(self) -> None:
        if self._state_path is None:
            return
        try:
            self._state_path.parent.mkdir(parents=True, exist_ok=True)
            payload = {"events": [[round(ts, 3), round(sec, 3)] for ts, sec in self._events]}
            self._state_path.write_text(json.dumps(payload), encoding="utf-8")
        except OSError:
            pass

    def _prune_locked(self, now: float) -> None:
        day_cutoff = now - 86400.0
        while self._events and self._events[0][0] < day_cutoff:
            self._events.popleft()

    def get_usage(self) -> dict[str, float | int]:
        """Return current rolling minute/hour/day usage."""
        with self._lock:
            now = self._clock()
            self._prune_locked(now)
            rpm = sum(1 for ts, _ in self._events if ts >= now - 60.0)
            rpd = len(self._events)
            hourly = sum(sec for ts, sec in self._events if ts >= now - 3600.0)
            daily = sum(sec for _, sec in self._events)
            return {
                "requests_last_minute": rpm,
                "requests_last_day": rpd,
                "hourly_audio_seconds": round(hourly, 2),
                "daily_audio_seconds": round(daily, 2),
            }

    def get_quota_summary(self) -> dict[str, Any]:
        """Return usage alongside configured caps and exhaustion status."""
        usage = self.get_usage()
        rpm = int(usage["requests_last_minute"])
        rpd = int(usage["requests_last_day"])
        hourly = float(usage["hourly_audio_seconds"])
        daily = float(usage["daily_audio_seconds"])
        reason = ""
        if rpm >= self._max_rpm:
            reason = f"RPM limit reached ({rpm}/{self._max_rpm})"
        elif self._max_rpd > 0 and rpd >= self._max_rpd:
            reason = f"RPD limit reached ({rpd}/{self._max_rpd})"
        elif self._max_hourly > 0 and hourly >= self._max_hourly:
            reason = f"Hourly quota reached ({hourly:.0f}s/{self._max_hourly}s)"
        elif self._max_daily > 0 and daily >= self._max_daily:
            reason = f"Daily quota reached ({daily:.0f}s/{self._max_daily}s)"
        return {
            **usage,
            "max_requests_per_minute": self._max_rpm,
            "max_requests_per_day": self._max_rpd,
            "max_hourly_audio_seconds": self._max_hourly,
            "max_daily_audio_seconds": self._max_daily,
            "exhausted": bool(reason),
            "exhausted_reason": reason,
        }

    def check_and_consume(self, audio_seconds: float) -> float:
        """Reserve quota for audio_seconds or raise QuotaExhaustedError."""
        billed = max(self._min_billed, float(audio_seconds))
        with self._lock:
            now = self._clock()
            self._prune_locked(now)

            rpm = sum(1 for ts, _ in self._events if ts >= now - 60.0)
            if rpm >= self._max_rpm:
                raise QuotaExhaustedError(f"Free cloud RPM limit reached ({rpm}/{self._max_rpm} req/min).")

            rpd = len(self._events)
            if self._max_rpd > 0 and rpd >= self._max_rpd:
                raise QuotaExhaustedError(f"Free cloud daily request limit reached ({rpd}/{self._max_rpd} req/day).")

            hourly = sum(sec for ts, sec in self._events if ts >= now - 3600.0)
            if self._max_hourly > 0 and hourly + billed > self._max_hourly:
                raise QuotaExhaustedError(
                    f"Free cloud hourly audio quota exhausted ({hourly:.0f}s/{self._max_hourly}s)."
                )

            daily = sum(sec for _, sec in self._events)
            if self._max_daily > 0 and daily + billed > self._max_daily:
                raise QuotaExhaustedError(
                    f"Free cloud daily audio quota exhausted ({daily:.0f}s/{self._max_daily}s)."
                )

            self._events.append((now, billed))
            self._save_state_locked()
            return billed


class ParakeetLocalBackend:
    """Offline NVIDIA Parakeet TDT 0.6B v3 INT8 (U8U8) backend via onnx-asr + Silero VAD."""

    provider_id = "parakeet_local"
    is_cloud = False

    def __init__(
        self,
        config: AppConfig,
        model_factory: Callable[..., Any] | None = None,
        vad_chunk_fn: Callable[[np.ndarray, float, int, float], tuple[list[tuple[float, float, np.ndarray]], float]]
        | None = None,
    ) -> None:
        self._config = config
        self._model_factory = model_factory
        self._vad_chunk_fn = vad_chunk_fn
        self._lock = threading.Lock()
        self._model: Any | None = None
        self._model_dir: Path | None = None
        self._idle_timer: threading.Timer | None = None

    def is_available(self) -> bool:
        """Return True if local Parakeet ONNX model files exist (or test factory injected)."""
        if self._model_factory is not None:
            return True
        try:
            resolve_parakeet_model_path(self._config)
            return True
        except FileNotFoundError:
            return False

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
        with self._lock:
            self._cancel_idle_timer_locked()
            if self._model is None:
                return
            timer = threading.Timer(t_cfg.model_idle_unload_sec, self.unload_model)
            timer.daemon = True
            timer.name = "AudioFlowParakeetIdleUnload"
            self._idle_timer = timer
            timer.start()

    def unload_model(self) -> None:
        """Release ONNX Runtime sessions when idle."""
        with self._lock:
            self._cancel_idle_timer_locked()
            if self._model is not None:
                self._model = None
                gc.collect()

    def _ensure_model_loaded(self) -> tuple[Any, Path, float]:
        self._cancel_idle_timer_locked()
        os.environ["HF_HUB_OFFLINE"] = "1"
        os.environ["TRANSFORMERS_OFFLINE"] = "1"
        t_cfg = self._config.transcription
        load_seconds = 0.0

        if self._model is None:
            t0 = time.perf_counter()
            if self._model_factory is not None:
                self._model_dir = Path(t_cfg.parakeet_model_dir)
                self._model = self._model_factory(str(self._model_dir), quantization=t_cfg.parakeet_quantization)
            else:
                import onnx_asr

                model_dir = resolve_parakeet_model_path(self._config)
                so = ort.SessionOptions()
                so.intra_op_num_threads = t_cfg.cpu_threads
                so.inter_op_num_threads = 1
                adapter = onnx_asr.load_model(
                    "nemo-parakeet-tdt-0.6b-v3",
                    path=model_dir,
                    quantization=t_cfg.parakeet_quantization,
                    providers=["CPUExecutionProvider"],
                    sess_options=so,
                )
                self._model = adapter.with_timestamps()
                self._model_dir = model_dir
            load_seconds = round(time.perf_counter() - t0, 3)

        assert self._model_dir is not None
        return (self._model, self._model_dir, load_seconds)

    def transcribe_array(
        self,
        audio_16k: np.ndarray,
        source_label: str,
        language: str | None = None,
        time_offset: float = 0.0,
        track_duration: float | None = None,
    ) -> tuple[list[TranscriptSegment], dict[str, Any]]:
        """Transcribe a 16 kHz mono float32 array with Silero VAD segmentation + Parakeet INT8."""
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

        chunk_fn = self._vad_chunk_fn or _vad_chunk_speech
        vad_chunks, vad_speech_sec = chunk_fn(
            working_audio,
            t_cfg.vad_threshold,
            t_cfg.vad_min_silence_ms,
            25.0,
        )
        if not vad_chunks:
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

        effective_lang = (language or t_cfg.language).lower()
        if effective_lang == "auto":
            effective_lang = "multilingual"

        with self._lock:
            model, _, load_seconds = self._ensure_model_loaded()
            t_inf0 = time.perf_counter()
            segments: list[TranscriptSegment] = []

            for c_start, c_end, chunk_arr in vad_chunks:
                res = model.recognize(chunk_arr)
                text = (res if isinstance(res, str) else getattr(res, "text", "")).strip()
                if not text:
                    continue
                timestamps = None if isinstance(res, str) else getattr(res, "timestamps", None)
                end_timestamps = None if isinstance(res, str) else getattr(res, "end_timestamps", None)
                seg_start = c_start + float(timestamps[0]) if timestamps else c_start
                seg_end = c_start + float(end_timestamps[-1]) if end_timestamps else c_end
                if seg_end <= seg_start:
                    seg_end = max(seg_start + 0.1, c_end)
                segments.append(
                    TranscriptSegment(
                        start=round(time_offset + seg_start, 3),
                        end=round(time_offset + seg_end, 3),
                        source=source_label,
                        text=text,
                        language=effective_lang,
                    )
                )

            inference_seconds = round(time.perf_counter() - t_inf0, 3)

        track_info: dict[str, Any] = {
            "language": effective_lang,
            "probability": 1.0,
            "duration": round(duration, 3),
            "skipped_silence": False,
            "gain_applied_db": gain_db,
            "vad_speech_seconds": vad_speech_sec,
            "model_load_seconds": load_seconds,
            "inference_seconds": inference_seconds,
        }
        return (segments, track_info)


@dataclass(frozen=True, slots=True)
class CloudProviderSpec:
    """Metadata describing an optional zero-cost cloud STT provider."""

    name: str
    endpoint: str
    max_file_mb: float
    min_billed_seconds: float


_CLOUD_SPECS: dict[str, CloudProviderSpec] = {
    "groq_free": CloudProviderSpec(
        name="groq_free",
        endpoint="https://api.groq.com/openai/v1/audio/transcriptions",
        max_file_mb=24.0,
        min_billed_seconds=10.0,
    ),
    "gemini_free": CloudProviderSpec(
        name="gemini_free",
        endpoint="https://generativelanguage.googleapis.com/v1beta/models",
        max_file_mb=18.0,
        min_billed_seconds=1.0,
    ),
}


def _default_http_post(url: str, headers: dict[str, str], body: bytes, timeout: float = 60.0) -> tuple[int, bytes]:
    ctx = build_ssl_context()
    req = urllib.request.Request(url=url, data=body, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
            return (int(resp.status), resp.read())
    except urllib.error.HTTPError as exc:
        return (int(exc.code), exc.read())


def _dedupe_cloud_words(words: list[dict[str, Any]], overlap_sec: float) -> list[dict[str, Any]]:
    if not words:
        return []
    ordered = sorted(words, key=lambda w: (float(w.get("start", 0.0)), float(w.get("end", 0.0))))
    kept: list[dict[str, Any]] = []
    tol = max(0.35, overlap_sec * 0.5)
    for w in ordered:
        tok = str(w.get("word", "")).strip()
        if not tok:
            continue
        if kept:
            prev = kept[-1]
            if (
                tok.lower() == str(prev.get("word", "")).strip().lower()
                and abs(float(w.get("start", 0.0)) - float(prev.get("start", 0.0))) <= tol
            ):
                continue
        kept.append(w)
    return kept


class FreeCloudBackend:
    """Optional zero-cost free-tier-only Fast Cloud STT backend (disabled & fail-closed by default)."""

    provider_id = "fast_cloud"
    is_cloud = True

    def __init__(
        self,
        config: AppConfig,
        quota_tracker: FreeQuotaTracker | None = None,
        transport_fn: Callable[[str, dict[str, str], bytes, float], tuple[int, bytes]] | None = None,
        groq_client_factory: Callable[[str], Any] | None = None,
        gemini_client_factory: Callable[[str], Any] | None = None,
        diarization_fn: Callable[[Path, AppConfig], tuple[list[dict[str, Any]], float]] | None = None,
    ) -> None:
        self._config = config
        c_cfg = config.cloud_transcription
        self._quota = quota_tracker or FreeQuotaTracker(
            max_daily_audio_seconds=c_cfg.max_daily_audio_seconds,
            max_hourly_audio_seconds=c_cfg.max_hourly_audio_seconds,
            max_requests_per_minute=c_cfg.max_requests_per_minute,
            max_requests_per_day=c_cfg.max_requests_per_day,
        )
        self._custom_transport = transport_fn
        self._transport = transport_fn or _default_http_post
        self._groq_client_factory = groq_client_factory
        self._gemini_client_factory = gemini_client_factory
        self._diarization_fn = diarization_fn
        self._progress_lock = threading.Lock()
        self._progress = 0.0

    @property
    def quota_tracker(self) -> FreeQuotaTracker:
        """Return underlying FreeQuotaTracker."""
        return self._quota

    def get_progress(self) -> float:
        """Return current batch cloud transcription progress in [0.0, 1.0]."""
        with self._progress_lock:
            return self._progress

    def _set_progress(self, value: float) -> None:
        with self._progress_lock:
            self._progress = max(0.0, min(1.0, float(value)))

    def verify_authorized(self) -> tuple[CloudTranscriptionConfig, str]:
        """Fail closed unless cloud STT is explicitly enabled, org-authorized, and configured."""
        c_cfg = self._config.cloud_transcription
        if not c_cfg.enabled:
            raise CloudNotAuthorizedError("Fast Cloud transcription is disabled by configuration.")
        if not c_cfg.organization_authorized:
            raise CloudNotAuthorizedError("Organization authorization flag is False; cloud uploads blocked.")
        if c_cfg.provider == "disabled" or c_cfg.provider not in CLOUD_PROVIDER_CATALOG:
            raise CloudNotAuthorizedError(f"Unsupported or disabled cloud provider: '{c_cfg.provider}'.")
        env_var, api_key = resolve_api_key(c_cfg, c_cfg.provider)
        if not env_var:
            raise CloudNotAuthorizedError("No API key environment variable configured for cloud provider.")
        if not api_key:
            raise CloudNotAuthorizedError(f"API key environment variable '{env_var}' is empty or unset.")
        return (c_cfg, api_key)

    def is_available(self) -> bool:
        """Return True only when enabled, authorized, SDK ready (or mocked), and API key is present."""
        try:
            c_cfg, _ = self.verify_authorized()
        except CloudNotAuthorizedError:
            return False
        if self._custom_transport is not None:
            return True
        spec = CLOUD_PROVIDER_CATALOG[c_cfg.provider]
        if spec.family == "groq" and self._groq_client_factory is not None:
            return True
        if spec.family == "gemini" and self._gemini_client_factory is not None:
            return True
        return sdk_available(spec.family)

    def get_provider_status(self, provider_id: str | None = None) -> dict[str, Any]:
        """Return non-sensitive readiness, SDK, and quota status for a cloud provider."""
        c_cfg = self._config.cloud_transcription
        pid = provider_id or c_cfg.provider
        spec = CLOUD_PROVIDER_CATALOG.get(pid)
        if spec is None:
            return {
                "provider_id": pid,
                "display_name": "Disabled",
                "family": "none",
                "model": "",
                "sdk_installed": False,
                "env_var": "",
                "api_key_present": False,
                "enabled": c_cfg.enabled,
                "organization_authorized": c_cfg.organization_authorized,
                "quota_exhausted": False,
                "ready": False,
                "reason": "Disabled in config" if pid == "disabled" else f"Unsupported provider '{pid}'",
            }

        env_var, api_key = resolve_api_key(c_cfg, pid)
        has_sdk = (
            self._custom_transport is not None
            or (spec.family == "groq" and self._groq_client_factory is not None)
            or (spec.family == "gemini" and self._gemini_client_factory is not None)
            or sdk_available(spec.family)
        )
        quota_summary = self._quota.get_quota_summary()
        quota_exhausted = bool(quota_summary["exhausted"])

        reason = "Ready"
        if not c_cfg.enabled:
            reason = "Disabled (setup required)"
        elif not c_cfg.organization_authorized:
            reason = "Awaiting Org Auth"
        elif not has_sdk:
            reason = f"Missing {spec.family} SDK"
        elif not api_key:
            reason = f"Missing {env_var}"
        elif quota_exhausted:
            reason = str(quota_summary["exhausted_reason"])

        ready = (
            c_cfg.enabled
            and c_cfg.organization_authorized
            and has_sdk
            and bool(api_key)
            and not quota_exhausted
        )
        return {
            "provider_id": pid,
            "display_name": spec.display_name,
            "family": spec.family,
            "model": resolve_model_name(c_cfg, pid),
            "sdk_installed": has_sdk,
            "env_var": env_var,
            "api_key_present": bool(api_key),
            "enabled": c_cfg.enabled,
            "organization_authorized": c_cfg.organization_authorized,
            "quota_exhausted": quota_exhausted,
            "ready": ready,
            "reason": reason,
        }

    def get_all_provider_statuses(self) -> dict[str, dict[str, Any]]:
        """Return readiness info for all selectable Fast Cloud providers."""
        return {pid: self.get_provider_status(pid) for pid in SELECTABLE_CLOUD_PROVIDERS}

    def _encode_chunk_for_provider(
        self,
        chunk_arr: np.ndarray,
        c_cfg: CloudTranscriptionConfig,
    ) -> tuple[bytes, str, str]:
        if self._custom_transport is not None:
            return (encode_wav_bytes_16k(chunk_arr), "audio.wav", "audio/wav")
        return encode_audio_bytes_16k(chunk_arr, fmt=c_cfg.encode_format)

    def _transcribe_single_chunk(
        self,
        chunk_arr: np.ndarray,
        c_cfg: CloudTranscriptionConfig,
        api_key: str,
        source_label: str,
        language: str | None,
        chunk_start_sec: float,
        chunk_dur_sec: float,
        use_native_diarization: bool = False,
    ) -> tuple[list[TranscriptSegment], list[dict[str, Any]], str, int, dict[str, Any]]:
        spec = CLOUD_PROVIDER_CATALOG[c_cfg.provider]
        audio_bytes, filename, mime_type = self._encode_chunk_for_provider(chunk_arr, c_cfg)
        size_mb = len(audio_bytes) / (1024 * 1024)
        max_mb = min(c_cfg.max_file_mb, spec.max_file_mb)
        if size_mb > max_mb:
            raise QuotaExhaustedError(f"Audio payload ({size_mb:.2f} MB) exceeds free tier cap ({max_mb:.2f} MB).")

        self._quota.check_and_consume(chunk_dur_sec)
        model_name = resolve_model_name(c_cfg, c_cfg.provider)

        if self._custom_transport is not None:
            if spec.family == "groq":
                segs, words, lang = self._call_groq_http(
                    audio_bytes, api_key, model_name, source_label, language, chunk_start_sec, chunk_dur_sec
                )
                return (segs, words, lang, len(audio_bytes), {"model_used": model_name})
            segs, lang = self._call_gemini_http(
                audio_bytes, api_key, model_name, source_label, language, chunk_start_sec, chunk_dur_sec
            )
            return (segs, [], lang, len(audio_bytes), {"model_used": model_name})

        if spec.family == "groq":
            segs, words, lang = transcribe_chunk_groq_sdk(
                audio_bytes=audio_bytes,
                filename=filename,
                mime_type=mime_type,
                api_key=api_key,
                model_name=model_name,
                source_label=source_label,
                language=language,
                time_offset=chunk_start_sec,
                duration=chunk_dur_sec,
                client_factory=self._groq_client_factory,
            )
            return (segs, words, lang, len(audio_bytes), {"model_used": model_name})

        segs, words, lang, extra = transcribe_chunk_gemini_sdk(
            audio_bytes=audio_bytes,
            filename=filename,
            mime_type=mime_type,
            api_key=api_key,
            model_name=model_name,
            fallback_model=spec.fallback_model,
            source_label=source_label,
            language=language,
            time_offset=chunk_start_sec,
            duration=chunk_dur_sec,
            use_native_diarization=use_native_diarization,
            client_factory=self._gemini_client_factory,
        )
        return (segs, words, lang, len(audio_bytes), extra)

    def transcribe_array_with_words(
        self,
        audio_16k: np.ndarray,
        source_label: str,
        language: str | None = None,
        time_offset: float = 0.0,
        track_duration: float | None = None,
        use_native_diarization: bool = False,
        on_chunk_done: Callable[[int, int], None] | None = None,
    ) -> tuple[list[TranscriptSegment], dict[str, Any], list[dict[str, Any]]]:
        """Transcribe audio via authorized Fast Cloud provider, returning (segments, info, words)."""
        c_cfg, api_key = self.verify_authorized()
        duration = float(track_duration) if track_duration is not None else (float(audio_16k.size) / 16000.0)
        if audio_16k.size == 0:
            return ([], {"language": None, "probability": 0.0, "duration": 0.0, "skipped_empty": True}, [])

        t_cfg = self._config.transcription
        peak = float(np.max(np.abs(audio_16k)))
        if peak < t_cfg.silence_peak_threshold:
            return (
                [],
                {"language": None, "probability": 0.0, "duration": round(duration, 3), "skipped_silence": True},
                [],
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

        spec = CLOUD_PROVIDER_CATALOG[c_cfg.provider]
        max_mb = min(c_cfg.max_file_mb, spec.max_file_mb)
        encode_fmt = "wav" if self._custom_transport is not None else c_cfg.encode_format
        effective_lang = language if language is not None else t_cfg.language

        chunks = split_audio_for_cloud(
            working_audio,
            max_chunk_sec=c_cfg.chunk_duration_seconds,
            overlap_sec=c_cfg.chunk_overlap_seconds,
            max_file_mb=max_mb,
            encode_format=encode_fmt,
            vad_threshold=t_cfg.vad_threshold,
            min_silence_ms=t_cfg.vad_min_silence_ms,
        )
        if not chunks:
            return ([], {"language": None, "probability": 0.0, "duration": round(duration, 3), "skipped_silence": True}, [])

        t0 = time.perf_counter()
        first_chunk_latency: float | None = None
        all_segs: list[TranscriptSegment] = []
        all_words: list[dict[str, Any]] = []
        langs: list[str] = []
        total_payload_bytes = 0
        extra_meta: dict[str, Any] = {}

        if len(chunks) == 1:
            c_start, c_end, c_arr = chunks[0]
            segs, words, lang, nbytes, extra = self._transcribe_single_chunk(
                c_arr,
                c_cfg,
                api_key,
                source_label,
                effective_lang,
                time_offset + c_start,
                max(0.1, c_end - c_start),
                use_native_diarization=use_native_diarization,
            )
            first_chunk_latency = round(time.perf_counter() - t0, 3)
            all_segs.extend(segs)
            all_words.extend(words)
            langs.append(lang)
            total_payload_bytes += nbytes
            extra_meta.update(extra)
            if on_chunk_done:
                on_chunk_done(1, 1)
        else:
            workers = max(1, min(c_cfg.max_concurrent_uploads, len(chunks)))
            completed_count = 0
            lock = threading.Lock()
            with ThreadPoolExecutor(max_workers=workers, thread_name_prefix="AudioFlowCloudChunk") as pool:
                futures = [
                    pool.submit(
                        self._transcribe_single_chunk,
                        c_arr,
                        c_cfg,
                        api_key,
                        source_label,
                        effective_lang,
                        time_offset + c_start,
                        max(0.1, c_end - c_start),
                        use_native_diarization,
                    )
                    for c_start, c_end, c_arr in chunks
                ]
                for fut in futures:
                    segs, words, lang, nbytes, extra = fut.result()
                    with lock:
                        if first_chunk_latency is None:
                            first_chunk_latency = round(time.perf_counter() - t0, 3)
                        completed_count += 1
                        all_segs.extend(segs)
                        all_words.extend(words)
                        langs.append(lang)
                        total_payload_bytes += nbytes
                        extra_meta.update(extra)
                    if on_chunk_done:
                        on_chunk_done(completed_count, len(chunks))

            from audioflow.progressive import deduplicate_segments

            all_segs = deduplicate_segments(all_segs, overlap_tolerance_sec=max(1.5, c_cfg.chunk_overlap_seconds + 0.5))
            all_words = _dedupe_cloud_words(all_words, c_cfg.chunk_overlap_seconds)

        inf_s = round(time.perf_counter() - t0, 3)
        detected_lang = max(set(langs), key=langs.count) if langs else "unknown"
        info: dict[str, Any] = {
            "language": detected_lang,
            "probability": 1.0,
            "duration": round(duration, 3),
            "skipped_silence": False,
            "gain_applied_db": gain_db,
            "cloud_provider": c_cfg.provider,
            "cloud_model": extra_meta.get("model_used") or resolve_model_name(c_cfg, c_cfg.provider),
            "chunks_count": len(chunks),
            "payload_bytes": total_payload_bytes,
            "first_chunk_latency_seconds": first_chunk_latency if first_chunk_latency is not None else inf_s,
            "model_load_seconds": 0.0,
            "inference_seconds": inf_s,
            **extra_meta,
        }
        return (all_segs, info, all_words)

    def transcribe_array(
        self,
        audio_16k: np.ndarray,
        source_label: str,
        language: str | None = None,
        time_offset: float = 0.0,
        track_duration: float | None = None,
    ) -> tuple[list[TranscriptSegment], dict[str, Any]]:
        """Transcribe audio via authorized Fast Cloud provider, failing closed on quota."""
        segs, info, _ = self.transcribe_array_with_words(
            audio_16k,
            source_label,
            language=language,
            time_offset=time_offset,
            track_duration=track_duration,
        )
        return (segs, info)

    def _run_diarization(self, audio_path: Path) -> tuple[list[dict[str, Any]], float]:
        if self._diarization_fn is not None:
            return self._diarization_fn(audio_path, self._config)
        return run_local_sherpa_diarization(audio_path, self._config)

    def transcribe_session(
        self,
        session_dir: Path,
        mic_wav: Path,
        system_wav: Path,
        metadata: dict[str, Any],
        progress_callback: Callable[[str], None] | None = None,
        language: str | None = None,
        provider_label: str = "fast_cloud",
    ) -> TranscriptionResult:
        """Transcribe session via Fast Cloud ASR concurrently with local Sherpa-ONNX diarization."""
        c_cfg, _ = self.verify_authorized()
        session_dir.mkdir(parents=True, exist_ok=True)
        self._set_progress(0.05)
        t0 = time.perf_counter()

        mic_audio, mic_dur = load_audio_16k_mono(mic_wav) if mic_wav.is_file() else (np.zeros(0, dtype=np.float32), 0.0)
        sys_audio, sys_dur = load_audio_16k_mono(system_wav) if system_wav.is_file() else (np.zeros(0, dtype=np.float32), 0.0)

        t_cfg = self._config.transcription
        mic_active = mic_wav.is_file() and mic_audio.size > 0 and float(np.max(np.abs(mic_audio))) >= t_cfg.silence_peak_threshold
        sys_active = system_wav.is_file() and sys_audio.size > 0 and float(np.max(np.abs(sys_audio))) >= t_cfg.silence_peak_threshold
        single_track = not system_wav.is_file()
        mic_role = "AUDIO" if single_track else "ME"

        spec = CLOUD_PROVIDER_CATALOG[c_cfg.provider]
        diar_mode = c_cfg.diarization_mode
        use_native_diar = (
            t_cfg.diarization_enabled
            and diar_mode in {"auto", "provider_native"}
            and spec.supports_native_diarization
            and max(mic_dur, sys_dur) <= 900.0
            and self._diarization_fn is None
        )
        run_sherpa = (
            t_cfg.diarization_enabled
            and diar_mode != "disabled"
            and (diar_mode == "sherpa_concurrent" or not use_native_diar)
        )

        if progress_callback:
            desc = "concurrent Sherpa-ONNX diarization" if run_sherpa else "Fast Cloud"
            progress_callback(f"Running {spec.display_name} + {desc}...")

        # Launch Cloud ASR and Local Sherpa-ONNX Diarization CONCURRENTLY
        mic_segs: list[TranscriptSegment] = []
        mic_info: dict[str, Any] = {"language": None, "probability": 0.0, "duration": round(mic_dur, 3), "skipped_silence": not mic_active}
        mic_words: list[dict[str, Any]] = []
        sys_segs: list[TranscriptSegment] = []
        sys_info: dict[str, Any] = {"language": None, "probability": 0.0, "duration": round(sys_dur, 3), "skipped_silence": not sys_active}
        sys_words: list[dict[str, Any]] = []
        mic_diar: list[dict[str, Any]] = []
        sys_diar: list[dict[str, Any]] = []
        diar_sec = 0.0

        with (
            ThreadPoolExecutor(max_workers=2, thread_name_prefix="AudioFlowCloudTrack") as asr_pool,
            ThreadPoolExecutor(max_workers=2, thread_name_prefix="AudioFlowSherpaDiar") as diar_pool,
        ):
            mic_asr_fut = (
                asr_pool.submit(
                    self.transcribe_array_with_words,
                    mic_audio,
                    mic_role,
                    language,
                    0.0,
                    mic_dur,
                    use_native_diar,
                    lambda done, tot: self._set_progress(0.15 + 0.35 * (done / max(1, tot))),
                )
                if mic_active
                else None
            )
            sys_asr_fut = (
                asr_pool.submit(
                    self.transcribe_array_with_words,
                    sys_audio,
                    "SYSTEM AUDIO",
                    language,
                    0.0,
                    sys_dur,
                    use_native_diar,
                    lambda done, tot: self._set_progress(0.50 + 0.35 * (done / max(1, tot))),
                )
                if sys_active
                else None
            )
            mic_diar_fut = diar_pool.submit(self._run_diarization, mic_wav) if (run_sherpa and mic_active) else None
            sys_diar_fut = diar_pool.submit(self._run_diarization, system_wav) if (run_sherpa and sys_active) else None

            if mic_asr_fut is not None:
                mic_segs, mic_info, mic_words = mic_asr_fut.result()
            if sys_asr_fut is not None:
                sys_segs, sys_info, sys_words = sys_asr_fut.result()
            if mic_diar_fut is not None:
                try:
                    mic_diar, d_t = mic_diar_fut.result()
                    diar_sec += d_t
                except Exception:
                    mic_diar = []
            if sys_diar_fut is not None:
                try:
                    sys_diar, d_t = sys_diar_fut.result()
                    diar_sec += d_t
                except Exception:
                    sys_diar = []

        self._set_progress(0.92)

        # Speaker attribution
        if mic_segs:
            mic_segs, mic_spks = assign_speakers_to_cloud_output(mic_segs, mic_words, mic_diar, mic_role)
            mic_info["speakers_detected"] = mic_spks
        if sys_segs:
            sys_segs, sys_spks = assign_speakers_to_cloud_output(sys_segs, sys_words, sys_diar, "SYSTEM AUDIO")
            sys_info["speakers_detected"] = sys_spks

        merged = sorted([*mic_segs, *sys_segs], key=lambda s: (s.start, s.end, s.source))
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
        audio_warnings = (
            diagnose_session_interlocutors(
                mic_diag,
                sys_diag,
                selected_loopback_name=metadata.get("loopback_device_name"),
            )
            if system_wav.is_file()
            else list(mic_diag.warnings)
        )
        audio_diagnostics = {"ME": mic_diag.to_dict(), "SYSTEM AUDIO": sys_diag.to_dict()}

        elapsed = round(time.perf_counter() - t0, 3)
        cloud_asr_seconds = round(
            float(mic_info.get("inference_seconds", 0.0) or 0.0)
            + float(sys_info.get("inference_seconds", 0.0) or 0.0),
            3,
        )
        audio_duration = max(float(metadata.get("duration_seconds", 0.0) or 0.0), mic_dur, sys_dur)
        rtf = round(elapsed / max(audio_duration, 0.001), 4)
        inf_rtf = round(cloud_asr_seconds / max(audio_duration, 0.001), 4)

        diar_source = (
            "sherpa_onnx_concurrent"
            if (mic_diar or sys_diar)
            else ("provider_native" if use_native_diar else "disabled")
        )
        model_used = str(
            mic_info.get("cloud_model") or sys_info.get("cloud_model") or resolve_model_name(c_cfg, c_cfg.provider)
        )
        model_info = {
            "provider": provider_label,
            "requested_mode": self._config.transcription.provider,
            "cloud_provider": c_cfg.provider,
            "cloud_model": model_used,
            "encode_format": "wav" if self._custom_transport is not None else c_cfg.encode_format,
            "diarization_enabled": t_cfg.diarization_enabled,
            "diarization_source": diar_source,
            "cloud_asr_seconds": cloud_asr_seconds,
            "local_diarization_seconds": round(diar_sec, 3),
            "first_chunk_latency_seconds": mic_info.get("first_chunk_latency_seconds")
            or sys_info.get("first_chunk_latency_seconds")
            or elapsed,
            "chunks_count": int(mic_info.get("chunks_count", 0) or 0) + int(sys_info.get("chunks_count", 0) or 0),
            "payload_bytes": int(mic_info.get("payload_bytes", 0) or 0) + int(sys_info.get("payload_bytes", 0) or 0),
            "offline": False,
        }
        detected_languages = {"ME": mic_info, "SYSTEM AUDIO": sys_info}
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
            model_load_seconds=0.0,
            inference_seconds=cloud_asr_seconds,
            inference_rtf=inf_rtf,
            provider=provider_label,
            is_cloud=True,
            progressive=False,
            finalization_latency_seconds=elapsed,
            audio_warnings=audio_warnings,
            audio_diagnostics=audio_diagnostics,
        )
        self._set_progress(1.0)
        return TranscriptionResult(
            segments=merged,
            detected_languages=detected_languages,
            elapsed_seconds=elapsed,
            audio_duration_seconds=round(audio_duration, 3),
            real_time_factor=rtf,
            transcript_txt_path=txt_path,
            transcript_json_path=json_path,
            model_info=model_info,
            model_load_seconds=0.0,
            inference_seconds=cloud_asr_seconds,
            inference_rtf=inf_rtf,
            provider=provider_label,
            is_cloud=True,
            progressive=False,
            finalization_latency_seconds=elapsed,
            audio_warnings=audio_warnings,
            audio_diagnostics=audio_diagnostics,
        )

    def _call_groq_http(
        self,
        wav_bytes: bytes,
        api_key: str,
        model_name: str,
        source_label: str,
        language: str | None,
        time_offset: float,
        duration: float,
    ) -> tuple[list[TranscriptSegment], list[dict[str, Any]], str]:
        boundary = f"----AudioFlowBoundary{uuid.uuid4().hex}"
        parts: list[bytes] = []

        def _add_field(name: str, value: str) -> None:
            parts.append(
                f"--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"\r\n\r\n{value}\r\n".encode()
            )

        _add_field("model", model_name)
        _add_field("response_format", "verbose_json")
        if language and language.lower() != "auto":
            _add_field("language", language)

        parts.append(
            (
                f"--{boundary}\r\n"
                f'Content-Disposition: form-data; name="file"; filename="audio.wav"\r\n'
                f"Content-Type: audio/wav\r\n\r\n"
            ).encode()
            + wav_bytes
            + f"\r\n--{boundary}--\r\n".encode()
        )
        body = b"".join(parts)
        headers = {
            "Authorization": f"Bearer {api_key}",
            "Content-Type": f"multipart/form-data; boundary={boundary}",
        }
        status, raw = self._transport(CLOUD_PROVIDER_CATALOG["groq_free"].endpoint, headers, body, 60.0)
        if status in (402, 429):
            raise QuotaExhaustedError(f"Groq free tier rate/quota limit reached (HTTP {status}).")
        if status >= 400:
            raise RuntimeError(f"Groq transcription HTTP {status}: {raw.decode('utf-8', errors='replace')[:200]}")

        payload = json.loads(raw.decode("utf-8"))
        detected_lang = str(payload.get("language") or language or "unknown")
        words: list[dict[str, Any]] = []
        for w in payload.get("words") or []:
            tok = str(w.get("word", "")).strip()
            if tok:
                words.append(
                    {
                        "word": tok,
                        "start": round(time_offset + float(w.get("start", 0.0)), 3),
                        "end": round(time_offset + float(w.get("end", 0.0)), 3),
                    }
                )
        segs: list[TranscriptSegment] = []
        raw_segs = payload.get("segments") or []
        if raw_segs:
            for item in raw_segs:
                txt = str(item.get("text", "")).strip()
                if txt:
                    segs.append(
                        TranscriptSegment(
                            start=round(time_offset + float(item.get("start", 0.0)), 3),
                            end=round(time_offset + float(item.get("end", duration)), 3),
                            source=source_label,
                            text=txt,
                            language=detected_lang,
                        )
                    )
        else:
            txt = str(payload.get("text", "")).strip()
            if txt:
                segs.append(
                    TranscriptSegment(
                        start=round(time_offset, 3),
                        end=round(time_offset + duration, 3),
                        source=source_label,
                        text=txt,
                        language=detected_lang,
                    )
                )
        return (segs, words, detected_lang)

    def _call_gemini_http(
        self,
        wav_bytes: bytes,
        api_key: str,
        model_name: str,
        source_label: str,
        language: str | None,
        time_offset: float,
        duration: float,
    ) -> tuple[list[TranscriptSegment], str]:
        url = f"{CLOUD_PROVIDER_CATALOG['gemini_free'].endpoint}/{model_name}:generateContent?key={api_key}"
        prompt = "Transcribe the spoken speech verbatim in its original language. Output only the transcript text."
        if language and language.lower() != "auto":
            prompt += f" Primary language hint: {language}."
        body_dict = {
            "contents": [
                {
                    "parts": [
                        {"text": prompt},
                        {"inline_data": {"mime_type": "audio/wav", "data": base64.b64encode(wav_bytes).decode("ascii")}},
                    ]
                }
            ]
        }
        headers = {"Content-Type": "application/json"}
        status, raw = self._transport(url, headers, json.dumps(body_dict).encode("utf-8"), 60.0)
        if status in (402, 429):
            raise QuotaExhaustedError(f"Gemini free tier rate/quota limit reached (HTTP {status}).")
        if status >= 400:
            raise RuntimeError(f"Gemini transcription HTTP {status}: {raw.decode('utf-8', errors='replace')[:200]}")

        payload = json.loads(raw.decode("utf-8"))
        candidates = payload.get("candidates") or []
        text_parts: list[str] = []
        for cand in candidates:
            for part in (cand.get("content") or {}).get("parts") or []:
                if "text" in part and str(part["text"]).strip():
                    text_parts.append(str(part["text"]).strip())
        full_text = " ".join(text_parts).strip()
        detected_lang = language if (language and language.lower() != "auto") else "auto"
        segs = (
            [
                TranscriptSegment(
                    start=round(time_offset, 3),
                    end=round(time_offset + duration, 3),
                    source=source_label,
                    text=full_text,
                    language=detected_lang,
                )
            ]
            if full_text
            else []
        )
        return (segs, detected_lang)


class ASRProviderRouter:
    """Routes transcription across WhisperX+Sherpa, Parakeet ONNX, Whisper Small, and Fast Cloud."""

    def __init__(
        self,
        config: AppConfig,
        whisper_backend: OfflineTranscriber | None = None,
        parakeet_backend: ParakeetLocalBackend | None = None,
        cloud_backend: FreeCloudBackend | None = None,
        upstream_backend: UpstreamWhisperXSherpaBackend | None = None,
    ) -> None:
        self._config = config
        self._whisper = whisper_backend or OfflineTranscriber(config)
        self._parakeet = parakeet_backend or ParakeetLocalBackend(config)
        self._cloud = cloud_backend or FreeCloudBackend(config)
        self._upstream = upstream_backend or UpstreamWhisperXSherpaBackend(config)
        self._mode = ASRProviderMode(config.transcription.provider)

    @property
    def mode(self) -> ASRProviderMode:
        """Return currently configured provider routing mode."""
        return self._mode

    @property
    def whisper_backend(self) -> OfflineTranscriber:
        """Return Whisper Small local backend."""
        return self._whisper

    @property
    def parakeet_backend(self) -> ParakeetLocalBackend:
        """Return Parakeet ONNX local backend."""
        return self._parakeet

    @property
    def cloud_backend(self) -> FreeCloudBackend:
        """Return optional Fast Cloud backend."""
        return self._cloud

    @property
    def upstream_backend(self) -> UpstreamWhisperXSherpaBackend:
        """Return adopted upstream whisperX + sherpa-onnx backend."""
        return self._upstream

    def set_provider_mode(self, mode: ASRProviderMode | str) -> ASRProviderMode:
        """Update active provider mode safely."""
        resolved = ASRProviderMode(str(mode))
        self._mode = resolved
        self._config.transcription.provider = resolved.value  # type: ignore[assignment]
        return resolved

    def set_cloud_provider(self, provider_id: str) -> str:
        """Update selected Fast Cloud provider ID safely."""
        if provider_id != "disabled" and provider_id not in CLOUD_PROVIDER_CATALOG:
            raise ValueError(f"Unsupported cloud provider: '{provider_id}'.")
        self._config.cloud_transcription.provider = provider_id  # type: ignore[assignment]
        return provider_id

    def set_cloud_fallback_to_local(self, enabled: bool) -> bool:
        """Enable or disable explicit local fallback when Fast Cloud is unavailable or exhausted."""
        self._config.cloud_transcription.fallback_to_local = bool(enabled)
        return self._config.cloud_transcription.fallback_to_local

    def get_batch_progress(self) -> float:
        """Return batch Fast Cloud progress in [0.0, 1.0]."""
        return self._cloud.get_progress()

    def get_cloud_status(self) -> dict[str, Any]:
        """Return current Fast Cloud readiness, provider statuses, and rolling quota metrics."""
        c_cfg = self._config.cloud_transcription
        active_status = self._cloud.get_provider_status(c_cfg.provider)
        return {
            "active_cloud_provider": c_cfg.provider,
            "active_status": active_status,
            "providers": self._cloud.get_all_provider_statuses(),
            "quota": self._cloud.quota_tracker.get_quota_summary(),
            "fallback_to_local": c_cfg.fallback_to_local,
            "allow_paid_fallback": c_cfg.allow_paid_fallback,
        }

    def available_providers(self) -> dict[str, bool]:
        """Report which ASR backends are locally cached or authorized."""
        whisper_ok = True
        try:
            from audioflow.config import resolve_whisper_model_path

            resolve_whisper_model_path(self._config)
        except FileNotFoundError:
            whisper_ok = self._whisper._model_factory is not None
        cloud_ok = self._cloud.is_available()
        return {
            "whisperx_sherpa": self._upstream.is_available(),
            "whisper_local": whisper_ok,
            "parakeet_local": self._parakeet.is_available(),
            "free_cloud": cloud_ok,
            "fast_cloud": cloud_ok,
        }

    def _resolve_local_fallback_backend(self, prefer_quality: bool = False) -> tuple[str, Any, bool]:
        if prefer_quality and self._upstream.is_available():
            return ("whisperx_sherpa", self._upstream, False)
        if self._parakeet.is_available():
            return ("parakeet_local", self._parakeet, False)
        if self._whisper._model_factory is not None:
            return ("whisper_local", self._whisper, False)
        if self._upstream.is_available():
            return ("whisperx_sherpa", self._upstream, False)
        return ("whisper_local", self._whisper, False)

    def resolve_best_local_backend(self) -> tuple[str, Any]:
        """Resolve best installed local ASR backend, never returning a cloud provider."""
        if self._mode == ASRProviderMode.WHISPERX_SHERPA:
            if self._upstream.is_available():
                return ("whisperx_sherpa", self._upstream)
            return ("whisper_local", self._whisper)

        if self._mode == ASRProviderMode.WHISPER_LOCAL:
            return ("whisper_local", self._whisper)

        if self._mode == ASRProviderMode.PARAKEET_LOCAL:
            if self._parakeet.is_available():
                return ("parakeet_local", self._parakeet)
            return ("whisper_local", self._whisper)

        if self._mode in {ASRProviderMode.FREE_CLOUD, ASRProviderMode.FAST_CLOUD}:
            if self._upstream.is_available():
                return ("whisperx_sherpa", self._upstream)
            if self._parakeet.is_available():
                return ("parakeet_local", self._parakeet)
            return ("whisper_local", self._whisper)

        # AUTOMATIC_LOCAL
        if self._whisper._model_factory is not None:
            return ("whisper_local", self._whisper)
        if self._upstream.is_available():
            return ("whisperx_sherpa", self._upstream)
        if self._parakeet.is_available():
            return ("parakeet_local", self._parakeet)
        return ("whisper_local", self._whisper)

    def resolve_effective_backend(self) -> tuple[str, Any, bool]:
        """Resolve (provider_id, backend_instance, is_cloud) without triggering paid usage."""
        if self._mode in {ASRProviderMode.FREE_CLOUD, ASRProviderMode.FAST_CLOUD}:
            if self._cloud.is_available():
                return (self._mode.value, self._cloud, True)
            if not self._config.cloud_transcription.fallback_to_local:
                self._cloud.verify_authorized()  # raises CloudNotAuthorizedError (fail closed)
            return self._resolve_local_fallback_backend(prefer_quality=False)

        local_id, local_backend = self.resolve_best_local_backend()
        return (local_id, local_backend, False)

    def get_active_provider_info(self) -> dict[str, Any]:
        """Return display info about the currently selected vs effective provider without raising."""
        try:
            effective_id, _, is_cloud = self.resolve_effective_backend()
        except CloudNotAuthorizedError:
            effective_id = "blocked_fail_closed"
            is_cloud = False
        return {
            "requested_mode": self._mode.value,
            "effective_provider": effective_id,
            "is_cloud": is_cloud,
            "cloud_authorized": self._cloud.is_available(),
            "cloud_provider": self._config.cloud_transcription.provider,
            "fallback_to_local": self._config.cloud_transcription.fallback_to_local,
        }

    def transcribe_array(
        self,
        audio_16k: np.ndarray,
        source_label: str,
        language: str | None = None,
        time_offset: float = 0.0,
        track_duration: float | None = None,
        force_local: bool = False,
    ) -> tuple[list[TranscriptSegment], dict[str, Any]]:
        """Transcribe a 16 kHz mono array using the resolved provider with safe local fallback."""
        if force_local:
            effective_id, backend = self.resolve_best_local_backend()
            is_cloud = False
        else:
            effective_id, backend, is_cloud = self.resolve_effective_backend()
        try:
            segs, info = backend.transcribe_array(
                audio_16k,
                source_label,
                language=language,
                time_offset=time_offset,
                track_duration=track_duration,
            )
            info["provider"] = effective_id
            return (segs, info)
        except (CloudNotAuthorizedError, QuotaExhaustedError, RuntimeError, OSError):
            if is_cloud and self._config.cloud_transcription.fallback_to_local:
                fb_id = "parakeet_local" if self._parakeet.is_available() else "whisper_local"
                fb_backend: Any = self._parakeet if fb_id == "parakeet_local" else self._whisper
                segs, info = fb_backend.transcribe_array(
                    audio_16k,
                    source_label,
                    language=language,
                    time_offset=time_offset,
                    track_duration=track_duration,
                )
                info["provider"] = fb_id
                info["fallback_from"] = effective_id
                return (segs, info)
            if effective_id == "parakeet_local":
                segs, info = self._whisper.transcribe_array(
                    audio_16k,
                    source_label,
                    language=language,
                    time_offset=time_offset,
                    track_duration=track_duration,
                )
                info["provider"] = "whisper_local"
                info["fallback_from"] = "parakeet_local"
                return (segs, info)
            raise

    def transcribe_track(
        self,
        wav_path: Path,
        source_label: str,
        language: str | None = None,
    ) -> tuple[list[TranscriptSegment], dict[str, Any]]:
        """Load audio via soundfile+scipy and transcribe via active provider."""
        if not wav_path.is_file():
            return ([], {"language": None, "probability": 0.0, "duration": 0.0, "skipped_missing": True})
        audio_16k, duration = load_audio_16k_mono(wav_path)
        return self.transcribe_array(audio_16k, source_label, language=language, track_duration=duration)

    def _run_local_session_fallback(
        self,
        session_dir: Path,
        mic_wav: Path,
        system_wav: Path,
        metadata: dict[str, Any],
        progress_callback: Callable[[str], None] | None,
        reason: str,
    ) -> TranscriptionResult:
        if progress_callback:
            progress_callback(f"Cloud unavailable ({reason}); falling back to local transcription...")
        if self._upstream.is_available():
            res = self._upstream.transcribe_session(
                session_dir=session_dir,
                mic_wav=mic_wav,
                system_wav=system_wav,
                metadata=metadata,
                progress_callback=progress_callback,
            )
            res.model_info["fallback_from"] = self._mode.value
            res.model_info["fallback_reason"] = reason
            res.audio_warnings.append(f"Fast Cloud fell back to local ({res.provider}): {reason}")
            return res
        return self._whisper.transcribe_session(
            session_dir=session_dir,
            mic_wav=mic_wav,
            system_wav=system_wav,
            metadata=metadata,
            progress_callback=progress_callback,
        )

    def transcribe_session(
        self,
        session_dir: Path,
        mic_wav: Path,
        system_wav: Path,
        metadata: dict[str, Any],
        progress_callback: Callable[[str], None] | None = None,
        force_local: bool = False,
    ) -> TranscriptionResult:
        """Transcribe a full session using the routed provider and write txt/json outputs."""
        if force_local:
            effective_id, _, is_cloud = (*self.resolve_best_local_backend(), False)
        else:
            effective_id, _, is_cloud = self.resolve_effective_backend()
        if is_cloud:
            try:
                return self._cloud.transcribe_session(
                    session_dir=session_dir,
                    mic_wav=mic_wav,
                    system_wav=system_wav,
                    metadata=metadata,
                    progress_callback=progress_callback,
                    language=self._config.transcription.language,
                    provider_label=effective_id,
                )
            except (CloudNotAuthorizedError, QuotaExhaustedError, RuntimeError, OSError) as exc:
                if not self._config.cloud_transcription.fallback_to_local:
                    raise
                return self._run_local_session_fallback(
                    session_dir=session_dir,
                    mic_wav=mic_wav,
                    system_wav=system_wav,
                    metadata=metadata,
                    progress_callback=progress_callback,
                    reason=str(exc),
                )

        if effective_id == "whisperx_sherpa":
            return self._upstream.transcribe_session(
                session_dir=session_dir,
                mic_wav=mic_wav,
                system_wav=system_wav,
                metadata=metadata,
                progress_callback=progress_callback,
            )
        if effective_id == "whisper_local" and self._mode == ASRProviderMode.WHISPER_LOCAL:
            return self._whisper.transcribe_session(
                session_dir=session_dir,
                mic_wav=mic_wav,
                system_wav=system_wav,
                metadata=metadata,
                progress_callback=progress_callback,
            )

        session_dir.mkdir(parents=True, exist_ok=True)
        t0 = time.perf_counter()
        try:
            mic_audio, mic_dur = load_audio_16k_mono(mic_wav) if mic_wav.is_file() else (np.zeros(0, dtype=np.float32), 0.0)
            sys_audio, sys_dur = load_audio_16k_mono(system_wav) if system_wav.is_file() else (np.zeros(0, dtype=np.float32), 0.0)

            if progress_callback:
                progress_callback(f"Transcribing microphone track (ME) via {effective_id}...")
            mic_segments, mic_info = (
                self.transcribe_array(mic_audio, "ME", track_duration=mic_dur, force_local=force_local)
                if mic_wav.is_file()
                else ([], {"language": None, "probability": 0.0, "duration": 0.0, "skipped_missing": True})
            )

            if progress_callback:
                progress_callback(f"Transcribing system audio track (SYSTEM AUDIO) via {effective_id}...")
            sys_segments, sys_info = (
                self.transcribe_array(sys_audio, "SYSTEM AUDIO", track_duration=sys_dur, force_local=force_local)
                if system_wav.is_file()
                else ([], {"language": None, "probability": 0.0, "duration": 0.0, "skipped_missing": True})
            )

            merged = sorted([*mic_segments, *sys_segments], key=lambda s: (s.start, s.end, s.source))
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

            used_provider = str(
                mic_info.get("provider") or sys_info.get("provider") or effective_id
            )
            used_cloud = (not force_local) and (
                used_provider in {"free_cloud", "fast_cloud"}
                or (is_cloud and not (mic_info.get("fallback_from") or sys_info.get("fallback_from")))
            )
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
                "provider": used_provider,
                "requested_mode": self._mode.value,
                "model": (
                    t_cfg.parakeet_model_dir
                    if used_provider == "parakeet_local"
                    else t_cfg.model_repo_folder
                ),
                "cpu_threads": t_cfg.cpu_threads,
                "offline": not used_cloud,
            }
            detected_languages = {"ME": mic_info, "SYSTEM AUDIO": sys_info}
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
                provider=used_provider,
                is_cloud=used_cloud,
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
                provider=used_provider,
                is_cloud=used_cloud,
                progressive=False,
                finalization_latency_seconds=elapsed,
                audio_warnings=audio_warnings,
                audio_diagnostics=audio_diagnostics,
            )
        finally:
            self._parakeet._schedule_idle_unload()
            self._whisper._schedule_idle_unload()

    def unload_models(self) -> None:
        """Release all loaded local ASR models."""
        self._parakeet.unload_model()
        self._whisper.unload_model()
