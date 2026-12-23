"""Verification tests for M8 packaging artifacts, Inno Setup script, THIRD_PARTY.md, and docs."""

from __future__ import annotations

from pathlib import Path


def test_occi_spec_bundles_data_and_excludes_forbidden_frameworks() -> None:
    """occi.spec bundles required data folders and excludes WebEngine/PyTorch/Transformers."""
    spec_text = Path("occi.spec").read_text(encoding="utf-8")
    for folder in (
        '"models"',
        '"packs"',
        '"prompts"',
        '"config"',
        '"licenses"',
        '"LICENSE"',
    ):
        assert folder in spec_text
    for pkg in ('"vosk"', '"llama_cpp"', '"onnxruntime"'):
        assert pkg in spec_text
    for excluded in (
        "QtWebEngineWidgets",
        "torch",
        "tensorflow",
        "transformers",
        "dev_fetch_models",
    ):
        assert excluded in spec_text
    assert "vcruntime140.dll" in spec_text


def test_license_and_every_requirements_package_has_licence_file() -> None:
    """P1.3: Root LICENSE exists and every runtime package in requirements.txt has a non-empty file in licenses/."""
    root_license = Path("LICENSE")
    assert root_license.is_file()
    assert "Copyright" in root_license.read_text(encoding="utf-8")

    lic_dir = Path("licenses")
    assert lic_dir.is_dir()
    existing = {p.stem.lower(): p for p in lic_dir.iterdir() if p.is_file()}

    for required_lic in (
        "LGPL-3.0",
        "LGPL-2.1",
        "Apache-2.0",
        "MIT",
        "BSD-3-Clause",
        "PSF-2.0",
        "Silero-VAD",
        "Qwen3",
        "Vosk-Models",
    ):
        assert required_lic.lower() in existing, f"Missing {required_lic}.txt"
        assert existing[required_lic.lower()].stat().st_size > 100

    # Check every top-level requirement in requirements.txt (handles both plain and hash-pinned lines).
    reqs = Path("requirements.txt").read_text(encoding="utf-8").splitlines()
    checked_pkgs: list[str] = []
    for raw in reqs:
        line = raw.strip()
        if (
            not line
            or line.startswith("#")
            or line.startswith("-")
            or line.startswith("--")
        ):
            continue
        pkg_name = line.split("==", 1)[0].split(">=", 1)[0].split(";", 1)[0].strip()
        if not pkg_name:
            continue
        checked_pkgs.append(pkg_name)
        assert (
            pkg_name.lower() in existing
        ), f"Missing licence file for runtime package: {pkg_name}"
        assert existing[pkg_name.lower()].stat().st_size > 50
    assert len(checked_pkgs) >= 11


def test_inno_setup_script_has_program_files_shortcuts_and_firewall_rule() -> None:
    """installer/occi.iss installs to Program Files, adds shortcuts, and manages firewall rules."""
    iss = Path("installer/occi.iss").read_text(encoding="utf-8")
    assert "{autopf}\\{#MyAppShortName}" in iss
    assert "{group}\\{#MyAppShortName}" in iss
    assert "{commondesktop}\\{#MyAppShortName}" in iss
    assert "dir=out action=block" in iss
    assert "[UninstallRun]" in iss
    assert "firewall delete rule" in iss


def test_third_party_md_lists_all_dependencies_and_commercial_flags() -> None:
    """THIRD_PARTY.md documents all packages, models, and commercial/copyleft licence flags."""
    doc = Path("THIRD_PARTY.md").read_text(encoding="utf-8")
    for pkg in (
        "PyAudioWPatch",
        "numpy",
        "soxr",
        "onnxruntime",
        "vosk",
        "llama-cpp-python",
        "pywin32",
        "PySide6",
        "PyYAML",
        "pydantic",
        "psutil",
        "pytest",
        "jiwer",
        "black",
        "ruff",
        "pyinstaller",
        "Silero VAD",
        "Qwen3-1.7B",
        "Llama-3.2-1B-Instruct",
    ):
        assert pkg in doc
    assert "LGPL" in doc
    assert "Llama 3.2 Community License" in doc


def test_readme_contains_air_gap_acceptance_guide() -> None:
    """README.md includes the air-gapped target machine acceptance test steps."""
    readme = Path("README.md").read_text(encoding="utf-8")
    assert "Air-Gapped Acceptance Test" in readme
    assert "Resource Monitor" in readme
    assert "USB" in readme
    assert "OCCI Offline Outbound Block" in readme
