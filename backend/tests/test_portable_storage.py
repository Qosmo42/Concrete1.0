from __future__ import annotations

from pathlib import Path

from app.core.config import Settings
from app.portable.paths import PortablePaths


def test_verified_storage_roots_are_separated_and_device_bound(tmp_path: Path) -> None:
    paths = PortablePaths(tmp_path / "usb")
    paths.ensure_layout()
    settings = Settings(
        _env_file=None,
        environment="test",
        database_url="sqlite+aiosqlite:///:memory:",
        vector_dimensions=8,
    )
    settings.audio_storage_root = paths.audio_root
    settings.audio_temp_root = paths.temp_root
    settings.vault_storage_root = paths.data_root

    assert settings.audio_storage_root.is_relative_to(paths.data_root)
    assert settings.audio_temp_root.is_relative_to(paths.data_root)
    assert settings.audio_storage_root.anchor == settings.audio_temp_root.anchor
    assert paths.state_root.is_relative_to(paths.data_root)
    assert paths.backups_root.is_relative_to(paths.data_root)
    assert paths.logs_root.is_relative_to(paths.product_root / "runtime")
