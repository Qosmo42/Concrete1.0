"""Self-update: install detection, verified download, swap, rollback and notices."""
from __future__ import annotations

import hashlib
import io
import json
import subprocess
import sys
import zipfile
from pathlib import Path

import pytest

from vagaxcore.core import _finish_update, updater


def _checkout(root: Path, version: str = "0.3.2", *, git: bool = False) -> Path:
    package = root / "src" / "vagaxcore"
    package.mkdir(parents=True)
    (package / "__init__.py").write_text(f'__version__ = "{version}"\n', encoding="utf-8")
    (root / "pyproject.toml").write_text(f'[project]\nname = "vagaxcore"\nversion = "{version}"\n', encoding="utf-8")
    (root / "packs").mkdir()
    (root / "packs" / "tech-br.yml").write_text(f"name: tech-br # {version}\n", encoding="utf-8")
    if git:
        (root / ".git").mkdir()
    return package


def _release_zip(version: str = "0.4.0", *, extra: dict[str, str] | None = None) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("vagaxcore/pyproject.toml", f'[project]\nname = "vagaxcore"\nversion = "{version}"\n')
        archive.writestr("vagaxcore/src/vagaxcore/__init__.py", f'__version__ = "{version}"\n')
        archive.writestr("vagaxcore/packs/tech-br.yml", f"name: tech-br # {version}\n")
        for name, content in (extra or {}).items():
            archive.writestr(name, content)
    return buffer.getvalue()


def _release(payload: bytes, version: str = "0.4.0", *, digest: str | None = None, name: str = "vagaxcore.zip") -> dict:
    return {
        "version": version,
        "assets": {
            name: {
                "url": f"https://github.com/Taresu/vagaxcore/releases/download/v{version}/{name}",
                "sha256": digest or hashlib.sha256(payload).hexdigest(),
            }
        },
    }


@pytest.mark.parametrize(("git", "kind"), [(False, "zip"), (True, "git")])
def test_detects_source_installs(tmp_path: Path, git: bool, kind: str) -> None:
    package = _checkout(tmp_path / "app", git=git)
    install = updater.detect_install(package, in_container=False)
    assert (install.kind, install.root) == (kind, tmp_path / "app")
    assert install.can_apply


