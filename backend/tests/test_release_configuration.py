from __future__ import annotations

import json
import re
import tomllib
from pathlib import Path

import pytest
from pydantic import ValidationError

from app.core.config import Settings
from app.main import create_app
from app.release import APP_VERSION, BUILD_NUMBER, MIGRATION_REVISION


def _formal_settings(tmp_path: Path, **overrides: object) -> dict[str, object]:
    values: dict[str, object] = {
        "_env_file": None,
        "app_version": APP_VERSION,
        "build_sha": BUILD_NUMBER,
        "environment": "production",
        "runtime_mode": "usb_license",
        "vault_storage_mode": "usb",
        "database_url": "postgresql+psycopg://release:placeholder@127.0.0.1/release",
        "usb_license_public_key_path": tmp_path / "device-public.pem",
        "app_manifest_public_key_path": tmp_path / "manifest-public.pem",
        "secret_provider": "windows",
        "windows_secret_store_path": tmp_path / "protected-secrets.bin",
        "asr_provider": "disabled",
        "model_provider": "disabled",
        "tts_provider": "disabled",
    }
    values.update(overrides)
    return values


def test_release_versions_and_build_number_are_unified() -> None:
    root = Path(__file__).resolve().parents[2]
    metadata = json.loads((root / "release" / "version.json").read_text(encoding="utf-8"))
    package_list = json.loads(
        (root / "release" / "d15-package-files.json").read_text(encoding="utf-8")
    )
    backend = tomllib.loads((root / "backend" / "pyproject.toml").read_text(encoding="utf-8"))
    client = json.loads((root / "client" / "package.json").read_text(encoding="utf-8"))
    tauri = json.loads((root / "src-tauri" / "tauri.conf.json").read_text(encoding="utf-8"))
    cargo = tomllib.loads((root / "src-tauri" / "Cargo.toml").read_text(encoding="utf-8"))

    assert metadata == {
        "app_version": APP_VERSION,
        "build_number": BUILD_NUMBER,
        "migration_revision": MIGRATION_REVISION,
    }
    assert package_list["app_version"] == APP_VERSION
    assert package_list["build_number"] == BUILD_NUMBER
    assert package_list["migration_revision"] == MIGRATION_REVISION
    assert {
        backend["project"]["version"],
        client["version"],
        tauri["version"],
        cargo["package"]["version"],
    } == {APP_VERSION}


def test_formal_release_configuration_red_lines(tmp_path: Path) -> None:
    (tmp_path / "device-public.pem").write_bytes(b"release-device-public-key")
    (tmp_path / "manifest-public.pem").write_bytes(b"release-manifest-public-key")
    accepted = Settings(**_formal_settings(tmp_path))
    assert accepted.runtime_mode == "usb_license"

    for override in (
        {"runtime_mode": "dev_local"},
        {"secret_provider": "test"},
        {"tts_provider": "test"},
        {"asr_provider": "test_asr"},
        {"build_sha": "different-build"},
        {"usb_license_public_key_path": None},
        {"app_manifest_public_key_path": None},
        {"app_manifest_public_key_path": tmp_path / "missing-public.pem"},
    ):
        with pytest.raises(ValidationError):
            Settings(**_formal_settings(tmp_path, **override))


def test_formal_release_does_not_register_dev_local_routes(tmp_path: Path) -> None:
    (tmp_path / "device-public.pem").write_bytes(b"release-device-public-key")
    (tmp_path / "manifest-public.pem").write_bytes(b"release-manifest-public-key")
    application = create_app(settings=Settings(**_formal_settings(tmp_path)))
    paths = set(application.openapi()["paths"])

    assert not any(path.startswith("/api/v1/dev/") for path in paths)
    assert "/health" in paths
    assert "/api/v1/diagnostics" in paths


def test_production_example_contains_only_safe_placeholders() -> None:
    root = Path(__file__).resolve().parents[2]
    content = (root / "backend" / ".env.production.example").read_text(encoding="utf-8")
    forbidden = re.compile(
        r"(?im)^\s*(?:ASR_API_KEY|ASR_API_SECRET|MODEL_API_KEY|MIMO_API_KEY|"
        r"EMBEDDING_API_KEY|TTS_API_KEY|"
        r"ASR_URL_SIGNING_SECRET)[ \t]*=[ \t]*([^\s#]+)"
    )
    assert forbidden.search(content) is None
    assert "RUNTIME_MODE=usb_license" in content
    assert "SECRET_PROVIDER=windows" in content
    assert "dev_local" not in content
    assert "TTS_PROVIDER=test" not in content
    assert "SIMULATED" not in content.upper()


def test_d15_manifest_separates_immutable_programs_from_mutable_data() -> None:
    root = Path(__file__).resolve().parents[2]
    package_list = json.loads(
        (root / "release" / "d15-package-files.json").read_text(encoding="utf-8")
    )
    assert all(path.startswith("app/") for path in package_list["required_patterns"])
    assert all(
        path.startswith(("vault/", "runtime/")) for path in package_list["mutable_directories"]
    )
    assert not set(package_list["required_patterns"]) & set(package_list["mutable_directories"])


def test_portable_start_script_supports_windows_powershell_51() -> None:
    root = Path(__file__).resolve().parents[2]
    content = (root / "backend" / "scripts" / "start-portable.ps1").read_text(
        encoding="utf-8"
    )

    assert "-Encoding utf8NoBOM" not in content
    assert "[IO.File]::WriteAllText" in content
    assert "System.Text.UTF8Encoding($false)" in content
