"""The platform layer: the one place where Deciplain depends on the operating system (cross-platform Step X1).

Every other module asks this package instead of calling Linux or POSIX mechanisms directly, so Linux, Windows and
macOS share one codebase. Step X1 moves today's Linux code here without changing its behaviour. Windows and macOS get
their own implementations in later steps; until then a feature without one is refused with a clear reason
(`PlatformFeatureUnavailable`), and anything that needs a sandbox is never run without one.

Modules: `locks` (file locks), `processes` (detached processes, process groups, liveness), `file_security` (owner-only
files, no-follow opens), `local_ipc` (local sockets and peer credentials), `sandbox` (which isolation backend may run
model-written code and coding agents), `desktop` (terminal windows), `secrets` (the system keyring), `capabilities`
(what this machine supports, for `deciplain doctor`).
"""
from __future__ import annotations

import sys

LINUX = "linux"
WINDOWS = "windows"
MACOS = "macos"
OTHER = "other"

PLATFORM_NAMES = {LINUX: "Linux", WINDOWS: "Windows", MACOS: "macOS", OTHER: "this operating system"}


def host_platform() -> str:
    """linux, windows, macos or other. Decided by the running interpreter only (no setting can change it)."""
    p = sys.platform
    if p.startswith("linux"):
        return LINUX
    if p in ("win32", "cygwin"):
        return WINDOWS
    if p == "darwin":
        return MACOS
    return OTHER


def is_posix() -> bool:
    return host_platform() in (LINUX, MACOS)


class PlatformFeatureUnavailable(RuntimeError):
    """A feature this operating system has no implementation for yet. Never a reason to run something unprotected."""

    def __init__(self, feature: str, reason: str) -> None:
        self.feature = feature
        self.reason = reason
        self.platform = host_platform()
        self.code = "PLATFORM_FEATURE_UNAVAILABLE"
        super().__init__(f"{self.code}: {feature} is not available on {PLATFORM_NAMES[self.platform]} yet. {reason}")
