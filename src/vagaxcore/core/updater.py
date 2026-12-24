"""Download, verify and apply VagaXcore updates for every supported kind of install."""
from __future__ import annotations

import hashlib
import importlib.util
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tomllib
import urllib.error
import urllib.request
import zipfile
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path, PurePosixPath
from typing import Any
from urllib.parse import urlparse

from vagaxcore import __version__
from vagaxcore.core import _finish_update
from vagaxcore.core.storage import read_json

SITE_URL = "https://vagaxcore.thales-salata.dev"
RELEASE_API_URL = "https://api.github.com/repos/Taresu/vagaxcore/releases/latest"
RELEASE_TAG_URL = "https://api.github.com/repos/Taresu/vagaxcore/releases/tags/v{version}"
ZIP_ASSET = "vagaxcore.zip"
RESTART_EXIT_CODE = 75
MAX_DOWNLOAD_BYTES = 60 * 1024 * 1024
MAX_EXTRACTED_BYTES = 200 * 1024 * 1024
KEPT_BACKUPS = 3
_RESULT_FILE = "update_result.json"
# Never replaced by an update, even if a release archive carried them.
_USER_ITEMS = frozenset({"data", "output", ".env", ".venv", ".git", ".update"})
_NOT_BACKED_UP = frozenset({"cache", "output", "backups", ".update"})


class UpdateError(RuntimeError):
    """An expected problem, with a message in Portuguese that can be shown to the user."""


@dataclass(frozen=True)
class Install:
    """How this copy of VagaXcore was installed."""

    kind: str
    root: Path | None = None

    @property
    def can_apply(self) -> bool:
        return self.kind != "docker"

    @property
    def command(self) -> str:
        if self.kind == "docker":
            return "git pull --ff-only && docker compose up -d --build"
        return "vxcore update" if self.kind == "package" else "uv run vxcore update"


def _in_container() -> bool:
    return Path("/.dockerenv").exists() or Path("/run/.containerenv").exists()


def detect_install(package_dir: Path | None = None, *, in_container: bool | None = None) -> Install:
    """Tell apart a Git clone, an extracted .zip, a Python package and a container."""
    if _in_container() if in_container is None else in_container:
        return Install("docker")
    package = (package_dir or Path(__file__).resolve().parents[1]).resolve()
    root = package.parent.parent
    if package.parent.name == "src" and (root / "pyproject.toml").is_file():
        return Install("git" if (root / ".git").exists() else "zip", root)
    return Install("package")


def parse_release(payload: dict[str, Any]) -> dict[str, Any]:
    """Keep the version and the files that carry a SHA-256 published by GitHub."""
    match = re.fullmatch(r"v?(\d+\.\d+\.\d+)", str(payload.get("tag_name") or "").strip())
    if not match:
        raise UpdateError("Não foi possível identificar a versão mais recente.")
    assets: dict[str, dict[str, str]] = {}
    for asset in payload.get("assets") or []:
        digest = str(asset.get("digest") or "")
        if re.fullmatch(r"sha256:[0-9a-f]{64}", digest):
            assets[str(asset.get("name"))] = {
                "url": str(asset.get("browser_download_url") or ""),
                "sha256": digest.removeprefix("sha256:"),
            }
    return {"version": match.group(1), "assets": assets}


def _allowed_url(url: str) -> bool:
    parts = urlparse(url)
    host = (parts.hostname or "").lower()
    return parts.scheme == "https" and (
        host in ("github.com", "api.github.com") or host.endswith(".githubusercontent.com")
    )


def _get(url: str, limit: int, timeout: float) -> bytes:
    if not _allowed_url(url):
        raise UpdateError("Endereço de download não permitido.")
    request = urllib.request.Request(url, headers={"User-Agent": f"VagaXcore/{__version__}"})  # noqa: S310
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:  # noqa: S310
            if not _allowed_url(response.geturl()):
                raise UpdateError("Endereço de download não permitido.")
            data = response.read(limit + 1)
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise UpdateError("Não foi possível acessar o GitHub. Verifique a conexão e tente de novo.") from exc
    if len(data) > limit:
        raise UpdateError("O arquivo da atualização é maior que o esperado.")
    return data


def fetch_release(version: str | None = None) -> dict[str, Any]:
    """Read the latest published release, or the one of ``version``."""
    url = RELEASE_TAG_URL.format(version=version) if version else RELEASE_API_URL
    try:
        return parse_release(json.loads(_get(url, 1024 * 1024, 10).decode("utf-8")))
    except ValueError as exc:
        raise UpdateError("O GitHub devolveu uma resposta inesperada.") from exc


def download_asset(url: str) -> bytes:
    """Download a release file, only from GitHub over HTTPS."""
    return _get(url, MAX_DOWNLOAD_BYTES, 60)


def _verified(release: dict[str, Any], name: str, download: Callable[[str], bytes]) -> bytes:
    asset = release["assets"].get(name)
    if not asset:
        raise UpdateError(f"Esta versão não tem um arquivo para atualização automática. Baixe em {SITE_URL}")
    data = download(asset["url"])
    if hashlib.sha256(data).hexdigest() != asset["sha256"]:
        raise UpdateError("O arquivo baixado não confere com o original. Nada foi alterado; tente de novo.")
    return data


