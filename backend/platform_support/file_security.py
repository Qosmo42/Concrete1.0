"""Owner-only files and folders, and opens that never follow a symbolic link.

- Linux and macOS: POSIX permission bits and `O_NOFOLLOW`, exactly as before.
- Windows: access lists. Owner-only means a protected access list naming only this user, SYSTEM and the
  administrators (the counterpart of root on Linux); a folder passes it on to what it holds. The check reads the real
  access list and reports anyone else who has access. Symbolic links and other reparse points (junctions, mount points)
  are refused before and after opening, and the opened file must be the one that was checked.
A check that cannot be made raises, so a secret is never trusted on a weaker check."""
from __future__ import annotations

import errno
import os
import stat
from pathlib import Path
from typing import Optional, Union

from backend.platform_support import WINDOWS, PlatformFeatureUnavailable, host_platform, is_posix

PathLike = Union[str, Path]
FILE_ATTRIBUTE_REPARSE_POINT = 0x400


def nofollow_flag() -> int:
    """The `os.open` flag that refuses to open a symbolic link (POSIX only; use `open_nofollow` everywhere)."""
    flag = getattr(os, "O_NOFOLLOW", None)
    if flag is None or not is_posix():
        raise PlatformFeatureUnavailable("the O_NOFOLLOW flag", "Use open_nofollow(), which checks links on Windows.")
    return int(flag)


def cloexec_flag() -> int:
    """The `os.open` flag that keeps a descriptor out of child processes (O_CLOEXEC; Windows: O_NOINHERIT)."""
    return int(getattr(os, "O_CLOEXEC", 0) or getattr(os, "O_NOINHERIT", 0))


def _is_link_or_reparse(st: os.stat_result) -> bool:
    # A status record without the attribute field (None) counts as "no attributes"; the identity checks still apply.
    return stat.S_ISLNK(st.st_mode) or bool((getattr(st, "st_file_attributes", 0) or 0) & FILE_ATTRIBUTE_REPARSE_POINT)


def open_nofollow(path: PathLike, flags: int, mode: int = 0o600) -> int:
    """`os.open` that refuses a symbolic link (or, on Windows, any reparse point) at `path`. Adds the close-on-exec
    flag. On Windows the file is made owner-only when this call creates it."""
    if is_posix():
        return os.open(str(path), flags | nofollow_flag() | cloexec_flag(), mode)
    if host_platform() != WINDOWS:
        raise PlatformFeatureUnavailable("symbolic-link protection", "No link check is implemented for this system.")
    p = str(path)
    try:
        before = os.lstat(p)
    except FileNotFoundError:
        before = None
    if before is not None and _is_link_or_reparse(before):
        raise OSError(errno.ELOOP, "refusing to open a symbolic link or reparse point", p)
    fd = os.open(p, flags | cloexec_flag() | getattr(os, "O_BINARY", 0), mode)
    try:
        opened = os.fstat(fd)
        after = os.lstat(p)
        same = (after.st_ino, after.st_dev) == (opened.st_ino, opened.st_dev)
        if _is_link_or_reparse(after) or not same or (before is not None and
                                                      (before.st_ino, before.st_dev) != (opened.st_ino, opened.st_dev)):
            raise OSError(errno.ELOOP, "the file changed into a link while it was being opened", p)
        if before is None:
            make_owner_only(p)
    except BaseException:
        os.close(fd)
        raise
    return fd


def owner_only_problem(path: PathLike) -> Optional[str]:
    """None when only the owner can read or write `path`; otherwise what is wrong (POSIX: the mode, for example
    '0o644'; Windows: who else has access, for example 'BU:FA'). Raises if it cannot be checked."""
    if is_posix():
        st = os.stat(path)
        mode = stat.S_IMODE(st.st_mode)
        if (mode & 0o077) != 0:
            return oct(mode)
        return None
    if host_platform() == WINDOWS:
        from backend.platform_support import _win32

        return _win32.sddl_access_problem(_win32.get_sddl(str(path)), _win32.current_user_sid())
    raise PlatformFeatureUnavailable("owner-only file checks", "No permission check is implemented for this system.")


def make_owner_only(path: PathLike) -> None:
    """Makes a file (0600) or folder (0700) private to this user. On Windows a folder's access list is inherited by
    everything later created in it."""
    p = Path(path)
    directory = p.is_dir()
    if is_posix():
        os.chmod(p, 0o700 if directory else 0o600)
        return
    if host_platform() == WINDOWS:
        from backend.platform_support import _win32

        _win32.set_owner_only(str(p), directory=directory)
        return
    raise PlatformFeatureUnavailable("owner-only files", "No permission mechanism is implemented for this system.")


def ensure_private_dir(path: PathLike) -> Path:
    """Creates the folder if needed and makes it private to this user.
    POSIX: exactly the callers' earlier `mkdir(parents=True, exist_ok=True)` + `chmod 0700` (a chmod failure ignored).
    Windows: a protected owner-only access list that what the folder holds inherits; a failure raises."""
    p = Path(path)
    p.mkdir(parents=True, exist_ok=True)
    if is_posix():
        try:
            os.chmod(p, 0o700)
        except OSError:
            pass
        return p
    make_owner_only(p)
    return p
