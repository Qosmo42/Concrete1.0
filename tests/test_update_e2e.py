"""Real updates of real installs (uv, virtual environments and the local server).

Slow and needs the network, so it only runs with VAGAXCORE_E2E=1 (CI runs it on every system).
"""
from __future__ import annotations

import hashlib
import http.client
import importlib.util
import json
import os
import shutil
import signal
import socket
import subprocess
import sys
import textwrap
import time
import urllib.request
import zipfile
from collections.abc import Iterator
from pathlib import Path

import pytest

from vagaxcore.core import scheduler

pytestmark = pytest.mark.skipif(os.environ.get("VAGAXCORE_E2E") != "1", reason="set VAGAXCORE_E2E=1 to run")

REPO_ROOT = Path(__file__).resolve().parents[1]
NEW = "9.9.9"
UV = shutil.which("uv") or "uv"
# Runs the real program, answering GitHub requests with the local release files.
PATCH = """
import json, sys
from pathlib import Path
from vagaxcore.core import update_check, updater
release = Path(sys.argv.pop(1))
meta = json.loads((release / "release.json").read_text(encoding="utf-8"))
def _get(url, *_):
    if url == updater.RELEASE_API_URL:
        return json.dumps(meta).encode()
    path = release / url.rsplit("/", 1)[1]
    if not path.exists():
        raise updater.UpdateError("not published")
    return path.read_bytes()
updater._get = _get
update_check._default_fetcher = lambda: meta
"""
DRIVER = PATCH + "from vagaxcore import cli\nraise SystemExit(cli.main(sys.argv[1:]))\n"


def _env(**extra: str) -> dict[str, str]:
    skip = ("VIRTUAL_ENV", "UV_PROJECT_ENVIRONMENT", "VAGAXCORE_DATA_DIR", "PYTHONPATH")
    return {**{k: v for k, v in os.environ.items() if k not in skip}, "PYTHONIOENCODING": "utf-8", **extra}


def _call(*command: object, cwd: Path) -> str:
    proc = subprocess.run(  # noqa: S603
        [str(part) for part in command], cwd=cwd, env=_env(), check=False, capture_output=True,
        text=True, encoding="utf-8", errors="replace", timeout=300,
    )
    assert proc.returncode == 0, proc.stdout + proc.stderr
    return proc.stdout


def _python(folder: Path) -> Path:
    return folder / ".venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")


def _version(folder: Path) -> str:
    return _call(_python(folder), "-c", "import vagaxcore; print(vagaxcore.__version__)", cwd=folder).strip()


