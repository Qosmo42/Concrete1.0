from __future__ import annotations

from pathlib import Path

import pytest

from app.portable.paths import DIRECTORY_LAYOUT, PortablePaths, resolve_relative


def test_portable_layout_uses_relative_separated_directories(tmp_path: Path) -> None:
    paths = PortablePaths(tmp_path / "mount")
    paths.ensure_layout()
    assert all(paths.resolve(relative).is_dir() for relative in DIRECTORY_LAYOUT)
    assert paths.audio_root.is_relative_to(paths.data_root)
    assert not paths.audio_root.is_relative_to(paths.product_root / "app")


@pytest.mark.parametrize(
    "value",
    [
        "../escape",
        "app/../escape",
        "/absolute/path",
        r"C:\fixed-drive",
        r"app\windows-separator",
        "./app/server",
    ],
)
def test_portable_path_resolution_rejects_traversal_and_absolute_paths(
    tmp_path: Path,
    value: str,
) -> None:
    with pytest.raises(ValueError):
        resolve_relative(tmp_path, value)
