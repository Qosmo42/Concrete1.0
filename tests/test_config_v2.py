"""Tests for D4 sparse config_version=2, v1->v2 backup migration, and explicit profile_choice."""

from __future__ import annotations

from pathlib import Path
from types import SimpleNamespace

import psutil
import pytest
import yaml
from PySide6.QtWidgets import QApplication

from occi.config import (
    apply_auto_low_memory,
    load_config,
    save_user_config,
)
from occi.ui.settings_dialog import SettingsDialog


def _ensure_qt() -> QApplication:
    app = QApplication.instance()
    if isinstance(app, QApplication):
        return app
    return QApplication([])


def test_d4_save_user_config_writes_only_sparse_overrides(tmp_path: Path) -> None:
    """D4: Saving config writes only config_version=2 and changed keys, not all defaults."""
    default_yaml = Path("config/default.yaml").resolve()
    user_yaml = tmp_path / "user_config.yaml"
    cfg = load_config(default_path=default_yaml, user_path=user_yaml)
    cfg.ui.theme = "light"

    save_user_config(cfg, user_path=user_yaml, default_path=default_yaml)
    saved = yaml.safe_load(user_yaml.read_text(encoding="utf-8"))
    assert saved["config_version"] == 2
    assert saved["ui"] == {"theme": "light"}
    assert "audio" not in saved
    assert "vad" not in saved
    assert "trigger" not in saved
    assert "packs" not in saved


def test_d4_v1_config_migrated_to_v2_with_backup(tmp_path: Path) -> None:
    """D4: Legacy v1 user_config.yaml gets backed up and stripped to sparse v2 overrides."""
    default_yaml = Path("config/default.yaml").resolve()
    user_yaml = tmp_path / "user_config.yaml"
    # Legacy v1 dump copied defaults + one real override (theme: light).
    full_default = yaml.safe_load(default_yaml.read_text(encoding="utf-8"))
    full_default.pop("config_version", None)
    full_default["ui"]["theme"] = "light"
    user_yaml.write_text(
        yaml.safe_dump(full_default, sort_keys=False), encoding="utf-8"
    )

    loaded = load_config(default_path=default_yaml, user_path=user_yaml)
    assert loaded.ui.theme == "light"
    backups = list(tmp_path.glob("user_config.yaml.v1.*.bak"))
    assert len(backups) == 1
    migrated = yaml.safe_load(user_yaml.read_text(encoding="utf-8"))
    assert migrated["config_version"] == 2
    assert migrated["ui"] == {"theme": "light"}
    assert "audio" not in migrated


def test_d4_explicit_profile_choice_not_overridden_on_4gb(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """D4: Explicit profile_choice='normal' survives 4 GB RAM even if auto_low_memory=true."""
    default_yaml = Path("config/default.yaml").resolve()
    user_yaml = tmp_path / "user_config.yaml"
    user_yaml.write_text(
        "config_version: 2\nauto_low_memory: true\nllm:\n  profile_choice: normal\n  active_profile: normal\n",
        encoding="utf-8",
    )
    monkeypatch.setattr(
        psutil,
        "virtual_memory",
        lambda: SimpleNamespace(total=4 * 1024**3, available=int(1.8 * 1024**3)),
    )
    cfg = load_config(default_path=default_yaml, user_path=user_yaml)
    out, auto_triggered, _msg = apply_auto_low_memory(cfg, user_path=user_yaml)
    assert auto_triggered is False
    assert out.low_memory_mode is False
    assert out.llm.active_profile == "normal"
    assert out.llm.profile_choice == "normal"


def test_d4_settings_dialog_auto_does_not_freeze_low_memory_override(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """D4: Changing UI theme in Settings when profile_choice=='auto' keeps profile unpinned."""
    _ensure_qt()
    monkeypatch.setattr("occi.ui.settings_dialog.list_input_devices", lambda: [])
    monkeypatch.setattr("occi.ui.settings_dialog.list_loopback_devices", lambda: [])
    monkeypatch.setattr(
        psutil,
        "virtual_memory",
        lambda: SimpleNamespace(total=4 * 1024**3, available=int(1.8 * 1024**3)),
    )

    default_yaml = Path("config/default.yaml").resolve()
    user_yaml = tmp_path / "user_config.yaml"
    base = load_config(default_path=default_yaml, user_path=user_yaml)
    auto_4gb, _, _ = apply_auto_low_memory(base, user_path=user_yaml)
    assert auto_4gb.low_memory_mode is True
    assert auto_4gb.llm.profile_choice == "auto"

    dlg = SettingsDialog(auto_4gb)
    try:
        dlg._theme_combo.setCurrentIndex(1)  # light
        updated = dlg.build_updated_config()
    finally:
        dlg.close()

    save_user_config(updated, user_path=user_yaml, default_path=default_yaml)
    saved = yaml.safe_load(user_yaml.read_text(encoding="utf-8"))
    assert saved["ui"] == {"theme": "light"}
    assert "low_memory_mode" not in saved
    assert "active_profile" not in saved.get("llm", {})