@pytest.fixture(autouse=True)
def _installed_version(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(updater, "__version__", "0.3.2")


def test_detects_package_and_docker(tmp_path: Path) -> None:
    package = tmp_path / "site-packages" / "vagaxcore"
    package.mkdir(parents=True)
    assert updater.detect_install(package, in_container=False).kind == "package"
    docker = updater.detect_install(package, in_container=True)
    assert docker.kind == "docker"
    assert not docker.can_apply
    assert "docker compose" in docker.command


def test_only_git_installs_are_told_to_use_git(tmp_path: Path) -> None:
    zipped = updater.detect_install(_checkout(tmp_path / "z"), in_container=False)
    cloned = updater.detect_install(_checkout(tmp_path / "g", git=True), in_container=False)
    assert "git" not in zipped.command
    assert "vxcore update" in zipped.command
    assert "vxcore update" in cloned.command


def test_zip_update_replaces_the_program_and_keeps_user_files(tmp_path: Path) -> None:
    root = tmp_path / "app"
    package = _checkout(root)
    data = root / "data"
    (data / "cache").mkdir(parents=True)
    (data / "applications.json").write_text('{"a": 1}', encoding="utf-8")
    (root / ".env").write_text("CHAVE=1\n", encoding="utf-8")
    (root / "packs" / "meu-pack.yml").write_text("name: meu-pack\n", encoding="utf-8")
    payload = _release_zip()
    job = updater.prepare_update(
        data,
        install=updater.detect_install(package, in_container=False),
        release=_release(payload),
        download=lambda _url: payload,
    )
    assert (package / "__init__.py").read_text(encoding="utf-8") == '__version__ = "0.3.2"\n'

    job["commands"] = job["undo"] = [[sys.executable, "-c", "pass"]]  # Never touch the environment running the tests.
    job["check"] = [sys.executable, "-c", "pass"]
    result = _finish_update.finish(job)

    assert result["ok"] is True
    assert '"0.4.0"' in (package / "__init__.py").read_text(encoding="utf-8")
    assert "0.4.0" in (root / "packs" / "tech-br.yml").read_text(encoding="utf-8")
    assert (root / "packs" / "meu-pack.yml").exists()
    assert (root / ".env").read_text(encoding="utf-8") == "CHAVE=1\n"
    assert (data / "applications.json").read_text(encoding="utf-8") == '{"a": 1}'
    assert updater.last_result(data)["version"] == "0.4.0"


def test_failed_check_restores_the_previous_version(tmp_path: Path) -> None:
    root = tmp_path / "app"
    package = _checkout(root)
    payload = _release_zip(extra={"vagaxcore/novo.txt": "novo"})
    job = updater.prepare_update(
        root / "data",
        install=updater.detect_install(package, in_container=False),
        release=_release(payload),
        download=lambda _url: payload,
    )
    job["commands"] = job["undo"] = [[sys.executable, "-c", "pass"]]  # Never touch the environment running the tests.
    job["check"] = [sys.executable, "-c", "raise SystemExit(3)"]
    result = _finish_update.finish(job)

    assert result["ok"] is False
    assert result["restored"] is True
    assert (package / "__init__.py").read_text(encoding="utf-8") == '__version__ = "0.3.2"\n'
    assert not (root / "novo.txt").exists()


def test_data_backup_is_created_and_limited(tmp_path: Path) -> None:
    data = tmp_path / "data"
    (data / "cache").mkdir(parents=True)
    (data / "cache" / "grande.json").write_text("x", encoding="utf-8")
    (data / "config.yml").write_text("pack: tech-br\n", encoding="utf-8")
    paths = [updater.backup_data(data, label=f"v{i}") for i in range(5)]
    with zipfile.ZipFile(paths[-1]) as archive:
        assert archive.namelist() == ["config.yml"]
    assert len(list((data / "backups").glob("*.zip"))) == 3
    assert paths[-1].exists()


def test_rejects_a_download_that_does_not_match_its_checksum(tmp_path: Path) -> None:
    package = _checkout(tmp_path / "app")
    payload = _release_zip()
    with pytest.raises(updater.UpdateError):
        updater.prepare_update(
            tmp_path / "app" / "data",
            install=updater.detect_install(package, in_container=False),
            release=_release(payload, digest="0" * 64),
            download=lambda _url: payload,
        )


@pytest.mark.parametrize("name", ["../fora.txt", "/abs.txt", "vagaxcore/../../fora.txt", "C:/fora.txt", "vagaxcore\\..\\..\\fora.txt"])
def test_rejects_unsafe_archive_paths(tmp_path: Path, name: str) -> None:
    package = _checkout(tmp_path / "app")
    payload = _release_zip(extra={name: "x"})
    with pytest.raises(updater.UpdateError):
        updater.prepare_update(
            tmp_path / "app" / "data",
            install=updater.detect_install(package, in_container=False),
            release=_release(payload),
            download=lambda _url: payload,
        )
    assert not (tmp_path / "fora.txt").exists()


def test_rejects_an_archive_of_another_version(tmp_path: Path) -> None:
    package = _checkout(tmp_path / "app")
    payload = _release_zip("0.3.9")
    with pytest.raises(updater.UpdateError):
        updater.prepare_update(
            tmp_path / "app" / "data",
            install=updater.detect_install(package, in_container=False),
            release=_release(payload),
            download=lambda _url: payload,
        )


@pytest.mark.parametrize(
    "url",
    ["http://github.com/Taresu/vagaxcore/releases/x", "https://evil.example/vagaxcore.zip", "https://github.com.evil.example/x"],
)
def test_download_refuses_other_hosts(url: str) -> None:
    with pytest.raises(updater.UpdateError):
        updater.download_asset(url)


def test_release_without_files_explains_the_manual_path(tmp_path: Path) -> None:
    package = _checkout(tmp_path / "app")
    with pytest.raises(updater.UpdateError, match="vagaxcore.thales-salata.dev"):
        updater.prepare_update(
            tmp_path / "app" / "data",
            install=updater.detect_install(package, in_container=False),
            release={"version": "0.4.0", "assets": {}},
        )


def test_parses_release_assets_and_digests() -> None:
    release = updater.parse_release(
        {
            "tag_name": "v0.4.0",
            "assets": [
                {"name": "vagaxcore.zip", "browser_download_url": "https://github.com/a.zip", "digest": "sha256:" + "a" * 64},
                {"name": "sem-digest.whl", "browser_download_url": "https://github.com/b.whl"},
            ],
        }
    )
    assert release == {"version": "0.4.0", "assets": {"vagaxcore.zip": {"url": "https://github.com/a.zip", "sha256": "a" * 64}}}


def test_git_update_refuses_local_changes(tmp_path: Path) -> None:
    def git(*args: str) -> None:
        subprocess.run(  # noqa: S603
            ["git", "-c", "user.name=t", "-c", "user.email=t@example.com", *args],  # noqa: S607
            cwd=tmp_path / "app", check=True, capture_output=True,
        )

    package = _checkout(tmp_path / "app")
    git("init", "-b", "main")
    git("add", ".")
    git("commit", "-m", "x")
    (tmp_path / "app" / "pyproject.toml").write_text("mudou", encoding="utf-8")
    with pytest.raises(updater.UpdateError, match="alterações"):
        updater.prepare_update(
            tmp_path / "app" / "data",
            install=updater.detect_install(package, in_container=False),
            release={"version": "0.4.0", "assets": {}},
        )


def test_finish_script_runs_standalone(tmp_path: Path) -> None:
    result_path = tmp_path / "result.json"
    job_path = tmp_path / "job.json"
    job = {
        "kind": "package", "version": "0.4.0", "previous_version": "0.3.2", "result": str(result_path),
        "commands": [[sys.executable, "-c", "pass"]], "check": [sys.executable, "-c", "pass"],
    }
    job_path.write_text(json.dumps(job), encoding="utf-8")
    script = Path(_finish_update.__file__)
    proc = subprocess.run([sys.executable, "-I", str(script), str(job_path)], check=False)  # noqa: S603
    assert proc.returncode == 0
    assert json.loads(result_path.read_text(encoding="utf-8"))["ok"] is True
