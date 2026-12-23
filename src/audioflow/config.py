"""Configuration loading, offline model resolution, and session retention policy."""

from __future__ import annotations

import json
import os
import shutil
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any, Literal

import yaml
from pydantic import BaseModel, Field


class AudioConfig(BaseModel):
    """Audio capture and archival storage configuration."""

    preferred_mic_name: str | None = None
    preferred_loopback_name: str | None = None
    chunk_frames: int = Field(default=1024, ge=256, le=8192)
    max_queue_chunks: int = Field(default=64, ge=8, le=1024)
    loopback_stall_pad_threshold_ms: int = Field(default=150, ge=20, le=2000)
    mic_disconnect_timeout_sec: float = Field(default=3.0, ge=0.5, le=30.0)
    record_mono: bool = True
    archive_format: Literal["flac_16k", "flac_native", "wav"] = "flac_16k"
    keep_raw_wav: bool = False


class TranscriptionConfig(BaseModel):
    """Offline/router ASR transcription configuration."""

    provider: Literal[
        "whisperx_sherpa",
        "automatic_local",
        "whisper_local",
        "parakeet_local",
        "free_cloud",
        "fast_cloud",
    ] = "whisperx_sherpa"
    whisperx_python: str = "research/candidates/whisperx/.venv/Scripts/python.exe"
    sherpa_python: str = "research/candidates/sherpa-onnx/.venv/Scripts/python.exe"
    whisperx_model_dir: str = "models/faster-whisper-large-v3-turbo"
    diarization_enabled: bool = True
    diarization_segmentation_model: str = "models/sherpa-diarization/pyannote-segmentation-3-0/model.onnx"
    diarization_embedding_model: str = "models/sherpa-diarization/wespeaker_en_voxceleb_resnet34_LM.onnx"
    diarization_cluster_threshold: float = Field(default=0.5, ge=0.1, le=1.5)
    whisperx_vad_onset: float = Field(default=0.20, ge=0.05, le=0.95)
    whisperx_batch_size: int = Field(default=4, ge=1, le=16)
    model_cache_dir: str = "models"
    model_repo_folder: str = "models--Systran--faster-whisper-small"
    parakeet_model_dir: str = "models/parakeet-tdt-0.6b-v3-onnx"
    parakeet_quantization: str = "int8"
    device: str = "cpu"
    compute_type: str = "int8"
    cpu_threads: int = Field(default=6, ge=1, le=12)
    num_workers: int = Field(default=1, ge=1, le=2)
    beam_size: int = Field(default=5, ge=1, le=10)
    vad_filter: bool = True
    vad_pre_gate: bool = True
    vad_threshold: float = Field(default=0.5, ge=0.1, le=0.95)
    vad_min_silence_ms: int = Field(default=500, ge=100, le=5000)
    hallucination_silence_threshold: float | None = Field(default=2.0, ge=0.0, le=30.0)
    language: str = "auto"
    language_detection_segments: int = Field(default=2, ge=1, le=5)
    multilingual: bool = False
    initial_prompt: str | None = None
    hotwords: str | None = None
    keep_model_loaded: bool = False
    model_idle_unload_sec: float = Field(default=300.0, ge=0.0, le=3600.0)
    silence_peak_threshold: float = Field(default=0.0005, ge=0.0, le=0.1)
    progressive_enabled: bool = True
    progressive_chunk_seconds: float = Field(default=15.0, ge=5.0, le=120.0)
    progressive_overlap_seconds: float = Field(default=1.0, ge=0.0, le=5.0)
    progressive_max_queue_chunks: int = Field(default=32, ge=4, le=256)
    normalize_low_volume: bool = True
    low_volume_target_dbfs: float = Field(default=-20.0, ge=-35.0, le=-6.0)
    low_volume_max_gain_db: float = Field(default=18.0, ge=0.0, le=30.0)


