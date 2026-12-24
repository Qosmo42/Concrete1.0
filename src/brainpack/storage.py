"""Append only stores for device exchange. No credentials in the vault."""
import base64
import hashlib
import json
import os
import re
import stat
import subprocess
import tempfile
import uuid
from pathlib import Path

from .vault import VaultError

MAX_BYTES = 950_000
KEY = re.compile(r"[0-9a-f]{64}")
MARKER = "brainpack-store.json"


def encoded(value):
    return json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode()


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def check_path(path):
    for part in (path, *path.parents):
        if part.is_symlink() or (part.exists() and getattr(part.lstat(), "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT):
            raise VaultError(f"Linked paths are unsupported: {part}")


def atomic(path, raw):
    check_path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
        name = Path(tmp.name)
        tmp.write(raw)
    try:
        os.replace(name, path)
    finally:
        name.unlink(missing_ok=True)


class Folder:
    def __init__(self, path, create):
        self.root = Path(path)
        check_path(self.root)
        if create:
            self.root.mkdir(parents=True, exist_ok=False)
        elif not self.root.is_dir():
            raise VaultError("Storage folder unavailable. Check your cloud client.")

    def keys(self):
        for path in self.root.glob("*.json"):
            if path.name != MARKER:
                if not KEY.fullmatch(path.stem):
                    raise VaultError("Unexpected store file. Check for cloud conflict copies.")
                yield path.stem

    def read(self, name):
        path = self.root / name
        check_path(path)
        if path.stat().st_size > MAX_BYTES:
            raise VaultError("Oversized device record")
        return path.read_bytes()

    def put(self, name, raw):
        path = self.root / name
        if path.exists():
            if self.read(name) != raw:
                raise VaultError("Store entry changed")
            return
        atomic(path, raw)


class MissingRepository(VaultError):
    """The authenticated user could not find this repository."""


def api(endpoint, payload=None):
    cmd = ["gh", "api", "--hostname", "github.com", endpoint]
    if payload is not None:
        cmd.extend(["--method", "POST" if endpoint == "user/repos" else "PUT", "--input", "-"])
    result = subprocess.run(cmd, input=encoded(payload) if payload is not None else b"", capture_output=True, timeout=60, check=False)
    if result.returncode:
        if payload is None and b"HTTP 404" in result.stderr:
            raise MissingRepository("GitHub repository or record not found")
        raise VaultError("GitHub request failed. Check gh auth status, repository access and connectivity.")
    return json.loads(result.stdout)


def github_path(repo):
    if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_.-]{0,99}", repo):
        raise VaultError("Use a repository name without owner or URL")
    owner = api("user")["login"]
    return f"repos/{owner}/{repo}"


def storage_exists(config):
    if "folder" in config:
        return Path(config["folder"]).exists()
    try:
        api(github_path(config["github"]))
    except MissingRepository:
        return False
    return True


class GitHub:
    def __init__(self, repo, create):
        self.base = github_path(repo)
        if create:
            api("user/repos", {"name": repo, "private": True, "auto_init": True})
        self.require_private()

    def require_private(self):
        info = api(self.base)
        if info.get("private") is not True or info.get("fork") is not False or info.get("visibility") != "private":
            raise VaultError("Only a dedicated private repository owned by your account is supported")
        if "repos/" + info["full_name"].lower() != self.base.lower():
            raise VaultError("Unexpected repository owner")
        self.branch = info["default_branch"]

    def keys(self):
        tree = api(f"{self.base}/git/trees/HEAD?recursive=1")
        if tree.get("truncated"):
            raise VaultError("Incomplete GitHub listing")
        for entry in tree["tree"]:
            path = entry["path"]
            if path.startswith("events/"):
                key = path.removeprefix("events/").removesuffix(".json")
                if not KEY.fullmatch(key) or entry["mode"] != "100644" or path != f"events/{key}.json":
                    raise VaultError("Unexpected GitHub record")
                yield key

    def endpoint(self, name):
        return self.base + "/contents/" + (name if name == MARKER else "events/" + name)

    def read(self, name):
        data = api(self.endpoint(name))
        if data.get("encoding") != "base64" or data["size"] > MAX_BYTES:
            raise VaultError("Invalid GitHub record")
        return base64.b64decode(data["content"])

    def put(self, name, raw):
        self.require_private()
        api(self.endpoint(name), {"message": "Save BrainPack revision", "branch": self.branch,
                                  "content": base64.b64encode(raw).decode()})


def open_store(config, create=False):
    store = GitHub(config["github"], create) if "github" in config else Folder(config["folder"], create)
    if create:
        store.put(MARKER, encoded({"format": 1, "id": uuid.uuid4().hex}))
    meta = json.loads(store.read(MARKER))
    if meta.get("format") != 1 or not re.fullmatch("[0-9a-f]{32}", meta["id"]):
        raise VaultError("Invalid exchange store")
    if config.get("store", meta["id"]) != meta["id"]:
        raise VaultError("Different store detected. Check your account and folder.")
    config["store"] = meta["id"]
    return store