def _release(folder: Path, *, broken: bool = False) -> Path:
    """Build a release of this checkout as version 9.9.9."""
    spec = importlib.util.spec_from_file_location("build_release", REPO_ROOT / "scripts" / "build_release.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    folder.mkdir()
    module.build_zip(REPO_ROOT, folder / "base.zip")
    with zipfile.ZipFile(folder / "base.zip") as archive:
        archive.extractall(folder / "src")
    source = folder / "src" / "vagaxcore"
    for name in ("pyproject.toml", "src/vagaxcore/__init__.py"):
        path = source / name
        lines = path.read_text(encoding="utf-8").splitlines()
        path.write_text(
            "\n".join(f'{line.split("=")[0]}= "{NEW}"' if line.startswith(("version =", "__version__ =")) else line for line in lines) + "\n",
            encoding="utf-8",
        )
    # cmd reads the launcher while running it: a new version with another size must not break that.
    launcher = source / "iniciar-windows.bat"
    launcher.write_bytes(launcher.read_bytes().replace(b"setlocal\r\n", b"setlocal\r\n" + b"rem another version\r\n" * 40, 1))
    if broken:
        (source / "src/vagaxcore/cli.py").write_text("raise RuntimeError('quebrada')\n", encoding="utf-8")
    _call(UV, "lock", cwd=source)
    _call(UV, "build", "--wheel", "--out-dir", folder, cwd=source)
    with zipfile.ZipFile(folder / "vagaxcore.zip", "w", zipfile.ZIP_DEFLATED) as archive:
        for path in source.rglob("*"):
            relative = path.relative_to(source)
            if path.is_file() and relative.parts[0] not in ("dist", ".venv"):
                archive.write(path, f"vagaxcore/{relative.as_posix()}")
    assets = [
        {
            "name": path.name,
            "browser_download_url": f"https://github.com/Taresu/vagaxcore/releases/download/v{NEW}/{path.name}",
            "digest": f"sha256:{hashlib.sha256(path.read_bytes()).hexdigest()}",
        }
        for path in (folder / "vagaxcore.zip", folder / f"vagaxcore-{NEW}-py3-none-any.whl")
    ]
    (folder / "release.json").write_text(json.dumps({"tag_name": f"v{NEW}", "assets": assets}), encoding="utf-8")
    (folder / "driver.py").write_text(DRIVER, encoding="utf-8")
    return folder


@pytest.fixture(scope="module")
def good_release(tmp_path_factory: pytest.TempPathFactory) -> Path:
    return _release(tmp_path_factory.mktemp("good") / "release")


@pytest.fixture(scope="module")
def broken_release(tmp_path_factory: pytest.TempPathFactory) -> Path:
    return _release(tmp_path_factory.mktemp("broken") / "release", broken=True)


@pytest.fixture
def zip_install(tmp_path: Path, good_release: Path) -> Iterator[Path]:
    # A folder with spaces and accents, as in "Área de Trabalho".
    place = tmp_path / "Área de Trabalho"
    if sys.platform == "darwin":  # Like Finder, ditto keeps the launcher executable; zipfile does not.
        _call("ditto", "-x", "-k", good_release / "base.zip", place, cwd=tmp_path)
    else:
        with zipfile.ZipFile(good_release / "base.zip") as archive:
            archive.extractall(place)
    root = place / "vagaxcore"
    _call(UV, "sync", cwd=root)
    _call(_python(root), "-m", "vagaxcore.cli", "init", "--non-interactive", cwd=root)
    (root / "data" / "applications.json").write_text('{"minha": "candidatura"}', encoding="utf-8")
    yield root


def _cli_update(folder: Path, release: Path) -> dict:
    result_path = folder / "data" / "cache" / "update_result.json"
    subprocess.run(  # noqa: S603
        [str(_python(folder)), str(release / "driver.py"), str(release), "update", "--yes"],
        cwd=folder, env=_env(), check=False, timeout=300,
    )
    for _ in range(240):  # On Windows the update finishes after the command returns.
        if result_path.exists():
            return json.loads(result_path.read_text(encoding="utf-8"))
        time.sleep(0.5)
    raise AssertionError("the update did not finish")


def test_zip_update_from_the_terminal(zip_install: Path, good_release: Path) -> None:
    before = _version(zip_install)
    result = _cli_update(zip_install, good_release)
    assert result["ok"] is True, result
    assert before != NEW
    assert _version(zip_install) == NEW
    assert (zip_install / "data" / "applications.json").read_text(encoding="utf-8") == '{"minha": "candidatura"}'
    assert list((zip_install / "data" / "backups").glob("*.zip"))


def test_broken_release_goes_back_to_the_previous_version(zip_install: Path, broken_release: Path) -> None:
    before = _version(zip_install)
    result = _cli_update(zip_install, broken_release)
    assert (result["ok"], result["restored"]) == (False, True), result
    assert _version(zip_install) == before
    _call(_python(zip_install), "-m", "vagaxcore.cli", "doctor", cwd=zip_install)


def test_package_update_from_the_terminal(tmp_path: Path, good_release: Path) -> None:
    _call(UV, "build", "--wheel", "--out-dir", tmp_path / "old", cwd=REPO_ROOT)
    _call(UV, "venv", ".venv", cwd=tmp_path)
    _call(UV, "pip", "install", "--python", _python(tmp_path), next((tmp_path / "old").glob("*.whl")), cwd=tmp_path)
    assert _version(tmp_path) != NEW
    result = _cli_update(tmp_path, good_release)
    assert result["ok"] is True, result
    assert _version(tmp_path) == NEW


def test_broken_package_goes_back_to_the_previous_version(tmp_path: Path, broken_release: Path) -> None:
    _call(UV, "build", "--wheel", "--out-dir", tmp_path / "old", cwd=REPO_ROOT)
    wheel = next((tmp_path / "old").glob("*.whl"))
    _call(UV, "venv", ".venv", cwd=tmp_path)
    _call(UV, "pip", "install", "--python", _python(tmp_path), wheel, cwd=tmp_path)
    before = _version(tmp_path)
    shutil.copyfile(wheel, broken_release / wheel.name)
    asset = {
        "name": wheel.name,
        "browser_download_url": f"https://github.com/Taresu/vagaxcore/releases/download/v{before}/{wheel.name}",
        "digest": f"sha256:{hashlib.sha256(wheel.read_bytes()).hexdigest()}",
    }
    (broken_release / f"v{before}").write_text(json.dumps({"tag_name": f"v{before}", "assets": [asset]}), encoding="utf-8")
    result = _cli_update(tmp_path, broken_release)
    assert (result["ok"], result["restored"]) == (False, True), result
    assert _version(tmp_path) == before


@pytest.mark.skipif(os.name != "nt", reason="iniciar-windows.bat")
def test_windows_launcher_reports_only_real_errors(zip_install: Path) -> None:
    def launch(*args: str) -> tuple[int, str]:
        proc = subprocess.run(  # noqa: S603
            ["cmd", "/c", "iniciar-windows.bat", *args], cwd=zip_install, stdin=subprocess.DEVNULL,  # noqa: S607
            env=_env(VAGAXCORE_NO_BROWSER="1"), check=False, capture_output=True, text=True, encoding="utf-8",
            errors="replace", timeout=180,
        )
        return proc.returncode, proc.stdout

    code, output = launch("--port", "abc")
    assert code == 1
    assert "encerrado com erro. Codigo: 2" in output
    code, output = launch("--help")
    assert code == 0
    assert "encerrado com erro" not in output


def test_git_update_from_the_terminal(tmp_path: Path, good_release: Path) -> None:
    def git(*args: object, cwd: Path) -> None:
        _call("git", "-c", "user.name=t", "-c", "user.email=t@example.com", *args, cwd=cwd)

    origin, clone = tmp_path / "origin", tmp_path / "clone"
    with zipfile.ZipFile(good_release / "base.zip") as archive:
        archive.extractall(tmp_path / "x")
    (tmp_path / "x" / "vagaxcore").rename(origin)
    git("init", "-b", "main", cwd=origin)
    git("add", ".", cwd=origin)
    git("commit", "-m", "old", cwd=origin)
    git("clone", origin, clone, cwd=tmp_path)
    # Python reuses compiled files when size and second match, and here both versions fit in one second.
    os.utime(clone / "src" / "vagaxcore" / "__init__.py", (1_600_000_000, 1_600_000_000))
    _call(UV, "sync", cwd=clone)
    for name in ("pyproject.toml", "uv.lock", "src/vagaxcore/__init__.py"):
        shutil.copyfile(good_release / "src" / "vagaxcore" / name, origin / name)
    git("commit", "-am", "new", cwd=origin)
    result = _cli_update(clone, good_release)
    assert result["ok"] is True, result
    assert _version(clone) == NEW


def _get(port: int, path: str, method: str = "GET") -> dict | None:
    request = urllib.request.Request(f"http://127.0.0.1:{port}{path}", method=method)  # noqa: S310
    try:
        with urllib.request.urlopen(request, timeout=5) as response:  # noqa: S310
            return json.loads(response.read())
    except (OSError, http.client.HTTPException):  # A restarting server can also cut an answer in half.
        return None


def _wait(condition, seconds: float = 180):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        value = condition()
        if value:
            return value
        time.sleep(0.3)
    raise AssertionError("timed out")


def test_update_button_restarts_the_server_in_the_new_version(zip_install: Path, good_release: Path) -> None:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
    # The real launcher, with a sitecustomize that answers GitHub requests with the local files.
    patches = good_release / "patches"
    patches.mkdir(exist_ok=True)
    (patches / "sitecustomize.py").write_text(
        "try:\n    import vagaxcore\nexcept ImportError:\n    pass\nelse:\n"
        + textwrap.indent(PATCH.replace("sys.argv.pop(1)", repr(str(good_release))), "    "),
        encoding="utf-8",
    )
    launcher = ["cmd", "/c", "iniciar-windows.bat"] if os.name == "nt" else ["bash", "./iniciar-mac-linux.sh"]
    if sys.platform == "darwin":
        launcher = ["./iniciar-mac.command"]
    log = (zip_install / "server.log").open("wb")
    server = subprocess.Popen(  # noqa: S603
        [*launcher, "--port", str(port)], cwd=zip_install, stdin=subprocess.DEVNULL, stdout=log, stderr=log,
        env=_env(PYTHONPATH=str(patches), VAGAXCORE_NO_BROWSER="1"), start_new_session=os.name != "nt",
    )
    try:
        old = _wait(lambda: _get(port, "/health"))
        assert old["version"] != NEW
        info = _get(port, "/api/update-check?force=1")
        assert (info["update_available"], info["can_update"], info["install_kind"]) == (True, True, "zip")
        assert _get(port, "/api/update", "POST") == {"ok": True}
        _wait(lambda: (_get(port, "/health") or {}).get("version") == NEW)
        assert _get(port, "/api/update/status")["last_result"]["ok"] is True
    except AssertionError as exc:
        raise AssertionError(f"{exc}\n{(zip_install / 'server.log').read_text(encoding='utf-8', errors='replace')}") from exc
    finally:
        if os.name == "nt":
            subprocess.run(["taskkill", "/T", "/F", "/PID", str(server.pid)], check=False, capture_output=True)  # noqa: S603,S607
        else:
            os.killpg(server.pid, signal.SIGKILL)
        server.wait(timeout=20)
        log.close()


@pytest.mark.skipif(sys.platform not in ("win32", "darwin"), reason="covered by unit tests on Linux")
def test_schedule_is_accepted_by_the_real_system(tmp_path: Path) -> None:
    try:
        for frequency in scheduler.FREQUENCIES:
            assert scheduler.install_schedule(tmp_path, frequency=frequency)["installed"] is True
            assert scheduler.schedule_status(data_dir=tmp_path)["installed"] is True
    finally:
        scheduler.remove_schedule(data_dir=tmp_path)
    assert scheduler.schedule_status(data_dir=tmp_path)["installed"] is False
