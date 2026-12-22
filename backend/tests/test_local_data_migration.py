from __future__ import annotations

from pathlib import Path

import pytest

from app.portable.migration import migrate_local_data, sha256_file
from app.portable.paths import PortablePaths


def test_local_data_migration_dry_run_copy_and_idempotent_resume(tmp_path: Path) -> None:
    source = tmp_path / "computer-test-data"
    source.mkdir()
    (source / "meeting-a.wav").write_bytes(b"test-audio-a")
    nested = source / "nested"
    nested.mkdir()
    (nested / "meeting-b.wav").write_bytes(b"test-audio-b")
    paths = PortablePaths(tmp_path / "usb")
    paths.ensure_layout()

    dry_run = migrate_local_data(
        source=source,
        paths=paths,
        dry_run=True,
        confirmed_test_data_only=True,
    )
    assert dry_run.copied_file_count == 2
    assert not (paths.audio_root / "meeting-a.wav").exists()

    copied = migrate_local_data(
        source=source,
        paths=paths,
        dry_run=False,
        confirmed_test_data_only=True,
    )
    assert copied.copied_file_count == 2
    assert sha256_file(paths.audio_root / "meeting-a.wav") == sha256_file(
        source / "meeting-a.wav"
    )
    assert (source / "meeting-a.wav").exists()

    replay = migrate_local_data(
        source=source,
        paths=paths,
        dry_run=False,
        confirmed_test_data_only=True,
    )
    assert replay.copied_file_count == 0
    assert replay.unchanged_file_count == 2


def test_local_data_migration_refuses_different_same_name_and_traversal(
    tmp_path: Path,
) -> None:
    source = tmp_path / "source"
    source.mkdir()
    (source / "same.wav").write_bytes(b"source")
    paths = PortablePaths(tmp_path / "usb")
    paths.ensure_layout()
    (paths.audio_root / "same.wav").write_bytes(b"different")

    with pytest.raises(FileExistsError):
        migrate_local_data(
            source=source,
            paths=paths,
            dry_run=False,
            confirmed_test_data_only=True,
        )
    with pytest.raises(ValueError):
        migrate_local_data(
            source=source,
            paths=paths,
            destination="vault/../escape",
            dry_run=True,
            confirmed_test_data_only=True,
        )
    with pytest.raises(ValueError, match="confirmation"):
        migrate_local_data(
            source=source,
            paths=paths,
            dry_run=True,
            confirmed_test_data_only=False,
        )