class CloudTranscriptionConfig(BaseModel):
    """Optional free-tier-only cloud STT config (disabled & fail-closed by default)."""

    enabled: bool = False
    organization_authorized: bool = False
    provider: Literal[
        "disabled",
        "groq_whisper_v3_turbo",
        "groq_whisper_v3",
        "gemini_transcribe",
        "groq_free",
        "gemini_free",
    ] = "disabled"
    groq_model: str = "whisper-large-v3-turbo"
    groq_large_model: str = "whisper-large-v3"
    gemini_model: str = "gemini-2.5-flash"
    gemini_transcribe_model: str = "gemini-transcribe-1"
    api_key_env_var: str = ""
    max_daily_audio_seconds: int = Field(default=28800, ge=0)
    max_hourly_audio_seconds: int = Field(default=7200, ge=0)
    max_requests_per_minute: int = Field(default=10, ge=1)
    max_requests_per_day: int = Field(default=100, ge=1)
    max_file_mb: float = Field(default=24.0, ge=1.0, le=25.0)
    chunk_duration_seconds: float = Field(default=600.0, ge=30.0, le=1800.0)
    chunk_overlap_seconds: float = Field(default=2.0, ge=0.0, le=10.0)
    max_concurrent_uploads: int = Field(default=2, ge=1, le=4)
    encode_format: Literal["flac", "wav"] = "flac"
    diarization_mode: Literal["auto", "sherpa_concurrent", "provider_native", "disabled"] = "auto"
    live_chunk_seconds: float = Field(default=10.0, ge=5.0, le=60.0)
    fallback_to_local: bool = True
    allow_paid_fallback: Literal[False] = False


class MeetingDetectionConfig(BaseModel):
    """Conservative, event-assisted multisignal meeting detection configuration."""

    enabled: bool = True
    poll_interval_sec: float = Field(default=3.0, ge=0.5, le=60.0)
    dismiss_cooldown_sec: float = Field(default=300.0, ge=10.0, le=3600.0)
    min_confirm_scans: int = Field(default=2, ge=1, le=5)
    auto_stop_on_meeting_end: bool = True
    meeting_end_grace_sec: float = Field(default=12.0, ge=3.0, le=120.0)
    silence_grace_sec: float = Field(default=20.0, ge=5.0, le=300.0)
    use_win_event_hook: bool = True
    use_core_audio: bool = True


class PostProcessingConfig(BaseModel):
    """Optional local-only post-transcription intelligence hook (disabled by default)."""

    enabled: bool = False
    provider: Literal["disabled", "ollama_local", "openai_compat_local"] = "disabled"
    endpoint: str = "http://127.0.0.1:11434/v1"
    model: str = ""
    allow_cloud: bool = False


class WisprMCPConfig(BaseModel):
    """Official Wispr Flow Remote MCP bridge configuration (read-only OAuth client)."""

    enabled: bool = True
    server_url: str = "https://api.wisprflow.ai/connect/mcp"
    token_storage_path: str = r"%LOCALAPPDATA%\AudioFlow\wispr_oauth.json"
    oauth_callback_host: str = "127.0.0.1"
    oauth_callback_port: int = Field(default=0, ge=0, le=65535)
    oauth_timeout_seconds: float = Field(default=180.0, ge=15.0, le=600.0)
    auto_sync_enabled: bool = False
    auto_sync_interval_seconds: float = Field(default=300.0, ge=30.0, le=3600.0)
    max_meetings_per_sync: int = Field(default=25, ge=1, le=200)


