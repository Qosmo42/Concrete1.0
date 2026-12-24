"""Advisory file locks on an open file descriptor; a held lock raises BlockingIOError when `blocking=False`.

- Linux and macOS: `fcntl.flock`, unchanged.
- Windows: `LockFileEx` on one byte far beyond the file's data, so the lock behaves like flock (it never blocks reading
  or writing the file, only other lock holders). Locking an already locked descriptor first releases it, as flock's
  conversion does. Windows releases the lock when the holder exits or the handle closes."""
from __future__ import annotations

import threading
from typing import Set

from backend.platform_support import WINDOWS, PlatformFeatureUnavailable, host_platform, is_posix

try:  # absent on Windows
    import fcntl as _fcntl
except ImportError:  # pragma: no cover - Windows
    _fcntl = None  # type: ignore[assignment]

_held: Set[int] = set()
_held_lock = threading.Lock()


def _windows_handle(fd: int) -> int:  # pragma: no cover - Windows only
    import msvcrt

    return int(msvcrt.get_osfhandle(fd))


def lock_fd(fd: int, *, exclusive: bool = True, blocking: bool = True) -> None:
    if host_platform() == WINDOWS:
        from backend.platform_support import _win32

        handle = _windows_handle(fd)
        with _held_lock:
            if fd in _held:
                _win32.unlock_handle(handle)
                _held.discard(fd)
        _win32.lock_handle(handle, exclusive=exclusive, blocking=blocking)
        with _held_lock:
            _held.add(fd)
        return
    if _fcntl is None or not is_posix():
        raise PlatformFeatureUnavailable("file locking", "No file-lock mechanism is implemented for this system.")
    _fcntl.flock(fd, (_fcntl.LOCK_EX if exclusive else _fcntl.LOCK_SH) | (0 if blocking else _fcntl.LOCK_NB))


def unlock_fd(fd: int) -> None:
    if host_platform() == WINDOWS:
        from backend.platform_support import _win32

        _win32.unlock_handle(_windows_handle(fd))
        with _held_lock:
            _held.discard(fd)
        return
    if _fcntl is None or not is_posix():
        raise PlatformFeatureUnavailable("file locking", "No file-lock mechanism is implemented for this system.")
    _fcntl.flock(fd, _fcntl.LOCK_UN)
