"""Atomic UTF-8 JSON persistence with cross-platform file locking."""
from __future__ import annotations

import json
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

from filelock import FileLock

from vagaxcore.core.platform_utils import atomic_write_text


def read_json(path: Path, default: Any = None) -> Any:
    """Read UTF-8 JSON from ``path`` or return ``default`` (``{}`` if omitted)."""
    target = Path(path)
    if not target.exists():
        return {} if default is None else default
    return json.loads(target.read_text(encoding="utf-8"))


def write_json(path: Path, data: Any, *, sort_keys: bool = False) -> None:
    """Atomically persist JSON using UTF-8 encoding and fsync."""
    payload = json.dumps(data, ensure_ascii=False, indent=2, sort_keys=sort_keys) + "\n"
    atomic_write_text(Path(path), payload)


@contextmanager
def locked(path: Path, timeout: float = 30.0) -> Iterator[None]:
    """Acquire an exclusive cross-platform advisory lock adjacent to ``path``."""
    target = Path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    lock_path = target.with_name(target.name + ".lock")
    lock = FileLock(str(lock_path), timeout=timeout)
    with lock:
        yield
