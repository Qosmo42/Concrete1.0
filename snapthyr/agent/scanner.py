"""Source scanning: enumerate files and capture the metadata used for change detection
(path, size, modification time) - step 2 of the backup workflow (3.3.2)."""

from __future__ import annotations

import fnmatch
import logging
import os
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path

log = logging.getLogger("snapthyr.scan")


@dataclass
class FileMeta:
    path: str  # logical path stored in the manifest (posix style, source-relative)
    abspath: str  # where to read the bytes from (differs for database dumps)
    size: int
    mtime_ns: int
    mode: int = 0o644


def normalize(p: str | Path) -> str:
    return Path(p).resolve().as_posix()


def excluded(rel_or_name: str, patterns: list[str]) -> bool:
    name = rel_or_name.rsplit("/", 1)[-1]
    return any(fnmatch.fnmatch(name, pat) or fnmatch.fnmatch(rel_or_name, pat) for pat in patterns)


def scan(paths: list[str], excludes: list[str] | None = None) -> Iterator[FileMeta]:
    excludes = excludes or []

    def fail(error):
        raise error

    for root in paths:
        rootp = Path(root)
        if (
            rootp.is_symlink()
            or getattr(rootp, "is_junction", lambda: False)()
            or rootp.resolve() != rootp.absolute()
        ):
            raise ValueError("Source path changed or points through a link. Register its real location.")
        if not rootp.exists():
            raise FileNotFoundError(f"Source unavailable: {rootp}")
        if rootp.is_file():
            st = rootp.stat()
            yield FileMeta(rootp.name, str(rootp), st.st_size, st.st_mtime_ns, st.st_mode & 0o777)
            continue
        if not rootp.is_dir():
            raise ValueError("Select a regular file or directory")
        for dirpath, dirnames, filenames in os.walk(rootp, followlinks=False, onerror=fail):
            dirnames[:] = sorted(
                d
                for d in dirnames
                if not excluded(d, excludes)
                and not (Path(dirpath) / d).is_symlink()
                and not getattr(Path(dirpath) / d, "is_junction", lambda: False)()
            )
            for fn in sorted(filenames):
                if excluded(fn, excludes):
                    continue
                full = os.path.join(dirpath, fn)
                if os.path.islink(full):
                    continue
                st = os.stat(full)
                if not os.path.isfile(full):
                    continue
                yield FileMeta(
                    (Path(rootp.name) / Path(full).relative_to(rootp)).as_posix()
                    if len(paths) > 1
                    else Path(full).relative_to(rootp).as_posix(),
                    full,
                    st.st_size,
                    st.st_mtime_ns,
                    st.st_mode & 0o777,
                )
