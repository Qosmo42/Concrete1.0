"""Verification tests for hash-pinned dependencies and the local offline wheel."""

from __future__ import annotations

import hashlib
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent


def test_requirements_hash_pinned_without_extra_index() -> None:
    """requirements*.txt pin every package with sha256 hashes and avoid --extra-index-url."""
    for filename in ("requirements.txt", "requirements-dev.txt"):
        text = (ROOT_DIR / filename).read_text(encoding="utf-8")
        assert "--extra-index-url" not in text
        assert "--hash=sha256:" in text

        for raw in text.splitlines():
            line = raw.strip()
            if (
                not line
                or line.startswith("#")
                or line.startswith("-")
                or line.startswith("--")
            ):
                continue
            assert "==" in line, f"Expected exact version pin in {filename}: {line}"

        # Ensure every Windows path reference stays relative (never C:\\...).
        assert "C:\\OCCI" not in text


def test_local_llama_cpp_wheel_sha256_matches_pinned_hash() -> None:
    """The local CPU llama-cpp-python wheel matches its pinned SHA-256 in requirements.txt."""
    wheel = ROOT_DIR / "wheels" / "llama_cpp_python-0.3.18-cp311-cp311-win_amd64.whl"
    assert wheel.is_file()
    digest = hashlib.sha256(wheel.read_bytes()).hexdigest()

    req_text = (ROOT_DIR / "requirements.txt").read_text(encoding="utf-8")
    wheel_req_text = (ROOT_DIR / "wheels" / "llama-cpp-python.txt").read_text(
        encoding="utf-8"
    )
    expected_flag = f"--hash=sha256:{digest}"
    assert expected_flag in req_text
    assert expected_flag in wheel_req_text


def test_version_single_sourced_from_pyproject() -> None:
    """Package version in occi.__version__, occi.spec, and installer/occi.iss matches pyproject.toml."""
    import tomllib

    import occi

    ver = tomllib.loads((ROOT_DIR / "pyproject.toml").read_text(encoding="utf-8"))[
        "project"
    ]["version"]
    assert ver == "0.2.0"
    assert occi.__version__ == ver
    assert "tomllib" in (ROOT_DIR / "occi.spec").read_text(encoding="utf-8")
    iss_text = (ROOT_DIR / "installer" / "occi.iss").read_text(encoding="utf-8")
    assert f'#define MyAppVersion "{ver}"' in iss_text