def _extract(data: bytes, target: Path, version: str) -> Path:
    """Extract a release archive safely and return its single top-level folder."""
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            members = archive.infolist()
            if sum(member.file_size for member in members) > MAX_EXTRACTED_BYTES:
                raise UpdateError("O arquivo da atualização é maior que o esperado.")
            for member in members:
                path = PurePosixPath(member.filename)
                is_link = (member.external_attr >> 16) & 0o170000 == 0o120000
                unsafe = path.is_absolute() or ".." in path.parts or "\\" in member.orig_filename or ":" in member.filename
                if unsafe or is_link or path.parts[:1] != ("vagaxcore",):
                    raise UpdateError("O arquivo da atualização tem um conteúdo inesperado. Nada foi alterado.")
            archive.extractall(target)
            if os.name != "nt":
                for member in members:
                    if (member.external_attr >> 16) & 0o111 and not member.is_dir():
                        (target / member.filename).chmod(0o755)
        folder = target / "vagaxcore"
        project = tomllib.loads((folder / "pyproject.toml").read_text(encoding="utf-8"))["project"]
    except (zipfile.BadZipFile, OSError, KeyError, tomllib.TOMLDecodeError) as exc:
        raise UpdateError("O arquivo da atualização está corrompido. Nada foi alterado.") from exc
    if project.get("name") != "vagaxcore" or project.get("version") != version:
        raise UpdateError("O arquivo da atualização é de outra versão. Nada foi alterado.")
    for name in _USER_ITEMS:
        item = folder / name
        if item.is_dir():
            shutil.rmtree(item)
        elif item.exists():
            item.unlink()
    return folder


def backup_data(data_dir: Path, *, label: str) -> Path | None:
    """Save the user's files (not caches) in ``data/backups``, keeping the last few."""
    data = Path(data_dir).resolve()
    files = [
        path
        for path in sorted(data.rglob("*"))
        if path.is_file()
        and not path.is_symlink()
        and path.relative_to(data).parts[0] not in _NOT_BACKED_UP
        and path.suffix not in (".lock", ".tmp")
    ] if data.is_dir() else []
    if not files:
        return None
    folder = data / "backups"
    folder.mkdir(exist_ok=True)
    target = folder / f"{datetime.now():%Y%m%d-%H%M%S-%f}-{label}.zip"
    descriptor = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(descriptor, "wb") as handle, zipfile.ZipFile(handle, "w", zipfile.ZIP_DEFLATED) as archive:
        for path in files:
            archive.write(path, path.relative_to(data).as_posix())
    for old in sorted(folder.glob("*.zip"))[:-KEPT_BACKUPS]:
        old.unlink()
    return target


def _find_uv() -> str | None:
    name = "uv.exe" if os.name == "nt" else "uv"
    for candidate in (os.environ.get("UV"), shutil.which("uv"), str(Path.home() / ".local" / "bin" / name)):
        if candidate and Path(candidate).is_file():
            return candidate
    return None


def _install_command(*targets: str) -> list[str]:
    """Install into the running environment with uv, or pip when uv is missing."""
    uv = _find_uv()
    if uv:
        return [uv, "pip", "install", "--python", sys.executable, *targets]
    if importlib.util.find_spec("pip") is None:
        raise UpdateError(f"O uv não foi encontrado para concluir a atualização. Veja como instalar em {SITE_URL}")
    return [sys.executable, "-m", "pip", "install", "--disable-pip-version-check", *targets]


def _source_commands(root: Path) -> list[list[str]]:
    uv = _find_uv()
    if uv and Path(sys.prefix).resolve() == (root / ".venv").resolve():
        # --inexact keeps optional extras (Indeed, Playwright) that the user installed.
        return [[uv, "sync", "--inexact", "--project", str(root)]]
    return [_install_command("-e", str(root))]


def _git(root: Path, *args: str) -> str:
    git = shutil.which("git")
    if not git:
        raise UpdateError("O Git não foi encontrado neste computador.")
    proc = subprocess.run(  # noqa: S603
        [git, "-C", str(root), *args], capture_output=True, text=True, encoding="utf-8", errors="replace",
        check=False, timeout=60, env={**os.environ, "GIT_TERMINAL_PROMPT": "0"},
    )
    if proc.returncode != 0:
        raise UpdateError("O Git não conseguiu ler o repositório. Rode `git status` na pasta do VagaXcore.")
    return proc.stdout.strip()


def _number(version: str) -> tuple[int, ...]:
    return tuple(int(part) for part in re.findall(r"\d+", version)[:3])


def _previous_wheel(work: Path, download: Callable[[str], bytes]) -> Path | None:
    """The installed version, kept at hand in case the new one fails. None if it was never published."""
    name = f"vagaxcore-{__version__}-py3-none-any.whl"
    try:
        payload = _verified(fetch_release(__version__), name, download)
    except UpdateError:
        return None
    folder = work / "previous"
    folder.mkdir(parents=True, exist_ok=True)
    (folder / name).write_bytes(payload)
    return folder / name


