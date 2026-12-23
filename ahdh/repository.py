"""Read immutable Git revisions and validate project paths."""

import hashlib
import ntpath
import os
from pathlib import Path, PurePosixPath, PureWindowsPath
import re
import subprocess

FILE_NAME = re.compile(r"[A-Za-z0-9_][A-Za-z0-9._ -]*")
SECRET_NAME = re.compile(
    r"(^|[._-])(secret[s]?|credential[s]?|token[s]?|id_(?:rsa|dsa|ecdsa|ed25519)(?:_sk)?)([._-]|$)",
    re.I,
)
PRIVATE_KEY_SUFFIXES = {".pem", ".key", ".pfx", ".p12", ".ppk", ".jks", ".keystore"}
GIT_PATH_OVERRIDES = {
    "GIT_DIR", "GIT_WORK_TREE", "GIT_COMMON_DIR", "GIT_INDEX_FILE",
    "GIT_OBJECT_DIRECTORY", "GIT_ALTERNATE_OBJECT_DIRECTORIES", "GIT_IMPLICIT_WORK_TREE",
    "GIT_GRAFT_FILE", "GIT_SHALLOW_FILE", "GIT_PREFIX",
}


def repository_environment():
    return {key: value for key, value in os.environ.items() if key.upper() not in GIT_PATH_OVERRIDES}


def windows_reserved(name):
    if hasattr(ntpath, "isreserved"):
        return ntpath.isreserved(name)
    return PureWindowsPath(name).is_reserved()


def git_command(cwd, *args, preserve_eol=False):
    hooks = Path(__file__).parent / "disabled-git-hooks"
    command = ["git", "-c", f"core.hooksPath={hooks}", "-c", "core.longpaths=true"]
    if not preserve_eol:
        command.extend(("-c", "core.autocrlf=false"))
    return [*command, "-C", str(cwd), *args]


def git(cwd, *args, check=True, input_data=None, preserve_eol=False):
    return subprocess.run(
        git_command(cwd, *args, preserve_eol=preserve_eol),
        input=input_data, capture_output=True, check=check, timeout=90, env=repository_environment(),
    )


def digest(data):
    return hashlib.sha256(data).hexdigest()


def validate_path(name):
    path = PurePosixPath(name)
    if (path.as_posix() != name or not path.parts or
            any(not FILE_NAME.fullmatch(part) or part.endswith((".", " "))
                or windows_reserved(part) or SECRET_NAME.search(part)
                or PurePosixPath(part).suffix.casefold() in PRIVATE_KEY_SUFFIXES
                for part in path.parts)):
        raise ValueError(f"Ruta fuera del alcance permitido: {name}")
    return name


def blob_batch(repo, entries):
    # Batch by object ID once per small block to bound the transient Git output.
    for offset in range(0, len(entries), 32):
        block = entries[offset:offset + 32]
        output = git(repo, "cat-file", "--batch",
                     input_data=b"".join(oid + b"\n" for _, oid, _ in block)).stdout
        cursor = 0
        for name, oid, size in block:
            end = output.index(b"\n", cursor)
            if output[cursor:end].split() != [oid, b"blob", str(size).encode()]:
                raise ValueError(f"Git devolvió un objeto inesperado: {name}")
            cursor = end + 1
            content = output[cursor:cursor + size]
            cursor += size
            if len(content) != size or output[cursor:cursor + 1] != b"\n":
                raise ValueError(f"Lectura incompleta del archivo: {name}")
            cursor += 1
            yield name, content