class AppConfig(BaseModel):
    """Top-level AudioFlow configuration."""

    storage_dir: str = r"%LOCALAPPDATA%\AudioFlow\sessions"
    retention_days: int = Field(default=30, ge=0, le=3650)
    audio: AudioConfig = Field(default_factory=AudioConfig)
    transcription: TranscriptionConfig = Field(default_factory=TranscriptionConfig)
    cloud_transcription: CloudTranscriptionConfig = Field(default_factory=CloudTranscriptionConfig)
    meeting_detection: MeetingDetectionConfig = Field(default_factory=MeetingDetectionConfig)
    post_processing: PostProcessingConfig = Field(default_factory=PostProcessingConfig)
    wispr_mcp: WisprMCPConfig = Field(default_factory=WisprMCPConfig)

    def resolved_storage_dir(self) -> Path:
        """Resolve storage directory path, honoring AUDIOFLOW_STORAGE_DIR override."""
        override = os.environ.get("AUDIOFLOW_STORAGE_DIR")
        raw = override.strip() if override and override.strip() else self.storage_dir
        expanded = os.path.expandvars(raw)
        path = Path(expanded).expanduser()
        if not path.is_absolute():
            path = (get_project_root() / path).resolve()
        return path

    def resolved_wispr_token_path(self) -> Path:
        """Resolve OAuth token storage path, honoring AUDIOFLOW_WISPR_TOKEN_PATH override."""
        override = os.environ.get("AUDIOFLOW_WISPR_TOKEN_PATH")
        raw = override.strip() if override and override.strip() else self.wispr_mcp.token_storage_path
        expanded = os.path.expandvars(raw)
        path = Path(expanded).expanduser()
        if not path.is_absolute():
            path = (get_project_root() / path).resolve()
        return path


def get_project_root() -> Path:
    """Return the AudioFlow repository root directory."""
    return Path(__file__).resolve().parents[2]


def default_user_settings_path() -> Path:
    """Return user settings override path, honoring AUDIOFLOW_USER_SETTINGS_PATH."""
    override = os.environ.get("AUDIOFLOW_USER_SETTINGS_PATH")
    if override and override.strip():
        return Path(os.path.expandvars(override.strip())).expanduser().resolve()
    raw = r"%LOCALAPPDATA%\AudioFlow\user_settings.yaml"
    expanded = os.path.expandvars(raw)
    return Path(expanded).expanduser()


def _deep_merge(base: dict[str, Any], override: dict[str, Any]) -> dict[str, Any]:
    merged: dict[str, Any] = dict(base)
    for key, val in override.items():
        if isinstance(val, dict) and isinstance(merged.get(key), dict):
            merged[key] = _deep_merge(merged[key], val)
        else:
            merged[key] = val
    return merged


def load_config(
    config_path: Path | None = None,
    include_user_overrides: bool = False,
    user_settings_path: Path | None = None,
) -> AppConfig:
    """Load configuration from YAML, optionally deep-merging persisted user overrides."""
    target = config_path or (get_project_root() / "config" / "settings.yaml")
    data: dict[str, Any] = {}
    if target.exists():
        raw_text = target.read_text(encoding="utf-8")
        loaded = yaml.safe_load(raw_text)
        if isinstance(loaded, dict):
            data = loaded
    if include_user_overrides:
        u_path = user_settings_path or default_user_settings_path()
        if u_path.is_file():
            try:
                u_loaded = yaml.safe_load(u_path.read_text(encoding="utf-8"))
                if isinstance(u_loaded, dict):
                    data = _deep_merge(data, u_loaded)
            except (OSError, yaml.YAMLError):
                pass
    return AppConfig.model_validate(data)


def save_user_settings(config: AppConfig, path: Path | None = None) -> Path:
    """Atomically persist user-modifiable preferences without mutating repo settings.yaml."""
    target = path or default_user_settings_path()
    payload: dict[str, Any] = {
        "storage_dir": config.storage_dir,
        "retention_days": config.retention_days,
        "audio": {
            "preferred_mic_name": config.audio.preferred_mic_name,
            "preferred_loopback_name": config.audio.preferred_loopback_name,
        },
        "transcription": {
            "provider": config.transcription.provider,
            "progressive_enabled": config.transcription.progressive_enabled,
        },
        "cloud_transcription": {
            "provider": config.cloud_transcription.provider,
            "fallback_to_local": config.cloud_transcription.fallback_to_local,
        },
        "meeting_detection": {
            "enabled": config.meeting_detection.enabled,
            "auto_stop_on_meeting_end": config.meeting_detection.auto_stop_on_meeting_end,
        },
        "wispr_mcp": {
            "auto_sync_enabled": config.wispr_mcp.auto_sync_enabled,
            "auto_sync_interval_seconds": config.wispr_mcp.auto_sync_interval_seconds,
        },
    }
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = target.with_name(f"{target.name}.tmp")
    tmp.write_text(yaml.safe_dump(payload, sort_keys=False, allow_unicode=True), encoding="utf-8")
    os.replace(tmp, target)
    return target


