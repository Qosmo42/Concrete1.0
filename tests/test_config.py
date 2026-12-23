"""Unit tests for OCCI configuration loading, merging, and validation."""

from __future__ import annotations

from pathlib import Path

import pytest
from pydantic import ValidationError

from occi.config import (
    AppConfig,
    apply_auto_low_memory,
    load_config,
    resolve_app_path,
)


def test_load_default_config() -> None:
    """Default configuration file loads and validates without errors."""
    cfg = load_config()
    assert isinstance(cfg, AppConfig)
    assert cfg.audio.sample_rate == 16000
    assert cfg.llm.active_profile == "auto"
    assert cfg.llm.resolved_profile_name() == "normal"
    assert cfg.llm.get_active_profile().n_batch == 128
    assert cfg.llm.timeout_seconds == 20.0
    assert cfg.storage.retention_days == 7
    assert cfg.privacy.redact_phone_numbers is True
    assert cfg.audio.recording_enabled is False


def test_user_config_deep_merge(tmp_path: Path) -> None:
    """User overrides replace only specified keys while keeping sibling defaults."""
    default_yaml = Path("config/default.yaml").resolve()
    user_yaml = tmp_path / "user_config.yaml"
    user_yaml.write_text(
        "llm:\n  active_profile: alternative\nui:\n  theme: light\n",
        encoding="utf-8",
    )

    cfg = load_config(default_path=default_yaml, user_path=user_yaml)
    assert cfg.llm.active_profile == "alternative"
    assert "normal" in cfg.llm.profiles
    assert cfg.ui.theme == "light"
    assert cfg.ui.hotkeys.toggle_overlay == "Ctrl+Shift+O"


def test_low_memory_mode_enforces_profile_and_ctx(tmp_path: Path) -> None:
    """Enabling low_memory_mode forces the low_memory profile and n_ctx <= 1536."""
    default_yaml = Path("config/default.yaml").resolve()
    user_yaml = tmp_path / "user_config.yaml"
    user_yaml.write_text(
        "low_memory_mode: true\nllm:\n  active_profile: normal\n  profiles:\n    low_memory:\n      model_path: models/llm/Qwen3-0.6B-Q4_K_M.gguf\n      n_ctx: 4096\n",
        encoding="utf-8",
    )

    cfg = load_config(default_path=default_yaml, user_path=user_yaml)
    assert cfg.llm.active_profile == "low_memory"
    assert cfg.llm.get_active_profile().n_ctx == 1536


def test_invalid_active_profile_raises(tmp_path: Path) -> None:
    """Unknown LLM profile names are rejected at validation time."""
    default_yaml = Path("config/default.yaml").resolve()
    user_yaml = tmp_path / "user_config.yaml"
    user_yaml.write_text("llm:\n  active_profile: nonexistent\n", encoding="utf-8")

    with pytest.raises(ValidationError):
        load_config(default_path=default_yaml, user_path=user_yaml)


def test_resolve_app_path(tmp_path: Path) -> None:
    """Relative paths resolve against app_dir while absolute paths stay unchanged."""
    rel = resolve_app_path("models/silero_vad.onnx", app_dir=tmp_path)
    assert rel == (tmp_path / "models" / "silero_vad.onnx").resolve()

    abs_target = (tmp_path / "custom.gguf").resolve()
    assert resolve_app_path(abs_target, app_dir=tmp_path) == abs_target


