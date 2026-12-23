"""Harness update check: install method, installed version, latest version. Check only, never installs.

Per target, `updates` in the node config may override detection:
  {"binary": "hermes", "npm": "<package>", "github": "<owner/repo>", "pypi": "<name>", "git": "<checkout dir>",
   "json": "<url>#<dotted.path.to.version>"}
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import time
import urllib.request
from pathlib import Path
from typing import Any

TIMEOUT = 15
# Latest-version source when the install path gives none (native installers, standalone binaries).
DEFAULT_SOURCES: dict[str, dict[str, str]] = {
    "claude": {"npm": "@anthropic-ai/claude-code"},
    "opencode": {"github": "anomalyco/opencode"},
    "hermes": {"github": "NousResearch/hermes-agent"},
    "agy": {"json": "https://antigravity.google/api/releases.json#latest.cli.version"},
}
EXTRA_PATH = ["~/.local/bin", "~/.opencode/bin"]
VERSION = re.compile(r"\d+\.\d+(?:\.\d+)?(?:[-+][0-9A-Za-z.]+)?")


def fetch_json(url: str) -> Any:
    request = urllib.request.Request(url, headers={"User-Agent": "taskbridge-update-check",
                                                   "Accept": "application/json"})
    with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
        return json.loads(response.read())


def _run(argv: list[str], cwd: str | None = None) -> str:
    return subprocess.run(argv, capture_output=True, text=True, timeout=TIMEOUT, cwd=cwd).stdout.strip()


def _version(text: str) -> str | None:
    match = VERSION.search(text or "")
    return match.group(0) if match else None


def _key(version: str) -> tuple[int, ...]:
    return tuple(int(x) for x in re.findall(r"\d+", version.split("-")[0].split("+")[0]))


def _which(binary: str) -> str | None:
    path = os.pathsep.join([os.environ.get("PATH", "")] + [os.path.expanduser(p) for p in EXTRA_PATH])
    return shutil.which(binary, path=path)


def _git_root(path: str) -> str | None:
    directory = path if os.path.isdir(path) else os.path.dirname(path)
    if not os.path.isdir(directory):
        return None
    root = _run(["git", "-C", directory, "rev-parse", "--show-toplevel"])
    return root or None


def _script_target(real: str) -> str | None:
    """A launcher script (`exec /path/to/bin "$@"`): the first absolute path it runs."""
    try:
        with open(real, "rb") as handle:
            head = handle.read(4096)
    except OSError:
        return None
    if not head.startswith(b"#!"):
        return None
    for line in head.decode("utf-8", "replace").splitlines()[1:]:
        match = re.search(r"\bexec\s+[\"']?(/[^\s\"']+)", line)
        if match:
            return match.group(1)
    return None


def _npm_package(real: str) -> tuple[str, str] | None:
    path = Path(real)
    for parent in path.parents:
        scope = parent.parent
        top = scope.parent if scope.name.startswith("@") else scope
        if top.name == "node_modules" and (parent / "package.json").is_file():
            data = json.loads((parent / "package.json").read_text())
            return data["name"], data["version"]
    return None


def detect(binary: str, overrides: dict[str, str]) -> dict[str, Any]:
    """Install method, installed version and the source to ask for the latest one."""
    found = _which(binary)
    if not found:
        return {"binary": binary, "method": "missing", "installed": None, "source": {}}
    real = os.path.realpath(found)
    info: dict[str, Any] = {"binary": binary, "path": real, "installed": None, "source": {}}
    package = _npm_package(real) if "/node_modules/" in real else None
    git_dir = overrides.get("git") and os.path.expanduser(overrides["git"])
    if not git_dir:
        target = _script_target(real)
        git_dir = _git_root(target) if target else None
    uv = re.search(r"/(?:uv/tools|pipx/venvs)/([^/]+)/", real)
    if package:
        info.update(method="npm", installed=package[1], source={"npm": package[0]})
    elif git_dir:
        tag = _run(["git", "-C", git_dir, "describe", "--tags", "--abbrev=0"])
        remote = _run(["git", "-C", git_dir, "remote", "get-url", "origin"])
        repo = re.search(r"github\.com[:/](.+?/.+?)(?:\.git)?$", remote)
        info.update(method="git", checkout=git_dir, installed=_version(tag),
                    source={"github": repo.group(1)} if repo else {})
    elif "/.local/share/claude/versions/" in real:
        info.update(method="native installer", installed=_version(os.path.basename(real)))
    elif uv:
        info.update(method="uv/pipx", source={"pypi": uv.group(1)})
    else:
        owner = _run(["dpkg-query", "-S", real]) if shutil.which("dpkg-query") else ""
        if owner and ":" in owner:
            name = owner.split(":")[0]
            info.update(method="apt", installed=_run(["dpkg-query", "-W", "-f=${Version}", name]) or None,
                        source={"apt": name})
        else:
            info.update(method="curl installer" if "/." in real else "binary")
    if not info["installed"]:
        info["installed"] = _version(_run([found, "--version"]))
    return info


def latest(source: dict[str, str]) -> str | None:
    if "npm" in source:
        return fetch_json(f"https://registry.npmjs.org/{source['npm']}/latest")["version"]
    if "github" in source:
        return _version(fetch_json(f"https://api.github.com/repos/{source['github']}/releases/latest")["tag_name"])
    if "pypi" in source:
        return fetch_json(f"https://pypi.org/pypi/{source['pypi']}/json")["info"]["version"]
    if "json" in source:
        url, _, path = source["json"].partition("#")
        value: Any = fetch_json(url)
        for part in path.split(".") if path else []:
            value = value[part]
        return _version(str(value))
    if "apt" in source:
        policy = _run(["apt-cache", "policy", source["apt"]])
        match = re.search(r"Candidate:\s*(\S+)", policy)
        return match.group(1) if match and match.group(1) != "(none)" else None
    return None


def check(adapter: str, settings: dict[str, Any]) -> dict[str, Any]:
    """Never raises: a failure is reported in `error`."""
    overrides = settings.get("updates", {})
    record: dict[str, Any] = {"checked_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
    try:
        record.update(detect(overrides.get("binary", adapter), overrides))
        source = {k: v for k, v in overrides.items() if k in ("npm", "github", "pypi", "apt", "json")} \
            or record["source"] or DEFAULT_SOURCES.get(adapter, {})
        record["source"] = source
        record["latest"] = latest(source) if source else None
        installed, newest = record.get("installed"), record.get("latest")
        if not installed or not newest:
            record["status"] = "unknown"
        elif installed == newest or _key(newest) <= _key(installed):
            record["status"] = "up to date"
        else:
            record["status"] = "update available"
    except Exception as exc:  # network, registry or parse failure: keep the target usable
        record.update(status="unknown", error=f"{type(exc).__name__}: {exc}"[:300])
    return record
