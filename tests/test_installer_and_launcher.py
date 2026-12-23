"""Tests for the portable installer script, terminal-free launcher, and custom app icon."""

from __future__ import annotations

import json
import re
import subprocess
from pathlib import Path

import pytest
from PIL import Image

from audioflow.config import AppConfig, get_project_root
from audioflow.gui import AudioFlowApp, _resolve_app_icon_path
from audioflow.session_manager import SessionManager
from audioflow.transcriber import OfflineTranscriber

_HARDCODED_PATH_OR_SECRET_RE = re.compile(
    r"C:\\Users\\[^%<]|C:/Users/[^%<]|gho_|ghp_|github_pat_|BEGIN .*PRIVATE KEY",
    re.IGNORECASE,
)


def _read_shortcut(lnk_path: Path) -> dict[str, str]:
    ps_script = (
        "$sh = New-Object -ComObject WScript.Shell; "
        f"$sc = $sh.CreateShortcut('{lnk_path}'); "
        "[PSCustomObject]@{"
        "TargetPath=$sc.TargetPath;"
        "Arguments=$sc.Arguments;"
        "WorkingDirectory=$sc.WorkingDirectory;"
        "IconLocation=$sc.IconLocation"
        "} | ConvertTo-Json -Compress"
    )
    out = subprocess.check_output(
        ["powershell", "-NoProfile", "-Command", ps_script],
        text=True,
    )
    return dict(json.loads(out))


def test_app_icon_assets_are_valid() -> None:
    root = get_project_root()
    png_path = root / "assets" / "audioflow.png"
    ico_path = root / "assets" / "audioflow.ico"

    assert png_path.is_file()
    assert ico_path.is_file()
    assert _resolve_app_icon_path() == ico_path

    with Image.open(png_path) as png:
        assert png.size == (256, 256)
        assert png.mode == "RGBA"

    with Image.open(ico_path) as ico:
        assert ico.format == "ICO"
        sizes = ico.info.get("sizes") or set()
        assert (16, 16) in sizes
        assert (32, 32) in sizes
        assert (256, 256) in sizes


def test_launcher_pyw_has_no_hardcoded_paths_and_runs_help() -> None:
    root = get_project_root()
    launcher = root / "Launch-AudioFlow.pyw"
    python_exe = root / ".venv" / "Scripts" / "python.exe"

    assert launcher.is_file()
    source = launcher.read_text(encoding="utf-8")
    assert _HARDCODED_PATH_OR_SECRET_RE.search(source) is None

    env = {"SYSTEMROOT": "C:\\Windows", "PATH": "", "PYTHONIOENCODING": "utf-8"}
    proc = subprocess.run(
        [str(python_exe), str(launcher), "--help"],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        cwd=str(root),
        env=env,
        timeout=20,
        check=False,
    )
    assert proc.returncode == 0
    assert "audioflow" in proc.stdout.lower()


def test_installer_script_has_no_hardcoded_paths_or_corporate_refs() -> None:
    root = get_project_root()
    installer = root / "Install-AudioFlow.ps1"
    assert installer.is_file()
    content = installer.read_text(encoding="utf-8")
    assert _HARDCODED_PATH_OR_SECRET_RE.search(content) is None
    assert "$PSScriptRoot" in content
    assert "GetFolderPath('Desktop')" in content
    assert "pythonw.exe" in content


def test_installer_creates_and_updates_shortcut_idempotently(tmp_path: Path) -> None:
    root = get_project_root()
    installer = root / "Install-AudioFlow.ps1"
    shortcut_dir = tmp_path / "Desktop"
    expected_lnk = shortcut_dir / "AudioFlow.lnk"
    expected_pythonw = root / ".venv" / "Scripts" / "pythonw.exe"
    expected_launcher = root / "Launch-AudioFlow.pyw"
    expected_icon = root / "assets" / "audioflow.ico"

    cmd = [
        "powershell",
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        str(installer),
        "-SkipDependencies",
        "-InstallDir",
        str(root),
        "-ShortcutDir",
        str(shortcut_dir),
    ]

    first = subprocess.run(cmd, capture_output=True, text=True, timeout=30, check=False)
    assert first.returncode == 0, first.stderr or first.stdout
    assert expected_lnk.is_file()

    props_first = _read_shortcut(expected_lnk)
    assert Path(props_first["TargetPath"]).resolve() == expected_pythonw.resolve()
    assert str(expected_launcher.resolve()) in props_first["Arguments"]
    assert Path(props_first["WorkingDirectory"]).resolve() == root.resolve()
    assert props_first["IconLocation"].lower() == f"{expected_icon.resolve()},0".lower()

    # Re-running must be idempotent and leave exactly one shortcut with identical properties.
    second = subprocess.run(cmd, capture_output=True, text=True, timeout=30, check=False)
    assert second.returncode == 0, second.stderr or second.stdout
    lnks = list(shortcut_dir.glob("*.lnk"))
    assert len(lnks) == 1
    assert _read_shortcut(expected_lnk) == props_first


def test_gui_initializes_with_custom_icon_and_survives_missing_icon(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    cfg = AppConfig(storage_dir=str(tmp_path / "sessions"))
    cfg.wispr_mcp.enabled = False
    cfg.meeting_detection.enabled = False

    # 1. Normal startup with bundled custom icon
    mgr1 = SessionManager(
        cfg,
        transcriber=OfflineTranscriber(cfg, model_factory=lambda *a, **kw: None),
    )
    app1 = AudioFlowApp(config=cfg, session_manager=mgr1, enable_tray=False)
    app1.withdraw()
    try:
        assert app1.title() == "AudioFlow"
    finally:
        app1._on_close()

    # 2. Startup when icon file resolver returns None
    monkeypatch.setattr("audioflow.gui._resolve_app_icon_path", lambda: None)
    mgr2 = SessionManager(
        cfg,
        transcriber=OfflineTranscriber(cfg, model_factory=lambda *a, **kw: None),
    )
    app2 = AudioFlowApp(config=cfg, session_manager=mgr2, enable_tray=False)
    app2.withdraw()
    try:
        assert app2.title() == "AudioFlow"
    finally:
        app2._on_close()