def test_r8_auto_low_memory_on_4gb_and_explicit_override(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    """Item 8: <=4.5 GB RAM auto-selects low_memory; 8 GB keeps normal; explicit user choice wins."""
    import logging
    from types import SimpleNamespace

    import psutil

    default_yaml = Path("config/default.yaml").resolve()
    missing_user = tmp_path / "no_user_config.yaml"
    base_cfg = load_config(default_path=default_yaml, user_path=missing_user)

    monkeypatch.setattr(
        psutil, "virtual_memory", lambda: SimpleNamespace(total=4 * 1024**3)
    )
    caplog.set_level(logging.INFO, logger="occi.config")
    cfg_4gb, triggered_4gb, status_4gb = apply_auto_low_memory(
        base_cfg, user_path=missing_user
    )
    assert triggered_4gb is True
    assert cfg_4gb.low_memory_mode is True
    assert cfg_4gb.llm.active_profile == "low_memory"
    assert cfg_4gb.llm.get_active_profile().n_ctx <= 1536
    assert status_4gb == "Low-memory mode (4 GB PC detected)"
    assert any("low_memory_mode" in rec.message for rec in caplog.records)

    monkeypatch.setattr(
        psutil, "virtual_memory", lambda: SimpleNamespace(total=8 * 1024**3)
    )
    cfg_8gb, triggered_8gb, status_8gb = apply_auto_low_memory(
        base_cfg, user_path=missing_user
    )
    assert triggered_8gb is False
    assert cfg_8gb.low_memory_mode is False
    assert cfg_8gb.llm.active_profile == "normal"
    assert status_8gb is None

    # Explicit user choice in user_config.yaml wins even on a 4 GB PC.
    monkeypatch.setattr(
        psutil, "virtual_memory", lambda: SimpleNamespace(total=4 * 1024**3)
    )
    explicit_user = tmp_path / "user_config.yaml"
    explicit_user.write_text("llm:\n  active_profile: normal\n", encoding="utf-8")
    cfg_explicit = load_config(default_path=default_yaml, user_path=explicit_user)
    cfg_out, triggered_exp, status_exp = apply_auto_low_memory(
        cfg_explicit, user_path=explicit_user
    )
    assert triggered_exp is False
    assert cfg_out.llm.active_profile == "normal"
    assert cfg_out.low_memory_mode is False
    assert status_exp is None

    # Settings override checkbox (auto_low_memory: false) also preserves normal profile on 4 GB.
    auto_off_user = tmp_path / "user_auto_off.yaml"
    auto_off_user.write_text("auto_low_memory: false\n", encoding="utf-8")
    cfg_auto_off = load_config(default_path=default_yaml, user_path=auto_off_user)
    cfg_off_out, trig_off, status_off = apply_auto_low_memory(
        cfg_auto_off, user_path=auto_off_user
    )
    assert trig_off is False
    assert cfg_off_out.llm.active_profile == "normal"
    assert status_off is None


def test_p35_auto_profile_threshold_6gb_total_and_2_5gb_available(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """P3.5: active_profile='auto' selects low_memory when total < 6 GB or available < 2.5 GB, and resolves physical cores."""
    from types import SimpleNamespace

    import psutil

    from occi.intelligence.llm_engine import resolve_thread_count

    default_yaml = Path("config/default.yaml").resolve()
    missing_user = tmp_path / "none.yaml"
    base_cfg = load_config(default_path=default_yaml, user_path=missing_user)
    assert base_cfg.llm.active_profile == "auto"

    # 1. Total RAM = 5.2 GB (< 6 GB) -> low_memory with clear reason.
    monkeypatch.setattr(
        psutil,
        "virtual_memory",
        lambda: SimpleNamespace(total=int(5.2 * 1024**3), available=3 * 1024**3),
    )
    cfg_5gb, trig_5gb, msg_5gb = apply_auto_low_memory(base_cfg, user_path=missing_user)
    assert trig_5gb is True
    assert cfg_5gb.low_memory_mode is True
    assert cfg_5gb.llm.active_profile == "low_memory"
    assert msg_5gb is not None and "low_memory" in msg_5gb

    # 2. Total RAM = 16 GB, available RAM = 1.9 GB (< 2.5 GB) -> low_memory with reason.
    monkeypatch.setattr(
        psutil,
        "virtual_memory",
        lambda: SimpleNamespace(total=16 * 1024**3, available=int(1.9 * 1024**3)),
    )
    cfg_low_av, trig_low_av, msg_low_av = apply_auto_low_memory(
        base_cfg, user_path=missing_user
    )
    assert trig_low_av is True
    assert cfg_low_av.low_memory_mode is True
    assert cfg_low_av.llm.active_profile == "low_memory"
    assert msg_low_av is not None and "available RAM" in msg_low_av

    # 3. Healthy 16 GB total + 8 GB available -> normal.
    monkeypatch.setattr(
        psutil,
        "virtual_memory",
        lambda: SimpleNamespace(total=16 * 1024**3, available=8 * 1024**3),
    )
    cfg_ok, trig_ok, msg_ok = apply_auto_low_memory(base_cfg, user_path=missing_user)
    assert trig_ok is False
    assert cfg_ok.low_memory_mode is False
    assert cfg_ok.llm.active_profile == "normal"
    assert msg_ok is None

    # 4. Physical core auto-detection uses cpu_count(logical=False) minus 1 core reserved for ASR.
    monkeypatch.setattr(
        psutil, "cpu_count", lambda logical=True: 2 if not logical else 4
    )
    assert resolve_thread_count(0) == 1
    monkeypatch.setattr(
        psutil, "cpu_count", lambda logical=True: 4 if not logical else 8
    )
    assert resolve_thread_count(0) == 3
