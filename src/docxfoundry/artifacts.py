"""Publish completed artifacts without replacing a destination, even across workers."""

import os
from contextlib import contextmanager
from pathlib import Path
from tempfile import TemporaryDirectory


@contextmanager
def output(dest: Path, suffix: str):
    if dest.suffix.lower() != suffix:
        raise ValueError(f"Expected a {suffix} destination")
    dest.parent.mkdir(parents=True, exist_ok=True)
    if os.path.lexists(dest):
        raise FileExistsError(dest)
    with TemporaryDirectory(dir=dest.parent) as tmp:
        candidate = Path(tmp) / ("result" + suffix)
        yield candidate
        if not candidate.is_file() or not candidate.stat().st_size:
            raise ValueError("Empty output")
        # Windows rename is exclusive. POSIX rename would replace another writer's result.
        if os.name == "nt":
            candidate.rename(dest)
        else:
            os.link(candidate, dest)


def write(path: Path, content: str) -> None:
    with output(path, path.suffix.lower()) as tmp:
        tmp.write_text(content + "\n", encoding="utf8")


class RevisionConflict(ValueError):
    """A previously read input changed."""
