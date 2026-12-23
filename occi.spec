# -*- mode: python ; coding: utf-8 -*-
"""PyInstaller one-folder build specification for OCCI (Offline Conversation Copilot)."""

from pathlib import Path
import tomllib
from PyInstaller.utils.hooks import collect_all

ROOT_DIR = Path(SPECPATH).resolve()
APP_VERSION = tomllib.loads((ROOT_DIR / "pyproject.toml").read_text(encoding="utf-8"))["project"]["version"]

datas = [
    (str(ROOT_DIR / "models"), "models"),
    (str(ROOT_DIR / "packs"), "packs"),
    (str(ROOT_DIR / "prompts"), "prompts"),
    (str(ROOT_DIR / "config"), "config"),
    (str(ROOT_DIR / "licenses"), "licenses"),
    (str(ROOT_DIR / "LICENSE"), "."),
    (str(ROOT_DIR / "THIRD_PARTY.md"), "."),
    (str(ROOT_DIR / "pyproject.toml"), "."),
]
binaries = []
hiddenimports = [
    "win32crypt",
    "pywintypes",
    "pyaudiowpatch",
    "soxr",
    "psutil",
    "yaml",
    "pydantic",
]

for pkg in ("vosk", "llama_cpp", "onnxruntime"):
    pkg_datas, pkg_bins, pkg_hidden = collect_all(pkg)
    datas.extend(pkg_datas)
    binaries.extend(pkg_bins)
    hiddenimports.extend(pkg_hidden)

# Bundle MSVC runtime DLLs so clean offline Windows machines need no VC++ download.
_SYS32 = Path(r"C:\Windows\System32")
for _dll_name in (
    "vcruntime140.dll",
    "vcruntime140_1.dll",
    "vcruntime140_threads.dll",
    "msvcp140.dll",
    "msvcp140_1.dll",
    "msvcp140_2.dll",
    "msvcp140_atomic_wait.dll",
    "msvcp140_codecvt_ids.dll",
    "concrt140.dll",
):
    _dll_path = _SYS32 / _dll_name
    if _dll_path.is_file():
        binaries.append((str(_dll_path), "."))

excludes = [
    "PySide6.QtWebEngineCore",
    "PySide6.QtWebEngineWidgets",
    "PySide6.QtWebEngineQuick",
    "PySide6.QtPdf",
    "PySide6.QtPdfWidgets",
    "PySide6.Qt3DCore",
    "PySide6.Qt3DRender",
    "PySide6.QtQuick",
    "PySide6.QtQml",
    "torch",
    "tensorflow",
    "transformers",
    "tkinter",
    "matplotlib",
    "tools.dev_fetch_models",
    "dev_fetch_models",
    "tools.asr_eval",
    "asr_eval",
    "tools",
    "tests",
    "pytest",
    "coverage",
    "mypy",
    "ruff",
    "black",
    "bandit",
    "pip_audit",
    "radon",
]

a = Analysis(
    [str(ROOT_DIR / "app.py")],
    pathex=[str(ROOT_DIR)],
    binaries=binaries,
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=excludes,
    noarchive=False,
    optimize=0,
)

pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name="OCCI",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=False,
    disable_windowed_traceback=False,
)

coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=False,
    name="OCCI",
)
