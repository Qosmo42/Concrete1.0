"""Unit tests for model manifest generation and SHA-256 verification."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from occi.config import (
    AppConfig,
    AsrConfig,
    AsrModelsConfig,
    LlmConfig,
    LlmProfileConfig,
    VadConfig,
)
from occi.system.model_manifest import verify_manifest
from tools.build_manifest import build_manifest


def test_build_and_verify_manifest_success(tmp_path: Path) -> None:
    """Valid model files pass SHA-256 and size checks."""
    model_file = tmp_path / "models" / "dummy.onnx"
    model_file.parent.mkdir(parents=True)
    model_file.write_bytes(b"silero-dummy-weights")

    build_manifest(app_dir=tmp_path)
    result = verify_manifest(app_dir=tmp_path)

    assert result.ok is True
    assert result.listening_allowed is True
    assert result.verified_count == 1
    assert result.missing_files == []
    assert result.altered_files == []


def test_verify_manifest_rejects_empty_files_list(tmp_path: Path) -> None:
    """Empty manifest disables listening until models are registered."""
    manifest = tmp_path / "models" / "MANIFEST.json"
    manifest.parent.mkdir(parents=True)
    manifest.write_text(json.dumps({"version": 1, "files": []}), encoding="utf-8")

    result = verify_manifest(app_dir=tmp_path)
    assert result.ok is False
    assert result.listening_allowed is False
    assert result.errors


def test_verify_manifest_detects_missing_and_tampered_files(tmp_path: Path) -> None:
    """Missing, resized, or hash-altered files are flagged and block listening."""
    model_a = tmp_path / "models" / "a.bin"
    model_b = tmp_path / "models" / "b.bin"
    model_a.parent.mkdir(parents=True)
    model_a.write_bytes(b"original-a")
    model_b.write_bytes(b"original-b")

    build_manifest(app_dir=tmp_path)

    # Delete model_a and tamper with model_b using same byte length to test SHA-256 check.
    model_a.unlink()
    model_b.write_bytes(b"tampered-b")

    result = verify_manifest(app_dir=tmp_path)
    assert result.ok is False
    assert result.listening_allowed is False
    assert result.missing_files == ["models/a.bin"]
    assert result.altered_files == ["models/b.bin (SHA-256 mismatch)"]


def test_verify_manifest_rejects_path_traversal(tmp_path: Path) -> None:
    """Paths attempting to escape app_dir are rejected."""
    manifest = tmp_path / "models" / "MANIFEST.json"
    manifest.parent.mkdir(parents=True)
    manifest.write_text(
        json.dumps(
            {
                "version": 1,
                "files": [
                    {
                        "path": "../outside.txt",
                        "size": 5,
                        "sha256": "a" * 64,
                    }
                ],
            }
        ),
        encoding="utf-8",
    )

    result = verify_manifest(app_dir=tmp_path)
    assert result.ok is False
    assert result.listening_allowed is False
    assert any("Unsafe path" in err for err in result.errors)


def test_r10_manifest_cache_mtime_size_active_filter_and_full_verify(
    tmp_path: Path, monkeypatch
) -> None:
    """Item 10: Cached unchanged files skip SHA-256; resized or new-mtime tampered files fail; active prefix filters hashing."""
    import os

    import occi.system.model_manifest as mm

    vad = tmp_path / "models" / "silero_vad.onnx"
    active_llm = tmp_path / "models" / "llm" / "active.gguf"
    inactive_llm = tmp_path / "models" / "llm" / "inactive.gguf"
    active_asr = tmp_path / "models" / "vosk-en" / "final.mdl"
    for p, content in (
        (vad, b"vad-bytes-123"),
        (active_llm, b"llm-active-bytes"),
        (inactive_llm, b"llm-inactive-bytes"),
        (active_asr, b"asr-model-bytes"),
    ):
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(content)

    build_manifest(app_dir=tmp_path)
    cache_file = tmp_path / "data" / "manifest_cache.json"
    prefixes = ("models/silero_vad.onnx", "models/llm/active.gguf", "models/vosk-en")

    hash_calls: list[str] = []
    real_hash = mm.compute_sha256

    def _spy_hash(path: Path) -> str:
        hash_calls.append(path.name)
        return real_hash(path)

    monkeypatch.setattr(mm, "compute_sha256", _spy_hash)

    # First launch hashes only the 3 active files, leaving inactive_llm size-checked only.
    res1 = mm.verify_manifest(
        app_dir=tmp_path,
        cache_path=cache_file,
        required_prefixes=prefixes,
    )
    assert res1.ok is True
    assert res1.verified_count == 4
    assert sorted(hash_calls) == ["active.gguf", "final.mdl", "silero_vad.onnx"]

    # Second launch with unchanged size/mtime performs ZERO SHA-256 hashes.
    hash_calls.clear()
    res2 = mm.verify_manifest(
        app_dir=tmp_path,
        cache_path=cache_file,
        required_prefixes=prefixes,
    )
    assert res2.ok is True
    assert res2.verified_count == 4
    assert hash_calls == []

    # full_verify=True forces re-hashing of ALL 4 files including inactive_llm.
    res_full = mm.verify_manifest(
        app_dir=tmp_path,
        cache_path=cache_file,
        required_prefixes=prefixes,
        full_verify=True,
    )
    assert res_full.ok is True
    assert sorted(hash_calls) == [
        "active.gguf",
        "final.mdl",
        "inactive.gguf",
        "silero_vad.onnx",
    ]

    # Changed size on even an inactive file is ALWAYS caught immediately.
    hash_calls.clear()
    inactive_llm.write_bytes(b"wrong-size")
    res_size = mm.verify_manifest(
        app_dir=tmp_path,
        cache_path=cache_file,
        required_prefixes=prefixes,
    )
    assert res_size.ok is False
    assert any("inactive.gguf" in a for a in res_size.altered_files)

    # Restore inactive_llm and tamper active_llm with SAME byte count but newer mtime -> re-hashed and caught!
    inactive_llm.write_bytes(b"llm-inactive-bytes")
    orig_st = active_llm.stat()
    active_llm.write_bytes(b"X" * len(b"llm-active-bytes"))
    os.utime(
        active_llm,
        ns=(orig_st.st_atime_ns, orig_st.st_mtime_ns + 5_000_000_000),
    )
    hash_calls.clear()
    res_mtime = mm.verify_manifest(
        app_dir=tmp_path,
        cache_path=cache_file,
        required_prefixes=prefixes,
    )
    assert res_mtime.ok is False
    assert "active.gguf" in hash_calls
    assert res_mtime.altered_files == ["models/llm/active.gguf (SHA-256 mismatch)"]

    # Restore valid bytes so the hermetic --check-only smoke test exercises a clean manifest.
    active_llm.write_bytes(b"llm-active-bytes")

    # Hermetic smoke-test of app.main(["--check-only"]) pointing to tmp_path.
    import app as occi_app

    cfg = AppConfig(
        vad=VadConfig(model_path="models/silero_vad.onnx"),
        asr=AsrConfig(
            session_language="english",
            models=AsrModelsConfig(
                english="models/vosk-en",
                hindi_hinglish="models/vosk-en",
            ),
        ),
        llm=LlmConfig(
            active_profile="normal",
            profiles={
                "normal": LlmProfileConfig(model_path="models/llm/active.gguf"),
                "low_memory": LlmProfileConfig(model_path="models/llm/active.gguf"),
            },
        ),
    )
    monkeypatch.setattr(occi_app, "get_app_dir", lambda: tmp_path)
    monkeypatch.setattr(occi_app, "get_data_dir", lambda: tmp_path / "data")
    monkeypatch.setattr(occi_app, "load_config", lambda: cfg)
    monkeypatch.setattr(occi_app, "apply_auto_low_memory", lambda c: (c, False, None))
    assert occi_app.main(["--check-only"]) == 0


@pytest.mark.needs_model
def test_real_models_check_only_smoke() -> None:
    """Smoke-test app.main(['--check-only']) against bundled real model files."""
    if not Path("models/silero_vad.onnx").is_file():
        pytest.skip("Real model files not present")
    import app as occi_app

    assert occi_app.main(["--check-only"]) == 0


def test_p36_deferred_hash_at_startup_opens_instantly_and_catches_resize(
    tmp_path: Path, monkeypatch
) -> None:
    """P3.6: defer_changed_hash=True avoids blocking startup on SHA-256 while catching resize."""
    import occi.system.model_manifest as mm

    model = tmp_path / "models" / "llm" / "active.gguf"
    model.parent.mkdir(parents=True, exist_ok=True)
    model.write_bytes(b"active-model-bytes")
    build_manifest(app_dir=tmp_path)
    cache_file = tmp_path / "data" / mm.MANIFEST_CACHE_FILENAME

    hashes: list[str] = []
    real_hash = mm.compute_sha256

    def _spy(path: Path) -> str:
        hashes.append(path.name)
        return real_hash(path)

    monkeypatch.setattr(mm, "compute_sha256", _spy)

    # Cold cache + defer_changed_hash=True performs zero hashes synchronously and locks listening.
    res_deferred = mm.verify_manifest(
        app_dir=tmp_path,
        cache_path=cache_file,
        required_prefixes=("models/llm/active.gguf",),
        defer_changed_hash=True,
    )
    assert res_deferred.ok is True
    assert res_deferred.listening_allowed is False
    assert res_deferred.pending_hash_files == ["models/llm/active.gguf"]
    assert hashes == []

    # Background run hashes once and writes cache; next launch uses fast cache.
    res_bg = mm.verify_manifest(
        app_dir=tmp_path,
        cache_path=cache_file,
        required_prefixes=("models/llm/active.gguf",),
        defer_changed_hash=False,
    )
    assert res_bg.ok is True
    assert res_bg.listening_allowed is True
    assert hashes == ["active.gguf"]

    hashes.clear()
    res_warm = mm.verify_manifest(
        app_dir=tmp_path,
        cache_path=cache_file,
        required_prefixes=("models/llm/active.gguf",),
        defer_changed_hash=True,
    )
    assert res_warm.ok is True
    assert res_warm.listening_allowed is True
    assert res_warm.pending_hash_files == []
    assert hashes == []

    # Size mismatch still fails immediately even with defer_changed_hash=True.
    model.write_bytes(b"bad-size")
    res_bad = mm.verify_manifest(
        app_dir=tmp_path,
        cache_path=cache_file,
        required_prefixes=("models/llm/active.gguf",),
        defer_changed_hash=True,
    )
    assert res_bad.ok is False
    assert res_bad.listening_allowed is False
    assert any("active.gguf" in x for x in res_bad.altered_files)


def test_repo_manifest_entries_have_permissive_licenses() -> None:
    """Every entry in tracked models/MANIFEST.json records an allowed OSS licence."""
    from tools.build_manifest import ALLOWED_MODEL_LICENSES

    manifest_path = Path("models/MANIFEST.json")
    data = json.loads(manifest_path.read_text(encoding="utf-8"))
    files = data.get("files", [])
    assert files
    for item in files:
        assert item.get("license") in ALLOWED_MODEL_LICENSES, item