def _check_command(version: str | None) -> list[str]:
    code = "import vagaxcore, vagaxcore.cli, vagaxcore.web.server"
    if version:
        code += f"; assert vagaxcore.__version__ == {version!r}, vagaxcore.__version__"
    return [sys.executable, "-c", code]


def prepare_update(
    data_dir: Path,
    *,
    install: Install | None = None,
    release: dict[str, Any] | None = None,
    download: Callable[[str], bytes] = download_asset,
) -> dict[str, Any]:
    """Download, verify and back up. Nothing in the program changes until the job finishes."""
    install = install or detect_install()
    if not install.can_apply:
        raise UpdateError(f"No Docker, atualize pelo computador: {install.command}")
    release = release or fetch_release()
    data = Path(data_dir).resolve()
    version = release["version"]
    if _number(version) <= _number(__version__):
        raise UpdateError(f"Você já está na versão mais recente (v{__version__}).")
    work = (install.root if install.kind == "zip" and install.root else data) / ".update"
    job: dict[str, Any] = {
        "kind": install.kind, "version": version, "previous_version": __version__,
        "result": str(data / "cache" / _RESULT_FILE), "check": _check_command(version),
        "commands": [], "undo": [],
    }
    if install.kind == "git" and install.root:
        root = install.root
        if _git(root, "status", "--porcelain", "--untracked-files=no"):
            raise UpdateError("Há alterações suas nos arquivos do programa. Guarde-as com o Git antes de atualizar.")
        if _git(root, "rev-parse", "--abbrev-ref", "HEAD") != "main":
            raise UpdateError("O repositório não está na branch main. Volte para ela antes de atualizar.")
        git = str(shutil.which("git"))
        sync = _source_commands(root)
        job.update({
            "cwd": str(root), "check": _check_command(None),
            "commands": [[git, "-C", str(root), "pull", "--ff-only"], *sync],
            "undo": [[git, "-C", str(root), "reset", "--keep", _git(root, "rev-parse", "HEAD")], *sync],
        })
    elif install.kind == "zip" and install.root:
        root = install.root
        if not os.access(root, os.W_OK):
            raise UpdateError("Sem permissão para alterar a pasta do VagaXcore.")
        payload = _verified(release, ZIP_ASSET, download)
        shutil.rmtree(work / "new", ignore_errors=True)
        staged = _extract(payload, work / "new", version)
        sync = _source_commands(root)
        job.update({
            "root": str(root), "cwd": str(root), "staged": str(staged), "previous": str(work / "previous"),
            "commands": sync, "undo": sync,
        })
    else:
        name = f"vagaxcore-{version}-py3-none-any.whl"
        payload = _verified(release, name, download)
        work.mkdir(parents=True, exist_ok=True)
        wheel = work / name
        wheel.write_bytes(payload)
        job["commands"] = [_install_command(str(wheel))]
        previous = _previous_wheel(work, download)
        if previous:
            job["undo"] = [_install_command(str(previous))]
    backup_data(data, label=f"v{__version__}")
    return job


def last_result(data_dir: Path) -> dict[str, Any] | None:
    """Result of the last finished update, if any."""
    raw = read_json(Path(data_dir).resolve() / "cache" / _RESULT_FILE, None)
    return raw if isinstance(raw, dict) else None


def finish_command(job: dict[str, Any]) -> list[str]:
    """Write the job and a copy of the finisher, and return the command that runs it."""
    work = Path(job["result"]).parent.parent / ".update"
    work.mkdir(parents=True, exist_ok=True)
    script = work / "finish_update.py"
    shutil.copyfile(_finish_update.__file__, script)
    job_path = work / "job.json"
    job_path.write_text(json.dumps(job, ensure_ascii=False), encoding="utf-8")
    python = getattr(sys, "_base_executable", None) or sys.executable
    return [python, "-I", str(script), str(job_path)]


def _release_open_files() -> None:
    """Keep the web server's listening socket from surviving into the replaced process."""
    for descriptor in range(3, 1024):
        try:
            os.set_inheritable(descriptor, False)
        except OSError:
            continue


def hand_over(job: dict[str, Any], restart: list[str] | None = None) -> None:
    """Leave this process so the update can be finished. Does not return."""
    sys.stdout.flush()
    if os.name != "nt":
        # Same process, same terminal: Ctrl+C and systemd keep working after the update.
        command = finish_command({**job, "restart": restart})
        _release_open_files()
        os.execv(command[0], command)  # noqa: S606
    launcher = os.environ.get("VAGAXCORE_LAUNCHER")
    if restart and launcher:
        # iniciar-windows.bat calls this file and opens the server again in the same window.
        line = " ".join(f'"{part}"' for part in finish_command(job)).replace("%", "%%")
        Path(launcher).write_text(f"@{line}\r\n", encoding="utf-8", newline="")
        os._exit(RESTART_EXIT_CODE)
    subprocess.Popen(finish_command({**job, "restart": restart, "wait_pid": os.getpid()}))  # noqa: S603
    os._exit(0)
