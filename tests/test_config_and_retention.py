"""Tests for configuration loading, offline model resolution, and retention policy."""

from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest

from audioflow.config import (
    AppConfig,
    apply_retention_policy,
    load_config,
    resolve_whisper_model_path,
)


def test_load_default_config_and_storage_override(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    cfg = load_config()
    assert cfg.transcription.device == "cpu"
    assert cfg.transcription.compute_type == "int8"
    assert cfg.transcription.cpu_threads == 6
    assert cfg.transcription.num_workers == 1
    assert cfg.transcription.vad_pre_gate is True
    assert cfg.transcription.model_idle_unload_sec == 300.0
    assert cfg.audio.record_mono is True
    assert cfg.audio.archive_format == "flac_16k"
    assert cfg.audio.keep_raw_wav is False
    assert cfg.meeting_detection.auto_stop_on_meeting_end is True
    assert cfg.post_processing.enabled is False
    assert cfg.post_processing.allow_cloud is False

    custom_dir = tmp_path / "custom_sessions"
    monkeypatch.setenv("AUDIOFLOW_STORAGE_DIR", str(custom_dir))
    assert cfg.resolved_storage_dir() == custom_dir


def test_resolve_whisper_model_path_offline() -> None:
    cfg = load_config()
    model_dir = resolve_whisper_model_path(cfg)
    assert model_dir.is_dir()
    assert (model_dir / "model.bin").is_file()


def test_resolve_whisper_model_path_missing_raises(tmp_path: Path) -> None:
    cfg = AppConfig()
    cfg.transcription.model_cache_dir = str(tmp_path / "nonexistent_models")
    with pytest.raises(FileNotFoundError):
        resolve_whisper_model_path(cfg)


def test_apply_retention_policy_deletes_only_old_completed(tmp_path: Path) -> None:
    now = datetime(2026, 12, 17, 12, 0, tzinfo=UTC)

    old_completed = tmp_path / "2026-10-01_old"
    old_completed.mkdir()
    (old_completed / "metadata.json").write_text(
        json.dumps(
            {
                "processing_status": "completed",
                "ended_at": (now - timedelta(days=45)).isoformat(),
            }
        ),
        encoding="utf-8",
    )

    old_active = tmp_path / "2026-10-01_active"
    old_active.mkdir()
    (old_active / "metadata.json").write_text(
        json.dumps(
            {
                "processing_status": "recording",
                "started_at": (now - timedelta(days=45)).isoformat(),
            }
        ),
        encoding="utf-8",
    )

    recent_completed = tmp_path / "2026-12-10_recent"
    recent_completed.mkdir()
    (recent_completed / "metadata.json").write_text(
        json.dumps(
            {
                "processing_status": "completed",
                "ended_at": (now - timedelta(days=7)).isoformat(),
            }
        ),
        encoding="utf-8",
    )

    removed = apply_retention_policy(tmp_path, retention_days=30, now=now)
    assert removed == [old_completed]
    assert not old_completed.exists()
    assert old_active.exists()
    assert recent_completed.exists()