def resolve_whisper_model_path(config: AppConfig) -> Path:
    """Resolve the local cached CTranslate2 snapshot directory containing model.bin."""
    cache_root = Path(os.path.expandvars(config.transcription.model_cache_dir))
    if not cache_root.is_absolute():
        cache_root = get_project_root() / cache_root

    repo_dir = cache_root / config.transcription.model_repo_folder
    snapshots_dir = repo_dir / "snapshots"
    ref_main = repo_dir / "refs" / "main"

    if ref_main.is_file():
        commit_hash = ref_main.read_text(encoding="utf-8").strip()
        if commit_hash:
            candidate = snapshots_dir / commit_hash
            if (candidate / "model.bin").is_file():
                return candidate

    if snapshots_dir.is_dir():
        for child in sorted(snapshots_dir.iterdir()):
            if child.is_dir() and (child / "model.bin").is_file():
                return child

    raise FileNotFoundError(
        f"Offline Whisper model snapshot not found under '{repo_dir}'. "
        "AudioFlow will not download models automatically."
    )


def resolve_parakeet_model_path(config: AppConfig) -> Path:
    """Resolve the local offline Parakeet ONNX model directory and verify required files."""
    raw = Path(os.path.expandvars(config.transcription.parakeet_model_dir))
    model_dir = raw if raw.is_absolute() else (get_project_root() / raw)
    if not model_dir.is_dir():
        raise FileNotFoundError(
            f"Offline Parakeet ONNX model directory not found at '{model_dir}'. "
            "AudioFlow will not download models automatically."
        )
    has_encoder = (model_dir / "encoder-model.int8.onnx").is_file() or (model_dir / "encoder-model.onnx").is_file()
    has_decoder = (model_dir / "decoder_joint-model.int8.onnx").is_file() or (
        model_dir / "decoder_joint-model.onnx"
    ).is_file()
    has_vocab = (model_dir / "vocab.txt").is_file()
    has_prep = (model_dir / "nemo128.onnx").is_file()
    if not (has_encoder and has_decoder and has_vocab and has_prep):
        raise FileNotFoundError(
            f"Incomplete Parakeet ONNX model directory '{model_dir}'. "
            "Required: encoder-model(.int8).onnx, decoder_joint-model(.int8).onnx, nemo128.onnx, vocab.txt."
        )
    return model_dir


def apply_retention_policy(
    sessions_dir: Path,
    retention_days: int,
    now: datetime | None = None,
) -> list[Path]:
    """Remove completed session folders older than retention_days. Returns deleted paths."""
    if retention_days <= 0 or not sessions_dir.is_dir():
        return []

    current_time = now or datetime.now(UTC)
    cutoff = current_time - timedelta(days=retention_days)
    removed: list[Path] = []

    for entry in sessions_dir.iterdir():
        if not entry.is_dir():
            continue
        meta_file = entry / "metadata.json"
        if not meta_file.is_file():
            continue

        try:
            meta = json.loads(meta_file.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue

        status = str(meta.get("processing_status", "")).lower()
        if status in {"recording", "transcribing"}:
            continue

        timestamp_raw = meta.get("ended_at") or meta.get("started_at")
        session_dt: datetime | None = None
        if isinstance(timestamp_raw, str) and timestamp_raw:
            try:
                session_dt = datetime.fromisoformat(timestamp_raw)
                if session_dt.tzinfo is None:
                    session_dt = session_dt.replace(tzinfo=UTC)
            except ValueError:
                session_dt = None

        if session_dt is None:
            session_dt = datetime.fromtimestamp(entry.stat().st_mtime, tz=UTC)

        if session_dt < cutoff:
            try:
                shutil.rmtree(entry)
                removed.append(entry)
            except OSError:
                continue

    return removed
